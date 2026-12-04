/**
 * L'ATTRIBUTION DES FICHES DÉJÀ AU CATALOGUE, AVEC LA DATE DE MISE À JOUR DE LEUR SOURCE (28/11/2026, nuit).
 *
 *   npx tsx scripts/parcours-attributions-dater.ts [--ecrire]
 *
 * La Licence Ouverte exige de citer le producteur ET la date de la dernière mise à jour (visa de @Trésorier) :
 * 17 sources ouvertes importées avant le 28/11/2026 n'avaient pas de date dans leur attribution
 * (« Eurométropole de Strasbourg, boucles sportives Vitaboucle »). Les attributions datées sont dans
 * `SOURCES_OUVERTES` ; ce script remplace, dans le champ `source` de chaque fiche, l'ancienne attribution par
 * l'attribution datée de la même source (même texte avant la date). Rien d'autre n'est touché.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { SOURCES_OUVERTES } from "./parcours-sources-ouvertes";

const sansDate = (a: string) => a.replace(/\s*\((\d{2}\/)?\d{4}\)$/, "").trim();

/** La source datée d'une fiche, ou `null` si elle ne vient d'aucune source ouverte connue (pur : testé). */
export function attributionDatee(source: string | undefined, attributions: string[]): string | null {
  if (!source) return null;
  const trouvees = attributions.filter((a) => sansDate(a) === sansDate(source));
  return trouvees.length === 1 ? trouvees[0] : null;   // deux sources de même texte : on ne choisit pas
}

if (process.argv[1]?.endsWith("parcours-attributions-dater.ts")) {
  const F = "data/parcours_certifies.json";
  const catalogue = JSON.parse(readFileSync(F, "utf8")) as { osm_type?: string; source?: string }[];
  const attributions = SOURCES_OUVERTES.map((s) => s.attribution);
  const changes: Record<string, number> = {};
  for (const p of catalogue) {
    if (p.osm_type !== "ouvert") continue;
    const a = attributionDatee(p.source, attributions);
    if (a && a !== p.source) { changes[`${p.source} → ${a}`] = (changes[`${p.source} → ${a}`] ?? 0) + 1; p.source = a; }
  }
  console.log(JSON.stringify(changes, null, 1));
  if (process.argv.includes("--ecrire")) { writeFileSync(F, JSON.stringify(catalogue)); console.log("écrit :", F, "⚠️ puis parcours-compacter.ts"); }
}
