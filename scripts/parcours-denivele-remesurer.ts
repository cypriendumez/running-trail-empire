/**
 * REMESURE LE RELIEF DE TOUT LE CATALOGUE DE PARCOURS, SUR LE TRACÉ AFFICHÉ.
 *
 *   npx tsx scripts/parcours-denivele-remesurer.ts            # à blanc : mesure et rapport
 *   npx tsx scripts/parcours-denivele-remesurer.ts --ecrire   # écrit data/parcours_certifies.json
 *   puis : npx tsx scripts/parcours-compacter.ts
 *
 * Pourquoi (Cyprien, 28/11/2026) : « Autour de la Citadelle » (Lille, plat) affichait 138 m de D+
 * sur la carte, « il y a maximum 50 m ». Deux défauts :
 *  1. la carte lisait l'altitude chez open-meteo, un modèle de SURFACE (cimes des arbres) au pas de
 *     90 m, réservé à un usage non commercial dans son offre gratuite → `lib/trail/altitude` lit
 *     désormais le RGE ALTI de l'IGN (relief du sol, Licence Ouverte 2.0) ;
 *  2. le catalogue avait été mesuré par d'autres méthodes (collecte d'origine, pas de 50 m et seuil
 *     de 4 m), parfois dans l'AUTRE SENS que le tracé gardé : « La Gittaz - Le Daillait » annonçait
 *     1 030 m de D+ pour un tracé qui en descend 1 032. La fiche et la carte se contredisaient.
 *
 * Ici, chaque parcours est remesuré sur SON TRACÉ GARDÉ (celui que la carte dessine), avec
 * `mesurerRelief` — la méthode de la carte, au mètre près. Les champs qui en découlent (difficulté,
 * durée, calories, pente) sont recalculés par les formules de l'import.
 *
 * Rien n'est inventé : un parcours dont l'altitude manque (plus d'un point sur dix, ou un trou de
 * plus de 30 m : frontière, mer) ou qui n'a pas de tracé gardé garde ses valeurs, MARQUÉES
 * « non remesuré », et est listé ; une lecture en échec n'écrit rien dans le catalogue.
 * À blanc, seules les mesures sont gardées (data/denivele-ign.jsonl, hors du dépôt), pour que
 * l'écriture reprenne où l'on s'est arrêté ; chaque mesure y porte le nombre de points du tracé
 * mesuré, et ne sert plus si le tracé a changé depuis.
 */
import { readFileSync, writeFileSync, existsSync, appendFileSync } from "node:fs";
import { traceStockee } from "../src/lib/parcours/tracesStockees";
import { pointsDeMesure, reliefDepuisAltitudes, altitudes, SPEED, CLIMB, KCAL, fmtDuree, reliefQuiCoute, type LL } from "./parcours-importer";
import { POINTS_MAX } from "../src/lib/trail/altitude";
import { arreterSiDepasse, seuil } from "./garde-fous";

/** Version de la mesure : la même que l'import (une mesure plus ancienne est refaite). */
export const MESURE_RELIEF_V = 5; // 4 : médiane sur ~50 m avant l'hystérésis ; 5 : points en mer écartés, min/max/pente lissés (28/11/2026)
const SOURCE = "data/parcours_certifies.json";
const CACHE = "data/denivele-ign.jsonl";

type Brut = Record<string, unknown> & {
  osm_id: number; osm_type?: string; nom: string; sport: string; distance_km: number;
  denivele_positif_m?: number; denivele_negatif_m?: number; source?: string;
};
export type Relief = { dp: number; dm: number; min: number; max: number; pente: number };

/**
 * Les champs qui découlent du relief, par les formules de l'import (`mesurer`). Le relief qui coûte
 * est la plus grande des deux, montée ou DESCENTE (`reliefQuiCoute`) : une fois le sens des tracés
 * corrigé (28/11/2026), « La Gittaz » (4,6 km, 1 031 m de descente) sortait « Facile, 35 min ».
 * Pour une boucle, montée et descente sont égales : rien ne change.
 */
export function champsDuRelief(p: { sport: string; distance_km: number }, r: Relief) {
  const km = p.distance_km;
  const relief = reliefQuiCoute(r.dp, r.dm);
  const duree = Math.round((km / (SPEED[p.sport] ?? SPEED["Randonnée"])) * 60 + (relief / 100) * (CLIMB[p.sport] ?? CLIMB["Randonnée"]));
  const w = p.sport === "Trail" || p.sport === "Randonnée" || p.sport === "VTT" ? 1.3 : 1;
  const effort = km + (relief / 100) * w;
  return {
    denivele_positif_m: r.dp, denivele_negatif_m: r.dm, altitude_min_m: r.min, altitude_max_m: r.max, pente_max_pct: r.pente,
    difficulte: effort < 12 ? "Facile" : effort < 28 ? "Moyen" : "Difficile",
    temps_estime: fmtDuree(duree), duree_min: duree,
    calories_kcal: Math.round(km * (KCAL[p.sport] ?? KCAL["Randonnée"]) + r.dp * 0.9),
    confiance_denivele: "IGN RGE ALTI", mesure_relief_v: MESURE_RELIEF_V,
  };
}

/** L'attribution d'un parcours OSM dont le relief vient maintenant de l'IGN. */
export function sourceAvecRelief(source: string | undefined, osmType: string | undefined): string | undefined {
  if (osmType !== "relation") return source; // IGN, Métropole, sources ouvertes : relief IGN déjà dit dans les mentions
  return "OpenStreetMap (ODbL) · dénivelé IGN RGE ALTI";
}

async function principal() {
  const ecrire = process.argv.includes("--ecrire");
  const catalogue = JSON.parse(readFileSync(SOURCE, "utf8")) as Brut[];
  const faits = new Map<number, Relief | "manque">();
  // Le tracé AFFICHÉ : le tracé gardé (data/traces), sinon celui que la fiche porte elle-même
  // (`coordinates`, parcours IGN et Métropole de Rouen) — 42 parcours restaient non remesurés faute
  // de regarder là (relecture du 28/11/2026).
  const parId = new Map(catalogue.map((p) => [p.osm_id, p]));
  const traceDe = (id: number): LL[] | null => {
    const g = traceStockee(id) as LL[] | null;
    if (g && g.length >= 2) return g;
    const c = parId.get(id)?.coordinates;
    return Array.isArray(c) && c.length >= 2 ? (c as LL[]) : null;
  };
  const nbPoints = (id: number) => traceDe(id)?.length ?? 0;
  /** Le départ du tracé : un tracé RETOURNÉ (scripts/parcours-orienter-montee.ts) garde son nombre de points,
   *  et sa mesure en cache, dans l'ancien sens, aurait réinversé D+ et D− à l'écriture (audit du 28/11/2026). */
  const debutDe = (id: number) => { const t = traceDe(id); return t ? `${t[0][0].toFixed(5)},${t[0][1].toFixed(5)}` : ""; };
  const sansTraceIds = new Set(catalogue.filter((p) => nbPoints(p.osm_id) < 2).map((p) => p.osm_id));
  if (existsSync(CACHE)) for (const l of readFileSync(CACHE, "utf8").split("\n")) {
    if (!l.trim()) continue;
    let x: { id: number; v: number; n?: number; d?: string; r: Relief | "manque" };
    try { x = JSON.parse(l); } catch { continue; } // dernière ligne coupée par un arrêt : remesurée
    if (x.v === MESURE_RELIEF_V && x.n === nbPoints(x.id) && x.d === debutDe(x.id)) faits.set(x.id, x.r);
  }
  const reste = catalogue.filter((p) => !faits.has(p.osm_id) && !sansTraceIds.has(p.osm_id));
  if (sansTraceIds.size) console.log(`${sansTraceIds.size} parcours sans tracé gardé : non remesurés, marqués comme tels`);
  console.log(`${catalogue.length} parcours, ${faits.size} déjà mesurés, ${reste.length} à mesurer`);
  let fini = 0, echecs = 0, sansTrace = 0;
  const debut = Date.now();
  // Plusieurs parcours par requête (5 000 points au plus) : 45 millions de points au pas de 10 m,
  // une requête par parcours prendrait des heures. Même mesure que la carte, point pour point.
  type Lot = { parcours: { id: number; ll: LL[]; n: number }[]; n: number };
  // Les lots se préparent AU FIL DE L'EAU : préparer d'avance les 45 millions de points saturait
  // la mémoire (premier essai du 28/11/2026, arrêt à 2 Go).
  let suivant = 0;
  const prochainLot = (): Lot | null => {
    const lot: Lot = { parcours: [], n: 0 };
    while (suivant < reste.length) {
      const p = reste[suivant];
      const c = traceDe(p.osm_id);
      if (!c || c.length < 2) { sansTrace++; suivant++; continue; }
      const ll = pointsDeMesure(c);
      if (lot.n + ll.length > POINTS_MAX && lot.parcours.length) break;
      lot.parcours.push({ id: p.osm_id, ll, n: c.length }); lot.n += ll.length; suivant++;
    }
    return lot.parcours.length ? lot : null;
  };
  let lotsFaits = 0, echecsDeSuite = 0;
  /** Une panne durable de l'IGN : on s'arrête plutôt que d'enchaîner des milliers d'échecs. */
  const ECHECS_DE_SUITE_MAX = 5;
  // Autant de requêtes en vol que l'import en autorise (`PACEVO_ALTI_SIMULTANES`, 3 par défaut) :
  // une requête de 5 000 points prend ~7 s, bien sous la limite de 5 requêtes par seconde.
  const enVol = Math.max(1, Number(process.env.PACEVO_ALTI_SIMULTANES) || 3);
  await Promise.all(Array.from({ length: enVol }, async () => {
    for (let lot = prochainLot(); lot; lot = prochainLot()) {
      if (echecsDeSuite >= ECHECS_DE_SUITE_MAX) break;
      const z = await altitudes(lot.parcours.flatMap((x) => x.ll));
      if (!z) {
        // Passager : remesuré au prochain passage (le cache garde le reste). Dit lot par lot.
        echecs += lot.parcours.length; echecsDeSuite++;
        console.error(`  ✗ altitude IGN illisible pour ${lot.parcours.length} parcours (premier : ${lot.parcours[0].id}), ${echecsDeSuite} échec(s) de suite`);
        if (echecsDeSuite >= ECHECS_DE_SUITE_MAX) console.error(`  ARRÊT : ${ECHECS_DE_SUITE_MAX} lots de suite en échec, l'IGN semble en panne. Relancer plus tard (le cache reprend).`);
        continue;
      }
      echecsDeSuite = 0;
      let o = 0;
      const lignes: string[] = [];
      for (const x of lot.parcours) {
        const r = reliefDepuisAltitudes(x.ll, z.slice(o, o + x.ll.length)); o += x.ll.length;
        const val: Relief | "manque" = "manque" in r ? "manque" : r;
        faits.set(x.id, val); fini++;
        lignes.push(JSON.stringify({ id: x.id, v: MESURE_RELIEF_V, n: x.n, d: debutDe(x.id), r: val }));
      }
      appendFileSync(CACHE, lignes.join("\n") + "\n");
      if (++lotsFaits % 200 === 0) {
        const s = (Date.now() - debut) / 1000;
        console.log(`  ${lotsFaits} requêtes, ${fini}/${reste.length} parcours (${echecs} en échec), ~${Math.round(((reste.length - fini) * s) / Math.max(1, fini) / 60)} min restantes`);
      }
    }
  }));
  console.log(`mesurés ${fini}, échecs passagers ${echecs}, sans tracé ${sansTrace}`);

  // ── Rapport ───────────────────────────────────────────────────────────────────────
  let manque = 0, inchanges = 0, grosEcarts = 0, inverses = 0;
  const exemples: string[] = [];
  for (const p of catalogue) {
    const r = faits.get(p.osm_id);
    if (!r) continue;
    if (r === "manque") { manque++; continue; }
    const avant = p.denivele_positif_m ?? 0, apres = r.dp;
    if (Math.abs(apres - avant) <= Math.max(10, 0.1 * avant)) inchanges++;
    if (Math.abs(apres - avant) > 50 && Math.abs(apres - avant) > 0.5 * Math.max(avant, apres)) {
      grosEcarts++;
      if (Math.abs(apres - (p.denivele_negatif_m ?? -1)) <= Math.max(10, 0.1 * apres)) inverses++;
      if (exemples.length < 25) exemples.push(`  ${p.nom} (${p.distance_km} km) : D+ ${avant} → ${apres}, D− ${p.denivele_negatif_m} → ${r.dm}`);
    }
  }
  console.log(`\nInchangés (±10 % ou ±10 m) : ${inchanges} ; gros écarts : ${grosEcarts} (dont ${inverses} D+ et D− inversés) ; altitude incomplète (gardés tels quels) : ${manque}`);
  console.log(exemples.join("\n"));
  const manquants = catalogue.filter((p) => !faits.has(p.osm_id) && !sansTraceIds.has(p.osm_id)).length;
  if (!ecrire) { console.log(`\nÀ blanc : rien n'est écrit (${manquants} parcours sans mesure).`); return; }
  if (manquants > 0) { console.error(`${manquants} parcours ne sont pas encore mesurés : relancer avant d'écrire.`); process.exit(2); }
  arreterSiDepasse([{ quoi: "parcours sans altitude complète ou sans tracé", n: manque + sansTraceIds.size, max: seuil(process.argv, "--max-manque", 500) }]);

  for (const p of catalogue) {
    const r = faits.get(p.osm_id);
    // Pas de nouvelle mesure (altitude incomplète : frontière, mer) : l'ancien relief reste, marqué
    // « non remesuré », mais difficulté et durée sont recalculées comme les autres (la plus grande
    // de la montée et de la descente) : « Via Francigena » gardait « Moyen » pour 1 598 m de D−.
    if (!r || r === "manque") {
      const ancien = { dp: Number(p.denivele_positif_m) || 0, dm: Math.abs(Number(p.denivele_negatif_m) || 0) };
      const { difficulte, temps_estime, duree_min } = champsDuRelief(p, { ...ancien, min: 0, max: 0, pente: 0 });
      Object.assign(p, { difficulte, temps_estime, duree_min, confiance_denivele: "non remesuré" });
      continue;
    }
    Object.assign(p, champsDuRelief(p, r));
    const s = sourceAvecRelief(p.source, p.osm_type);
    if (s) p.source = s;
    // L'ancien profil altimétrique (jamais servi par l'API) contredirait la nouvelle mesure.
    delete p.profil;
  }
  writeFileSync(SOURCE, JSON.stringify(catalogue));
  console.log(`\n${SOURCE} écrit. Lancer ensuite : npx tsx scripts/parcours-compacter.ts`);
}

if (process.argv[1]?.endsWith("parcours-denivele-remesurer.ts")) void principal();
