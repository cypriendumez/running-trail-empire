/**
 * AUDIT COMPLET DU CATALOGUE DE PARCOURS, PARCOURS PAR PARCOURS (lecture seule).
 *
 *   npx tsx scripts/parcours-audit-complet.ts [--json rapport.json]
 *
 * Demandé par Cyprien le 28/11/2026 : « vérifie chaque parcours un par un, que tout est légal et
 * bon : le dénivelé, la distance, que tout soit cohérent, son parcours, sa localisation ». Chaque
 * contrôle porte un code ; le rapport compte les fiches par code avec des exemples. Rien n'est
 * écrit dans le catalogue : les corrections passent par des scripts dédiés, testés.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { traceStockee } from "../src/lib/parcours/tracesStockees";
import { marqueFfrandonnee, reparerNom } from "../src/lib/parcours/noms";
import { praticableEnCourant } from "../src/data/parcoursHdf";
import { champsDuRelief } from "./parcours-denivele-remesurer";
import { reliefQuiCoute } from "./parcours-importer";

type LL = [number, number];
export type FicheAudit = Record<string, unknown> & {
  osm_id: number; osm_type?: string; nom: string; sport: string; type_parcours?: string; distance_km: number;
  denivele_positif_m: number; denivele_negatif_m: number; altitude_min_m: number; altitude_max_m: number;
  difficulte?: string; temps_estime?: string; duree_min?: number; calories_kcal?: number; pente_max_pct?: number;
  depart?: string | null; arrivee?: string | null; departements?: string[] | string; region?: string;
  lat: number; lng: number; source?: string; licence?: string | null; confiance_denivele?: string;
};

export const SPORTS = new Set(["Running", "Trail", "Randonnée", "Vélo (Route)", "VTT"]);
export const TYPES = new Set(["Boucle", "Aller simple", "Aller-retour"]);

/** Sources permises (usage commercial, rediffusion) et la licence qu'elles imposent. */
export function licenceDeSource(source: string | undefined, osmType: string | undefined): string | null {
  const s = source ?? "";
  if (osmType === "relation") return /OpenStreetMap/.test(s) ? "ODbL 1.0" : null;
  if (osmType === "ign") return /^IGN, BD TOPO®/.test(s) ? "Licence Ouverte 2.0" : null;
  if (osmType === "metropole") return /Métropole Rouen Normandie/.test(s) ? "Licence Ouverte 2.0" : null;
  if (osmType === "ouvert") return s ? "ouverte" : null; // licence propre à chaque jeu, vérifiée par LICENCE.md
  return null;
}

const R = 6371000, rad = Math.PI / 180;
export function metres(a: LL, b: LL): number {
  const s = Math.sin(((b[1] - a[1]) * rad) / 2) ** 2 + Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin(((b[0] - a[0]) * rad) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}
export const longueurKm = (c: LL[]) => c.reduce((t, p, i) => (i ? t + metres(c[i - 1], p) : 0), 0) / 1000;
/** Distance (m) d'un point au tracé (au sommet le plus proche : assez fin pour un contrôle à 1 km). */
export const auTrace = (p: LL, c: LL[]) => c.reduce((m, q) => Math.min(m, metres(p, q)), Infinity);

/** France : métropole et Corse (le catalogue ne porte que la métropole). */
export const enFrance = (p: LL) => p[0] > -5.6 && p[0] < 9.8 && p[1] > 41.2 && p[1] < 51.2;

export type Constat = { code: string; detail: string };

/** Tous les contrôles d'une fiche (purs : rejoués par les tests). */
export function controler(p: FicheAudit, c: LL[] | null): Constat[] {
  const out: Constat[] = [];
  const k = (code: string, detail: string) => out.push({ code, detail });
  // ── Légal ─────────────────────────────────────────────────────────────────────
  if (!licenceDeSource(p.source, p.osm_type)) k("legal.source", `source « ${p.source} » (${p.osm_type}) hors liste`);
  if (marqueFfrandonnee(p.nom)) k("legal.marque", `nom avec une marque FFRandonnée : ${marqueFfrandonnee(p.nom)}`);
  // ── Champs ────────────────────────────────────────────────────────────────────
  if (!p.nom || !p.nom.trim()) k("nom.vide", "nom vide");
  else {
    if (reparerNom({ nom: p.nom, depart: p.depart ?? null, arrivee: p.arrivee ?? null }) !== p.nom) k("nom.abime", `nom à réparer : « ${p.nom} »`);
    if (/&(amp|quot|#\d+);|<[a-z]|\s{2,}|^\s|\s$|�/i.test(p.nom)) k("nom.sale", `caractères parasites : « ${p.nom} »`);
  }
  if (!SPORTS.has(p.sport)) k("champ.sport", `sport « ${p.sport} »`);
  if (!TYPES.has(String(p.type_parcours))) k("champ.type", `type « ${p.type_parcours} »`);
  if (!(p.distance_km >= 1 && p.distance_km <= 400)) k("distance.bornes", `${p.distance_km} km`);
  if (!enFrance([p.lng, p.lat])) k("lieu.hors_france", `départ ${p.lat}, ${p.lng}`);
  if (!p.region) k("lieu.region_vide", "région vide");
  const dep = Array.isArray(p.departements) ? p.departements[0] : p.departements;
  if (!dep) k("lieu.departement_vide", "département vide");
  // ── Relief ────────────────────────────────────────────────────────────────────
  const dp = p.denivele_positif_m, dm = Math.abs(p.denivele_negatif_m);
  if (!(dp >= 0 && dm >= 0)) k("relief.negatif", `D+ ${dp} D− ${p.denivele_negatif_m}`);
  if (!(p.altitude_min_m <= p.altitude_max_m)) k("relief.min_max", `${p.altitude_min_m} > ${p.altitude_max_m}`);
  if (p.altitude_min_m < -10 || p.altitude_max_m > 4810) k("relief.altitude", `${p.altitude_min_m} à ${p.altitude_max_m} m`);
  const amplitude = p.altitude_max_m - p.altitude_min_m;
  if (dp + dm + 10 < amplitude * 0.9) k("relief.sous_amplitude", `D+ ${dp} + D− ${dm} < amplitude ${amplitude} m`);
  if (dp / Math.max(p.distance_km, 0.1) > 350) k("relief.raide", `${Math.round(dp / p.distance_km)} m de D+ par km`);
  if (p.type_parcours === "Boucle" && Math.abs(dp - dm) > Math.max(30, 0.15 * Math.max(dp, dm))) k("relief.boucle_desequilibree", `boucle D+ ${dp} ≠ D− ${dm}`);
  if (p.confiance_denivele !== "IGN RGE ALTI") k("relief.non_remesure", `relief : ${p.confiance_denivele ?? "?"}`);
  const attendu = champsDuRelief(p, { dp, dm, min: 0, max: 0, pente: 0 });
  if (attendu.difficulte !== p.difficulte) k("relief.difficulte", `${p.difficulte} au lieu de ${attendu.difficulte}`);
  if (attendu.temps_estime !== p.temps_estime) k("relief.duree", `${p.temps_estime} au lieu de ${attendu.temps_estime}`);
  if (Number(p.pente_max_pct) > 150) k("relief.pente", `pente max ${p.pente_max_pct} %`);
  void reliefQuiCoute;
  // ── Tracé ─────────────────────────────────────────────────────────────────────
  if (!c || c.length < 2) { k("trace.absent", "aucun tracé gardé"); return out; }
  const km = longueurKm(c);
  if (Math.abs(km - p.distance_km) > Math.max(0.3, 0.1 * p.distance_km)) k("trace.distance", `tracé ${km.toFixed(2)} km, fiche ${p.distance_km} km`);
  let saut = 0; for (let i = 1; i < c.length; i++) saut = Math.max(saut, metres(c[i - 1], c[i]));
  if (saut > 3000) k("trace.saut", `un segment de ${(saut / 1000).toFixed(1)} km (tracé troué ?)`);
  if (c.some((q) => !enFrance(q))) k("trace.hors_france", "un point du tracé hors de France");
  const ecartBouts = metres(c[0], c[c.length - 1]);
  if (p.type_parcours === "Boucle" && ecartBouts > 500) k("trace.boucle_ouverte", `« boucle » dont les bouts sont à ${Math.round(ecartBouts)} m`);
  if (p.type_parcours === "Aller simple" && ecartBouts < 100 && p.distance_km > 2) k("trace.aller_ferme", `« aller simple » qui revient à ${Math.round(ecartBouts)} m du départ`);
  const dDepart = auTrace([p.lng, p.lat], c);
  if (dDepart > 2000) k("lieu.loin_du_trace", `point de la fiche à ${(dDepart / 1000).toFixed(1)} km du tracé`);
  // ── Sport ─────────────────────────────────────────────────────────────────────
  const vitesse = p.distance_km / Math.max((Number(p.duree_min) || 0) / 60, 0.01);
  if (vitesse > 40) k("sport.vitesse", `${vitesse.toFixed(0)} km/h`);
  if (p.sport === "Vélo (Route)" && dp / p.distance_km > 120) k("sport.velo_raide", `vélo de route à ${Math.round(dp / p.distance_km)} m/km`);
  if (/(?<![\p{L}\d])v\.?t\.?t(?![\p{L}\d])/iu.test(p.nom) && p.sport !== "VTT" && !/p[ée]destre|marche|course|running|trail|rando|[ée]questre|cheval/i.test(p.nom)) k("sport.nom_vtt", `nommé VTT, rangé « ${p.sport} »`);
  if (praticableEnCourant({ sport: p.sport, distance_km: p.distance_km, denivele_positif_m: dp, denivele_negatif_m: dm, nom: p.nom }) && p.sport === "VTT") k("sport.vtt_courable", "VTT marqué courable");
  return out;
}

async function principal() {
  const catalogue = JSON.parse(readFileSync("data/parcours_certifies.json", "utf8")) as FicheAudit[];
  const parCode = new Map<string, { n: number; ex: string[] }>();
  const vus = new Map<number, number>();
  for (const p of catalogue) vus.set(p.osm_id, (vus.get(p.osm_id) ?? 0) + 1);
  const toutes: { id: number; nom: string; code: string; detail: string }[] = [];
  for (const p of catalogue) {
    const g = traceStockee(p.osm_id) as LL[] | null;
    const c = g && g.length > 1 ? g : (Array.isArray(p.coordinates) ? (p.coordinates as LL[]) : null);
    const cs = controler(p, c);
    if ((vus.get(p.osm_id) ?? 0) > 1) cs.push({ code: "id.double", detail: `identifiant ${p.osm_id} en double` });
    for (const x of cs) {
      const e = parCode.get(x.code) ?? { n: 0, ex: [] };
      e.n++; if (e.ex.length < 6) e.ex.push(`${p.nom} [${p.osm_id}] : ${x.detail}`);
      parCode.set(x.code, e);
      toutes.push({ id: p.osm_id, nom: p.nom, code: x.code, detail: x.detail });
    }
  }
  const codes = [...parCode.entries()].sort((a, b) => b[1].n - a[1].n);
  console.log(`${catalogue.length} parcours contrôlés, ${toutes.length} constats sur ${new Set(toutes.map((t) => t.id)).size} parcours\n`);
  for (const [code, e] of codes) console.log(`${code.padEnd(28)} ${String(e.n).padStart(6)}\n    ${e.ex.join("\n    ")}`);
  const i = process.argv.indexOf("--json");
  if (i > 0) writeFileSync(process.argv[i + 1], JSON.stringify(toutes));
}

if (process.argv[1]?.endsWith("parcours-audit-complet.ts")) void principal();
