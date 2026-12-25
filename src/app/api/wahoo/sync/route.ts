export const dynamic = "force-dynamic";
export const maxDuration = 60;
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { configurationWahoo } from "@/lib/wahoo/oauth";
import { ESPACE_MANUEL_MS, lireLiaison, recalerApresWahoo, recevable, synchroniserWahoo } from "@/lib/wahoo/synchro";
import { journaliserEchecUneFois } from "@/lib/journal/echecServeur";

/**
 * POST /api/wahoo/sync : le bouton « Lire mes séances ». `etat` : ok | espace | aRelier | pause (accord santé absent,
 * ou intervals.icu relié) | nonReliee. Une panne passagère répond 503.
 */
export async function POST() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "non_authentifie" }, { status: 401 });
  const conf = configurationWahoo();
  if (!conf) return NextResponse.json({ etat: "nonReliee", fresh: 0 });
  const admin = createAdminClient();
  const l = await lireLiaison(admin, user.id);
  if (l.etat === "illisible") {
    await journaliserEchecUneFois(admin, { source: "wahoo", userId: user.id, url: "/api/wahoo/sync", message: `Liaison Wahoo illisible : ${l.cause}` });
    return NextResponse.json({ error: "liaison_illisible" }, { status: 503 });
  }
  if (l.etat !== "reliee") return NextResponse.json({ etat: "nonReliee", fresh: 0 });
  const droit = await recevable(admin, user.id);
  if (droit === "panne") return NextResponse.json({ error: "compte_illisible" }, { status: 503 });
  if (droit === "non") return NextResponse.json({ etat: "pause", fresh: 0 });
  const r = await synchroniserWahoo(admin, conf, l.liaison, { espaceMs: ESPACE_MANUEL_MS });
  await recalerApresWahoo(admin, user.id);
  if (r.etat === "indisponible" && !r.fresh) return NextResponse.json({ error: "wahoo_indisponible" }, { status: 503 });
  return NextResponse.json({ ...r, etat: r.etat === "indisponible" ? "ok" : r.etat });
}
