/**
 * AJOUTER AUX TRACÉS GARDÉS (data/traces) CEUX DES NOUVEAUX PARCOURS, SANS TOUCHER AUX AUTRES.
 *
 *   npx tsx scripts/parcours-traces-ajouter.ts <traces-ajouts.jsonl> [--ecrire]
 *
 * 28/11/2026 : `parcours-traces-extraire.ts` RECONSTRUIT les 128 tranches à partir de ses caches
 * (OSM, plus de 500 Mo, et IGN) ; lancé sans eux, il viderait les tracés déjà gardés. Ce script ne fait
 * qu'ajouter : chaque tranche est relue, les tracés des parcours ajoutés par l'import y sont insérés
 * (`{ id, c }`, écrits par `parcours-importer.ts --ecrire`), contrôlés comme les autres (`aGarder` :
 * simplifiés à 4 m, longueur à 15 % de la distance du catalogue). Un tracé déjà gardé n'est jamais
 * remplacé ; un parcours dont le tracé est refusé est compté, et le contrôle du catalogue
 * (tests/parcours-catalogue.test.ts : « chaque parcours a son tracé gardé ») le verra.
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { gzipSync, gunzipSync } from "node:zlib";
import { trancheDe, TRANCHES, dossierTraces } from "../src/lib/parcours/tracesStockees";
import { aGarder } from "./parcours-traces-extraire";

type LL = [number, number];

/** Les tranches avec les ajouts ; rien de déjà gardé n'est remplacé (pur : testé). */
export function ajouter(tranches: Record<string, string>[], ajouts: { id: number; c: LL[] }[], distances: Map<number, number>) {
  const bilan: Record<string, number> = {};
  const n = (k: string) => { bilan[k] = (bilan[k] ?? 0) + 1; };
  for (const a of ajouts) {
    const t = tranches[trancheDe(a.id)];
    if (t[String(a.id)]) { n("déjà gardé (laissé tel quel)"); continue; }
    const km = distances.get(a.id);
    if (km == null) { n("absent du catalogue"); continue; }
    const r = aGarder(a.c, km);
    if ("refus" in r) { n(r.refus); continue; }
    t[String(a.id)] = r.ok;
    n("gardé");
  }
  return bilan;
}

if (process.argv[1]?.endsWith("parcours-traces-ajouter.ts")) {
  const fichier = process.argv[2];
  const ajouts = readFileSync(fichier, "utf8").split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l) as { id: number; c: LL[] });
  const catalogue = JSON.parse(readFileSync("data/parcours_certifies.json", "utf8")) as { osm_id: number; distance_km: number }[];
  const distances = new Map(catalogue.map((p) => [p.osm_id, p.distance_km]));
  const dossier = dossierTraces();
  const tranches = Array.from({ length: TRANCHES }, (_, t) => JSON.parse(gunzipSync(readFileSync(path.join(dossier, `${t}.json.gz`))).toString("utf8")) as Record<string, string>);
  const avant = tranches.reduce((s, o) => s + Object.keys(o).length, 0);
  const bilan = ajouter(tranches, ajouts, distances);
  const apres = tranches.reduce((s, o) => s + Object.keys(o).length, 0);
  console.log(JSON.stringify({ ajouts: ajouts.length, bilan, tracesAvant: avant, tracesApres: apres }, null, 1));
  // Un tracé refusé laisserait un parcours AJOUTÉ sans tracé gardé : rien n'est écrit (troisième relecture).
  const refuses = Object.entries(bilan).filter(([k]) => k !== "gardé" && k !== "déjà gardé (laissé tel quel)");
  if (refuses.length && process.argv.includes("--ecrire")) {
    console.error(`refus : ${refuses.map(([k, n]) => `${n} ${k}`).join(", ")} — rien n'est écrit (retirer ces parcours du catalogue, ou les retracer)`);
    process.exit(1);
  }
  if (process.argv.includes("--ecrire")) {
    tranches.forEach((o, t) => writeFileSync(path.join(dossier, `${t}.json.gz`), gzipSync(JSON.stringify(o), { level: 9 })));
    console.log(`écrit : ${dossier} (${TRANCHES} tranches, +${apres - avant} tracés)`);
  }
}
