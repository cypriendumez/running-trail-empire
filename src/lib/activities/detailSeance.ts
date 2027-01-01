// ─────────────────────────────────────────────────────────────────────────────
//  LE DÉTAIL D'UNE SÉANCE (bloc intervals.icu) — les chiffres, sans le rendu.
//
//  Sorti de `components/admin/SessionDetail` le 17/12/2026 pour être testable : ce
//  composant client porte l'écran du coureur (/dashboard/activite) ET celui du coach.
//  Défauts constatés ce jour-là sur pacevo.fr et corrigés ici :
//    • tout était en français en dur, nombres compris (« 12.2 km/h » même en français) ;
//    • « Indice polarisation 0 » : une valeur que intervals.icu n'a pas calculée,
//      affichée comme une mesure ;
//    • deux dénivelés sur la même page (voir `deniveleSeance`) ;
//    • « Nb d'intervalles 11 » à côté de « Tours / intervalles (12) » ;
//    • l'axe d'allure gradué à côté de la courbe (voir `graduationsAllure`).
//
//  Aucun import serveur ni dictionnaire : ce module entre dans le bundle client.
// ─────────────────────────────────────────────────────────────────────────────
import type { Lang } from "@/lib/i18n/base";
import { fmtNombre } from "@/lib/i18n/nombres";
import { sportOf } from "@/lib/intervals/sport";
import { chiffreKmh, seLitEnVitesse } from "./vitesse";
import { DETAIL_SEANCE, uniteCadence, type TextesDetailSeance } from "./detailSeanceI18n";

export type ItemDetail = { label: string; val: string; unit?: string };
export type CleSection = "charge" | "cardio" | "allure" | "puissance" | "cadence" | "forme" | "denivele" | "temps" | "conditions";
export type SectionDetail = { cle: CleSection; title: string; items: ItemDetail[] };
export type PuissanceDetail = { avg: number; max: number; np: number | null } | null;

export const textesDetail = (lang: Lang | string): TextesDetailSeance => DETAIL_SEANCE[lang as Lang] ?? DETAIL_SEANCE.fr;

/** Un nombre fini, sinon `null` — zéro compris (une altitude moyenne de 0 m existe). */
const fini = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
/**
 * Un nombre STRICTEMENT POSITIF, sinon `null`.
 *
 * ⚠️ intervals.icu renvoie 0, et non `null`, pour ce qu'il n'a pas calculé : la séance
 * du 15/12/2026 affichait « Indice polarisation 0 ». Une FC, une charge, une cadence ou
 * un poids nuls ne sont pas des mesures : ce sont des absences, qui ne s'affichent pas.
 */
const positif = (v: unknown): number | null => { const x = fini(v); return x != null && x > 0 ? x : null; };
/** Non nul : l'indice de polarisation peut être négatif, mais 0 y veut dire « non calculé ». */
const nonNul = (v: unknown): number | null => { const x = fini(v); return x != null && x !== 0 ? x : null; };

/** Allure en minutes décimales → « 4'50 ». Arrondi à la seconde AVANT de couper : 4,999 donnait « 4'60 ». */
export function fmtAllureMin(min: number): string {
  if (!Number.isFinite(min) || min <= 0) return "—";
  const s = Math.round(min * 60);
  return `${Math.floor(s / 60)}'${String(s % 60).padStart(2, "0")}`;
}
/** Vitesse en m/s → allure « 4'50 », ou « — » pour une vitesse quasi nulle (arrêt). */
export const allureDepuisMps = (mps: number | null | undefined): string =>
  (typeof mps === "number" && mps > 0.3 ? fmtAllureMin(1000 / 60 / mps) : "—");
/** Durée en secondes → « 0h46 » (« — » si absente). */
export const fmtDureeH = (s: number | null): string =>
  (s != null && s > 0 ? `${Math.floor(s / 3600)}h${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}` : "—");

/**
 * LE DÉNIVELÉ D'UNE SÉANCE — UNE SEULE SOURCE : celui d'intervals.icu (`total_elevation_gain`).
 *
 * ⚠️ DEUX CHIFFRES SUR LA MÊME PAGE (15/12/2026) : « D+ 33 m » en haut, « Dénivelé + 72 m »
 * plus bas et dans la liste des séances. Le premier n'était PAS celui d'intervals.icu : la
 * route `/api/activity-detail` le recalculait elle-même sur le flux d'altitude lissé (seuil
 * de 0,5 m), et ce recalcul passait devant. Le second est la valeur de la montre telle
 * qu'intervals.icu la donne, celle que la synchro range dans `workouts.elevation_gain_m`
 * (`lib/intervals/workoutRow`) et que lisent la liste, les trophées et les défis. C'est
 * donc elle qu'on affiche partout ; le recalcul est retiré des routes.
 */
export function deniveleSeance(a: Record<string, unknown>): { gain: number | null; perte: number | null } {
  const g = fini(a.total_elevation_gain), p = fini(a.total_elevation_loss);
  return { gain: g != null ? Math.round(g) : null, perte: p != null ? Math.round(p) : null };
}

/** À vélo, la moyenne se lit en km/h (« 2:00 /km » pour 45 km en 1 h 30). `type` : celui d'intervals.icu. */
export const activiteEnVitesse = (a: Record<string, unknown>): boolean => typeof a.type === "string" && seLitEnVitesse(sportOf(a.type));
/** Vitesse en m/s → « 30,0 », ou « — » à l'arrêt. */
export const kmhDepuisMps = (mps: number | null | undefined, lang: Lang | string): string =>
  (typeof mps === "number" && mps > 0.3 ? chiffreKmh(mps * 3.6, lang) : "—");

/** Les chiffres clés de l'en-tête (six cases ; « — » quand la mesure manque). */
export function chiffresEnTete(a: Record<string, unknown>, lang: Lang | string): ItemDetail[] {
  const t = textesDetail(lang);
  const d = positif(a.distance), charge = positif(a.icu_training_load), fc = positif(a.average_heartrate);
  const { gain } = deniveleSeance(a);
  return [
    { label: t.distance, val: d != null ? fmtNombre(d / 1000, lang, 2) : "—", unit: "km" },
    { label: t.duree, val: fmtDureeH(positif(a.moving_time)) },
    activiteEnVitesse(a)
      ? { label: t.vitesseMoy, val: kmhDepuisMps(positif(a.average_speed), lang), unit: "km/h" }
      : { label: t.allure, val: allureDepuisMps(positif(a.average_speed)), unit: "/km" },
    { label: t.charge, val: charge != null ? fmtNombre(charge, lang, 0) : "—" },
    { label: t.fcMoy, val: fc != null ? fmtNombre(fc, lang, 0) : "—", unit: "bpm" },
    { label: t.dPlus, val: gain != null ? fmtNombre(gain, lang, 0) : "—", unit: "m" },
  ];
}

/**
 * Les panneaux de métriques. `toursAffiches` : le nombre de lignes du tableau des tours
 * quand il est affiché.
 *
 * ⚠️ « Nb d'intervalles 11 » à côté de « Tours / intervalles (12) » (15/12/2026) : le
 * premier est le compte de tours de la MONTRE (`icu_lap_count`), le second les intervalles
 * qu'intervals.icu a découpés. Deux comptes différents sous le même nom. Quand le tableau
 * est là, son en-tête donne déjà le compte : la case disparaît. Sinon, elle dit d'où vient
 * son chiffre (« Tours (montre) »).
 */
export function construireSections(
  a: Record<string, unknown>, power: PuissanceDetail, lang: Lang | string, opts: { toursAffiches?: number | null } = {},
): SectionDetail[] {
  const t = textesDetail(lang);
  const f = (v: number | null, dec = 0): string | null => (v != null ? fmtNombre(v, lang, dec) : null);
  const it = (label: string, v: string | null, unit?: string): ItemDetail | null => (v != null && v !== "" && v !== "—" ? { label, val: v, unit } : null);
  const mk = (raw: (ItemDetail | null)[]): ItemDetail[] => raw.filter((x): x is ItemDetail => x !== null);
  const velo = activiteEnVitesse(a);
  const sp = positif(a.average_speed), gap = positif(a.gap), vmax = positif(a.max_speed);
  const cad = positif(a.average_cadence), foulee = positif(a.average_stride);
  const { gain, perte } = deniveleSeance(a);
  const appareil = typeof a.device_name === "string" && a.device_name.trim() ? a.device_name
    : a.appareil === "telephone_gps" ? t.telephoneGps : null;
  return ([
    { cle: "charge", title: t.sChargeIntensite, items: mk([
      it(t.chargeTss, f(positif(a.icu_training_load))),
      it(t.intensite, f(positif(a.icu_intensity)), "%"),
      it(t.trimp, f(positif(a.trimp))),
      it(t.chargeFc, f(positif(a.hr_load))),
      it(t.polarisation, f(nonNul(a.polarization_index), 2)),
      it(t.teAerobie, f(positif(a.aerobic_te), 1)),
    ]) },
    { cle: "cardio", title: t.sCardio, items: mk([
      it(t.fcMoyenne, f(positif(a.average_heartrate)), "bpm"),
      it(t.fcMax, f(positif(a.max_heartrate)), "bpm"),
      it(t.fcRepos, f(positif(a.icu_resting_hr)), "bpm"),
      it(t.lthr, f(positif(a.lthr)), "bpm"),
      it(t.decrochage, f(fini(a.decoupling), 1), "%"),
    ]) },
    { cle: "allure", title: t.sAllureVitesse, items: mk([
      it(t.allureMoy, sp != null && !velo ? allureDepuisMps(sp) : null, "/km"),
      it(t.allureGap, gap != null && !velo ? allureDepuisMps(gap) : null, "/km"),
      it(t.vitesseMoy, f(sp != null ? sp * 3.6 : null, 1), "km/h"),
      it(t.vitesseMax, f(vmax != null ? vmax * 3.6 : null, 1), "km/h"),
    ]) },
    { cle: "puissance", title: t.sPuissance, items: mk([
      it(t.puissanceMoy, f(positif(power?.avg)), "W"),
      it(t.puissanceMax, f(positif(power?.max)), "W"),
      it(t.puissanceNp, f(positif(power?.np)), "W"),
    ]) },
    { cle: "cadence", title: t.sCadenceFoulee, items: mk([
      // intervals.icu compte les tours d'UNE jambe : ×2 pour des pas par minute.
      it(t.cadence, f(cad != null ? cad * 2 : null), uniteCadence(lang)),
      it(t.foulee, f(foulee, 2), "m"),
    ]) },
    { cle: "forme", title: t.sForme, items: mk([
      it(t.ctl, f(positif(a.icu_ctl))),
      it(t.atl, f(positif(a.icu_atl))),
    ]) },
    { cle: "denivele", title: t.sDenivele, items: mk([
      it(t.distance, f(positif(a.distance) != null ? (a.distance as number) / 1000 : null, 2), "km"),
      it(t.dPlus, f(gain), "m"),
      it(t.deniveleMoins, f(perte), "m"),
      it(t.altitudeMoy, f(fini(a.average_altitude)), "m"),
      it(t.altitudeMax, f(fini(a.max_altitude)), "m"),
    ]) },
    { cle: "temps", title: t.sTemps, items: mk([
      it(t.tempsMouvement, fmtDureeH(positif(a.moving_time))),
      it(t.tempsTotal, fmtDureeH(positif(a.elapsed_time))),
      opts.toursAffiches ? null : it(t.toursMontre, f(positif(a.icu_lap_count))),
    ]) },
    { cle: "conditions", title: t.sConditions, items: mk([
      it(t.calories, f(positif(a.calories)), "kcal"),
      it(t.temperature, f(fini(a.average_temp)), "°C"),
      it(t.poids, f(positif(a.icu_weight), 1), "kg"),
      it(t.appareil, appareil),
    ]) },
  ] as SectionDetail[]).filter((s) => s.items.length > 0);
}

/**
 * LES GRADUATIONS DE L'AXE D'ALLURE (minutes par km, axe inversé : le plus rapide en haut).
 *
 * ⚠️ CONSTAT DU 17/12/2026 : l'axe lisait 5'30 / 6'36 / 7'42 / 8'48 de haut en bas, la
 * courbe (≈ 4'50/km) tracée AU-DESSUS du 5'30. Deux causes : le domaine « auto » de Recharts
 * s'étirait jusqu'aux allures de marche des premières secondes (vitesse quasi nulle au
 * départ, plafonnée à 12'/km par la route), ce qui écrasait la vraie course dans le haut
 * du graphique ; et ses graduations « rondes » en minutes décimales (pas de 1,1 min =
 * 66 s) ne tombaient sur aucune allure lisible, la plus haute étant masquée.
 *
 * Ici : l'échelle suit le cœur de la séance (5e–95e centiles, les points du départ restent
 * hors cadre), et les graduations tombent sur des allures rondes (15 s, 30 s, 1 ou 2 min).
 * Les deux bornes du domaine SONT des graduations : rien n'est tracé au-delà d'un repère.
 */
export function graduationsAllure(valeurs: readonly (number | null | undefined)[]): { domaine: [number, number]; ticks: number[] } | null {
  const v = valeurs.filter((x): x is number => typeof x === "number" && Number.isFinite(x) && x > 0).sort((x, y) => x - y);
  if (v.length < 4) return null;
  const q = (p: number) => v[Math.min(v.length - 1, Math.max(0, Math.round(p * (v.length - 1))))];
  let lo = q(0.05), hi = q(0.95);
  if (hi - lo < 0.5) { const m = (lo + hi) / 2; lo = m - 0.25; hi = m + 0.25; }
  const pas = [0.25, 0.5, 1, 2, 5].find((p) => (Math.ceil(hi / p) - Math.floor(lo / p)) <= 4) ?? 5;
  const bas = Math.max(pas, Math.floor(lo / pas) * pas), haut = Math.ceil(hi / pas) * pas;
  const ticks: number[] = [];
  for (let x = bas; x <= haut + 1e-9; x += pas) ticks.push(Math.round(x * 100) / 100);
  if (ticks.length < 2) ticks.push(Math.round((bas + pas) * 100) / 100);
  return { domaine: [ticks[0], ticks[ticks.length - 1]], ticks };
}
