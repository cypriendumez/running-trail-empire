// Fin de l'essai : les séances que le plan payant avait mises sur la montre en sont retirées (20/12/2026).
// Avant, le bloc montre ne tournait que pour un plan complet : passé en gratuit, le coureur gardait au poignet
// les jours confirmés de son dernier plan payant, contre son calendrier et contre la page tarifs.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { retirerSeancesCoachDesJours } from "../src/lib/watch/intervals";
import { _figerJourCoupure } from "../src/lib/intervals/auth";

// Clé de démonstration « k » : refusée depuis le 31/12/2026, elle se juge donc la veille (le test rougissait seul ce jour-là).
_figerJourCoupure("2026-12-30");

let passed = 0; const fails: string[] = [];
async function test(nom: string, f: () => Promise<void> | void) {
  try { await f(); passed++; console.log("  ✓ " + nom); } catch (e) { fails.push(nom); console.log("  ✗ " + nom + "\n    " + (e as Error).message); }
}
const codeNu = (p: string) => readFileSync(p, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
const fetchAvant = globalThis.fetch;
const U = "ef60cb0c-aaaa";

(async () => {
  await test("seules les séances du coach POUR CE COUREUR partent, sur toute la période, en une lecture", async () => {
    const appels: string[] = [];
    globalThis.fetch = (async (u: unknown, init?: { method?: string }) => {
      const url = String(u); appels.push(`${init?.method ?? "GET"} ${url}`);
      if (!init?.method) return new Response(JSON.stringify([
        { id: 1, external_id: `rte-coach-${U}-2026-12-21` },
        { id: 2, external_id: `rte-coach-${U}-2026-12-23-soir` },
        { id: 3, external_id: "rte-coach-autre-coureur-2026-12-22" },
        { id: 4, name: "Sortie posée par le coureur" },
      ]), { status: 200 });
      return new Response(null, { status: 200 });
    }) as typeof fetch;
    const r = await retirerSeancesCoachDesJours({ athleteId: "i1", apiKey: "k", userId: U, oldest: "2026-12-21", newest: "2027-01-03" });
    assert.deepEqual(r, { ok: true, supprimees: 2 });
    assert.equal(appels.filter((a) => a.startsWith("GET")).length, 1);
    assert.match(appels[0], /oldest=2026-12-21&newest=2027-01-03/);
    assert.deepEqual(appels.filter((a) => a.startsWith("DELETE")).map((a) => a.replace(/.*\/events\//, "")).sort(), ["1", "2"]);
  });
  await test("une suppression refusée se dit (le passage suivant retentera)", async () => {
    globalThis.fetch = (async (_u: unknown, init?: { method?: string }) => !init?.method
      ? new Response(JSON.stringify([{ id: 1, external_id: `rte-coach-${U}-2026-12-21` }]), { status: 200 })
      : new Response(null, { status: 403 })) as typeof fetch;
    const r = await retirerSeancesCoachDesJours({ athleteId: "i1", apiKey: "k", userId: U, oldest: "2026-12-21", newest: "2027-01-03" });
    assert.equal(r.ok, false); assert.equal(r.status, 403);
  });
  globalThis.fetch = fetchAvant;

  await test("autoCoach : un plan NON complet avec montre retire ce que le passage précédent avait envoyé", () => {
    const c = codeNu("src/lib/ai/autoCoach.ts");
    assert.match(c, /if \(athleteId && apiKey && !planComplet\) \{/);
    assert.match(c, /prec\?\.planComplet === true \|\| Number\(prec\?\.pushed\) > 0 \|\| prec\?\.montreARetirer === true/);
    assert.match(c, /\n    planComplet,\n/, "l'état doit dire au passage suivant qu'un plan complet a pu envoyer");
    assert.match(c, /retirerSeancesCoachDesJours\(\{ athleteId, apiKey, userId, oldest: today, newest: decaleJour\(today, JOURS_RETRAIT_MONTRE\) \}\)/);
    assert.match(c, /\.\.\.\(montreARetirer \? \{ montreARetirer: true \} : \{\}\)/, "un retrait raté doit être retenté au passage suivant");
  });

  console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
  if (fails.length) { for (const f of fails) console.log("  ✗ " + f); process.exit(1); }
})();
