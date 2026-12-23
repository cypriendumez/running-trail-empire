/**
 * LES ANTÉCÉDENTS QUI INTERDISENT L'EFFORT MAXIMAL — une seule liste, pour le coach (`noMaxEffort`,
 * budget de qualité et menu), le verrou du test VMA (`autoCoach`) et l'interface (`testVmaAEviterDe`)
 * (19/11/2026). Le catalogue santé (`src/data/healthCatalog.ts`) le dit pour chacun : antécédent
 * cardiaque (« AUCUNE séance maximale… sans accord explicite de son médecin »), covid long (« aucune
 * intensité »), grossesse (« pas d'effort maximal »). La liste vivait recopiée dans le seul coach : le
 * verrou posait le test « 6 min À FOND » à ces coureurs, et le tableau de bord les y invitait.
 */
import type { Lang } from "@/lib/i18n/translations";

export const ANTECEDENTS_SANS_EFFORT_MAXIMAL = ["cardiaque", "covid_long", "grossesse"] as const;
/**
 * Ceux qui interdisent TOUTE intensité, pas seulement l'effort maximal : le covid long (« uniquement en
 * Z1-Z2, aucune intensité tant que la VFC n'est pas remontée à sa base »). Le coach ne connaît pas la VFC
 * d'avant la maladie (sa base est la moyenne des 14 derniers jours, tirée vers le bas par la fatigue), et
 * beaucoup de coureurs n'en ont aucune : zéro qualité tant que l'antécédent est déclaré (décision de
 * Cyprien sur l'avis de @HeadCoach, 19/11/2026).
 */
export const ANTECEDENTS_SANS_INTENSITE = ["covid_long"] as const;
/**
 * Ceux qui se pilotent À LA SENSATION, sans allure chiffrée ni cible de FC : la grossesse (« Pilote à la
 * sensation et à la conversation, PAS à la FC (elle est faussée) ») — les allures viendraient d'une VMA
 * d'avant la grossesse. Rien n'est envoyé à la montre (décisions de Cyprien, 20/11/2026).
 */
export const ANTECEDENTS_A_LA_SENSATION = ["grossesse"] as const;

/**
 * Les zones du profil pour lesquelles le renforcement se fait SANS SAUT (23/12/2026) : fracture de fatigue, tibia,
 * tendon d'Achille. Avec les antécédents sans effort maximal (cardiaque, covid long, grossesse), le renforcement
 * gardait fentes sautées, bondissements et corde à sauter (essais de @HeadCoach). Ce n'est pas un soin ni un
 * exercice ciblé (lib/coach/renforcement, règle 3) : on retire les impacts, rien n'est ajouté.
 */
export const ZONES_SANS_SAUT = ["fracture_fatigue", "tibia", "achille"] as const;

const parmi = (healthConditions: unknown, liste: readonly string[]): boolean =>
  Array.isArray(healthConditions) && healthConditions.some((s) => typeof s === "string" && liste.includes(s));

/** `health_conditions` du profil (liste de slugs) : l'un d'eux interdit-il l'effort maximal ? */
export function effortMaximalInterdit(healthConditions: unknown): boolean {
  return parmi(healthConditions, ANTECEDENTS_SANS_EFFORT_MAXIMAL);
}

/** L'un d'eux interdit-il toute intensité (aucune séance de qualité) ? */
export function intensiteInterdite(healthConditions: unknown): boolean {
  return parmi(healthConditions, ANTECEDENTS_SANS_INTENSITE);
}

/** Le renforcement se fait-il sans saut : antécédent sans effort maximal, ou zone osseuse ou tendineuse déclarée ? */
export function renfoSansSaut(healthConditions: unknown, zones: unknown): boolean {
  return effortMaximalInterdit(healthConditions) || parmi(zones, ZONES_SANS_SAUT);
}

/** L'un d'eux se pilote-t-il à la sensation (aucune allure, aucune FC, rien sur la montre) ? */
export function pilotageSensation(healthConditions: unknown): boolean {
  return parmi(healthConditions, ANTECEDENTS_A_LA_SENSATION);
}

/**
 * La note des écrans de REPÈRES (VMA et temps prédits, allures et zones cardiaques) pour un coureur guidé à la
 * sensation (`components/sante/NoteReperesSensation`, 23/12/2026) : ces chiffres restent affichés, la note dit
 * qu'ils ne sont pas des cibles. Aucun chiffre dans la phrase, et l'antécédent n'est pas nommé.
 */
export const REPERES_SENSATION_T: Record<Lang, string> = {
  fr: "Ton plan se court à la sensation : ces chiffres sont des repères, pas des cibles à tenir. Pendant l'effort, tu dois pouvoir parler.",
  en: "Your plan is run by feel: these figures are reference points, not targets to hold. You should be able to talk throughout.",
  de: "Dein Plan wird nach Gefühl gelaufen: Diese Werte sind Anhaltspunkte, keine Ziele, die du halten musst. Unterwegs solltest du dich unterhalten können.",
  es: "Tu plan se corre por sensaciones: estas cifras son referencias, no objetivos que mantener. Durante el esfuerzo debes poder hablar.",
  pt: "O teu plano corre-se pela sensação: estes números são referências, não metas a cumprir. Durante o esforço, deves conseguir falar.",
};

/**
 * COVID LONG : « si l'athlète se sent plus mal 24-48 h APRÈS une séance, réduis immédiatement et oriente-le
 * vers son médecin » (catalogue santé). Signal : le bilan du matin à 4-5/5 (fatigue ou jambes) dans les deux
 * jours qui suivent une sortie — la séance du jour devient un repos (décision de Cyprien, 20/11/2026).
 */
// `course` : le jour d'une course, que le plan garde (le départ appartient au coureur) — ajouté à son « pourquoi ». Il
// conseille de NE PAS prendre le départ (décision de Cyprien du 20/11/2026, sur l'avis de @HeadCoach : la réadaptation
// du covid long déconseille l'effort en présence d'un malaise post-effort), et d'en parler au médecin avant la suivante.
export const MALAISE_T: Record<Lang, { motif: string; why: string; course: string }> = {
  fr: { motif: "bilan du matin après une séance : fatigue marquée — repos aujourd'hui ; si cela se répète, parles-en à ton médecin",
    why: "Ton bilan de ce matin montre une fatigue marquée après ta dernière séance : avec l'antécédent déclaré dans ta santé, on se repose aujourd'hui. Si cela se répète, parles-en à ton médecin.",
    course: " ⚠️ Bilan du matin : nettement plus mal après ta dernière séance. Mieux vaut ne pas prendre le départ aujourd'hui — la décision t'appartient. Parles-en à ton médecin avant ta prochaine course." },
  en: { motif: "morning check-in after a session: marked fatigue — rest today; if it happens again, talk to your doctor",
    why: "Your check-in this morning shows marked fatigue after your last session: with the health history you declared, today is a rest day. If it happens again, talk to your doctor.",
    course: " ⚠️ Morning check-in: clearly worse after your last session. It is better not to start today — the decision is yours. Talk to your doctor before your next race." },
  de: { motif: "Morgen-Check nach einer Einheit: deutliche Müdigkeit — heute Ruhe; wenn es wieder vorkommt, sprich mit deiner Ärztin oder deinem Arzt",
    why: "Dein Morgen-Check zeigt deutliche Müdigkeit nach deiner letzten Einheit: Mit der angegebenen Vorgeschichte ist heute Ruhetag. Wenn es wieder vorkommt, sprich mit deiner Ärztin oder deinem Arzt.",
    course: " ⚠️ Morgen-Check: nach der letzten Einheit deutlich schlechter. Starte heute besser nicht — die Entscheidung liegt bei dir. Sprich vor deinem nächsten Rennen mit deiner Ärztin oder deinem Arzt." },
  es: { motif: "chequeo matinal tras una sesión: cansancio marcado — descanso hoy; si se repite, háblalo con tu médico",
    why: "Tu chequeo de esta mañana muestra un cansancio marcado tras tu última sesión: con el antecedente declarado en tu salud, hoy toca descanso. Si se repite, háblalo con tu médico.",
    course: " ⚠️ Chequeo de la mañana: claramente peor tras tu última sesión. Mejor no tomar la salida hoy — la decisión es tuya. Háblalo con tu médico antes de tu próxima carrera." },
  pt: { motif: "balanço da manhã após uma sessão: cansaço marcado — descanso hoje; se se repetir, fala com o teu médico",
    why: "O teu balanço desta manhã mostra um cansaço marcado após a tua última sessão: com o antecedente declarado na tua saúde, hoje é dia de descanso. Se se repetir, fala com o teu médico.",
    course: " ⚠️ Balanço da manhã: claramente pior após a tua última sessão. É melhor não partir hoje — a decisão é tua. Fala com o teu médico antes da tua próxima prova." },
};

/**
 * Le motif affiché au coureur (« Dis-le-lui clairement », catalogue santé) : ce qui est écarté, pourquoi,
 * et qui peut lever la limite. Une orientation, aucun diagnostic ; l'antécédent n'est pas nommé.
 */
export const EFFORT_MAX_T: Record<Lang, { motif: (sansIntensite: boolean) => string }> = {
  fr: { motif: (s) => s
    ? "antécédent déclaré dans ta santé : aucune intensité pour l'instant, de l'endurance facile seulement — seul ton médecin peut lever cette limite"
    : "antécédent déclaré dans ta santé : ni VMA ni test, une séance au seuil bas au plus par semaine — seul ton médecin peut lever cette limite" },
  en: { motif: (s) => s
    ? "health history you declared: no intensity for now, easy endurance only — only your doctor can lift this limit"
    : "health history you declared: no VO₂max work or test, at most one low-threshold session a week — only your doctor can lift this limit" },
  de: { motif: (s) => s
    ? "angegebene Vorgeschichte: vorerst keine Intensität, nur lockere Ausdauer — nur deine Ärztin oder dein Arzt kann diese Grenze aufheben"
    : "angegebene Vorgeschichte: kein vVO2max-Training und kein Test, höchstens eine Einheit an der unteren Schwelle pro Woche — nur deine Ärztin oder dein Arzt kann diese Grenze aufheben" },
  es: { motif: (s) => s
    ? "antecedente declarado en tu salud: ninguna intensidad por ahora, solo resistencia suave — solo tu médico puede levantar este límite"
    : "antecedente declarado en tu salud: ni VAM ni test, como mucho una sesión de umbral bajo por semana — solo tu médico puede levantar este límite" },
  pt: { motif: (s) => s
    ? "antecedente declarado na tua saúde: nenhuma intensidade por agora, só resistência leve — só o teu médico pode levantar este limite"
    : "antecedente declarado na tua saúde: nem VAM nem teste, no máximo uma sessão de limiar baixo por semana — só o teu médico pode levantar este limite" },
};
