/**
 * LES TÂCHES QUI PARCOURENT TOUS LES OBJECTIFS : TOUT LIRE, ET FINIR À L'HEURE (06/12/2026).
 *
 * Défauts constatés : la recherche de l'heure de départ lisait 200 objectifs, la tâche des
 * résultats 5 000 ; au-delà, des coureurs n'étaient jamais traités. Et un appel au modèle sans
 * délai pouvait dépasser la limite de la fonction serverless, coupée alors avant d'écrire.
 * Ces tests EXÉCUTENT le lecteur paginé (faux client) et l'échéance des appels (faux `fetch`).
 *
 * Lancer : npx tsx tests/taches-objectifs.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { SupabaseClient } from "@supabase/supabase-js";
import { lireTousLesObjectifs, TAILLE_PAGE, PAGES_MAX } from "../src/lib/coach/lireObjectifs";
import { generateContent } from "../src/lib/ai/gemini";

let passed = 0; const fails: string[] = [];
// Filet : si le processus s'éteint avant le résumé (promesse jamais tenue, minuteur non référencé),
// c'est un échec, jamais un succès muet.
let resume = false;
process.on("exit", (code) => { if (!resume && code === 0) { console.log("  ✗ arrêt avant le résumé"); process.exitCode = 1; } });
async function test(nom: string, fn: () => Promise<void> | void) {
  try { await fn(); passed++; console.log("  OK " + nom); }
  catch (e) { fails.push(nom); console.log("  ✗ " + nom + "\n      " + (e as Error).message); }
}
const codeNu = (p: string) => readFileSync(p, "utf8").replace(/\/\*[\s\S]*?\*\//g, "")
  .split("\n").map((l) => l.replace(/(^|[^:])\/\/.*$/, "$1")).join("\n");

/** Faux client : `total` objectifs, servis par `range` ; `panneA` = numéro de page (0…) en erreur. */
function fauxClient(total: number, panneA?: number) {
  const appels: { type?: string; ordre?: string; de: number; a: number }[] = [];
  const client = {
    from(table: string) {
      assert.equal(table, "notifications");
      const q: { type?: string; ordre?: string } = {};
      const chaine = {
        select: () => chaine,
        eq: (col: string, v: string) => { if (col === "type") q.type = v; return chaine; },
        order: (col: string) => { q.ordre = col; return chaine; },
        range: async (de: number, a: number) => {
          appels.push({ ...q, de, a });
          if (panneA !== undefined && de / TAILLE_PAGE === panneA) return { data: null, error: { message: "panne simulée" } };
          const n = Math.max(0, Math.min(a, total - 1) - de + 1);
          return { data: Array.from({ length: n }, (_, i) => ({ id: de + i })), error: null };
        },
      };
      return chaine;
    },
  };
  return { client: client as unknown as SupabaseClient, appels };
}

(async () => {
  console.log("\n=== TÂCHES SUR TOUS LES OBJECTIFS ===\n");

  await test("le lecteur paginé lit TOUT : 2 003 objectifs = 3 pages, triées par id, filtrées sur race_objective", async () => {
    const { client, appels } = fauxClient(2 * TAILLE_PAGE + 3);
    const r = await lireTousLesObjectifs<{ id: number }>(client, "id");
    assert.equal(r.error, null);
    assert.equal(r.data.length, 2 * TAILLE_PAGE + 3, "des coureurs au-delà de la première page sont oubliés");
    assert.deepEqual(r.data.map((x) => x.id), Array.from({ length: 2 * TAILLE_PAGE + 3 }, (_, i) => i), "une ligne sautée ou lue deux fois");
    assert.equal(appels.length, 3);
    for (const a of appels) { assert.equal(a.type, "race_objective"); assert.equal(a.ordre, "id", "pages sans ordre stable : lignes sautées ou doublées"); }
  });

  await test("exactement une page pleine : une page de plus, vide, puis fin ; aucun objectif : liste vide sans erreur", async () => {
    const plein = fauxClient(TAILLE_PAGE);
    const r = await lireTousLesObjectifs(plein.client, "id");
    assert.equal(r.error, null); assert.equal(r.data.length, TAILLE_PAGE); assert.equal(plein.appels.length, 2);
    const vide = await lireTousLesObjectifs(fauxClient(0).client, "id");
    assert.equal(vide.error, null); assert.equal(vide.data.length, 0);
  });

  await test("une page en panne RENVOIE l'erreur : une lecture partielle ne passe jamais pour la liste complète", async () => {
    const r = await lireTousLesObjectifs(fauxClient(3 * TAILLE_PAGE, 1).client, "id");
    assert.ok(r.error, "la panne de la page 2 passe pour la fin de la liste");
    assert.equal(r.data.length, TAILLE_PAGE);
  });

  await test("au-delà de PAGES_MAX pages : une erreur, pas une fin de liste", async () => {
    const r = await lireTousLesObjectifs(fauxClient(PAGES_MAX * TAILLE_PAGE + 1).client, "id");
    assert.ok(r.error, "la lecture s'arrête en silence au plafond");
  });

  const vraiFetch = globalThis.fetch;
  // `AbortSignal.timeout` ne retient pas Node : sans ce minuteur, le processus s'éteindrait en attendant.
  const garde = setInterval(() => {}, 1000);
  const vraieCle = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = "cle-de-test";
  try {
    await test("un appel au modèle qui ne répond jamais est coupé à l'échéance (jusquA), réessais compris", async () => {
      let appels = 0;
      globalThis.fetch = ((_u: unknown, init?: RequestInit) => {
        appels++;
        return new Promise((_ok, ko) => init?.signal?.addEventListener("abort", () => ko(new Error("coupé"))));
      }) as typeof fetch;
      const t0 = Date.now();
      // Garde : un appel jamais coupé fait ÉCHOUER le test en 3 s, au lieu de l'attendre à jamais.
      const r = await Promise.race([
        generateContent([], {}, { jusquA: t0 + 300 }),
        new Promise<never>((_ok, ko) => setTimeout(() => ko(new Error("appel jamais coupé : l'échéance ne s'applique plus")), 3000)),
      ]);
      const duree = Date.now() - t0;
      assert.equal(r.ok, false);
      assert.ok(duree < 2500, `l'appel a duré ${duree} ms au-delà de son échéance de 300 ms`);
      assert.ok(appels >= 1);
    });

    await test("échéance déjà passée : aucun appel au modèle", async () => {
      let appels = 0;
      globalThis.fetch = (async () => { appels++; return new Response("{}", { status: 500 }); }) as typeof fetch;
      const t0 = Date.now();
      const r = await generateContent([], {}, { jusquA: t0 - 1 });
      assert.equal(r.ok, false);
      assert.equal(appels, 0, "un essai démarre après l'échéance");
      assert.ok(Date.now() - t0 < 200, `échéance passée, et pourtant ${Date.now() - t0} ms d'essais et de pauses`);
    });
  } finally {
    clearInterval(garde);
    globalThis.fetch = vraiFetch;
    if (vraieCle === undefined) delete process.env.GEMINI_API_KEY; else process.env.GEMINI_API_KEY = vraieCle;
  }

  await test("la recherche d'heure : budget court, échéance sous maxDuration, passée aux DEUX appels ; passage tronqué journalisé", () => {
    const src = codeNu("src/app/api/cron/heure-depart/route.ts");
    const nombre = (nom: string) => Number(src.match(new RegExp(`const ${nom} = ([\\d_]+);`))?.[1].replace(/_/g, ""));
    const max = nombre("maxDuration") * 1000, budget = nombre("BUDGET_MS"), echeance = nombre("ECHEANCE_MS");
    assert.ok(budget <= 150_000, `budget de ${budget} ms : une recherche lancée à la fin dépasserait la limite`);
    assert.ok(echeance > budget && echeance <= max - 20_000, `échéance de ${echeance} ms : pas de marge pour écrire le marqueur avant ${max} ms`);
    assert.equal((src.match(/jusquA: debut \+ ECHEANCE_MS/g) ?? []).length, 2, "un appel au modèle n'a plus d'échéance");
    assert.match(src, /if \(restants > 0\) await journaliserEchecUneFois\(/, "un passage tronqué n'est plus dit dans le journal");
    assert.match(src, /await journaliserEchecUneFois\(sb, \{ source: "cron-heure-depart", message: `marqueur non écrit/, "un marqueur non écrit reste dans la console seule");
  });

  resume = true;
  console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
  if (fails.length) process.exit(1);
})();
