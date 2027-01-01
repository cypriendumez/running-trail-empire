export const dynamic = "force-dynamic";
export const maxDuration = 300; // première liaison : jusqu'à 300 séances écrites une par une
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { aConsenti } from "@/lib/auth/consentement";
import { autoriserPartage } from "@/lib/auth/limiteur";
import { estErreurTransitoire } from "@/lib/cron/transitoire";
import { causeStable, journaliserEchecUneFois } from "@/lib/journal/echecServeur";
import { identifiantsDe } from "@/lib/intervals/identifiants";
import { replanIfFresh } from "@/lib/intervals/syncAndCoach";
import { rangerSante } from "@/lib/appleSante/ranger";
import { MAX_SEANCES } from "@/lib/appleSante/seances";

/**
 * POST /api/apple-sante/seances { seances, compte } : range les séances lues dans Apple Santé par l'appli iPhone.
 *
 * `compte` : le compte Pacevo pour lequel CE téléphone a été relié. Un autre compte ouvert sur le même iPhone
 * ne doit jamais recevoir les séances de son propriétaire : `etat: "autreCompte"`, rien n'est écrit.
 */
export async function POST(req: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "non_authentifie" }, { status: 401 });
  // Données de santé (FC) : jamais sans l'accord en vigueur.
  if (!aConsenti(user.app_metadata)) return NextResponse.json({ error: "accord_sante_requis" }, { status: 403 });
  const corps = (await req.json().catch(() => null)) as { seances?: unknown; compte?: unknown } | null;
  if (!Array.isArray(corps?.seances) || corps.seances.length > MAX_SEANCES) return NextResponse.json({ error: "format" }, { status: 400 });
  if (corps.compte !== user.id) return NextResponse.json({ etat: "autreCompte", fresh: 0 });

  const admin = createAdminClient();
  // Un refus durable se journalise ; une panne passagère, non : le passage suivant reprend.
  const echec = async (quoi: string, e: { message: string; code?: string }, statut: number | null) => {
    if (!estErreurTransitoire(e, statut)) await journaliserEchecUneFois(admin, { source: "apple-sante", userId: user.id, url: "/api/apple-sante/seances", message: `${quoi} : ${e.code ?? "?"} ${causeStable(e)}` });
    return NextResponse.json({ error: "indisponible" }, { status: 503 });
  };

  // Une seule source : relié à intervals.icu, ses séances arrivent déjà par là.
  const { data: profil, error: eProfil, status: sProfil } = await supabase.from("profiles").select("intervals_athlete_id, intervals_api_key").eq("id", user.id).single();
  if (eProfil) return echec("Profil illisible", eProfil, sProfil);
  if (identifiantsDe(profil)) return NextResponse.json({ etat: "pause", fresh: 0 });

  if (!(await autoriserPartage(admin, `apple-sante:${user.id}`, 20, 15 * 60_000))) return NextResponse.json({ error: "trop" }, { status: 429 });

  const r = await rangerSante(admin, user.id, corps.seances);
  if (r.echec) return echec(r.echec.quoi, r.echec.erreur, r.echec.statut);
  if (r.fresh > 0) await replanIfFresh(admin, { userId: user.id, fresh: r.fresh });
  return NextResponse.json({ etat: "ok", fresh: r.fresh, refus: r.refus, illisibles: r.illisibles });
}
