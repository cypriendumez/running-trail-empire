// ─────────────────────────────────────────────────────────────────────────────
//  LE PLAN DU MATIN (Premium et essai, 21/12/2026)
//  Quand la VFC ou le sommeil de la nuit arrivent après le passage de nuit, la journée est
//  recalée une fois (lib/intervals/syncAndCoach › replanSiNuitArrivee). Ce module dit ce qui a
//  changé, pour que le coureur le lise : « ta nuit a changé ta séance » ou « ta nuit confirme ».
//  Rien d'inventé : seulement les titres écrits avant et après, et le niveau de forme du moteur.
// ─────────────────────────────────────────────────────────────────────────────

export type RecalageNuit = {
  jour: string;
  /** Titre(s) de la séance du jour avant la nuit, « + » entre deux créneaux ; null = jour sans séance. */
  avant: string | null;
  apres: string | null;
  change: boolean;
  /** Le niveau de forme du moteur après la nuit (`readiness.level`). */
  forme: string | null;
};

const titresDu = (jour: string, seances: readonly { date: string; title: string }[]) => {
  const t = seances.filter((s) => String(s.date).slice(0, 10) === jour).map((s) => s.title.trim()).filter(Boolean);
  // Triés : deux créneaux lus dans un autre ordre ne sont pas un changement (relecture du 21/12/2026).
  // La comparaison ne porte que sur le TITRE de la séance.
  return t.length ? [...t].sort((a, b) => a.localeCompare(b)).join(" + ") : null;
};

export function recalageDeLaNuit(
  jour: string,
  avant: readonly { date: string; title: string }[],
  apres: readonly { date: string; title: string }[],
  forme: string | null | undefined,
): RecalageNuit {
  const a = titresDu(jour, avant), b = titresDu(jour, apres);
  return { jour, avant: a, apres: b, change: a !== b, forme: forme ?? null };
}

/** Le recalage à montrer AUJOURD'HUI seulement (celui d'hier ne dit plus rien). */
export function recalageDuJour(etat: unknown, aujourdhui: string): RecalageNuit | null {
  const r = (etat as { nuitRecalee?: Partial<RecalageNuit> } | null)?.nuitRecalee;
  if (!r || r.jour !== aujourdhui || typeof r.change !== "boolean") return null;
  return { jour: r.jour, avant: r.avant ?? null, apres: r.apres ?? null, change: r.change, forme: r.forme ?? null };
}
