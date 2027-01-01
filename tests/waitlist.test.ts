/**
 * LISTE D'ATTENTE (avant-lancement).
 *
 * Elle doit : bâtir une audience SANS rien encaisser, n'annoncer AUCUNE remise (l'offre
 * fondateur a été retirée de la page le 21/12/2026, du code le 25/12/2026), exister dans les cinq langues, et être réellement montée sur la
 * landing en réutilisant la capture d'e-mails existante.
 *
 *   npx tsx tests/waitlist.test.ts
 */
import { existsSync, readFileSync } from "node:fs";
import { WAITLIST_I18N } from "../src/components/landing/waitlistI18n";

let ko = 0;
const fail = (q: string, d = "") => { ko++; console.log(`  ✗ ${q}${d ? "\n      " + d : ""}`); };
const sansComm = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").split("\n").map((l) => l.replace(/(^|[^:])\/\/.*$/, "$1")).join("\n");

// ── 1. L'offre fondateur n'existe plus dans le code (Cyprien, 25/12/2026) ─────
let n = 0;
if (existsSync("src/lib/brand/waitlist.ts")) fail("l'offre fondateur est revenue dans le code", "src/lib/brand/waitlist.ts");
n += 1;
console.log("  ✓ aucune offre fondateur dans le code");

// ── 2. Cinq langues, et AUCUNE remise promise (offre retirée le 21/12/2026) ───
// ⚠️ L'offre « −30 % la 1ʳᵉ année pour les 100 premiers » a été retirée de la page à la
// demande de Cyprien. Un texte qui annonce encore une remise ferait une nouvelle promesse
// écrite à chaque inscrit, qu'il faudrait honorer au lancement.
const remiseAnnoncee = /\{remise\}|\{places\}|%|fondateur|founder|gründer|fundador/i;
let l = 0;
for (const lg of ["fr", "en", "de", "es", "pt"] as const) {
  const b = WAITLIST_I18N[lg];
  if (!b) { fail(`langue ${lg} absente`); continue; }
  for (const k of ["eyebrow", "title", "subtitle", "b1", "b2", "note"] as const) {
    if (!b[k] || b[k].trim().length < 2) fail(`${lg} : clé ${k} vide`);
  }
  for (const [k, v] of Object.entries(b)) {
    if (remiseAnnoncee.test(v)) fail(`${lg} : la clé ${k} annonce encore une remise ou une offre fondateur`, v);
  }
  l++;
}
console.log(`  ✓ textes : ${l} langues, aucune remise annoncée`);

// ── 3. Le composant n'affiche aucune offre et réutilise la capture existante ─
let c = 0;
const sec = sansComm(readFileSync("src/components/WaitlistSection.tsx", "utf8"));
if (/OFFRE_FONDATEUR|remisePct|L\.offer/.test(sec)) fail("la section affiche encore l'offre fondateur", "retirée de la page le 21/12/2026");
if (!/NewsletterSignup/.test(sec)) fail("la section ne réutilise pas la capture d'e-mails existante", "elle réinventerait le stockage/l'accusé");
// ⚠️ L'ancre est le point d'arrivée du lien de bio (pacevo.fr/#liste-attente) : sans elle,
// le clic tombe en haut de page et l'inscrit doit chercher le formulaire.
if (!/id="liste-attente"/.test(sec)) fail("la section n'a pas d'ancre #liste-attente", "le lien de bio ne pointerait pas sur le formulaire");
c += 3;

// ── 4. Réellement montée sur la landing ──────────────────────────────────────
const landing = sansComm(readFileSync("src/app/(accueil)/page.tsx", "utf8"));
if (!/<WaitlistSection\s*\/>/.test(landing)) fail("la liste d'attente n'est pas montée sur la landing");
if (!/import \{ WaitlistSection \}/.test(landing)) fail("WaitlistSection n'est pas importée dans la landing");
c += 2;

// ── 5. La capture reste GRATUITE : elle poste vers /subscribe, pas vers un paiement ─
const capture = sansComm(readFileSync("src/components/NewsletterSignup.tsx", "utf8"));
if (!/\/api\/newsletter\/subscribe/.test(capture)) fail("la capture ne vise plus /api/newsletter/subscribe");
if (/stripe|checkout|payment|paiement/i.test(sec)) fail("la liste d'attente touche au paiement", "elle ne doit QUE collecter des e-mails avant le lancement");
c += 2;
console.log(`  ✓ montage & réutilisation : ${c} contrôles (source unique, landing, capture gratuite)`);

console.log(`\n${n + l + c} contrôles liste d'attente · ${ko} problème(s)`);
process.exit(ko ? 1 : 0);
