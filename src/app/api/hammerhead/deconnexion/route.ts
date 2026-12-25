export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { journaliserEchec } from "@/lib/journal/echecServeur";
import { configurationHammerhead } from "@/lib/hammerhead/oauth";
import { rendreAccesHammerhead } from "@/lib/hammerhead/retrait";
import { lireLiaison } from "@/lib/hammerhead/synchro";

/** POST /api/hammerhead/deconnexion : Hammerhead d'abord, notre ligne ensuite. Injoignable : on garde tout, et on le dit. */
export async function POST() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "non_authentifie" }, { status: 401 });
  const admin = createAdminClient();
  const journal = (message: string) => journaliserEchec(admin, { source: "hammerhead", userId: user.id, url: "/api/hammerhead/deconnexion", message });
  const l = await lireLiaison(admin, user.id);
  if (l.etat === "illisible") { await journal(`Liaison Hammerhead illisible : ${l.cause}`); return NextResponse.json({ error: "liaison_illisible" }, { status: 503 }); }
  if (l.etat !== "reliee") return NextResponse.json({ ok: true });
  const r = await rendreAccesHammerhead(admin, configurationHammerhead(), l.liaison);
  if (r.etat === "aReessayer") return NextResponse.json({ error: "hammerhead_indisponible" }, { status: 503 });
  if (r.etat === "aLaMain") await journal(`Retrait demandé, Hammerhead répond ${r.status} : jetons effacés, accès à retirer à la main`);
  const { error } = await admin.from("hammerhead_liaisons").delete().eq("user_id", user.id);
  if (error) {
    await journal(`Accès Hammerhead retiré mais ligne non effacée : ${error.code ?? "?"} ${error.message}`);
    return NextResponse.json({ error: "effacement_impossible" }, { status: 500 });
  }
  return NextResponse.json({ ok: true, aVerifier: r.etat === "aLaMain" });
}
