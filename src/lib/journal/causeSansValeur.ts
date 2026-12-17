// ─────────────────────────────────────────────────────────────────────────────
//  LA CAUSE D'UNE ÉCRITURE REFUSÉE, SANS CE QUE LE COUREUR A SAISI.
//
//  Constaté le 17/12/2026 (relecture vie privée) : l'inscription envoyait au journal le
//  `message` brut de PostgREST. Postgres y recopie la valeur refusée
//  (`invalid input syntax for type integer: "…"`, `Failing row contains (…)`) : un âge, une
//  FC, une pathologie déclarée partaient dans `error_logs`. Le CODE dit ce qui casse, le NOM
//  DE COLONNE dit quoi réparer : rien d'autre ne part. Pur, utilisable côté navigateur.
// ─────────────────────────────────────────────────────────────────────────────

export function causeSansValeur(e: { code?: unknown; message?: unknown } | null | undefined): string {
  const code = typeof e?.code === "string" && /^[A-Z0-9]{3,8}$/i.test(e.code) ? e.code : "?";
  const message = typeof e?.message === "string" ? e.message : "";
  // PGRST204 : « Could not find the 'x' column of 'profiles' » ; 42703 : « column "x" of relation … ».
  const colonne = message.match(/the '([A-Za-z0-9_]{1,63})' column/)?.[1]
    ?? message.match(/column "([A-Za-z0-9_]{1,63})"/)?.[1] ?? null;
  return colonne ? `code ${code} · colonne ${colonne}` : `code ${code}`;
}
