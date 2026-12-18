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
 * CGV §6 et l'accusé le promettent, l'éditeur reçoit « REMBOURSEMENT À FAIRE PAR NOUS ».
 * Chez Google, la marche à suivre ne va qu'à l'éditeur (aide de la Play Console et documentation
 * de RevenueCat lues le 04/12/2026, PREUVES §4-§5) : rien n'en est affirmé à l'abonné.
 * ⚠️ CE QUE LES SOURCES NE DISENT PAS S'ÉCRIT « non décrit », jamais « impossible ». La
 * documentation de RevenueCat ne décrit qu'un remboursement total ; RevenueCat ne détecte un
 * remboursement fait dans la Play Console que s'il révoque l'accès, et l'aide de Google ne dit
 * pas qu'un partiel le fait. D'où « annuler l'abonnement » et « retirer l'accès à la main ».
 * Partiel refusé par le moyen de paiement : rembourser EN ENTIER, à temps (décision de Cyprien du
 * 04/12/2026 : quelques euros de plus, plutôt qu'un remboursement en retard ou manqué).
 * Refus de Google qui dure : les sources ne décrivent pas d'autre voie, voir avec un juriste.
 * Essai hors Apple, prélevé après une renonciation : tout se rembourse (CGV §6), même marche à suivre.
 * Google refuse un remboursement à l'éditeur (partiel OU total, examen du compte) : la dette
 * demeure, même après le 14e jour ; la consigne le dit pour toute la procédure Google.
 * Preuves datées : dossier des preuves du chantier, sources/PREUVES.md.
 *
 * Module à part de la route : elle reste le chemin du site, et les tests qui la lisent visent
 * ses propres appels (trace, remboursement Stripe, accusé).
 */
import { formatInstant } from "@/lib/time/fuseau";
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

// Chez Google, rembourser TOUT un prélèvement : partiel refusé, ou prélèvement après une
// renonciation pendant l'essai (sources lues le 04/12/2026, PREUVES §4-§5).
export const googleTotal = `depuis RevenueCat (abonnement encore actif seulement : RevenueCat retire l'accès de l'abonné et annule l'abonnement) ou depuis la Play Console en remboursant la commande la plus récente (« Refund and revoke » : abonnement supprimé, renouvellements annulés). Si l'abonnement est encore actif après le remboursement, l'annuler AUSSI (Cancel subscription) pour qu'il ne soit plus prélevé : annuler ne rembourse pas (aide de Google), ce n'est jamais un remplaçant du remboursement. Après un remboursement total, vérifier que l'accès Pacevo est coupé (le webhook ne coupe l'accès que sur un remboursement reconnu ou une expiration ; leur format chez Google n'est pas vérifié), sinon le retirer à la main. `;
// Un refus de Google vaut pour tout remboursement ; la dette demeure (@Trésorier, 04/12/2026).
export const googleRefus = `Pour tout remboursement chez Google, partiel ou total : si Google le refuse à l'éditeur (examen du compte, demande suspendue), réessayer 24 h après le premier refus, ou contacter Google (aide de Google) ; le remboursement reste dû, même après le 14e jour : le faire dès que Google le permet. Si le refus dure malgré la nouvelle tentative et le contact avec Google : les sources lues ne décrivent pas d'autre voie, voir avec un juriste ; le remboursement reste dû. `;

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
        + (apple ? "" : ` Hors Apple, ce prélèvement se rembourse EN ENTIER (CGV §6 : pendant l'essai, renoncer ne coûte rien), au plus tard 14 jours après CETTE demande (art. L221-24 : le délai part de la demande, pas du prélèvement) ; un prélèvement qui tombe après ce délai se rembourse dès qu'il est constaté. Appliquer ce délai à un prélèvement arrivé après la renonciation est la lecture la plus protectrice pour l'abonné (L221-24 vise les sommes versées), à confirmer par un juriste. Le webhook RevenueCat prévient l'éditeur seulement s'il reconnaît ce prélèvement : fin d'essai (champ is_trial_conversion, que RevenueCat n'envoie que « Sometimes », ou abonnement encore enregistré en essai), ou reprise d'un abonnement enregistré comme terminé (alerte « À VÉRIFIER ») : cette alerte peut manquer, donc vérifier soi-même dans RevenueCat si l'abonné a été prélevé, à partir du lendemain de la fin de l'essai (${etat.periodeFin ? `prévue le ${etat.periodeFin}, jour UTC de RevenueCat` : "date de fin d'essai inconnue : la chercher dans RevenueCat"}) ; un prélèvement de ce contrat peut aussi arriver plus tard (reprise d'un contrat terminé) : le rembourser de même dès qu'il est constaté. `
          + `Chez Google, l'éditeur peut AUSSI arrêter le renouvellement : annuler l'abonnement dans la Play Console (Cancel subscription) dès cette demande ; l'aide de Google dit que l'abonné ne sera plus prélevé, et ce que l'annulation produit pendant un essai n'est pas décrit : rembourser quand même tout prélèvement de CE contrat. `
          + `Chez Google (sources lues le 04/12/2026, PREUVES §4-§5) : le rembourser ${googleTotal}${googleRefus}Boutique inconnue : vérifier d'abord laquelle ; si c'est Apple, le remboursement se demande à Apple.`)
      : apple
      ? `Pacevo ne rembourse PAS lui-même (contrat développeur d'Apple, Attachment 2 § 3.4) : l'abonné demande le remboursement à Apple. `
        + `À vérifier sous 14 jours dans RevenueCat (résiliation au motif CUSTOMER_SUPPORT). S'il n'a pas eu lieu, voir avec l'abonné et un juriste. `
        + `Les CGV promettent que NOUS mettons fin à l'accès une fois le remboursement fait : le webhook ne le retire seul que si la fin de la période est déjà passée ; sinon (journal « renouvellement peut-être actif »), le retirer à la main.`
      : `REMBOURSEMENT À FAIRE PAR NOUS, au plus tard 14 jours après la demande : les CGV (§6) et l'accusé le promettent (boutique ${etat.magasin ?? "inconnue"}). `
        + `Montant promis : la part du prix qui n'a pas servi (CGV §6). `
        + `Chez Google (sources lues le 04/12/2026, PREUVES §4-§5) : 1) remboursement PARTIEL sur le SITE de la Play Console (Manage account > Play apps order management, commande de l'abonné, Refund, interrupteur « Partial refunds ») ; saisir de préférence un POURCENTAGE, car le champ montant attend un montant HORS TAXES, pas le prix payé. La documentation de RevenueCat ne décrit qu'un remboursement total. `
        + `2) RevenueCat ne détecte un remboursement fait dans la Play Console que s'il révoque l'accès, et l'aide de Google ne dit pas qu'un partiel le fait : annuler ensuite l'abonnement dans la Play Console (Cancel subscription) pour qu'il ne soit plus prélevé, puis retirer l'accès à la main. L'aide de Google dit qu'un abonnement annulé ne peut pas être rétabli ; si un événement de réactivation (UNCANCELLATION) arrive quand même, le webhook rouvre Premium : revérifier l'accès. `
        + `Si le moyen de paiement refuse le partiel (l'aide de Google le prévoit) : rembourser EN ENTIER, dans les 14 jours (décision de Cyprien du 04/12/2026 : plus que la part promise par les CGV, mais à temps), ${googleTotal}`
        + googleRefus
        + `Boutique inconnue : vérifier d'abord laquelle ; si c'est Apple, Pacevo ne peut pas rembourser lui-même (voir avec un juriste). `
        + `Dans tous les cas, retirer l'accès s'il est encore ouvert.`;
    await envoyerEmail("retractation-editeur", {
      to: [dest], subject: `Rétractation (achat dans l'appli) : ${d.email}`,
      text: `${d.nom} (${d.email}) a renoncé le ${formatInstant(recueLe, "fr-FR", "Europe/Paris", { dateStyle: "long", timeStyle: "short" })} (heure de Paris) à son abonnement ${d.formule}, payé dans l'appli (${etat.magasin ?? "boutique inconnue"}), souscrit le ${etat.souscritLe}.\n`
        + `${qui}\n`
        + `Accusé de réception : ${envoi.ok ? "envoyé" : `NON ENVOYÉ (${envoi.erreur}) — à renvoyer`}.`,
    }, { userId: d.userId, url: URL });
  }

  return { statut: 200, corps: { ok: true, store: true, magasin: etat.magasin ?? null, essai, recueLe: recueLe.toISOString(), rembourseCentimes: null, email: d.email, accuse: envoi.ok } };
}
