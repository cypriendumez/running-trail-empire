// ─────────────────────────────────────────────────────────────────────
//  APRÈS UNE SORTIE LONGUE DÉCLARÉE : LE PLAN NORMAL, ALLÉGÉ (28/12/2026, lib/coach/longueAvancee)
//
//  Le « oui » du coureur entrait d'abord dans le moteur, qui rebâtissait la semaine autour : chaque relecture trouvait une
//  séance dure déplacée, un footing grossi ou une sortie doublée de plus. Ici, le moteur ne sait rien : on part du plan FINI
//  et on n'y fait que REMPLACER des séances par plus facile, chacune à son jour. Rien n'est ajouté, déplacé ni allongé.
//   · la sortie longue des cinq jours suivants devient un footing très facile ; un footing du kiné presque aussi long est raccourci ;
//   · la séance dure du lendemain ou du surlendemain aussi ;
//   · le lendemain : une seule sortie, sans accélérations, et pas de renforcement.
//  Une course n'est jamais touchée, ni le renforcement doux de qui attend l'avis d'un médecin. IDEMPOTENT : le coach le refait après « décaler » et « échanger ».
// ─────────────────────────────────────────────────────────────────────
import type { Lang } from "@/lib/i18n/translations";
import { PLAN_T } from "@/lib/ai/planI18n";
import type { PlanDay, PlanDayText } from "@/lib/ai/autoPlan";
import { TITRE_KINE, dureeSeance, kmDeTags } from "@/lib/coach/consignesPlan";
import { ecartJours } from "@/lib/streak/compute";
import { PART_FOOTING_DE_LA_LONGUE } from "@/lib/running/volume";

/** Le renforcement doux de qui attend un avis médical (`renfoAttente`) : lui seul dit de voir un médecin. */
const ATTEND_AVIS = "en attendant l'avis d'un médecin";
const AUTRES: Lang[] = ["en", "de", "es", "pt"];
const DURES = new Set(["VMA", "Seuil", "Spécifique", "Côtes"]);
/** Le footing de remplacement, en minutes : court, et jamais plus long que ce qu'il remplace. */
const PART = 0.6, PLANCHER = 12, MIN = 20, MAX = 60, MAX_POUR_DURE = 40;

const POURQUOI: Record<Lang, string> = {
  fr: "Tu as déjà fait ta sortie longue : ce jour reste très facile, le temps de la récupérer.",
  en: "Your long run is already done: this day stays very easy while you recover from it.",
  de: "Dein langer Lauf ist schon erledigt: Dieser Tag bleibt sehr locker, damit du dich davon erholst.",
  es: "Ya has hecho tu tirada larga: este día sigue siendo muy suave para que te recuperes.",
  pt: "Já fizeste o teu treino longo: este dia fica muito fácil, para recuperares.",
};

/** Une longue sortie que le plan n'attendait pas (`lendemainSeul`) : elle n'est pas toujours « sa sortie longue ». */
const COURU_LONGTEMPS: Record<Lang, string> = {
  fr: "Tu viens de courir longtemps : ce jour reste très facile, le temps de récupérer.",
  en: "You've just done a long run: this day stays very easy while you recover.",
  de: "Du bist gerade lange gelaufen: Dieser Tag bleibt sehr locker, damit du dich erholst.",
  es: "Acabas de correr mucho tiempo: este día sigue siendo muy suave para que te recuperes.",
  pt: "Acabaste de correr durante muito tempo: este dia fica muito fácil, para recuperares.",
};

const reecrire = (jour: PlanDay, type: string, texte: (l: Lang) => PlanDayText): PlanDay => ({
  ...jour, type, ...texte("fr"), moment: undefined,
  i18n: Object.fromEntries(AUTRES.map((l) => [l, texte(l)])) as Partial<Record<Lang, PlanDayText>>,
});

export function allegerApresLongue(plan: readonly PlanDay[], o: { /** Le jour de la sortie longue déclarée. */ date: string; km: number; allureFacile: string | null; /** Sortie longue courue sans réponse du coureur : seule la séance dure du lendemain s'allège, le reste ne bouge pas. */ lendemainSeul?: boolean }): PlanDay[] {
  const pourquoi = o.lendemainSeul ? COURU_LONGTEMPS : POURQUOI;
  const allure = o.allureFacile ?? "7'00"; // choix de dosage, jamais affiché
  const minutes = (km: number) => dureeSeance({ tags: [`${String(km).replace(".", ",")} km`], detail: "" } as unknown as PlanDay, allure) ?? MIN;
  const footings = plan.filter((d) => d.type === "Endurance" && !d.moment).map((d) => kmDeTags(d.tags ?? [])).filter((k): k is number => !!k);
  /** Le plus long footing de la semaine : le remplaçant ne le dépasse pas. */
  const plusLong = footings.length ? minutes(Math.max(...footings)) : Infinity;
  /** Jamais plus long que la séance remplacée. Une séance dure ne se mesure pas (sa durée lue peut n'être que l'échauffement). */
  const total = (jour: PlanDay, max: number) => {
    const court = Math.max(MIN, Math.min(max, MAX, plusLong)), avant = DURES.has(jour.type) ? null : dureeSeance(jour, allure);
    return Math.round(Math.max(PLANCHER, Math.min(court, avant ?? court)));
  };
  /** Le footing du kiné garde son titre et sa consigne : seule sa durée baisse. */
  const raccourcir = (jour: PlanDay, max: number): PlanDay => {
    const min = total(jour, max), texte = (l: Lang, t: PlanDayText): PlanDayText => ({ ...t, detail: PLAN_T[l].recupDetail(5, 5, min - 10), tags: [...t.tags.filter((x) => !/^\d+ min$/.test(x)), `${min} min`] });
    return { ...jour, ...texte("fr", jour), moment: undefined, i18n: Object.fromEntries(Object.entries(jour.i18n ?? {}).map(([l, t]) => [l, t && texte(l as Lang, t)])) as PlanDay["i18n"] };
  };
  const footing = (jour: PlanDay, max: number, garder = false) => {
    const min = total(jour, max);
    return reecrire(jour, "Récup", (l) => ({
      title: PLAN_T[l].recupTitre, detail: PLAN_T[l].recupDetail(5, 5, min - 10), why: garder ? (l === "fr" ? jour.why : jour.i18n?.[l]?.why ?? pourquoi[l]) : pourquoi[l],
      tags: [PLAN_T[l].tags["Récup"], PLAN_T[l].tags["Z1"], `${min} min`],
    }));
  };
  const repos = (jour: PlanDay) => reecrire(jour, "Repos", (l) => ({
    title: PLAN_T[l].reposTitre, detail: PLAN_T[l].reposFinalDetail, why: POURQUOI[l], tags: [PLAN_T[l].tags["Repos"]],
  }));
  const sortie = (d: PlanDay) => d.type === "Endurance" || d.type === "Récup";
  const vive = (d: PlanDay) => d.title === PLAN_T.fr.veilleTitre || d.type === "Endurance" && ((d.tags ?? []).includes("Progressif") || d.title === PLAN_T.fr.enduranceTitreLignes || d.title === PLAN_T.fr.enduranceTitreProg);

  const suite: PlanDay[] = [];
  for (const jour of plan) {
    const n = ecartJours(o.date, jour.date), km = kmDeTags(jour.tags ?? []);
    if (n < 1 || n > 5) { suite.push(jour); continue; }
    if (o.lendemainSeul && !(n === 1 && plan.some((d) => d.date === jour.date && DURES.has(d.type)))) { suite.push(jour); continue; }
    // Deux sorties le lendemain, ou un double seuil le surlendemain : une seule reste, celle du soir (elle porte la distance des deux footings).
    const memeJour = plan.filter((d) => d.date === jour.date && (sortie(d) || DURES.has(d.type)));
    if (jour.moment === "matin" && memeJour.length > 1 && (n === 1 || (n === 2 && memeJour.some((d) => DURES.has(d.type))))) continue;
    if (jour.type === "Sortie longue") { suite.push(footing(jour, minutes(Math.min(km ?? o.km, o.km)) * PART)); continue; }
    if (n <= 2 && DURES.has(jour.type)) { suite.push(footing(jour, MAX_POUR_DURE)); continue; }
    // Le footing du KINÉ seulement : une récupération déjà allégée ici, ou une veille de course, ne se raccourcit pas une seconde fois.
    const duree = jour.title === TITRE_KINE ? dureeSeance(jour, allure) ?? 0 : 0, tropLong = duree > minutes(o.km) * PART_FOOTING_DE_LA_LONGUE;
    if (n > 1) { suite.push(tropLong ? raccourcir(jour, Math.min(duree, minutes(o.km)) * PART) : jour); continue; }
    const seul = plan.filter((d) => d.date === jour.date).length === 1;
    if (jour.type === "Renfo" && (o.lendemainSeul || jour.detail.includes(ATTEND_AVIS))) { suite.push(jour); continue; }
    if (jour.type === "Renfo") { if (seul) suite.push(repos(jour)); continue; }
    if (jour.type === "Endurance" && (jour.moment || vive(jour) || (km ?? 0) > o.km * PART_FOOTING_DE_LA_LONGUE)) { suite.push(footing(jour, minutes(Math.min(km ?? o.km, o.km)) * PART, !jour.moment)); continue; }
    if (vive(jour)) { suite.push(footing(jour, MIN, true)); continue; }
    suite.push(tropLong || (duree && jour.moment) ? raccourcir(jour, Math.min(duree, minutes(o.km)) * PART) : jour);
  }
  // LE RENVOI VERS UN MÉDECIN NE DISPARAÎT PAS avec la séance qui le portait (renforcement retiré, « pourquoi » réécrit).
  const oriente = (p: readonly PlanDay[]) => p.some((d) => d.why.includes(PLAN_T.fr.douleurOrientation.trim()) || d.detail.includes(PLAN_T.fr.renfoDouleur.trim()));
  if (!oriente(plan) || oriente(suite)) return suite;
  // Sur une séance à venir plutôt que sur une course ou un repos : le « pourquoi » d'une course reste le sien.
  const apres = (ok: (d: PlanDay) => boolean) => suite.findIndex((d) => ok(d) && ecartJours(o.date, d.date) >= 1);
  const i = Math.max(0, [apres((d) => d.type !== "Repos" && d.type !== "Course"), apres((d) => d.type !== "Course")].find((k) => k >= 0) ?? 0);
  return suite.map((d, k) => k !== i ? d : { ...d, why: d.why + PLAN_T.fr.douleurOrientation,
    i18n: Object.fromEntries(Object.entries(d.i18n ?? {}).map(([l, t]) => [l, t ? { ...t, why: t.why + PLAN_T[l as Lang].douleurOrientation } : t])) as PlanDay["i18n"] });
}
