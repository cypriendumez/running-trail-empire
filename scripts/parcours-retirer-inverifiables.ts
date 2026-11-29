/**
 * RETIRER DU CATALOGUE LES PARCOURS QU'ON NE PEUT PAS VÉRIFIER (audit de la nuit du 28/11/2026).
 *
 *   npx tsx scripts/parcours-retirer-inverifiables.ts --france part-france.json            # à blanc
 *   npx tsx scripts/parcours-retirer-inverifiables.ts --france part-france.json --ecrire   # catalogue
 *   puis : npx tsx scripts/parcours-compacter.ts
 *
 * Trois raisons, et seulement trois :
 *  - le relief n'a pas pu être mesuré à l'IGN RGE ALTI (`confiance_denivele` ≠ « IGN RGE ALTI ») : son
 *    dénivelé vient d'une collecte ancienne dont on ne connaît ni la méthode ni la licence. L'afficher,
 *    c'est présenter comme une mesure une valeur invérifiable (« Tour du Mont Blanc » : 8 594 m) ;
 *  - le tracé est surtout à l'ÉTRANGER : moins d'un quart de ses points en France d'après l'API Géo
 *    de l'État (`--france`, 20 points par tracé). Pacevo propose des parcours en France ; une fiche
 *    « Haut-Rhin » pour un sentier allemand est fausse.
 *  - une BOUCLE NOMMÉE (« Circuit… », « Boucle… », « Tour… ») dont le tracé ne se referme pas : ses bouts
 *    sont à plus de 500 m, il manque un morceau dans OpenStreetMap. La ranger en « aller simple »
 *    contredirait son nom ; la montrer, c'est montrer un morceau de parcours, ce que la carte refuse
 *    déjà (`/api/parcours/geometry`). Une « boucle » sans nom de boucle devient un aller simple
 *    (`parcours-corriger-coherence.ts`).
 * Un parcours absent du fichier `--france` n'est jamais retiré pour la seconde raison (rien n'est supposé).
 */
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { arreterSiDepasse, seuil } from "./garde-fous";
import { traceStockee } from "../src/lib/parcours/tracesStockees";
import { metres } from "./parcours-audit-complet";

export const PART_FRANCE_MIN = 0.25;
export const BOUCLE_OUVERTE_M = 500;
export const NOM_DE_BOUCLE = /(?<![\p{L}\d])(boucle|circuit|tour|ronde|circulaire|loop)(?![\p{L}\d])/iu;
type P = { osm_id: number; nom: string; confiance_denivele?: string; type_parcours?: string };

/** La raison de retirer un parcours, ou `null` (pur : testé). */
export function raisonDeRetrait(p: P, partFrance: number | undefined, ecartBoutsM?: number | null): string | null {
  if (p.confiance_denivele !== "IGN RGE ALTI") return "relief non mesurable à l'IGN (valeur d'origine inconnue)";
  if (p.type_parcours === "Boucle" && NOM_DE_BOUCLE.test(p.nom) && typeof ecartBoutsM === "number" && ecartBoutsM > BOUCLE_OUVERTE_M) {
    return `boucle dont le tracé ne se referme pas (bouts à ${Math.round(ecartBoutsM)} m) : tracé incomplet`;
  }
  if (typeof partFrance === "number" && Number.isFinite(partFrance) && partFrance < PART_FRANCE_MIN) {
    return `tracé à ${Math.round((1 - partFrance) * 100)} % hors de France`;
  }
  return null;
}

if (process.argv[1]?.endsWith("parcours-retirer-inverifiables.ts")) {
  const SOURCE = "data/parcours_certifies.json";
  const i = process.argv.indexOf("--france");
  const fichier = i > 0 ? process.argv[i + 1] : "";
  if (!fichier || !existsSync(fichier)) { console.error("--france <fichier> manquant : la part en France de chaque tracé est requise"); process.exit(1); }
  // Le fichier ne couvre que les tracés CONTRÔLÉS (départs hors commune, frontaliers) : un absent n'est jamais
  // retiré. Ses valeurs, elles, doivent être des parts lues (0 à 1) ; un point sans réponse de l'API Géo n'y
  // est jamais compté « étranger » (le relevé s'arrête sur un échec). Une valeur illisible : rien n'est écrit.
  const lignes = JSON.parse(readFileSync(fichier, "utf8")) as { id: number; partFrance: number }[];
  const illisibles = lignes.filter((x) => !Number.isInteger(x.id) || typeof x.partFrance !== "number" || !(x.partFrance >= 0 && x.partFrance <= 1));
  if (illisibles.length) { console.error(`--france : ${illisibles.length} lignes illisibles (identifiant ou part hors de 0 à 1) ; rien n'est retiré.`); process.exit(1); }
  const part = new Map(lignes.map((x) => [x.id, x.partFrance]));
  console.log(`Part en France relevée pour ${part.size} tracés (les autres ne sont jamais retirés pour cette raison).`);
  const catalogue = JSON.parse(readFileSync(SOURCE, "utf8")) as P[];
  const retraits = new Map<number, string>();
  for (const p of catalogue) {
    const c = (traceStockee(p.osm_id) as [number, number][] | null) ?? ((p as { coordinates?: [number, number][] }).coordinates ?? null);
    const ecart = c && c.length > 1 ? metres(c[0], c[c.length - 1]) : null;
    const r = raisonDeRetrait(p, part.get(p.osm_id), ecart);
    if (r) retraits.set(p.osm_id, r);
  }
  for (const p of catalogue) if (retraits.has(p.osm_id)) console.log(`  ${p.nom} [${p.osm_id}] : ${retraits.get(p.osm_id)}`);
  console.log(`${retraits.size} parcours à retirer sur ${catalogue.length}`);
  if (!process.argv.includes("--ecrire")) { console.log("À blanc : rien n'est écrit."); process.exit(0); }
  arreterSiDepasse([{ quoi: "parcours retirés", n: retraits.size, max: seuil(process.argv, "--max-retraits", 100) }]);
  writeFileSync(SOURCE, JSON.stringify(catalogue.filter((p) => !retraits.has(p.osm_id))));
  console.log(`${SOURCE} écrit (${catalogue.length - retraits.size} parcours). Lancer ensuite : npx tsx scripts/parcours-compacter.ts`);
}
