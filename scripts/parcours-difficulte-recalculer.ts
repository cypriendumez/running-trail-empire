/**
 * RECALCULE LA DIFFICULTÉ DE TOUT LE CATALOGUE PAR LA RÈGLE UNIQUE, SANS RIEN REMESURER.
 *
 *   npx tsx scripts/parcours-difficulte-recalculer.ts            # à blanc : rapport seul
 *   npx tsx scripts/parcours-difficulte-recalculer.ts --ecrire   # écrit data/parcours_certifies.json
 *   puis : npx tsx scripts/parcours-compacter.ts
 *
 * Pourquoi (06/12/2026) : le plancher de pente (`difficulteEffort`, `src/lib/trail/effort.ts`)
 * change la difficulté de parcours déjà mesurés. Leur distance et leur relief ne bougent pas :
 * seule la difficulté est recalculée, à partir des valeurs déjà dans le catalogue. Aucun réseau,
 * aucune base : seul le fichier du dépôt change.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { SPEED, difficulteEffort, type SportEffort } from "../src/lib/trail/effort";

const SOURCE = "data/parcours_certifies.json";
type Parcours = { nom: string; sport: string; distance_km: number; denivele_positif_m?: number; denivele_negatif_m?: number; difficulte?: string };

const catalogue: Parcours[] = JSON.parse(readFileSync(SOURCE, "utf8"));
const changements: Record<string, number> = {};
for (const p of catalogue) {
  const sport: SportEffort = p.sport in SPEED ? (p.sport as SportEffort) : "Randonnée";
  const nouvelle = difficulteEffort(sport, p.distance_km, p.denivele_positif_m ?? 0, p.denivele_negatif_m ?? 0);
  if (nouvelle !== p.difficulte) {
    const k = `${p.difficulte ?? "∅"} → ${nouvelle}`;
    changements[k] = (changements[k] ?? 0) + 1;
    p.difficulte = nouvelle;
  }
}
const total = Object.values(changements).reduce((a, b) => a + b, 0);
console.log(`${catalogue.length} parcours, ${total} difficulté(s) changée(s)`, changements);
if (process.argv.includes("--ecrire")) {
  writeFileSync(SOURCE, JSON.stringify(catalogue));
  console.log(`écrit : ${SOURCE} (lancer ensuite scripts/parcours-compacter.ts)`);
} else console.log("à blanc : rien d'écrit (--ecrire pour écrire)");
