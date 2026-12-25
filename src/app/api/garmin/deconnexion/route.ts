export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { journaliserEchec } from "@/lib/journal/echecServeur";
import { configurationGarmin } from "@/lib/garmin/oauth";
import { lireLiaison } from "@/lib/garmin/liaison";
import { rendreAccesGarmin } from "@/lib/garmin/retrait";

/** POST /api/garmin/deconnexion : Garmin d'abord, notre ligne ensuite. Garmin injoignable : on garde tout, et on le dit. */
export async function POST() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "non_authentifie" }, { status: 401 });
  const admin = createAdminClient();
  const journal = (message: string) => journaliserEchec(admin, { source: "garmin-oauth", userId: user.id, url: "/api/garmin/deconnexion", message });
  const l = await lireLiaison(admin, user.id);
  if (l.etat === "illisible") {
    await journal(`Liaison Garmin illisible : ${l.cause}`);
    return NextResponse.json({ error: "liaison_illisible" }, { status: 503 });
  }
  if (l.etat !== "reliee") return NextResponse.json({ ok: true });
  const r = await rendreAccesGarmin(admin, configurationGarmin(), l.liaison);
  if (r.etat === "aReessayer") return NextResponse.json({ error: "garmin_indisponible" }, { status: 503 });
  if (r.etat === "aLaMain") await journal(`Retrait demandé, Garmin répond ${r.status} : jetons effacés, accès à retirer à la main`);
  const { error } = await admin.from("garmin_liaisons").delete().eq("user_id", user.id);
  if (error) {
    await journal(`Accès Garmin retiré mais ligne non effacée : ${error.code ?? "?"} ${error.message}`);
    return NextResponse.json({ error: "effacement_impossible" }, { status: 500 });
  }
  return NextResponse.json({ ok: true, aVerifier: r.etat === "aLaMain" || r.reste === true });
}
