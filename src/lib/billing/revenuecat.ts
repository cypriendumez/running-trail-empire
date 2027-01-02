/**
 * LE TRAITEMENT D'UN ÉVÉNEMENT RevenueCat (achat intégré dans l'appli native) — 05/11/2026.
 * Séparé de la route pour être testé avec un faux client (tests/appli-native.test.ts).
 * Voir `/api/revenuecat/webhook` pour la sécurité et le contrat de réponse.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { formuleDuProduit } from "@/lib/billing/stores";
import { sansAdresse } from "@/lib/journal/sansAdresse";
import { etatVenteAppli, raisonVenteFermee, type EtatVente } from "@/lib/billing/vente";
import { TYPE_ETAT_ABO, litEtatAbo } from "@/lib/billing/etatAbonnement";
import { etatStoreApres, estRemboursement, magasinDe, remboursementSansFin, visaUnAncienContrat } from "@/lib/billing/etatStore";
import { TYPE_RETRACTATION } from "@/lib/billing/retractation";
import { googleRefus, googleTotal } from "@/lib/billing/retractationStore";
import { envoyerEmail } from "@/lib/email/envoyer";
import { emailEditeur } from "@/lib/admin/acces";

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

/**
 * ⚠️ ESSAI RENONCÉ, PUIS PRÉLEVÉ (@Trésorier, 04/12/2026). L'abonné qui renonce pendant l'essai
 * gratuit n'a rien à payer (CGV §6) ; s'il est prélevé quand même à la fin de l'essai, tout se
 * rembourse. La consigne partait une seule fois, à la renonciation : rien n'avertissait quand le
 * prélèvement arrivait, et le remboursement reposait sur la mémoire de l'éditeur.
 * RevenueCat signale la fin d'un essai payée par un `RENEWAL` (« trial conversions count as
 * renewals », `is_trial_conversion` présent « Sometimes » : page des événements relue le
 * 04/12/2026). D'où les indices : ce champ, ou l'état connu encore « trialing ». Et un contrat
 * enregistré comme terminé (« canceled ») qui reprend : sans ce champ, rien ne le signalait, alors
 * que le contrat renoncé peut reprendre après sa fin (@Trésorier, 05/12/2026) ; il passe par
 * l'alerte « À VÉRIFIER » (voir `reabonnementPossible`), qui n'ordonne pas de rembourser.
 * Rend la trace de la renonciation, `null` s'il n'y en a pas, ou l'erreur de lecture.
 */
async function essaiRenoncePuisPreleve(admin: SupabaseClient, userId: string, ev: Record<string, unknown>): Promise<{ erreur: string } | { trace: Record<string, unknown>; reabonnementPossible: boolean; contratInconnu: boolean } | null> {
  if (ev.type !== "RENEWAL" || ev.period_type === "TRIAL") return null;
  const { data: lEtat, error: eEtat } = await admin.from("notifications").select("data")
    .eq("user_id", userId).eq("type", TYPE_ETAT_ABO).maybeSingle();
  if (eEtat) return { erreur: `état illisible : ${eEtat.message}` };
  const avant = litEtatAbo((lEtat as { data?: unknown } | null)?.data ?? null);
  const finEssai = ev.is_trial_conversion === true || (avant?.source === "store" && avant.statut === "trialing")
    || (avant?.source === "store" && avant.statut === "canceled");
  if (!finEssai) return null;
  const { data: traces, error } = await admin.from("notifications").select("data")
    .eq("user_id", userId).eq("type", TYPE_RETRACTATION).eq("data->>statut", "essai_rien_a_rembourser");
  if (error) return { erreur: `renonciation illisible : ${error.message}` };
  const liste = (Array.isArray(traces) ? traces : []).map((t) => (t as { data?: Record<string, unknown> }).data ?? {});
  // Le contrat de l'essai, si l'état le dit ; sinon toute renonciation pendant un essai compte
  // (une fausse alerte coûte une vérification, un prélèvement oublié coûte le remboursement),
  // mais le rattachement est alors incertain : « À VÉRIFIER », jamais « À REMBOURSER » (@Trésorier, 05/12/2026).
  const cle = avant?.source === "store" && avant.souscritLe ? `store:${avant.souscritLe}` : null;
  const trace = liste.find((t) => cle === null || t.abonnement === cle);
  // ⚠️ RÉABONNEMENT (@Trésorier, 04/12/2026). Après la fin du contrat (état « canceled »), un
  // `RENEWAL` peut ouvrir un NOUVEAU contrat (« a lapsed user resubscribed » ; même règle que
  // `etatStoreApres`), et ce que RevenueCat met alors dans `is_trial_conversion` n'est pas
  // décrit. La renonciation de l'ancien contrat n'ordonne donc pas de rembourser : à vérifier.
  const reabonnementPossible = avant?.source === "store" && avant.statut === "canceled";
  return trace ? { trace, reabonnementPossible, contratInconnu: cle === null } : null;
}

const ACTIFS = new Set(["INITIAL_PURCHASE", "RENEWAL", "PRODUCT_CHANGE", "UNCANCELLATION", "NON_RENEWING_PURCHASE"]);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type ReponseStore = { statut: number; corps: Record<string, unknown> };

export async function traiterEvenementStore(admin: SupabaseClient, ev: Record<string, unknown>, vente: EtatVente = etatVenteAppli(), maintenant: Date = new Date()): Promise<ReponseStore> {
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
    const essai = await essaiRenoncePuisPreleve(admin, userId, ev);
    if (essai && "erreur" in essai) {
      // Sans réponse, on ne sait pas s'il faut rembourser : RevenueCat renverra l'événement.
      await journal(`fin d'essai store non vérifiée : ${essai.erreur}`, { type, app_user_id: userId });
      return { statut: 500, corps: { error: "Lecture refusée" } };
    }
    if (essai) {
      const t = essai.trace;
      // ⚠️ QUI REMBOURSE dépend de la boutique ; `store` n'arrive que « Sometimes » (RevenueCat) :
      // à défaut, celle enregistrée à la renonciation ; inconnue, l'éditeur vérifie d'abord.
      const magasin = magasinDe(ev.store) ?? (t.magasin === "apple" || t.magasin === "google" ? t.magasin : null);
      const aVerifier = essai.reabonnementPossible || essai.contratInconnu;
      await journal(essai.contratInconnu
        ? "ESSAI RENONCÉ, PUIS PRÉLÈVEMENT D'UN CONTRAT INCONNU (état d'abonnement de l'appli absent, sans date de souscription, ou abonnement du site) : contrat renoncé (remboursement EN ENTIER dû) ou autre contrat (rien à rembourser), À VÉRIFIER à la main"
        : aVerifier
        ? "ESSAI RENONCÉ, PUIS PRÉLEVÉ APRÈS LA FIN DU CONTRAT : réabonnement (rien à rembourser) ou reprise du contrat renoncé (remboursement EN ENTIER dû), À VÉRIFIER à la main"
        : "ESSAI RENONCÉ PUIS PRÉLEVÉ : remboursement EN ENTIER dû (CGV §6), accès prolongé ou rouvert par ce prélèvement, à traiter à la main", { type, app_user_id: userId, product_id: ev.product_id, store: ev.store, magasin, renonceLe: t.recueLe });
      const dest = emailEditeur();
      if (dest) {
        const consigneApple = `Pacevo ne rembourse PAS lui-même (contrat développeur d'Apple, Attachment 2 § 3.4) : rappeler à l'abonné de demander le remboursement à Apple, puis vérifier dans RevenueCat qu'il a eu lieu ; sinon, voir avec l'abonné et un juriste.`;
        const consigneGoogle = `REMBOURSEMENT À FAIRE PAR NOUS, EN ENTIER (CGV §6 : pendant l'essai, renoncer ne coûte rien), sans attendre : le délai de 14 jours court depuis la demande de l'abonné, pas depuis ce prélèvement (art. L221-24). Appliquer ce délai à un prélèvement arrivé après la renonciation est la lecture la plus protectrice pour l'abonné (L221-24 vise les sommes versées), à confirmer par un juriste. `
            + `Chez Google (sources lues le 04/12/2026, PREUVES §4-§5) : le rembourser ${googleTotal}${googleRefus}`;
        const consigne = magasin === "apple" ? consigneApple
          : magasin === "google" ? consigneGoogle
          : `Boutique inconnue : vérifier d'abord laquelle. Si c'est Apple : ${consigneApple} Sinon : ${consigneGoogle}`;
        const qui = `${String(t.nom ?? "")} (${String(t.email ?? "adresse inconnue")}) a renoncé le ${String(t.recueLe ?? "?")} pendant l'essai gratuit`;
        const evenement = `RevenueCat ${type}, boutique ${magasin ?? "inconnue"}, produit ${String(ev.product_id ?? "?")}`;
        // Si l'écriture de l'état échoue ensuite (500), RevenueCat renvoie l'événement et l'alerte
        // repart : l'e-mail le dit, pour qu'un doublon ne se rembourse pas deux fois.
        const doublon = `Si cette alerte arrive deux fois pour le même prélèvement (RevenueCat renvoie l'événement quand Pacevo répond en erreur), ne rembourser qu'une fois.`;
        const envoi = await envoyerEmail("essai-renonce-preleve", essai.contratInconnu ? {
          to: [dest], subject: `À VÉRIFIER : prélèvement d'un contrat inconnu après une renonciation pendant l'essai (${String(t.email ?? userId)})`,
          text: `${qui}. Un prélèvement arrive (${evenement}), mais Pacevo ne sait pas à quel contrat il se rattache (état d'abonnement de l'appli absent, sans date de souscription, ou abonnement du site) : vérifier dans RevenueCat de quoi il s'agit.\n`
            + `Si c'est un AUTRE contrat que celui de la renonciation : rien à rembourser au titre de cette renonciation.\n`
            + `Si c'est le contrat renoncé : remboursement EN ENTIER dû. ${consigne}\n`
            + `Ce prélèvement prolonge l'accès payant (ou le rouvre s'il avait été retiré) : en cas de remboursement, le retirer à la main une fois le remboursement fait.\n${doublon}`,
        } : aVerifier ? {
          to: [dest], subject: `À VÉRIFIER : prélevé après la fin d'un contrat renoncé pendant l'essai (${String(t.email ?? userId)})`,
          text: `${qui}. Ce contrat avait pris fin, et un nouveau prélèvement arrive (${evenement}). Ce que RevenueCat envoie pour un réabonnement après un essai n'est pas décrit : vérifier dans RevenueCat de quoi il s'agit.\n`
            + `Si c'est un RÉABONNEMENT (nouvel achat fait par l'abonné) : nouveau contrat, rien à rembourser au titre de l'ancienne renonciation.\n`
            + `Si c'est le contrat renoncé qui reprend : remboursement EN ENTIER dû. ${consigne}\n`
            + `Ce prélèvement prolonge l'accès payant (ou le rouvre s'il avait été retiré) : en cas de remboursement, le retirer à la main une fois le remboursement fait.\n${doublon}`,
        } : {
          to: [dest], subject: `À REMBOURSER : prélevé après avoir renoncé pendant l'essai (${String(t.email ?? userId)})`,
          text: `${qui}, et vient d'être prélevé à la fin de l'essai (${evenement}).\n`
            + `${consigne}\n`
            + `Ce prélèvement prolonge l'accès payant (ou le rouvre s'il avait été retiré) : le retirer à la main une fois le remboursement fait.\n${doublon}`,
        }, { userId, url: "/api/revenuecat/webhook" });
        if (!envoi.ok) await journal(`alerte « essai renoncé puis prélevé » non envoyée : ${envoi.erreur}`, { type, app_user_id: userId });
      }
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
