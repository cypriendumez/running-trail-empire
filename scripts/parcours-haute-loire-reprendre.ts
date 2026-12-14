/**
 * REPRENDRE DANS data/ LES MISES À JOUR DU DÉPARTEMENT DE LA HAUTE-LOIRE (accord écrit du 07/12/2026, condition 3).
 *
 *   npx tsx scripts/parcours-haute-loire-reprendre.ts            # à blanc : dit ce qui changerait
 *   npx tsx scripts/parcours-haute-loire-reprendre.ts --ecrire   # écrit data/parcours_certifies.json et data/traces
 *
 * La relecture hebdomadaire (/api/cron/parcours-haute-loire) MASQUE en production ce qui a changé chez le
 * Département ; ce script remet data/ à jour, à lancer par @Cartographe ou par Cyprien, puis déployer :
 *  · nom ou propriétaire changés : repris tels quels sur la fiche (aucune remesure) ;
 *  · version plus récente au même chemin et à la même distance : seule la date de version avance ;
 *  · itinéraire retiré, dépublié, sorti des listes relues, ou NOUVELLE VERSION (chemin ou distance changés) :
 *    la fiche et son tracé sont RETIRÉS de data/ ; une nouvelle version revient par l'import, qui mesure le
 *    relief à l'IGN et garde le chemin et la distance du Département (jamais les nôtres) :
 *      rm -f <cache>/ouverts/haute-loire.json
 *      npx tsx scripts/parcours-importer.ts --ouverts <cache>/ouverts --sources haute-loire --cache <cache> --ecrire
 *      npx tsx scripts/parcours-traces-ajouter.ts <cache>/traces-ajouts.jsonl --ecrire
 *  · impraticable : la fiche reste dans data/ (la production la masque tant que le Département la déclare
 *    impraticable) ;
 *  puis « npx tsx scripts/parcours-compacter.ts » (la production lit le .min.json.gz).
 *
 * Garde-fous : une lecture ratée, tronquée ou vide de l'API arrête tout (rien n'est écrit) ; au-delà de
 * `--max-retraits` fiches à retirer (25 par défaut), rien n'est écrit (scripts/garde-fous.ts).
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";
import { estFicheHL, uuidDe, lireListe, lireChemins, modifiees, etatsHL, distanceDuDepartement, type EtatHL, type FicheHL, type ItineraireApi } from "../src/lib/parcours/hauteLoire";
import { trancheDe, dossierTraces } from "../src/lib/parcours/tracesStockees";
import { UA_PACEVOBOT } from "../src/lib/races/robot";
import { arreterSiDepasse, seuil } from "./garde-fous";

export type Reprise = {
  /** Fiches (et tracés) à retirer de data/, avec la raison. */
  retirer: Map<number, string>;
  /** Champs à reprendre tels que le Département les publie. */
  maj: Map<number, { nom?: string; proprietaire?: string; maj_source?: string }>;
};

/**
 * Ce que data/ doit reprendre (pur : testé). Une version plus récente n'avance la date de la fiche que si son
 * chemin a été RELU et qu'il est identique, à la même distance : sinon la fiche est retirée pour être réimportée.
 */
export function planReprise(fiches: FicheHL[], liste: ItineraireApi[], etats: EtatHL[], chemins: Map<string, string>): Reprise {
  const parCle = new Map(etats.map((e) => [e.cle_source, e]));
  const parUuid = new Map(liste.map((p) => [p.uuid, p]));
  const retirer = new Map<number, string>();
  const maj: Reprise["maj"] = new Map();
  for (const f of fiches) {
    const e = parCle.get(f.cle_source);
    if (!e) continue;
    if (e.masque && e.raison !== "impraticable") { retirer.set(f.osm_id, e.raison!); continue; }
    const m: { nom?: string; proprietaire?: string; maj_source?: string } = {};
    if (e.nom) m.nom = e.nom;
    if (e.proprietaire) m.proprietaire = e.proprietaire;
    const p = parUuid.get(uuidDe(f.cle_source));
    const memeChemin = chemins.get(uuidDe(f.cle_source)) === f.empreinte_source && !!f.empreinte_source;
    if (p && e.maj_source && e.maj_source !== f.maj_source && memeChemin && distanceDuDepartement(p.length_2d) === f.distance_km) m.maj_source = e.maj_source;
    if (Object.keys(m).length) maj.set(f.osm_id, m);
  }
  return { retirer, maj };
}

if (process.argv[1]?.endsWith("parcours-haute-loire-reprendre.ts")) {
  (async () => {
    const SOURCE = "data/parcours_certifies.json";
    const ecrire = process.argv.includes("--ecrire");
    const catalogue = JSON.parse(readFileSync(SOURCE, "utf8")) as Record<string, unknown>[];
    const fiches = catalogue.filter(estFicheHL) as unknown as FicheHL[];
    const lire = (u: string) => fetch(u, { headers: { "User-Agent": UA_PACEVOBOT, Accept: "application/json" }, signal: AbortSignal.timeout(60_000) });
    const liste = await lireListe(lire);   // lève sur une lecture ratée, tronquée ou vide : rien n'est écrit
    const aRelire = modifiees(fiches, liste);
    const { chemins, nonRelus } = await lireChemins(lire, aRelire, 500, 300);
    const etats = etatsHL(fiches, liste, chemins);
    const { retirer, maj } = planReprise(fiches, liste, etats, chemins);
    const nomDe = new Map(fiches.map((f) => [f.osm_id, f.nom]));
    console.log(`${fiches.length} fiches de la Haute-Loire, ${liste.length} itinéraires dans l'API, ${aRelire.length} modifiés depuis l'import (${nonRelus} chemins non relus : relancer)`);
    for (const [id, r] of retirer) console.log(`  retirer : ${nomDe.get(id)} (${id}) — ${r}`);
    for (const [id, m] of maj) console.log(`  reprendre : ${nomDe.get(id)} (${id}) — ${JSON.stringify(m)}`);
    const impraticables = etats.filter((e) => e.raison === "impraticable").length;
    if (impraticables) console.log(`  ${impraticables} impraticable(s) : gardé(s) dans data/, masqué(s) en production par la relecture`);
    arreterSiDepasse([{ quoi: "fiches de la Haute-Loire à retirer", n: retirer.size, max: seuil(process.argv, "--max-retraits", 25) }]);
    if (!ecrire) { console.log("(à blanc : --ecrire pour écrire)"); return; }
    if (!retirer.size && !maj.size) { console.log("rien à reprendre"); return; }
    const out = catalogue.filter((p) => !retirer.has(Number(p.osm_id))).map((p) => (maj.has(Number(p.osm_id)) ? { ...p, ...maj.get(Number(p.osm_id)) } : p));
    writeFileSync(SOURCE, JSON.stringify(out));
    // Les tracés des fiches retirées quittent aussi leurs tranches (sous CC BY-ND, rien ne reste sans sa fiche).
    const tranches = new Set([...retirer.keys()].map(trancheDe));
    for (const t of tranches) {
      const f = path.join(dossierTraces(), `${t}.json.gz`);
      const o = JSON.parse(gunzipSync(readFileSync(f)).toString("utf8")) as Record<string, string>;
      for (const id of retirer.keys()) if (trancheDe(id) === t) delete o[String(id)];
      writeFileSync(f, gzipSync(Buffer.from(JSON.stringify(o)), { level: 9 }));
    }
    console.log(`écrit : ${SOURCE} (−${retirer.size} fiches, ${maj.size} reprises) et ${tranches.size} tranche(s) de tracés\n⚠️ relancer « npx tsx scripts/parcours-compacter.ts » : la production lit le .min.json.gz${[...retirer.values()].includes("nouvelle version à reprendre") ? "\n⚠️ nouvelles versions : réimporter (voir l'en-tête de ce script)" : ""}`);
  })().catch((e) => { console.error(e); process.exit(1); });
}
