/**
 * LE TRAITEMENT D'UN ÉVÉNEMENT RevenueCat (achat intégré dans l'appli native) — 05/11/2026.
 * Séparé de la route pour être testé avec un faux client (tests/appli-native.test.ts).
 * Voir `/api/revenuecat/webhook` pour la sécurité et le contrat de réponse.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { formuleDuProduit } from "@/lib/billing/stores";
import { sansAdresse } from "@/lib/journal/sansAdresse";
import { etatVente, raisonVenteFermee, type EtatVente } from "@/lib/billing/vente";
import { TYPE_ETAT_ABO, litEtatAbo } from "@/lib/billing/etatAbonnement";
import { etatStoreApres, estRemboursement, magasinDe, remboursementSansFin, visaUnAncienContrat } from "@/lib/billing/etatStore";

/**
 * Écrit l'état d'abonnement d'un achat fait dans l'appli (`lib/billing/etatStore`), par
 * remplacement complet comme le webhook Stripe. Rend le message d'erreur, ou `null`.
 *
 * ⚠️ À N'APPELER QUE SANS ABONNEMENT DU SITE EN COURS : l'état du site appartient au
 * webhook Stripe, et ses échéances priment (c'est lui qu'on prélève).
 */
async function memoriserEtatStore(admin: SupabaseClient, userId: string, ev: Record<string, unknown>, maintenant: Date): Promise<string | null> {
  const { data: ligne, error: eLecture } = await admin.from("notifications").select("id, data")
    .eq("user_id", userId).eq("type", TYPE_ETAT_ABO).maybeSingle();
  if (eLecture) return `état d'abonnement store illisible : ${eLecture.message}`;
  const existant = ligne as { id?: string; data?: unknown } | null;
  const etat = etatStoreApres(ev, litEtatAbo(existant?.data ?? null), maintenant);
  if (!etat) return null;
  const { error } = existant?.id
    ? await admin.from("notifications").update({ data: etat }).eq("id", existant.id)
    : await admin.from("notifications").insert({ user_id: userId, type: TYPE_ETAT_ABO, title: "abonnement", body: "", data: etat });
  // 23503 : le profil n'existe plus (compte supprimé). Rien à écrire, rien à réessayer.
  if (error && error.code !== "23503") return `état d'abonnement store non écrit : ${error.message}`;
  return null;
}

const ACTIFS = new Set(["INITIAL_PURCHASE", "RENEWAL", "PRODUCT_CHANGE", "UNCANCELLATION", "NON_RENEWING_PURCHASE"]);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type ReponseStore = { statut: number; corps: Record<string, unknown> };

export async function traiterEvenementStore(admin: SupabaseClient, ev: Record<string, unknown>, vente: EtatVente = etatVente(), maintenant: Date = new Date()): Promise<ReponseStore> {
  const type = String(ev.type ?? "");
  const userId = String(ev.app_user_id ?? "");
  const ok = (corps: Record<string, unknown>): ReponseStore => ({ statut: 200, corps: { ok: true, ...corps } });
  if (type === "TEST") return ok({ ignore: "test" });
  const journal = async (message: string, meta: Record<string, unknown>) => {
    const { error } = await admin.from("error_logs").insert({ source: "revenuecat", message: sansAdresse(message).slice(0, 2000), meta: sansAdresse(meta) });
    if (error) console.error("[revenuecat] journal non écrit :", error.message);
  };
  // Un événement renvoyé tard sur un contrat ANTÉRIEUR (achat d'avant la souscription en cours,
  // après un réabonnement) ne coupe pas l'abonnement en cours : ni accès, ni bouton, ni rappel.
  const gardeAncienContrat = async (): Promise<ReponseStore | null> => {
    const { data: lEtat, error: eEtat } = await admin.from("notifications").select("data")
      .eq("user_id", userId).eq("type", TYPE_ETAT_ABO).maybeSingle();
    if (eEtat) {
      await journal(`${type} store non traité : état illisible : ${eEtat.message}`, { app_user_id: userId });
      return { statut: 500, corps: { error: "Lecture refusée" } };
    }
    if (visaUnAncienContrat(ev, litEtatAbo((lEtat as { data?: unknown } | null)?.data ?? null))) {
      await journal(`${type} store d'un contrat antérieur, reçu après un réabonnement : rien modifié, à vérifier`, { type, app_user_id: userId, product_id: ev.product_id, cancel_reason: ev.cancel_reason });
      return ok({ ignore: "contrat antérieur" });
    }
    return null;
  };
  // ⚠️ TRANSFERT D'UN ACHAT ENTRE DEUX COMPTES (03/12/2026). « Restaurer mes achats » depuis un
  // second compte Pacevo déplace l'achat chez RevenueCat (comportement par défaut) : l'événement
  // ne dit ni la formule ni la fin, donc rien ne s'écrit ici, et le premier compte garderait
  // son accès. Le réglage « Keep with original App User ID » de RevenueCat l'empêche (fiche du
  // store, section 6) ; s'il en arrive un quand même, l'éditeur doit le savoir.
  if (type === "TRANSFER") {
    await journal("transfert d'un achat store entre deux comptes : accès à vérifier à la main", { type, transferred_from: ev.transferred_from, transferred_to: ev.transferred_to });
    return ok({ ignore: "transfert journalisé" });
  }
  // Un acheteur anonyme ($RCAnonymousID) ou inconnu : rien à accorder, mais on le garde en trace.
  if (!UUID.test(userId)) {
    await journal(`achat store sans identifiant Pacevo (${type})`, { app_user_id: userId, product_id: ev.product_id });
    return ok({ ignore: "utilisateur inconnu" });
  }

  if (ACTIFS.has(type)) {
    const produit = type === "PRODUCT_CHANGE" ? (ev.new_product_id ?? ev.product_id) : ev.product_id;
    const formule = formuleDuProduit(produit);
    if (!formule) {
      await journal(`produit store inconnu : ${String(produit)}`, { type, app_user_id: userId });
      return ok({ ignore: "produit inconnu" });
    }
    const { data, error } = await admin.from("profiles").update({ subscription_tier: formule }).eq("id", userId).select("id, stripe_subscription_id");
    if (error) {
      await journal(`accès store non écrit : ${error.message}`, { type, app_user_id: userId, formule });
      return { statut: 500, corps: { error: "Écriture refusée" } };
    }
    if (!data?.length) await journal("achat store pour un profil introuvable", { type, app_user_id: userId, formule });
    // ⚠️ DOUBLE ABONNEMENT (03/12/2026, règle 3.1.2(b)). L'appli ne propose plus l'achat à un
    // abonné du site, mais une ancienne version de l'appli, ou un abonnement du site pris
    // juste avant, peut encore y mener : l'athlète paie deux fois. L'accès reste accordé ;
    // l'éditeur doit le savoir pour proposer de résilier l'un des deux (et rembourser).
    const stripeEnCours = (data?.[0] as { stripe_subscription_id?: string | null } | undefined)?.stripe_subscription_id;
    if (type === "INITIAL_PURCHASE" && stripeEnCours) {
      await journal("double abonnement : achat store alors qu'un abonnement du site est en cours, à régulariser", { type, app_user_id: userId, formule });
    }
    // ⚠️ UN ACHAT STORE ARRIVÉ VENTE FERMÉE (`lib/billing/vente`, audit B1) : l'appli ne
    // propose pas l'achat tant que le serveur dit « fermée », mais le store, lui, a pu
    // encaisser (produit créé trop tôt, appli d'une ancienne version). L'accès est accordé
    // QUAND MÊME — l'acheteur a payé, le priver serait pire — et l'éditeur doit le savoir
    // pour rembourser ou régulariser.
    if (type === "INITIAL_PURCHASE" && !vente.ouverte) {
      await journal(`achat store encaissé alors que la vente est fermée (${raisonVenteFermee(vente)}) : à rembourser ou régulariser`, { type, app_user_id: userId, formule });
    }
    // L'état (souscription, échéance, périodicité) ouvre le bouton de rétractation et le
    // rappel annuel. Sans lui, l'abonné de l'appli n'a ni l'un ni l'autre : on répond 500
    // pour que RevenueCat renvoie l'événement (l'écriture se refait à l'identique).
    // ⚠️ BOUTIQUE NON RECONNUE : `store` n'est présent que « Sometimes » (documentation
    // RevenueCat). Sans lui, aucun état ne s'écrit : ni bouton de rétractation ni rappel
    // annuel, que les CGV promettent. Une offre accordée à la main (PROMOTIONAL) n'est pas un
    // achat payé ; tout le reste, l'éditeur doit le savoir.
    if (!magasinDe(ev.store) && ev.store !== "PROMOTIONAL" && !stripeEnCours && data?.length) {
      await journal(`achat store sans boutique reconnue (${String(ev.store ?? "absente")}) : état non écrit, ni bouton de rétractation ni rappel annuel, à régulariser`, { type, app_user_id: userId, formule });
    }
    if (!stripeEnCours && data?.length) {
      const panne = await memoriserEtatStore(admin, userId, ev, maintenant);
      if (panne) {
        await journal(panne, { type, app_user_id: userId });
        return { statut: 500, corps: { error: "État non écrit" } };
      }
    }
    return ok({ formule });
  }

  // ⚠️ RÉSILIATION OU REMBOURSEMENT (04/12/2026). Une résiliation laisse l'accès jusqu'à
  // l'échéance : on le note, pour ne plus annoncer de renouvellement. Un REMBOURSEMENT
  // accordé par la boutique (après une rétractation, par exemple) arrive sous le même type :
  // l'accès prend fin tout de suite, sinon l'abonné remboursé garderait Premium.
  if (type === "CANCELLATION") {
    const { data: profil, error: eLecture } = await admin.from("profiles").select("stripe_subscription_id").eq("id", userId).maybeSingle();
    if (eLecture) {
      await journal(`résiliation store non traitée : ${eLecture.message}`, { app_user_id: userId });
      return { statut: 500, corps: { error: "Lecture refusée" } };
    }
    if ((profil as { stripe_subscription_id?: string | null } | null)?.stripe_subscription_id) {
      return ok({ ignore: "abonnement web en cours" });
    }
    const ancienResil = await gardeAncienContrat();
    if (ancienResil) return ancienResil;
    if (remboursementSansFin(ev)) {
      await journal("remboursement store possible sans date de fin : accès laissé ouvert, à vérifier à la main", { type, app_user_id: userId, product_id: ev.product_id });
    } else if (ev.cancel_reason === "CUSTOMER_SUPPORT" && !estRemboursement(ev, maintenant)) {
      await journal("remboursement store, fin encore à venir : renouvellement peut-être actif, état non modifié, à vérifier à la main", { type, app_user_id: userId, product_id: ev.product_id, expiration_at_ms: ev.expiration_at_ms });
    }
    if (estRemboursement(ev, maintenant)) {
      const { error } = await admin.from("profiles").update({ subscription_tier: "free" }).eq("id", userId);
      if (error) {
        await journal(`remboursement store : accès non retiré : ${error.message}`, { app_user_id: userId });
        return { statut: 500, corps: { error: "Écriture refusée" } };
      }
    }
    const panne = await memoriserEtatStore(admin, userId, ev, maintenant);
    if (panne) {
      await journal(panne, { type, app_user_id: userId });
      return { statut: 500, corps: { error: "État non écrit" } };
    }
    return ok(estRemboursement(ev, maintenant) ? { formule: "free" } : { resilie: true });
  }

  if (type === "EXPIRATION") {
    // Un abonnement web (Stripe) encore en cours garde l'accès : la fin de l'achat store ne
    // doit pas couper ce que l'athlète paie par ailleurs.
    const { data: profil, error: eLecture } = await admin.from("profiles").select("stripe_subscription_id").eq("id", userId).maybeSingle();
    if (eLecture) {
      await journal(`fin d'abonnement store non traitée : ${eLecture.message}`, { app_user_id: userId });
      return { statut: 500, corps: { error: "Lecture refusée" } };
    }
    if ((profil as { stripe_subscription_id?: string | null } | null)?.stripe_subscription_id) {
      return ok({ ignore: "abonnement web en cours" });
    }
    const ancienFin = await gardeAncienContrat();
    if (ancienFin) return ancienFin;
    const { error } = await admin.from("profiles").update({ subscription_tier: "free" }).eq("id", userId);
    if (error) {
      await journal(`fin d'abonnement store non écrite : ${error.message}`, { app_user_id: userId });
      return { statut: 500, corps: { error: "Écriture refusée" } };
    }
    const panne = await memoriserEtatStore(admin, userId, ev, maintenant);
    if (panne) {
      await journal(panne, { type, app_user_id: userId });
      return { statut: 500, corps: { error: "État non écrit" } };
    }
    return ok({ formule: "free" });
  }

  // ⚠️ REMBOURSEMENT ANNULÉ (App Store seulement, documentation RevenueCat lue le 04/12/2026) :
  // l'abonné à qui l'accès a été retiré a de nouveau payé. L'événement ne dit pas si
  // l'abonnement court encore (le remboursement a pu arrêter le renouvellement) : rien ne
  // s'écrit d'office, mais l'éditeur doit rétablir l'accès à la main s'il y a lieu.
  if (type === "REFUND_REVERSED") {
    await journal("remboursement store annulé : l'abonné a de nouveau payé, accès à rétablir à la main s'il y a lieu", { type, app_user_id: userId, product_id: ev.product_id, expiration_at_ms: ev.expiration_at_ms });
    return ok({ ignore: "remboursement annulé journalisé" });
  }

  // Échec de paiement… : rien à écrire.
  return ok({ ignore: type });
}
