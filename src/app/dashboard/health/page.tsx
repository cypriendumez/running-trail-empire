export const dynamic = "force-dynamic";
import { sansChronoDe, type SansChrono } from "@/lib/health/testVmaAEviter";
import { createClient } from "@/lib/supabase/server";
import { HealthCenter } from "@/components/health/HealthCenter";
import { suiviParZone, actives, etatDe, type Signalement, type Douleur } from "@/lib/health/douleurs";
import { aujourdhui, FUSEAU_DEFAUT } from "@/lib/time/fuseau";
import { estUnePanne } from "@/lib/dashboard/lectures";
import { coursesPourNutrition, sansDurees, type CourseNutri } from "@/lib/health/coursesNutrition";
import { douleursDeSeance, type DouleurSeance } from "@/lib/health/douleursSeance";
import { PEREMPTION_JOURS } from "@/lib/health/douleurs";
import { traduireDouleur } from "@/lib/coach/painZonesI18n";
import { LANGS } from "@/lib/i18n/base";
import { chargeAvantDouleur, doitConsulter, type ChargeAvant, type DouleurUnifiee } from "@/lib/health/santeDouleurs";
import { TYPE_CONSIGNES, consignesEnVigueur, type ConsignesKine } from "@/lib/health/consignesKine";
import { cookies } from "next/headers";
import { fuseauOuDefaut } from "@/lib/time/fuseau";
import { jourLocal } from "@/lib/streak/compute";
import { normLang } from "@/lib/i18n/base";
import { chargerDonnees } from "@/lib/indicateurs/donnees";
import { TYPE_BILAN } from "@/lib/health/bilanMatin";
import { donneesRecup, bilansRecents, type DonneesRecup } from "@/lib/health/recuperation";
import { TYPE_APTITUDE, lireAptitude, avisAttenduAvecProfil, aRenouveler, pathologieMaladieConnue, type QuestionAptitude } from "@/lib/health/aptitude";
import { vmaAffichee } from "@/lib/dashboard/vmaAffichee";
import { fcMaxDeLAthlete } from "@/lib/coach/fcMaxServeur";
import { signalerLectures } from "@/lib/dashboard/lecturesServeur";
import { BandeauPanne } from "@/components/dashboard/BandeauPanne";
import { langueEcran } from "@/lib/i18n/serverLang";
import { lireSeancesVma } from "@/lib/dashboard/seancesVma";
import { metadataTitre } from "@/lib/i18n/titresPages";

export const generateMetadata = metadataTitre("sante");

/**
 * Le suivi des douleurs est lu ICI, côté serveur.
 *
 * ⚠️ IL EST LU PAR LE MÊME CALCUL QUE LE KINÉ IA (`suiviParZone`). Si l'athlète voyait
 * une évolution et le modèle une autre, l'un des deux mentirait — et rien à l'écran ne
 * dirait lequel. Une seule fonction, deux affichages.
 */
export default async function HealthPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  let suivi: ReturnType<typeof suiviParZone> = [];
  const etats: { cle: string; id: string; etat: string }[] = [];
  let enPanne = false;
  let coursesNutrition: CourseNutri[] = [];
  let poidsKg: number | null = null;
  let douleursSeance: (DouleurSeance & { ilYaJours: number; libelle: Record<string, string> })[] = [];
  // Santé, lot 1 (10/11/2026) : une seule liste, ce que la douleur a changé, quand consulter,
  // la charge d'avant, et les consignes du kinésithérapeute.
  let douleurs: (DouleurUnifiee & { libelle?: Record<string, string>; zone?: string })[] = [];
  let perimees: { cle: string; zone: string; id?: string; derniereIlYaJours: number }[] = [];
  let effets: { qualiteRetiree: number; sortieLongue: { prevueKm: number; reduiteKm: number } | null; lignesDroites: boolean } | null = null;
  let consignes: ConsignesKine | null = null;
  let charge: ChargeAvant | null = null;
  let rappel: ReturnType<typeof doitConsulter> = null;
  // Santé, lot 2 (10/11/2026) : l'onglet Récupération et le bilan du matin.
  let recup: DonneesRecup | null = null;
  // Santé, lot 3 : le questionnaire d'aptitude (absent pour un inscrit d'avant, ou en attente d'avis).
  // Lecture en panne : rien n'est affiché (le coach, lui, refuse son contexte et le dit).
  // Avis d'un médecin attendu, ou santé illisible : aucune durée prédite ni visée dans la nutrition (24/12/2026).
  let sansChrono: SansChrono = null;
  let aptitude: "absent" | "attente" | "ok" | "panne" | "renouveler" = "ok";
  // Pathologie du profil qui impose une situation du questionnaire (affichage seulement : la route l'impose de son côté).
  let aptitudeLie = false;
  let aptitudeReponses: QuestionAptitude[] | null = null;
  // Les pathologies du profil : `undefined` tant qu'elles ne sont pas lues (profil illisible : on ne sait pas).
  let conditionsProfil: unknown = undefined;
  let profilIllisible = false;
  // Les lectures de la VMA en panne (12/11/2026) : DITES au coureur, la nutrition en dépend.
  let pannesVma: string[] = [];
  let langPage: Awaited<ReturnType<typeof langueEcran>> | null = null;
  if (user) {
    // Pour la nutrition, les courses à venir et de quoi PRÉDIRE leur durée — la même VMA effective que le coach
    // (`effectiveVma`, seule définition de l'app) : lus ensemble, en une vague.
    // La consultation du « kiné IA » n'est plus lue : elle est retirée (lib/health/kineIa).
    const [objRes, planRes, profilRes, baseRes, seancesRes, fcMaxVma, seancesVmaRes] = await Promise.all([
      supabase.from("notifications").select("data").eq("user_id", user.id).eq("type", "race_objective").order("created_at", { ascending: false }).limit(1).maybeSingle(),
      supabase.from("notifications").select("data").eq("user_id", user.id).eq("type", "planned_race").order("created_at", { ascending: false }).limit(50),
      supabase.from("profiles").select("pace_curve,garmin_vo2max,weight_kg,preferred_language,health_conditions").eq("id", user.id).single(),
      supabase.from("performance_baselines").select("vma_kmh, tested_at").eq("user_id", user.id).order("tested_at", { ascending: false }).limit(1).maybeSingle(),
      supabase.from("workouts").select("date,type,sport,distance_km,duration_seconds,avg_hr,max_hr,weather_temp_c").eq("user_id", user.id).order("date", { ascending: false }).limit(200),
      // La FC max COMMUNE trie les efforts de la VMA (12/11/2026), comme partout.
      fcMaxDeLAthlete(supabase, user.id),
      // Les séances de LA VMA : la lecture unique (120 jours, 13/11/2026).
      lireSeancesVma(supabase, user.id),
    ]);
    // Journalisées dans error_logs (12/11/2026), le test de référence compris (`vma_kmh`, première source de la VMA).
    pannesVma = await signalerLectures("sante", user.id, [["objectif", objRes], ["courses", planRes], ["profil", profilRes], ["seances", seancesRes], ["seances", seancesVmaRes], ["repere", baseRes]]);
    langPage = await langueEcran((profilRes.data as { preferred_language?: string } | null)?.preferred_language);
    profilIllisible = !!profilRes.error;
    conditionsProfil = (profilRes.data as { health_conditions?: unknown } | null)?.health_conditions;
    aptitudeLie = pathologieMaladieConnue(conditionsProfil);
    // LA VMA du coach (`vmaAffichee`, 16/12/2026) : avant, 200 séances TOUS sports sans aucun tri — un coureur
    // lisait ici 29,3 km/h (un vélo) quand le coach disait 19,1.
    const vma = vmaAffichee({
      seances: (seancesVmaRes.data ?? []) as never,
      baseline: baseRes.data as { vma_kmh?: number | null; tested_at?: string | null } | null,
      profil: profilRes.data as Parameters<typeof vmaAffichee>[0]["profil"],
      fcMax: fcMaxVma, blessureAu: seancesVmaRes.blessureAu, blessureNonGuerieAu: seancesVmaRes.blessureNonGuerieAu,
    }).vma || null;
    coursesNutrition = coursesPourNutrition(
      objRes.data?.data as Parameters<typeof coursesPourNutrition>[0],
      (planRes.data ?? []).map((r) => r.data as Parameters<typeof coursesPourNutrition>[1][number]),
      aujourdhui(FUSEAU_DEFAUT), vma,
    );
    const p = Number(profilRes.data?.weight_kg);
    poidsKg = Number.isFinite(p) && p > 0 ? p : null;
    /**
     * ⚠️ « AUCUNE DOULEUR » N'EST PAS « ON N'A PAS PU LIRE ».
     *
     * Ces lignes sont les douleurs que l'athlète a DÉCLARÉES lui-même. Sans contrôle,
     * un échec de lecture rendait `[]` et l'écran affichait un historique vierge : de
     * quoi croire que l'application a oublié ce qu'on lui a dit, et tout re-saisir.
     * C'est aussi la mémoire dans laquelle puise le kiné IA.
     */
    const { data, error } = await supabase.from("notifications")
      .select("id,data,created_at").eq("user_id", user.id).eq("type", "pain_report")
      .gte("created_at", new Date(Date.now() - 60 * 86400000).toISOString())
      .order("created_at", { ascending: false }).limit(120);
    const brutes = ((data ?? []) as { id: string; data: Douleur | null; created_at: string }[])
      .map((r) => ({ ...(r.data ?? {}), id: r.id, date: String(r.data?.date ?? r.created_at ?? "").slice(0, 10) }));
    // ⚠️ CE QUE L'ATHLÈTE A DÉCLARÉ PASSÉ NE REMONTE PLUS DANS LE SUIVI — sinon l'écran
    // continue d'afficher une douleur qu'il vient lui-même d'éteindre.
    const retenues = actives(brutes, aujourdhui(FUSEAU_DEFAUT), 60);
    const rows: Signalement[] = retenues.map((r) => ({
      zone: String(r.zone ?? ""),
      cle: r.slot ? String(r.slot) : null,
      level: Number(r.level),
      date: String(r.date ?? "").slice(0, 10),
    }));
    suivi = suiviParZone(rows, aujourdhui(FUSEAU_DEFAUT));
    // La déclaration la PLUS RÉCENTE de chaque zone : c'est elle qu'on met à jour quand
    // l'athlète dit « ça va mieux » ou « c'est passé ».
    const vues = new Set<string>();
    for (const r of retenues) {
      const cle = String(r.slot || r.zone || "");
      if (!cle || vues.has(cle) || !r.id) continue;
      vues.add(cle);
      etats.push({ cle, id: String(r.id), etat: etatDe(r) });
    }
    enPanne = estUnePanne({ error });
    if (enPanne) console.error("[santé] douleurs illisibles :", error?.message);

    // ── LES DOULEURS COCHÉES APRÈS UNE SÉANCE, celles que le coach compte encore ─────────
    //    (lib/health/douleursSeance : 14 jours, « c'est passé », ou un « Aucune douleur » plus
    //    récent). Elles n'avaient aucun bouton pour s'éteindre (09/11/2026).
    //    Une lecture ratée met l'écran en panne : une liste vide dirait « rien ne pèse ».
    const { data: ress, error: eRess } = await supabase.from("notifications").select("data")
      .eq("user_id", user.id).eq("type", "session_feedback")
      .gte("created_at", new Date(Date.now() - (PEREMPTION_JOURS + 1) * 86400000).toISOString())
      .order("created_at", { ascending: false }).limit(60);
    if (eRess && estUnePanne({ error: eRess })) {
      enPanne = true;
      console.error("[santé] ressentis illisibles :", eRess.message);
    }
    // L'ancienneté se calcule ICI, côté serveur, avec le fuseau commun : la calculer dans le
    // navigateur ferait différer le rendu serveur la nuit (erreur React #418, lib/time).
    const jourJ = aujourdhui(FUSEAU_DEFAUT);
    douleursSeance = douleursDeSeance(((ress ?? []) as { data: Record<string, unknown> | null }[]).map((r) => r.data ?? {}), jourJ)
      .map((d) => ({
        ...d,
        ilYaJours: Math.max(0, Math.round((Date.parse(`${jourJ}T12:00:00Z`) - Date.parse(`${d.date}T12:00:00Z`)) / 86400000)),
        libelle: Object.fromEntries(LANGS.map(({ code }) => [code, traduireDouleur(d.zone, code)])),
      }));

    // ── UNE SEULE LISTE : déclarées (schéma corporel) + cochées après une séance ─────────
    const depuis = (jour: string) => Math.max(0, Math.round((Date.parse(`${jourJ}T12:00:00Z`) - Date.parse(`${jour}T12:00:00Z`)) / 86400000));
    const declarees = [
      ...suivi.map((z) => {
        const e = etats.find((x) => x.cle === z.cle);
        return {
          cle: z.cle, source: "declaree" as const, zone: z.zone,
          depuisJours: z.depuisJours, derniereIlYaJours: z.derniereIlYaJours,
          id: e?.id, etat: e?.etat, premier: z.premier, dernier: z.dernier, signalements: z.signalements, tendance: z.tendance,
        };
      }),
    ];
    // ⚠️ LE COACH OUBLIE UNE DÉCLARATION APRÈS 14 JOURS, L'ÉCRAN LA MONTRAIT 60 JOURS (06/12/2026).
    //    Une douleur déclarée le 10/11 restait « ce qui pèse sur ton plan aujourd'hui », avec « ton plan
    //    sera recalculé avec cette douleur », alors que le coach ne la comptait plus depuis le 25/11.
    //    Même règle que le coach (`actives`, PEREMPTION_JOURS) ; les plus anciennes sont DITES à part.
    perimees = declarees.filter((d) => d.derniereIlYaJours > PEREMPTION_JOURS)
      .map((d) => ({ cle: d.cle, zone: d.zone, id: d.id, derniereIlYaJours: d.derniereIlYaJours }));
    douleurs = [
      ...declarees.filter((d) => d.derniereIlYaJours <= PEREMPTION_JOURS),
      ...douleursSeance.map((d) => ({
        cle: d.zone, source: "seance" as const, libelle: d.libelle,
        depuisJours: depuis(d.premiere), derniereIlYaJours: d.ilYaJours,
      })),
    ];
    rappel = doitConsulter(douleurs);
    // La charge des deux semaines avant la PLUS ANCIENNE douleur encore active.
    const plusAncienne = douleurs.reduce((m, d) => Math.max(m, d.depuisJours), -1);
    if (plusAncienne >= 0) {
      const debut = new Date(`${jourJ}T12:00:00Z`); debut.setUTCDate(debut.getUTCDate() - plusAncienne);
      charge = chargeAvantDouleur((seancesRes.data ?? []) as { date?: string; distance_km?: number; sport?: string }[], debut.toISOString().slice(0, 10));
    }
    // Ce que le coach a retiré, et les consignes saisies (relues pour le formulaire).
    const [etatRes, consRes] = await Promise.all([
      supabase.from("notifications").select("data").eq("user_id", user.id).eq("type", "auto_coach_state").maybeSingle(),
      supabase.from("notifications").select("data").eq("user_id", user.id).eq("type", TYPE_CONSIGNES).order("created_at", { ascending: false }).limit(1),
    ]);
    for (const [nom, r] of [["état du coach", etatRes], ["consignes", consRes]] as const) {
      if (r.error && estUnePanne(r)) console.error("[santé] lecture illisible :", nom, r.error.message);
    }
    const etat = etatRes.data?.data as { douleurEffets?: typeof effets } | null;
    effets = douleurs.length ? (etat?.douleurEffets ?? null) : null;
    consignes = consignesEnVigueur(((consRes.data ?? []) as { data?: unknown }[])[0]?.data, jourJ);

    // ── RÉCUPÉRATION : le bilan du matin au jour de l'ATHLÈTE (son fuseau, comme la route et le
    //    tableau de bord) ; forme, VFC et sommeil par les MÊMES calculs que les pages Indicateurs.
    const jourAthlete = jourLocal(new Date(), fuseauOuDefaut(decodeURIComponent((await cookies()).get("pacevo_tz")?.value ?? "")));
    const lang = normLang(String((profilRes.data as { preferred_language?: string } | null)?.preferred_language ?? "fr"));
    const [bilanRes, donnees] = await Promise.all([
      supabase.from("notifications").select("data").eq("user_id", user.id).eq("type", TYPE_BILAN).order("created_at", { ascending: false }).limit(30),
      // Une exception ne casse pas toute la page Santé : l'onglet Récupération se dit en panne.
      chargerDonnees(supabase, user.id, lang, jourJ).catch((e) => {
        console.error("[santé] indicateurs de récupération illisibles :", e instanceof Error ? e.message : String(e));
        return null;
      }),
    ]);
    const bilanPanne = !!bilanRes.error && estUnePanne(bilanRes);
    if (bilanPanne) console.error("[santé] lecture illisible : bilan du matin", bilanRes.error?.message);
    const { data: lignesApt, error: eApt } = await supabase.from("notifications").select("data")
      .eq("user_id", user.id).eq("type", TYPE_APTITUDE).order("created_at", { ascending: false }).limit(1);
    sansChrono = sansChronoDe({ data: lignesApt, error: eApt }, profilRes);
    if (sansChrono) coursesNutrition = sansDurees(coursesNutrition);
    if (eApt) {
      console.error("[santé] questionnaire d'aptitude illisible :", eApt.message);
      aptitude = "panne";
    } else if (profilIllisible) {
      // Le profil porte les pathologies qui valent une situation cochée : illisible (déjà journalisé plus haut), on ne conclut rien.
      aptitude = "panne";
    } else {
      const apt = lireAptitude(((lignesApt ?? []) as { data?: unknown }[])[0]?.data);
      aptitudeReponses = apt?.oui ?? null;
      // Jamais rempli : le questionnaire d'abord (les sept situations), même si le profil en impose une.
      aptitude = !apt ? "absent" : avisAttenduAvecProfil(apt, conditionsProfil) ? "attente" : aRenouveler(apt, jourJ) ? "renouveler" : "ok";
    }
    recup = donnees
      ? donneesRecup(donnees, (bilanRes.data ?? []) as { data?: unknown }[], jourAthlete, bilanPanne)
      : { ...bilansRecents((bilanRes.data ?? []) as { data?: unknown }[], jourAthlete), forme: null, vfc: null,
          sommeil: { derniere: null, moyenneMin: null, nuits: 0 }, fcRepos: null, panne: true, fatigueDurable: false };
  }
  return (
    <>
      <BandeauPanne lectures={pannesVma} lang={langPage ?? await langueEcran(null)} />
      <HealthCenter suivi={suivi} douleurs={douleurs} perimees={perimees} effets={effets} consignes={consignes} charge={charge} rappel={rappel}
        enPanne={enPanne} coursesNutrition={coursesNutrition} sansChrono={sansChrono} poidsKg={poidsKg} recup={recup} aptitude={aptitude} aptitudeLie={aptitudeLie} aptitudeReponses={aptitudeReponses} />
    </>
  );
}
