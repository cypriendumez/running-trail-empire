export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { journaliserEchec } from "@/lib/journal/echecServeur";
import { configurationWahoo } from "@/lib/wahoo/oauth";
import { rendreAccesWahoo } from "@/lib/wahoo/retrait";
import { lireLiaison } from "@/lib/wahoo/synchro";
import { finirEffacement } from "@/lib/wahoo/effacement";

/** POST /api/wahoo/deconnexion : Wahoo d'abord, puis TOUT ce qui en vient (son contrat l'exige). Wahoo injoignable : on garde tout, et on le dit. */
export async function POST() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "non_authentifie" }, { status: 401 });
  const admin = createAdminClient();
  const journal = (message: string) => journaliserEchec(admin, { source: "wahoo", userId: user.id, url: "/api/wahoo/deconnexion", message });
  const l = await lireLiaison(admin, user.id);
  if (l.etat === "illisible") { await journal(`Liaison Wahoo illisible : ${l.cause}`); return NextResponse.json({ error: "liaison_illisible" }, { status: 503 }); }
  if (l.etat !== "reliee") return NextResponse.json({ ok: true });
  const r = await rendreAccesWahoo(admin, configurationWahoo(), l.liaison);
  if (r.etat === "aReessayer") return NextResponse.json({ error: "wahoo_indisponible" }, { status: 503 });
  if (r.etat === "aLaMain") await journal(`Retrait demandé, Wahoo répond ${r.status} : jetons effacés, accès à retirer à la main`);
  // Arrêté en route, il est journalisé et le passage périodique le finit : l'écran le dit.
  const efface = await finirEffacement(admin, user.id);
  // Pas même noté, rien ne le finirait : on ne promet pas une suite automatique. Réessayer reprend ici.
  if (!efface) { const reste = await lireLiaison(admin, user.id); if (reste.etat !== "aucune") return NextResponse.json({ error: "effacement_non_note" }, { status: 500 }); }
  return NextResponse.json({ ok: true, aVerifier: r.etat === "aLaMain", enCours: !efface });
}
