/**
 * L'ÉCART ENTRE OPENSTREETMAP ET LE CATALOGUE : POURQUOI UNE RELATION SPORTIVE N'Y EST PAS (28/11/2026).
 *
 *   npx tsx scripts/parcours-ecart-osm.ts <dossier du recensement> <cache de l'import>
 *
 * Le recensement (`dep-XX.json`, une réponse Overpass `out tags center` par département) liste les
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

/** La raison pour laquelle une relation n'entre pas (ou pas encore) au catalogue ; `null` = candidate. */
export function raisonEcart(e: Element, connus: Set<number>): string | null {
  const t = e.tags ?? {};
  if (e.type !== "relation") return "chemin, pas une relation (non importé)";
  if (connus.has(e.id)) return "déjà au catalogue";
  if (t.type === "superroute") return "super-relation (sentier en étapes)";
  if (!t.name?.trim()) return "sans nom";
  const retrait = raisonDeRetrait(t);
  if (retrait) return retrait.replace(/\s*\(.*\)$/, "");
  if (marqueFfrandonnee(t.name, t)) return "FFRandonnée (GR®, GRP®, PR® au nom, à la référence ou à l'opérateur)";
  return null;
}

if (process.argv[1]?.endsWith("parcours-ecart-osm.ts")) {
  const [dossier, cache] = process.argv.slice(2);
  const catalogue = JSON.parse(readFileSync("data/parcours_certifies.json", "utf8")) as { osm_id: number; osm_type?: string }[];
  const connus = new Set(catalogue.filter((p) => p.osm_type === "relation").map((p) => p.osm_id));
  const fichiers = readdirSync(dossier).filter((f) => /^dep-.+\.json$/.test(f)).sort();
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
    if (r.startsWith("candidat")) candidats.push({ cle: `osm-${e.id}`, source: "osm", nom: e.tags!.name, osm: { id: e.id, route: typeSportif(e.tags) ?? "hiking" } });
  }
  writeFileSync(path.join(cache, "osm-region-recensement.json"), JSON.stringify(candidats));
  console.log(JSON.stringify({ departements: fichiers.length, objets: vus.size, raisons, parRoute, candidats: candidats.length }, null, 1));
}
