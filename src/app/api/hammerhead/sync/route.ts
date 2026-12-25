export const dynamic = "force-dynamic";
export const maxDuration = 60;
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { configurationHammerhead } from "@/lib/hammerhead/oauth";
import { ESPACE_MANUEL_MS, lireLiaison, recalerApresHammerhead, recevable, synchroniserHammerhead } from "@/lib/hammerhead/synchro";
import { journaliserEchecUneFois } from "@/lib/journal/echecServeur";

/**
 * POST /api/hammerhead/sync : le bouton « Lire mes sorties ». `etat` : ok | espace | aRelier | pause (accord santé absent,
 * ou intervals.icu relié) | nonReliee. Une panne passagère répond 503.
 */
export async function POST() {
  const debut = Date.now();
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "non_authentifie" }, { status: 401 });
  const conf = configurationHammerhead();
  if (!conf) return NextResponse.json({ etat: "nonReliee", fresh: 0 });
  const admin = createAdminClient();
  const l = await lireLiaison(admin, user.id);
  if (l.etat === "illisible") {
    await journaliserEchecUneFois(admin, { source: "hammerhead", userId: user.id, url: "/api/hammerhead/sync", message: `Liaison Hammerhead illisible : ${l.cause}` });
    return NextResponse.json({ error: "liaison_illisible" }, { status: 503 });
  }
  if (l.etat !== "reliee") return NextResponse.json({ etat: "nonReliee", fresh: 0 });
  const droit = await recevable(admin, user.id);
  if (droit === "panne") return NextResponse.json({ error: "compte_illisible" }, { status: 503 });
  if (droit === "non") return NextResponse.json({ etat: "pause", fresh: 0 });
  // Refaire le plan prend plusieurs secondes : plus aucun fichier n'est commencé après 35 s.
  const r = await synchroniserHammerhead(admin, conf, l.liaison, { espaceMs: ESPACE_MANUEL_MS, jusquA: debut + 35_000 });
  await recalerApresHammerhead(admin, user.id);
  if (r.etat === "indisponible" && !r.fresh) return NextResponse.json({ error: "hammerhead_indisponible" }, { status: 503 });
  return NextResponse.json({ ...r, etat: r.etat === "indisponible" ? "ok" : r.etat });
}
