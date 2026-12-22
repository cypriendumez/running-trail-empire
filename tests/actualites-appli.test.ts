/**
 * L'APPLI DES STORES NE LIT JAMAIS GOOGLE ACTUALITÉS (décision de Cyprien, 22/12/2026).
 * Le flux de Google est réservé à un usage personnel et non commercial. Le site le garde.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { collecterFil, collecterFilAppli, filActualitesDate, filAppliDate, langueFilAppli, type Item } from "../src/lib/news/actualites";
import type { Lang } from "../src/lib/i18n/base";

let passed = 0;
const fails: string[] = [];
async function test(nom: string, fn: () => void | Promise<void>) {
  try { await fn(); passed++; console.log(`  ✓ ${nom}`); }
  catch (e) { fails.push(`${nom} — ${(e as Error).message}`); console.log(`  ✗ ${nom}`); }
}
const sansCommentaires = (f: string) => readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
const JOUR = Date.UTC(2026, 11, 22, 12);

(async () => {
  console.log("Actualité : l'appli sans Google");
  const vraiFetch = globalThis.fetch;
  let urls: string[] = [];
  globalThis.fetch = (async (u: string | URL | Request) => {
    const url = String(u); urls.push(url);
    const lien = url.includes("news.google.com") ? "https://news.google.com/rss/articles/abc" : `${new URL(url).origin}/article`;
    return new Response(`<rss><item><title>Trail marathon ${new URL(url).hostname}</title><link>${lien}</link><pubDate>${new Date(JOUR).toUTCString()}</pubDate></item></rss>`);
  }) as typeof fetch;

  await test("aucune langue de l'appli n'interroge Google, et le fil n'est jamais vide", async () => {
    for (const lang of ["fr", "en", "de", "es", "pt"] as Lang[]) {
      urls = [];
      const items = await collecterFilAppli("all", lang, JOUR);
      assert.ok(urls.length > 0, `${lang} : aucun média interrogé`);
      assert.ok(!urls.some((u) => /google/.test(u)), `${lang} : Google est interrogé`);
      assert.ok(items.length > 0, `${lang} : fil vide`);
      assert.ok(!items.some((i) => /google/.test(i.link)), `${lang} : un lien Google dans l'appli`);
    }
  });
  await test("l'appli ne montre aucun article de plus de trente jours", async () => {
    assert.ok((await collecterFilAppli("all", "fr", JOUR + 29 * 86400000)).length > 0, "un article de 29 jours est jeté");
    assert.equal((await collecterFilAppli("all", "fr", JOUR + 31 * 86400000)).length, 0, "un article de 31 jours passe pour récent");
  });
  await test("le site, lui, garde Google Actualités", async () => {
    urls = [];
    await collecterFil("all", "fr");
    assert.ok(urls.some((u) => /news\.google\.com/.test(u)), "le site a perdu Google Actualités");
  });
  globalThis.fetch = vraiFetch;

  await test("le fil du site gardé en mémoire n'est jamais servi à l'appli, ni l'inverse", async () => {
    const art = (title: string): Item => ({ title, source: "S", link: "https://ex.fr/1", date: "", domain: "ex.fr", favicon: "", langue: "fr" });
    const interdit = async () => { throw new Error("collecte inattendue"); };
    await filActualitesDate("ultra", "fr", JOUR, interdit as never, async () => ({ items: [art("site")], at: JOUR }));
    const a = await filAppliDate("ultra", "fr", JOUR, interdit as never, async () => ({ items: [art("appli")], at: JOUR }));
    assert.equal(a.items[0].title, "appli");
    const s = await filActualitesDate("ultra", "fr", JOUR, interdit as never, interdit as never);
    assert.equal(s.items[0].title, "site");
  });

  await test("la page et le navigateur demandent bien le fil de l'appli", () => {
    assert.equal(langueFilAppli("de"), "en");
    const page = sansCommentaires("src/app/dashboard/actualite/page.tsx");
    assert.match(page, /const appli = estAppliNativeUA\(\(await headers\(\)\)\.get\("user-agent"\)\);/);
    assert.match(page, /appli \? filAppliDate\("all", lang\) : filActualitesDate\("all", lang\)/);
    assert.match(page, /<FilDuServeur lang=\{lang\} appli=\{appli\} \/>/);
    assert.match(sansCommentaires("src/components/community/CommunityFeed.tsx"), /estAppliNative\(\)\s*\? fetch\(`\/api\/community\/news\?cat=\$\{c\}&lang=\$\{l\}&appli=1`\)/);
    const route = sansCommentaires("src/app/api/community/news/route.ts");
    assert.match(route, /searchParams\.get\("appli"\) === "1"/);
    assert.match(route, /const items = appli\s*\? sansTexte\(\(await filAppliDate\(/);
    const lib = sansCommentaires("src/lib/news/actualites.ts");
    // Chaque garde de l'appli collecte SON fil, sous SA clé, et le fil de l'appli lit ces gardes-là.
    assert.match(lib, /const filAppliParTranche = unstable_cache\(async [^{]*\{\s*const items = await collecterFilAppli\(cat, lang\);[^}]*\}, \["fil-appli-tranche-v1"\]/);
    assert.match(lib, /const filAppliPartage = unstable_cache\(async [^{]*\{\s*const items = await collecterFilAppli\(cat, lang\);[\s\S]{0,160}?\["fil-appli-partage-v1"\]/);
    const filAppli = lib.slice(lib.indexOf("export async function filAppliDate("), lib.indexOf("async function servirFil("));
    assert.match(filAppli, /collecte = filAppliParTranche,/);
    assert.match(filAppli, /Promise<FilDate> = filAppliPartage,/);
    // Si le serveur n'a pas reconnu l'appli, son fil Google n'entre pas dans la mémoire.
    assert.match(sansCommentaires("src/components/community/CommunityFeed.tsx"), /!\(estAppliNative\(\) && porteGoogle\(initial\)\) && !frais\(/);
  });

  console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
  if (fails.length) { for (const f of fails) console.log("  ✗ " + f); process.exit(1); }
})();
