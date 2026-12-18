import { FILTRES, sansFauxAmis } from "@/lib/news/rubriques";

/** Les rubriques qu'un article du fil peut porter en étiquette. */
export type CatArticle = "running" | "trail" | "ultra" | "marathon" | "gear" | "nutrition";

/**
 * LA RUBRIQUE D'UN ARTICLE, DÉDUITE DE SON TITRE : l'étiquette et la photo de sa carte.
 *
 * Ordre : du plus spécifique au plus général. Les filtres « Nutrition » et « Matériel »
 * viennent de `rubriques`, la même source que l'agrégateur et la lettre (une copie avait
 * divergé et rangeait l'alimentation en « Matériel »).
 *
 * ⚠️ Le titre est lu SANS ses faux amis (16/12/2026) : « Portland Trail Blazers - Denver
 * Nuggets en direct - Basket - NBA » sortait « Matériel » (« Basket ») et, sans cela,
 * aurait sorti « Trail ». Vivait dans `CommunityFeed` : ici pour être testée.
 */
export function categorieDe(titre: string): CatArticle {
  const t = sansFauxAmis(titre);
  const s = t.toLowerCase();
  if (FILTRES.nutrition?.test(t)) return "nutrition";
  // Matériel avant le reste : un test de chaussure peut contenir « trail » ou « marathon ».
  if (FILTRES.gear?.test(t)) return "gear";
  if (/ultra|utmb|\b100\s?km\b|\b100\s?miles\b|ultramarathon|ultra-?trail|backyard|diagonale des fous|grand raid|tor des|western states|barkley|hardrock|\b6000d\b|\b160\s?km|endurance extr/.test(s)) return "ultra";
  if (/trail|sentier|montagne|\bmont\b|kilom[èe]tre vertical|\bkv\b|verticale|skyrace|sky\s?running|d[ée]nivel[ée]|single\s?track|for[êe]t|cross\b/.test(s)) return "trail";
  if (/marathon|semi[- ]?marathon|\bsemi\b|42\s?km|42[.,]195|21\s?km|21[.,]1|record.*(marathon|route)/.test(s)) return "marathon";
  return "running";
}
