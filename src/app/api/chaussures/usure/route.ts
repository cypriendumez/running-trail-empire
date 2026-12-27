export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { autoriserPartage } from "@/lib/auth/limiteur";
import { prevenirUsure } from "@/lib/notify/usureChaussures";

/**
 * POST { id } : le coureur vient de saisir le kilométrage d'une paire au Garage. Le profil écrit
 * directement en base ; cette route relit la paire (la sienne seulement) et envoie, s'il y a lieu,
 * l'e-mail d'usure. La rappeler ne renvoie rien : chaque seuil ne part qu'une fois.
 */
export async function POST(req: Request) {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const corps = (await req.json().catch(() => null)) as { id?: unknown } | null;
  const id = typeof corps?.id === "string" ? corps.id : "";
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) return NextResponse.json({ error: "id requis" }, { status: 400 });
  const admin = createAdminClient();
  if (!(await autoriserPartage(admin, `usure:${user.id}`, 20, 60 * 60_000))) return NextResponse.json({ error: "Trop de demandes" }, { status: 429 });
  const { sent } = await prevenirUsure(admin, { userId: user.id, chaussureId: id, url: "/api/chaussures/usure" });
  return NextResponse.json({ ok: true, sent });
}
