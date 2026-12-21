/**
 * LES PAGES QUI S'OUVRENT SANS RÉSEAU (21/12/2026). Même liste que `PAGES_GARDEES` dans
 * `public/sw.js` (un service worker n'importe rien) : `tests/sans-reseau.crash.test.ts` les compare.
 */
export const PAGES_GARDEES = ["/dashboard/ghost-runner", "/dashboard", "/dashboard/calendrier"] as const;

/** À quel compte appartiennent les pages gardées sur ce téléphone, et de quand elles datent. */
export const CLE_GARDE = "pacevo_pages_gardees_v3";
/**
 * La réponse d'un worker À JOUR quand tout est gardé (`VERSION` de `public/sw.js`). Après une mise en
 * ligne, l'ancien worker répond encore quelques secondes, puis ses caches sont effacés : le croire,
 * c'était se dire « prêt » avec un téléphone vide.
 */
export const REPONSE_PRET = "ok pacevo-v3";
/** On ne les redemande pas plus souvent : chaque garde fait calculer trois pages au serveur. */
export const REPIT_GARDE_MS = 30 * 60_000;

/** Sans réseau, que faire d'un lien touché ? `null` : on n'y touche pas (autre site, même page, téléphone…). */
export function sortDuLien(href: string, ici: { origin: string; pathname: string }): { type: "ouvrir"; chemin: string } | { type: "bloquer" } | null {
  let u: URL;
  try { u = new URL(href, ici.origin + ici.pathname); } catch { return null; }
  if (u.origin !== ici.origin) return null; // tel:, sms:, mailto:, autre site
  if (u.pathname === ici.pathname) return null; // ancre ou réglage de la même page
  return (PAGES_GARDEES as readonly string[]).includes(u.pathname) ? { type: "ouvrir", chemin: u.pathname + u.search + u.hash } : { type: "bloquer" };
}

/** Faut-il (re)garder les pages ? Un autre compte sur ce téléphone : toujours, et on efface d'abord. */
export function gardeAFaire(brut: string | null, compte: string, maintenant: number): { garder: boolean; oublier: boolean } {
  let g: { compte?: unknown; quand?: unknown } | null = null;
  try { g = brut ? JSON.parse(brut) : null; } catch { /* illisible : on refait */ }
  if (!g || g.compte !== compte) return { garder: true, oublier: true };
  const age = maintenant - Number(g.quand);
  return { garder: !(age >= 0 && age < REPIT_GARDE_MS), oublier: false };
}
