/**
 * LES ANGLES MORTS DE `tests/i18n.test.ts` (16/12/2026).
 *
 * Le relevé historique passait au vert alors que des écrans entiers restaient en français
 * pour un coureur anglais, allemand, espagnol ou portugais. Audit du 16/12/2026, cinq trous :
 *
 *   1. Un composant SANS accolade dans son JSX était avalé tout entier par le remplacement
 *      des `{…}` : la page 404 et l'encart « Le Club arrive » étaient invisibles.
 *   2. Un texte avec `&apos;` contient un `;`, donc il passait pour du code : le paragraphe
 *      d'aide des segments (« Les segments se détectent… ») était ignoré.
 *   3. Seuls `label=`, `title=`, `alt=`… étaient lus. `libelle="Allure"`, `titre="Vitesse"`
 *      (le survol 3D) et les objets `{ label: "Temps" }` (les chiffres d'une séance)
 *      passaient au travers.
 *   4. `toast.error("…")` n'était pas lu (le motif attendait `toast(`, sans le point).
 *   5. Les nombres : `.replace(".", ",")` forçait la virgule française pour tout le monde
 *      (« 10,52 km » chez un anglophone), et `toLocaleString("fr-FR")` le mois français.
 *
 * Plus deux contrôles de contenu : la vitrine (`computeTrophies`) rendait ses trophées en
 * français, et la page de tarifs affichait tels quels les refus français du serveur.
 *
 *   npx tsx tests/i18n-angles-morts.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { computeTrophies, type TrophyWorkout } from "../src/lib/trophies/compute";
import { REFUS_PAIEMENT, texteRefusPaiement } from "../src/lib/billing/checkoutI18n";
import { BADGE_T } from "../src/components/gamification/leaguesBadgesI18n";
import { CH_T } from "../src/components/gamification/leaguesI18n";
import { fmtKmh } from "../src/lib/activities/vitesse";
import { T } from "../src/lib/i18n/translations";
import { AUTH } from "../src/components/auth/authI18n";
import { SOCLE_T } from "../src/components/social/SocialHub";
import { TB as TRAIL_I18N } from "../src/components/trail/trailI18n";
import { erreurServeur, messageApi, CODES_ERREUR } from "../src/lib/i18n/erreurServeur";
import { PHASES_I18N, nomPhase } from "../src/lib/plans/phasesI18n";
import { PLANS_I18N } from "../src/app/dashboard/plans/plansI18n";
import { genererPlan, PROGRAMMES } from "../src/lib/plans/catalogue";
import { chiffresActivite } from "../src/components/social/ProfilAthlete";
import { statLine } from "../src/lib/social/feed";
import { causeStable } from "../src/lib/journal/echecServeur";
import { sansAdresse } from "../src/lib/journal/sansAdresse";
const AUTH_FR_LOGIN = AUTH.fr.login.subtitle;

const ROOT = join(import.meta.dirname, "..");
let passed = 0;
const fails: string[] = [];
function test(name: string, fn: () => void) {
  try { fn(); passed++; console.log(`  ✓ ${name}`); }
  catch (e) { fails.push(`${name} — ${(e as Error).message.split("\n").slice(0, 14).join("\n      ")}`); console.log(`  ✗ ${name}`); }
}

// ── Périmètre : les mêmes écrans que tests/i18n.test.ts ─────────────────────────
// L'admin n'a qu'un lecteur, francophone ; les `*I18n.*` SONT la traduction ; les routes
// d'API et les bancs `preview-*` n'affichent rien à l'athlète.
const HORS_PERIMETRE = /\/admin\/|I18n\.tsx?$|\/preview-|\/api\/|\.test\./;
function ecrans(dir: string, out: string[] = []): string[] {
  for (const e of readdirSync(dir)) {
    const p = join(dir, e);
    if (statSync(p).isDirectory()) ecrans(p, out);
    else if (p.endsWith(".tsx") && !HORS_PERIMETRE.test(p)) out.push(p);
  }
  return out;
}
const FICHIERS = ecrans(join(ROOT, "src")).map((f) => relative(ROOT, f));
/** Modules `.ts` qui fabriquent du texte affiché, corrigés le 16/12/2026 : ils ne rechutent pas. */
const MODULES_AFFICHES = ["src/lib/trophies/compute.ts", "src/lib/activities/vitesse.ts", "src/lib/social/feed.ts"];

// ── Préparation du code : sans commentaires, sans tables de langue ──────────────
function sansCommentaires(c: string): string {
  return c
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "))
    // `//` en début de ligne ou après un blanc seulement : `https://` et `"//"` survivent.
    .split("\n").map((l) => l.replace(/(^|\s)\/\/.*$/, "$1")).join("\n");
}

/**
 * Efface la VALEUR de chaque clé de langue (`fr: "…"`, `de: { … }`, `"pt": [ … ]`) : c'est la
 * traduction elle-même, son français n'est pas un oubli. Le comptage d'accolades saute les
 * chaînes, sinon une accolade dans un texte décalerait toute la suite.
 */
function sansTablesDeLangue(c: string): string {
  const out = c.split("");
  const effacer = (i: number, j: number) => { for (let k = i; k <= j && k < c.length; k++) if (out[k] !== "\n") out[k] = " "; };
  const re = /(?:^|[\s{,(])["']?(?:fr|en|de|es|pt)["']?\s*:\s*/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(c))) {
    const i = m.index + m[0].length;
    const ch = c[i];
    if (ch === '"' || ch === "'" || ch === "`") {
      let j = i + 1;
      while (j < c.length && c[j] !== ch) { if (c[j] === "\\") j++; j++; }
      effacer(i, j);
    } else if (ch === "{" || ch === "[" || ch === "(") {
      let prof = 0, j = i, q: string | null = null;
      for (; j < c.length; j++) {
        const x = c[j];
        if (q) { if (x === "\\") j++; else if (x === q) q = null; continue; }
        if (x === '"' || x === "'" || x === "`") { q = x; continue; }
        if ("{[(".includes(x)) prof++;
        else if ("}])".includes(x) && --prof === 0) break;
      }
      effacer(i, j);
    } else {
      let j = i;
      while (j < c.length && c[j] !== "\n" && c[j] !== ",") j++;
      effacer(i, j - 1);
    }
  }
  return out.join("");
}

/**
 * Efface les MÉTADONNÉES de référencement (`export const metadata = {…}`, `generateMetadata`) :
 * le titre et la description que lit Google sur les pages publiques indexées sont écrits pour
 * le site français (locale fr_FR déclarée dans le layout racine). Ce n'est pas un écran ; leur
 * traduction suppose des URL par langue (hreflang), un autre chantier. Les titres d'ONGLET des
 * écrans du compte, eux, sont traduits (`titresPages`) et contrôlés plus bas.
 */
function sansMetadonnees(c: string): string {
  const out = c.split("");
  for (const m of c.matchAll(/export const metadata\b[^=]*=\s*|export (?:async )?function generateMetadata\b[^{]*/g)) {
    let i = (m.index ?? 0) + m[0].length;
    while (i < c.length && c[i] !== "{") i++;
    let prof = 0, q: string | null = null, j = i;
    for (; j < c.length; j++) {
      const x = c[j];
      if (q) { if (x === "\\") j++; else if (x === q) q = null; continue; }
      if (x === '"' || x === "'" || x === "`") { q = x; continue; }
      if (x === "{") prof++;
      else if (x === "}" && --prof === 0) break;
    }
    for (let k = i; k <= j && k < c.length; k++) if (out[k] !== "\n") out[k] = " ";
  }
  return out.join("");
}

const ENTITES: Record<string, string> = { "&apos;": "'", "&rsquo;": "’", "&nbsp;": " ", "&amp;": "&", "&laquo;": "«", "&raquo;": "»", "&quot;": "\"", "&hellip;": "…", "&mdash;": "—", "&ndash;": "–", "&lt;": "<", "&gt;": ">" };
const decoder = (s: string) => s.replace(/&[a-z]+;/g, (e) => ENTITES[e] ?? e);

// ── Ce qui se lit comme du texte humain écrit en dur ────────────────────────────
const ACCENTS = /[àâäéèêëîïôöùûüçœ]/i;
const MOTS_FR = /\b(le|la|les|un|une|des|du|au|aux|ton|ta|tes|mon|ma|mes|pour|avec|sur|dans|par|sans|est|sont|tu|vous|plus|moins|aucun|aucune|rien|tout|voir|retour|semaine|jours?|allure|objectif|profil|page|accueil|introuvable|indisponible|connexion|chargement|enregistrer|annuler|recommencer|vitesse|vue|carte|suivi|record|temps|plat|coureurs?|passages|restants|maître|erreur|réessaie)\b/i;
/** Une phrase : au moins deux mots dont un en minuscules de 3 lettres ou plus. */
const PHRASE = /^(?=.*\s)(?=.*(?:^|\s)[a-zà-ÿ]{3,})/u;
const estTexteFrancais = (t: string) => ACCENTS.test(t) || MOTS_FR.test(t);
const estTexteEcrit = (t: string) => estTexteFrancais(t) || PHRASE.test(t);
/** Morceaux d'expression que le découpage du JSX peut ramasser : pas du texte affiché. */
const CODE = /[⇒≷]|&&|\|\||;|=|["`]|\?\.|\w\(|\(\s*$|^\s*[)\]:?,.]|\?\s*[[(]?\s*$|\s\?\s[^?]*\s:\s|\breturn\b|\bconst\b/;

type Releve = { fichier: string; ligne: number; texte: string };
function ligneDe(code: string, index: number) { return code.slice(0, index).split("\n").length; }

function releverFichier(fichier: string): { jsx: Releve[]; attributs: Releve[]; proprietes: Releve[]; messages: Releve[] } {
  const brut = readFileSync(join(ROOT, fichier), "utf8");
  const code = sansMetadonnees(sansTablesDeLangue(sansCommentaires(brut)));
  const r = { jsx: [] as Releve[], attributs: [] as Releve[], proprietes: [] as Releve[], messages: [] as Releve[] };

  // (1)(2) Texte entre deux balises, ou avant une accolade. Les flèches et comparaisons
  // sont neutralisées d'abord pour que leur `>` n'ouvre pas un faux texte.
  const neutre = code.replace(/=>/g, "⇒").replace(/>=|<=/g, "≷");
  for (const m of neutre.matchAll(/(?<![-\w)\]])>([^<>{}]+)(?=[<{])/g)) {
    const t = decoder(m[1]).trim().replace(/\s+/g, " ");
    if (!/\p{L}{2}/u.test(t) || CODE.test(t)) continue;
    if (estTexteEcrit(t)) r.jsx.push({ fichier, ligne: ligneDe(neutre, m.index), texte: t });
  }
  // (3) Attributs qui s'affichent, y compris les props maison des composants.
  for (const m of code.matchAll(/\b(label|title|alt|placeholder|aria-label|libelle|titre|sous|texte|hint|description|detail|tooltip|message|sousTitre|cta)\s*=\s*"([^"]+)"/g)) {
    if (estTexteFrancais(m[2])) r.attributs.push({ fichier, ligne: ligneDe(code, m.index), texte: `${m[1]}="${m[2]}"` });
  }
  // (3) Propriétés d'objet qui finissent à l'écran (`{ label: "Temps" }`), hors tables de langue.
  for (const m of code.matchAll(/\b(label|titre|title|libelle|detail|description|sub|sous|texte|hint|message|msg|desc|name|nom|unite|unit)\s*:\s*"([^"]+)"/g)) {
    if (estTexteFrancais(m[2])) r.proprietes.push({ fichier, ligne: ligneDe(code, m.index), texte: `${m[1]}: "${m[2]}"` });
  }
  // (4) Messages éphémères : toasts, erreurs posées dans l'état, boîtes du navigateur.
  for (const m of code.matchAll(/\b(toast(?:\.\w+)?|setErreur|setError|setMsg|setMessage|setStatus|alert|confirm)\(\s*["'`]([^"'`]+)["'`]/g)) {
    if (estTexteEcrit(m[2])) r.messages.push({ fichier, ligne: ligneDe(code, m.index), texte: `${m[1]}("${m[2]}")` });
  }
  return r;
}

/**
 * NOMS PROPRES ET TEXTES VOLONTAIREMENT FIXES — jamais traduits, la raison en face.
 * Clé : `fichier :: texte relevé`.
 */
const PERMIS: Record<string, string> = {
  "src/components/settings/SettingsView.tsx :: intervals.icu / Garmin": "noms de services",
  "src/app/dashboard/sync/page.tsx :: Garmin · COROS · Polar via": "noms de marques",
  "src/components/trail/TrailBuilder.tsx :: name: \"Tour du Mont-Blanc\"": "nom de lieu (itinéraire célèbre)",
  "src/components/trail/TrailBuilder.tsx :: name: \"GR10 Pyrénées\"": "nom de lieu (itinéraire célèbre)",
  "src/components/trail/TrailBuilder.tsx :: name: \"GR34 Sentier des Douaniers\"": "nom de lieu (itinéraire célèbre)",
  "src/components/trail/TrailBuilder.tsx :: name: \"Gorges du Verdon (GR4)\"": "nom de lieu (itinéraire célèbre)",
  "src/components/trail/TrailBuilder.tsx :: name: \"Sentier du Littoral\"": "nom de lieu (itinéraire célèbre)",
  "src/components/layout/MobileTabBar.tsx :: Espace coach": "lien vers /admin, visible du seul éditeur (francophone)",
  "src/app/opengraph-image.tsx :: VFC au réveil, sommeil profond, fréquence cardiaque, dénivelé, charge": "image de partage unique, déclarée fr_FR (voir tests/i18n.test.ts)",
  "src/app/opengraph-image.tsx :: alt=\"Pacevo — « Pace Your Evolution » : VFC au réveil, sommeil, fréquence cardiaque, dénivelé, charge\"": "texte alternatif de cette même image (voir tests/i18n.test.ts)",
};

/**
 * CHANTIERS D'AUTRES BRANCHES (16/12/2026) — fichiers que cette branche n'a pas le droit de
 * toucher, pour ne pas entrer en conflit avec un travail en cours ailleurs. Leur dette est
 * RECENSÉE ici, texte par texte ; elle ne peut que diminuer. Une entrée corrigée par l'autre
 * branche est signalée (à retirer), sans faire échouer la suite : c'est le travail attendu.
 */
const CHANTIERS_EN_COURS: Record<string, string[]> = {
  // Vidé le 16/12/2026 (branche fix/finitions-langues) : l'encart « Le Club arrive » de
  // SocialHub, les `label: "Randonnée"`/`"Vélo"` du Trail Builder et le `toast.error("Erreur")`
  // des Paramètres sont traduits ou retirés. Une rechute fait rougir les tests ci-dessous.
};

/** Fichiers MORTS (importés nulle part) : leur texte n'atteint aucun écran. Le test vérifie qu'ils le restent. */
// ShoppingHub, le seul qui y figurait, est supprimé (17/12/2026) : `tests/coach.test.ts` vérifie qu'il ne revient pas.
const FICHIERS_MORTS: string[] = [];

/**
 * Textes de repli par identifiant : `leagues/page.tsx` nomme ses badges et défis en
 * français, et `LeaguesHub` les remplace par `BADGE_T[lang][id]` / `CH_T[lang][id]`. Le
 * français n'y est qu'un repli — que le test de couverture ci-dessous rend inatteignable.
 */
const REPLIS_PAR_IDENTIFIANT = ["src/app/dashboard/leagues/page.tsx"];

// ─────────────────────────────────────────────────────────────────────────────
console.log("\nI18N — les angles morts du premier relevé");

const releves = FICHIERS.filter((f) => !FICHIERS_MORTS.includes(f) && !REPLIS_PAR_IDENTIFIANT.includes(f)).map(releverFichier);
const tous = releves.flatMap((r) => [...r.jsx, ...r.attributs, ...r.proprietes, ...r.messages]);
const cle = (r: Releve) => `${r.fichier} :: ${r.texte}`;
const dansChantier = (r: Releve) => (CHANTIERS_EN_COURS[r.fichier] ?? []).includes(r.texte);
const nonRecenses = tous.filter((r) => !(cle(r) in PERMIS) && !dansChantier(r));
const montrer = (rs: Releve[]) => rs.slice(0, 40).map((r) => `\n    ${r.fichier}:${r.ligne}  « ${r.texte} »`).join("");

test("aucun texte en dur dans le JSX, même sans accolade ni avec une apostrophe `&apos;`", () => {
  const x = nonRecenses.filter((r) => releves.some((v) => v.jsx.includes(r)));
  assert.equal(x.length, 0, `${x.length} texte(s) en dur :${montrer(x)}`);
});

test("aucun attribut affiché en dur (libelle=, titre=, sous=… compris)", () => {
  const x = nonRecenses.filter((r) => releves.some((v) => v.attributs.includes(r)));
  assert.equal(x.length, 0, `${x.length} attribut(s) en français :${montrer(x)}`);
});

test("aucune propriété d'objet affichée en dur hors d'une table de langue (`{ label: \"Temps\" }`)", () => {
  const x = nonRecenses.filter((r) => releves.some((v) => v.proprietes.includes(r)));
  assert.equal(x.length, 0, `${x.length} propriété(s) en français :${montrer(x)}`);
});

test("aucun toast ni message d'erreur écrit en dur (`toast.error(\"…\")` compris)", () => {
  const x = nonRecenses.filter((r) => releves.some((v) => v.messages.includes(r)));
  assert.equal(x.length, 0, `${x.length} message(s) en dur :${montrer(x)}`);
});

test("les textes permis existent encore (la liste ne garde rien de périmé)", () => {
  const vus = new Set(tous.map(cle));
  const perimes = Object.keys(PERMIS).filter((k) => !vus.has(k));
  assert.equal(perimes.length, 0, `entrée(s) à retirer de PERMIS : ${perimes.join(" | ")}`);
  // Les chantiers des autres branches : un texte disparu est une bonne nouvelle, on le dit.
  for (const [f, textes] of Object.entries(CHANTIERS_EN_COURS)) {
    for (const t of textes) if (!tous.some((r) => r.fichier === f && r.texte === t)) console.log(`    (info) corrigé ailleurs, à retirer de CHANTIERS_EN_COURS : ${f} « ${t} »`);
  }
});

test("un fichier « mort » n'est importé nulle part (sinon son français arriverait à l'écran)", () => {
  for (const mort of FICHIERS_MORTS) {
    const nom = mort.replace(/^src\//, "@/").replace(/\.tsx$/, "");
    const base = mort.split("/").pop()!.replace(/\.tsx$/, "");
    const importeurs = FICHIERS.concat(MODULES_AFFICHES).filter((f) => f !== mort)
      .filter((f) => { const c = readFileSync(join(ROOT, f), "utf8"); return c.includes(`"${nom}"`) || new RegExp(`from\\s+"\\./${base}"`).test(c); });
    assert.deepEqual(importeurs, [], `${mort} est de nouveau importé : traduis-le avant`);
  }
});

console.log("\nNOMBRES ET DATES — le format suit la langue");

test("aucune virgule décimale forcée (`.replace(\".\", \",\")`) dans un écran", () => {
  const x: string[] = [];
  for (const f of [...FICHIERS, ...MODULES_AFFICHES]) {
    if (FICHIERS_MORTS.includes(f)) continue;
    const code = sansCommentaires(readFileSync(join(ROOT, f), "utf8"));
    for (const m of code.matchAll(/\.replace\(\s*(?:"\."|'\.'|\/\\\.\/g?)\s*,\s*["']\s*,\s*["']\s*\)/g)) x.push(`${f}:${ligneDe(code, m.index)}`);
  }
  // Plus aucune exception depuis le 16/12/2026 : le profil d'un ami (ProfilAthlete), le
  // compositeur et le fil (SocialHub, lib/social/feed) écrivaient « 10,00 km » à un anglophone.
  assert.equal(x.length, 0, `virgule forcée : ${x.join(", ")} — utilise fmtNombre(v, lang, n) (lib/i18n/nombres)`);
});

test("aucune date ni nombre formaté en `fr-FR` codé en dur dans un écran", () => {
  const x: string[] = [];
  for (const f of [...FICHIERS, ...MODULES_AFFICHES]) {
    const code = sansCommentaires(readFileSync(join(ROOT, f), "utf8"));
    for (const m of code.matchAll(/(?:toLocale(?:Date|Time)?String|Intl\.(?:DateTimeFormat|NumberFormat))\(\s*["'](?:fr|fr-FR)["']/g)) x.push(`${f}:${ligneDe(code, m.index)}`);
  }
  assert.equal(x.length, 0, `locale française forcée : ${x.join(", ")}`);
});

test("la vitesse à vélo suit la langue (19.2 km/h en anglais, 19,2 en français)", () => {
  assert.equal(fmtKmh(19.24, "en"), "19.2 km/h");
  assert.equal(fmtKmh(19.24, "fr"), "19,2 km/h");
});

console.log("\nCONTENUS — la vitrine, les badges, les refus de paiement");

const W = (p: Partial<TrophyWorkout>): TrophyWorkout => ({ date: "2026-11-02", sport: "Run", distance_km: 10.2, duration_seconds: 2700, elevation_gain_m: 120, ...p });
const SEANCES: TrophyWorkout[] = [
  W({ date: "2026-10-05", distance_km: 21.3, duration_seconds: 6300, elevation_gain_m: 640 }),
  W({ date: "2026-10-12" }), W({ date: "2026-10-19" }), W({ date: "2026-10-26", distance_km: 120 }),
];

test("la vitrine parle la langue du coureur : aucun mot français dans ses trophées en allemand", () => {
  const de = computeTrophies(SEANCES, [], [], "2026-12-16", "de");
  assert.ok(de.length >= 4, `prémisse : ${de.length} trophée(s) seulement`);
  const textes = de.flatMap((t) => [t.label, t.value, t.detail ?? ""]);
  const francais = textes.filter((t) => /\b(le|du|semaines?|sortie|parcourus|enregistré|série|dénivelé|Plus|Meilleure|octobre|novembre)\b/i.test(t));
  assert.deepEqual(francais, [], "du français reste dans la vitrine allemande");
  assert.ok(textes.some((t) => /Oktober/.test(t)), "les mois ne sont pas écrits en allemand");
});

test("la vitrine écrit ses nombres à la manière de la langue (point en anglais, virgule en français)", () => {
  const en = computeTrophies(SEANCES, [], [], "2026-12-16", "en").find((t) => t.id === "record-distance");
  const fr = computeTrophies(SEANCES, [], [], "2026-12-16", "fr").find((t) => t.id === "record-distance");
  assert.equal(en?.value, "120.0 km");
  assert.equal(fr?.value, "120,0 km");
  assert.equal(fr?.label, "Plus longue sortie", "le français a changé de libellé");
});

test("chaque badge et chaque défi des ligues a sa traduction : le repli français n'est jamais atteint", () => {
  const page = readFileSync(join(ROOT, "src/app/dashboard/leagues/page.tsx"), "utf8");
  const badges = [...page.matchAll(/badge\("(\w+)"/g)].map((m) => m[1]);
  const defis = [...page.matchAll(/\{ id: "(\w+)", icon:/g)].map((m) => m[1]);
  assert.ok(badges.length >= 50 && defis.length >= 15, `prémisse : ${badges.length} badges, ${defis.length} défis relevés`);
  for (const l of ["en", "de", "es", "pt"] as const) {
    const sansBadge = badges.filter((id) => !(BADGE_T as Record<string, Record<string, unknown>>)[l]?.[id]);
    const sansDefi = defis.filter((id) => !(CH_T as Record<string, Record<string, unknown>>)[l]?.[id]);
    assert.deepEqual([...sansBadge, ...sansDefi], [], `${l} : badge(s)/défi(s) sans traduction`);
  }
});

test("la page de tarifs traduit chaque refus du serveur, sans afficher son français tel quel", () => {
  const route = sansCommentaires(readFileSync(join(ROOT, "src/app/api/stripe/checkout/route.ts"), "utf8"));
  const codes = [...route.matchAll(/code: "(\w+)"/g)].map((m) => m[1]);
  const erreurs = [...route.matchAll(/NextResponse\.json\(\s*\{\s*(?:\/\/[^\n]*\n\s*)*(code|error)/g)].length;
  assert.ok(codes.length >= 6, `prémisse : ${codes.length} code(s) relevé(s) dans la route`);
  assert.ok(erreurs >= 8, `prémisse : ${erreurs} réponse(s) d'erreur relevée(s)`);
  // Chaque refus de la route porte un code (la 401 renvoie vers l'inscription, sans message).
  const sansCode = [...route.matchAll(/NextResponse\.json\(\s*\{\s*error:[^}]*\}/g)].map((m) => m[0]).filter((s) => !/code:/.test(s) && !/Unauthorized/.test(s));
  assert.deepEqual(sansCode, [], "un refus du paiement n'a pas de code : la page l'afficherait en français");
  for (const l of ["fr", "en", "de", "es", "pt"] as const) {
    for (const c of new Set([...codes, "reseau"])) assert.ok(REFUS_PAIEMENT[l][c as keyof (typeof REFUS_PAIEMENT)["fr"]], `${l} : pas de texte pour le code « ${c} »`);
  }
  assert.equal(texteRefusPaiement("de", "ferme", "Le paiement n'est pas encore ouvert."), REFUS_PAIEMENT.de.ferme);
  assert.equal(texteRefusPaiement("en", "inconnu", "Message français du serveur"), REFUS_PAIEMENT.en.interne, "un code inconnu affiche le français du serveur à un anglophone");
  const page = sansCommentaires(readFileSync(join(ROOT, "src/app/pricing/page.tsx"), "utf8"));
  assert.match(page, /toast\.error\(texteRefusPaiement\(lang as Lang, data\.code, data\.error\)\)/, "la page affiche de nouveau le message brut du serveur");
  assert.ok(!/toast\.error\(data\.error/.test(page), "la page affiche de nouveau le message brut du serveur");
});

test("les pages d'accès au compte n'ont plus de titre d'onglet fixe en français", () => {
  const pages = ["login", "signup", "forgot-password", "reset-password", "consentement", "verification-2fa", "verification-2fa/retrait"]
    .map((p) => `src/app/(auth)/${p}/layout.tsx`).concat("src/app/onboarding/layout.tsx");
  const fixes = pages.filter((f) => /export const metadata\b[^=]*=\s*\{[^}]*title:\s*["'`]/.test(sansCommentaires(readFileSync(join(ROOT, f), "utf8"))));
  assert.deepEqual(fixes, [], "titre d'onglet fixe");
  const nf = sansCommentaires(readFileSync(join(ROOT, "src/app/not-found.tsx"), "utf8"));
  assert.match(nf, /INTROUVABLE_T\[await getPublicLang\(\)\]/, "la page 404 ne suit plus la langue du visiteur");
});

// ─────────────────────────────────────────────────────────────────────────────
// LE REGISTRE — Pacevo tutoie (16/12/2026). En prod, /login disait « Connectez-vous pour
// reprendre votre entraînement » sous « Le coach qui s'adapte à toi » ; l'onboarding
// « Calibrons votre profil », le coach vocal « Gérez votre effort ». Règle : « tu » en
// français, « du » en allemand, « tú » en espagnol, « tu » en portugais (l'anglais est neutre).
console.log("\nREGISTRE — le coach tutoie, en français comme ailleurs");

/** Textes d'une LANGUE dans un fichier : valeurs des clés `fr:` (ou `de:`…) des tables de langue,
 *  et, pour le français, le texte du JSX. */
function textesFrancais(fichier: string, langue: "fr" | "en" | "de" | "es" | "pt" = "fr"): string[] {
  const c = sansCommentaires(readFileSync(join(ROOT, fichier), "utf8"));
  const out: string[] = [];
  const re = new RegExp(`(?:^|[\\s{,(])["']?${langue}["']?\\s*:\\s*`, "g");
  let m: RegExpExecArray | null;
  while ((m = re.exec(c))) {
    const i = m.index + m[0].length;
    let j = i;
    if ("{[(".includes(c[i])) {
      let prof = 0, q: string | null = null;
      for (; j < c.length; j++) {
        const x = c[j];
        if (q) { if (x === "\\") j++; else if (x === q) q = null; continue; }
        if (x === '"' || x === "'" || x === "`") { q = x; continue; }
        if ("{[(".includes(x)) prof++;
        else if ("}])".includes(x) && --prof === 0) break;
      }
    } else {
      while (j < c.length && c[j] !== "\n") j++;
    }
    for (const t of c.slice(i, j + 1).matchAll(/"((?:[^"\\]|\\.)*)"|`([^`]*)`|'((?:[^'\\]|\\.)*)'/g)) out.push(t[1] ?? t[2] ?? t[3] ?? "");
  }
  if (fichier.endsWith(".tsx") && langue === "fr") {
    const neutre = c.replace(/=>/g, "⇒").replace(/>=|<=/g, "≷");
    for (const t of neutre.matchAll(/(?<![-\w)\]])>([^<>{}]+)(?=[<{])/g)) out.push(decoder(t[1]));
  }
  return out;
}

/** Mots en « -ez » qui ne sont pas des impératifs. */
const PAS_IMPERATIF = /^(chez|assez|nez|rez)$/i;

/** Vouvoiement adressé au coureur. Ne comptent pas : une citation « … » (le texte d'un
 *  service tiers), une adresse d'exemple, et le « vous » PLURIEL de deux amis entre eux. */
function vouvoie(t: string): boolean {
  const sans = t.replace(/«[^»]*»/g, " ").replace(/“[^”]*”/g, " ").replace(/\S+@\S+/g, " ").replace(/rendez-vous/gi, " ");
  if (/\bvous vous\b|\bvous ne vous\b|-vous ensemble\b|\bet toi (?:ne )?vous\b/i.test(sans)) return false;
  if (/\b(vous|votre|vos)\b/i.test(sans)) return true;
  // L'IMPÉRATIF au vouvoiement, sans « vous » (16/12/2026) : « Cliquez sur la carte »,
  // « Tracez d'abord un parcours », « Répétez le mot de passe » passaient au travers.
  for (const m of sans.matchAll(/(?:^|[^\p{L}-])(\p{L}{2,}ez)(?!\p{L})/gu)) if (!PAS_IMPERATIF.test(m[1])) return true;
  return false;
}

/** Hors registre du coureur, et c'est voulu : les pages légales, et les écrans adressés aux
 *  ORGANISATEURS de courses et aux WEBMASTERS (page /robot) : relation professionnelle, vouvoiement d'usage. */
const VOUVOIEMENT_LEGITIME = /mentions-legales|confidentialite|\/terms\/|legalI18n|\/legal\/|ajoutCourseI18n|helloassoI18n|src\/app\/courses\/coursesI18n|src\/app\/robot\//;
/** Chantiers d'autres branches (même règle que plus haut) : recensés, à traiter là-bas. */
// Vidé le 16/12/2026 (fix/finitions-langues) : Sync montre, Trail Builder, profil et
// messagerie tutoient. Ne rien y remettre : corriger le texte.
const VOUVOIEMENT_CHANTIERS: string[] = [];

function fichiersRegistre(dir: string, out: string[] = []): string[] {
  for (const e of readdirSync(join(ROOT, dir))) {
    const p = `${dir}/${e}`;
    if (statSync(join(ROOT, p)).isDirectory()) { if (!/\/(admin|api|blog)$/.test(p)) fichiersRegistre(p, out); }
    else if (/\.tsx?$/.test(p) && !/\.test\./.test(p) && !/translations\.ts$/.test(p)) out.push(p);
  }
  return out;
}

test("aucun vouvoiement dans les textes français de l'appli, de l'accès au compte et des pages publiques", () => {
  const fichiers = [...fichiersRegistre("src/app"), ...fichiersRegistre("src/components"), ...fichiersRegistre("src/lib").filter((f) => /I18n\.tsx?$/.test(f))]
    .filter((f) => !VOUVOIEMENT_LEGITIME.test(f) && !VOUVOIEMENT_CHANTIERS.includes(f) && !FICHIERS_MORTS.includes(f));
  const trouves: string[] = [];
  for (const f of fichiers) for (const t of textesFrancais(f)) if (vouvoie(t)) trouves.push(`${f} « ${t.trim().slice(0, 90)} »`);
  for (const [k, v] of Object.entries(T.fr)) if (vouvoie(v)) trouves.push(`translations.ts ${k} « ${v.slice(0, 90)} »`);
  assert.ok(fichiers.length > 200, `prémisse : ${fichiers.length} fichiers lus seulement`);
  assert.deepEqual(trouves, [], "vouvoiement : le coach tutoie");
});

test("le détecteur de vouvoiement voit ce qu'il doit voir, et laisse le pluriel et les citations", () => {
  assert.ok(vouvoie("Connectez-vous pour reprendre votre entraînement"));
  assert.ok(vouvoie("Récupérez vos 2 codes"));
  // L'impératif seul, sans « vous » : c'est ce qui restait dans le Trail Builder et le profil.
  assert.ok(vouvoie("Cliquez sur la carte pour démarrer"));
  assert.ok(vouvoie("Tracez d'abord un parcours"));
  assert.ok(vouvoie("Fixez-vous une course cible"));
  assert.ok(vouvoie("Débloquez le module IA"));
  assert.ok(!vouvoie("Clique sur la carte pour démarrer ton parcours"));
  assert.ok(!vouvoie("Pas assez de données, chez toi comme ailleurs"));
  assert.ok(!vouvoie("{nom} et toi ne vous suivez plus l'un l'autre"), "le « vous » de deux amis est un pluriel");
  assert.ok(!vouvoie("Seuls tes amis (vous vous suivez tous les deux) peuvent commenter"));
  assert.ok(!vouvoie("Si une case « Vérifiez que vous êtes humain » apparaît, coche-la"));
  assert.ok(!vouvoie("vous@exemple.com"));
  assert.ok(!vouvoie("Préparer mon carnet pour le rendez-vous"));
  assert.equal(AUTH_FR_LOGIN, "Connecte-toi pour reprendre ton entraînement");
});

test("l'allemand de la messagerie dit « du » et « ihr », jamais un « Sie » ni un « Ihr » qui se lit comme le vouvoiement", () => {
  const de = textesFrancais("src/components/messages/MessageThread.tsx", "de");
  assert.ok(de.length > 40, `prémisse : ${de.length} texte(s) allemand(s) lus seulement`);
  assert.ok(de.some((t) => /\bihr\b/.test(t)) && de.some((t) => /\bdu\b|\bdein/i.test(t)), "prémisse : le du et le ihr de deux amis ne sont plus lus");
  // « Sie » ou « Ihr » en tête de proposition (après « : ») se lit comme le vouvoiement :
  // « Nachricht abgelehnt: Sie enthält… », « Ihr müsst euch gegenseitig folgen ».
  const formels = de.filter((t) => /\b(Sie|Ihnen|Ihr|Ihre[mnrs]?)\b/.test(t));
  assert.deepEqual(formels, [], "registre allemand ambigu dans la messagerie");
});

console.log("\nFINITIONS DU 16/12/2026 — ce qui était en dur, en français, ou mal formaté");

test("l'encart d'attente de la page amis (SocleEnAttente) parle les 5 langues", () => {
  for (const l of ["fr", "en", "de", "es", "pt"] as const) {
    assert.ok(SOCLE_T[l]?.titre && SOCLE_T[l]?.texte, `${l} : texte manquant`);
    if (l !== "fr") assert.notEqual(SOCLE_T[l].texte, SOCLE_T.fr.texte, `${l} : le texte est resté en français`);
  }
  const code = sansCommentaires(readFileSync(join(ROOT, "src/components/social/SocialHub.tsx"), "utf8"));
  assert.match(code, /function SocleEnAttente\(\) \{\s*const \{ lang \} = useT\(\);\s*const s = SOCLE_T\[lang as Lang\]/, "l'encart ne lit plus la langue du coureur");
});

test("le Trail Builder nomme chaque activité par sa clé traduite, dans les 5 langues", () => {
  const code = sansCommentaires(readFileSync(join(ROOT, "src/components/trail/TrailBuilder.tsx"), "utf8"));
  const bloc = code.slice(code.indexOf("const ACTIVITIES = {"), code.indexOf("} as const;", code.indexOf("const ACTIVITIES = {")));
  const cles = [...bloc.matchAll(/^\s+(\w+):\s*\{/gm)].map((m) => m[1]);
  assert.deepEqual(cles, ["course", "trail", "marche", "velo", "vtt"], "prémisse : les activités ne sont plus lues");
  assert.ok(!/\blabel\s*:/.test(bloc), "un libellé en dur est revenu dans ACTIVITIES (il doit vivre dans trailI18n)");
  assert.match(code, /\{d\[`act\.\$\{k\}`\]\}/, "le sélecteur n'affiche plus la clé traduite");
  for (const l of ["fr", "en", "de", "es", "pt"] as const) for (const k of cles) {
    assert.ok((TRAIL_I18N as Record<string, Record<string, string>>)[l]?.[`act.${k}`], `${l} : pas de libellé pour act.${k}`);
  }
  assert.equal((TRAIL_I18N as Record<string, Record<string, string>>).en["act.marche"], "Hiking");
});

test("une erreur d'API ne s'affiche en français qu'à un francophone, et jamais sous forme de code", () => {
  assert.equal(erreurServeur("Objectif non enregistré. Réessaie dans un instant.", "fr", "repli"), "Objectif non enregistré. Réessaie dans un instant.");
  assert.equal(erreurServeur("Objectif non enregistré. Réessaie dans un instant.", "de", "Ziel nicht gespeichert"), "Ziel nicht gespeichert");
  assert.equal(erreurServeur("accord_sante_requis", "fr", "repli"), "repli", "un code s'affiche tel quel");
  assert.equal(erreurServeur("Unauthorized", "fr", "repli"), "repli");
  assert.equal(erreurServeur(undefined, "fr", "repli"), "repli");
  assert.equal(erreurServeur({ message: "x" }, "fr", "repli"), "repli");
});

test("aucun écran n'affiche tel quel le `error` (ou `message`) d'une réponse d'API", () => {
  // `toast.error(j.error || repli)`, `setErreur(j?.error ?? t.erreur)`, `throw new Error(j.error || …)` :
  // le français du serveur arrivait chez un coureur allemand. Passer par erreurServeur(…, lang, repli),
  // ou traduire un code (`t.erreurs[j.error]`, `texteRefusPaiement`, `messageRefusMotDePasse`).
  const x: string[] = [];
  for (const f of FICHIERS) {
    const code = sansCommentaires(readFileSync(join(ROOT, f), "utf8"));
    const motif = /\b(?:toast(?:\.\w+)?|set[A-Z]\w*|throw new Error)\(\s*(?:String\()?\w+\??\.(?:error|message)\b\s*(?:\|\||\?\?|\)|,)|\btext:\s*\w+\.reply\s*\|\|\s*`?\$?\{?\w+\??\.error\b|\bmessage:\s*typeof \w+\?\.error === "string" \? \w+\.error\b/g;
    for (const m of code.matchAll(motif)) x.push(`${f}:${ligneDe(code, m.index)}  ${m[0]}`);
  }
  assert.deepEqual(x, [], "message d'API affiché brut");
  // Les écrans les plus vus passent bien par le garde (la règle ci-dessus ne se contourne pas en silence).
  for (const [f, n] of [["src/components/training/CalendarView.tsx", 3], ["src/components/settings/SettingsView.tsx", 3], ["src/components/dashboard/ObjectiveCard.tsx", 1], ["src/components/dashboard/SessionFeedback.tsx", 1]] as const) {
    const vus = (sansCommentaires(readFileSync(join(ROOT, f), "utf8")).match(/(?:erreurServeur\(\w+\??\.error|messageApi\(\w+), lang, /g) ?? []).length;
    assert.ok(vus >= n, `${f} : ${vus} appel(s) à erreurServeur/messageApi, ${n} attendu(s)`);
  }
});

test("les phases du plan s'affichent dans la langue du coureur (Plans ET calendrier), la clé reste française", () => {
  const phases = new Set<string>();
  for (const cle of Object.keys(PROGRAMMES)) for (const n of ["debutant", "confirme"] as const) {
    const prog = PROGRAMMES[cle as keyof typeof PROGRAMMES];
    for (const sem of prog.semaines) for (const w of genererPlan({ programme: cle as keyof typeof PROGRAMMES, niveau: n, volumeDepartKm: 40, semaines: sem })) phases.add(w.phase);
  }
  assert.ok(phases.size >= 4, `prémisse : ${phases.size} phase(s) produite(s) par le catalogue`);
  for (const l of ["fr", "en", "de", "es", "pt"] as const) {
    for (const p of phases) assert.ok(PHASES_I18N[l][p as keyof (typeof PHASES_I18N)["fr"]], `${l} : la phase « ${p} » n'a pas de nom`);
    assert.deepEqual(PLANS_I18N[l].phases, PHASES_I18N[l], `${l} : la page Plans et le calendrier ne disent plus le même mot`);
  }
  assert.equal(nomPhase("Spécifique", "de"), "Spezifisch");
  assert.equal(nomPhase("affûtage", "en"), "Taper", "la casse de auto_coach_state n'est pas reconnue");
  assert.equal(nomPhase("Base", "fr"), "Base");
  const cal = sansCommentaires(readFileSync(join(ROOT, "src/components/training/CalendarView.tsx"), "utf8"));
  assert.match(cal, /\$\{t\("cal\.why\.phase"\)\} \$\{nomPhase\(state\.phase, lang\)\}/, "le calendrier écrit de nouveau la phase brute, en français");
  // Affichage seulement : le texte envoyé à la montre ne passe jamais par la traduction.
  const montre = readFileSync(join(ROOT, "src/lib/watch/intervals.ts"), "utf8");
  assert.ok(!/phasesI18n|nomPhase/.test(montre), "la montre lit une phase traduite");
});

test("les chiffres d'une activité sur le profil d'un ami suivent la langue (10.00 km en anglais)", () => {
  const a = { id: "1", distance_km: 10, duration_seconds: 3600, sport: "running" };
  assert.equal(chiffresActivite(a, "en").find((c) => c.k === "distance")?.v, "10.00 km");
  assert.equal(chiffresActivite(a, "fr").find((c) => c.k === "distance")?.v, "10,00 km");
  assert.equal(statLine({ distance_km: 11.8 }, "en")[0].value, "11.8 km");
  assert.equal(statLine({ distance_km: 11.8 }, "de")[0].value, "11,8 km");
});

console.log("\nERREURS D'API — relecture de Maestro, 16/12/2026");

test("erreurServeur refuse le texte technique anglais, même chez un francophone, et traite les accents comme les autres lettres", () => {
  for (const brut of [
    "duplicate key value violates unique constraint \"notifications_pkey\"",
    "permission denied for table notifications",
    "JWT expired",
    "Erreur upload : new row violates row-level security policy",
    "The resource already exists",
    "TypeError: fetch failed",
  ]) assert.equal(erreurServeur(brut, "fr", "repli"), "repli", `« ${brut} » s'affiche au coureur`);
  // Un seul mot est un code, accentué ou non : même traitement.
  for (const code of ["Échec", "Réessaie", "accord_sante_requis", "trop_lourd", "Unauthorized"]) assert.equal(erreurServeur(code, "fr", "repli"), "repli", `« ${code} » passe pour une phrase`);
  assert.equal(erreurServeur("Cette date est déjà passée", "fr", "repli"), "Cette date est déjà passée", "une vraie phrase française est masquée");
});

test("un code d'erreur se traduit dans les 5 langues (objectif, envoi de fichier, calendrier)", () => {
  const codes = Object.keys(CODES_ERREUR.fr);
  for (const l of ["fr", "en", "de", "es", "pt"] as const) for (const c of codes) assert.ok(CODES_ERREUR[l][c as keyof (typeof CODES_ERREUR)["fr"]], `${l} : pas de texte pour « ${c} »`);
  assert.equal(messageApi({ error: "Distance invalide", code: "distance_invalide" }, "de", "x"), CODES_ERREUR.de.distance_invalide);
  assert.equal(messageApi({ error: "Fichier trop lourd (max 10 Mo)", code: "trop_lourd" }, "es", "x"), "Archivo demasiado grande.", "sans limite connue, la parenthèse disparaît");
  assert.equal(messageApi({ error: "Phrase du serveur.", code: "inconnu" }, "en", "repli"), "repli", "un code inconnu affiche le français du serveur");
  // Chaque refus de ces routes porte un code connu (hors 401) : sinon l'écran retombe sur un repli vague.
  for (const r of ["src/app/api/objective/route.ts", "src/app/api/upload/route.ts", "src/app/api/profile/upload-avatar/route.ts", "src/app/api/calendar-entry/route.ts"]) {
    const code = sansCommentaires(readFileSync(join(ROOT, r), "utf8"));
    for (const m of code.matchAll(/code: "(\w+)"/g)) assert.ok(m[1] in CODES_ERREUR.fr, `${r} : code « ${m[1]} » sans traduction`);
  }
  const obj = sansCommentaires(readFileSync(join(ROOT, "src/app/api/objective/route.ts"), "utf8"));
  const sansCode = [...obj.matchAll(/NextResponse\.json\(\{ error: "[^"]*"( \})/g)].map((m) => m[0]).filter((x) => !/Non authentifié|accord_sante_requis/.test(x));
  assert.deepEqual(sansCode, [], "un refus de /api/objective n'a pas de code : un coureur allemand lirait un repli vague");
  for (const r of ["src/app/api/upload/route.ts", "src/app/api/profile/upload-avatar/route.ts"]) {
    const code = sansCommentaires(readFileSync(join(ROOT, r), "utf8"));
    assert.match(code, /code: "trop_lourd"/, `${r} : le refus de taille n'a plus de code`);
    assert.match(code, /code: "format"/, `${r} : le refus de format n'a plus de code`);
  }
  for (const [f, re] of [
    ["src/components/dashboard/ObjectiveCard.tsx", /messageApi\(j, lang, t\("obj\.fail"\)\)/],
    ["src/components/settings/SettingsView.tsx", /messageApi\(j, lang, lt\("echec"\)\)/],
    ["src/components/profile/ProfileSettings.tsx", /messageApi\(json, lang, tr\("t\.uploadErr"\)\)/],
    ["src/components/messages/MessageThread.tsx", /messageApi\(j, lang, d\["t\.upFail"\]\)/],
  ] as const) assert.match(sansCommentaires(readFileSync(join(ROOT, f), "utf8")), re, `${f} : le code de la route n'est plus traduit`);
});

test("les routes du calendrier et des envois ne renvoient jamais `error.message` (Postgres, Storage) : le détail va dans error_logs", () => {
  const routes = { "src/app/api/calendar-entry/route.ts": 4, "src/app/api/profile/upload-avatar/route.ts": 2, "src/app/api/upload/route.ts": 1 } as const;
  for (const [r, n] of Object.entries(routes)) {
    const code = sansCommentaires(readFileSync(join(ROOT, r), "utf8"));
    const fuites = [...code.matchAll(/error:\s*(?:\w+\??\.message\b|"[^"]*"\s*\+\s*\w+\??\.message\b|`[^`]*\$\{\w+\??\.message\})/g)].map((m) => m[0]);
    assert.deepEqual(fuites, [], `${r} : le texte brut d'une erreur part à l'écran`);
    const journaux = (code.match(/await journaliserEchec\(/g) ?? []).length;
    assert.ok(journaux >= n, `${r} : ${journaux} journalisation(s), ${n} attendue(s) — un échec n'est plus tracé`);
  }
});

test("suppression du compte, données déjà effacées : un message dédié, pas « Échec, réessaie »", () => {
  const code = sansCommentaires(readFileSync(join(ROOT, "src/components/settings/SettingsView.tsx"), "utf8"));
  assert.match(code, /if \(j\.ok \|\| j\.donneesEffacees\) \{\s*if \(!j\.ok\) toast\.error\(lt\("donneesEffacees"\)/, "les données effacées s'annoncent de nouveau comme un échec à réessayer");
  const textes = [...code.matchAll(/"donneesEffacees": "([^"]*)"/g)].map((m) => m[1]);
  assert.equal(textes.length, 5, `${textes.length} langue(s) seulement pour « données effacées »`);
  for (const t of textes) assert.ok(!/réessaie|try again|versuch es erneut|inténtalo de nuevo|tenta de novo/i.test(t), `« ${t} » invite à réessayer`);
});

test("changement d'e-mail : une adresse déjà prise a son message traduit, avant le repli générique", () => {
  const code = sansCommentaires(readFileSync(join(ROOT, "src/components/settings/SettingsView.tsx"), "utf8"));
  assert.match(code, /error\.code === "email_exists" \? lt\("emailExiste"\) : lt\("echec"\)/, "l'adresse déjà utilisée retombe sur « Échec, réessaie »");
  assert.equal((code.match(/"emailExiste": "/g) ?? []).length, 5, "« adresse déjà utilisée » manque dans une langue");
});

test("les refus de cadence (commentaires, contacts) sont traduits par l'écran d'après le statut 429", () => {
  const barre = sansCommentaires(readFileSync(join(ROOT, "src/components/activity/BarreSociale.tsx"), "utf8"));
  assert.match(barre, /r\?\.status === 429 \? L\.tropVite/, "le 429 des commentaires n'a plus son message traduit");
  const amis = sansCommentaires(readFileSync(join(ROOT, "src/components/social/AjouterAmis.tsx"), "utf8"));
  assert.match(amis, /if \(r\.status === 429\) \{ toast\.error\(d\.contactsDebit\)/, "le 429 des contacts n'a plus son message traduit");
});

test("suppression du compte interrompue : le sens de la route (rien effacé, en partie, abonnement résilié) arrive dans la langue du coureur", () => {
  const route = sansCommentaires(readFileSync(join(ROOT, "src/app/api/account/delete/route.ts"), "utf8"));
  assert.match(route, /code: entame \? \(resilie \? "en_partie_resilie" : "en_partie"\) : "rien_efface"/, "la route ne dit plus par un code ce qui a été effacé");
  const reglages = sansCommentaires(readFileSync(join(ROOT, "src/components/settings/SettingsView.tsx"), "utf8"));
  assert.match(reglages, /else \{ toast\.error\(messageApi\(j, lang, lt\("echec"\)\)/, "l'écran retombe sur « Échec, réessaie » au lieu de dire ce qui est effacé");
  for (const l of ["fr", "en", "de", "es", "pt"] as const) {
    const t = CODES_ERREUR[l];
    assert.ok(t.rien_efface && t.en_partie && t.en_partie_resilie, `${l} : un texte de suppression manque`);
    assert.ok(t.en_partie_resilie.length > t.en_partie.length, `${l} : la résiliation de l'abonnement n'est pas dite`);
    for (const c of ["rien_efface", "en_partie", "en_partie_resilie"] as const) assert.notEqual(messageApi({ error: "x", code: c }, l, "Échec, réessaie"), "Échec, réessaie", `${l} : ${c} donne le repli générique`);
  }
  // Le français dit EXACTEMENT ce que dit la route (même sens, mêmes mots).
  const rien = /const RIEN_EFFACE = "([^"]+)"/.exec(route)?.[1];
  const partie = /const EN_PARTIE = "([^"]+)"/.exec(route)?.[1];
  assert.equal(CODES_ERREUR.fr.rien_efface, rien, "rien_efface ne dit plus la même chose que la route");
  assert.equal(CODES_ERREUR.fr.en_partie, partie, "en_partie ne dit plus la même chose que la route");
});

test("« fichier trop lourd » rend la limite appliquée : 5 Mo une photo, 10 Mo une pièce jointe", () => {
  const avatar = sansCommentaires(readFileSync(join(ROOT, "src/app/api/profile/upload-avatar/route.ts"), "utf8"));
  const pj = sansCommentaires(readFileSync(join(ROOT, "src/app/api/upload/route.ts"), "utf8"));
  assert.match(avatar, /code: "trop_lourd", max: MAX_SIZE \/ \(1024 \* 1024\)/, "la photo de profil ne dit plus sa limite");
  assert.match(pj, /code: "trop_lourd", max: MAX \/ \(1024 \* 1024\)/, "la pièce jointe ne dit plus sa limite");
  assert.equal(messageApi({ code: "trop_lourd", max: 5 }, "fr", "x"), "Fichier trop lourd (max 5 Mo).");
  assert.equal(messageApi({ code: "trop_lourd", max: 10 }, "en", "x"), "File too large (max 10 MB).");
  for (const l of ["fr", "en", "de", "es", "pt"] as const) {
    assert.match(messageApi({ code: "trop_lourd", max: 10 }, l, "x"), /\b10\b/, `${l} : la limite n'est pas affichée`);
    assert.ok(!/\{max\}/.test(messageApi({ code: "trop_lourd" }, l, "x")), `${l} : « {max} » s'affiche tel quel sans limite`);
  }
});

// ── Aucune route d'API (hors admin et cron) ne renvoie le texte brut d'une erreur ─────
// Relevé du 16/12/2026 : ~36 sites répondaient `{ error: x.message }` (Postgres, Storage,
// Gemini, intervals.icu). L'écran le masquait (`erreurServeur`), mais le détail n'était écrit
// nulle part : il partait au navigateur, et nulle part ailleurs. Règle : une phrase française
// écrite à la main + un `code`, le détail dans error_logs (`journaliserEchec` + `causeStable`).
/** Fuite : une clé de réponse dont la valeur contient `.message`, ou `String(e)`, sur la même expression. */
const FUITE_MESSAGE = /\b(?:error|detail|details|erreur|hint)\s*:\s*(?:[^,}\n]*?\.message\b|String\(\s*\w+\s*\))/g;
/** Exceptions JUSTIFIÉES : chaque entrée doit encore fuir (sinon elle est périmée et se retire). */
const FUITES_ADMISES: Record<string, string> = {
  // Réservées à l'admin (`denyIfNotAdmin`) : un seul lecteur, qui a besoin de la cause.
  "src/app/api/races/seed/route.ts": "admin seul (denyIfNotAdmin)",
  "src/app/api/races/dedup/route.ts": "admin seul (denyIfNotAdmin)",
  "src/app/api/races/sync/route.ts": "admin seul (denyIfNotAdmin) ou CRON_SECRET",
  "src/app/api/races/geocode/route.ts": "admin seul (denyIfNotAdmin)",
  // Appelées par un workflow avec un secret : le journal du workflow lit la cause.
  "src/app/api/shop/import-feed/route.ts": "CRON_SECRET ou ADMIN_SECRET, appelée par un workflow",
  "src/app/api/newsletter/weekly/route.ts": "cron de la lettre (CRON_SECRET)",
  // Lue par la routine @Gazette ; aucune base touchée (la collecte de flux RSS), rien écrit par choix.
  "src/app/api/newsletter/candidats/route.ts": "point lu par @Gazette, erreur de collecte de flux, pas de Supabase",
  // Fonctions internes : le texte part dans le journal de la route, la réponse ne rend qu'un code.
  "src/app/api/auth/mot-de-passe/route.ts": "objet interne passé à changerMotDePasse, qui ne rend qu'un code",
  "src/app/api/auth/2fa/retirer/route.ts": "objet interne passé à retirerDeuxFacteurs, qui ne rend qu'un code",
};
function routesApi(dir: string, out: string[] = []): string[] {
  for (const e of readdirSync(dir)) {
    const p = join(dir, e);
    if (statSync(p).isDirectory()) { if (e !== "admin" && e !== "cron") routesApi(p, out); }
    else if (/\.tsx?$/.test(e)) out.push(relative(ROOT, p));
  }
  return out;
}

test("aucune route d'API (hors admin et cron) ne renvoie `error.message` : une phrase écrite à la main, un code, le détail dans error_logs", () => {
  const routes = routesApi(join(ROOT, "src/app/api"));
  assert.ok(routes.length > 100, `${routes.length} routes seulement : le parcours de src/app/api est cassé`);
  const fuites: string[] = [];
  const admisesVues = new Set<string>();
  for (const r of routes) {
    const code = sansCommentaires(readFileSync(join(ROOT, r), "utf8"));
    const hits = [...code.matchAll(FUITE_MESSAGE)].map((m) => m[0]);
    if (!hits.length) continue;
    if (r in FUITES_ADMISES) { admisesVues.add(r); continue; }
    fuites.push(`${r} : ${hits.join(" | ")}`);
  }
  assert.deepEqual(fuites, [], "le texte brut d'une erreur repart au navigateur (journaliserEchec + phrase + code)");
  const perimees = Object.keys(FUITES_ADMISES).filter((r) => !admisesVues.has(r));
  assert.deepEqual(perimees, [], "exception périmée : la route ne fuit plus, retire-la de FUITES_ADMISES");
  // Le motif attrape bien les formes réelles corrigées le 16/12/2026.
  for (const brut of [
    `{ error: error.message }`, `{ ok: false, error: erreur.message }`, `{ error: "Fil indisponible", detail: error.message }`,
    "{ error: `Erreur IA: ${(e as Error).message}` }", `{ error: migrationHint(error.message) }`, `{ error: x.error.message }`,
  ]) assert.ok(new RegExp(FUITE_MESSAGE.source).test(brut), `motif aveugle à « ${brut} »`);

  // Les routes corrigées journalisent chacune de leurs fuites passées, et leurs codes se traduisent.
  const corrigees: Record<string, number> = {
    "src/app/api/feedback/route.ts": 3, "src/app/api/push/subscribe/route.ts": 1, "src/app/api/push/unsubscribe/route.ts": 1,
    "src/app/api/avis/route.ts": 1, "src/app/api/pps/route.ts": 1, "src/app/api/newsletter/preference/route.ts": 2,
    "src/app/api/community/routes/route.ts": 2, "src/app/api/community/reviews/route.ts": 1, "src/app/api/races/favori/route.ts": 2,
    "src/app/api/races/list/route.ts": 1, "src/app/api/routes/route.ts": 2, "src/app/api/weight/route.ts": 1,
    "src/app/api/workouts/renommer/route.ts": 1, "src/app/api/social/feed/route.ts": 1, "src/app/api/activity-detail/route.ts": 1,
    "src/app/api/ai/session/route.ts": 1,
  };
  for (const [r, n] of Object.entries(corrigees)) {
    const code = sansCommentaires(readFileSync(join(ROOT, r), "utf8"));
    const journaux = (code.match(/await journaliserEchec(?:UneFois)?\([^\n]*causeStable\(/g) ?? []).length;
    assert.ok(journaux >= n, `${r} : ${journaux} journalisation(s) avec causeStable, ${n} attendue(s) — un échec n'est plus tracé`);
    for (const m of code.matchAll(/code: "(\w+)"/g)) assert.ok(m[1] in CODES_ERREUR.fr, `${r} : code « ${m[1]} » sans traduction`);
  }
});

test("causeStable : ni valeur saisie, ni chiffre, ni adresse dans error_logs (donnée de santé ou personnelle)", () => {
  assert.equal(causeStable({ message: 'invalid input syntax for type numeric: "72,5 kg"' }), 'invalid input syntax for type numeric: "[valeur]"', "la valeur saisie (un poids) part dans le journal");
  assert.equal(causeStable({ message: "invalid input value for enum douleur: 'genou gauche'" }), "invalid input value for enum douleur: '[valeur]'");
  assert.equal(causeStable({ message: 'column "weight_kg" of relation "weight_logs" does not exist' }), 'column "weight_kg" of relation "weight_logs" does not exist', "les noms de colonne et de table, utiles au diagnostic, ont disparu");
  assert.equal(causeStable({ message: "value too long for type character varying(80)" }), "value too long for type character varying(#)");
  assert.equal(sansAdresse(causeStable({ message: "duplicate key for jean.dupont@exemple.fr" })), "duplicate key for [adresse]", "une adresse passe dans le journal");
  // Le vrai message de V8 sur une réponse de l'IA mal formée recopie le texte du modèle.
  let erreurJson: unknown = null;
  try { JSON.parse('{"titre": "Footing", "why": tendinite du genou gauche}'); } catch (e) { erreurJson = e; }
  assert.ok(erreurJson instanceof SyntaxError, "le JSON de test aurait dû être refusé");
  const cause = causeStable(erreurJson);
  assert.ok(!/tendinite|genou/.test(cause), `un extrait de la réponse de l'IA (santé) part dans le journal : ${cause}`);
  assert.equal(cause, "SyntaxError (JSON illisible)");
});

console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
if (fails.length) { for (const f of fails) console.log(`  ✗ ${f}`); process.exit(1); }
