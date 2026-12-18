/**
 * APPLIQUER UN RAPPORT D'AUDIT DES COURSES (29/11/2026).
 *
 * Écrit EXACTEMENT les opérations d'un rapport relu (`scripts/courses-audit-complet.ts`),
 * et rien d'autre. À blanc par défaut ; `--ecrire` écrit.
 *
 * Trois protections, chacune née d'un risque réel :
 * - une ligne n'est modifiée que si ses valeurs AVANT sont encore celles du rapport : la
 *   veille des courses tourne deux fois par jour et peut avoir écrit entre-temps ;
 * - jamais de retrait d'une course mise en favori par un coureur ;
 * - seuils (`scripts/garde-fous.ts`) : au-delà, rien n'est écrit (code 2).
 * Chaque écriture lit le `{ error }` que Supabase RETOURNE (il ne lève rien).
 *
 *   npx tsx --env-file=.env.local scripts/courses-corriger.ts rapport.json [--ecrire]
 *     [--codes geo.etranger,type.distance] [--max-retraits 600] [--max-modifs 3000]
 */
import { readFileSync, writeFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { seuil, arreterSiDepasse } from "./garde-fous";
import type { Operation } from "../src/lib/races/auditCatalogue";

const argv = process.argv.slice(2);
const ECRIRE = argv.includes("--ecrire");
const opt = (n: string) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : undefined; };
const [fichier] = argv.filter((a, i) => !a.startsWith("--") && !argv[i - 1]?.startsWith("--"));
const codes = opt("--codes")?.split(",").map((s) => s.trim()).filter(Boolean);
const MAX_RETRAITS = seuil(process.argv, "--max-retraits", 100);
const MAX_MODIFS = seuil(process.argv, "--max-modifs", 500);
const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false },
  global: { fetch: (u, o) => fetch(u, { ...o, signal: o?.signal ?? AbortSignal.timeout(30_000) }) },
});

/** Les seuls champs qu'un rapport peut modifier. */
export const CHAMPS_PERMIS = new Set(["name", "city", "department", "region", "date", "distance_km", "type", "elevation_gain_m",
  "latitude", "longitude", "site_officiel", "inscription_url", "resultats_url", "parcours_url"]);

/** Deux valeurs « égales » au sens de la base (nombres et textes, null compris). */
const egal = (a: unknown, b: unknown) => a === b || (a != null && b != null && typeof a !== "object" && String(a) === String(b)) || JSON.stringify(a) === JSON.stringify(b);

(async () => {
  const rapport = JSON.parse(readFileSync(fichier, "utf8")) as { operations: Operation[] };
  const ops = rapport.operations.filter((o) => !codes || o.code.split("+").some((c) => codes.includes(c)));
  const ids = ops.map((o) => o.id);

  // État actuel des lignes visées.
  const actuel = new Map<string, Record<string, unknown>>();
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await sb.from("races").select("*").in("id", ids.slice(i, i + 200));
    if (error) throw new Error(`lecture : ${error.message}`);
    for (const r of data ?? []) actuel.set(String(r.id), r);
  }
  const favoris = new Set<string>();
  for (let p = 0; ; p++) {
    const { data, error } = await sb.from("notifications").select("data").eq("type", "race_favori").order("id").range(p * 1000, p * 1000 + 999);
    if (error) throw new Error(`lecture des favoris : ${error.message}`);
    for (const f of data ?? []) { const id = (f.data as { raceId?: string } | null)?.raceId; if (id) favoris.add(id); }
    if (!data || data.length < 1000) break;
  }

  // Une course qui porte le RÉSULTAT d'un coureur (race_results, clé étrangère sans cascade) ne se
  // retire jamais : le lot entier échouerait, et l'historique du coureur perdrait sa course.
  const avecResultats = new Set<string>();
  for (let i = 0; i < ids.length; i += 200) {
    for (const table of ["race_results", "ghost_runner_sessions"]) {
      const { data, error } = await sb.from(table).select("race_id").in("race_id", ids.slice(i, i + 200));
      if (error) throw new Error(`lecture de ${table} : ${error.message}`);
      for (const r of (data ?? []) as { race_id: string | null }[]) if (r.race_id) avecResultats.add(String(r.race_id));
    }
  }

  const retraits: string[] = [], modifs: { id: string; champs: Record<string, unknown>; avant: Record<string, unknown> }[] = [];
  const ecartees: string[] = [];
  for (const o of ops) {
    const r = actuel.get(o.id);
    if (!r) { ecartees.push(`${o.id} : ligne disparue`); continue; }
    if (o.action === "retirer") {
      if (favoris.has(o.id)) { ecartees.push(`${o.id} : en favori, gardée (${o.ligne})`); continue; }
      if (avecResultats.has(o.id)) { ecartees.push(`${o.id} : porte le résultat d'un coureur, gardée (${o.ligne})`); continue; }
      retraits.push(o.id);
    } else {
      // Liste blanche : un fichier de corrections ne touche que les champs du catalogue.
      const horsListe = Object.keys(o.champs).find((k) => !CHAMPS_PERMIS.has(k));
      if (horsListe) { ecartees.push(`${o.id} : champ « ${horsListe} » hors liste blanche`); continue; }
      const change = Object.entries(o.avant).find(([k, v]) => !egal(r[k], v));
      if (change) { ecartees.push(`${o.id} : « ${change[0]} » a changé depuis l'audit (${JSON.stringify(r[change[0]])})`); continue; }
      modifs.push({ id: o.id, champs: o.champs, avant: o.avant });
    }
  }
  const parCode = ops.reduce<Record<string, number>>((m, o) => { m[o.code] = (m[o.code] ?? 0) + 1; return m; }, {});
  console.log(JSON.stringify({ operations: ops.length, retraits: retraits.length, modifications: modifs.length, ecartees: ecartees.length, parCode }, null, 1));
  for (const e of ecartees.slice(0, 30)) console.log("  écartée", e);
  if (!ECRIRE) { console.log("(à blanc — rien écrit)"); return; }
  arreterSiDepasse([{ quoi: "retraits", n: retraits.length, max: MAX_RETRAITS }, { quoi: "modifications", n: modifs.length, max: MAX_MODIFS }]);

  let ok = 0, ko = 0, retires = 0;
  const journal: string[] = [];
  for (let i = 0; i < modifs.length; i += 10) {
    const lot = modifs.slice(i, i + 10);
    // La garde « avant » vaut AUSSI au moment de l'écriture (la veille peut écrire entre la lecture
    // et ici) ; une ligne qui n'a plus ces valeurs n'est pas touchée et le dit (relecture du 29/11).
    const res = await Promise.all(lot.map((m) => {
      let q = sb.from("races").update({ ...m.champs, updated_at: new Date().toISOString() }, { count: "exact" }).eq("id", m.id);
      for (const [k, v] of Object.entries(m.avant)) q = v === null ? q.is(k, null) : typeof v === "object" ? q : q.eq(k, v as string | number | boolean);
      return q;
    }));
    res.forEach((x, j) => {
      if (x.error) { ko++; journal.push(`modif ${lot[j].id} : ${x.error.message}`); }
      else if (x.count === 0) { const e = `${lot[j].id} : changée entre la lecture et l'écriture, non touchée`; ecartees.push(e); console.log("  écartée", e); }
      else ok++;
    });
  }
  for (let i = 0; i < retraits.length; i += 100) {
    const lot = retraits.slice(i, i + 100);
    const { error, count } = await sb.from("races").delete({ count: "exact" }).in("id", lot);
    if (error) { ko++; journal.push(`retrait : ${error.message}`); } else retires += count ?? 0;
  }
  writeFileSync(`${fichier}.applique-${Date.now()}.json`, JSON.stringify({ retraits, modifs, ecartees, journal }, null, 1));
  console.log(`modifiées : ${ok}, retirées : ${retires}, erreurs : ${ko}`);
  // Une opération retenue mais NON écrite se voit dans le résumé de la tâche, pas seulement dans un
  // fichier `*.applique-*.json` qu'aucun artefact n'emporte (relecture du 14/12/2026). Les écartées
  // AVANT l'écriture n'y comptent pas : un fichier déjà appliqué est rejoué chaque mardi et sa garde
  // `avant` l'écarte normalement (elles sont listées plus haut).
  if (ok < modifs.length || retires < retraits.length)
    console.log(`::warning::${fichier} : ${modifs.length - ok} modification(s) et ${retraits.length - retires} retrait(s) retenus mais non écrits`);
  for (const j of journal.slice(0, 10)) console.error(j);
  if (ko) process.exit(1);
})().catch((e) => { console.error(e?.message ?? e); process.exit(1); });
