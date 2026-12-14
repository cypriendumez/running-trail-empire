/**
 * AUDIT COMPLET DU CATALOGUE DES COURSES, ligne par ligne (29/11/2026).
 *
 * Lecture seule. Lit toute la table `races` (ou une sauvegarde), le référentiel des communes
 * de l'API Géo (geo.api.gouv.fr, Licence Ouverte) et la commune où tombe chaque épingle,
 * puis écrit un RAPPORT : compteurs par code, opérations prouvées (à appliquer par
 * `scripts/courses-corriger.ts` après relecture) et constats à relire à la main.
 * Règles : `src/lib/races/auditCatalogue.ts`.
 *
 *   npx tsx --env-file=.env.local scripts/courses-audit-complet.ts rapport.json
 *     [--depuis sauvegarde.json] [--cache-geo dossier]
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { UA_PACEVOBOT } from "../src/lib/races/robot";
import { nomCanonique } from "../src/lib/races/groupes";
import {
  referentiel, controleGeo, controleCourse, controleAdresseSource, controleNature, editionsDepassees, doublonsEntreSources, sansDateNomVoisin, cleVille, fusionner,
  type Commune, type CommuneDuPoint, type LigneAudit, type Operation, type Constat,
} from "../src/lib/races/auditCatalogue";

const argv = process.argv.slice(2);
const opt = (n: string) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : undefined; };
const [sortie] = argv.filter((a, i) => !a.startsWith("--") && !argv[i - 1]?.startsWith("--"));
if (!sortie) { console.error("usage : courses-audit-complet.ts rapport.json [--depuis f] [--cache-geo d]"); process.exit(1); }
const cacheGeo = opt("--cache-geo") ?? ".cache-geo";
mkdirSync(cacheGeo, { recursive: true });

const COLONNES = "id,name,city,department,region,date,distance_km,type,elevation_gain_m,latitude,longitude,description,organization,registration_url";

async function lireCourses(): Promise<LigneAudit[]> {
  const depuis = opt("--depuis");
  if (depuis) return JSON.parse(readFileSync(depuis, "utf8")) as LigneAudit[];
  const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
  const out: LigneAudit[] = [];
  for (let p = 0; ; p++) {
    const { data, error } = await sb.from("races").select(COLONNES).order("id").range(p * 1000, p * 1000 + 999);
    if (error) throw new Error(`lecture races : ${error.message}`);
    out.push(...((data ?? []) as LigneAudit[]));
    if (!data || data.length < 1000) break;
  }
  if (out.length < 5000) throw new Error(`lecture anormalement courte (${out.length} lignes)`);
  return out;
}

async function lireJson(url: string): Promise<unknown> {
  for (let essai = 0; essai < 4; essai++) {
    try {
      const r = await fetch(url, { headers: { "User-Agent": UA_PACEVOBOT }, signal: AbortSignal.timeout(30_000) });
      if (r.ok) return await r.json();
      if (r.status < 500 && r.status !== 429) throw new Error(`HTTP ${r.status} ${url}`);
    } catch (e) { if (essai === 3) throw e; }
    await new Promise((res) => setTimeout(res, 1500 * (essai + 1)));
  }
  throw new Error(`illisible : ${url}`);
}

async function communes(): Promise<Commune[]> {
  const f = `${cacheGeo}/communes.json`;
  type Brut = { nom: string; code: string; codeDepartement: string; centre?: { coordinates: [number, number] } };
  const brut = existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) as Brut[]
    : await lireJson("https://geo.api.gouv.fr/communes?fields=nom,code,centre,codeDepartement&format=json") as Brut[];
  if (brut.length < 30_000) throw new Error(`référentiel des communes incomplet (${brut.length})`);
  if (!existsSync(f)) writeFileSync(f, JSON.stringify(brut));
  return brut.filter((c) => c.centre).map((c) => ({ nom: c.nom, code: c.code, dep: c.codeDepartement, lon: c.centre!.coordinates[0], lat: c.centre!.coordinates[1] }));
}

/** La commune de chaque épingle (cache sur disque : une épingle ne change pas de commune). */
async function communesDesPoints(lignes: LigneAudit[]): Promise<Map<string, CommuneDuPoint>> {
  const f = `${cacheGeo}/points.json`;
  const cache: Record<string, CommuneDuPoint> = existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : {};
  const cles = [...new Set(lignes.filter((l) => l.latitude != null && l.longitude != null).map((l) => cleDuPoint(l)))].filter((k) => !(k in cache));
  let i = 0, erreurs = 0;
  async function ouvrier() {
    while (i < cles.length) {
      const k = cles[i++];
      const [lat, lon] = k.split(",");
      try {
        const v = await lireJson(`https://geo.api.gouv.fr/communes?lat=${lat}&lon=${lon}&fields=nom,code,codeDepartement&format=json`) as { nom: string; code: string; codeDepartement: string }[];
        cache[k] = v[0] ? { nom: v[0].nom, code: v[0].code, dep: v[0].codeDepartement } : null;
      } catch { erreurs++; }
    }
  }
  await Promise.all(Array.from({ length: 8 }, ouvrier));
  writeFileSync(f, JSON.stringify(cache));
  if (erreurs > Math.max(20, cles.length * 0.02)) throw new Error(`${erreurs} positions illisibles à l'API Géo : audit arrêté`);
  return new Map(Object.entries(cache));
}
const cleDuPoint = (l: LigneAudit) => `${Number(l.latitude).toFixed(5)},${Number(l.longitude).toFixed(5)}`;

(async () => {
  const lignes = await lireCourses();
  const ref = referentiel(await communes());
  const points = await communesDesPoints(lignes);
  const freres = new Map<string, LigneAudit[]>();
  const cleEvt = (l: LigneAudit) => `${nomCanonique(l.name)}|${cleVille(l.city)}|${l.date}`;
  for (const l of lignes) (freres.get(cleEvt(l)) ?? freres.set(cleEvt(l), []).get(cleEvt(l))!).push(l);

  const nomVille = new Map<string, LigneAudit[]>();
  const cleNV = (l: LigneAudit) => `${nomCanonique(l.name)}|${cleVille(l.city)}`;
  for (const l of lignes) (nomVille.get(cleNV(l)) ?? nomVille.set(cleNV(l), []).get(cleNV(l))!).push(l);
  const ops: Operation[] = [], constats: Constat[] = [];
  for (const l of lignes) {
    // ⚠️ « L'API Géo n'a pas répondu » n'est pas « aucune commune » (relecture du 29/11/2026) :
    // sans la commune de l'épingle, la garde « épingle DANS la commune » saute, et une épingle
    // juste à Arles ou Chamonix serait ramenée au centre. Point illisible = aucun contrôle géo.
    const illisible = l.latitude != null && !points.has(cleDuPoint(l));
    const point = l.latitude != null ? points.get(cleDuPoint(l)) ?? null : null;
    const g = illisible ? { ops: [], constats: [{ id: l.id, code: "geo.point_illisible", detail: `${l.name} (${l.city})` }] } : controleGeo(l, ref, point);
    const c = controleCourse(l, freres.get(cleEvt(l)) ?? [l], nomVille.get(cleNV(l)) ?? [l]);
    const a = controleAdresseSource(l, ref);
    ops.push(...a.ops, ...g.ops, ...c.ops, ...controleNature(l)); constats.push(...a.constats, ...g.constats, ...c.constats);
  }
  const aujourdhui = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date());
  ops.push(...editionsDepassees(lignes, aujourdhui), ...doublonsEntreSources(lignes));
  constats.push(...sansDateNomVoisin(lignes));
  const finales = fusionner(ops);
  const compte = (xs: { code: string }[]) => xs.reduce<Record<string, number>>((m, x) => { for (const c of x.code.split("+")) m[c] = (m[c] ?? 0) + 1; return m; }, {});
  const rapport = {
    genere: new Date().toISOString(), lignes: lignes.length,
    retraits: finales.filter((o) => o.action === "retirer").length,
    modifications: finales.filter((o) => o.action === "modifier").length,
    operationsParCode: compte(ops), constatsParCode: compte(constats),
    operations: finales, constats,
  };
  writeFileSync(sortie, JSON.stringify(rapport, null, 1));
  console.log(JSON.stringify({ lignes: rapport.lignes, retraits: rapport.retraits, modifications: rapport.modifications, operationsParCode: rapport.operationsParCode, constatsParCode: rapport.constatsParCode }, null, 1));
})().catch((e) => { console.error(e?.message ?? e); process.exit(1); });
