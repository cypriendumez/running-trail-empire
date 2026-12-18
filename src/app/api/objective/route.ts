export const dynamic = "force-dynamic";
// Comme /api/cron/auto-coach : la route reconstruit le plan (`autoCoachForUser`, relecture Gemini bornée à 8 s comprise).
export const maxDuration = 60;
import { NextResponse } from "next/server";
import { normaliserHeure } from "@/lib/races/heure";
import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { aujourdhui, fuseauOuDefaut, jourCivilExiste } from "@/lib/time/fuseau";
import { decaleJour } from "@/lib/streak/compute";
import { aConsenti } from "@/lib/auth/consentement";
import { emailEditeur } from "@/lib/admin/acces";
import { createAdminClient } from "@/lib/supabase/admin";
import { setRaceObjective } from "@/lib/coach/objective";
import { journaliserEchec, causeStable } from "@/lib/journal/echecServeur";
import { envoyerEmail } from "@/lib/email/envoyer";

// POST /api/objective {race, distanceKm, targetTime, raceDate, startTime?, officielle?}
// → enregistre l'objectif de course du client (notifications type "race_objective"),
//   prévient le coach par e-mail, et alimente l'IA coach (allure/distance visées).
//   L'écriture + la re-synchro des séances sont centralisées dans setRaceObjective().

// "hh:mm:ss" | "h:mm" | "mm:ss" → secondes
function toSeconds(t: string): number | null {
  const parts = t.trim().split(":").map((p) => parseInt(p, 10));
  if (parts.length < 2 || parts.length > 3 || parts.some((n) => Number.isNaN(n) || n < 0)) return null;
  return parts.length === 3 ? parts[0] * 3600 + parts[1] * 60 + parts[2] : parts[0] * 60 + parts[1];
}

export async function POST(req: Request) {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  // Sans accord santé, aucun plan (l'objectif alimente le coach, qui lit des données de santé).
  if (!aConsenti(user.app_metadata)) return NextResponse.json({ error: "accord_sante_requis" }, { status: 403 });

  const body = await req.json().catch(() => ({})) as { race?: string; distanceKm?: number; targetTime?: string; raceDate?: string; startTime?: string; officielle?: boolean };
  // Défi personnel (test chrono, tentative de record) : seul un `false` explicite le dit.
  const officielle = body.officielle !== false;
  const race = String(body.race ?? "").trim().slice(0, 80);
  const distanceKm = Math.round(Number(body.distanceKm) * 100) / 100;
  const raceDate = String(body.raceDate ?? "").slice(0, 10);
  const targetSeconds = body.targetTime ? toSeconds(String(body.targetTime)) : null;
  // ⚠️ FACULTATIVE, ET REFUSÉE PLUTÔT QUE DEVINÉE. Une heure de départ fausse est pire
  //    qu'une heure absente : elle se planifie, et on rate son départ en s'y fiant.
  //    Une saisie illisible n'enregistre donc RIEN, elle ne « corrige » pas.
  // Un défi personnel n'a pas d'heure de départ fixée par un organisateur.
  const heureDepart = officielle && body.startTime ? normaliserHeure(body.startTime) : null;
  if (officielle && body.startTime && !heureDepart) {
    return NextResponse.json({ error: "Heure de départ invalide (ex. 9h30)", code: "heure_invalide" }, { status: 400 });
  }

  if (!race) return NextResponse.json({ error: "Nom de la course requis", code: "nom_requis" }, { status: 400 });
  if (!(distanceKm > 0) || distanceKm > 500) return NextResponse.json({ error: "Distance invalide", code: "distance_invalide" }, { status: 400 });
  if (!jourCivilExiste(raceDate)) return NextResponse.json({ error: "Date invalide", code: "date_invalide" }, { status: 400 });
  // ⚠️ UNE COURSE DÉJÀ PASSÉE N'EST PAS UN OBJECTIF (15/12/2026) : la route l'acceptait, et le
  // coach aurait périodisé vers une date révolue. Le jour même reste permis (jour de course),
  // dans le fuseau du coureur. Au-delà de 3 ans, c'est une faute de frappe sur l'année.
  const jour = aujourdhui(fuseauOuDefaut(decodeURIComponent((await cookies()).get("pacevo_tz")?.value ?? "")));
  if (raceDate < jour) return NextResponse.json({ error: "Cette date est déjà passée", code: "date_passee" }, { status: 400 });
  if (raceDate > decaleJour(jour, 3 * 366)) return NextResponse.json({ error: "Date trop lointaine", code: "date_lointaine" }, { status: 400 });
  if (targetSeconds == null || targetSeconds <= 0) return NextResponse.json({ error: "Temps visé invalide (hh:mm:ss)", code: "temps_invalide" }, { status: 400 });

  const admin = createAdminClient();
  // Écriture de l'objectif + re-synchronisation des séances (centralisé).
  // ⚠️ `setRaceObjective` LÈVE désormais quand l'objectif n'a pas pu être écrit. Sans ce
  // contrôle, la route répondait l'objectif comme s'il était enregistré, l'écran
  // l'affichait, et il avait disparu au rechargement suivant.
  let data;
  try {
    data = await setRaceObjective(admin, user.id, { race, distanceKm, raceDate, targetSeconds, heureDepart, officielle });
  } catch (e) {
    await journaliserEchec(admin, { source: "objectif", userId: user.id, url: "/api/objective", message: `Objectif non enregistré : ${causeStable(e)}` });
    return NextResponse.json({ error: "Objectif non enregistré. Réessaie dans un instant.", code: "enregistrement" }, { status: 500 });
  }

  // Alerte e-mail au coach (best-effort) — même pattern que /api/feedback.
  const RESEND_API_KEY = process.env.RESEND_API_KEY;
  const COACH_EMAIL = emailEditeur();
  // Sans destinataire exploitable, on n'envoie PAS plutôt que d'écrire au mauvais.
  if (RESEND_API_KEY && COACH_EMAIL) {
    try {
      const { data: prof } = await admin.from("profiles").select("full_name, email").eq("id", user.id).single();
      const name = (prof?.full_name as string) || (prof?.email as string) || "Un client";
      const dateFr = new Date(raceDate + "T00:00:00").toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
      const jStr = (() => { const j = Math.ceil((new Date(raceDate + "T00:00:00").getTime() - Date.now()) / 86400000); return j >= 0 ? `J-${j}` : "passée"; })();
      await envoyerEmail("objectif", {
          to: [COACH_EMAIL],
          reply_to: (prof?.email as string) || undefined,
          subject: `🎯 Objectif de ${name} : ${race} (${data.targetTime})`,
          text: `${name} vient de définir son objectif de course :\n\n• ${officielle ? "Course" : "Défi personnel (pas une course officielle)"} : ${race}\n• Distance : ${distanceKm} km\n• Date : ${dateFr} (${jStr})\n• Temps visé : ${data.targetTime}\n• Allure cible : ${data.targetPace}\n\n→ L'IA coach adapte déjà ses séances (forme, sommeil, historique, niveau) vers cet objectif.`,
        }, { userId: user.id, url: "/api/objective" });
    } catch { /* e-mail best-effort : l'objectif est déjà enregistré ; l'échec d'envoi est journalisé */ }
  }

  // ── AVERTISSEMENT D'ÂGE, AU MOMENT OÙ IL COMPTE ─────────────────────────────
  // Le calendrier l'affiche déjà, mais trois jours plus tard. L'instant utile est
  // CELUI-CI : l'athlète vient de choisir sa course, il peut encore en changer.
  // On n'a JAMAIS bloqué l'enregistrement — l'objectif est déjà écrit ci-dessus,
  // c'est le sien. On informe, on ne décide pas à sa place.
  const alerteAge = await (async () => {
    try {
      const { data: prof } = await sb.from("profiles").select("age, preferred_language").eq("id", user.id).maybeSingle();
      const p = prof as { age?: number | null; preferred_language?: string | null } | null;
      const age = p?.age ?? null;
      const { avertissementsAge } = await import("@/lib/coach/ageDistance");
      // La langue de l'athlète : citer un règlement FRANÇAIS, en français, à un athlète
      // allemand ne l'informe de rien. Les versions étrangères précisent d'ailleurs que
      // la limite vaut « en France » et invitent à vérifier le règlement local.
      const langues = ["fr", "en", "de", "es", "pt"] as const;
      const lang = langues.includes((p?.preferred_language ?? "") as typeof langues[number])
        ? (p!.preferred_language as typeof langues[number]) : "fr";
      return avertissementsAge({
        age, distanceKm, lang,
        trail: /trail|utmb|ultra|vertical|\bkv\b|montagne/i.test(race) || distanceKm > 45,
      // Le règlement fédéral encadre l'inscription aux épreuves : un défi couru seul n'en a
      // pas. L'avis médical, lui, reste.
      }).filter((a) => officielle || a.niveau !== "reglement");
    } catch { return []; }
  })();

  // ── VERDICT DE RÉALISME, AU MÊME INSTANT ────────────────────────────────────
  // Cyprien, 21/09/2026 : « quand la personne met pour la première fois son objectif,
  // annonce-lui si ça va ou pas ». Le chrono hors de portée et la sortie longue
  // impossible d'ici la course n'étaient dits que dans le calendrier, plus tard. On
  // rebâtit le contexte coach (il relit l'objectif qu'on vient d'écrire) et on renvoie
  // ses avertissements SANS ceux de l'âge, déjà renvoyés structurés ci-dessus.
  // Best-effort : si le contexte échoue, l'objectif est enregistré quand même et la
  // carte ne dit simplement rien du réalisme (verdict null, pas « tout va bien »).
  const realisme = await (async (): Promise<{ avertissements: string[]; ok: boolean | null } | null> => {
    try {
      const { buildAthleteContext } = await import("@/lib/ai/coachContext");
      const ctx = await buildAthleteContext(admin, user.id);
      const textesAge = new Set((alerteAge ?? []).map((a) => a.texte));
      const autres = ctx.objectiveWarnings.filter((w) => ![...textesAge].some((tA) => w.startsWith(tA)));
      // Sous cadre de santé (lib/coach/cadreSante), le chrono n'est pas jugé : verdict null, pas « objectif cohérent,
      // rien à signaler » sur un chrono jamais évalué (relecteurs, 20/11/2026).
      return { avertissements: autres, ok: ctx.cadreSante ? null : ctx.objectiveWarnings.length === 0 };
    } catch { return null; }
  })();

  return NextResponse.json({
    ok: true, objective: data, avertissementsAge: alerteAge ?? [],
    avertissementsRealisme: realisme?.avertissements ?? [],
    verdictOk: realisme ? realisme.ok : null,
  });
}
