export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { journaliserEchec, causeStable } from "@/lib/journal/echecServeur";

/**
 * ENREGISTRE L'ABONNEMENT PUSH DU NAVIGATEUR POUR L'ATHLÈTE CONNECTÉ.
 *
 * ⚠️ AUTHENTIFIÉE, ET C'EST INDISPENSABLE : un abonnement push est lié à une personne — s'en
 * remettre à un identifiant fourni par le client permettrait d'inscrire l'appareil de
 * quelqu'un d'autre. On lit donc l'utilisateur de la SESSION, jamais du corps.
 *
 * L'`endpoint` est unique par appareil : on fait un upsert dessus (réabonnement = même ligne
 * mise à jour, pas de doublon).
 */
export async function POST(req: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ ok: false }, { status: 401 });

  const sub = (await req.json().catch(() => null)) as
    { endpoint?: string; keys?: { p256dh?: string; auth?: string } } | null;
  if (!sub?.endpoint || !sub.keys?.p256dh || !sub.keys?.auth) {
    return NextResponse.json({ ok: false, error: "abonnement_invalide" }, { status: 400 });
  }

  const admin = createAdminClient();
  const { error } = await admin.from("push_subscriptions").upsert({
    user_id: user.id,
    endpoint: sub.endpoint,
    p256dh: sub.keys.p256dh,
    auth: sub.keys.auth,
    user_agent: (req.headers.get("user-agent") || "").slice(0, 300),
  }, { onConflict: "endpoint" });

  // ⚠️ JAMAIS `error.message` À L'ÉCRAN (16/12/2026) : le texte de Postgres part dans error_logs.
  if (error) {
    await journaliserEchec(admin, { source: "push", userId: user.id, url: "/api/push/subscribe", message: `Abonnement push non enregistré : ${causeStable(error)}` });
    return NextResponse.json({ ok: false, error: "Abonnement aux notifications impossible. Réessaie dans un instant.", code: "enregistrement" }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
