// ─────────────────────────────────────────────────────────────────────────────
//  D'OÙ VIENT LE TEMPS PASSÉ EN ZONE 3 ET PLUS ? (21/12/2026)
//
//  ⚠️ « TES FOOTINGS SONT COURUS TROP VITE » S'AFFICHAIT À TOUT COUP au-delà de 25 %. Cas réel : deux sorties
//  rapides courues hors du plan portaient près des deux tiers de ce temps. Le conseil (« ralentis tes
//  footings ») visait donc la mauvaise cause. Le total compte toujours autant dans le budget de qualité :
//  seule l'explication change.
//
//  Une sortie rapide se reconnaît au temps passé en ZONE 4 ET PLUS. Un footing trop soutenu reste en zone 3 ;
//  la FC moyenne ne les sépare pas (170 et 174 dans le cas réel).
// ─────────────────────────────────────────────────────────────────────────────

export type CauseIntensite = "footings" | "sorties" | "qualites";

/** Une sortie est ce que le plan demandait (« qualite »), un footing (« footing »), ou une sortie rapide de plus. */
export type NatureSortie = "footing" | "rapide" | "qualite";

/** Temps en zone 4 et plus à partir duquel une sortie est « rapide » : 8 minutes, une petite séance dure. */
export const SORTIE_RAPIDE_Z4_SEC = 8 * 60;
/** Sortie longue ou trail : la dérive et les montées poussent la FC en zone 4, il en faut aussi 15 % de la durée. */
export const PART_Z4_LONGUE = 0.15;

const somme = (z: readonly (number | null | undefined)[]) => z.reduce<number>((a, b) => a + (Number(b) || 0), 0);

/** Assez de zone 4 et plus pour compter comme une séance dure. */
export function zone4Dure(zones: readonly (number | null)[] | null | undefined, longue = false): boolean {
  const z4 = somme((zones ?? []).slice(3));
  return z4 >= SORTIE_RAPIDE_Z4_SEC && (!longue || z4 >= PART_Z4_LONGUE * somme(zones ?? []));
}

/**
 * Les jours durs qui honorent une qualité prescrite : chacune prend la sortie dure la plus proche, à `tolerance`
 * jours près, et une seule. Les autres sorties dures sont bien des sorties en plus.
 */
export function qualitesHonorees(prescrites: readonly string[], dures: readonly string[], tolerance: number): Set<string> {
  const t = (d: string) => Date.parse(`${d.slice(0, 10)}T12:00:00Z`) / 86400000;
  const libres = new Set(dures.map((d) => d.slice(0, 10))), prises = new Set<string>();
  // Les paires les plus proches d'abord : une séance faite à son jour ne se fait pas prendre par sa voisine.
  const paires = [...new Set(prescrites.map((p) => p.slice(0, 10)))].flatMap((p) => [...libres].map((d) => ({ p, d, e: Math.abs(t(p) - t(d)) })))
    .filter((x) => x.e <= tolerance).sort((a, b) => a.e - b.e || (a.d < b.d ? -1 : 1));
  const servies = new Set<string>();
  for (const { p, d } of paires) if (!servies.has(p) && !prises.has(d)) { servies.add(p); prises.add(d); }
  return prises;
}

/**
 * La cause principale. Les séances dures ne sont accusées que si elles portent PLUS de la moitié du temps
 * intense et restent MINORITAIRES : qui court vite à chaque sortie n'a pas de footings, et le conseil
 * « ralentis » est alors le bon. Dans le doute, « footings », le message d'avant. Entre les sorties en plus et
 * les séances du plan, celles qui pèsent le plus : on ne reproche pas ses séances à qui suit son plan.
 */
export function causeIntensite(sorties: readonly { zones: readonly (number | null)[]; nature: NatureSortie }[]): CauseIntensite {
  const intense = (n?: NatureSortie) => sorties.filter((s) => !n || s.nature === n).reduce((a, s) => a + somme(s.zones.slice(2)), 0);
  const dures = sorties.filter((s) => s.nature !== "footing").length;
  if (!dures || dures * 2 >= sorties.length || (intense() - intense("footing")) * 2 <= intense()) return "footings";
  return intense("rapide") > intense("qualite") ? "sorties" : "qualites";
}

/**
 * LA MÊME SÉANCE NE COÛTE PAS DEUX FOIS. Le décrochage d'une série et la part d'intensité retiraient chacun une
 * séance de qualité, même quand la part ne dépassait le seuil QUE par cette série. Vrai si, sans la séance de la
 * série, la part repasse au seuil ou en dessous.
 */
export function intensiteDueALaSerie(sorties: readonly { date: string; zones: readonly (number | null)[] }[], dateSerie: string | null | undefined, seuilPct: number): boolean {
  if (!dateSerie) return false;
  const pct = (l: typeof sorties) => {
    const total = l.reduce((a, s) => a + somme(s.zones), 0);
    return total > 0 ? (100 * l.reduce((a, s) => a + somme(s.zones.slice(2)), 0)) / total : null;
  };
  const reste = sorties.filter((s) => s.date.slice(0, 10) !== dateSerie.slice(0, 10));
  if (reste.length === sorties.length) return false;
  const p = pct(reste);
  return p != null && Math.round(p) <= seuilPct;
}
