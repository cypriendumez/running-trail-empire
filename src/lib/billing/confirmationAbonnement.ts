/**
 * LA CONFIRMATION DU CONTRAT, ENVOYÉE À L'ABONNÉ (C. conso. L221-13 ; audit du 18/12/2026).
 *
 * ⚠️ UN SEUL EXPÉDITEUR : LE WEBHOOK STRIPE, sur `customer.subscription.created`. C'est le seul
 * événement qui dit qu'un contrat existe, quelle que soit la page d'où il vient.
 *
 * ⚠️ UN ABONNEMENT, UN E-MAIL, MÊME QUAND STRIPE RÉÉMET : même verrou que l'accusé de
 * résiliation (`lib/billing/resiliation`). La trace (`notifications`, type
 * `abonnement_confirme`, clé = l'identifiant de l'abonnement) est posée AVANT l'envoi ; si
 * l'envoi échoue, elle est retirée et l'appelant répond 500 pour que Stripe réémette.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { emailConfirmationAbonnement } from "@/lib/billing/emailsAbonnement";
import { envoyerEmail } from "@/lib/email/envoyer";
import { EDITEUR } from "@/lib/brand/editeur";
import { statutEditeurPourLangue } from "@/lib/brand/statutEditeur";
import { mediateurConso } from "@/lib/brand/mediateur";
import { normLang } from "@/lib/i18n/translations";
import { journaliserEchecUneFois } from "@/lib/journal/echecServeur";
import { estErreurTransitoire } from "@/lib/cron/transitoire";

export const TYPE_ABONNEMENT_CONFIRME = "abonnement_confirme";

/**
 * Cet événement fait-il NAÎTRE un contrat à confirmer ?
 *  · `customer.subscription.created` déjà actif ou en essai (carte acceptée tout de suite) ;
 *  · `customer.subscription.updated` qui sort de `incomplete` (relecture du 18/12/2026) : un
 *    paiement validé plus tard (prélèvement SEPA, authentification 3-D Secure) crée l'abonnement
 *    `incomplete`, et AUCUN `created` ne revient quand il devient actif. Sans ce second cas, la
 *    confirmation légale ne partait jamais, sans une ligne nulle part.
 * Le verrou de `confirmerAbonnement` garantit un seul e-mail si les deux arrivent.
 */
export function naissanceDuContrat(type: string, statut: string, avant: Record<string, unknown> | null | undefined): boolean {
  if (!["active", "trialing"].includes(statut)) return false;
  if (type === "customer.subscription.created") return true;
  return type === "customer.subscription.updated" && avant?.status === "incomplete";
}

export type NouvelAbonnement = {
  userId: string;
  abonnement: string;
  formule: string;
  periode: "mois" | "an";
  prixCentimes: number;
  remisePct: number | null;
  /** Remise en montant fixe (centimes), quand le coupon n'est pas un pourcentage. */
  remiseCentimes?: number | null;
  souscritLe: Date;
  finEssai: string | null;
  prochaineEcheance: string | null;
};

export type IssueConfirmationAbonnement = { envoye: boolean; deja?: boolean; erreur?: string; reessayer?: boolean };

/** Envoie la confirmation du contrat, une fois par abonnement. Ne lève jamais. */
export async function confirmerAbonnement(admin: SupabaseClient, d: NouvelAbonnement): Promise<IssueConfirmationAbonnement> {
  const journal = (message: string) => journaliserEchecUneFois(admin, { source: "abonnement", userId: d.userId, url: "/api/stripe/webhook", message });
  try {
    const { data: deja, error: eDeja } = await admin.from("notifications").select("id")
      .eq("user_id", d.userId).eq("type", TYPE_ABONNEMENT_CONFIRME).eq("data->>abonnement", d.abonnement).maybeSingle();
    if (eDeja) {
      await journal(`Confirmation d'abonnement non vérifiée, rien envoyé (${d.abonnement}) : ${eDeja.message}`);
      return { envoye: false, erreur: eDeja.message, reessayer: true };
    }
    if (deja) return { envoye: false, deja: true };

    const { data: p, error: eProfil } = await admin.from("profiles")
      .select("email, preferred_language").eq("id", d.userId).maybeSingle();
    if (eProfil) {
      await journal(`Confirmation d'abonnement non envoyée, profil illisible (${d.abonnement}) : ${eProfil.message}`);
      return { envoye: false, erreur: eProfil.message, reessayer: true };
    }
    const profil = (p ?? {}) as { email?: string | null; preferred_language?: string | null };
    if (!profil.email) {
      // Personne à qui écrire : une réémission n'y changerait rien. Une trace, que l'éditeur lit.
      await journal(`Confirmation d'abonnement impossible : aucune adresse pour ${d.abonnement}`);
      return { envoye: false, erreur: "aucune adresse" };
    }

    const { data: trace, error: eTrace } = await admin.from("notifications").insert({
      user_id: d.userId, type: TYPE_ABONNEMENT_CONFIRME, title: "abonnement", body: "",
      data: { abonnement: d.abonnement, souscritLe: d.souscritLe.toISOString(), formule: d.formule, periode: d.periode, prixCentimes: d.prixCentimes, email: profil.email },
    }).select("id").single();
    if (eTrace || !trace) {
      await journal(`Confirmation d'abonnement non envoyée : trace non posée (${eTrace?.message ?? "aucune ligne"})`);
      return { envoye: false, erreur: eTrace?.message ?? "trace non posée", reessayer: true };
    }

    const lang = normLang(profil.preferred_language ?? "fr");
    const base = process.env.NEXT_PUBLIC_APP_URL || "https://pacevo.fr";
    const m = emailConfirmationAbonnement({
      lang, formule: d.formule, periode: d.periode, prixCentimes: d.prixCentimes, remisePct: d.remisePct, remiseCentimes: d.remiseCentimes ?? null,
      souscritLe: d.souscritLe, finEssai: d.finEssai, prochaineEcheance: d.prochaineEcheance,
      statut: statutEditeurPourLangue(lang), mediateur: mediateurConso(),
      lien: `${base}/dashboard/profile?onglet=abonnement`, lienConditions: `${base}/terms`,
    });
    const r = await envoyerEmail("abonnement", {
      to: [profil.email], subject: m.objet, text: m.texte, html: m.html, reply_to: EDITEUR.email,
    }, { userId: d.userId, url: "/api/stripe/webhook" });
    if (!r.ok) {
      const { error: eRetrait } = await admin.from("notifications").delete().eq("id", (trace as { id: string }).id);
      if (eRetrait) {
        await journal(`Confirmation d'abonnement NON ENVOYÉE et verrou resté posé : à renvoyer à la main (${d.abonnement}) — ${eRetrait.message}`);
        return { envoye: false, erreur: r.erreur };
      }
      // ⚠️ SEUL UN INCIDENT PASSAGER FAIT RÉÉMETTRE (relecture du 18/12/2026). Un refus définitif
      // (adresse invalide, domaine non vérifié : HTTP 4xx) échouerait pareil pendant trois jours,
      // et Stripe finirait par désactiver l'endpoint, celui qui donne aussi l'accès payé.
      if (!estErreurTransitoire(r.erreur, r.statut ?? null)) {
        await journal(`Confirmation d'abonnement REFUSÉE (${d.abonnement}), à envoyer à la main : ${r.erreur}`);
        return { envoye: false, erreur: r.erreur };
      }
      await journal(`Confirmation d'abonnement non envoyée (${d.abonnement}), Stripe réémettra : ${r.erreur}`);
      return { envoye: false, erreur: r.erreur, reessayer: true };
    }
    return { envoye: true };
  } catch (e) {
    const erreur = e instanceof Error ? e.message : String(e);
    await journal(`Confirmation d'abonnement en échec (${d.abonnement}) : ${erreur}`);
    return { envoye: false, erreur, reessayer: true };
  }
}
