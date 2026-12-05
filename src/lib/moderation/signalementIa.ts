import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { journaliserEchec, journaliserEchecUneFois } from "@/lib/journal/echecServeur";
import { emailEditeur } from "@/lib/admin/acces";
import { envoyerEmail } from "@/lib/email/envoyer";
import { esc } from "@/lib/notify/gabarit";
import { EDITEUR } from "@/lib/brand/editeur";
import { nettoyerPrecisions } from "./signaler";
import { EXTRAIT_IA_MAX, estFonctionIa, estMotifIa, type FonctionIa, type MotifIa } from "./signalementIaTypes";

/**
 * SIGNALER UNE RÉPONSE DE L'IA — la logique de `POST /api/signalements/ia` (03/12/2026).
 *
 * Google Play exige qu'un texte produit par l'IA puisse être signalé SANS quitter l'application.
 * Différences avec `signaler.ts` (contenus des inscrits) :
 *  · la ligne garde une COPIE du texte signalé (le cours et l'assistant ne sont gardés nulle part,
 *    et l'éditeur doit lire ce que l'IA a écrit) — c'est le texte que le coureur a reçu et qu'il
 *    choisit d'envoyer ; il est effacé avec son compte ;
 *  · l'e-mail à l'éditeur ne porte NI ce texte NI le nom : la fonction, le motif et le lien vers
 *    /admin/signalements (le texte peut parler de la santé du coureur) ;
 *  · la même réponse signalée deux fois par la même personne ne fait qu'une ligne (empreinte).
 * Tant que la migration 052 n'est pas passée, la route le DIT (503, journalisé), jamais un faux « merci ».
 */

export type CodeSignalementIa = "trop" | "invalide" | "pas_encore" | "panne";
export type ReponseSignalementIa = { status: number; body: { ok: true; deja: boolean } | { ok: false; code: CodeSignalementIa; error: string } };

export type DepsSignalementIa = {
  /** Client de la SESSION du signaleur (RLS appliquée). */
  sb: SupabaseClient;
  /** Client service role : journal seulement. */
  admin: SupabaseClient;
  userId: string;
  autoriser: (cle: string) => Promise<boolean>;
  /** Prévient l'éditeur d'un NOUVEAU signalement. Ne lève jamais. */
  prevenir: (s: { id: string | null; fonction: FonctionIa; motif: MotifIa }) => Promise<void>;
};

/** Au plus 10 par heure et par compte, comme les signalements de contenus. */
export const SIGNALEMENTS_IA_PAR_HEURE = 10;

const MESSAGES: Record<CodeSignalementIa, string> = {
  trop: "Trop de signalements d'un coup : réessaie dans un moment.",
  invalide: "Demande invalide",
  pas_encore: `Le signalement n'est pas encore activé. Écris-nous à ${EDITEUR.email} en attendant.`,
  panne: "Signalement momentanément impossible, réessaie dans un instant.",
};
const refus = (status: number, code: CodeSignalementIa): ReponseSignalementIa => ({ status, body: { ok: false, code, error: MESSAGES[code] } });

/** La table n'existe pas encore (migration 052 pas exécutée). */
export function tableSignalementsIaAbsente(e: { code?: string | null; message?: string | null } | null | undefined): boolean {
  if (!e) return false;
  return e.code === "42P01" || e.code === "PGRST205" || (/signalements_ia/.test(e.message ?? "") && /does not exist|schema cache|introuvable/i.test(e.message ?? ""));
}

/** Le texte de l'IA tel que reçu : sans caractères de contrôle, borné ; `null` s'il est vide. */
export function nettoyerExtrait(v: unknown): string | null {
  if (typeof v !== "string") return null;
  // eslint-disable-next-line no-control-regex
  const t = v.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim().slice(0, EXTRAIT_IA_MAX);
  return t || null;
}

export const empreinteExtrait = (t: string) => createHash("sha256").update(t).digest("hex");

export async function signalerIa(d: DepsSignalementIa, corps: unknown): Promise<ReponseSignalementIa> {
  if (!(await d.autoriser(`signaler-ia:${d.userId}`))) return refus(429, "trop");
  const b = (corps && typeof corps === "object" ? corps : {}) as { fonction?: unknown; motif?: unknown; extrait?: unknown; precisions?: unknown };
  const extrait = nettoyerExtrait(b.extrait);
  if (!estFonctionIa(b.fonction) || !estMotifIa(b.motif) || !extrait) return refus(400, "invalide");
  const fonction = b.fonction, motif = b.motif;

  // Écrit avec la SESSION : la politique de 052 (le signaleur n'insère que pour lui) s'applique.
  const { data, error } = await d.sb.from("signalements_ia").upsert(
    { signaleur: d.userId, fonction, motif, extrait, empreinte: empreinteExtrait(extrait), precisions: nettoyerPrecisions(b.precisions) },
    { onConflict: "signaleur,fonction,empreinte", ignoreDuplicates: true },
  ).select("id");
  if (error) {
    if (tableSignalementsIaAbsente(error)) {
      await journaliserEchecUneFois(d.admin, { source: "signalement", userId: d.userId, url: "/api/signalements/ia", message: "Table signalements_ia absente : migration 052 à exécuter" });
      return refus(503, "pas_encore");
    }
    await journaliserEchec(d.admin, { source: "signalement", userId: d.userId, url: "/api/signalements/ia", message: `Signalement d'IA non enregistré (${error.code ?? "?"}) : ${error.message}` });
    return refus(500, "panne");
  }
  const lignes = (data ?? []) as { id?: string }[];
  if (!lignes.length) return { status: 200, body: { ok: true, deja: true } };
  await d.prevenir({ id: lignes[0].id ?? null, fonction, motif });
  return { status: 200, body: { ok: true, deja: false } };
}

export const LIBELLE_FONCTION_IA: Record<FonctionIa, string> = {
  analyse_seance: "l'analyse d'une séance", bilan: "le bilan de la semaine", avis_coach: "un avis du coach",
  cours: "une réponse du cours", assistant: "une réponse de l'assistant d'aide", seance_du_jour: "la séance du jour",
};
export const LIBELLE_MOTIF_IA: Record<MotifIa, string> = {
  dangereux: "conseil dangereux pour la santé", faux: "information fausse", offensant: "propos choquant", autre: "autre",
};

/** Prévient l'éditeur par e-mail : la fonction et le motif, jamais le texte. Ne lève jamais. */
export async function prevenirEditeurIa(admin: SupabaseClient, userId: string, s: { id: string | null; fonction: FonctionIa; motif: MotifIa }): Promise<void> {
  const dest = emailEditeur();
  if (!dest) {
    await journaliserEchec(admin, { source: "signalement", userId, url: "/api/signalements/ia", message: "Signalement d'IA enregistré mais aucune adresse éditeur : e-mail non envoyé" });
    return;
  }
  const base = process.env.NEXT_PUBLIC_APP_URL || "https://pacevo.fr";
  const lien = `${base}/admin/signalements`;
  const quoi = `${LIBELLE_FONCTION_IA[s.fonction]} (motif : ${LIBELLE_MOTIF_IA[s.motif]})`;
  await envoyerEmail("signalement", {
    to: [dest],
    subject: "🚩 Réponse de l'IA signalée",
    text: `Un inscrit a signalé ${quoi}.\n\nÀ examiner : ${lien}`,
    html: `<div style="font-family:system-ui,-apple-system,sans-serif;max-width:540px;color:#18181b"><p style="font-size:15px">Un inscrit a signalé <b>${esc(quoi)}</b>.</p><p style="margin-top:20px"><a href="${esc(lien)}" style="background:#dc2626;color:#fff;text-decoration:none;padding:12px 22px;border-radius:10px;font-weight:600;display:inline-block">Examiner le signalement →</a></p></div>`,
  }, { userId, url: "/api/signalements/ia", meta: { signalement_ia: s.id } });
}
