import { redirect } from "next/navigation";
import { lireLigneAptitude, sansChronoDe } from "@/lib/health/testVmaAEviter";
import { cookies } from "next/headers";
import { fcMaxDeLAthlete } from "@/lib/coach/fcMaxServeur";
import { createClient } from "@/lib/supabase/server";
import { robustWeeklyKm } from "@/lib/running/volume";
import { niveauDeVma } from "@/lib/plans/catalogue";
import { PlansView } from "./PlansView";
import { vmaAffichee } from "@/lib/dashboard/vmaAffichee";
import { signalerLectures } from "@/lib/dashboard/lecturesServeur";
import { BandeauPanne } from "@/components/dashboard/BandeauPanne";
import { langueEcran } from "@/lib/i18n/serverLang";
import { lireSeancesVma } from "@/lib/dashboard/seancesVma";
import { metadataTitre } from "@/lib/i18n/titresPages";
import { aujourdhui, fuseauOuDefaut } from "@/lib/time/fuseau";
import { objectifEnCours } from "@/lib/coach/prochaineCourse";
import { predictTargetSeconds } from "@/lib/coach/objective";
import { PLANS_A_DEMARRER } from "@/lib/plans/demarrer";
import { PROGRAMMES, type CleProgramme } from "@/lib/plans/catalogue";
import type { ObjectifActuel } from "./DemarrerPlan";
import type { FormulePlan } from "@/lib/plans/demarrer";
import { accesDe, lectureDuPlan, COLONNES_ACCES, type ProfilAcces } from "@/lib/billing/access";

export const dynamic = "force-dynamic";
export const generateMetadata = metadataTitre("plans");

/**
 * PLANS TOUT CONSTRUITS — page serveur.
 *
 * Elle ne fait qu'une chose : établir les DEUX chiffres qui personnalisent les plans —
 * le niveau (depuis la VMA) et le volume hebdomadaire réel. Tout le reste est calculé
 * dans `lib/plans/catalogue`, qui n'a besoin d'aucune base.
 *
 * ⚠️ AUCUN CHIFFRE INVENTÉ. Le volume vient de `robustWeeklyKm` (la MÉDIANE des semaines
 * réellement courues — pas la moyenne, qu'une coupure écrase), et la VMA de
 * `effectiveVma`, la même fonction que le coach et le tableau de bord. Un plan servi sur
 * un volume deviné serait pire que pas de plan du tout.
 */
export default async function PlansPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  // Le jour CIVIL du coureur (cookie `pacevo_tz`) : la date de course proposée en part, et le
  // serveur tourne hors de son fuseau (erreur #418 la nuit sinon).
  const jour = aujourdhui(fuseauOuDefaut(decodeURIComponent((await cookies()).get("pacevo_tz")?.value ?? "")));

  const [profRes, baseRes, woRes, fcMaxVma, seancesVmaRes, objRes, aptRes, santeRes] = await Promise.all([
    supabase.from("profiles").select(`garmin_vo2max, pace_curve, preferred_language, ${COLONNES_ACCES}`).eq("id", user.id).maybeSingle(),
    supabase.from("performance_baselines").select("vma_kmh, tested_at").eq("user_id", user.id)
      .order("tested_at", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("workouts").select("date, type, sport, distance_km, duration_seconds, avg_hr, max_hr, weather_temp_c")
      .eq("user_id", user.id).order("date", { ascending: false }).limit(120),
    // La FC max COMMUNE trie les efforts de la VMA (12/11/2026), comme partout.
    fcMaxDeLAthlete(supabase, user.id),
    // Les séances de LA VMA : la lecture unique (120 jours, 13/11/2026). Les 120 séances ci-dessus
    // (volume) n'en couvrent que 8 semaines chez un coureur qui fait aussi du vélo.
    lireSeancesVma(supabase, user.id),
    // L'objectif de course actuel : « Démarrer ce plan » le REMPLACE, l'écran doit le dire avant.
    supabase.from("notifications").select("data").eq("user_id", user.id).eq("type", "race_objective")
      .order("created_at", { ascending: false }).limit(1).maybeSingle(),
    // L'avis d'un médecin est-il attendu ? Lu à part du profil, qui porte la porte d'accès (24/12/2026).
    lireLigneAptitude(supabase, user.id),
    supabase.from("profiles").select("health_conditions").eq("id", user.id).maybeSingle(),
  ]);

  // Une panne n'est pas « aucune donnée » (12/11/2026) : le niveau et le volume affichés retomberaient en silence.
  const pannes = await signalerLectures("plans", user.id, [["seances", woRes], ["seances", seancesVmaRes], ["repere", baseRes], ["profil", profRes], ["objectif", objRes], ["aptitude", { error: aptRes.error as never }], ["sante", santeRes]]);
  const sansChrono = sansChronoDe(aptRes, santeRes);
  const wks = (woRes.data ?? []) as { date: string; sport?: string | null; distance_km?: number | null; duration_seconds?: number | null; avg_hr?: number | null; max_hr?: number | null }[];
  // LA VMA du coach et de chaque écran (`vmaAffichee`, 16/12/2026 : test qui périme, reprise, effort confirmé) —
  // les courses des 120 derniers jours (`lireSeancesVma`, 13/11/2026), FC max commune, chaleur.
  const vma = vmaAffichee({
    seances: (seancesVmaRes.data ?? []) as never,
    baseline: baseRes.data as { vma_kmh?: number | null; tested_at?: string | null } | null,
    profil: profRes.data as Parameters<typeof vmaAffichee>[0]["profil"],
    fcMax: fcMaxVma, blessureAu: seancesVmaRes.blessureAu, blessureNonGuerieAu: seancesVmaRes.blessureNonGuerieAu,
  }).vma || null;

  // `null` si l'historique ne permet pas de conclure : la vue le dit alors franchement,
  // au lieu d'afficher un volume de départ qui n'existe pas.
  const volume = robustWeeklyKm(wks)?.km ?? null;

  // L'objectif À VENIR (un objectif passé ne se « remplace » pas : il est derrière). Une
  // lecture en panne n'est PAS « aucun objectif » : l'écran demandera confirmation quand même.
  const objBrut = (objRes.data as { data?: { race?: unknown; raceDate?: unknown; distanceKm?: unknown } } | null)?.data ?? null;
  const enCours = objectifEnCours(objBrut, jour);
  const objectifActuel: ObjectifActuel = objRes.error ? "illisible"
    : enCours ? { race: String(enCours.race ?? ""), raceDate: String(enCours.raceDate ?? "").slice(0, 10), distanceKm: Number(enCours.distanceKm) || null }
    : null;

  // Le chrono proposé, estimé depuis la VMA (le même calcul que « M'entraîner pour cette
  // course » au calendrier), affiché COMME une estimation et modifiable. Sans VMA : aucun
  // chrono proposé, le coureur l'écrit lui-même. ⚠️ JAMAIS POUR LE TRAIL : l'estimation suppose
  // du plat, 30 km de côtes y seraient annoncés à l'allure d'un 30 km sur route.
  const chronosEstimes: Partial<Record<CleProgramme, number>> = {};
  // Tant que l'avis d'un médecin est attendu, rien n'est proposé : la liste part vide à l'écran (24/12/2026).
  if (vma != null) {
    for (const cle of PLANS_A_DEMARRER) {
      const km = PROGRAMMES[cle].distanceKm;
      if (km != null && cle !== "trail") chronosEstimes[cle] = predictTargetSeconds(km, vma);
    }
  }

  // CE QUE LE PLAN DE CETTE FORMULE LIT, dit sous le bouton « Démarrer » (15/12/2026) : le
  // gratuit reçoit un plan bâti sur l'objectif seul, l'abonné un plan qui lit ses séances.
  // Profil illisible : on ne dit rien plutôt que d'annoncer la mauvaise formule.
  const profilAcces = profRes.error ? null : (profRes.data as ProfilAcces | null);
  const etatAcces = profilAcces ? accesDe(profilAcces) : null;
  const lecturePlan = profilAcces ? lectureDuPlan(profilAcces) : null;
  const formule: FormulePlan | null = etatAcces && lecturePlan
    ? { lecture: lecturePlan, etat: etatAcces.etat, joursEssai: etatAcces.joursRestants }
    : null;

  // Une panne est DITE au coureur (12/11/2026) : son niveau et son volume seraient faux sans un mot.
  return (
    <>
      <BandeauPanne lectures={pannes} lang={await langueEcran((profRes.data as { preferred_language?: string } | null)?.preferred_language)} />
      <PlansView niveau={niveauDeVma(vma)} niveauConnu={vma != null} volumeKm={volume == null ? null : Math.round(volume)}
        aujourdhui={jour} objectifActuel={objectifActuel} chronosEstimes={sansChrono ? {} : chronosEstimes} sansChrono={sansChrono} vma={vma} formule={formule} />
    </>
  );
}
