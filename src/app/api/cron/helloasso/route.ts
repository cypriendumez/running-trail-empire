export const dynamic = "force-dynamic";
export const maxDuration = 60;
import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { jourFrance } from "@/lib/races/jourFrance";
import { synchroniserHelloAsso } from "@/lib/races/helloassoConnexions";

/**
 * SYNCHRONISATION HELLOASSO (30/11/2026) — connexions ACTIVES seulement (validées par Cyprien).
 *
 * ⚠️ PAS ENCORE BRANCHÉE. Pour l'activer : un workflow GitHub Actions quotidien (modèle :
 * `.github/workflows/courses-rafraichissement.yml`) qui appelle
 *   curl -fsS -H "Authorization: Bearer $CRON_SECRET" https://pacevo.fr/api/cron/helloasso
 * (vercel.json est déjà à sa limite Hobby d'un cron par jour par tâche ; ne pas y toucher sans décision).
 * Réponse 200 même si une association refuse durablement (la connexion est mise de côté, journalisée) ;
 * 500 seulement si la table est illisible.
 */
export async function GET(req: Request) {
  const attendu = process.env.CRON_SECRET;
  if (!attendu || req.headers.get("authorization") !== `Bearer ${attendu}`) {
    return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
  }
  const r = await synchroniserHelloAsso(createAdminClient(), jourFrance(), new Date().toISOString());
  if (r.change) revalidateTag("catalogue", "max");
  if (r.erreur) return NextResponse.json({ ok: false, error: r.erreur }, { status: 500 });
  return NextResponse.json({ ok: r.ok, connexions: r.connexions, bilans: r.bilans });
}
