/**
 * IMPORT DES COURSES TOP CHRONO (accord du 06/12/2026) — données et provenance dans topchrono-courses.ts.
 *
 * À blanc par défaut ; `--ecrire` insère. Idempotent : une ligne dont le `source_id` est déjà en base
 * n'est jamais réinsérée. Une course déjà au catalogue sous une autre source (même jour, même ville,
 * même distance) est signalée et sautée : on ne crée pas de doublon.
 *
 *   npx tsx --env-file=.env.local scripts/topchrono-importer.ts [--ecrire]
 */
import { createClient } from "@supabase/supabase-js";
import { COURSES_TOPCHRONO, ligneRace } from "./topchrono-courses";
import { arreterSiDepasse } from "./garde-fous";

const ECRIRE = process.argv.includes("--ecrire");
const RELEVE = "2026-12-06";
const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
const aujourdhui = new Intl.DateTimeFormat("en-CA", { timeZone: "Indian/Reunion" }).format(new Date());

async function main() {
  const maintenant = new Date().toISOString();
  const lignes = COURSES_TOPCHRONO.map((c) => ligneRace(c, RELEVE, maintenant)).filter((l) => l.date >= aujourdhui);

  const { data: existantes, error } = await sb.from("races")
    .select("id, name, date, city, distance_km, source_id").eq("department", "La Réunion").gte("date", aujourdhui);
  if (error) { console.error(`lecture : ${error.message}`); process.exit(1); }

  const aInserer: typeof lignes = [];
  for (const l of lignes) {
    if ((existantes ?? []).some((r) => r.source_id === l.source_id)) { console.log(`  déjà importée : ${l.name}`); continue; }
    const double = (existantes ?? []).find((r) => r.date === l.date && r.city === l.city && Math.abs(Number(r.distance_km) - l.distance_km) < 0.5);
    if (double) { console.log(`  DOUBLON sauté : ${l.name} = « ${double.name} » (${double.source_id ?? "sans source"})`); continue; }
    aInserer.push(l);
    console.log(`  + ${l.date} ${l.heure_depart ?? "--:--"} ${l.name} — ${l.city}, ${l.distance_km} km${l.elevation_gain_m ? `, ${l.elevation_gain_m} m D+` : ""} [${l.type}]`);
  }
  console.log(`${aInserer.length} ligne(s) à insérer sur ${COURSES_TOPCHRONO.length} relevées.`);
  if (!ECRIRE) { console.log("(à blanc — rien écrit)"); return; }
  arreterSiDepasse([{ quoi: "lignes à insérer", n: aInserer.length, max: COURSES_TOPCHRONO.length }]);
  if (!aInserer.length) { console.log("rien de nouveau"); return; }
  const { data, error: e2 } = await sb.from("races").insert(aInserer).select("id, name");
  if (e2) { console.error(`insertion : ${e2.message}`); process.exit(1); }
  console.log(`insérées : ${data?.length ?? 0}`);
  for (const r of data ?? []) console.log(`  ${r.id} ${r.name}`);
}
main().catch((e) => { console.error(e); process.exit(1); });
