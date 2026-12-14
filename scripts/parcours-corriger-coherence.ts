/**
 * CORRIGE CE QUE L'AUDIT PARCOURS PAR PARCOURS A TROUVÉ D'INCOHÉRENT (nuit du 28/11/2026).
 *
 *   npx tsx scripts/parcours-corriger-coherence.ts [--geo communes.jsonl]            # à blanc
 *   npx tsx scripts/parcours-corriger-coherence.ts [--geo communes.jsonl] --ecrire   # catalogue
 *   puis : npx tsx scripts/parcours-compacter.ts
 *
 * Chaque correction suit le TRACÉ AFFICHÉ (celui que la carte dessine), jamais une supposition :
 *  - type : un « aller simple » qui revient à son départ est une boucle (ou un aller-retour s'il
 *    repasse par le même chemin) ; une « boucle » dont les bouts sont à plus de 500 m est un aller simple ;
 *  - distance : celle du tracé, quand la fiche s'en écarte de plus de 5 % (et de 200 m) ;
 *  - sport : un circuit nommé « VTT » (sans marche, course ni équitation dans son nom) est du VTT ;
 *  - lieu : le point de la fiche EST le départ du tracé (15 038 fiches OpenStreetMap de l'ancienne
 *    collecte portaient un point au milieu du parcours, 6 174 à plus de 2 km du départ : « près de
 *    moi » et la recherche par ville mesuraient depuis là) ; département, région et commune de départ
 *    sont ceux de ce départ, lus à l'API Géo de l'État (geo.api.gouv.fr, fichier `--geo` de l'audit) ;
 *  - licence : chaque fiche OpenStreetMap porte « ODbL 1.0 » (elle n'avait que la source) ;
 *  - durée, difficulté, calories : recalculées sur la distance corrigée (formules de l'import).
 * Rien n'est inventé : sans réponse de l'API Géo pour un point, son lieu reste tel quel.
 */
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { traceStockee } from "../src/lib/parcours/tracesStockees";
import { estAllerRetour, cheminFige, type LL } from "./parcours-importer";
import { champsDuRelief } from "./parcours-denivele-remesurer";
import { metres, longueurKm, type FicheAudit } from "./parcours-audit-complet";
import { arreterSiDepasse, seuil } from "./garde-fous";
import { NOM_DE_BOUCLE } from "./parcours-retirer-inverifiables";

export type Lieu = { c: string; d: string | null; r: string | null } | null | "echec";
export type Geo = { fiche: Lieu; debut: Lieu };

/** Une boucle revient à son départ : à cette distance près, et à la même hauteur (même règle que l'audit). */
export const BOUTS_BOUCLE_M = 100; // même seuil que « aller simple fermé » (audit, trace.aller_ferme) : sinon les deux règles se contredisent
export const boucleDesequilibree = (dp: number, dm: number) => Math.abs(dp - dm) > Math.max(30, 0.15 * Math.max(dp, dm));
/** Au-delà, une « pente max » vient d'un tracé qui longe une falaise (le sol plonge à 10 m du sentier). */
export const PENTE_MAX_PLAUSIBLE = 150;

const NOM_VTT = /(?<![\p{L}\d])v\.?t\.?t(?![\p{L}\d])/iu;
const NOM_A_PIED = /p[ée]destre|marche|course|running|trail|rando|[ée]questre|cheval/i;

/** La fiche corrigée et la liste des corrections (pur : rejoué par les tests). */
export function corriger(p: FicheAudit, c: LL[] | null, geo?: Geo): { fiche: FicheAudit; faits: string[] } {
  const f: FicheAudit = { ...p };
  const faits: string[] = [];
  if (f.osm_type === "relation" && !f.licence) { f.licence = "ODbL 1.0"; faits.push("licence"); }
  if (f.osm_type === "relation" && f.source === "© les contributeurs d'OpenStreetMap" && f.confiance_denivele === "IGN RGE ALTI") {
    f.source = "OpenStreetMap (ODbL) · dénivelé IGN RGE ALTI"; faits.push("source");
  }
  if (NOM_VTT.test(f.nom) && f.sport !== "VTT" && !NOM_A_PIED.test(f.nom)) { faits.push(`sport ${f.sport} → VTT`); f.sport = "VTT"; }
  if (c && c.length > 1) {
    const bouts = metres(c[0], c[c.length - 1]);
    if (f.type_parcours === "Aller simple" && bouts <= BOUTS_BOUCLE_M && f.distance_km > 2) {
      const t = estAllerRetour(c) ? "Aller-retour" : "Boucle";
      faits.push(`type Aller simple → ${t}`); f.type_parcours = t;
      if (!f.arrivee && f.depart) f.arrivee = f.depart; // une boucle finit là où elle commence
    } else if (f.type_parcours === "Boucle" && bouts > 500 && !NOM_DE_BOUCLE.test(f.nom)) {
      // (Une boucle NOMMÉE au tracé ouvert de plus de 500 m n'est pas un aller simple : c'est un morceau de
      // parcours, que `parcours-retirer-inverifiables.ts` retire. On ne la maquille pas en aller simple.)
      faits.push(`type Boucle → Aller simple (bouts à ${Math.round(bouts)} m)`); f.type_parcours = "Aller simple";
    } else if (f.type_parcours === "Boucle" && bouts > BOUTS_BOUCLE_M && !NOM_DE_BOUCLE.test(f.nom) && boucleDesequilibree(f.denivele_positif_m, Math.abs(f.denivele_negatif_m))) {
      // (Un nom de boucle, des bouts à moins de 500 m : il manque le dernier petit morceau du tracé, le
      // coureur revient bien à son départ. « Boucle des Châteaux » reste une boucle.)
      // Deux bouts à 100-500 m l'un de l'autre, mais pas à la même hauteur : la « boucle » monte sans
      // redescendre (« Rachas » : D+ 0, D− 167 m, bouts à 400 m dans une pente). C'est un aller simple.
      faits.push(`type Boucle → Aller simple (bouts à ${Math.round(bouts)} m, D+ ${f.denivele_positif_m} ≠ D− ${Math.abs(f.denivele_negatif_m)})`); f.type_parcours = "Aller simple";
    }
    const km = Math.round(longueurKm(c) * 100) / 100;
    // CC BY-ND : la distance est celle du producteur, jamais celle du tracé allégé.
    if (!cheminFige(f) && Math.abs(km - f.distance_km) > Math.max(0.2, 0.05 * f.distance_km)) { faits.push(`distance ${f.distance_km} → ${km} km`); f.distance_km = km; }
    // Le point n'est ramené au départ que si le LIEU de ce départ est connu (ou si aucune localisation n'est
    // fournie, dans les tests) : sinon la fiche aurait un point dans un département et un autre affiché.
    const lieuConnu = geo === undefined || (geo.debut !== null && geo.debut !== "echec" && !!geo.debut?.d && !!geo.debut?.r);
    if (metres([f.lng, f.lat], c[0]) > 50 && lieuConnu) {
      faits.push(`point de la fiche ramené au départ (${(metres([f.lng, f.lat], c[0]) / 1000).toFixed(1)} km)`);
      f.lat = Math.round(c[0][1] * 1e6) / 1e6; f.lng = Math.round(c[0][0] * 1e6) / 1e6;
    } else if (metres([f.lng, f.lat], c[0]) > 50) faits.push("point laissé : lieu du départ inconnu");

  }
  // Lieu : la commune du DÉPART du tracé (le point de la fiche, désormais).
  const lieu = geo?.debut;
  if (lieu && lieu !== "echec" && lieu.d && lieu.r) {
    const dep = Array.isArray(f.departements) ? f.departements[0] : f.departements;
    if (dep !== lieu.d) { faits.push(`département ${dep || "vide"} → ${lieu.d}`); f.departements = [lieu.d]; }
    if (f.region !== lieu.r) { faits.push(`région ${f.region || "vide"} → ${lieu.r}`); f.region = lieu.r; }
  }
  if (!f.depart && lieu && lieu !== "echec" && lieu.c) { f.depart = lieu.c; faits.push(`commune de départ ${lieu.c}`); }
  if (Number(f.pente_max_pct) > PENTE_MAX_PLAUSIBLE) { faits.push(`pente max ${f.pente_max_pct} % retirée (falaise le long du tracé)`); f.pente_max_pct = undefined; }
  // Durée, difficulté, calories sur la distance corrigée.
  if (faits.some((x) => x.startsWith("distance") || x.startsWith("sport"))) {
    const r = champsDuRelief(f, { dp: f.denivele_positif_m, dm: Math.abs(f.denivele_negatif_m), min: 0, max: 0, pente: 0 });
    Object.assign(f, { difficulte: r.difficulte, temps_estime: r.temps_estime, duree_min: r.duree_min, calories_kcal: r.calories_kcal });
  }
  return { fiche: f, faits };
}

async function principal() {
  const ecrire = process.argv.includes("--ecrire");
  const SOURCE = "data/parcours_certifies.json";
  const catalogue = JSON.parse(readFileSync(SOURCE, "utf8")) as FicheAudit[];
  const geo = new Map<number, Geo>();
  const i = process.argv.indexOf("--geo");
  let coupees = 0, doublons = 0;
  if (i > 0 && existsSync(process.argv[i + 1])) for (const l of readFileSync(process.argv[i + 1], "utf8").split("\n")) {
    if (!l.trim()) continue;
    try { const x = JSON.parse(l) as { id: number } & Geo; if (geo.has(x.id)) doublons++; geo.set(x.id, x); } catch { coupees++; }
  }
  const sansLieu = catalogue.filter((p) => !geo.has(p.osm_id)).length;
  const echecs = [...geo.values()].filter((g) => g.debut === "echec").length;
  console.log(`${catalogue.length} parcours, localisation lue pour ${geo.size} (absents ${sansLieu}, échecs de l'API Géo ${echecs}, lignes coupées ${coupees})`);
  // Le point de la fiche est ramené au départ du tracé : sans le lieu de CE départ, la fiche garderait l'ancien
  // département pour un nouveau point (relecture du 28/11/2026). Pour écrire, la localisation doit être complète.
  if (ecrire && (sansLieu || echecs || coupees || doublons)) {
    console.error(`Localisation incomplète (--geo) : ${sansLieu} absents, ${echecs} échecs, ${coupees} lignes coupées, ${doublons} identifiants en double. Relancer la localisation ; rien n'est écrit.`);
    process.exit(1);
  }
  const compte = new Map<string, number>();
  const exemples: string[] = [];
  let touches = 0;
  const out = catalogue.map((p) => {
    const g = traceStockee(p.osm_id) as LL[] | null;
    const c = g && g.length > 1 ? g : (Array.isArray(p.coordinates) ? (p.coordinates as LL[]) : null);
    const { fiche, faits } = corriger(p, c, geo.get(p.osm_id));
    if (faits.length) touches++;
    for (const x of faits) { const k = x.split(/ (?=\S+ →)| \d| →/)[0].replace(/ .*/, ""); compte.set(k, (compte.get(k) ?? 0) + 1); }
    if (faits.some((x) => !x.startsWith("licence")) && exemples.length < 40) exemples.push(`  ${p.nom} [${p.osm_id}] : ${faits.join(" ; ")}`);
    return fiche;
  });
  console.log(`${touches} fiches corrigées`, Object.fromEntries(compte));
  console.log(exemples.join("\n"));
  if (!ecrire) { console.log("\nÀ blanc : rien n'est écrit."); return; }
  // Deux familles, deux seuils (relecture du 28/11/2026) : le point ramené au départ et le lieu qui le suit sont
  // attendus en masse (15 000 au premier passage) ; le CONTENU (type, distance, sport, durée…) ne l'est pas.
  const sans = (p: FicheAudit) => JSON.stringify({ ...p, licence: null, source: null, lat: null, lng: null, departements: null, region: null, depart: null });
  const contenu = out.filter((p, k) => sans(p) !== sans(catalogue[k])).length;
  const points = out.filter((p, k) => p.lat !== catalogue[k].lat || p.lng !== catalogue[k].lng).length;
  const lieux = out.filter((p, k) => JSON.stringify([p.departements, p.region]) !== JSON.stringify([catalogue[k].departements, catalogue[k].region])).length;
  arreterSiDepasse([
    { quoi: "fiches dont le contenu change (type, distance, sport, durée…)", n: contenu, max: seuil(process.argv, "--max-corrigees", 6000) },
    { quoi: "points de fiche ramenés au départ du tracé", n: points, max: seuil(process.argv, "--max-points", 20000) },
    { quoi: "départements ou régions changés", n: lieux, max: seuil(process.argv, "--max-lieux", 1000) },
  ]);
  writeFileSync(SOURCE, JSON.stringify(out));
  console.log(`\n${SOURCE} écrit. Lancer ensuite : npx tsx scripts/parcours-compacter.ts`);
}

if (process.argv[1]?.endsWith("parcours-corriger-coherence.ts")) void principal();
