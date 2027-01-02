/**
 * CHAQUE PAGE DE /admin VÉRIFIE ELLE-MÊME QUI L'OUVRE, AVANT TOUTE LECTURE (02/01/2027).
 *
 * Next rend un layout et ses pages en parallèle : la porte du layout ne suffit pas. Les pages sont EXÉCUTÉES avec une session
 * factice, et la moindre lecture (base, réseau) est comptée.
 *
 *   npx tsx tests/pages-admin.test.ts
 */
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import React from "react";
import { signerAppareil } from "../src/lib/admin/appareil";

(globalThis as { React?: unknown }).React = React;
process.exitCode = 1; // remis à 0 par le résumé : un arrêt en route ne passe pas pour un succès
delete process.env.ADMIN_EMAILS;
for (const k of ["NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "NEXT_PUBLIC_SUPABASE_ANON_KEY"]) delete process.env[k];

let passed = 0; const fails: string[] = [];
async function test(nom: string, fn: () => void | Promise<void>) {
  try { await fn(); passed++; console.log("  ✓ " + nom); }
  catch (e) { fails.push(nom); console.log("  ✗ " + nom + "\n      " + (e as Error).message); }
}
const fichiers = readdirSync("src/app/admin", { recursive: true }) as string[];
const pages = fichiers.filter((f) => /(^|\/)page\.tsx$/.test(f)).map((f) => `src/app/admin/${f}`).sort();

let session: { data: { user: unknown }; error: unknown } = { data: { user: null }, error: null }, lectures = 0, jeton: string | undefined;
const poser = (module: string, exports: object) => { const c = require.resolve(module); require.cache[c] = { id: c, filename: c, loaded: true, exports } as never; };
const LU = new Error("lecture");
poser("../src/lib/supabase/server", { createClient: async () => ({ auth: { getUser: async () => session }, from: () => { lectures++; throw LU; } }) });
poser("../src/lib/supabase/admin", { createAdminClient: () => { lectures++; throw LU; } });
poser("next/headers", { cookies: async () => ({ get: (n: string) => n === "pacevo_lang" ? undefined : jeton === undefined ? undefined : { value: jeton } }), headers: async () => new Headers() });
globalThis.fetch = (async () => { lectures++; throw LU; }) as never;

const ouvrir = async (f: string) => {
  lectures = 0;
  const { default: P } = require(resolve(f)) as { default: (p: object) => Promise<unknown> };
  try { return { rendu: await P({ searchParams: Promise.resolve({ user: "ada", date: "2027-01-01", client: "ada" }), params: Promise.resolve({}) }), lectures }; }
  catch (e) { return { rendu: e, lectures }; }
};
const SECRET = "s".repeat(64);
const EDITEUR = { data: { user: { id: "e", email: "cypriendumez@outlook.fr" } }, error: null };
const REFUS: [string, typeof session][] = [
  ["sans session", { data: { user: null }, error: null }],
  ["un coureur connecté", { data: { user: { id: "a", email: "ada@exemple.test" } }, error: null }],
  ["authentification en panne", { data: { user: null }, error: { message: "panne", status: 500 } }],
];

void (async () => {
  await test("toutes les pages de l'admin sont trouvées", () => { assert.ok(pages.length >= 11, `${pages.length} page(s)`); });
  await test("aucun autre fichier de route : il ne serait pas vérifié ici", () => {
    assert.deepEqual(fichiers.filter((f) => /\.(tsx?|jsx?)$/.test(f) && !/(^|\/)page\.tsx$/.test(f) && f !== "layout.tsx"), []);
  });
  for (const f of pages) {
    await test(`${f} : rien n'est rendu ni lu sans l'éditeur`, async () => {
      for (const [nom, s] of REFUS) { session = s; assert.deepEqual(await ouvrir(f), { rendu: null, lectures: 0 }, nom); }
    });
    await test(`${f} : l'éditeur sur un appareil non reconnu n'obtient rien non plus`, async () => {
      session = EDITEUR; process.env.ADMIN_DEVICE_SECRET = SECRET; process.env.ADMIN_DEVICE_CODE = "c".repeat(32);
      try { for (const j of [undefined, "faux"]) { jeton = j; assert.deepEqual(await ouvrir(f), { rendu: null, lectures: 0 }); } }
      finally { delete process.env.ADMIN_DEVICE_SECRET; delete process.env.ADMIN_DEVICE_CODE; jeton = undefined; }
    });
    await test(`${f} : l'éditeur passe la porte, appareil reconnu compris`, async () => {
      session = EDITEUR;
      const passe = (r: { rendu: unknown }) => assert.ok(r.rendu === LU || React.isValidElement(r.rendu), String(r.rendu));
      passe(await ouvrir(f));
      process.env.ADMIN_DEVICE_SECRET = SECRET; process.env.ADMIN_DEVICE_CODE = "c".repeat(32); jeton = signerAppareil(SECRET, "e", "mac", Date.now());
      try { passe(await ouvrir(f)); } finally { delete process.env.ADMIN_DEVICE_SECRET; delete process.env.ADMIN_DEVICE_CODE; jeton = undefined; }
    });
    await test(`${f} : la vérification est la première instruction`, () => {
      const c = readFileSync(f, "utf8").split("\n").filter((l) => !/^\s*\/\//.test(l)).join("\n");
      assert.match(c, /export default async function \w+\(.*\) \{\n  if \(!\(await gardeAdmin\(\)\)\) return null;\n/);
      assert.doesNotMatch(c, /generateMetadata/, "des métadonnées calculées partiraient sans vérification");
    });
  }
  console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
  if (fails.length) { for (const f of fails) console.log("  ✗ " + f); process.exit(1); }
  process.exitCode = 0;
})();
