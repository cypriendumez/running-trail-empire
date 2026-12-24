export const dynamic = "force-dynamic";
export const maxDuration = 60;
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { identifiantsDe } from "@/lib/intervals/identifiants";
import { replanIfFresh } from "@/lib/intervals/syncAndCoach";
import { estErreurTransitoire } from "@/lib/cron/transitoire";
import { journaliserEchecUneFois } from "@/lib/journal/echecServeur";
import { aConsenti } from "@/lib/auth/consentement";
import { ESPACE_AUTO_MS, ESPACE_MANUEL_MS, lireLiaison, synchroniserPolar } from "@/lib/polar/synchro";

/**
 * POST /api/polar/sync[?auto=1]
 * Lit les séances Polar du coureur connecté et les range ; une séance inédite fait replanifier le
 * coach (même garde de 10 minutes que pour intervals.icu, `replanIfFresh`).
 *
 * `auto=1` : le passage du navigateur, espacé de 15 minutes (limites de Polar) ; le bouton, d'une minute.
 * Réponses : `etat` = "ok" | "espace" | "pause" (relié à intervals.icu) | "aRelier" (le jeton n'est
 * plus valable : 401) | "consentement" (accords Polar Flow à accepter : 403) | "nonReliee". Une panne passagère répond 503.
 */
export async function POST(req: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "non_authentifie" }, { status: 401 });
  // Données de santé (FC) : jamais sans l'accord en vigueur, même depuis un onglet resté ouvert.
  if (!aConsenti(user.app_metadata)) return NextResponse.json({ error: "accord_sante_requis" }, { status: 403 });

  const admin = createAdminClient();
  const l = await lireLiaison(admin, user.id);
  if (l.etat === "illisible") {
    await journaliserEchecUneFois(admin, { source: "polar-sync", userId: user.id, message: `Liaison Polar illisible : ${l.cause}` });
    return NextResponse.json({ error: "liaison_illisible" }, { status: 503 });
  }
  if (l.etat !== "reliee") return NextResponse.json({ etat: "nonReliee", fresh: 0 });

  // Une seule source par coureur : relié à intervals.icu, ses séances Polar arrivent déjà par là.
  const { data: profil, error: eProfil } = await supabase.from("profiles").select("intervals_athlete_id, intervals_api_key").eq("id", user.id).single();
  if (eProfil) return NextResponse.json({ error: "profil_illisible" }, { status: 503 });
  if (identifiantsDe(profil)) return NextResponse.json({ etat: "pause", fresh: 0 });

  const auto = new URL(req.url).searchParams.get("auto") === "1";
  const r = await synchroniserPolar(admin, l.liaison, { espaceMs: auto ? ESPACE_AUTO_MS : ESPACE_MANUEL_MS });
  if (r.espace) return NextResponse.json({ etat: "espace", fresh: 0 });
  if (r.error) {
    // 401 : le jeton n'est plus valable, il faut relier à nouveau. 403 : Polar attend que le coureur
    // accepte ses accords dans Polar Flow (documentation) ; relier n'y changerait rien.
    if (r.status === 401 || r.status === 403) {
      await journaliserEchecUneFois(admin, { source: "polar-sync", userId: user.id, message: `Polar refuse l'accès (HTTP ${r.status})` });
      return NextResponse.json({ etat: r.status === 401 ? "aRelier" : "consentement", fresh: 0 });
    }
    if (!estErreurTransitoire(r.error, r.status ?? null)) {
      await journaliserEchecUneFois(admin, { source: "polar-sync", userId: user.id, message: `Lecture des séances Polar en échec : ${r.error}` });
    }
    return NextResponse.json({ error: "polar_indisponible" }, { status: 503 });
  }

  const suite = r.fresh > 0 ? await replanIfFresh(admin, { userId: user.id, fresh: r.fresh }) : { replanned: false };
  return NextResponse.json({ etat: "ok", fresh: r.fresh, recues: r.recues, ecartees: r.ecartees, refus: r.refus, dejaLa: r.dejaLa, replanifie: suite.replanned });
}
