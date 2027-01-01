// ─────────────────────────────────────────────────────────────────────────────
//  CE QU'UN ENTRAÎNEUR AJOUTE À UNE SÉANCE. Duel à l'aveugle du 26/12/2026 : les plans de Pacevo donnaient l'allure et la
//  distance, pas le dénivelé d'un trail, ni le ravitaillement, ni le fait qu'un chrono est hors de portée. Règles de
//  @HeadCoach : le dénivelé de la sortie longue monte d'un cinquième ou de 100 m, le plus grand des deux, une semaine où la distance ne monte pas, sans dépasser
//  60 % de celui de la course (40 % en affûtage) ; dénivelé de la course ou du passé inconnu : aucun chiffre.
// ─────────────────────────────────────────────────────────────────────────────

import type { Lang } from "@/lib/i18n/translations";
import { partVmaTenable, porteeObjectif } from "@/lib/coach/allureTenable";

/** `allure` : tenable aujourd'hui sur la distance ; `de` / `a` : la fourchette de temps. */
export type EcartObjectif = { allure: string; de: string; a: string };

/** Incertitude de la projection : la VMA est souvent estimée, l'endurance propre à chacun. */
const MARGE = 0.03;

const chrono = (sec: number): string => {
  const m = Math.round(sec / 60), h = Math.floor(m / 60);
  return h > 0 ? `${h} h ${String(m % 60).padStart(2, "0")}` : `${m} min`;
};

/** Ce que la forme permet aujourd'hui, quand le chrono visé est hors de portée. `null` sinon, ou si la VMA est inconnue. */
export function ecartObjectif(o: Parameters<typeof porteeObjectif>[0], vma: number | null | undefined): EcartObjectif | null {
  if (!porteeObjectif(o, vma)?.horsDePortee) return null;
  const km = Number(o!.distanceKm), allure = 3600 / (Number(vma) * partVmaTenable(km)), s = Math.round(allure);
  return { allure: `${Math.floor(s / 60)}'${String(s % 60).padStart(2, "0")}`, de: chrono(allure * km * (1 - MARGE)), a: chrono(allure * km * (1 + MARGE)) };
}

const OBJECTIF: Record<Lang, (vise: string, e: { visee: string } & EcartObjectif) => string> = {
  fr: (v, e) => ` 🎯 TON OBJECTIF : ${v} demande ${e.visee}/km. Ta forme d'aujourd'hui permet plutôt ${e.allure}/km, soit entre ${e.de} et ${e.a}. Ton objectif reste enregistré ; tes séances partent de ta forme actuelle et accélèrent avec elle.`,
  en: (v, e) => ` 🎯 YOUR GOAL: ${v} means ${e.visee}/km. Your fitness today allows about ${e.allure}/km, so between ${e.de} and ${e.a}. Your goal stays saved; your sessions start from your current fitness and get faster with it.`,
  de: (v, e) => ` 🎯 DEIN ZIEL: ${v} verlangt ${e.visee}/km. Deine heutige Form erlaubt eher ${e.allure}/km, also zwischen ${e.de} und ${e.a}. Dein Ziel bleibt gespeichert; deine Einheiten gehen von deiner aktuellen Form aus und werden mit ihr schneller.`,
  es: (v, e) => ` 🎯 TU OBJETIVO: ${v} exige ${e.visee}/km. Tu forma de hoy permite más bien ${e.allure}/km, es decir, entre ${e.de} y ${e.a}. Tu objetivo sigue guardado; tus sesiones parten de tu forma actual y se aceleran con ella.`,
  pt: (v, e) => ` 🎯 O TEU OBJETIVO: ${v} exige ${e.visee}/km. A tua forma de hoje permite antes ${e.allure}/km, ou seja, entre ${e.de} e ${e.a}. O teu objetivo continua guardado; as tuas sessões partem da tua forma atual e aceleram com ela.`,
};
export const noteObjectif = (l: Lang, vise: string, e: { visee: string } & EcartObjectif): string => OBJECTIF[l](vise, e);

const jours = (de: string, a: string) => Math.round((Date.parse(`${a.slice(0, 10)}T12:00:00Z`) - Date.parse(`${de.slice(0, 10)}T12:00:00Z`)) / 86400000);

/** Le D+ à viser sur la prochaine sortie longue (m, à 50 m près), ou `null` quand rien ne permet de le chiffrer. */
export function dplusSortieLongue(o: { courses: readonly { date: string; dplusM: number | null; km?: number | null }[]; aujourdhui: string; dplusCourseM: number | null; /** La distance de la course : sa pente borne la montée. */ courseKm?: number | null; affutage: boolean; fatigue: boolean; /** La sortie posée : le dénivelé d'une plus longue ne compte qu'à proportion (950 m visés sur 11 km parce qu'il les avait grimpés sur 42). */ km?: number; /** Une fragilité durable : le dénivelé déjà couru, ni plus ni moins. */ tient?: boolean; /** La distance monte déjà cette semaine : jamais les deux à la fois. */ distanceMonte?: boolean }): number | null {
  if (!(Number(o.dplusCourseM) > 0)) return null;
  const vus = o.courses.filter((c) => { const j = jours(c.date, o.aujourdhui); return j >= 0 && j <= 30 && c.dplusM != null && Number(c.dplusM) >= 0; })
    .map((c) => Number(c.dplusM) * (o.km && Number(c.km) > o.km ? o.km / Number(c.km) : 1));
  if (!vus.length) return null;
  const plus = Math.max(...vus), plafond = o.dplusCourseM! * (o.affutage ? 0.4 : 0.6);
  // ⚠️ L'ENTRAÎNEMENT NE MONTE PAS PLUS RAIDE QUE LA COURSE (relecture et @HeadCoach, 01/01/2027) : à distance égale, cent mètres de plus par semaine
  // menaient à 1 300 m sur 14 km pour une course à 52 m par kilomètre. Ce qu'il court déjà de plus raide n'est pas retiré.
  const pente = o.km && Number(o.courseKm) > 0 ? o.dplusCourseM! / Number(o.courseKm) * o.km : Infinity;
  // Tenu, il s'arrondit au plus proche : vers le bas, 388 m courus sur 400 perdaient un cran par mois jusqu'à 50.
  // Fatigué ou en affûtage : jamais plus que ce qui est déjà fait.
  const vise = Math.min(plafond, o.affutage || o.fatigue ? plus * 0.75 : o.tient || o.distanceMonte ? Math.round(plus / 50) * 50 : Math.max(plus, Math.min(pente, Math.max(plus * 1.2, plus + 100))));
  const m = Math.floor(vise / 50) * 50;
  return m >= 50 ? m : null;
}

/** Au-delà de cette durée, la sortie longue se ravitaille. */
export const MINUTES_RAVITO = 90;

const LONGUE: Record<Lang, { chiffre: (m: number, sentier: boolean) => string; sans: string; /** Une route qui monte : du dénivelé, pas des chemins. */ sansRoute: string; marche: string; ravito: string }> = {
  fr: { chiffre: (m, s) => ` ⛰️ Vise environ ${m} m de dénivelé positif${s ? ", sur sentier si possible" : ""}.`, sans: " ⛰️ Choisis un parcours qui ressemble à ta course : sentiers, montées et descentes.", sansRoute: " ⛰️ Choisis un parcours qui ressemble à ta course : des montées et des descentes.", marche: " Marche dans les fortes pentes (plus de 15 %), garde l'effort facile, descends à petits pas.", ravito: " 🥤 Plus de 1 h 30 : emporte à boire et de quoi manger, et teste ce que tu prendras en course." },
  en: { chiffre: (m, s) => ` ⛰️ Aim for about ${m} m of climbing${s ? ", on trails if possible" : ""}.`, sans: " ⛰️ Pick a route that looks like your race: trails, climbs and descents.", sansRoute: " ⛰️ Pick a route that looks like your race: climbs and descents.", marche: " Walk the steep parts (over 15%), keep the effort easy, take short steps downhill.", ravito: " 🥤 Longer than 1 h 30: carry water and something to eat, and test what you will use on race day." },
  de: { chiffre: (m, s) => ` ⛰️ Ziel: etwa ${m} Höhenmeter${s ? ", möglichst auf Trails" : ""}.`, sans: " ⛰️ Wähle eine Strecke, die deinem Wettkampf ähnelt: Trails, Anstiege und Abstiege.", sansRoute: " ⛰️ Wähle eine Strecke, die deinem Wettkampf ähnelt: Anstiege und Abstiege.", marche: " Geh in steilen Passagen (über 15 %), bleib locker, lauf bergab mit kurzen Schritten.", ravito: " 🥤 Länger als 1 h 30: Nimm Getränke und etwas zu essen mit und teste, was du im Wettkampf nimmst." },
  es: { chiffre: (m, s) => ` ⛰️ Busca unos ${m} m de desnivel positivo${s ? ", por senderos si es posible" : ""}.`, sans: " ⛰️ Elige un recorrido parecido a tu carrera: senderos, subidas y bajadas.", sansRoute: " ⛰️ Elige un recorrido parecido a tu carrera: subidas y bajadas.", marche: " Camina en las pendientes fuertes (más del 15 %), mantén el esfuerzo fácil y baja con pasos cortos.", ravito: " 🥤 Más de 1 h 30: lleva bebida y algo de comer, y prueba lo que tomarás en carrera." },
  pt: { chiffre: (m, s) => ` ⛰️ Procura cerca de ${m} m de desnível positivo${s ? ", em trilhos se possível" : ""}.`, sans: " ⛰️ Escolhe um percurso parecido com a tua prova: trilhos, subidas e descidas.", sansRoute: " ⛰️ Escolhe um percurso parecido com a tua prova: subidas e descidas.", marche: " Caminha nas subidas fortes (mais de 15 %), mantém o esforço fácil e desce com passos curtos.", ravito: " 🥤 Mais de 1 h 30: leva bebida e algo para comer, e testa o que vais tomar na prova." },
};

/** Ce qui s'ajoute au texte de la sortie longue. `minutes` inconnu : rien sur le ravitaillement. */
export function conseilLongue(l: Lang, o: { trail: { dplusLongueM: number | null; sentier?: boolean } | null; minutes: number | null }): string {
  const t = LONGUE[l];
  return (o.trail ? (o.trail.dplusLongueM != null ? t.chiffre(o.trail.dplusLongueM, o.trail.sentier !== false) : o.trail.sentier === false ? t.sansRoute : t.sans) + t.marche : "")
    + (o.minutes != null && o.minutes >= MINUTES_RAVITO ? t.ravito : "");
}
