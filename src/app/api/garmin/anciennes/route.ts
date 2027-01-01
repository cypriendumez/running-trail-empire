export const dynamic = "force-dynamic";
export const maxDuration = 60;
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { aConsenti } from "@/lib/auth/consentement";
import { autoriserPartage } from "@/lib/auth/limiteur";
import { replanifierApresAction } from "@/lib/coach/replanifierApresAction";
import { lireCsvGarmin, TAILLE_MAX_CSV } from "@/lib/garmin/csv";
import { importerCsv } from "@/lib/garmin/importCsv";
import { fuseauDuCoureur } from "@/lib/time/fuseauCoureur";
import { aujourdhui } from "@/lib/time/fuseau";

/**
 * POST /api/garmin/anciennes { csv, miles } : ajoute les anciennes courses du fichier exporté de Garmin Connect, puis refait
 * le plan. `error` est un code, traduit par l'écran. Le fichier n'est ni gardé ni journalisé.
 */
export async function POST(req: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "session" }, { status: 401 });
  // Une séance porte une fréquence cardiaque : jamais sans l'accord santé en vigueur.
  if (!aConsenti(user.app_metadata)) return NextResponse.json({ error: "accord" }, { status: 403 });
  if (Number(req.headers.get("content-length") ?? 0) > 2 * TAILLE_MAX_CSV) return NextResponse.json({ error: "taille" }, { status: 413 });
  const corps = (await req.json().catch(() => null)) as { csv?: unknown; miles?: unknown } | null;
  if (typeof corps?.csv !== "string") return NextResponse.json({ error: "format" }, { status: 400 });
  if (corps.csv.length > TAILLE_MAX_CSV) return NextResponse.json({ error: "taille" }, { status: 413 });

  const admin = createAdminClient();
  // Chaque envoi lit jusqu'à 1 100 courses et refait le plan : dix par quart d'heure suffisent à qui se trompe de fichier.
  if (!(await autoriserPartage(admin, `garmin-csv:${user.id}`, 10, 15 * 60_000))) return NextResponse.json({ error: "serveur" }, { status: 429 });
  const lu = lireCsvGarmin(corps.csv, { aujourdhui: aujourdhui(await fuseauDuCoureur(admin, user.id)), miles: corps.miles === true });
  if (!lu.ok) return NextResponse.json({ error: lu.cause }, { status: 400 });
  if (!lu.courses.length) return NextResponse.json({ error: "aucune" }, { status: 400 });

  const r = await importerCsv(admin, user.id, lu.courses);
  if (r.erreur || (r.refus > 0 && r.ajoutees + r.corrigees === 0)) return NextResponse.json({ error: "serveur" }, { status: 503 });
  // Même quand tout était déjà là : un premier envoi coupé après l'écriture laisserait sinon l'ancien plan.
  const plan = await replanifierApresAction(admin, { userId: user.id, source: "garmin-csv", url: "/api/garmin/anciennes", apres: "un import de courses Garmin", notify: false });
  return NextResponse.json({ ajoutees: r.ajoutees, corrigees: r.corrigees, dejaLa: r.dejaLa, refus: r.refus, plan: plan.processed === true });
}
