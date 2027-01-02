/**
 * UNE SEULE ÉCHELLE DE ZONES CARDIAQUES, et le compte démo hors des classements (23/12/2026).
 * Le Profil affichait 60-70 % de FC max en Z2, les Cours et Enregistrer 70-80 % ; et la cible d'Enregistrer
 * sortait de la zone sans le dire. Le compte de l'examinateur d'Apple occupait une place en ligue.
 */
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import type { SupabaseClient } from "@supabase/supabase-js";
import { fcDesFootings } from "../src/lib/coach/ciblesFcServeur";
import { ZONES_FC, bornesZone, cibleGuidee, ecartCible } from "../src/lib/coach/zonesFc";
import { cibleEndurance, ciblesFcAthlete, plageFc, type ReferencesFc } from "../src/lib/coach/fcCible";
import { champsConsentement } from "../src/lib/auth/consentement";
import { estCompteDemo } from "../src/lib/brand/compteDemo";
import { runLeagueUpdate } from "../src/lib/leagues/engine";
import { athletesMasques } from "../src/lib/social/visibilite";
import { GX } from "../src/components/ghost-runner/ghostI18n";

let passed = 0; const fails: string[] = [];
async function test(nom: string, fn: () => void | Promise<void>) {
  try { await fn(); passed++; console.log(`  ✓ ${nom}`); }
  catch (e) { fails.push(`${nom} — ${(e as Error).message}`); console.log(`  ✗ ${nom} : ${(e as Error).message}`); }
}
const code = (f: string) => readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "")
  .split("\n").map((l) => l.replace(/(^|[^:])\/\/.*$/, "$1")).join("\n");
const refs = (max: number | null, repos: number | null, seuil: number | null = null) => ({ max, repos, seuil, source: max == null ? "aucune" : "mesures" }) as ReferencesFc;

async function main() {
  await test("l'échelle : 60/70/80/87/92/100 % de FC max, sans trou", () => {
    assert.deepEqual(ZONES_FC.map((z) => [z.z, z.lo, z.hi]), [[1, 0.6, 0.7], [2, 0.7, 0.8], [3, 0.8, 0.87], [4, 0.87, 0.92], [5, 0.92, 1]]);
    assert.deepEqual(bornesZone(2, 190), { lo: 133, hi: 152 });
    assert.deepEqual(bornesZone(5, 190), { lo: 175, hi: 190 });
  });

  await test("Profil, Cours et Enregistrer lisent cette échelle, sans bornes à eux", () => {
    const profil = code("src/components/profile/ProfileSettings.tsx");
    const calc = profil.slice(profil.indexOf("function calcZones("), profil.indexOf("\n}\n", profil.indexOf("function calcZones(")));
    assert.match(calc, /return ZONES_FC\.map\(/); assert.match(calc, /bornesZone\(z, maxHr\)/);
    assert.doesNotMatch(calc, /0\.\d/, "le Profil a de nouveau ses propres bornes");
    const cours = code("src/app/dashboard/cours/page.tsx");
    assert.match(cours, /for \(const \{ z \} of ZONES_FC\)/); assert.match(cours, /bornesZone\(z, maxHr\)/);
    assert.match(code("src/components/ghost-runner/GhostRunner.tsx"), /const HR_ZONES = ZONES_FC;/);
    const invite = readFileSync("src/app/api/ai/cours/route.ts", "utf8");
    assert.match(invite, /Z1 < 70 · Z2 70-80 · Z3 80-87 · Z4 87-92 · Z5 92-100/);
    assert.doesNotMatch(invite, /FC cible = FC repos \+ %/, "l'IA appliquerait ces % à la réserve : 15 battements trop haut");
  });

  await test("la cible hors de la zone dit sa vraie cause", () => {
    const doux = Array(12).fill(140);
    const r = refs(212, 49);
    const c = cibleEndurance(r, doux);
    assert.ok(c && c.lo < bornesZone(2, 212).lo, "le cas ne sort plus de la zone");
    assert.equal(ecartCible(2, r, c), "footings");
    // Sans footings plus faciles, dans la zone : rien à expliquer.
    assert.equal(ecartCible(2, r, cibleEndurance(r, [])), null);
    // FC de repos haute : la cible dépasse la zone par le HAUT, les footings n'y sont pour rien.
    const h = refs(190, 75);
    assert.equal(ecartCible(2, h, cibleEndurance(h, [])), "repos");
    assert.equal(ecartCible(1, h, plageFc("recup", h)), "repos");
    // FC de repos très basse : la cible est sous la zone SANS aucun footing pris en compte.
    const bas = refs(200, 30), cBas = cibleEndurance(bas, []);
    assert.ok(cBas && cBas.lo < bornesZone(2, 200).lo);
    assert.equal(ecartCible(2, bas, cBas), "repos");
    // Les footings l'ont baissée, mais elle dépasse encore par le HAUT : ce n'est pas eux l'écart.
    const haut = refs(180, 80), cHaut = cibleEndurance(haut, Array(12).fill(140));
    assert.ok(cHaut && cHaut.lo < plageFc("endurance", haut)!.lo && cHaut.hi > bornesZone(2, 180).hi);
    assert.equal(ecartCible(2, haut, cHaut), "repos");
    // Seuil mesuré : il ne pilote que le tempo et au-dessus.
    const s = refs(190, 55, 155);
    assert.equal(ecartCible(4, s, plageFc("seuil", s)), "seuil");
    assert.notEqual(ecartCible(1, refs(190, 75, 155), plageFc("recup", refs(190, 75, 155))), "seuil");
    // Ni repos ni seuil : la fenêtre seule.
    const n = refs(190, null);
    assert.equal(ecartCible(3, n, plageFc("tempo", n)), "fenetre");
    assert.equal(ecartCible(2, refs(null, null), null), null);
    // Fenêtre plus large que la zone : ni la FC de repos ni le seuil n'y sont pour quelque chose.
    const f = refs(190, 50);
    assert.deepEqual(plageFc("tempo", f), plageFc("tempo", refs(190, null)));
    assert.equal(ecartCible(3, f, plageFc("tempo", f)), "fenetre");
    assert.equal(ecartCible(4, f, plageFc("seuil", f)), "fenetre");
    // Balayage : une mesure n'est accusée que si, sans elle, la cible déborderait moins du même côté.
    const noms = ["recup", "endurance", "tempo", "seuil", "vma"] as const;
    let accuses = 0;
    for (let max = 165; max <= 212; max++) for (let rep = 35; rep <= 80; rep += 3) for (const seuil of [null, 150, 165, 180]) for (let z = 1; z <= 5; z++) {
      const q = refs(max, rep, seuil), cib = plageFc(noms[z - 1], q)!, e = ecartCible(z, q, cib);
      if (e !== "repos" && e !== "seuil") continue;
      accuses++;
      const b = bornesZone(z, max), sans = plageFc(noms[z - 1], refs(max, null))!;
      assert.ok((cib.lo < b.lo && b.lo - cib.lo > Math.max(0, b.lo - sans.lo)) || (cib.hi > b.hi && cib.hi - b.hi > Math.max(0, sans.hi - b.hi)), `${max}/${rep}/${seuil} Z${z} : « ${e} » accusé à tort`);
    }
    assert.ok(accuses > 500, "le balayage ne prouve plus rien");
  });

  await test("la cible d'endurance est celle du coach : une séance dure importée en « easy » ne la monte pas", () => {
    const j = (avg_hr: number) => ({ date: "2026-12-20", sport: "Run", type: "easy", duration_seconds: 3000, avg_hr });
    const cas: [ReferencesFc, number[], { lo: number; hi: number }][] = [
      [refs(212, 49), [...Array(9).fill(142), ...Array(10).fill(175)], { lo: 137, hi: 147 }],
      [refs(212, 49), [...Array(8).fill(142), ...Array(4).fill(150), ...Array(5).fill(170)], { lo: 137, hi: 147 }],
      [refs(190, 50), [...Array(8).fill(128), ...Array(9).fill(165)], { lo: 123, hi: 133 }],
    ];
    for (const [r, fcs, attendu] of cas) {
      const lus = fcDesFootings(fcs.map(j), Date.parse("2026-12-23T12:00:00Z"));
      assert.equal(lus.length, fcs.length);
      assert.deepEqual(cibleGuidee(2, r, lus), attendu);
      assert.deepEqual(cibleGuidee(2, r, lus), ciblesFcAthlete(r, lus)!.endurance);
      assert.equal(ecartCible(2, r, cibleGuidee(2, r, lus)), "footings");
    }
    // Les autres zones restent définies par la mesure, pas par une habitude.
    for (const [z, n] of [[3, "tempo"], [4, "seuil"], [5, "vma"]] as const) assert.deepEqual(cibleGuidee(z, refs(190, 50), Array(12).fill(128)), plageFc(n, refs(190, 50)));
    assert.equal(cibleGuidee(2, refs(null, null), []), null);
  });

  await test("« tes footings récents » : course seulement, 60 jours, 20 minutes", () => {
    const m = Date.parse("2026-12-23T12:00:00Z"), s = (date: string, sport: string, avg_hr: number, duration_seconds = 2700) => ({ date, sport, type: "easy", avg_hr, duration_seconds });
    assert.deepEqual(fcDesFootings([s("2026-12-20", "Run", 141), s("2026-12-19", "Ride", 118), s("2026-12-18", "Hike", 105), s("2025-12-20", "Run", 122), s("2026-12-17", "Run", 125, 600)], m), [141]);
  });

  await test("Enregistrer affiche la cause sous les zones, dans les 5 langues", () => {
    const g = code("src/components/ghost-runner/GhostRunner.tsx");
    assert.match(g, /const ecart = ecartCible\(hrZone, refsFc, cibleFc, refsSaison\);/);
    assert.match(g, /\{\(ecartTexte \|\| theorieTexte\) && \(/);
    assert.match(g, /\{ n: Math\.round\(\(ecart === "seuil" \? refsFc\.seuil : ecart === "saison" \? refsSaison\.max : refsFc\.repos\) \?\? 0\), m: Math\.round\(refsFc\.max \?\? 0\) \}/, "la phrase ne cite plus la vraie mesure");
    for (const l of ["fr", "en", "de", "es", "pt"] as const) for (const k of ["footings", "seuil", "repos", "fenetre"]) {
      const t = GX[l][`ecart.${k}`];
      assert.ok(t, `ecart.${k} manque en ${l}`);
      assert.equal(t.includes("{n}"), k === "seuil" || k === "repos", `ecart.${k} (${l})`);
    }
  });

  await test("vus dans le moteur Safari : aucun triangle natif, aide du coach entière, cible jamais coupée", () => {
    for (const f of readdirSync("src", { recursive: true }) as string[]) {
      if (!f.endsWith(".tsx")) continue;
      for (const [s] of code(`src/${f}`).matchAll(/<summary className="[^"]*list-none[^"]*"/g)) {
        assert.match(s, /\[&::-webkit-details-marker\]:hidden/, `${f} : Safari affiche son triangle noir`);
      }
    }
    assert.match(code("src/components/cours/CoursChat.tsx"), /if \(messages\.length\) scrollRef\.current\?\.scrollTo/, "l'aide défile à l'ouverture et coupe sa première ligne");
    const g = readFileSync("src/components/ghost-runner/GhostRunner.tsx", "utf8");
    const bandeau = g.slice(g.indexOf("{/* Summary — bandeau"), g.indexOf('<div className="flex items-center gap-3">', g.indexOf("{/* Summary — bandeau")));
    assert.equal((bandeau.match(/flex flex-wrap items-center gap-x-6/g) ?? []).length, 3, "à 320 px, la cible sort du bandeau");
    assert.match(code("src/components/indicateurs/FicheIndicateur.tsx"), /max-sm:\[&::-webkit-scrollbar\]:hidden/, "Safari rogne les pastilles");
    assert.match(readFileSync("src/app/globals.css", "utf8"), /input:placeholder-shown \{ text-overflow: ellipsis; \}/);
  });

  await test("le compte démo n'entre dans aucune ligue, les autres si", async () => {
    assert.ok(estCompteDemo(" Demo@Pacevo.fr ")); assert.ok(!estCompteDemo("coureur@example.test")); assert.ok(!estCompteDemo(null));
    const ecrits: { user_id: string }[] = [];
    let colonnes = "";
    const profils = [{ id: "a", league: "bronze", email: "coureur@example.test" }, { id: "d", league: "bronze", email: "demo@pacevo.fr" }];
    // Client Supabase factice : chaque appel rend la même requête, qui se résout en { data, error }.
    const requete = (t: string) => {
      let un = false;
      const q: unknown = new Proxy({}, { get: (_c, k) => {
        const data = t === "profiles" ? profils : un ? { id: "ligue-1" } : [];
        if (k === "then") return (ok: (v: unknown) => unknown) => Promise.resolve({ data, error: null }).then(ok);
        return (...a: unknown[]) => {
          if (k === "select" && t === "profiles") colonnes = String(a[0]);
          if (k === "single" || k === "maybeSingle") un = true;
          if (k === "upsert" && t === "league_members") ecrits.push(...(a[0] as { user_id: string }[]));
          return q;
        };
      } });
      return q;
    };
    // Les deux comptes ont donné leur accord santé : seul le compte démo doit être écarté ici.
    const getUserById = async () => ({ data: { user: { app_metadata: champsConsentement("ecran") } }, error: null });
    const admin = { from: requete, auth: { admin: { getUserById } } } as unknown as SupabaseClient;
    const r = await runLeagueUpdate(admin, new Date("2026-12-23T03:00:00Z"));
    assert.equal(r.ok, true, r.error);
    assert.match(colonnes, /\bemail\b/, "l'adresse n'est plus lue : le compte démo repasserait");
    assert.deepEqual(ecrits.map((e) => e.user_id), ["a"]);
    // Recherche, suggestions, contacts, profils, nom en ligue : tout passe par `athletesMasques`.
    const journal: Record<string, unknown>[] = [];
    const lit = (demoEnPanne: boolean) => ({ from: (t: string) => ({ insert: async (l: Record<string, unknown>) => { journal.push(l); return { error: null }; }, select: () => t === "error_logs" ? requete(t) : ({ eq: async (c: string, v: string) =>
      t !== "profiles" ? { data: [], error: null } : demoEnPanne ? { data: null, error: { message: "panne" } }
        : { data: c === "email" ? profils.filter((p) => p.email === v) : [], error: null } }) }) }) as unknown as SupabaseClient;
    assert.deepEqual([...await athletesMasques(lit(false), [])], ["d"]);
    assert.deepEqual([...await athletesMasques(lit(true), [])], [], "une panne sur le compte démo masquerait tout le monde");
    // Et à la prochaine préparation du compte, ni recherche ni suggestions.
    const s = code("scripts/compte-demo.ts");
    assert.match(s, /communityVisible: false, leaguePublic: false/);
    assert.match(s, /from\("league_members"\)\.delete\(\)\.eq\("user_id", id\)/);
    assert.ok(journal.some((l) => /compte démo non masqué/.test(String(l.message))), "la panne n'est plus journalisée");
    // Hors classement, son écran le dit : « mis à jour chaque nuit » serait faux pour l'examinateur.
    assert.match(code("src/components/gamification/LeaguesHub.tsx"), /\{compteDemo \? \([\s\S]{0,120}d\["lb\.demo"\]/);
    assert.equal((code("src/components/gamification/LeaguesHub.tsx").match(/!compteDemo && palier\.cible\./g) ?? []).length, 2, "« vise N points » à un compte hors classement");
    assert.match(code("src/app/dashboard/leagues/page.tsx"), /const compteDemo = estCompteDemo\(user\.email\);/);
    assert.equal((readFileSync("src/components/gamification/leaguesI18n.ts", "utf8").match(/"lb\.demo": "/g) ?? []).length, 5);
  });

  console.log(`\n  ${passed} réussis, ${fails.length} échoués`);
  if (fails.length) { fails.forEach((f) => console.log(`  ✗ ${f}`)); process.exit(1); }
}
void main();
