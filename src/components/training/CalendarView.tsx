"use client";

import { useState, useRef, useMemo } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, Target, X, Plus, StickyNote, Flag, Loader2, Trash2, ChevronLeft, ChevronRight, LayoutGrid, List, CalendarRange, CalendarDays, CalendarClock, CalendarOff, ListChecks, ArrowLeft, ChevronDown, AlertTriangle, Crown, Info, Ban } from "lucide-react";
import Link from "next/link";
import { RenfoGuide } from "@/components/training/RenfoGuide";
import { guideRenfoAffiche } from "@/lib/coach/guideRenfo";
import { fmtDistance, type UnitSystem } from "@/lib/units";
import { useT } from "@/lib/i18n/LanguageProvider";
import { mentionPlanIa } from "@/lib/ai/mentionIa";
import { jourLocal } from "@/lib/streak/compute";
import { cleRealisme, realismeMasque as estMasque } from "@/lib/coach/realismeCle";
import { afficherHeure } from "@/lib/races/heure";
import { corpsDitSonEchauffement, dureeEntiere, extractBody, minutesAutour, premierePhrase, semainePasEcrite } from "@/lib/calendar/texte";
import { libelleType } from "@/lib/ai/planI18n";
import type { Lang } from "@/lib/i18n/translations";
import { BandeauAbsences, FormAbsence } from "@/components/training/Absences";
import { ABSENCE_T } from "@/components/training/absencesI18n";
import { absencesDe, type Absence } from "@/lib/coach/absences";
import { decaleJour } from "@/lib/streak/compute";
import { AvisCoach } from "@/components/training/AvisCoach";
import { formatDateCivile } from "@/lib/time/fuseau";
import { semainesFaites, lienSeanceFaite, dureeFaite, type SeanceFaite } from "@/lib/calendrier/faites";
import { FAITES_T } from "./faitesI18n";
import { isRun } from "@/lib/intervals/sport";
import { fill } from "@/lib/i18n/base";
import { useFuseau } from "@/lib/time/FuseauProvider";
import type { RappelAffiche } from "@/lib/coach/rappelPremium";
import { nomPhase } from "@/lib/plans/phasesI18n";
import { erreurServeur, messageApi } from "@/lib/i18n/erreurServeur";

/** Le même jour dans une autre langue — affichage seulement (cf. lib/ai/planI18n.ts). */
export type PlannedText = { title?: string; subtitle?: string; why?: string; tags?: string[] };

// `confirmed: false` = jour prévisionnel, que le coach automatique réajustera d'ici là.
export type Planned = { date: string; type: string; title: string; detail: string; why: string; feel: string; tags: string[]; confirmed?: boolean;
  /** Séance PROPOSÉE par le modèle et publiée par l'éditeur (`data.ia`) : le panneau du jour
   *  le dit (règlement IA, art. 50 ; audit juridique du 30/11/2026). Absent = plan calculé. */
  ia?: boolean;
  /** Créneau, quand la journée est doublée. Absent = séance unique. */
  moment?: "matin" | "soir";
  /** Le guide général d'exercices peut-il s'afficher sous ce renforcement ? Calculé ICI sur le texte canonique
   *  français, avant sa traduction (lib/coach/guideRenfo) : `false` quand le plan exclut les sauts. */
  guideRenfo?: boolean;
  /** Traductions du plan. `type` n'y figure pas : il reste français partout, parce que
   *  c'est lui qui décide de la catégorie, de la couleur et de la séance poussée sur la
   *  montre. Une langue absente retombe sur le français, jamais sur du vide. */
  i18n?: Record<string, PlannedText> };
/** Jour bloqué par le coureur : aucune séance (`lib/coach/joursBloques`). */
export type CalBloque = { id: string; date: string; /** Le jour fait partie d'une absence déclarée (`lib/coach/absences`). */ absence?: Absence | null };
export type CalNote = { id: string; date: string; text: string };
export type CalRace = { id: string; date: string; name: string; location: string; distanceKm: number | null; isObjective?: boolean;
  /** Priorité dans la saison (`lib/coach/saison`) ; l'objectif déclaré est toujours A. */
  priorite?: "A" | "B" | "C" };

/**
 * Explication du plan de la semaine, sérialisée par le coach autonome AU MOMENT où il
 * génère les séances (`auto_coach_state`). Elle ne peut donc pas contredire ce qui est
 * affiché : les deux sortent du même contexte, au même instant.
 *
 * Défaut réel qu'elle corrige : après être passé d'un objectif 10 km à un marathon,
 * l'athlète voyait sept footings identiques et croyait son changement ignoré. Le plan
 * ÉTAIT devenu spécifique marathon ; simplement, aucune qualité n'était posée cette
 * semaine-là (ratio aigu:chronique 2,4, TSB −44). L'app le savait et se taisait.
 */
export type CoachState = {
  at?: string; readiness?: "vert" | "jaune" | "orange" | "rouge"; reasons?: string[]; advice?: string;
  qBudget?: number; objective?: { race?: string; raceDate?: string; distanceKm?: number } | null;
  daysToRace?: number | null; phase?: string | null; heureDepart?: string | null;
  plannedQuality?: string[]; nextWeekQuality?: string[]; targetKm?: number; longRunKm?: number;
  /** Réalisme de l'objectif : chrono hors de portée, préparation trop courte pour la
   *  distance visée. Affichés en clair — ils n'atteignaient jusqu'ici que l'IA. */
  warnings?: string[];
  /** La séance de qualité a été SAUVÉE par le plancher « préparation en cours » : elle
   *  est raccourcie. Sans ce champ, l'athlète lisait « (allégée) » sans savoir pourquoi. */
  qualityFloored?: boolean;
  /** Pas de séance dure à cause du départ, pas de la fatigue : le motif le dit déjà. */
  sansDure?: boolean;
  /** Séances de qualité prescrites et NON faites ces sept derniers jours. Le plan ne les
   *  rattrape pas : on le dit, sinon la séance disparaît sans explication. */
  qualiteManquee?: string[];
  /** Date de la prochaine séance de qualité réellement posée dans le plan. */
  prochaineQualite?: string | null;
  /** Ce qui a été fait hors course cette semaine — souvent l'explication d'un allègement
   *  que le calendrier, qui ne montre que la course, rendait incompréhensible. */
  cross?: { label?: string; minutes?: number; tss?: number; sharePct?: number } | null;
  /** Ce que la dernière séance a montré, et ce que ça change. Depuis que le plan se
   *  republie juste après une séance, le calendrier bouge sous les yeux de l'athlète :
   *  il doit pouvoir lire la raison sans ouvrir une page d'analyse. */
  lastSession?: { date?: string; label?: string; shows?: string[]; effect?: string } | null;
};

// Catégorie canonique d'une séance (à partir du libellé libre du coach) → couleur + légende i18n.
type Cat = "endurance" | "long" | "vma" | "threshold" | "recovery" | "renfo" | "rest" | "bike";
const CAT_COLOR: Record<Cat, { bg: string; fg: string; soft: string }> = {
  rest: { bg: "#71717a", fg: "#52525b", soft: "#f4f4f5" },
  recovery: { bg: "#0284c7", fg: "#0369a1", soft: "#e0f2fe" },
  threshold: { bg: "#ea580c", fg: "#c2410c", soft: "#ffedd5" },
  vma: { bg: "#dc2626", fg: "#b91c1c", soft: "#fee2e2" },
  renfo: { bg: "#7c3aed", fg: "#6d28d9", soft: "#ede9fe" },
  long: { bg: "#16a34a", fg: "#15803d", soft: "#dcfce7" },
  endurance: { bg: "#059669", fg: "#047857", soft: "#d1fae5" },
  bike: { bg: "#0891b2", fg: "#0e7490", soft: "#cffafe" },
};
const LEGEND_ORDER: Cat[] = ["endurance", "long", "bike", "vma", "threshold", "recovery", "renfo", "rest"];
function categoryOf(t: string): Cat {
  const s = t.toLowerCase();
  if (/repos|rest|ruhe|descans/.test(s)) return "rest";
  if (/vélo|velo|bike|cycl|home ?trainer|fahrrad|bici|radfahren/.test(s)) return "bike";
  if (/récup|recup|recovery|erholung/.test(s)) return "recovery";
  if (/seuil|tempo|threshold|schwelle|umbral|limiar/.test(s)) return "threshold";
  if (/vma|fractionn|interval|vo2|vo₂|série|series|serie/.test(s)) return "vma";
  if (/renfo|muscu|gainage|force|strength|kräft|fuerza|força/.test(s)) return "renfo";
  if (/long/.test(s)) return "long";
  return "endurance";
}
const typeColor = (t: string) => CAT_COLOR[categoryOf(t)];
const isRenfo = (t: string) => categoryOf(t) === "renfo";
const fmtKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;


// Détail d'une séance prêt à afficher. Comme la montre (cf. intervals.ts → stepsForType), pour une course
// on reconstruit échauffement (FC, durée du profil) + corps + retour au calme (FC, durée du profil).
type SessionDetail =
  | { mode: "plain"; text: string }     // repos / renfo : un seul bloc
  | { mode: "wrapped"; body: string };  // course : échauffement/retour au calme reconstruits autour du corps

function sessionDetail(type: string, detail: string): SessionDetail | null {
  const raw = (detail || "").trim();
  if (!raw) return null;
  const cat = categoryOf(type);
  if (cat === "rest" || cat === "renfo") return { mode: "plain", text: raw };  // pas une course continue
  const body = extractBody(raw);
  // Le texte dit lui-même comment s'échauffer (jour de course, test VMA), ou il donne la durée entière de la séance
  // (veille de course, récupération, marche-course) : il s'affiche seul, sans les minutes du profil.
  if (corpsDitSonEchauffement(body) || dureeEntiere(type, raw)) return { mode: "plain", text: raw };
  return { mode: "wrapped", body };
}

/** Une seule référence : un `[]` par défaut, neuf à chaque rendu, relancerait la resynchronisation sans fin. */
const AUCUN_BLOQUE: CalBloque[] = [];

export function CalendarView({ sessions: sessionsProp, notes: notesProp = [], bloques: bloquesProp = AUCUN_BLOQUE, joursCourus = null, faites = null, joursDispo = null, absencesOuvertes = false, races: racesProp = [], coachState = null, rappelPremium = null, weekStart = "mon", units = "metric", warmupMin = 15, cooldownMin = 10, enPanne = false, realismeMasque = null, vueParDefaut = "month" }: { sessions: Planned[]; /** Séances déjà faites (les plus récentes) ; `null` : lecture en panne. */ faites?: SeanceFaite[] | null; notes?: CalNote[]; bloques?: CalBloque[]; /** Jours courus (AAAA-MM-JJ), pour l'effet d'une absence. */ joursCourus?: string[] | null; joursDispo?: number[] | null; /** Déclarer une absence : formules payantes et essai (la route le vérifie aussi). */ absencesOuvertes?: boolean; races?: CalRace[]; coachState?: CoachState | null; /** Ce que Premium aurait changé à ce plan (Starter seulement, décidé par la page). */ rappelPremium?: RappelAffiche | null; weekStart?: "mon" | "sun"; units?: UnitSystem; warmupMin?: number; cooldownMin?: number; /** La lecture des séances a ÉCHOUÉ : le mois est vide par accident, pas parce qu'il n'y a rien. */ enPanne?: boolean; /** Clé de l'avertissement de réalisme que l'athlète a choisi de ne plus voir (réglages). */ realismeMasque?: string | null; /** Vue ouverte à l'arrivée : « agenda » sur téléphone (décidé côté serveur, donc sans clignotement). */ vueParDefaut?: "month" | "agenda" }) {
  const { t, lang } = useT();
  // LA SÉANCE EST AFFICHÉE DANS LA LANGUE DE L'ATHLÈTE, résolue ICI et pas au serveur :
  // le sélecteur de langue est instantané et ne recharge pas la page. `type` n'est jamais
  // traduit — il pilote la catégorie, la couleur et la séance poussée sur la montre.
  const sessions = useMemo(() => sessionsProp.map((s0) => {
    const s = { ...s0, guideRenfo: guideRenfoAffiche(s0.detail) };
    const tr = s.i18n?.[lang];
    if (!tr) return s;   // français, ou séance publiée avant la traduction du plan
    return { ...s,
      title: tr.title ?? s.title, detail: tr.subtitle ?? s.detail,
      why: tr.why ?? s.why, tags: tr.tags ?? s.tags };
  }), [sessionsProp, lang]);
  const [sel, setSel] = useState<string | null>(null);
  const [notes, setNotes] = useState<CalNote[]>(notesProp);
  const [races, setRaces] = useState<CalRace[]>(racesProp);
  const [bloques, setBloques] = useState<CalBloque[]>(bloquesProp);
  // Le serveur a relu le calendrier (`router.refresh`) : sa réponse remplace l'état local. Sans cela, une absence posée
  // sur un autre appareil restait invisible ici, même après le refus « tu as déjà une absence sur ces dates ».
  const [bloquesLus, setBloquesLus] = useState(bloquesProp);
  if (bloquesLus !== bloquesProp) { setBloquesLus(bloquesProp); setBloques(bloquesProp); }
  const router = useRouter();
  /** Le premier jour proposé dans le formulaire d'absence ; `null` = fermé. */
  const [absenceDu, setAbsenceDu] = useState<string | null>(null);
  const [adding, setAdding] = useState<null | "note" | "race">(null);
  const [noteText, setNoteText] = useState("");
  // Priorité par défaut : C — noter une course ne doit rien bouleverser (lib/coach/saison).
  const [race, setRace] = useState({ name: "", location: "", distanceKm: "", priorite: "C" as "A" | "B" | "C" });
  const [busy, setBusy] = useState(false);
  /** Créneau affiché quand la journée est doublée (0 = matin, 1 = soir). Remis à zéro
   *  à chaque changement de jour : garder l'index du jour précédent afficherait le soir
   *  d'une journée qui n'a qu'une séance. */
  const [momentIdx, setMomentIdx] = useState(0);
  const [suggest, setSuggest] = useState<{ name: string; city: string; distanceKm: number | null; date: string; type: string }[]>([]);
  // ⚠️ SUR TÉLÉPHONE, L'AGENDA D'ABORD (Cyprien, 21/09/2026 : « je dois aller sur le côté
  // alors que c'est mieux quand je défile »). La grille Mois fait 700 px de large : sur
  // 375 px elle se lit en défilant LATÉRALEMENT, la liste Agenda se lit en défilant
  // verticalement. Le choix vient du serveur (agent utilisateur) pour que le premier
  // rendu soit déjà le bon ; l'onglet Mois reste à un geste.
  const [view, setView] = useState<"month" | "agenda">(vueParDefaut);
  const [offset, setOffset] = useState(0); // décalage en blocs de 4 semaines
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const heroRef = useRef<HTMLDivElement | null>(null);
  const absenceRef = useRef<HTMLDivElement | null>(null);
  const boutonAbsenceRef = useRef<HTMLButtonElement | null>(null);

  const onRaceName = (v: string) => {
    setRace((r) => ({ ...r, name: v }));
    if (searchTimer.current) clearTimeout(searchTimer.current);
    if (v.trim().length < 2) { setSuggest([]); return; }
    searchTimer.current = setTimeout(async () => {
      try {
        const res = await fetch(`/api/races/search?q=${encodeURIComponent(v.trim())}`);
        const j = await res.json();
        setSuggest(Array.isArray(j.races) ? j.races : []);
      } catch { /* recherche silencieuse */ }
    }, 250);
  };
  const pickRace = (s: { name: string; city: string; distanceKm: number | null }) => {
    setRace((r) => ({ ...r, name: s.name, location: s.city || "", distanceKm: s.distanceKm != null ? String(s.distanceKm) : "" }));
    setSuggest([]);
  };

  // Une journée peut porter DEUX séances (matin + soir). Ce dictionnaire ne gardait que
  // la première : la seconde disparaissait de l'écran alors qu'elle existait en base et
  // partait bien sur la montre — un plan qui se contredit d'un support à l'autre.
  const coachByDate: Record<string, Planned[]> = {};
  for (const s of sessions) (coachByDate[s.date] ??= []).push(s);
  // Le matin avant le soir, quel que soit l'ordre d'arrivée des lignes.
  for (const k of Object.keys(coachByDate)) {
    coachByDate[k].sort((a, b) => (a.moment === "matin" ? -1 : b.moment === "matin" ? 1 : 0));
  }
  const notesByDate: Record<string, CalNote[]> = {};
  for (const n of notes) (notesByDate[n.date] ??= []).push(n);
  const racesByDate: Record<string, CalRace[]> = {};
  for (const r of races) (racesByDate[r.date] ??= []).push(r);

  // ⚠️ LE JOUR DE L'ATHLÈTE, PAS CELUI DE LA MACHINE. C'était `new Date()` mis à minuit :
  // entre minuit et 1 h à Paris, le serveur (UTC) vivait encore la veille — grille, jour
  // surligné et compteurs de la semaine décalés d'un jour, erreur React #418 au chargement
  // (01/11/2026 à 0 h 01). On part du jour civil dans le fuseau de l'athlète, posé à minuit
  // LOCAL : les calculs qui suivent (getDate, setDate…) donnent alors les mêmes jours des
  // deux côtés.
  const fuseauGrille = useFuseau();
  const [jy, jm, jd] = jourLocal(new Date(), fuseauGrille).split("-").map(Number);
  const today = new Date(jy, jm - 1, jd);
  const todayKey = fmtKey(today);
  const baseStart = new Date(today);
  baseStart.setDate(today.getDate() - (weekStart === "sun" ? today.getDay() : (today.getDay() + 6) % 7));
  const gridStart = new Date(baseStart);
  gridStart.setDate(baseStart.getDate() + offset * 7);
  const weeks = Array.from({ length: 4 }, (_, wi) =>
    Array.from({ length: 7 }, (_, di) => { const d = new Date(gridStart); d.setDate(gridStart.getDate() + wi * 7 + di); return d; }));
  const dayHeaders = Array.from({ length: 7 }, (_, i) => { const d = new Date(gridStart); d.setDate(gridStart.getDate() + i); return d.toLocaleDateString(lang, { weekday: "short" }); });
  const rangeLabel = `${weeks[0][0].toLocaleDateString(lang, { day: "numeric", month: "short" })} – ${weeks[3][6].toLocaleDateString(lang, { day: "numeric", month: "short" })}`;

  // Stats du hero (cette semaine / à venir / prochaine course) — indépendantes de la période affichée.
  const sow = new Date(today);
  sow.setDate(today.getDate() - (weekStart === "sun" ? today.getDay() : (today.getDay() + 6) % 7));
  const sowKey = fmtKey(sow);
  // ⚠️ 7 × 86 400 000 ms NE FONT PAS TOUJOURS 7 JOURS. Au passage à l'heure d'hiver la
  //    semaine en compte 169 : `sow + 168 h` retombait le DIMANCHE 23 h au lieu du lundi.
  //    Comme le filtre est `date < eowKey`, la séance du dimanche sortait du compte
  //    « N cette semaine ». Vérifié : semaine du 19 au 25 octobre 2026, fin calculée au
  //    25 au lieu du 26 — et le 25 octobre 2026 était un jour de course réel.
  //    `setDate` raisonne en jours de calendrier et ne connaît pas ce problème.
  const eow = new Date(sow); eow.setDate(sow.getDate() + 7);
  const eowKey = fmtKey(eow);
  // ⚠️ UN JOUR DE REPOS N'EST PAS UNE SÉANCE (22/12/2026) : « 8 cette semaine » s'affichait pour cinq
  //    séances et trois repos, dont deux jours de ski.
  const aFaire = sessions.filter((s) => categoryOf(s.type) !== "rest");
  const weekCount = aFaire.filter((s) => s.date >= sowKey && s.date < eowKey).length;
  const upcomingCount = aFaire.filter((s) => s.date >= todayKey).length;
  const dernierJourPose = sessions.reduce<string | null>((m, s) => (s.date >= todayKey && (!m || s.date > m) ? s.date : m), null);
  const nextRace = races.filter((r) => r.date >= todayKey).sort((a, b) => a.date.localeCompare(b.date))[0] ?? null;
  const nextRaceLabel = nextRace
    ? `${nextRace.name} · ${formatDateCivile(nextRace.date, lang, { day: "numeric", month: "short" })}`
    : t("cal.stat.noRace");
  const heroChips: { Icon: typeof Flag; text: string }[] = [
    { Icon: CalendarClock, text: `${weekCount} ${t("cal.stat.weekSessions")}` },
    { Icon: ListChecks, text: `${upcomingCount} ${t("cal.stat.periodSessions")}` },
    { Icon: Flag, text: nextRaceLabel },
  ];

  // Agenda : toutes les dates avec contenu, ≥ aujourd'hui, triées.
  const agendaDates = useMemo(() => {
    const set = new Set<string>([...Object.keys(coachByDate), ...Object.keys(notesByDate), ...Object.keys(racesByDate), ...bloques.map((b) => b.date)]);
    return [...set].filter((k) => k >= todayKey).sort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessions, notes, races, bloques]);

  // Les séances déjà faites, par semaine (24/12/2026) : le calendrier ne montrait que le plan.
  const txFaites = FAITES_T[lang] ?? FAITES_T.fr;
  const semainesDejaFaites = useMemo(() => (faites ? semainesFaites(faites, todayKey, weekStart) : null), [faites, todayKey, weekStart]);
  const faitesParJour = useMemo(() => {
    // Ce qui a été fait ce jour-là, pas un simple « fait » : une marche le jour d'un fractionné ne vaut pas le fractionné.
    const m: Record<string, { km: number; secondes: number }> = {};
    for (const sem of semainesDejaFaites ?? []) for (const f of sem.seances) {
      const j = (m[f.date] ??= { km: 0, secondes: 0 });
      if (isRun(f.sport)) j.km += f.distanceKm ?? 0;
      j.secondes += f.secondes ?? 0;
    }
    return m;
  }, [semainesDejaFaites]);

  const daySessions = sel ? coachByDate[sel] ?? [] : [];
  // Quand la journée est doublée, le panneau affiche UNE séance à la fois avec un
  // sélecteur : entasser deux descriptifs complets rendrait l'écran illisible.
  const coach = daySessions[Math.min(momentIdx, Math.max(0, daySessions.length - 1))] ?? null;
  const selNotes = sel ? (notesByDate[sel] ?? []) : [];
  const selRaces = sel ? (racesByDate[sel] ?? []) : [];
  /** Le blocage d'un jour : l'absence d'abord, un jour peut porter les deux. */
  const bloqueDu = (key: string) => bloques.find((b) => b.date === key && b.absence) ?? bloques.find((b) => b.date === key) ?? null;
  const badgeBloque = (b: CalBloque | null) => (b?.absence ? ABSENCE_T[lang].absence : t("cal.bloque.badge"));
  const selBloque = sel ? bloqueDu(sel) : null;
  // Le calcul lit TOUTES les absences (une absence finie hier compte encore pour les jambes) ; l'écran ne montre que celles à venir.
  const toutesAbsences = absencesDe(bloques.filter((b) => b.absence).map((b) => ({ data: { ...b.absence, absence: b.absence!.id } })));
  const absences = toutesAbsences.filter((a) => a.au >= todayKey);
  const vuParLeCoach = { aujourdhui: todayKey, toutes: toutesAbsences, joursSeuls: bloques.filter((b) => !b.absence).map((b) => b.date), courus: joursCourus, dispo: joursDispo };
  const coursesAVenir = races.filter((r) => r.date >= todayKey).sort((a, b) => a.date.localeCompare(b.date)).map((r) => ({ nom: r.name, date: r.date, preparee: !!r.isObjective || r.priorite === "A" }));

  // Détail de la séance sélectionnée, présenté en temps (échauffement/corps/retour au calme reconstruits au besoin).
  const detail = coach ? sessionDetail(coach.type, coach.detail) : null;
  const autour = coach ? minutesAutour(coach.detail) : null;
  type Phase = { label?: string; text: string; strong?: boolean };
  const phases: Phase[] | null = detail && detail.mode === "wrapped"
    ? [
        { label: t("cal.phase.warm"), text: t("cal.phase.warmText", { min: autour?.warm ?? warmupMin }) },
        { label: t("cal.phase.body"), text: detail.body, strong: true },
        { label: t("cal.phase.cool"), text: t("cal.phase.coolText", { min: autour?.cool ?? cooldownMin }) },
      ]
    : null;
  const plainSingle = detail && detail.mode === "plain" ? detail.text : null;

  const openDay = (key: string) => {
    setSel(key); setAdding(null); setNoteText(""); setRace({ name: "", location: "", distanceKm: "", priorite: "C" }); setSuggest([]);
    setMomentIdx(0);   // on ouvre toujours sur la première séance du jour
    // Si le jour a une séance, on remonte vers le hero pour y afficher son détail.
    if ((coachByDate[key] ?? []).length) heroRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  const weekLabel = (n: number) => (n > 1 ? t("cal.week.many", { n }) : t("cal.week.one", { n }));

  const addEntry = async () => {
    if (!sel || busy) return;
    setBusy(true);
    try {
      const payload = adding === "race"
        ? { date: sel, kind: "race", name: race.name, location: race.location, distanceKm: race.distanceKm, priorite: race.priorite }
        : { date: sel, kind: "note", text: noteText };
      const r = await fetch("/api/calendar-entry", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      const j = await r.json();
      if (!j.ok) { toast.error(messageApi(j, lang, t("cal.toast.failed"))); return; }
      if (adding === "race") {
        setRaces((rs) => [...rs, { id: j.id, date: sel, name: race.name, location: race.location, distanceKm: race.distanceKm ? Number(race.distanceKm) : null, priorite: race.priorite }]);
        // La course est enregistrée, mais l'objectif qu'elle devait poser a échoué (journalisé
        // côté serveur) : « visible dans l'onglet Courses » laisserait croire que le plan la vise.
        if (j.objectifPose === false) toast.error(t("cal.toast.objectifRate"));
        else toast.success(t("cal.toast.raceAdded"));
      } else {
        setNotes((ns) => [...ns, { id: j.id, date: sel, text: noteText }]);
        toast.success(t("cal.toast.noteAdded"));
      }
      setAdding(null); setNoteText(""); setRace({ name: "", location: "", distanceKm: "", priorite: "C" }); setSuggest([]);
    } catch { toast.error(t("cal.toast.saveFailed")); }
    finally { setBusy(false); }
  };

  // Priorité d'une course notée (lib/coach/saison) : le serveur régénère le plan.
  const changerPriorite = async (id: string, priorite: "A" | "B" | "C") => {
    if (busy) return;
    setBusy(true);
    try {
      const r = await fetch("/api/calendar-entry", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, priorite }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.ok) { toast.error(messageApi(j, lang, t("cal.toast.failed"))); return; }
      setRaces((rs) => rs.map((x) => (x.id === id ? { ...x, priorite } : x)));
      toast.success(t("cal.toast.prioOk"));
    } catch { toast.error(t("cal.toast.failed")); }
    finally { setBusy(false); }
  };
  // Bloquer ou débloquer le jour ouvert : le serveur rebâtit le plan, l'écran relit les séances.
  const basculerBlocage = async () => {
    if (!sel || busy) return;
    setBusy(true);
    try {
      const r = selBloque
        ? await fetch(`/api/calendar-entry?id=${selBloque.id}`, { method: "DELETE" })
        : await fetch("/api/calendar-entry", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ date: sel, kind: "bloque" }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.ok) { toast.error(messageApi(j, lang, t("cal.toast.failed"))); return; }
      setBloques((bs) => (selBloque ? bs.filter((b) => b.date !== sel) : [...bs, { id: String(j.id), date: sel }]));
      // Le choix est enregistré ; le plan, lui, a pu ne pas être refait (il le sera au prochain passage du coach).
      if (j.replanifie === false) toast.success(t("cal.toast.bloquePlusTard"));
      else toast.success(t(selBloque ? "cal.toast.debloque" : "cal.toast.bloque"));
      router.refresh();
    } catch { toast.error(t("cal.toast.failed")); router.refresh(); }
    finally { setBusy(false); }
  };
  const annulerAbsence = async (id: string) => {
    if (busy) return;
    const commencee = absences.some((a) => a.id === id && a.du < todayKey);
    setBusy(true);
    try {
      const r = await fetch(`/api/calendar-entry?absence=${encodeURIComponent(id)}`, { method: "DELETE" });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.ok) { toast.error(messageApi(j, lang, t("cal.toast.failed"))); return; }
      // Les jours déjà passés restent (la route les garde aussi) : l'absence s'arrête hier.
      const hier = decaleJour(todayKey, -1);
      setBloques((bs) => bs.filter((b) => b.absence?.id !== id || b.date < todayKey).map((b) => (b.absence?.id === id ? { ...b, absence: { ...b.absence, au: hier } } : b)));
      toast.success(j.replanifie === false ? t("cal.toast.bloquePlusTard") : commencee ? ABSENCE_T[lang].revenu : ABSENCE_T[lang].annulee);
      router.refresh();
    } catch { toast.error(t("cal.toast.failed")); router.refresh(); }
    finally { setBusy(false); }
  };
  const absenceAjoutee = (a: Absence, replanifie: boolean) => {
    const jours: CalBloque[] = [];
    for (let d = a.du; d <= a.au; d = decaleJour(d, 1)) jours.push({ id: `${a.id}:${d}`, date: d, absence: a });
    setBloques((bs) => [...bs, ...jours]);
    setAbsenceDu(null); boutonAbsenceRef.current?.focus({ preventScroll: true });
    toast.success(replanifie ? ABSENCE_T[lang].enregistree : t("cal.toast.bloquePlusTard"));
    router.refresh();
  };
  const del = async (id: string, kind: "note" | "race") => {
    try {
      const r = await fetch(`/api/calendar-entry?id=${id}`, { method: "DELETE" });
      const j = await r.json();
      if (j.ok) {
        if (kind === "race") setRaces((rs) => rs.filter((x) => x.id !== id));
        else setNotes((ns) => ns.filter((x) => x.id !== id));
      } else toast.error(messageApi(j, lang, t("cal.toast.failed")));
    } catch { toast.error(t("cal.toast.delFailed")); }
  };

  // ── Carte « séance » réutilisée (grille + agenda) ──
  const SessionCard = ({ s, dense }: { s: Planned; dense?: boolean }) => {
    const c = typeColor(s.type);
    return (
      <div className="overflow-hidden rounded-xl text-left" style={{ background: c.soft }}>
        <div className="h-1.5" style={{ background: c.bg }} />
        <div className={dense ? "p-1.5" : "p-2.5"}>
          <div className="flex items-center gap-1">
            {/* Le TYPE reste français dans la donnée (catégorie, couleur, séance montre) ;
                seul son LIBELLÉ suit la langue — sinon un écran allemand affichait
                « SORTIE LONGUE » au-dessus d'un texte allemand. */}
            <div className={`font-medium ${dense ? "text-[10px]" : "text-[11px]"}`} style={{ color: c.fg }}>{libelleType(s.type, lang)}</div>
            {s.confirmed === false && (
              <span title={t("cal.provisional.hint")} className={`rounded bg-white/80 px-1 font-semibold text-zinc-400 ${dense ? "text-[10px]" : "text-[10px]"}`}>~</span>
            )}
          </div>
          <div className={`font-semibold leading-tight text-zinc-800 ${dense ? "line-clamp-2 text-[11.5px]" : "text-sm"}`}>{s.title}</div>
          {/* ⚠️ EN VUE MOIS, ON AFFICHAIT LA PROSE ENTIÈRE, COUPÉE À 3 LIGNES. Or toute
              séance de course commence par le même échauffement reconstruit
              (« Échauffement 20 min progressif FC Z1→Z2 + 3 à 5 lignes droites… ») : les
              trois lignes visibles étaient donc IDENTIQUES d'une case à l'autre, et la
              coupure tombait juste avant ce qui les distingue. Mesuré sur cette page :
              369 des 798 mots — 46 % — dans huit blocs dont aucun n'était lisible
              jusqu'au bout, pour 328 px de hauteur.
              On montre le CORPS de la séance, que `extractBody` sait déjà isoler pour la
              vue détaillée : c'est la seule partie qui varie, et deux lignes suffisent.
              La prose complète reste accessible au clic, comme le dit l'en-tête. */}
          {s.detail && (() => {
            const resume = dense ? (sessionDetail(s.type, s.detail)?.mode === "wrapped"
              ? extractBody(s.detail) : s.detail) : s.detail;
            // En agenda, le texte entier : ses consignes de santé et de météo sont à la FIN, une coupure les cacherait (28/12/2026).
            return resume ? (
              <div className={`mt-0.5 whitespace-pre-line leading-snug text-zinc-500 ${dense ? "line-clamp-2 text-[10px]" : "text-xs"}`}>{resume}</div>
            ) : null;
          })()}
          {s.tags.length > 0 && <div className="mt-1 flex flex-wrap gap-0.5">{s.tags.slice(0, dense ? 3 : 6).map((tg) => <span key={tg} className={`rounded bg-white/70 px-1 py-px font-semibold text-zinc-500 ${dense ? "text-[10px]" : "text-[10px]"}`}>{tg}</span>)}</div>}
        </div>
      </div>
    );
  };

  return (
    <div className="min-h-screen">
      {/* ⚠️ UN MOIS VIDE PAR ACCIDENT RESSEMBLE À UN MOIS SANS PLAN. Si la lecture des
          séances a échoué, on le DIT — sinon l'athlète croit que son plan a disparu. */}
      {enPanne && (
        <div className="mx-4 mt-4 flex items-start gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm">
          <AlertTriangle className="mt-0.5 h-5 w-5 flex-shrink-0 text-rose-500" />
          <p className="text-rose-800">{t("cal.enPanne")}</p>
        </div>
      )}
      {/* ── Hero : par défaut = présentation du plan ; quand une séance est sélectionnée = son détail ── */}
      {/* Un vert profond, une seule teinte, comme la séance du jour du tableau de bord (passe
          « unslop », 06/11/2026) : plus de halos flous ni de liseré brillant. */}
      <div ref={heroRef} className="relative overflow-hidden rounded-2xl text-white shadow-[0_1px_2px_rgba(0,0,0,0.06),inset_0_1px_0_rgba(255,255,255,0.08)]" style={{ background: "linear-gradient(170deg,#065f46 0%,#064e3b 100%)" }}>
        {/* Marges resserrées sur téléphone (29/09/2026, « on défile trop ») : le bandeau
            prenait près d'un demi-écran avant la première séance. */}
        <div className="relative z-10 mx-auto max-w-6xl px-4 py-4 sm:px-5 sm:py-8">
          {coach ? (
            /* Détail de la séance du jour sélectionné */
            <>
              <button onClick={() => setSel(null)} className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-[12px] font-semibold text-white/90 ring-1 ring-white/20 transition hover:bg-white/20">
                <ArrowLeft className="h-3.5 w-3.5" /> {t("cal.hero.overview")}
              </button>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-md bg-white/10 px-2 py-1 text-xs font-medium">
                  <span className="h-2 w-2 rounded-full" style={{ background: typeColor(coach.type).bg }} />
                  {libelleType(coach.type, lang)}
                </span>
                <span className="text-[13px] text-white/70 first-letter:uppercase">
                  {sel && formatDateCivile(sel, lang, { weekday: "long", day: "numeric", month: "long" })}
                </span>
                {/* Jour prévisionnel : on le dit franchement plutôt que de laisser croire
                    à un plan figé — c'est justement parce qu'il bouge qu'il est personnalisé. */}
                <span className={`inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium ${coach.confirmed === false ? "bg-white/10 text-white/70" : "bg-white/15 text-white"}`}>
                  {coach.confirmed === false ? `~ ${t("cal.provisional")}` : `✓ ${t("cal.confirmed")}`}
                </span>
              </div>
              {coach.confirmed === false && (
                <p className="mt-2 text-[12px] leading-relaxed text-white/60">{t("cal.provisional.hint")}</p>
              )}
              {/* JOURNÉE DOUBLÉE — sélecteur matin / soir.
                  Empiler deux descriptifs complets rendrait le panneau illisible ; sans
                  sélecteur, la seconde séance resterait invisible alors qu'elle est bien
                  publiée et poussée sur la montre. */}
              {daySessions.length > 1 && (
                <div className="mt-3 inline-flex rounded-full bg-white/10 p-0.5 ring-1 ring-white/20">
                  {daySessions.map((ds, i) => (
                    <button key={i} onClick={() => setMomentIdx(i)}
                      aria-pressed={i === momentIdx}
                      className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                        i === momentIdx ? "bg-white text-zinc-900" : "text-white/70 hover:text-white"}`}>
                      {ds.moment === "matin" ? t("cal.morning") : ds.moment === "soir" ? t("cal.evening") : `#${i + 1}`}
                    </button>
                  ))}
                </div>
              )}
              <h1 className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">{coach.title}</h1>
              {phases ? (
                <div className="mt-2.5 max-w-2xl space-y-1.5">
                  {phases.map((p, i) => (
                    <div key={i} className="flex items-baseline gap-2.5">
                      {p.label
                        ? <span className="w-28 flex-shrink-0 text-[13px] text-white/60">{p.label}</span>
                        : <span className="relative top-1.5 h-1.5 w-1.5 flex-shrink-0 rounded-full bg-white/40" />}
                      <span className={`text-[14px] leading-relaxed ${p.strong ? "font-semibold text-white" : "text-white/85"}`}>{p.text}</span>
                    </div>
                  ))}
                </div>
              ) : plainSingle ? (
                <p className="mt-2 max-w-2xl whitespace-pre-line text-[15px] leading-relaxed text-white/90">{plainSingle}</p>
              ) : null}
              {coach.tags.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {coach.tags.map((tg) => <span key={tg} className="rounded-full bg-white/10 px-2.5 py-0.5 text-xs font-semibold text-white/90 ring-1 ring-white/15">{tg}</span>)}
                </div>
              )}
              {/* Le pourquoi reste TOUJOURS en clair : c'est lui qui porte « douleur signalée, consulte un médecin » et les
                  consignes de course (relecture du 28/12/2026). Seules les sensations se déplient sur téléphone. */}
              {coach.why && <div className="mt-3 max-w-2xl rounded-xl bg-white/10 p-3 text-sm leading-relaxed text-white/90 ring-1 ring-white/15"><b>{t("cal.panel.why")}&nbsp;:</b> {coach.why}</div>}
              {coach.feel && (
                <details className="group mt-2 rounded-xl bg-white/10 ring-1 ring-white/15 sm:hidden">
                  <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-3 text-sm font-semibold text-white [&::-webkit-details-marker]:hidden">
                    {t("cal.panel.feel")}
                    <ChevronDown className="h-4 w-4 text-white/60 transition-transform group-open:rotate-180" />
                  </summary>
                  <p className="px-3 pb-3 text-sm leading-relaxed text-white/90">{coach.feel}</p>
                </details>
              )}
              {coach.feel && <div className="mt-2 hidden max-w-2xl items-start gap-2 text-sm leading-relaxed text-white/80 sm:flex"><Target className="mt-0.5 h-4 w-4 flex-shrink-0 text-white/60" strokeWidth={1.5} /><span><b className="text-white">{t("cal.panel.feel")}&nbsp;:</b> {coach.feel}</span></div>}
              {coach.ia && <p data-ai-generated className="mt-2 max-w-2xl text-xs text-white/70">{mentionPlanIa(lang)}</p>}
            </>
          ) : (
            /* Présentation par défaut du calendrier */
            <>
              <span className="hidden items-center gap-1.5 text-[13px] text-emerald-100/75 sm:inline-flex">
                <CalendarDays className="h-4 w-4" strokeWidth={1.5} />
                {t("cal.eyebrow")}
              </span>
              <h1 className="mt-2 text-xl font-semibold tracking-tight sm:mt-3 sm:text-3xl">{t("cal.title")}</h1>
              <p className="mt-1.5 hidden max-w-2xl text-[15px] leading-relaxed text-white/85 sm:block">{t("cal.subtitle")}</p>
              <div className="mt-3 flex flex-wrap gap-1.5 sm:mt-4 sm:gap-2">
                {heroChips.map((c, i) => (
                  <span key={i} className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-[12px] font-semibold sm:px-3 sm:py-1.5 sm:text-[13px] text-white/90 ring-1 ring-white/15">
                    <c.Icon className="h-3.5 w-3.5 text-white/60" strokeWidth={1.5} />
                    {c.text}
                  </span>
                ))}
              </div>
            </>
          )}
        </div>
      </div>

      <div className="mx-auto max-w-6xl px-0 py-3 sm:px-5 sm:py-6">
      {/* Pourquoi le plan ressemble à ça — voir le commentaire du type CoachState. */}
      <CoachWhy state={coachState} rappel={rappelPremium} lang={lang} t={t} sessions={sessionsProp} realismeMasque={realismeMasque} />

      {/* Barre de contrôle : navigation période + bascule de vue */}
      <div ref={absenceRef} className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5">
          <button onClick={() => setOffset((o) => o - 4)} aria-label={t("cal.prevPeriod")} className="flex h-9 w-9 items-center justify-center rounded-xl border border-zinc-200 text-zinc-500 transition-colors hover:bg-zinc-50 hover:text-zinc-800"><ChevronLeft className="h-4 w-4" /></button>
          <button onClick={() => setOffset(0)} disabled={offset === 0} className="rounded-xl border border-zinc-200 px-3 py-2 text-sm font-semibold text-zinc-700 transition-colors hover:bg-zinc-50 disabled:opacity-40">{t("cal.today")}</button>
          <button onClick={() => setOffset((o) => o + 4)} aria-label={t("cal.nextPeriod")} className="flex h-9 w-9 items-center justify-center rounded-xl border border-zinc-200 text-zinc-500 transition-colors hover:bg-zinc-50 hover:text-zinc-800"><ChevronRight className="h-4 w-4" /></button>
          <span className="ml-2 hidden text-sm font-semibold text-zinc-500 first-letter:uppercase sm:inline">{rangeLabel}</span>
        </div>
        <button ref={boutonAbsenceRef} type="button" onClick={() => setAbsenceDu(absenceDu ? null : todayKey)} aria-expanded={absenceDu != null}
          className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-zinc-200 px-3.5 py-2 text-sm font-semibold text-zinc-700 transition-colors hover:bg-zinc-50 sm:ml-auto">
          <CalendarOff className="h-4 w-4 text-zinc-400" /> {ABSENCE_T[lang].bouton}
        </button>
        <div className="flex items-center gap-1 rounded-xl bg-zinc-100 p-1 text-sm font-semibold">
          {([["month", LayoutGrid, t("cal.view.month")], ["agenda", List, t("cal.view.agenda")]] as const).map(([v, Icon, label]) => (
            <button key={v} onClick={() => setView(v)} className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition-colors ${view === v ? "bg-white text-zinc-900 shadow-sm" : "text-zinc-500 hover:text-zinc-700"}`}>
              <Icon className="h-4 w-4" /> {label}
            </button>
          ))}
        </div>
      </div>

      {absenceDu && <FormAbsence key={absenceDu} ouvert={absencesOuvertes} du={absenceDu} aujourdhui={todayKey} courses={coursesAVenir} absences={absences} vu={vuParLeCoach} onFermer={() => { setAbsenceDu(null); boutonAbsenceRef.current?.focus({ preventScroll: true }); }} onAjoutee={absenceAjoutee} onConflit={() => router.refresh()} />}
      <BandeauAbsences aujourdhui={todayKey} absences={absences} vu={vuParLeCoach} courses={coursesAVenir} busy={busy} onAnnuler={annulerAbsence} />

      {/* Légende des types de séance */}
      <div className="mb-4 hidden flex-wrap items-center gap-x-4 gap-y-1.5 rounded-2xl border border-zinc-100 bg-zinc-50/60 px-4 py-2.5 sm:flex">
        <span className="text-xs font-medium text-zinc-400">{t("cal.legend")}</span>
        {LEGEND_ORDER.map((cat) => (
          <span key={cat} className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-600">
            <span className="h-2.5 w-2.5 rounded-full" style={{ background: CAT_COLOR[cat].bg }} />
            {t(`cal.cat.${cat}`)}
          </span>
        ))}
      </div>

      {view === "month" ? (
        <>
          <p className="mb-3 text-sm text-zinc-500">{t("cal.hint")}</p>
          <div className="-mx-1 overflow-x-auto px-1 pb-1">
            <div className="min-w-[700px] lg:min-w-0">
              <div className="mb-2.5 grid grid-cols-7 gap-2 sm:gap-3">
                {dayHeaders.map((d, i) => <div key={i} className="text-center text-xs font-medium text-zinc-400 first-letter:uppercase">{d}</div>)}
              </div>

              <div className="space-y-4">
                {weeks.map((week, wi) => {
                  const cats = week.flatMap((d) => coachByDate[fmtKey(d)] ?? []).map((s) => categoryOf(s.type));
                  const count = cats.filter((c) => c !== "rest").length; // un repos n'est pas une séance
                  // Au-delà des sept jours, le plan n'est pas encore écrit : ce n'est pas une semaine libre.
                  const pasEncore = semainePasEcrite(count, fmtKey(week[6]), dernierJourPose);
                  const uniqueCats = [...new Set(cats)];
                  return (
                    <div key={wi}>
                      <div className="mb-1.5 flex items-center justify-between gap-2">
                        <div className="text-xs text-zinc-400 first-letter:uppercase">{t("cal.weekOf", { date: week[0].toLocaleDateString(lang, { day: "numeric", month: "short" }) })}</div>
                        <div className="flex items-center gap-2">
                          {count > 0 ? (
                            <>
                              <div className="flex items-center gap-0.5">{uniqueCats.map((c) => <span key={c} className="h-2 w-2 rounded-full" style={{ background: CAT_COLOR[c].bg }} />)}</div>
                              <span className="text-[11px] font-semibold text-zinc-400">{weekLabel(count)}</span>
                            </>
                          ) : (
                            <span className="text-[11px] font-medium text-zinc-300">{t(pasEncore ? "cal.week.pasEncore" : "cal.week.rest")}</span>
                          )}
                        </div>
                      </div>
                      <div className="grid grid-cols-7 gap-2 sm:gap-3">
                        {week.map((d) => {
                          const key = fmtKey(d);
                          const daySess = coachByDate[key] ?? [];
                          const nNotes = (notesByDate[key] ?? []).length;
                          const dayRaces = racesByDate[key] ?? [];
                          const isToday = key === todayKey;
                          const active = sel === key;
                          const estBloque = bloqueDu(key);
                          const empty = !estBloque && daySess.length === 0 && dayRaces.length === 0 && nNotes === 0;
                          return (
                            <button key={key} onClick={() => openDay(key)}
                              className={`group flex min-h-[136px] flex-col rounded-xl border p-2 text-left transition-colors duration-150
                                ${isToday ? "border-emerald-500 bg-white" : empty ? "border-zinc-200/70 bg-zinc-50/40 hover:border-emerald-300 hover:bg-white" : "border-zinc-200/80 bg-white hover:border-emerald-300 hover:border-zinc-300"}
                                ${active ? "ring-2 ring-emerald-400" : ""}`}>
                              <div className={`mb-1.5 flex justify-center text-sm font-semibold ${isToday ? "" : "text-zinc-400"}`}>
                                <span className={isToday ? "flex h-7 w-7 items-center justify-center rounded-full bg-emerald-500 text-[13px] text-white shadow-sm" : ""}>{d.getDate()}</span>
                              </div>
                              <div className="flex flex-1 flex-col gap-1">
                                {daySess.map((s, i) => <SessionCard key={i} s={s} dense />)}
                                {faitesParJour[key] && <div className="flex items-center gap-1 rounded-lg bg-emerald-50 px-1.5 py-1 text-[10px] font-semibold text-emerald-800"><Check className="h-3 w-3 flex-shrink-0" /><span className="truncate">{faitesParJour[key].km > 0 ? fmtDistance(faitesParJour[key].km, units, lang) : faitesParJour[key].secondes > 0 ? dureeFaite(faitesParJour[key].secondes) : txFaites.fait}</span></div>}
                                {dayRaces.map((r) => (
                                  <div key={r.id} className="flex items-center gap-1 rounded-lg bg-amber-100 px-1.5 py-1 text-[10px] font-semibold text-amber-800"><Flag className="h-3 w-3 flex-shrink-0" /><span className="truncate">{r.name}</span></div>
                                ))}
                                {estBloque && <div className="flex items-center gap-1 rounded-lg bg-zinc-800 px-1.5 py-1 text-[10px] font-semibold text-white"><Ban className="h-3 w-3 flex-shrink-0" /><span className="truncate">{badgeBloque(estBloque)}</span></div>}
                                {nNotes > 0 && <div className="flex items-center gap-1 rounded-lg bg-zinc-100 px-1.5 py-1 text-[10px] font-semibold text-zinc-500"><StickyNote className="h-3 w-3" />{nNotes}</div>}
                                {empty && <div className="flex flex-1 items-center justify-center text-zinc-300 opacity-0 transition-opacity group-hover:opacity-100"><Plus className="h-4 w-4" /></div>}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </>
      ) : (
        /* ── Vue Agenda : chronologie des séances/courses/notes à venir ── */
        <div>
          {agendaDates.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-zinc-200 bg-zinc-50/50 px-6 py-16 text-center">
              <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-white shadow-sm"><CalendarRange className="h-7 w-7 text-zinc-300" /></div>
              <p className="max-w-xs text-sm text-zinc-500">{t("cal.agenda.empty")}</p>
            </div>
          ) : (
            <div className="space-y-1">
              {agendaDates.map((key) => {
                const d = new Date(key + "T00:00:00");
                const daySess = coachByDate[key] ?? [];
                const dayRaces = racesByDate[key] ?? [];
                const dayNotes = notesByDate[key] ?? [];
                const isToday = key === todayKey;
                return (
                  <div key={key} className="flex gap-3 sm:gap-4">
                    <div className="flex w-12 flex-shrink-0 flex-col items-center pt-1 sm:w-14">
                      <div className="text-xs text-zinc-400 first-letter:uppercase">{d.toLocaleDateString(lang, { weekday: "short" })}</div>
                      <div className={`text-2xl font-semibold leading-tight ${isToday ? "text-emerald-600" : "text-zinc-900"}`}>{d.getDate()}</div>
                      <div className="text-[10px] text-zinc-400 first-letter:uppercase">{d.toLocaleDateString(lang, { month: "short" })}</div>
                    </div>
                    <div className="min-w-0 flex-1 space-y-2 border-l border-zinc-100 pb-4 pl-3 sm:pl-4">
                      {isToday && <span className="inline-flex text-xs font-medium text-emerald-700">{t("cal.today")}</span>}
                      {bloques.some((b) => b.date === key) && (
                        <button onClick={() => openDay(key)} className="flex w-full items-center gap-2.5 rounded-xl bg-zinc-100 px-3.5 py-2.5 text-left text-sm font-semibold text-zinc-700 transition-colors hover:bg-zinc-200"><Ban className="h-4 w-4 flex-shrink-0" />{badgeBloque(bloqueDu(key))}</button>
                      )}
                      {daySess.map((s, i) => <button key={i} onClick={() => openDay(key)} className="block w-full"><SessionCard s={s} /></button>)}
                      {dayRaces.map((r) => (
                        <button key={r.id} onClick={() => openDay(key)} className="flex w-full items-center gap-2.5 rounded-xl bg-amber-50 px-3.5 py-2.5 text-left ring-1 ring-amber-100 transition-colors hover:bg-amber-100/70">
                          <Flag className="h-4 w-4 flex-shrink-0 text-amber-600" />
                          <div className="min-w-0"><div className="truncate font-semibold text-zinc-900">{r.name}</div><div className="truncate text-xs text-zinc-500">{[r.location, r.distanceKm != null ? fmtDistance(r.distanceKm, units) : ""].filter(Boolean).join(" · ") || t("cal.panel.plannedRace")}</div></div>
                        </button>
                      ))}
                      {dayNotes.map((n) => (
                        <button key={n.id} onClick={() => openDay(key)} className="flex w-full items-start gap-2.5 rounded-xl bg-zinc-50 px-3.5 py-2.5 text-left transition-colors hover:bg-zinc-100"><StickyNote className="mt-0.5 h-4 w-4 flex-shrink-0 text-zinc-400" /><p className="line-clamp-2 whitespace-pre-line text-sm text-zinc-700">{n.text}</p></button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Panneau du jour sélectionné */}
      {sel && (
        <div className="mt-5 overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-sm">
          <div className="flex items-center justify-between gap-2 bg-zinc-900 px-5 py-3 text-white">
            <div className="text-sm font-semibold first-letter:uppercase">{formatDateCivile(sel, lang, { weekday: "long", day: "numeric", month: "long" })}</div>
            <button onClick={() => setSel(null)} className="flex h-8 w-8 items-center justify-center rounded-full bg-white/15 transition hover:bg-white/25"><X className="h-4 w-4" /></button>
          </div>

          <div className="space-y-4 p-5">
            {/* Le détail de la séance s'affiche dans le hero ↑. Ici, on garde le guide de renfo. */}
            {coach && isRenfo(coach.type) && coach.guideRenfo !== false && <RenfoGuide />}

            {/* Courses planifiées du jour */}
            {selRaces.map((r) => (
              <div key={r.id} className="flex items-center justify-between gap-2 rounded-2xl bg-amber-50 px-4 py-3 ring-1 ring-amber-100">
                <div className="flex items-center gap-2.5">
                  <Flag className="h-5 w-5 flex-shrink-0 text-amber-600" />
                  <div>
                    <div className="font-semibold text-zinc-900">{r.name}</div>
                    <div className="text-xs text-zinc-500">{[r.location, r.distanceKm != null ? fmtDistance(r.distanceKm, units) : ""].filter(Boolean).join(" · ") || t("cal.panel.plannedRace")}</div>
                    {/* Priorité dans la saison : l'objectif déclaré reste A, les autres se choisissent. */}
                    {!r.isObjective && (
                      <div role="radiogroup" aria-label={t("cal.race.prio")} className="mt-1.5 flex gap-1">
                        {(["A", "B", "C"] as const).map((p) => (
                          <button key={p} type="button" role="radio" aria-checked={(r.priorite ?? "C") === p} disabled={busy}
                            data-reseau onClick={() => (r.priorite ?? "C") !== p && changerPriorite(r.id, p)}
                            className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 transition-colors ${(r.priorite ?? "C") === p ? "bg-amber-500 text-white ring-amber-500" : "bg-white text-amber-700 ring-amber-200 hover:bg-amber-100"}`}>
                            {p}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
                <button data-reseau onClick={() => del(r.id, "race")} className="text-zinc-300 hover:text-red-500"><Trash2 className="h-4 w-4" /></button>
              </div>
            ))}

            {/* Notes du jour */}
            {selNotes.map((n) => (
              <div key={n.id} className="flex items-start justify-between gap-2 rounded-2xl bg-zinc-50 px-4 py-3">
                <div className="flex items-start gap-2.5"><StickyNote className="mt-0.5 h-4 w-4 flex-shrink-0 text-zinc-400" /><p className="whitespace-pre-line text-sm text-zinc-700">{n.text}</p></div>
                <button data-reseau onClick={() => del(n.id, "note")} className="flex-shrink-0 text-zinc-300 hover:text-red-500"><Trash2 className="h-4 w-4" /></button>
              </div>
            ))}

            {/* Jour bloqué */}
            {selBloque && (
              <div className="flex items-center justify-between gap-2 rounded-2xl bg-zinc-100 px-4 py-3">
                <div className="flex items-start gap-2.5"><Ban className="mt-0.5 h-4 w-4 flex-shrink-0 text-zinc-500" /><p className="text-sm text-zinc-700">{selBloque.absence ? ABSENCE_T[lang].jour : t("cal.bloque.texte")}</p></div>
                {(selBloque.absence?.au ?? sel) >= todayKey && <button data-reseau onClick={() => (selBloque.absence ? annulerAbsence(selBloque.absence.id) : basculerBlocage())} disabled={busy} className="inline-flex flex-shrink-0 items-center gap-1.5 rounded-xl border border-zinc-300 min-h-11 bg-white px-3 py-1.5 text-sm font-semibold text-zinc-700 transition-colors hover:bg-zinc-50 disabled:opacity-50">{busy && <Loader2 className="h-4 w-4 animate-spin" />}{selBloque.absence ? (selBloque.absence.du < todayKey ? ABSENCE_T[lang].rentre : ABSENCE_T[lang].annuler) : t("cal.bloque.retirer")}</button>}
              </div>
            )}

            {/* Ajout */}
            {adding === null ? (
              <div className="flex flex-wrap gap-2">
                <button onClick={() => setAdding("note")} className="inline-flex items-center gap-2 rounded-xl border border-zinc-200 min-h-11 px-3.5 py-2 text-sm font-semibold text-zinc-700 transition-colors hover:bg-zinc-50"><StickyNote className="h-4 w-4 text-zinc-400" /> {t("cal.addNote")}</button>
                <button onClick={() => { setAdding("race"); setSuggest([]); }} className="inline-flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 min-h-11 px-3.5 py-2 text-sm font-semibold text-amber-700 transition-colors hover:bg-amber-100"><Flag className="h-4 w-4" /> {t("cal.planRace")}</button>
                {/* Pas un jour de course : elle resterait au plan, « bloqué » dirait le contraire. */}
                {!selBloque && !selRaces.length && sel >= todayKey && (
                  <button data-reseau onClick={basculerBlocage} disabled={busy} className="inline-flex items-center gap-2 rounded-xl border border-zinc-200 min-h-11 px-3.5 py-2 text-sm font-semibold text-zinc-700 transition-colors hover:bg-zinc-50 disabled:opacity-50">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Ban className="h-4 w-4 text-zinc-400" />} {t("cal.bloquer")}</button>
                )}
                {!selBloque && sel >= todayKey && (
                  <button type="button" onClick={() => { setAbsenceDu(sel); absenceRef.current?.scrollIntoView({ behavior: "smooth", block: "center" }); }} className="inline-flex items-center gap-2 rounded-xl border border-zinc-200 min-h-11 px-3.5 py-2 text-sm font-semibold text-zinc-700 transition-colors hover:bg-zinc-50"><CalendarOff className="h-4 w-4 text-zinc-400" /> {ABSENCE_T[lang].bouton}</button>
                )}
              </div>
            ) : adding === "note" ? (
              <div className="space-y-2 rounded-2xl border border-zinc-200 p-3">
                <textarea value={noteText} onChange={(e) => setNoteText(e.target.value)} rows={2} autoFocus placeholder={t("cal.note.ph")}
                  className="w-full resize-none rounded-xl border border-zinc-200 px-3 py-2 text-sm outline-none focus:border-emerald-400 focus:ring-2 focus:ring-emerald-100" />
                <div className="flex gap-2">
                  <button data-reseau onClick={addEntry} disabled={busy || !noteText.trim()} className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />} {t("cal.add")}</button>
                  <button onClick={() => setAdding(null)} className="rounded-xl px-3 py-2 text-sm text-zinc-500 hover:bg-zinc-50">{t("cal.cancel")}</button>
                </div>
              </div>
            ) : (
              <div className="space-y-2 rounded-2xl border border-amber-200 bg-amber-50/50 p-3">
                <div className="relative">
                  <input value={race.name} onChange={(e) => onRaceName(e.target.value)} autoFocus autoComplete="off" placeholder={t("cal.race.namePh")} className="w-full rounded-xl border border-zinc-200 px-3 py-2 text-sm outline-none focus:border-amber-400 focus:ring-2 focus:ring-amber-100" />
                  {suggest.length > 0 && (
                    <div className="absolute z-30 mt-1 max-h-72 w-full overflow-auto rounded-xl border border-zinc-200 bg-white py-1 shadow-xl">
                      {suggest.map((s, i) => (
                        <button key={i} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => pickRace(s)} className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left transition-colors hover:bg-amber-50">
                          <span className="min-w-0">
                            <span className="block truncate text-sm font-semibold text-zinc-800">{s.name}</span>
                            <span className="block truncate text-[11px] text-zinc-400">{[s.city, s.date ? formatDateCivile(s.date, lang, { day: "numeric", month: "short", year: "numeric" }) : ""].filter(Boolean).join(" · ")}</span>
                          </span>
                          {s.distanceKm != null && <span className="flex-shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-700">{fmtDistance(s.distanceKm, units)}</span>}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                <div className="flex gap-2">
                  <input value={race.location} onChange={(e) => setRace({ ...race, location: e.target.value })} placeholder={t("cal.race.locPh")} className="flex-1 rounded-xl border border-zinc-200 px-3 py-2 text-sm outline-none focus:border-amber-400 focus:ring-2 focus:ring-amber-100" />
                  <input value={race.distanceKm} onChange={(e) => setRace({ ...race, distanceKm: e.target.value })} type="number" placeholder={t("cal.race.kmPh")} className="w-20 rounded-xl border border-zinc-200 px-3 py-2 text-sm outline-none focus:border-amber-400 focus:ring-2 focus:ring-amber-100" />
                </div>
                <div>
                  <div className="mb-1 text-xs font-medium text-zinc-500">{t("cal.race.prio")}</div>
                  <div role="radiogroup" aria-label={t("cal.race.prio")} className="grid grid-cols-3 gap-1">
                    {(["A", "B", "C"] as const).map((p) => (
                      <button key={p} type="button" role="radio" aria-checked={race.priorite === p} onClick={() => setRace({ ...race, priorite: p })}
                        className={`rounded-xl px-2 py-1.5 text-xs font-semibold ring-1 transition-colors ${race.priorite === p ? "bg-amber-500 text-white ring-amber-500" : "bg-white text-amber-800 ring-amber-200 hover:bg-amber-50"}`}>
                        {p === "A" ? t("cal.race.prioA") : p === "B" ? t("cal.race.prioB") : t("cal.race.prioC")}
                      </button>
                    ))}
                  </div>
                  <p className="mt-1 text-[11px] leading-snug text-zinc-500">{t("cal.race.prioHint")}</p>
                </div>
                <div className="flex gap-2">
                  <button data-reseau onClick={addEntry} disabled={busy || !race.name.trim()} className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-3.5 py-2 text-sm font-semibold text-white hover:bg-amber-600 disabled:opacity-50">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Flag className="h-4 w-4" />} {t("cal.plan")}</button>
                  <button onClick={() => setAdding(null)} className="rounded-xl px-3 py-2 text-sm text-zinc-500 hover:bg-zinc-50">{t("cal.cancel")}</button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── Déjà fait : les séances enregistrées des huit dernières semaines, semaine par semaine ── */}
      <section className="mt-6" aria-labelledby="cal-faites">
        <h2 id="cal-faites" className="mb-2 text-sm font-semibold text-zinc-900">{txFaites.titre}</h2>
        {semainesDejaFaites === null ? (
          <p className="text-sm text-zinc-500">{txFaites.panne}</p>
        ) : semainesDejaFaites.length === 0 ? (
          <p className="text-sm text-zinc-500">{txFaites.vide}</p>
        ) : (
          <div className="space-y-2">
            {semainesDejaFaites.map((sem, i) => (
              <details key={sem.debut} open={i === 0} className="group rounded-2xl border border-zinc-200 bg-white">
                <summary className="flex min-h-[48px] cursor-pointer list-none items-center justify-between gap-3 px-4 py-2.5 [&::-webkit-details-marker]:hidden">
                  <span className="min-w-0 truncate text-sm font-medium text-zinc-900 first-letter:uppercase">{t("cal.weekOf", { date: formatDateCivile(sem.debut, lang, { day: "numeric", month: "short" }) })}</span>
                  <span className="flex flex-shrink-0 items-center gap-2 text-xs tabular-nums text-zinc-500">
                    {[fill(sem.seances.length > 1 ? txFaites.plusieurs : txFaites.une, { n: sem.seances.length }), sem.secondes != null ? dureeFaite(sem.secondes) : ""].filter(Boolean).join(" · ")}
                    <ChevronDown className="h-4 w-4 text-zinc-400 transition-transform group-open:rotate-180" />
                  </span>
                </summary>
                <ul className="divide-y divide-zinc-100 border-t border-zinc-100">
                  {sem.seances.map((f, j) => (
                    <li key={`${f.date}-${j}`}>
                      <Link href={lienSeanceFaite(f)} className="flex min-h-[48px] items-center gap-3 px-4 py-2.5 transition-colors hover:bg-zinc-50">
                        <span className="w-14 flex-shrink-0 text-xs text-zinc-500 first-letter:uppercase">{formatDateCivile(f.date, lang, { weekday: "short", day: "numeric" })}</span>
                        <span className="min-w-0 flex-1 truncate text-sm font-medium text-zinc-900">{f.title?.trim() || txFaites.sansTitre}</span>
                        <span className="flex-shrink-0 text-xs tabular-nums text-zinc-500">
                          {[(f.distanceKm ?? 0) > 0 ? fmtDistance(f.distanceKm, units, lang) : "", (f.secondes ?? 0) > 0 ? dureeFaite(f.secondes as number) : ""].filter(Boolean).join(" · ")}
                        </span>
                        <ChevronRight className="h-4 w-4 flex-shrink-0 text-zinc-300" />
                      </Link>
                    </li>
                  ))}
                </ul>
              </details>
            ))}
          </div>
        )}
      </section>
      </div>
    </div>
  );
}

/**
 * Bandeau « pourquoi ce plan » — rend visible la décision d'entraînement.
 *
 * Il répond à une question posée en production : « je viens de passer du 10 km au
 * marathon et les séances n'ont pas changé ». Elles avaient changé — le macro-plan était
 * devenu Seuil + Allure marathon — mais la semaine affichée ne contenait que du footing,
 * parce que le ratio aigu:chronique était à 2,4. Le calendrier montrait le RÉSULTAT sans
 * jamais montrer le RAISONNEMENT, et l'athlète en tirait la seule conclusion possible :
 * que l'app l'avait ignoré.
 *
 * On n'affiche rien s'il n'y a rien de notable à dire : un bandeau permanent redevient
 * un décor qu'on ne lit plus.
 */
function CoachWhy({ state, rappel = null, lang, t, sessions, realismeMasque = null }: { state: CoachState | null; rappel?: RappelAffiche | null; lang: string; t: (k: string, p?: Record<string, string | number>) => string; sessions: Planned[]; realismeMasque?: string | null }) {
  const fuseau = useFuseau();
  // La clé mémorisée côté serveur, puis celle qu'on vient d'enregistrer d'un clic : le
  // bloc disparaît tout de suite, sans attendre un rechargement. (Déclaré AVANT le
  // premier `return` : un hook ne se place jamais après une sortie anticipée.)
  const [masqueLocal, setMasqueLocal] = useState<string | null>(null);
  /**
   * ⚠️ REPLIÉ PAR DÉFAUT, ET SANS ENCADRÉ (Cyprien, 27/11/2026, capture à l'appui) : « quand
   * j'ouvre la page calendrier, il y a le bloc vert, et ensuite directement le calendrier ;
   * pas "Pourquoi ce plan" et tout l'encadré orange. Il s'affiche quand on clique sur
   * "Pourquoi ce plan" avec la flèche. » L'encadré (raisons, objectif, dernière séance,
   * avis sur la semaine, rappel Premium) ne s'ouvre qu'au toucher de cette ligne.
   * L'avertissement de RÉALISME, lui, reste dehors : une mise en garde ne se cache pas
   * avant d'avoir été lue (21/09/2026) — et elle a son bouton pour l'écarter.
   */
  const [ouvert, setOuvert] = useState(false);
  const bouton = (
    <button type="button" onClick={() => setOuvert((o) => !o)} aria-expanded={ouvert}
      className="flex items-center gap-1.5 py-1 text-xs font-medium text-zinc-500 transition-colors hover:text-zinc-800">
      <Info className="h-3.5 w-3.5" strokeWidth={1.5} /> {t("cal.why.title")}
      <ChevronDown className={`h-3.5 w-3.5 transition-transform ${ouvert ? "rotate-180" : ""}`} />
    </button>
  );
  if (!state) return null;
  const noQuality = (state.qBudget ?? 1) === 0;
  // Qualité maintenue mais RACCOURCIE : cas intermédiaire qui n'existait pas. L'athlète
  // voyait « Séance au seuil (allégée) » dans son calendrier sans une ligne d'explication.
  const easedQuality = !noQuality && Boolean(state.qualityFloored);
  const reasons = (state.reasons ?? []).filter(Boolean);
  const hasObjective = Boolean(state.objective?.race);
  // « Il reprend dès que la fatigue redescend » : faux quand il faut seulement courir quelques semaines (relecture, 26/12/2026).
  const suiteObjectif = hasObjective && !(noQuality && state.sansDure);
  const warnings = (state.warnings ?? []).filter(Boolean);
  const cle = cleRealisme(state.objective, warnings);
  const realismeCache = estMasque(masqueLocal ?? realismeMasque, cle);
  const masquerRealisme = async () => {
    setMasqueLocal(cle);
    // ⚠️ L'ERREUR EST LUE : un réglage « enregistré » qui ne l'est pas ferait revenir le
    // bloc à la prochaine visite, et l'athlète croirait au bogue.
    try {
      const r = await fetch("/api/settings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ realismeMasque: cle }) });
      if (!r.ok) { setMasqueLocal(null); toast.error(t("cal.why.realismHideFail")); }
    } catch { setMasqueLocal(null); toast.error(t("cal.why.realismHideFail")); }
  };
  // Les 7 jours à venir, tels qu'on les enverra au coach. On borne à 7 : au-delà, c'est
  // du prévisionnel que le plan réajustera de toute façon.
  // ⚠️ JOUR LOCAL, PAS JOUR UTC. `toISOString()` bascule à minuit UTC : entre minuit et
  //    2 h du matin à Paris, « aujourd'hui » désignait encore la veille et la semaine
  //    résumée au coach commençait par une séance déjà passée. Le reste du calendrier
  //    raisonne déjà en jours locaux (`fmtKey`) : deux définitions du jour sur le même
  //    écran, c'est exactement ce qu'on vient de retirer du tableau de bord.
  // ⚠️ LE FUSEAU VIENT DU CONTEXTE, PAS DU NAVIGATEUR. Ce composant est rendu une
  // première fois PAR LE SERVEUR : s'il lisait le fuseau du navigateur, les deux rendus
  // désigneraient un jour différent et React remplacerait la page (erreur #418).
  const aujourdhui = jourLocal(new Date(), fuseau);
  const semaine = sessions
    .filter((d) => d.date >= aujourdhui)
    .slice(0, 7)
    .map((d) => ({ date: d.date, type: d.type, title: d.title }));
  // Le test VMA a remplacé le plan : le coach n'a plus de budget de qualité, donc pas de semaine à faire juger. L'avis
  // recevait 0, soit « aucune qualité », au-dessus d'un test à fond (relecture du 23/12/2026).
  const avisPossible = semaine.length > 0 && state.qBudget != null;

  // Rien d'anormal, pas d'objectif à rappeler ET rien à dire d'une séance récente → on
  // ne déploie PAS le bandeau. Un bandeau permanent redevient un décor qu'on ne lit plus.
  //
  // ⚠️ Mais on garde le bouton d'avis, seul et discret : sans ça, une semaine normale —
  // c'est-à-dire la majorité — ne verrait jamais que cette fonction existe. C'était le
  // défaut du premier jet : la fonction était livrée et invisible pour presque tout le
  // monde.
  if (!noQuality && !easedQuality && !hasObjective && !warnings.length && !state.lastSession?.label && !(state.qualiteManquee ?? []).length) {
    return avisPossible || rappel
      ? (
        <div className="mb-3">
          {bouton}
          {ouvert && (
            <div className="mt-1">
              {rappel && <RappelPremium rappel={rappel} lang={lang} t={t} />}
              {avisPossible && <AvisCoach week={semaine} qBudget={state.qBudget ?? 0} raisons={reasons} />}
            </div>
          )}
        </div>
      )
      : null;
  }

  const tone = noQuality || easedQuality
    ? { border: "border-amber-200", bg: "bg-amber-50/70", dot: "text-amber-600", head: "text-amber-900", body: "text-amber-800" }
    : { border: "border-emerald-200", bg: "bg-emerald-50/60", dot: "text-emerald-600", head: "text-emerald-900", body: "text-emerald-800" };

  const race = state.objective?.race ?? "";
  const raceDate = state.objective?.raceDate ?? "";
  const dLeft = state.daysToRace;
  const quality = (state.plannedQuality ?? []).filter(Boolean);
  const nextQuality = (state.nextWeekQuality ?? []).filter(Boolean);
  const lastSession = state.lastSession ?? null;
  const manquees = (state.qualiteManquee ?? []).filter(Boolean);
  // La prochaine séance en toutes lettres (« jeudi 1 octobre ») : c'est une consigne. Les
  // séances manquées en bref : il peut y en avoir trois, et ce n'est qu'un rappel.
  const jourCourt = (d: string) => formatDateCivile(d, lang, { weekday: "long", day: "numeric", month: "long" });
  const jourBref = (d: string) => formatDateCivile(d, lang, { day: "numeric", month: "short" });

  return (
    <div className="mb-3">
      {bouton}
      {ouvert && (
    <div className={`mt-1 rounded-2xl border ${tone.border} ${tone.bg} px-4 py-3.5`}>
      {/* ⚠️ 123 MOTS DE FAITS, DÉPLIÉS EN PERMANENCE. Ils sont justes et utiles, mais on
          ne les relit pas : ce qu'on vient chercher chaque jour, c'est CE QUI EST PRÉVU.
          Le raisonnement qui y mène — objectif, dernière séance, motifs d'allègement —
          se consulte une fois, puis encombre. Il se replie donc, et la ligne actionnable
          reste seule visible. L'avertissement de réalisme, lui, reste À L'EXTÉRIEUR de
          ce repli : une mise en garde ne doit pas perdre en visibilité. */}
      <div>
        <div>
          {/* La ligne actionnable, visible repliée COMME dépliée : c'est la réponse à
              « qu'est-ce que je fais cette semaine ? ». */}
          {/* Sans séance de qualité posée, le volume et la sortie longue restent dits : ils ne dépendent pas d'elle. */}
          {!noQuality && !easedQuality && (quality.length > 0 || Boolean(state.targetKm) || Boolean(state.longRunKm)) && (
            <span className={`mt-1.5 block text-sm ${tone.body}`}>
              {quality.length > 0 && <><span className="font-semibold">{t("cal.why.plannedQuality")} :</span> {quality.map((q) => libelleType(q, lang as Lang)).join(" + ")}</>}
              {[state.targetKm ? `${t("cal.why.volume")} ~${state.targetKm} km` : "", state.longRunKm ? `${t("cal.why.longRun")} ~${state.longRunKm} km` : ""].filter(Boolean).map((x, i) => (quality.length > 0 || i > 0 ? ` · ${x}` : x)).join("")}
            </span>
          )}
          {(noQuality || easedQuality) && (
            <span className={`mt-1.5 block text-sm leading-relaxed ${tone.body}`}>
              {t(noQuality ? "cal.why.noQuality" : "cal.why.easedQuality")}
              {/* ⚠️ LES MOTIFS SUIVENT LES DEUX-POINTS, repliés comme dépliés. Repliée, la
                  phrase « … ce n'est pas un oubli : » ne disait rien : ce qui la suivait à
                  l'écran était l'encadré de réalisme, et l'athlète l'a lu comme LA raison
                  (Cyprien, 30/10/2026 : « c'est faux, je comprends rien »). Deux ou trois
                  motifs courts, pas les 123 mots du raisonnement. Des <span> et non une
                  liste : un <summary> n'accepte que du contenu de phrase. */}
              {reasons.map((r, i) => <span key={i} className="mt-0.5 block">· {r}</span>)}
              {/* La charge d'un autre sport est la cause la plus souvent invisible : le
                  calendrier ne montre que la course, donc une semaine de randonnée ne
                  laissait aucune trace expliquant l'allègement. */}
              {state.cross?.label && (
                <span className="mt-0.5 block">· {t("cal.why.cross")} : {state.cross.label}{state.cross.sharePct ? ` (${state.cross.sharePct} %)` : ""}</span>
              )}
            </span>
          )}
          {/* Visible repliée : c'est la réponse à « où est passée ma séance ? ». */}
          {manquees.length > 0 && (
            <span className={`mt-1.5 block text-sm leading-relaxed ${tone.body}`}>
              {state.prochaineQualite
                ? t("cal.why.manquee", { dates: manquees.map(jourBref).join(", "), prochaine: jourCourt(state.prochaineQualite) })
                : t("cal.why.manqueeSansSuite", { dates: manquees.map(jourBref).join(", ") })}
            </span>
          )}
        </div>

      {/* L'avis du coach s'affiche SOUS les raisons : il commente une décision déjà
          expliquée, il ne la remplace pas. */}
      {hasObjective && (
        <p className={`mt-2 text-sm ${tone.head}`}>
          <span className="font-semibold">{t("cal.why.objective")} :</span>{" "}
          {race}
          {raceDate && ` · ${formatDateCivile(raceDate, lang, { day: "numeric", month: "long", year: "numeric" })}`}
          {/* L'heure de départ, quand l'athlète l'a saisie. Elle ne vient pas du
              catalogue — les agrégateurs ne la publient pas — donc elle n'apparaît que
              s'il la connaît vraiment. Voir `lib/races/heure`. */}
          {afficherHeure(state.heureDepart) && ` · ${afficherHeure(state.heureDepart)}`}
          {dLeft != null && dLeft >= 0 && ` · ${t("cal.why.daysLeft", { n: dLeft })}`}
          {state.phase && ` · ${t("cal.why.phase")} ${nomPhase(state.phase, lang)}`}
        </p>
      )}

      {/* CE QUE LA DERNIÈRE SÉANCE A MONTRÉ. Le plan est désormais republié dans la
          minute qui suit une séance : le calendrier change sous les yeux de l'athlète.
          Sans cette section, il constate le mouvement sans jamais en lire la cause. */}
      {lastSession?.label && (
        <div className={`mt-2 rounded-xl bg-white/60 px-3 py-2 text-sm ${tone.body}`}>
          <p>
            <span className="font-semibold">{t("cal.why.lastSession")}</span>
            {lastSession.date && ` · ${formatDateCivile(lastSession.date, lang, { day: "numeric", month: "long" })}`}
            {" : "}{lastSession.label}
          </p>
          {(lastSession.shows ?? []).length > 0 && (
            <ul className="mt-1 space-y-0.5">
              {(lastSession.shows ?? []).map((s, i) => <li key={i}>· {s}</li>)}
            </ul>
          )}
          {lastSession.effect && <p className="mt-1 font-medium">{lastSession.effect}</p>}
        </div>
      )}

      {(noQuality || easedQuality) && (suiteObjectif || nextQuality.length > 0) ? (
        <div className={`mt-2 text-sm leading-relaxed ${tone.body}`}>
          {/* L'intro et ses motifs sont déjà dans le résumé : les répéter ici ferait doublon
              au dépliage. */}
          {suiteObjectif && <p className="mt-1.5">{t(noQuality ? "cal.why.noQualityTail" : "cal.why.easedQualityTail", { race })}</p>}
          {nextQuality.length > 0 && (
            <p className="mt-1.5"><span className="font-semibold">{t("cal.why.nextWeek")} :</span> {nextQuality.join(" + ")}</p>
          )}
        </div>
      ) : null}
      </div>

      {rappel && <RappelPremium rappel={rappel} lang={lang} t={t} />}
      {avisPossible && <AvisCoach week={semaine} qBudget={state.qBudget ?? 0} raisons={reasons} />}
    </div>
      )}

      {/* Réalisme de l'objectif — encadré à part, en rouge : ce n'est pas une nuance du
          plan de la semaine mais un constat sur la préparation entière. Il ne quittait
          jusqu'ici jamais le prompt de l'IA. */}
      {/* ⚠️ 113 MOTS AFFICHÉS À CHAQUE VISITE, soit 20 % de toute la page — mesuré.
          C'est un constat sur la préparation entière, pas une nuance de la semaine : il
          ne change pas d'un jour à l'autre, et on le relit donc en pure perte une fois
          qu'on l'a lu. On ne le SUPPRIME pas pour autant : c'est de la mise en garde,
          et la masquer serait pire que la répéter. La première phrase — celle qui porte
          l'avertissement — reste toujours visible ; le raisonnement se déplie au clic. */}
      {/* ⚠️ ET IL PEUT ÊTRE ÉCARTÉ (Cyprien, 21/09/2026) — mais sous une clé qui dépend
          de l'objectif et du contenu : un nouvel objectif ou un avertissement nouveau
          le fait revenir. On ne cache jamais une mise en garde qui n'a pas été lue. */}
      {warnings.length > 0 && !realismeCache && (
        <div className="mt-3 rounded-xl border border-red-200 bg-red-50/80 px-3.5 py-3">
        <details className="group">
          <summary className="cursor-pointer list-none [&::-webkit-details-marker]:hidden">
            <span className="flex items-center gap-1.5 text-xs font-medium text-red-700">
              <Flag className="h-3.5 w-3.5" /> {t("cal.why.realism")}
              <ChevronDown className="h-3.5 w-3.5 transition-transform group-open:rotate-180" />
            </span>
            {/* La phrase clé, seule, quand c'est replié. `group-open:hidden` évite de la
                répéter juste au-dessus du texte complet une fois déplié. */}
            <span className="mt-1.5 block text-sm leading-relaxed text-red-900 group-open:hidden">
              {premierePhrase(warnings[0])}
            </span>
          </summary>
          <ul className="mt-1.5 space-y-1.5 text-sm leading-relaxed text-red-900">
            {warnings.map((w, i) => <li key={i}>{w}</li>)}
          </ul>
        </details>
        {/* HORS du <details> : le bouton se voit replié comme déplié. */}
        <button
          type="button"
          data-reseau onClick={masquerRealisme}
          className="mt-2.5 inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-red-700 transition-colors hover:bg-red-100"
        >
          {t("cal.why.realismHide")}
        </button>
        </div>
      )}

    </div>
  );
}

/**
 * « Premium aurait changé ton plan » — l'écart entre le plan Starter et le plan complet,
 * calculé par le coach (lib/coach/rappelPremium). La phrase est déjà écrite dans les cinq
 * langues : le composant ne fabrique rien, il choisit la sienne.
 */
function RappelPremium({ rappel, lang, t }: { rappel: RappelAffiche; lang: string; t: (k: string) => string }) {
  const dans = (x: Record<string, string>) => x[lang] ?? x.fr;
  return (
    <div className="mt-2 rounded-xl bg-white/70 px-3 py-2 text-sm leading-relaxed text-zinc-700">
      <p className="flex items-center gap-1.5 text-xs font-medium text-amber-600">
        <Crown className="h-3.5 w-3.5" /> {t("cal.premium.titre")}
      </p>
      <p className="mt-1">{dans(rappel.phrase)}</p>
      {rappel.detail && <p className="mt-0.5 text-xs text-zinc-500">{dans(rappel.detail)}</p>}
      <Link href="/pricing" className="mt-1 inline-block text-xs font-semibold text-emerald-700 underline-offset-2 hover:underline">
        {t("cal.premium.cta")}
      </Link>
    </div>
  );
}
