// ─────────────────────────────────────────────────────────────────
//  QUEL COMPTE INTERVALS.ICU EST RELIÉ ? (24/12/2026)
//
//  L'écran d'autorisation d'intervals.icu ne demande qu'un clic quand le navigateur y est déjà
//  connecté, et Pacevo ne disait jamais QUEL compte venait d'être relié : sur un ordinateur
//  partagé, ou avec deux comptes, on se relie à un compte sans le savoir. Le nom est LU chez
//  intervals.icu à l'affichage, jamais gardé chez nous. Illisible : `null`, l'écran montre alors
//  l'identifiant seul. Jamais un nom supposé.
// ─────────────────────────────────────────────────────────────────
import { enteteIntervals } from "@/lib/intervals/auth";
import { fetchIntervals } from "@/lib/intervals/limite";

/** Le nom porté par la fiche d'un athlète intervals.icu, rogné et borné ; `null` s'il manque. */
export function nomDuCompte(athlete: unknown): string | null {
  const a = (athlete ?? null) as { name?: unknown; firstname?: unknown; lastname?: unknown } | null;
  if (!a || typeof a !== "object") return null;
  const texte = (v: unknown) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "");
  const nom = texte(a.name) || [texte(a.firstname), texte(a.lastname)].filter(Boolean).join(" ");
  return nom ? nom.slice(0, 80) : null;
}

/** Lit le nom du compte relié. `f` est injectable pour les tests. Ne lève jamais. */
export async function lireNomCompte(
  ids: { athleteId: string; apiKey: string },
  f: (url: string, init?: RequestInit) => Promise<Response> = fetchIntervals,
): Promise<string | null> {
  try {
    const res = await f(`https://intervals.icu/api/v1/athlete/${encodeURIComponent(ids.athleteId)}`, {
      headers: { Authorization: enteteIntervals(ids.apiKey) }, cache: "no-store", signal: AbortSignal.timeout(3_000),
    });
    if (!res.ok) return null;
    return nomDuCompte(await res.json().catch(() => null));
  } catch {
    return null;
  }
}
