/**
 * UNE SÉANCE DU PLAN, ÉCRITE POUR GARMIN (25/12/2026).
 *
 * On part des étapes que `buildWorkoutDescription` écrit déjà pour intervals.icu : une seule conversion du
 * plan, sinon l'écran et le poignet finiraient par décrire deux séances.
 *
 * ⚠️ UNE LIGNE QU'ON NE SAIT PAS LIRE = RIEN NE PART. Une séance amputée d'une étape est pire qu'absente.
 */
import { buildWorkoutDescription, motifSansMontre } from "@/lib/watch/intervals";
import { avecFcMaxMontre, type CiblesFc } from "@/lib/coach/fcCible";
import { TEST_VMA_MONTRE } from "@/lib/coach/testVmaDemande";

export type EtapeGarmin = {
  type: "WorkoutStep"; stepOrder: number; intensity: string; description: string;
  durationType: "TIME" | "DISTANCE"; durationValue: number;
  targetType: "PACE" | "HEART_RATE" | "OPEN"; targetValueLow: number | null; targetValueHigh: number | null;
};
export type SeanceGarmin = {
  workoutName: string; description: string; sport: "RUNNING" | "CYCLING"; workoutProvider: string; workoutSourceId: string;
  isSessionTransitionEnabled: false; segments: [{ segmentOrder: 1; sport: "RUNNING" | "CYCLING"; steps: EtapeGarmin[] }];
};

const ETAPES_MAX = 100;
/**
 * Garmin comprend les battements, intervals.icu seulement des % d'une FC max : on passe par cette échelle,
 * choisie pour que l'aller-retour soit EXACT (250 bpm : un battement vaut 0,4 %). Ce n'est la FC max de personne.
 */
export const ECHELLE_FC = 250;

const intensite = (label: string): string =>
  /échauffement|marche active/i.test(label) ? "WARMUP"
    : /retour au calme|marche pour finir/i.test(label) ? "COOLDOWN"
    : /récup|trot|^marche/i.test(label) ? "RECOVERY"
    : /effort|palier|seuil|vma|spécifique|accélérée|ligne droite|à fond/i.test(label) ? "INTERVAL" : "ACTIVE";

const mParS = (allure: string): number => { const [m, s] = allure.split(":").map(Number); return Math.round((1000 / (m * 60 + s)) * 10000) / 10000; };

function etape(ligne: string, ordre: number): EtapeGarmin | null {
  const m = /^- (?:(.*?) )?(\d+(?:\.\d+)?)(mtr|km|m|s)(?: (.*))?$/.exec(ligne.trim());
  if (!m) return null;
  const valeur = Number(m[2]) * (m[3] === "km" ? 1000 : m[3] === "m" ? 60 : 1);
  if (!(valeur > 0)) return null;
  const reste = m[4] ?? "";
  const allure = /^(\d{1,2}:\d{2})-(\d{1,2}:\d{2}) pace\b ?(.*)$/.exec(reste);
  const fc = /^([\d.]+)-([\d.]+)% HR\b ?(.*)$/.exec(reste);
  const zone = /^Z([1-5]) HR\b ?(.*)$/.exec(reste);
  const label = (m[1] ?? allure?.[3] ?? fc?.[3] ?? zone?.[2] ?? reste).trim();
  const base = { type: "WorkoutStep" as const, stepOrder: ordre, intensity: intensite(label), durationType: m[3] === "km" || m[3] === "mtr" ? "DISTANCE" as const : "TIME" as const, durationValue: Math.round(valeur) };
  // L'allure LENTE donne la vitesse basse : les deux bornes s'inversent en passant aux m/s.
  if (allure) return { ...base, description: label, targetType: "PACE", targetValueLow: mParS(allure[2]), targetValueHigh: mParS(allure[1]) };
  if (fc) return { ...base, description: label, targetType: "HEART_RATE", targetValueLow: Math.round(Number(fc[1]) * ECHELLE_FC / 100), targetValueHigh: Math.round(Number(fc[2]) * ECHELLE_FC / 100) };
  // ⚠️ UNE ZONE SANS BATTEMENTS MESURÉS NE DEVIENT PAS LA ZONE DE LA MONTRE : les siennes ne sont pas découpées
  // comme les nôtres, elle sonnerait à tort. Pas de cible, et le libellé dit la zone.
  return { ...base, description: [label, zone ? `Zone ${zone[1]}` : ""].filter(Boolean).join(" · "), targetType: "OPEN", targetValueLow: null, targetValueHigh: null };
}

export function versGarmin(s: { name: string; description: string; sport: "Run" | "Ride" }): SeanceGarmin | null {
  const coupe = s.description.lastIndexOf("\n\n");
  if (coupe < 0) return null;
  const steps = s.description.slice(coupe + 2).split("\n").map((l, i) => etape(l, i + 1));
  if (!steps.length || steps.length > ETAPES_MAX || steps.some((x) => x === null)) return null;
  const sport = s.sport === "Ride" ? "CYCLING" as const : "RUNNING" as const;
  return {
    workoutName: s.name, description: s.description.slice(0, coupe).slice(0, 1024), sport, workoutProvider: "Pacevo", workoutSourceId: "Pacevo",
    isSessionTransitionEnabled: false, segments: [{ segmentOrder: 1, sport, steps: steps as EtapeGarmin[] }],
  };
}

/** Le test VMA : intervals.icu n'en reçoit que le texte ; Garmin accepte des étapes sans cible, le chrono des 6 min y est. */
export const testVmaGarmin = (titre: string): SeanceGarmin | null =>
  versGarmin({ name: titre, sport: "Run", description: `${TEST_VMA_MONTRE}\n\n- 15m Z1 HR Échauffement très facile\n- 6m À fond, régulier\n- 10m Z1 HR Retour au calme` });

/** Une séance du plan. `null` : rien à courir (repos, renforcement, course), ou texte que la conversion ne lit pas. */
export function seanceGarminDe(d: { title: string; detail: string; type: string; moment?: "matin" | "soir" | null }, o: {
  objectif: string | null; vma: number | null; warmMin: number | null; coolMin: number | null; ciblesFc: CiblesFc | null; siIllisible?: () => void;
}): SeanceGarmin | null {
  const fc = avecFcMaxMontre(o.ciblesFc, ECHELLE_FC);
  // Sans FC mesurée : tout en allure (« montre inconnue »), plutôt que des zones qui ne sont pas les siennes.
  const b = buildWorkoutDescription(d.title, d.detail, d.type, o.objectif, o.vma, o.warmMin, o.coolMin, fc ? "Garmin" : null, fc, d.moment);
  const s = b && versGarmin(b);
  // Des fractions que la conversion ne lit pas : c'est une séance à courir, pas un repos. Elle ne part pas, et ça se voit.
  if (b ? !s : motifSansMontre(d.title, d.detail, d.type) === "fractions illisibles") o.siIllisible?.();
  return s;
}
