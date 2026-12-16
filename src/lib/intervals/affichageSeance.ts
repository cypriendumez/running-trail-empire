// ─────────────────────────────────────────────────────────────────────────────
//  LES NOMBRES DE LA PAGE SYNC MONTRE, DANS LA LANGUE DU COUREUR (16/12/2026).
//
//  Constaté sur pacevo.fr/dashboard/sync : « 10.0 km », « 9.0cm osc », « 7.4h » en français —
//  `toFixed` écrit toujours un point, et l'unité était collée au nombre. Ici, `Intl.NumberFormat`
//  dans la langue de l'écran, et une espace insécable fine avant l'unité (« 9,0 cm »). Les dates
//  passent par `formatDateCivile` (lib/time) : jamais l'ISO brut « 2026-12-15 ».
//
//  Module PUR, sans DOM : importé par la page, éprouvé par tests/sync-montre.crash.test.ts.
// ─────────────────────────────────────────────────────────────────────────────

/** Espace insécable fine (U+202F) : l'unité ne part jamais seule à la ligne. */
export const ESPACE_UNITE = " ";

/** `v` avec `decimales` chiffres après la virgule, dans la langue `lang`. Absent ou illisible : « — ». */
export function nombre(v: number | null | undefined, lang: string, decimales = 0): string {
  if (typeof v !== "number" || !Number.isFinite(v)) return "—";
  return new Intl.NumberFormat(lang || "fr", { minimumFractionDigits: decimales, maximumFractionDigits: decimales }).format(v);
}

/** « 9,0 cm », « 10.4 km »… Absent : « — », sans unité (on n'écrit pas « — cm »). */
export function avecUnite(v: number | null | undefined, unite: string, lang: string, decimales = 0): string {
  const n = nombre(v, lang, decimales);
  return n === "—" ? n : `${n}${ESPACE_UNITE}${unite}`;
}
