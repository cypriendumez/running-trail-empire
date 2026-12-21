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

/**
 * Le réseau répond-il VRAIMENT ? `navigator.onLine` dit `true` avec un Wi-Fi sans Internet, et parfois
 * à l'ouverture sur iPhone. À demander avant tout `router.refresh()` : s'il échoue, Next recharge la page
 * entière, qui le redemande aussitôt, sans fin.
 */
export async function reseauRepond(delaiMs = 6000): Promise<boolean> {
  if (typeof navigator !== "undefined" && navigator.onLine === false) return false;
  const c = new AbortController(), minuterie = setTimeout(() => c.abort(), delaiMs);
  try {
    const r = await fetch("/version.json", { cache: "no-store", signal: c.signal });
    // Un portail Wi-Fi (hôtel, gare) redirige vers SA page, qui répond 200 : seule la vraie réponse de Pacevo compte.
    if (!r.ok || r.redirected) return false;
    const v = (await r.json()) as { commit?: unknown } | null;
    return typeof v?.commit === "string" && v.commit.length > 0;
  } catch { return false; } finally { clearTimeout(minuterie); }
}

/**
 * Au plus une relecture de page toutes les 30 s, comme la page hors ligne (`pacevo_relance`). La clé est COMMUNE
 * à SansReseau et à la page d'erreur : un frein posé par l'une retient l'autre. Freinée, une relecture n'est pas
 * reprogrammée : la page attend le prochain retour du réseau (`online`) ; c'est le prix d'un frein sans boucle.
 */
export const CLE_RELECTURE = "pacevo_relecture";
export const REPIT_RELECTURE_MS = 30_000;
type Stockage = Pick<Storage, "getItem" | "setItem">;
/** La page peut-elle être relue maintenant ? Si oui, on le note : une relecture qui échoue ne repart pas avant 30 s. */
export function relectureAutorisee(stockage: Stockage | null = typeof sessionStorage !== "undefined" ? sessionStorage : null, maintenant = Date.now()): boolean {
  try {
    if (!stockage) return true;
    if (maintenant - Number(stockage.getItem(CLE_RELECTURE) || 0) < REPIT_RELECTURE_MS) return false;
    stockage.setItem(CLE_RELECTURE, String(maintenant));
  } catch { /* stockage refusé : la vérification du réseau reste le premier garde */ }
  return true;
}

/** Les essais après un retour du réseau : tout de suite, puis 5, 15 et 45 s (le DNS répond souvent après `online`). */
export const ESSAIS_MS = [0, 5_000, 15_000, 45_000];

/**
 * Relire la page quand le réseau répond VRAIMENT, en réessayant quelques fois, jamais plus d'une fois par 30 s.
 * `garde` : faux, on n'essaie plus (page Enregistrer pendant une course). Renvoie de quoi tout annuler (démontage).
 */
export function relireQuandLeReseauRepond(
  agir: () => void,
  garde: () => boolean = () => true,
  o: { repond?: () => Promise<boolean>; planifier?: (f: () => void, ms: number) => unknown; annuler?: (id: unknown) => void; stockage?: Stockage | null } = {},
): () => void {
  const repond = o.repond ?? (() => reseauRepond());
  const planifier = o.planifier ?? ((f, ms) => setTimeout(f, ms));
  const annuler = o.annuler ?? ((id) => clearTimeout(id as ReturnType<typeof setTimeout>));
  let parti = false, minuterie: unknown = null;
  const essai = (i: number) => {
    minuterie = planifier(async () => {
      if (parti || !garde()) return;
      const oui = await repond();
      if (parti || !garde()) return;
      if (oui) { if (relectureAutorisee(o.stockage === undefined ? undefined : o.stockage)) agir(); return; }
      if (i + 1 < ESSAIS_MS.length) essai(i + 1);
    }, ESSAIS_MS[i]);
  };
  essai(0);
  return () => { parti = true; if (minuterie !== null) annuler(minuterie); };
}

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
