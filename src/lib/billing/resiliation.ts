/**
 * LA RÉSILIATION ET SA CONFIRMATION (audit vente et consommation du 30/11/2026, B3).
 *
 * ⚠️ CE QUE LA LOI EXIGE (C. conso. L215-1-1, décret 2023-417, art. D215-1 à D215-3) : une
 * fonctionnalité « résilier votre contrat », directement accessible, une page récapitulative
 * puis une confirmation, et ENSUITE un accusé de réception sur support durable, avec la date
 * de fin et les effets. Le bouton est dans Profil → Abonnement (« Résilier mon abonnement »,
 * route `/api/stripe/resiliation`) ; l'accusé part D'ICI.
 *
 * ⚠️ UN SEUL EXPÉDITEUR : LE WEBHOOK STRIPE. Une résiliation peut venir du bouton Pacevo, du
 * portail Stripe ou du tableau de bord : toutes finissent en `customer.subscription.updated`
 * avec `cancel_at_period_end` qui passe à vrai. Envoyer aussi depuis la route aurait fait
 * partir deux e-mails, et le portail n'en aurait envoyé aucun.
 *
 * ⚠️ UNE DEMANDE, UN E-MAIL, MÊME QUAND STRIPE RÉÉMET. La trace (`notifications`, type
 * `resiliation`, clé = l'identifiant de l'événement Stripe) est posée AVANT l'envoi : elle
 * prouve l'information et sert de verrou. Si l'envoi échoue, elle est retirée et l'appelant
 * répond 500 : Stripe réémet l'événement, et l'accusé repart au passage suivant.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { emailConfirmationResiliation } from "@/lib/billing/emailsAbonnement";
import { envoyerEmail } from "@/lib/email/envoyer";
import { EDITEUR } from "@/lib/brand/editeur";
import { journaliserEchecUneFois } from "@/lib/journal/echecServeur";
import { estErreurTransitoire } from "@/lib/cron/transitoire";

export const TYPE_RESILIATION = "resiliation";

type AbonnementStripe = { cancel_at_period_end?: boolean | null; cancel_at?: number | null };

/**
 * Cet `customer.subscription.updated` porte-t-il une demande de résiliation QUI VIENT D'ÊTRE
 * POSÉE ? Oui si `cancel_at_period_end` passe de faux à vrai, ou si une date de fin
 * (`cancel_at`) apparaît. `avant` est `event.data.previous_attributes` : sans lui, on ne peut
 * pas savoir si c'est nouveau, et on ne renvoie pas un accusé à chaque notification.
 */
export function demandeDeResiliation(sub: AbonnementStripe, avant: Record<string, unknown> | null | undefined): boolean {
  if (!avant) return false;
  const finDePeriode = sub.cancel_at_period_end === true && avant.cancel_at_period_end === false;
  const dateDeFin = typeof sub.cancel_at === "number" && sub.cancel_at > 0 && "cancel_at" in avant && avant.cancel_at == null;
  return finDePeriode || dateDeFin;
}

export type DemandeResiliation = {
  userId: string;
  abonnement: string;
  /** Identifiant de l'événement Stripe : la clé du verrou (une réémission a le même). */
  evenement: string;
  formule: string;
  recueLe: Date;
  /** Dernier jour d'accès, AAAA-MM-JJ, ou `null`. */
  finAcces: string | null;
};

/** `reessayer` : l'appelant doit répondre 500 pour que Stripe réémette l'événement. */
export type IssueConfirmation = { envoye: boolean; deja?: boolean; erreur?: string; reessayer?: boolean };

/** Envoie l'accusé de résiliation, une fois. Ne lève jamais. */
export async function confirmerResiliation(admin: SupabaseClient, d: DemandeResiliation): Promise<IssueConfirmation> {
  const journal = (message: string) => journaliserEchecUneFois(admin, { source: "resiliation", userId: d.userId, url: "/api/stripe/webhook", message });
  try {
    // Déjà confirmée ? Sans réponse, on ne sait pas : on n'envoie rien et Stripe réémettra.
    const { data: deja, error: eDeja } = await admin.from("notifications").select("id")
      .eq("user_id", d.userId).eq("type", TYPE_RESILIATION).eq("data->>evenement", d.evenement).maybeSingle();
    if (eDeja) {
      await journal(`Confirmation de résiliation non vérifiée, rien envoyé (${d.abonnement}) : ${eDeja.message}`);
      return { envoye: false, erreur: eDeja.message, reessayer: true };
    }
    if (deja) return { envoye: false, deja: true };

    const { data: p, error: eProfil } = await admin.from("profiles")
      .select("email, preferred_language").eq("id", d.userId).maybeSingle();
    if (eProfil) {
      await journal(`Confirmation de résiliation non envoyée, profil illisible (${d.abonnement}) : ${eProfil.message}`);
      return { envoye: false, erreur: eProfil.message, reessayer: true };
    }
    const profil = (p ?? {}) as { email?: string | null; preferred_language?: string | null };
    if (!profil.email) {
      // Personne à qui écrire : une réémission n'y changerait rien. Une trace, que l'éditeur lit.
      await journal(`Confirmation de résiliation impossible : aucune adresse pour ${d.abonnement}`);
      return { envoye: false, erreur: "aucune adresse" };
    }

    // La trace AVANT l'envoi : preuve de l'information ET verrou contre un second e-mail.
    const { data: trace, error: eTrace } = await admin.from("notifications").insert({
      user_id: d.userId, type: TYPE_RESILIATION, title: "résiliation", body: "",
      data: { abonnement: d.abonnement, evenement: d.evenement, recueLe: d.recueLe.toISOString(), finAcces: d.finAcces, formule: d.formule, email: profil.email },
    }).select("id").single();
    if (eTrace || !trace) {
      await journal(`Confirmation de résiliation non envoyée : trace non posée (${eTrace?.message ?? "aucune ligne"})`);
      return { envoye: false, erreur: eTrace?.message ?? "trace non posée", reessayer: true };
    }

    const base = process.env.NEXT_PUBLIC_APP_URL || "https://pacevo.fr";
    const m = emailConfirmationResiliation({
      lang: profil.preferred_language ?? "fr", formule: d.formule, recueLe: d.recueLe, finAcces: d.finAcces,
      lien: `${base}/dashboard/profile?onglet=abonnement`,
    });
    const r = await envoyerEmail("resiliation", {
      to: [profil.email], subject: m.objet, text: m.texte, html: m.html, reply_to: EDITEUR.email,
    }, { userId: d.userId, url: "/api/stripe/webhook" });
    if (!r.ok) {
      // `envoyerEmail` a journalisé la cause (refus de Resend, réseau). On libère le verrou
      // pour que la réémission de Stripe renvoie l'accusé, et on dit ce qui reste à faire.
      const { error: eRetrait } = await admin.from("notifications").delete().eq("id", (trace as { id: string }).id);
      if (eRetrait) {
        await journal(`Accusé de résiliation NON ENVOYÉ et verrou resté posé : à renvoyer à la main (${d.abonnement}) — ${eRetrait.message}`);
        return { envoye: false, erreur: r.erreur };
      }
      // ⚠️ UN REFUS DÉFINITIF NE SE RÉESSAIE PAS (18/12/2026). Adresse refusée, domaine non
      // vérifié, clé invalide : Stripe réémettrait l'événement pendant trois jours pour le même
      // refus. Seul un échec passager (408, 429, 5xx, réseau) mérite la réémission ; le reste
      // va au journal pour un envoi à la main. Même règle que `confirmationAbonnement`.
      if (!estErreurTransitoire(r.erreur, r.statut ?? null)) {
        await journal(`Accusé de résiliation REFUSÉ (${d.abonnement}), à envoyer à la main : ${r.erreur}`);
        return { envoye: false, erreur: r.erreur };
      }
      await journal(`Accusé de résiliation non envoyé (${d.abonnement}), Stripe réémettra : ${r.erreur}`);
      return { envoye: false, erreur: r.erreur, reessayer: true };
    }
    return { envoye: true };
  } catch (e) {
    const erreur = e instanceof Error ? e.message : String(e);
    await journal(`Confirmation de résiliation en échec (${d.abonnement}) : ${erreur}`);
    return { envoye: false, erreur, reessayer: true };
  }
}
