/**
 * REMET DANS LE SENS DE LA MONTÉE LES ALLERS SIMPLES GARDÉS À L'ENVERS.
 *
 *   npx tsx scripts/parcours-orienter-montee.ts            # à blanc : liste et compte
 *   npx tsx scripts/parcours-orienter-montee.ts --ecrire   # tracés gardés + catalogue
 *   puis : npx tsx scripts/parcours-compacter.ts
 *
 * Pourquoi (28/11/2026) : une fois le relief remesuré sur le tracé AFFICHÉ, ~2 000 allers simples
 * descendaient nettement : « Ascension du Mont-Ventoux depuis Malaucène » affichait +0 m (1 576 m de
 * descente), « Aiguillettes - Col de Bramousse » partait du col vers le bas alors que son nom dit
 * l'inverse. Le sens d'un tracé venu d'OSM ou de l'IGN suit l'ordre de ses morceaux, pas celui de la
 * marche. On les présente dans le sens de la MONTÉE, celui que les noms décrivent (« X - Col de… »,
 * « Montée au belvédère… », « Ascension… »).
 *
 * Ce qui reste tel quel : le VTT (beaucoup de vraies descentes : enduro, bike park, « À la Ramasse »)
 * sauf s'il s'appelle « montée » ou « ascension » ; tout parcours dont le nom dit « descente », « DH »,
 * « slope », « enduro » ou « freeride » ; les boucles et allers-retours.
 *
 * Retourner un tracé, c'est aussi : échanger D+ et D−, départ et arrivée, déplacer le point de départ
 * de la fiche s'il était le début du tracé, et recalculer les calories (la difficulté et la durée
 * comptent déjà la plus grande des deux, elles ne bougent pas).
 */
import { readFileSync, writeFileSync, existsSync, renameSync, unlinkSync } from "node:fs";
import { gunzipSync, gzipSync } from "node:zlib";
import path from "node:path";
import { TRANCHES, trancheDe, encoder, decoder, dossierTraces } from "../src/lib/parcours/tracesStockees";
import { champsDuRelief } from "./parcours-denivele-remesurer";
import { arreterSiDepasse, seuil } from "./garde-fous";
import { cheminFige } from "./parcours-importer";

type LL = [number, number];
export type Fiche = Record<string, unknown> & {
  osm_id: number; nom: string; sport: string; type_parcours?: string; distance_km: number;
  denivele_positif_m?: number; denivele_negatif_m?: number; depart?: string | null; arrivee?: string | null;
  lat?: number; lng?: number; coordinates?: LL[];
};

const NOM_DESCENTE = /descente|downhill|(?<![\p{L}\d])dh(?![\p{L}\d])|slope|enduro|freeride/iu;
const NOM_MONTEE = /ascension|mont[ée]e|grimp/iu;
/** Sports où l'on présente un aller simple dans le sens de la montée (le vélo de route et les voies
 *  vertes se font dans les deux sens : laissés tels quels, sauf « Ascension… » ou « Montée… »). */
const SPORTS_A_PIED = new Set(["Randonnée", "Trail", "Running"]);

/** Minuscules, sans accents, tirets et apostrophes en espaces : pour lire les lieux dans un nom. */
const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[-'’_]/g, " ").replace(/\s+/g, " ").trim();

/**
 * Le NOM dit-il déjà ce sens ? « De Montrottier à Sain-Bel » avec départ Montrottier et arrivée
 * Sain-Bel : le tracé suit son nom, le retourner le contredirait (relecture du 28/11/2026).
 */
export function nomDitCeSens(p: Pick<Fiche, "nom" | "depart" | "arrivee">): boolean {
  if (!p.depart || !p.arrivee) return false;
  const n = norm(p.nom), d = norm(p.depart), a = norm(p.arrivee);
  if (!d || !a || d === a) return false;
  const i = n.indexOf(d), j = n.indexOf(a);
  return i >= 0 && j >= 0 && i < j;
}

/** Ce parcours est-il un aller simple gardé dans le sens de la descente, à retourner ? */
export function aOrienterEnMontee(p: Fiche): boolean {
  if (cheminFige(p)) return false;                      // CC BY-ND : le sens du producteur ne se retourne pas
  if (p.type_parcours !== "Aller simple") return false;
  const dp = Number(p.denivele_positif_m) || 0, dm = Math.abs(Number(p.denivele_negatif_m) || 0);
  // Nettement en descente : au moins 100 m de plus, et le double de la montée.
  if (!(dm - dp >= 100 && dm >= 2 * dp)) return false;
  if (NOM_MONTEE.test(p.nom)) return true;              // « Montée enduro », « Ascension… » : même en VTT ou à vélo
  if (NOM_DESCENTE.test(p.nom)) return false;           // une descente nommée reste une descente
  if (nomDitCeSens(p)) return false;                    // « De A à B », déjà de A vers B
  return SPORTS_A_PIED.has(p.sport);
}

/** Distance (m) entre deux points [lng, lat]. */
function metres(a: LL, b: LL): number {
  const R = 6371000, r = Math.PI / 180;
  const s = Math.sin(((b[1] - a[1]) * r) / 2) ** 2 + Math.cos(a[1] * r) * Math.cos(b[1] * r) * Math.sin(((b[0] - a[0]) * r) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

/** La fiche d'un parcours dont le tracé est retourné (pur : rejoué par les tests). */
export function ficheRetournee(p: Fiche, trace: LL[]): Fiche {
  const dp = Number(p.denivele_positif_m) || 0, dm = Math.abs(Number(p.denivele_negatif_m) || 0);
  const debut = trace[0], fin = trace[trace.length - 1];
  const auDebut = typeof p.lat === "number" && typeof p.lng === "number" && metres([p.lng, p.lat], debut) <= 100;
  const r = champsDuRelief(p, { dp: dm, dm: dp, min: Number(p.altitude_min_m) || 0, max: Number(p.altitude_max_m) || 0, pente: Number(p.pente_max_pct) || 0 });
  // `montee_max_m` (la plus longue montée d'un ancien calcul) décrivait l'AUTRE sens : retiré, comme le
  // fait déjà parcours-traces-appliquer.ts (aucun écran ne le lit).
  const { montee_max_m: _ancienSens, ...reste } = p as Fiche & { montee_max_m?: unknown };
  return {
    ...reste,
    denivele_positif_m: dm, denivele_negatif_m: dp,
    difficulte: r.difficulte, temps_estime: r.temps_estime, duree_min: r.duree_min, calories_kcal: r.calories_kcal,
    // Échange SANS repli : une arrivée inconnue devient un départ inconnu (relecture du 28/11/2026 :
    // « Arette → (rien) » devenait « Arette → Arette », une arrivée inventée).
    depart: p.arrivee ?? null, arrivee: p.depart ?? null,
    ...(auDebut ? { lat: Math.round(fin[1] * 1e6) / 1e6, lng: Math.round(fin[0] * 1e6) / 1e6 } : {}),
    ...(Array.isArray(p.coordinates) && p.coordinates.length > 1 ? { coordinates: [...p.coordinates].reverse() } : {}),
  };
}

const TEMOIN = "data/.orienter-montee-en-cours";

async function principal() {
  const ecrire = process.argv.includes("--ecrire");
  if (existsSync(TEMOIN)) {
    console.error(`Une écriture précédente a été coupée (${TEMOIN}) : tracés et fiches peuvent ne plus s'accorder. Restaurer data/ depuis git, supprimer le témoin, puis relancer.`);
    process.exit(2);
  }
  const SOURCE = "data/parcours_certifies.json";
  const catalogue = JSON.parse(readFileSync(SOURCE, "utf8")) as Fiche[];
  const tranches = Array.from({ length: TRANCHES }, (_, t) =>
    JSON.parse(gunzipSync(readFileSync(path.join(dossierTraces(), `${t}.json.gz`))).toString("utf8")) as Record<string, string>);
  const touchees = new Set<number>();
  let n = 0, sansTrace = 0;
  const exemples: string[] = [];
  const out = catalogue.map((p) => {
    if (!aOrienterEnMontee(p)) return p;
    const t = trancheDe(p.osm_id);
    const enc = tranches[t][String(p.osm_id)];
    const trace = enc ? decoder(enc) : (Array.isArray(p.coordinates) && p.coordinates.length > 1 ? p.coordinates : null);
    if (!trace) { sansTrace++; return p; }
    if (enc) { tranches[t][String(p.osm_id)] = encoder([...trace].reverse()); touchees.add(t); }
    n++;
    if (exemples.length < 15) exemples.push(`  ${p.nom} (${p.sport}) : D+ ${p.denivele_positif_m} → ${Math.abs(Number(p.denivele_negatif_m))}`);
    return ficheRetournee(p, trace);
  });
  console.log(`${n} allers simples remis dans le sens de la montée (${sansTrace} sans tracé, laissés), ${touchees.size} tranches de tracés touchées`);
  console.log(exemples.join("\n"));
  if (!ecrire) { console.log("\nÀ blanc : rien n'est écrit."); return; }
  arreterSiDepasse([{ quoi: "parcours retournés", n, max: seuil(process.argv, "--max-retournes", 2500) }]);
  // ⚠️ ÉCRITURE EN DEUX TEMPS (relecture du 28/11/2026) : tout est d'abord écrit à côté (.tmp), puis
  // renommé. Un TÉMOIN posé avant les renommages et retiré après dit qu'une écriture a été coupée
  // (disque plein) : relancer sur un état à moitié écrit retournerait des tracés DEUX fois.
  for (const t of touchees) writeFileSync(path.join(dossierTraces(), `${t}.json.gz.tmp`), gzipSync(JSON.stringify(tranches[t]), { level: 9 }));
  writeFileSync(`${SOURCE}.tmp`, JSON.stringify(out));
  writeFileSync(TEMOIN, new Date().toISOString());
  for (const t of touchees) renameSync(path.join(dossierTraces(), `${t}.json.gz.tmp`), path.join(dossierTraces(), `${t}.json.gz`));
  renameSync(`${SOURCE}.tmp`, SOURCE);
  unlinkSync(TEMOIN);
  console.log(`\n${SOURCE} et data/traces écrits. Lancer ensuite : npx tsx scripts/parcours-compacter.ts`);
}

if (process.argv[1]?.endsWith("parcours-orienter-montee.ts")) void principal();
