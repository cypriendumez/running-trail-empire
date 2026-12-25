/**
 * LE COMPTE DE DÉMONSTRATION (22/12/2026, accord de Cyprien du même jour) — pour photographier les
 * vrais écrans dans l'iPhone simulé, puis pour l'examinateur d'Apple (`appli/store/fiche-app-store.md`,
 * section 10 : sans compte rempli, il voit une appli vide et refuse, règle 2.1).
 *
 * Un coureur INVENTÉ : aucun nom, aucune photo, aucun lieu, aucun tracé réel. Compte privé, sans
 * e-mails ni montre. Les dates suivent le jour du lancement : relancé, il efface ce qu'il avait posé
 * et le repose à jour. Le plan, lui, est construit par le vrai coach (`setRaceObjective`).
 *
 *   npx tsx --env-file=.env.local scripts/compte-demo.ts            (à blanc : n'écrit rien)
 *   npx tsx --env-file=.env.local scripts/compte-demo.ts --ecrire   (écrit EN PRODUCTION : accord de Cyprien)
 *
 * ⚠️ AUCUN MOT DE PASSE ICI NI À L'ÉCRAN : le compte naît sans. Cyprien le choisit lui-même, par un
 * lien « mot de passe oublié », avant de le donner à Apple.
 */
import { createAdminClient } from "../src/lib/supabase/admin";
import { champsConsentement } from "../src/lib/auth/consentement";
import { validerAptitude, TYPE_APTITUDE } from "../src/lib/health/aptitude";
import { setRaceObjective } from "../src/lib/coach/objective";
import { aujourdhui, FUSEAU_DEFAUT } from "../src/lib/time/fuseau";
import { decaleJour } from "../src/lib/streak/compute";
import { EMAIL_DEMO } from "../src/lib/brand/compteDemo";

const NOM = "Compte Démo";
const VMA = 15;
const FC_MAX = 188;

type Seance = { date: string; title: string; type: "easy" | "interval" | "long_run"; sport: "run"; duration_seconds: number; distance_km: number; avg_pace_min_km: number; avg_hr: number; max_hr: number; elevation_gain_m: number; source: "manual" };

/** Huit semaines de course, quatre sorties par semaine, une semaine allégée sur quatre. */
export function seancesDemo(jour: string, semaines = 8): Seance[] {
  const out: Seance[] = [];
  for (let s = semaines; s >= 1; s--) {
    const charge = s % 4 === 1 ? 0.75 : 1 + (semaines - s) * 0.02;
    const semaine: [number, string, Seance["type"], number, number, number, number][] = [
      [6, "Footing", "easy", 8, 6.1, 138, 152],
      [4, "Fractionné", "interval", 9, 5.35, 158, 179],
      [2, "Footing", "easy", 7, 6.15, 136, 149],
      [0, "Sortie longue", "long_run", 14, 6.2, 142, 158],
    ];
    for (const [recul, title, type, km, allure, fc, fcHaute] of semaine) {
      const d = Math.round(km * charge * 10) / 10;
      const a = Math.round((allure - (semaines - s) * 0.015) * 100) / 100;
      out.push({ date: decaleJour(jour, -(s - 1) * 7 - recul - 1), title, type, sport: "run", duration_seconds: Math.round(d * a * 60),
        distance_km: d, avg_pace_min_km: a, avg_hr: fc, max_hr: fcHaute, elevation_gain_m: Math.round(d * 7), source: "manual" });
    }
  }
  return out;
}

async function main() {
  const ecrire = process.argv.includes("--ecrire");
  const jour = aujourdhui(FUSEAU_DEFAUT);
  const seances = seancesDemo(jour);
  const course = { race: "Semi-marathon (exemple)", distanceKm: 21.1, raceDate: decaleJour(jour, 75), targetSeconds: 100 * 60, officielle: true };
  console.log(`${EMAIL_DEMO} : ${seances.length} séances du ${seances[0].date} au ${seances[seances.length - 1].date}, course le ${course.raceDate}, VMA ${VMA} km/h`);
  if (!ecrire) { console.log("À BLANC : rien n'est écrit (--ecrire pour écrire)."); return; }

  const admin = createAdminClient();
  const verifier = (quoi: string, e: { message: string; code?: string } | null) => { if (e) throw new Error(`${quoi} : ${e.code ?? ""} ${e.message}`); };

  // Retrouvé par son adresse exacte, jamais par un nom : ce script efface des séances.
  const lu = await admin.from("profiles").select("id, email").eq("email", EMAIL_DEMO).maybeSingle();
  verifier("lecture du profil", lu.error);
  let id = (lu.data as { id?: string } | null)?.id ?? null;
  // `demo` : la marque posée à la création. Sans elle, ce script refuse de toucher au compte.
  const app_metadata = { ...champsConsentement("ecran"), demo: true };
  if (!id) {
    const c = await admin.auth.admin.createUser({ email: EMAIL_DEMO, email_confirm: true, user_metadata: { full_name: NOM }, app_metadata });
    verifier("création du compte", c.error);
    id = c.data.user!.id;
  } else {
    const u = await admin.auth.admin.getUserById(id);
    verifier("lecture du compte", u.error);
    if (u.data.user?.app_metadata?.demo !== true) throw new Error(`${EMAIL_DEMO} existe sans la marque « demo » : rien n'est touché`);
    verifier("accord", (await admin.auth.admin.updateUserById(id, { app_metadata })).error);
  }

  const profil = await admin.from("profiles").update({
    full_name: NOM, age: 34, height_cm: 175, weight_kg: 68, gender: "male", mode: "ludique", onboarding_completed: true,
    running_years: 3, days_per_week: 4, available_days: [2, 4, 6, 0], main_terrain: "plat", main_terrains: ["plat"],
    health_conditions: [], injury_zones: [], health_declared: true, preferred_language: "fr", max_hr: FC_MAX, resting_hr: 52,
    is_private: true, notif_workout: false, notif_goal: false, notif_league: false, notif_coach: false,
  }).eq("id", id).select("id");
  verifier("profil", profil.error);
  if (profil.data?.length !== 1) throw new Error("profil introuvable après la création du compte");

  verifier("anciennes séances", (await admin.from("workouts").delete().eq("user_id", id).eq("source", "manual")).error);
  verifier("anciennes VMA", (await admin.from("performance_baselines").delete().eq("user_id", id)).error);
  verifier("ancienne aptitude", (await admin.from("notifications").delete().eq("user_id", id).eq("type", TYPE_APTITUDE)).error);

  verifier("séances", (await admin.from("workouts").insert(seances.map((s) => ({ ...s, user_id: id })))).error);
  verifier("VMA", (await admin.from("performance_baselines").insert({ user_id: id, vma_kmh: VMA, max_hr: FC_MAX, resting_hr: 52, tested_at: decaleJour(jour, -21) })).error);
  // INVISIBLE DES AUTRES COUREURS (Cyprien, 23/12/2026) : ni suggestions, ni recherche, ni classement.
  const regl = await admin.from("notifications").select("id, data").eq("user_id", id).eq("type", "user_settings").maybeSingle();
  verifier("lecture des réglages", regl.error);
  const reglages = { ...((regl.data?.data as object | undefined) ?? {}), communityVisible: false, leaguePublic: false };
  verifier("réglages", (regl.data?.id
    ? await admin.from("notifications").update({ data: reglages }).eq("id", regl.data.id)
    : await admin.from("notifications").insert({ user_id: id, type: "user_settings", title: "Préférences", body: "", read: true, data: reglages })).error);
  verifier("classements", (await admin.from("league_members").delete().eq("user_id", id)).error);

  const apt = validerAptitude({ oui: [] }, jour);
  if (!apt.ok) throw new Error("questionnaire d'aptitude refusé");
  verifier("aptitude", (await admin.from("notifications").insert({ user_id: id, type: TYPE_APTITUDE, title: "Questionnaire d'aptitude", body: "", read: true, data: apt.aptitude })).error);

  const o = await setRaceObjective(admin, id, course);
  if (!o.planReconstruit) throw new Error(`compte ${id} écrit, mais le plan n'a pas été construit : relancer`);
  console.log(`Compte prêt (${id}), plan construit`);
}

if (process.argv[1]?.endsWith("compte-demo.ts")) main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
