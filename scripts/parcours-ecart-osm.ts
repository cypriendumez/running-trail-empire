/**
 * L'ÉCART ENTRE OPENSTREETMAP ET LE CATALOGUE : POURQUOI UNE RELATION SPORTIVE N'Y EST PAS (28/11/2026).
 *
 *   npx tsx scripts/parcours-ecart-osm.ts <dossier du recensement> <cache de l'import>
 *
 * Le recensement (`dep-XX.json` par département, `tuile-LAT_LON.json` par carré de 1°, réponses Overpass `out tags`) liste les
 * relations `type=route` sportives et les super-relations de France métropolitaine. Ce script les
 * range par RAISON (déjà au catalogue, sans nom, projet, GR® de la FFRandonnée, super-relation…) et
 * écrit les candidats restants dans le cache de l'import (`osm-region-recensement.json`), que
 * `parcours-importer.ts --regions recensement` mesure ensuite comme les autres (tracé, relief IGN,
 * doublons). Aucun appel réseau ici.
 */
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { raisonDeRetrait, typeSportif } from "./parcours-auditer";
import { marqueFfrandonnee } from "../src/lib/parcours/noms";

type Element = { type: string; id: number; tags?: Record<string, string>; center?: { lat: number; lon: number } };

/**
 * Le nom d'une relation : `name`, sinon son départ et son arrivée (`from`, `to`) — les étapes d'une
 * véloroute ou d'un réseau local n'ont souvent que ceux-là. Rien n'est inventé : sans l'un ni
 * l'autre, pas de nom (un tronçon de réseau, une liaison de points-nœuds).
 */
export function nomRelation(t: Record<string, string>): string {
  const n = t.name?.trim();
  if (n) return n;
  const de = t.from?.trim(), a = t.to?.trim();
  return de && a && de !== a ? `${de} – ${a}` : "";
}

/**
 * La raison pour laquelle une relation n'entre pas (ou pas encore) au catalogue ; `null` = candidate.
 * ⚠️ En France, les réseaux PÉDESTRES national, régional et international d'OSM (`nwn`, `rwn`, `iwn`)
 * sont pour l'essentiel des GR®, des GRP® et des chemins de Compostelle balisés par la FFRandonnée,
 * souvent sans le nom ni la référence du GR (« Culoz – Yenne », « Tour du Revermont ») : par
 * prudence, aucun n'est repris (28/11/2026).
 */
export function raisonEcart(e: Element, connus: Set<number>): string | null {
  const t = e.tags ?? {};
  if (e.type !== "relation") return "chemin, pas une relation (non importé)";
  if (connus.has(e.id)) return "déjà au catalogue";
  if (t.type === "superroute") return "super-relation (sentier en étapes)";
  if (t["network:type"] === "node_network" || /^\d+\s*-\s*\d+$/.test(t.ref ?? "")) return "liaison d'un réseau à points-nœuds";
  const nom = nomRelation(t);
  if (!nom) return "sans nom (ni départ ni arrivée)";
  // Un tronçon de sentier italien (balisage CAI rouge-blanc-rouge, « Cima Fourmier, bivio TOS625A… ») :
  // découpé d'une bifurcation à l'autre, comme une liaison de points-nœuds, et illisible ici.
  if (/white_stripe/.test(t["osmc:symbol"] ?? "") || /(?<![\p{L}])bivio(?![\p{L}])/iu.test(nom)) return "tronçon de sentier italien (CAI) entre deux bifurcations";
  // Un label fédéral (« VTT-FFC », Fédération française de cyclisme) : même prudence qu'avec la FFRandonnée.
  if (/(?<![\p{L}])FFC(?![\p{L}])|f[ée]d[ée]ration fran[çc]aise de cyclisme/iu.test(`${t.operator ?? ""} ${t["network:name"] ?? ""}`)) return "label d'une fédération (VTT-FFC)";
  const retrait = raisonDeRetrait(t);
  if (retrait) return retrait.replace(/\s*\(.*\)$/, "");
  if (marqueFfrandonnee(nom, t)) return "FFRandonnée (GR®, GRP®, PR® au nom, à la référence ou à l'opérateur)";
  if (/^(hiking|foot)$/.test(typeSportif(t) ?? "") && /^[nri]wn$/.test(t.network ?? "")) return "réseau pédestre national, régional ou international (GR®/GRP® probables)";
  return null;
}

if (process.argv[1]?.endsWith("parcours-ecart-osm.ts")) {
  const [dossier, cache] = process.argv.slice(2);
  const catalogue = JSON.parse(readFileSync("data/parcours_certifies.json", "utf8")) as { osm_id: number; osm_type?: string }[];
  const connus = new Set(catalogue.filter((p) => p.osm_type === "relation").map((p) => p.osm_id));
  const fichiers = readdirSync(dossier).filter((f) => /^(dep|tuile)-.+\.json$/.test(f)).sort();
  const vus = new Map<string, Element>();
  for (const f of fichiers) for (const e of JSON.parse(readFileSync(path.join(dossier, f), "utf8")) as Element[]) vus.set(`${e.type}/${e.id}`, e);
  const raisons: Record<string, number> = {};
  const parRoute: Record<string, Record<string, number>> = {};
  const candidats: { cle: string; source: "osm"; nom: string; osm: { id: number; route: string } }[] = [];
  for (const e of vus.values()) {
    const r = raisonEcart(e, connus) ?? "candidat (à mesurer)";
    raisons[r] = (raisons[r] ?? 0) + 1;
    const route = e.tags?.type === "superroute" ? "superroute" : (e.tags?.route ?? "?");
    (parRoute[route] ??= {})[r] = (parRoute[route][r] ?? 0) + 1;
    if (r.startsWith("candidat")) candidats.push({ cle: `osm-${e.id}`, source: "osm", nom: nomRelation(e.tags!), osm: { id: e.id, route: typeSportif(e.tags) ?? "hiking" } });
  }
  writeFileSync(path.join(cache, "osm-region-recensement.json"), JSON.stringify(candidats));
  console.log(JSON.stringify({ departements: fichiers.length, objets: vus.size, raisons, parRoute, candidats: candidats.length }, null, 1));
}
