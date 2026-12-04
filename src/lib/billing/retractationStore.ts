/**
 * « RENONCER AU CONTRAT ICI » POUR UN ABONNEMENT PAYÉ DANS L'APPLI (04/12/2026).
 *
 * ⚠️ LE DÉFAUT : la route de rétractation exigeait un abonnement Stripe. L'abonné de l'appli
 * n'avait donc aucune fonction de rétractation chez Pacevo, alors que la loi la doit à tout
 * contrat conclu en ligne (art. L221-21) et que Pacevo reste le professionnel : Apple vend en
 * son nom mais pour notre compte, et le contrat de service est le nôtre.
 *
 * ⚠️ CE QUE PACEVO PEUT FAIRE, ET RIEN DE PLUS. Le paiement a été encaissé par la boutique.
 * Chez Apple, le développeur n'a pas le droit de rembourser (contrat développeur d'Apple,
 * Attachment 2 § 3.4) et seul l'abonné peut arrêter le renouvellement. On fait donc ce que la
 * loi demande à Pacevo :
 *  1. ENREGISTRER la demande (c'est elle qui fait foi) ;
 *  2. envoyer l'ACCUSÉ DE RÉCEPTION, qui dit comment être remboursé ;
 *  3. prévenir l'éditeur, qui suit le remboursement.
 * Apple : l'accès prend fin quand Apple rembourse (webhook RevenueCat, `estRemboursement`),
 * sinon l'éditeur le retire à la main.
 *
 * ⚠️ « APPLE REMBOURSE » NE VAUT QUE POUR APPLE. Hors Apple, PACEVO REMBOURSE lui-même la part
 * du prix qui n'a pas servi sous 14 jours (L221-24 ; décision de Cyprien du 04/12/2026) : les
 * CGV §6 et l'accusé le promettent, l'éditeur reçoit « REMBOURSEMENT À FAIRE PAR NOUS ». Les
 * règles des autres boutiques ne sont pas lues : rien n'en est affirmé.
 * Preuves datées : dossier des preuves du chantier, sources/PREUVES.md.
 *
 * Module à part de la route : elle reste le chemin du site, et les tests qui la lisent visent
 * ses propres appels (trace, remboursement Stripe, accusé).
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { TYPE_ETAT_ABO, litEtatAbo } from "@/lib/billing/etatAbonnement";
import { fenetreRetractation, TYPE_RETRACTATION } from "@/lib/billing/retractation";
import { emailAccuseRetractation } from "@/lib/billing/emailsAbonnement";
import { envoyerEmail } from "@/lib/email/envoyer";
import { emailEditeur } from "@/lib/admin/acces";
import { EDITEUR } from "@/lib/brand/editeur";
import { journaliserEchec } from "@/lib/journal/echecServeur";

export type DemandeStore = {
  userId: string;
  nom: string;
  email: string;
  lang: string;
  formule: string;
  maintenant?: Date;
};

export type ReponseRetractation = { statut: number; corps: Record<string, unknown> };

const URL = "/api/stripe/retractation";

export async function retractationStore(admin: SupabaseClient, d: DemandeStore): Promise<ReponseRetractation> {
  const recueLe = d.maintenant ?? new Date();
  const { data: ligne, error: eEtat } = await admin.from("notifications").select("data")
    .eq("user_id", d.userId).eq("type", TYPE_ETAT_ABO).maybeSingle();
  // Sans réponse, on ne sait pas s'il y a un abonnement : on le dit, sans conclure « aucun ».
  if (eEtat) {
    await journaliserEchec(admin, { source: "retractation", userId: d.userId, url: URL, message: `Rétractation (achat dans l'appli) : état d'abonnement illisible : ${eEtat.message}` });
    return { statut: 502, corps: { error: `Impossible de lire ton abonnement pour le moment. Réessaie, ou écris-nous à ${EDITEUR.email}.` } };
  }
  const etat = litEtatAbo((ligne as { data?: unknown } | null)?.data ?? null);
  if (!etat || etat.source !== "store") return { statut: 400, corps: { error: "Aucun abonnement en cours." } };

  const horsDelai = (dernierJour: string | null) => ({
    statut: 409,
    corps: {
      error: `Le délai de 14 jours est dépassé ou ne peut pas être vérifié. Tu peux toujours arrêter le renouvellement dans la gestion des abonnements de ton compte ; pour toute question, écris-nous à ${EDITEUR.email}.`,
      dernierJour,
    },
  });
  // Sans date de souscription connue, aucun délai n'est inventé.
  if (!etat.souscritLe) return horsDelai(null);

  // UNE DEMANDE, UNE SEULE FOIS, et AVANT le délai : un second clic (même après le
  // remboursement, ou le lendemain du dernier jour) rend la demande déjà enregistrée au
  // lieu de répondre « délai dépassé » à quelqu'un qui a renoncé à temps.
  const cle = `store:${etat.souscritLe}`;
  const { data: deja, error: eDeja } = await admin.from("notifications").select("data")
    .eq("user_id", d.userId).eq("type", TYPE_RETRACTATION).eq("data->>abonnement", cle).maybeSingle();
  if (eDeja) {
    await journaliserEchec(admin, { source: "retractation", userId: d.userId, url: URL, message: `Rétractation (achat dans l'appli) : demande antérieure non vérifiable : ${eDeja.message}` });
    return { statut: 502, corps: { error: `Ta demande n'a pas pu être vérifiée. Réessaie dans un instant, ou écris-nous à ${EDITEUR.email}.` } };
  }
  if (deja) {
    const anc = (deja as { data?: { recueLe?: string } }).data ?? {};
    return { statut: 200, corps: { ok: true, deja: true, store: true, magasin: etat.magasin ?? null, essai: etat.statut === "trialing", recueLe: anc.recueLe ?? null, rembourseCentimes: null, email: d.email } };
  }

  // La même règle que l'écran (`fenetreRetractation`).
  const fenetre = fenetreRetractation(etat.statut === "canceled" ? null : etat.souscritLe, recueLe);
  if (!fenetre.ouverte) return horsDelai(fenetre.dernierJour);

  const apple = etat.magasin === "apple";
  // Essai gratuit de la boutique : rien n'a été prélevé, il n'y a rien à rembourser.
  const essai = etat.statut === "trialing";
  // 1. LA TRACE : si elle ne s'écrit pas, rien d'autre ne part.
  const trace = {
    abonnement: cle, nom: d.nom, email: d.email, recueLe: recueLe.toISOString(), souscritLe: etat.souscritLe,
    formule: d.formule, source: "store", magasin: etat.magasin ?? null,
    // Chez Apple, le remboursement appartient à Apple : l'éditeur vérifie qu'il a eu lieu.
    // Ailleurs, Pacevo rembourse lui-même sous 14 jours (décision du 04/12/2026).
    statut: essai ? "essai_rien_a_rembourser" : apple ? "a_rembourser_par_apple" : "a_rembourser_par_pacevo", rembourseCentimes: null,
  };
  const { error: eTrace } = await admin.from("notifications")
    .insert({ user_id: d.userId, type: TYPE_RETRACTATION, title: "rétractation", body: "", data: trace });
  if (eTrace) {
    await journaliserEchec(admin, { source: "retractation", userId: d.userId, url: URL, message: `Rétractation (achat dans l'appli) non enregistrée : ${eTrace.message}` });
    return { statut: 500, corps: { error: `Ta demande n'a pas pu être enregistrée. Réessaie dans un instant, ou écris-nous à ${EDITEUR.email}.` } };
  }

  // 2. L'ACCUSÉ DE RÉCEPTION, avec la marche à suivre pour être remboursé.
  const m = emailAccuseRetractation({
    lang: d.lang, nom: d.nom, email: d.email, recueLe, souscritLe: new Date(etat.souscritLe),
    formule: d.formule, rembourseCentimes: null, store: { magasin: etat.magasin ?? null, essai },
  });
  const envoi = d.email
    ? await envoyerEmail("retractation", { to: [d.email], subject: m.objet, text: m.texte, html: m.html, reply_to: EDITEUR.email }, { userId: d.userId, url: URL })
    : { ok: false as const, erreur: "aucune adresse" };

  // 3. L'ÉDITEUR : ce que la boutique doit faire, ou ce qu'il reste à établir.
  const dest = emailEditeur();
  if (dest) {
    const qui = essai
      ? `Essai gratuit en cours : rien n'a été prélevé, rien à rembourser. L'abonné doit arrêter lui-même le renouvellement ; s'il est prélevé quand même à la fin de l'essai, il a renoncé à temps : le remboursement est dû (chez Apple, par Apple ; ailleurs, par nous sous 14 jours).`
      : apple
      ? `Pacevo ne rembourse PAS lui-même (contrat développeur d'Apple, Attachment 2 § 3.4) : l'abonné demande le remboursement à Apple. `
        + `À vérifier sous 14 jours dans RevenueCat (résiliation au motif CUSTOMER_SUPPORT). S'il n'a pas eu lieu, voir avec l'abonné et un juriste. `
        + `Les CGV promettent que NOUS mettons fin à l'accès une fois le remboursement fait : le webhook ne le retire seul que si la fin de la période est déjà passée ; sinon (journal « renouvellement peut-être actif »), le retirer à la main.`
      : `REMBOURSEMENT À FAIRE PAR NOUS, au plus tard 14 jours après la demande : les CGV (§6) et l'accusé le promettent (boutique ${etat.magasin ?? "inconnue"}). `
        + `Montant promis : la part du prix qui n'a pas servi (CGV §6). Chez Google : la documentation de RevenueCat dit qu'un abonnement Google Play peut être remboursé par RevenueCat (PREUVES §3) ; un remboursement PARTIEL n'y est pas vérifié : le vérifier avant d'agir, sinon voir avec un juriste. Boutique inconnue : vérifier d'abord laquelle ; si c'est Apple, Pacevo ne peut pas rembourser lui-même (voir avec un juriste). `
        + `Puis retirer l'accès s'il est encore ouvert.`;
    await envoyerEmail("retractation-editeur", {
      to: [dest], subject: `Rétractation (achat dans l'appli) : ${d.email}`,
      text: `${d.nom} (${d.email}) a renoncé le ${recueLe.toISOString()} à son abonnement ${d.formule}, payé dans l'appli (${etat.magasin ?? "boutique inconnue"}), souscrit le ${etat.souscritLe}.\n`
        + `${qui}\n`
        + `Accusé de réception : ${envoi.ok ? "envoyé" : `NON ENVOYÉ (${envoi.erreur}) — à renvoyer`}.`,
    }, { userId: d.userId, url: URL });
  }

  return { statut: 200, corps: { ok: true, store: true, magasin: etat.magasin ?? null, essai, recueLe: recueLe.toISOString(), rembourseCentimes: null, email: d.email, accuse: envoi.ok } };
}
