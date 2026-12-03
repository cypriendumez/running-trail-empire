/**
 * LES IMAGES D'ILLUSTRATION SONT SERVIES PAR PACEVO (03/12/2026).
 *
 * Défaut d'origine (relecture de @Trésorier) : les photos Unsplash et Pexels et les icônes des sites de
 * l'Actualité (DuckDuckGo, États-Unis) étaient chargées par le navigateur du coureur, chez ces services,
 * qui recevaient son adresse IP. Les photos passent maintenant par `/img/<fournisseur>/…` (lib/images/relais) :
 * deux hôtes fixes, un chemin et des paramètres sur liste blanche, jamais autre chose qu'une image. Les
 * icônes de DuckDuckGo sont retirées (aucune condition d'utilisation publiée).
 *
 *   npx tsx tests/images-relais.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { adresseOrigine, relaierImage, viaPacevo, POIDS_MAX, FOURNISSEURS } from "../src/lib/images/relais";
import { UA_PACEVOBOT } from "../src/lib/races/robot";

let passed = 0; const fails: string[] = [];
async function test(nom: string, fn: () => void | Promise<void>) {
  try { await fn(); passed++; console.log("  ✓ " + nom); }
  catch (e) { fails.push(`${nom} — ${(e as Error).message.split("\n")[0]}`); console.log("  ✗ " + nom + "\n      " + (e as Error).message.split("\n")[0]); }
}
// Sans commentaires, sans couper `https://` (« // » précédé de « : »).
const code = (p: string) => readFileSync(p, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
const fichiers = (d: string): string[] => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? fichiers(p) : /\.(ts|tsx)$/.test(f) ? [p] : []; });
const qs = (s: string) => new URLSearchParams(s);
const U = "photo-1486218119243-13883505764c";

(async () => {
  await test("le relais n'ouvre que deux hôtes, avec un chemin et des réglages sur liste blanche", () => {
    assert.equal(adresseOrigine("unsplash", U, qs("w=900&q=75&fit=crop&crop=entropy")), `https://images.unsplash.com/${U}?w=900&q=75&fit=crop&crop=entropy`);
    assert.equal(adresseOrigine("pexels", "photos/8454901/pexels-photo-8454901.jpeg", qs("auto=compress&cs=tinysrgb&w=640")),
      "https://images.pexels.com/photos/8454901/pexels-photo-8454901.jpeg?auto=compress&cs=tinysrgb&w=640");
    // 03/12/2026 (@Trésorier, 3e passe) : plus d'icônes DuckDuckGo, aucune condition d'utilisation publiée.
    assert.deepEqual(Object.keys(FOURNISSEURS).sort(), ["pexels", "unsplash"]);
    // Tout le reste : 404, sans appel.
    for (const [f, c, q] of [
      ["autre", U, ""], ["unsplash", "photo-123", ""], ["unsplash", `../${U}`, ""], ["unsplash", `${U}/x`, ""],
      ["unsplash", U, "w=900&url=https://evil.example"], ["unsplash", U, "w=900&w=901"], ["unsplash", U, "w=9%2F00"],
      ["pexels", "photos/123/pexels-photo-456.jpeg", ""], ["icone", "lepape-info.com.ico", ""],
    ] as const) {
      assert.equal(adresseOrigine(f, c, qs(q)), null, `accepté à tort : ${f} ${c} ?${q}`);
    }
  });

  await test("le relais va chercher l'image avec l'identité de Pacevo, et ne sert qu'une image matricielle", async () => {
    const vus: { url: string; ua: string | null }[] = [];
    const repond = (status: number, type: string | null, octets = 10) => (async (url: string | URL | Request, init?: RequestInit) => {
      vus.push({ url: String(url), ua: new Headers(init?.headers).get("User-Agent") });
      return new Response(octets ? new Uint8Array(octets) : null, { status, headers: type ? { "content-type": type } : {} });
    }) as typeof fetch;
    const ok = await relaierImage("unsplash", U, qs("w=900"), { fetch: repond(200, "image/jpeg") });
    assert.equal(ok.statut, 200);
    assert.equal(ok.type, "image/jpeg");
    assert.equal(ok.cache, "public, max-age=31536000, s-maxage=31536000, immutable");
    assert.deepEqual(vus.at(-1), { url: `https://images.unsplash.com/${U}?w=900`, ua: UA_PACEVOBOT });
    // Absente chez eux : 404 sans journal ; autre refus, réseau coupé, page HTML, SVG, vide, trop lourd : 502 dit.
    const absent = await relaierImage("unsplash", U, qs(""), { fetch: repond(404, "text/html") });
    assert.deepEqual([absent.statut, absent.echec, absent.cache], [404, undefined, "public, max-age=3600, s-maxage=3600"]);
    const cas: [typeof fetch, RegExp][] = [
      [repond(503, "text/html"), /a répondu 503/],
      [(async () => { throw new TypeError("fetch failed"); }) as typeof fetch, /injoignable/],
      [repond(200, "text/html; charset=utf-8"), /non image \(text\/html\)/],
      [repond(200, "image/svg+xml"), /non image/],
      [repond(200, null), /non image \(sans type\)/],
      [repond(200, "image/png", 0), /vide/],
      [repond(200, "image/png", POIDS_MAX + 1), /au-delà de la limite/],
    ];
    for (const [f, motif] of cas) {
      const r = await relaierImage("unsplash", U, qs(""), { fetch: f });
      assert.equal(r.statut, 502, String(motif));
      assert.equal(r.corps, null);
      assert.equal(r.cache, "no-store", "une erreur ne doit pas rester un an dans le CDN");
      assert.match(r.echec ?? "", motif);
    }
    // Demande hors liste : aucun appel du tout.
    const avant = vus.length;
    assert.equal((await relaierImage("unsplash", "photo-x", qs(""), { fetch: repond(200, "image/jpeg") })).statut, 404);
    assert.equal(vus.length, avant, "une demande refusée a quand même appelé le service");
  });

  await test("la route journalise les pannes et ne sert l'image qu'avec son type, nosniff et le cache décidé", () => {
    const route = code("src/app/img/[fournisseur]/[...chemin]/route.ts");
    assert.match(route, /relaierImage\(fournisseur, chemin\.join\("\/"\), new URL\(req\.url\)\.searchParams\)/);
    assert.match(route, /if \(r\.echec\) \{\s*await journaliserEchecUneFois\(null, \{ source: "images"/);
    assert.match(route, /headers: \{ "Content-Type": r\.type, "Cache-Control": r\.cache, "X-Content-Type-Options": "nosniff" \}/);
    assert.match(route, /new Response\(null, \{ status: r\.statut, headers: \{ "Cache-Control": r\.cache \} \}\)/);
    assert.ok(!/cookies\(|getUser|createClient/.test(route), "la route d'images lit la session : rien du coureur ne doit y entrer");
  });

  await test("aucune page ne fait plus charger Unsplash, Pexels ni DuckDuckGo par le navigateur", () => {
    assert.equal(viaPacevo(`https://images.unsplash.com/${U}?w=1`), `/img/unsplash/${U}?w=1`);
    assert.equal(viaPacevo("https://icons.duckduckgo.com/ip3/a.fr.ico"), "https://icons.duckduckgo.com/ip3/a.fr.ico");
    assert.equal(viaPacevo("/hero.jpg"), "/hero.jpg");
    // Exceptions, chacune justifiée : le relais lui-même ; l'image de partage d'un article (lue par les
    // réseaux sociaux, jamais par le navigateur du lecteur) ; les visuels de l'Actualité donnés à
    // `next/image`, que l'optimiseur de Next va chercher côté serveur puis sert depuis notre domaine.
    const EXCEPTIONS: Record<string, RegExp> = {
      "src/lib/images/relais.ts": /./,
      "src/app/blog/posts.ts": /^\s*return \{ url: `https:\/\/images\.unsplash\.com\/\$\{id\}\?w=\$\{LARGEUR_PARTAGE\}/,
      "src/components/community/CommunityFeed.tsx": /^const (UN|PX) = \(id: (string|number)\) => `https:\/\/images\.(unsplash|pexels)\.com\//,
    };
    const fautes: string[] = [];
    for (const p of fichiers("src")) {
      code(p).split("\n").forEach((ligne, i) => {
        if (!/images\.unsplash\.com|images\.pexels\.com|icons\.duckduckgo\.com/.test(ligne)) return;
        if (EXCEPTIONS[p]?.test(ligne)) return;
        fautes.push(`${p}:${i + 1}`);
      });
    }
    assert.deepEqual(fautes, [], "une image est de nouveau chargée chez un tiers par le navigateur");
    // Les visuels de l'Actualité ne vont QUE dans `<Image>` (optimiseur), jamais dans un <img> brut ; et
    // aucune pré-connexion (elle ouvre déjà une connexion depuis le navigateur, donc donne l'adresse IP).
    const feed = code("src/components/community/CommunityFeed.tsx");
    assert.match(feed, /<Image src=\{photo\} alt="" fill/);
    assert.ok(!/<img[^>]*src=\{photo\}|unoptimized/.test(feed), "un visuel de l'Actualité contourne l'optimiseur");
    assert.ok(!fichiers("src").some((p) => /rel="preconnect" href="https:\/\/(images\.(unsplash|pexels)\.com|icons\.duckduckgo\.com)/.test(code(p))),
      "une pré-connexion vers Unsplash, Pexels ou DuckDuckGo est revenue");
    // Ni chez DuckDuckGo, ni par notre relais : l'Actualité n'a plus d'icône de source (initiale à la place).
    assert.match(code("src/lib/news/actualites.ts"), /favicon: "",/);
    assert.ok(!fichiers("src").some((p) => /\/img\/icone|icons\.duckduckgo/.test(code(p))), "les icônes de DuckDuckGo sont revenues");
  });

  console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
  if (fails.length) { for (const f of fails) console.log("  ✗ " + f); process.exit(1); }
})();
