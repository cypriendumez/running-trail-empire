import { prioriteDe } from "@/lib/coach/saison";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { CalendarView, type Planned, type PlannedText, type CalNote, type CalRace, type CoachState } from "@/components/training/CalendarView";
import { oneSessionPerSlot, slotKey } from "@/lib/coach/sessions";
import { estUnePanne } from "@/lib/dashboard/lectures";
import { COLONNES_ACCES, profilPeut, rappelPremiumPour, type ProfilAcces } from "@/lib/billing/access";
import { rappelAffichable, TYPE_RAPPEL_PREMIUM } from "@/lib/coach/rappelPremium";
import { aujourdhui, FUSEAU_DEFAUT } from "@/lib/time/fuseau";
import type { SeanceFaite } from "@/lib/calendrier/faites";
import { cleanActivityName } from "@/lib/utils/activityName";
import { nomAffiche } from "@/lib/activities/renommage";
import { journaliserEchecUneFois, causeStable } from "@/lib/journal/echecServeur";
import { TYPE_JOUR_BLOQUE } from "@/lib/coach/joursBloques";
import { absencesDe } from "@/lib/coach/absences";
import { isRun } from "@/lib/intervals/sport";
import { decaleJour } from "@/lib/streak/compute";
import { metadataTitre } from "@/lib/i18n/titresPages";

export const dynamic = "force-dynamic";
export const generateMetadata = metadataTitre("calendrier");

export default async function CalendrierPage() {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) redirect("/login");

  const [seancesRes, { data: settingsRow }, { data: profileRow }, { data: objRow }, { data: stateRow }, { data: rappelRow }, bloquesRes, courusRes, faitesRes, nomsRes] = await Promise.all([
    sb.from("notifications").select("id, type, title, data, created_at")
      .eq("user_id", user.id).in("type", ["coach_session", "client_note", "planned_race"])
      .order("created_at", { ascending: false }).limit(200),
    sb.from("notifications").select("data").eq("user_id", user.id).eq("type", "user_settings").maybeSingle(),
    sb.from("profiles").select(`warmup_min, cooldown_min, available_days, ${COLONNES_ACCES}`).eq("id", user.id).maybeSingle(),
    // L'OBJECTIF DE COURSE. Il n'était pas lu ici : le calendrier n'affichait que les
    // `planned_race`, si bien qu'un athlète ayant fixé « un marathon le 25 octobre »
    // lisait « Aucune course » sur son propre calendrier, et ne voyait nulle part la date
    // qui structure pourtant toute sa préparation.
    sb.from("notifications").select("data").eq("user_id", user.id).eq("type", "race_objective").order("created_at", { ascending: false }).limit(1).maybeSingle(),
    // Pourquoi le plan de la semaine ressemble à ça (sérialisé par le coach autonome au
    // moment de la génération, donc toujours cohérent avec les séances affichées).
    sb.from("notifications").select("data").eq("user_id", user.id).eq("type", "auto_coach_state").maybeSingle(),
    // Ce que Premium aurait changé à ce plan, calculé par le même passage du coach.
    sb.from("notifications").select("data").eq("user_id", user.id).eq("type", TYPE_RAPPEL_PREMIUM)
      .order("created_at", { ascending: false }).limit(1).maybeSingle(),
    // À part : les 200 lignes ci-dessus sont les plus récentes, un jour bloqué des mois à l'avance en sortirait.
    sb.from("notifications").select("id, data").eq("user_id", user.id).eq("type", TYPE_JOUR_BLOQUE)
      .order("data->>date", { ascending: false }).limit(800),
    // Les jours courus : l'effet d'une absence se compte depuis la dernière sortie, comme chez le coach (sans borne basse : un arrêt de cinq mois compte).
    sb.from("workouts").select("date, sport").eq("user_id", user.id)
      .order("date", { ascending: false }).limit(1000),
    // Les séances déjà faites, montrées sous le calendrier (huit semaines : 200 lignes suffisent largement).
    sb.from("workouts").select("id, date, title, sport, distance_km, duration_seconds").eq("user_id", user.id)
      .order("date", { ascending: false }).limit(200),
    // Le nom choisi par le coureur, lu À PART : la colonne peut manquer, et la liste doit survivre.
    sb.from("workouts").select("id, title_custom").eq("user_id", user.id).not("title_custom", "is", null)
      .order("date", { ascending: false }).limit(200),
  ]);

  /**
   * ⚠️ UN CALENDRIER VIDE N'EST PAS UN CALENDRIER EN PANNE.
   *
   * Cette lecture ramène TOUT le contenu de l'écran — séances du coach, notes, courses
   * planifiées. Son erreur n'était pas lue : en cas d'échec, `data` vaut `null`, le
   * `?? []` prend le relais, et l'athlète voit un calendrier VIDE. Or c'est le mois de
   * son plan d'entraînement : lui montrer un mois blanc revient à lui dire que son
   * plan a disparu.
   *
   * `PGRST116` n'est pas concerné ici (pas de `.single()`), mais on passe par le même
   * juge que le tableau de bord pour qu'il n'existe qu'une définition de « panne ».
   */
  const data = seancesRes.data;
  const lectureEnPanne = estUnePanne(seancesRes) || estUnePanne(bloquesRes);
  if (lectureEnPanne) console.error("[calendrier] séances ou jours bloqués illisibles :", seancesRes.error?.message ?? bloquesRes.error?.message);
  // En panne, l'aperçu d'une absence compte ses seuls jours déclarés ; le plan, lui, relit tout.
  if (courusRes.error) console.error("[calendrier] jours courus illisibles :", courusRes.error.message);
  const joursCourus = courusRes.error ? null : [...new Set(((courusRes.data ?? []) as { date: string; sport: string | null }[]).filter((w) => isRun(w.sport)).map((w) => String(w.date).slice(0, 10)))];
  // En panne : `null`, et l'écran le dit ; jamais « aucune séance faite ».
  if (faitesRes.error) await journaliserEchecUneFois(null, { source: "calendrier", message: `workouts faites: ${causeStable(faitesRes.error)}`, userId: user.id, url: "/dashboard/calendrier" });
  if (nomsRes.error) await journaliserEchecUneFois(null, { source: "calendrier", message: `title_custom: ${causeStable(nomsRes.error)}`, userId: user.id, url: "/dashboard/calendrier" });
  const nomsChoisis = new Map(nomsRes.error ? [] : ((nomsRes.data ?? []) as { id: string; title_custom: string | null }[]).map((n) => [String(n.id), n.title_custom]));
  // Le même nom que dans « Mes activités » : celui du coureur d'abord, sinon celui de la montre nettoyé.
  const faites: SeanceFaite[] | null = faitesRes.error ? null
    : ((faitesRes.data ?? []) as { id: string; date: string; title: string | null; sport: string | null; distance_km: number | null; duration_seconds: number | null }[])
      .map((w) => ({ date: String(w.date).slice(0, 10), title: nomAffiche(nomsChoisis.get(String(w.id)) ?? null, cleanActivityName(w.title), "") || null, sport: w.sport, distanceKm: w.distance_km, secondes: w.duration_seconds }));
  const us = (settingsRow?.data ?? {}) as Record<string, unknown>;
  // Téléphone → vue Agenda d'abord. L'agent utilisateur suffit pour un DÉFAUT d'onglet :
  // se tromper coûte un clic, pas une fonctionnalité.
  const surTelephone = /Mobi|Android|iPhone|iPad/i.test((await headers()).get("user-agent") ?? "");
  const weekStart: "mon" | "sun" = String(us.weekStart ?? "mon") === "sun" ? "sun" : "mon";
  const units: "metric" | "imperial" = String(us.unitSystem ?? "metric") === "imperial" ? "imperial" : "metric";
  // Durées d'échauffement / retour au calme choisies par l'athlète (repli 15 / 10 min).
  const warmupMin = Number((profileRow as { warmup_min?: number | null } | null)?.warmup_min) || 15;
  const cooldownMin = Number((profileRow as { cooldown_min?: number | null } | null)?.cooldown_min) || 10;

  const rows = data ?? [];
  // UNE séance par date (la plus récente) → même plan que Dashboard & Ghost Runner.
  const coachRows = oneSessionPerSlot(
    rows.filter((r) => r.type === "coach_session"),
    (r) => slotKey(r.data as { date?: string; moment?: string } | null),
  );
  const sessions: Planned[] = coachRows.map((r) => {
    const d = (r.data ?? {}) as { date?: string; sessionType?: string; subtitle?: string; why?: string; feel?: string; tags?: string[]; confirmed?: boolean; i18n?: Record<string, PlannedText>; ia?: boolean };
    return { date: String(d.date ?? "").slice(0, 10), type: d.sessionType || "Séance", title: r.title || "Séance", detail: d.subtitle || "", why: d.why || "", feel: d.feel || "", tags: Array.isArray(d.tags) ? d.tags : [],
      // Traductions du plan : c'est le composant client qui choisit la langue, pour que
      // le sélecteur de langue s'applique sans recharger la page.
      i18n: d.i18n,
      // Les séances publiées à la main par le coach n'ont pas ce champ → considérées confirmées.
      confirmed: d.confirmed !== false,
      // Séance proposée par IA et publiée par l'éditeur : le panneau du jour le dit.
      ...(d.ia === true ? { ia: true } : {}) };
  }).filter((s) => s.date);
  const notes: CalNote[] = rows.filter((r) => r.type === "client_note").map((r) => {
    const d = (r.data ?? {}) as { date?: string; text?: string };
    return { id: String(r.id), date: String(d.date ?? "").slice(0, 10), text: d.text || "" };
  }).filter((n) => n.date);
  const absencesParId = new Map(absencesDe(bloquesRes.data as { data?: unknown }[] | null).map((a) => [a.id, a]));
  const bloques = ((bloquesRes.data ?? []) as { id: string; data?: { date?: string } | null }[])
    .map((r) => ({ id: String(r.id), date: String(r.data?.date ?? "").slice(0, 10), absence: absencesParId.get(String((r.data as { absence?: unknown } | null)?.absence ?? "")) ?? null })).filter((b) => b.date);
  const racesPlanned: CalRace[] = rows.filter((r) => r.type === "planned_race").map((r) => {
    const d = (r.data ?? {}) as { date?: string; name?: string; location?: string; distanceKm?: number | null; priorite?: unknown };
    return { id: String(r.id), date: String(d.date ?? "").slice(0, 10), name: d.name || r.title || "Course", location: d.location || "", distanceKm: d.distanceKm ?? null, priorite: prioriteDe(d.priorite) };
  }).filter((x) => x.date);

  // L'objectif rejoint les courses du calendrier — c'est la date la plus importante du
  // plan, elle ne peut pas être la seule à ne pas y figurer. `isObjective` permet de la
  // distinguer visuellement d'une course simplement notée. Dédoublonnage sur la date :
  // « M'entraîner pour cette course » peut avoir créé les deux lignes.
  const obj = (objRow?.data ?? null) as { race?: string; raceDate?: string; distanceKm?: number; targetTime?: string } | null;
  const objDate = String(obj?.raceDate ?? "").slice(0, 10);
  const races: CalRace[] = obj && /^\d{4}-\d{2}-\d{2}$/.test(objDate)
    ? [{ id: "race-objective", date: objDate, name: obj.race || "Objectif", location: "", distanceKm: obj.distanceKm ?? null, isObjective: true, priorite: "A" as const },
       ...racesPlanned.filter((r) => r.date !== objDate)]
    : racesPlanned;

  const coachState = (stateRow?.data ?? null) as CoachState | null;
  // Le rappel ne s'adresse qu'à un plan bâti sur la lecture essentielle : un athlète passé à
  // Premium ne doit plus lire ce que Premium « aurait » changé. Et seulement celui du jour,
  // daté comme le coach le date (son fuseau de référence) — celui de la veille décrit une
  // semaine qui a glissé.
  const rappelPremium = rappelPremiumPour(profileRow as ProfilAcces | null)
    ? rappelAffichable(rappelRow?.data, aujourdhui(FUSEAU_DEFAUT))
    : null;

  // Le hero (présentation + détail réactif de la séance sélectionnée) vit désormais dans CalendarView.
  return (
    <>
      <CalendarView enPanne={lectureEnPanne} faites={faites} sessions={sessions} bloques={bloques} joursCourus={joursCourus} joursDispo={Array.isArray((profileRow as { available_days?: unknown } | null)?.available_days) ? (profileRow as unknown as { available_days: number[] }).available_days.map(Number) : null} absencesOuvertes={profilPeut(profileRow as ProfilAcces | null, "plan")} notes={notes} races={races} coachState={coachState} rappelPremium={rappelPremium} weekStart={weekStart} units={units} warmupMin={warmupMin} cooldownMin={cooldownMin} realismeMasque={typeof us.realismeMasque === "string" ? us.realismeMasque : null} vueParDefaut={surTelephone ? "agenda" : "month"} />
    </>
  );
}
