/**
 * IMPORT DES COURSES TICKRACE (accord écrit du 14/12/2026, essai jusqu'au 14/06/2027) — la même
 * logique que la relecture quotidienne (`/api/cron/tickrace`, lib/races/tickraceSynchro).
 *
 * À BLANC par défaut : lit la liste (une requête chez TickRace), lit la base, affiche le plan
 * chiffré, n'écrit RIEN. `--ecrire` applique le plan (ajouts, liens complétés, retraits sous le
 * seuil de garde-fou). `--fichier <chemin>` lit une copie locale de llms-full.txt au lieu de
 * refaire la requête. `--max-retraits N` relève le seuil de retraits pour CE passage (scripts/garde-fous),
 * après avoir lu le plan à blanc : c'est la seule façon d'appliquer une vraie vague de fermetures que
 * la relecture quotidienne refuse (condition 2 de l'accord).
 *
 *   npx tsx --env-file=.env.local scripts/tickrace-importer.ts [--fichier llms-full.txt] [--max-retraits N] [--ecrire]
 */
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { lireListeTickRace, synchroniserTickRace } from "../src/lib/races/tickraceSynchro";
import { lireCatalogue } from "../src/lib/races/tickrace";
import { jourFrance } from "../src/lib/races/jourFrance";
import { seuil } from "./garde-fous";

const ECRIRE = process.argv.includes("--ecrire");
const i = process.argv.indexOf("--fichier");
const FICHIER = i >= 0 ? process.argv[i + 1] : null;
/** Absent : le seuil automatique (`seuilRetraits`), le même que la relecture quotidienne. */
const MAX_RETRAITS = process.argv.includes("--max-retraits") ? seuil(process.argv, "--max-retraits", -1) : -1;
if (process.argv.includes("--max-retraits") && MAX_RETRAITS < 0) {
  console.warn(`⚠️ --max-retraits « ${process.argv[process.argv.indexOf("--max-retraits") + 1] ?? ""} » illisible ou négatif : ignoré, seuil automatique appliqué.`);
}
const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });

async function main() {
  let texte: string;
  if (FICHIER) texte = readFileSync(FICHIER, "utf8");
  else {
    const l = await lireListeTickRace();
    if (!l.ok) { console.error(`liste illisible : ${l.raison}`); process.exit(1); }
    texte = l.texte;
  }
  const c = lireCatalogue(texte);
  if (!c.ok) { console.error(`liste refusée : ${c.raison}`); process.exit(1); }
  const bilan = await synchroniserTickRace(sb, c.catalogue, { aujourdhui: jourFrance(), maintenant: new Date().toISOString(), ecrire: ECRIRE, exemplesMax: 1000,
    ...(MAX_RETRAITS >= 0 ? { maxRetraits: MAX_RETRAITS } : {}) });
  console.log(JSON.stringify(bilan, null, 2));
  if (!ECRIRE) console.log("(à blanc — rien écrit)");
  if (bilan.erreur) process.exit(bilan.passager ? 1 : 2);
}
main().catch((e) => { console.error(e); process.exit(1); });
