/**
 * CRASH-TEST DE LA RECHERCHE DE PARCOURS (audit de la nuit du 28/11/2026).
 *
 * Des centaines de requêtes absurdes ou piégées sur `/api/parcours`, avec le VRAI catalogue : texte
 * de 10 000 caractères, caractères de regex, émojis, octets nuls, nombres négatifs, NaN, infinis,
 * positions hors de la Terre, pages au-delà de la fin. Aucune ne doit faire planter la route, rendre
 * une page plus grosse que permis, un parcours aux valeurs absurdes, ni un ordre faux.
 *
 *   npx tsx tests/parcours.crash.test.ts
 */
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { GET } from "../src/app/api/parcours/route";

let ok = 0; const echecs: string[] = [];
async function test(nom: string, fn: () => Promise<void> | void) {
  try { await fn(); ok++; console.log(`  ✓ ${nom}`); }
  catch (e) { echecs.push(`${nom} — ${(e as Error).message.split("\n")[0]}`); console.log(`  ✗ ${nom}\n      ${(e as Error).message.split("\n")[0]}`); }
}

// Générateur reproductible (graine fixe) : un échec se rejoue à l'identique.
let graine = 20261129;
const alea = () => { graine = (graine * 1103515245 + 12345) % 2147483648; return graine / 2147483648; };
const un = <T,>(l: readonly T[]) => l[Math.floor(alea() * l.length)];

const TEXTES = ["", " ", "Lille", "lille", "LILLE", "Villeneuve-d'Ascq", "Saint-Étienne", "œ", "Cœur", "(.*", "[", "\\", "%", "%00", "\u0000", "🏃‍♀️", "' OR 1=1 --", "<script>alert(1)</script>",
  "a".repeat(10000), "Ç", "ß", "İstanbul", "日本", "   Paris   ", "GR 20", "Citadelle", "Ascension du Mont-Ventoux", "-", "--", "→", "null", "undefined", "NaN"] as const;
const NOMBRES = ["", "0", "-1", "1", "12", "60", "61", "1000", "1e9", "1e309", "-1e309", "NaN", "Infinity", "abc", "1.5", "0x10", " 7 ", "9999999999999999999"] as const;
const PRES = ["", "50.63,3.06", "48.85,2.35", "95,2", "-91,0", "0,181", "abc,def", "1e309,0", "50.63", "50.63,3.06,7", ",", "NaN,NaN", "45.9,6.87"] as const;
const SPORTS = ["", "all", "Running", "Trail", "Randonnée", "Vélo (Route)", "VTT", "Natation", "running"] as const;
const TRIS = ["", "recommande", "proche", "distance-asc", "distance-desc", "denivele-desc", "denivele-asc", "alpha", "n'importe"] as const;

async function interroger(params: Record<string, string>) {
  const u = new URL("http://localhost/api/parcours");
  for (const [k, v] of Object.entries(params)) if (v !== "") u.searchParams.set(k, v);
  const t0 = performance.now();
  const r = await GET(new NextRequest(u));
  const ms = performance.now() - t0;
  const corps = await r.json() as { items: Record<string, unknown>[]; total: number; page: number; pageSize: number; totalPages: number; error?: string };
  return { r, corps, ms, url: u.search };
}

const fini = (v: unknown) => typeof v === "number" && Number.isFinite(v);

(async () => {
  console.log("\nCRASH-TEST DE /api/parcours, AVEC LE VRAI CATALOGUE\n");

  // Premier appel : chargement du catalogue (hors chronométrage).
  const premier = await interroger({});
  await test("le catalogue se charge et répond", () => {
    assert.equal(premier.r.status, 200);
    assert.ok(premier.corps.total > 30000, `${premier.corps.total} parcours`);
  });

  const lents: string[] = [];
  await test("600 requêtes tirées au hasard : jamais d'erreur, jamais une page trop grosse ni une valeur absurde", async () => {
    for (let k = 0; k < 600; k++) {
      const params = { q: un(TEXTES), sport: un(SPORTS), sort: un(TRIS), near: un(PRES), pageSize: un(NOMBRES), page: un(NOMBRES), distMax: un(NOMBRES),
        difficulte: un(["", "all", "Facile", "Moyen", "Difficile", "Extrême"]), type: un(["", "all", "Boucle", "Aller simple", "Aller-retour", "Spirale"]),
        region: un(["", "all", "Hauts-de-France", "Bretagne", "Atlantide"]), departement: un(["", "all", "Nord", "Finistère", "Mordor"]) };
      const { r, corps, ms, url } = await interroger(params);
      assert.equal(r.status, 200, `tour ${k} ${url} : statut ${r.status}`);
      assert.ok(Array.isArray(corps.items), `tour ${k} ${url} : pas de liste`);
      assert.ok(corps.pageSize >= 1 && corps.pageSize <= 60, `tour ${k} ${url} : pageSize ${corps.pageSize}`);
      assert.ok(corps.items.length <= corps.pageSize, `tour ${k} ${url} : ${corps.items.length} > ${corps.pageSize}`);
      assert.ok(corps.page >= 1 && corps.page <= corps.totalPages, `tour ${k} ${url} : page ${corps.page}/${corps.totalPages}`);
      assert.ok(corps.total >= corps.items.length, `tour ${k} ${url} : total ${corps.total}`);
      const ids = new Set(corps.items.map((p) => p.id));
      assert.equal(ids.size, corps.items.length, `tour ${k} ${url} : un parcours deux fois dans la page`);
      for (const p of corps.items) {
        assert.ok(typeof p.nom === "string" && (p.nom as string).trim().length > 0, `tour ${k} : nom vide`);
        assert.ok(fini(p.distance_km) && (p.distance_km as number) > 0, `tour ${k} : distance ${p.distance_km}`);
        assert.ok(fini(p.denivele_positif_m) && (p.denivele_positif_m as number) >= 0, `tour ${k} : D+ ${p.denivele_positif_m}`);
        assert.ok(fini(p.lat) && fini(p.lng), `tour ${k} : position ${p.lat},${p.lng}`);
      }
      // Les filtres sont respectés.
      if (params.sport && params.sport !== "all" && corps.items.length) {
        assert.ok(corps.items.every((p) => p.sport === params.sport || (params.sport === "Running" && p.courable === true)), `tour ${k} ${url} : un parcours d'un autre sport`);
      }
      if (["Boucle", "Aller simple", "Aller-retour"].includes(params.type)) assert.ok(corps.items.every((p) => p.type_parcours === params.type), `tour ${k} ${url} : un autre type`);
      if (["Facile", "Moyen", "Difficile"].includes(params.difficulte)) assert.ok(corps.items.every((p) => p.difficulte === params.difficulte), `tour ${k} ${url} : une autre difficulté`);
      if (ms > 1500) lents.push(`${Math.round(ms)} ms ${url.slice(0, 120)}`);
    }
    assert.ok(lents.length <= 3, `${lents.length} requêtes de plus de 1,5 s : ${lents.slice(0, 3).join(" | ")}`);
  });

  await test("les tris sont vrais (distance, dénivelé, proximité d'une position)", async () => {
    const asc = (l: number[]) => l.every((v, i) => i === 0 || l[i - 1] <= v + 1e-9);
    const d1 = (await interroger({ sort: "distance-asc", pageSize: "60" })).corps.items.map((p) => p.distance_km as number);
    assert.ok(asc(d1), "distance croissante fausse");
    const d2 = (await interroger({ sort: "denivele-desc", pageSize: "60" })).corps.items.map((p) => -(p.denivele_positif_m as number));
    assert.ok(asc(d2), "dénivelé décroissant faux");
    const lille = { lat: 50.63, lng: 3.06 };
    const hv = (p: Record<string, unknown>) => Math.hypot((p.lat as number) - lille.lat, ((p.lng as number) - lille.lng) * Math.cos(lille.lat * Math.PI / 180));
    const pr = (await interroger({ sort: "proche", near: "50.63,3.06", pageSize: "60" })).corps.items.map(hv);
    assert.ok(asc(pr), "« près de moi » n'est pas rangé du plus proche au plus loin");
  });

  await test("une distance maximale absurde (négative, nulle, NaN) n'est pas un filtre ; une vraie, si", async () => {
    const tous = (await interroger({})).corps.total;
    for (const v of ["-1", "0", "NaN", "-1e9"]) assert.equal((await interroger({ distMax: v })).corps.total, tous, `distMax=${v} a vidé la liste`);
    const dix = await interroger({ distMax: "10", pageSize: "60" });
    assert.ok(dix.corps.total < tous && dix.corps.items.every((p) => (p.distance_km as number) <= 10), "distMax=10 ne filtre pas");
  });

  await test("la même requête rend deux fois le même résultat (pas d'aléa, pas d'état caché)", async () => {
    const a = await interroger({ q: "Lille", sport: "Running", pageSize: "20" });
    const b = await interroger({ q: "Lille", sport: "Running", pageSize: "20" });
    assert.deepEqual(a.corps.items.map((p) => p.id), b.corps.items.map((p) => p.id));
  });

  await test("une position impossible ne range rien vers le pôle ; une page au-delà de la fin rend la dernière", async () => {
    const sans = (await interroger({ sort: "proche", pageSize: "10" })).corps.items.map((p) => p.id);
    const pole = (await interroger({ sort: "proche", near: "95,2", pageSize: "10" })).corps.items.map((p) => p.id);
    assert.deepEqual(pole, sans, "une latitude de 95° a ordonné la liste");
    const fin = await interroger({ q: "Lille", pageSize: "10", page: "999999" });
    assert.equal(fin.corps.page, fin.corps.totalPages);
  });

  console.log(`\n${ok} test(s) passé(s), ${echecs.length} échec(s)`);
  if (echecs.length) { for (const e of echecs) console.log(`  ✗ ${e}`); process.exit(1); }
})();
