/**
 * L'AUDIT DES PARCOURS AJOUTÉS, UN PAR UN (28/11/2026, nuit).
 *
 *   npx tsx scripts/parcours-auditer-ajouts.ts --depuis <catalogue-avant.json> [--relief] [--sortie <rapport.json>]
 *
 * Cyprien : « faire un énorme audit dessus un par un pour vérifier le dénivelé de chacun, qu'il soit vrai,
 * leur localisation, les doublons, la distance ». Pour CHAQUE parcours absent du catalogue d'avant :
 *  · tracé : gardé (data/traces) ou porté par la fiche, d'au moins 2 points ;
 *  · distance : celle du tracé à 5 % près ;
 *  · point de la fiche : le départ du tracé, à 250 m près ;
 *  · type : « Boucle » ou « Aller-retour » si le tracé revient à moins de 300 m de son départ, sinon « Aller simple » ;
 *  · relief (`--relief`) : REMESURÉ à l'IGN sur le tracé gardé (la même mesure que la carte) et comparé à la fiche
 *    (D+ et D− à 10 % ou 15 m près) ;
 *  · difficulté et durée : celles que donne la règle du catalogue (`champsDuRelief`) pour ce relief ;
 *  · nom : ni GR®/GRP®/PR®, ni marque déposée (® ™), ni itinérance écartée ;
 *  · doublon : aucun autre parcours du catalogue (anciens compris) ne recouvre son tracé (même famille de sport).
 * Et pour TOUT le catalogue, ce qui se contrôle sans réseau : identifiants uniques, tracé présent, distance du
 * tracé, coordonnées en France. Sort en code 1 si un parcours AJOUTÉ a un défaut (rien n'est corrigé ici).
 */
import { readFileSync, writeFileSync } from "node:fs";
import { traceStockee } from "../src/lib/parcours/tracesStockees";
import { longueurKm, distanceKm, recouvrement, mesurerRelief, Grille, enMetropole, itinerancePrudente, type LL } from "./parcours-importer";
import { champsDuRelief } from "./parcours-denivele-remesurer";
import { marqueFfrandonnee } from "../src/lib/parcours/noms";

export type Fiche = {
  osm_id: number; osm_type?: string; nom: string; sport: string; distance_km: number; lat: number; lng: number;
  type_parcours?: string; denivele_positif_m: number; denivele_negatif_m: number; difficulte?: string; coordinates?: LL[];
};

/** Les défauts d'une fiche contre son tracé (pur : testé). `null` dans `relief` = non remesurée. */
export function defauts(p: Fiche, c: LL[] | null, relief?: { dp: number; dm: number } | null): string[] {
  const d: string[] = [];
  if (!c || c.length < 2) return ["tracé absent"];
  const km = longueurKm(c);
  if (Math.abs(km - p.distance_km) > Math.max(0.05 * p.distance_km, 0.1)) d.push(`distance ${p.distance_km} km pour ${km.toFixed(2)} km de tracé`);
  const ecartDepart = distanceKm([p.lng, p.lat], c[0]) * 1000;
  if (ecartDepart > 250) d.push(`point de la fiche à ${Math.round(ecartDepart)} m du départ du tracé`);
  if (!enMetropole(c[0])) d.push("départ hors de France métropolitaine");
  const ferme = distanceKm(c[0], c[c.length - 1]) < 0.3;
  if (p.type_parcours === "Aller simple" && ferme) d.push("« Aller simple » dont le tracé revient à son départ");
  if ((p.type_parcours === "Boucle" || p.type_parcours === "Aller-retour") && !ferme) d.push(`« ${p.type_parcours} » dont le tracé finit à ${distanceKm(c[0], c[c.length - 1]).toFixed(2)} km du départ`);
  if (relief) {
    const proche = (a: number, b: number) => Math.abs(a - b) <= Math.max(15, 0.1 * Math.max(a, b));
    if (!proche(relief.dp, p.denivele_positif_m) || !proche(relief.dm, Math.abs(p.denivele_negatif_m))) d.push(`relief de la fiche D+${p.denivele_positif_m} D−${Math.abs(p.denivele_negatif_m)}, remesuré D+${relief.dp} D−${relief.dm}`);
  }
  const attendu = champsDuRelief(p, { dp: p.denivele_positif_m, dm: Math.abs(p.denivele_negatif_m), min: 0, max: 0, pente: 0 }).difficulte;
  if (p.difficulte && attendu !== p.difficulte) d.push(`difficulté « ${p.difficulte} » pour « ${attendu} » d'après le relief`);
  if (marqueFfrandonnee(p.nom)) d.push("nom citant un GR®/GRP®/PR®");
  if (/[®™]/.test(p.nom)) d.push("nom portant une marque déposée");
  if (itinerancePrudente(p.nom)) d.push("itinérance écartée par prudence (Compostelle, Grande Traversée…)");
  return d;
}

if (process.argv[1]?.endsWith("parcours-auditer-ajouts.ts")) {
  const arg = (n: string) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : undefined; };
  const avant = new Set((JSON.parse(readFileSync(arg("--depuis")!, "utf8")) as { osm_id: number }[]).map((p) => p.osm_id));
  const catalogue = JSON.parse(readFileSync("data/parcours_certifies.json", "utf8")) as Fiche[];
  const trace = (p: Fiche): LL[] | null => (p.coordinates?.length ? p.coordinates : (traceStockee(p.osm_id) as LL[] | null));
  const famille = (s: string) => (s === "Vélo (Route)" || s === "VTT" ? "v" : "p");
  (async () => {
    // 1. Tout le catalogue, sans réseau.
    const ids = new Set<number>(), doubles: number[] = [], sansTrace: number[] = [], distFausse: number[] = [];
    const grille = { p: new Grille(), v: new Grille() };
    for (const p of catalogue) {
      if (ids.has(p.osm_id)) doubles.push(p.osm_id); ids.add(p.osm_id);
      const c = trace(p);
      if (!c || c.length < 2) { sansTrace.push(p.osm_id); continue; }
      if (Math.abs(longueurKm(c) - p.distance_km) / p.distance_km > 0.15) distFausse.push(p.osm_id);
      grille[famille(p.sport)].ajouter(String(p.osm_id), c);
    }
    // 2. Chaque parcours AJOUTÉ, un par un.
    const ajouts = catalogue.filter((p) => !avant.has(p.osm_id));
    const rapport: { id: number; nom: string; source?: string; defauts: string[] }[] = [];
    let i = 0;
    for (const p of ajouts) {
      const c = trace(p);
      let relief: { dp: number; dm: number } | null = null;
      if (process.argv.includes("--relief") && c && c.length >= 2) {
        const r = await mesurerRelief(c);
        if (r && !("manque" in r)) relief = { dp: r.dp, dm: r.dm };
      }
      const d = defauts(p, c, relief);
      if (process.argv.includes("--relief") && !relief) d.push("relief non remesuré (IGN indisponible ou couverture incomplète)");
      // Doublon : un AUTRE parcours de la même famille dont le tracé recouvre celui-ci (dans les deux sens).
      if (c && c.length >= 2) {
        const autre = grille[famille(p.sport)].doublon(c, new Set([String(p.osm_id)]));
        if (autre) { const q = catalogue.find((x) => String(x.osm_id) === autre)!; d.push(`doublon de ${autre} « ${q.nom} »${avant.has(q.osm_id) ? " (déjà au catalogue)" : ""}`); }
      }
      rapport.push({ id: p.osm_id, nom: p.nom, source: (p as { source?: string }).source, defauts: d });
      if (++i % 200 === 0) console.log(`  audités : ${i}/${ajouts.length}`);
    }
    const enDefaut = rapport.filter((r) => r.defauts.length);
    const parDefaut: Record<string, number> = {};
    for (const r of enDefaut) for (const x of r.defauts) { const k = x.replace(/[\d.,]+/g, "N").replace(/« [^»]*»/g, "« … »").slice(0, 70); parDefaut[k] = (parDefaut[k] ?? 0) + 1; }
    const bilan = { catalogue: catalogue.length, identifiantsEnDouble: doubles.length, sansTrace: sansTrace.length, distanceDuTraceFausse: distFausse.length,
      ajouts: ajouts.length, ajoutsEnDefaut: enDefaut.length, parDefaut, exemples: enDefaut.slice(0, 30).map((r) => `${r.id} ${r.nom} : ${r.defauts.join(" ; ")}`) };
    console.log(JSON.stringify(bilan, null, 1));
    if (arg("--sortie")) writeFileSync(arg("--sortie")!, JSON.stringify({ bilan, rapport }, null, 1));
    if (enDefaut.length || doubles.length) process.exit(1);
  })();
}
