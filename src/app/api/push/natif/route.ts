export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { journaliserEchec } from "@/lib/journal/echecServeur";

/**
 * LE JETON D'APPAREIL DE L'APPLI IPHONE — 03/12/2026 (voir `src/lib/push/natif.ts`).
 *
 * POST { jeton } : rattache ce téléphone à l'athlète CONNECTÉ (lu dans la session, jamais dans
 * le corps : sinon on pourrait inscrire le téléphone de quelqu'un d'autre). Un même jeton ne
 * sert qu'un compte : s'il revient d'un autre compte (déconnexion puis connexion sur le même
 * téléphone), la ligne passe au nouveau.
 * DELETE { jeton } : retire ce téléphone (déconnexion), seulement pour le compte connecté.
 *
 * ⚠️ La table `push_natifs` se crée à la main (supabase/migrations/050_push_natifs.sql) : tant
 * qu'elle manque, l'écriture échoue, l'échec est journalisé et la page dit « erreur ».
 */

// Un jeton d'Apple est une suite d'octets écrite en hexadécimal (64 caractères aujourd'hui ;
// Apple prévient que la longueur peut changer).
const FORME_JETON = /^[0-9a-f]{64,200}$/;

async function lire(req: Request): Promise<string | null> {
  const corps = (await req.json().catch(() => null)) as { jeton?: unknown } | null;
  const jeton = typeof corps?.jeton === "string" ? corps.jeton.trim().toLowerCase() : "";
  return FORME_JETON.test(jeton) ? jeton : null;
}

export async function POST(req: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ ok: false }, { status: 401 });
  const jeton = await lire(req);
  if (!jeton) return NextResponse.json({ ok: false, error: "jeton_invalide" }, { status: 400 });

  const admin = createAdminClient();
  const { error } = await admin.from("push_natifs").upsert({
    user_id: user.id,
    jeton,
    plateforme: "ios",
    user_agent: (req.headers.get("user-agent") || "").slice(0, 300),
    vu_le: new Date().toISOString(),
  }, { onConflict: "jeton" });
  if (error) {
    await journaliserEchec(admin, { source: "push_natif", userId: user.id, message: `Jeton non enregistré : ${error.message}` });
    return NextResponse.json({ ok: false, error: "enregistrement_impossible" }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ ok: false }, { status: 401 });
  const jeton = await lire(req);
  if (!jeton) return NextResponse.json({ ok: false, error: "jeton_invalide" }, { status: 400 });

  const admin = createAdminClient();
  const { error } = await admin.from("push_natifs").delete().eq("jeton", jeton).eq("user_id", user.id);
  if (error) {
    await journaliserEchec(admin, { source: "push_natif", userId: user.id, message: `Jeton non retiré : ${error.message}` });
    return NextResponse.json({ ok: false, error: "retrait_impossible" }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
