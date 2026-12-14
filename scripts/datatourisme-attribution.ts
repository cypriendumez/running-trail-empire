/**
 * RATTRAPAGE DE LA MENTION DATATOURISME (29/11/2026, verdict @Trésorier).
 *
 * Les courses importées de DATAtourisme, et celles dont la DATE en vient, citaient seulement
 * « DATAtourisme ». La Licence Ouverte et les CGU DATAtourisme (art. 65) exigent le créateur
 * de chaque fiche (l'office de tourisme) et sa date de mise à jour. Ce script les retrouve dans
 * le fichier du jour : par l'identifiant DATAtourisme pour les lignes importées (`source_id`
 * « dt:<uri>:<km> »), par la règle de `manifestationRetrouvee` ET la même date pour les autres.
 * À blanc par défaut ; `--ecrire` écrit (colonnes de la migration 046).
 *
 *   npx tsx --env-file=.env.local scripts/datatourisme-attribution.ts fma.csv [--ecrire]
 */
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { lireCsv, manifestationsDatees, manifestationRetrouvee, dateMaj } from "../src/lib/races/datatourisme";
import { seuil, arreterSiDepasse } from "./garde-fous";

const ECRIRE = process.argv.includes("--ecrire");
const MAX = seuil(process.argv, "--max", 800);
const [fichier] = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
const aujourdhui = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date());
const dans13Mois = new Date(Date.now() + 396 * 864e5).toISOString().slice(0, 10);

(async () => {
  const L = lireCsv(readFileSync(fichier, "utf8"));
  const tete = L[0];
  const rows = L.slice(1).map((l) => Object.fromEntries(tete.map((c, i) => [c, l[i] ?? ""])));
  const parUri = new Map(rows.map((r) => [String(r.URI_ID_du_POI ?? ""), { createur: String(r.Createur_de_la_donnee ?? "").trim(), maj: dateMaj(r.Date_de_mise_a_jour) }]));
  const parCommune = manifestationsDatees(rows, aujourdhui, dans13Mois);
  const courses: { id: string; name: string; city: string | null; date: string; organization: string | null; source_id: string | null }[] = [];
  for (let p = 0; ; p++) {
    const { data, error } = await sb.from("races").select("id,name,city,date,organization,source_id").order("id").range(p * 1000, p * 1000 + 999);
    if (error) throw new Error(error.message);
    courses.push(...((data ?? []) as typeof courses)); if (!data || data.length < 1000) break;
  }
  const majs: { id: string; source_createur: string; source_date_maj: string | null; quoi: string }[] = [];
  for (const c of courses) {
    if (c.organization === "DATAtourisme") {
      const uri = String(c.source_id ?? "").replace(/^dt:/, "").replace(/:[\d.]+$/, "");
      const a = parUri.get(uri);
      if (a?.createur) majs.push({ id: c.id, source_createur: a.createur, source_date_maj: a.maj, quoi: `importée — ${c.name}` });
      continue;
    }
    if (c.organization === "finishers.com" || c.date.startsWith("2099")) continue;
    const m = manifestationRetrouvee(c, parCommune);
    if (m && m.date === c.date && m.createur) majs.push({ id: c.id, source_createur: m.createur, source_date_maj: m.maj ?? null, quoi: `date reprise — ${c.name} (${c.date})` });
  }
  const importees = courses.filter((c) => c.organization === "DATAtourisme").length;
  console.log(JSON.stringify({ lignesDATAtourisme: importees, mentionsRetrouvees: majs.length }));
  for (const x of majs.slice(0, 20)) console.log(`  ${x.quoi} → ${x.source_createur}, ${x.source_date_maj ?? "date inconnue"}`);
  if (!ECRIRE) { console.log("(à blanc — rien écrit)"); return; }
  // Sans les colonnes (migration 046), rien à écrire : on le DIT, sans faire rougir la tâche.
  // Toute autre erreur (réseau, droits) reste un échec visible (code 1).
  const sonde = await sb.from("races").select("source_createur, source_date_maj").limit(1);
  if (sonde.error?.code === "42703") { console.log(`::warning::DATAtourisme : mention non écrite, migration 046 à exécuter (${sonde.error.message}).`); return; }
  if (sonde.error) throw new Error(sonde.error.message);
  // Seulement ce qui CHANGE (relecture du 29/11/2026) : le seuil compte des changements, pas un
  // total qui grossit chaque semaine ; et une date inconnue n'écrase jamais une date connue.
  const actuel = new Map<string, { c: string | null; d: string | null }>();
  for (let p = 0; ; p++) {
    const { data, error } = await sb.from("races").select("id,source_createur,source_date_maj").order("id").range(p * 1000, p * 1000 + 999);
    if (error) throw new Error(error.message);
    for (const r of data ?? []) actuel.set(String(r.id), { c: r.source_createur ?? null, d: r.source_date_maj ?? null });
    if (!data || data.length < 1000) break;
  }
  const aEcrire = majs.filter((x) => { const a = actuel.get(x.id); return !a || a.c !== x.source_createur || (x.source_date_maj != null && a.d !== x.source_date_maj); })
    .map((x) => ({ ...x, source_date_maj: x.source_date_maj ?? actuel.get(x.id)?.d ?? null }));
  console.log(`mentions à changer : ${aEcrire.length} (sur ${majs.length} retrouvées)`);
  arreterSiDepasse([{ quoi: "mentions à écrire", n: aEcrire.length, max: MAX }]);
  let ko = 0;
  for (const x of aEcrire) {
    const r = await sb.from("races").update({ source_createur: x.source_createur, source_date_maj: x.source_date_maj }).eq("id", x.id);
    if (r.error) { ko++; if (ko < 4) console.error(r.error.message); }
  }
  console.log(`mentions écrites : ${aEcrire.length - ko}, erreurs : ${ko}`);
  if (ko) process.exit(1);
})().catch((e) => { console.error(e?.message ?? e); process.exit(1); });
