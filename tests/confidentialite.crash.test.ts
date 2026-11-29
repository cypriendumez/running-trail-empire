/**
 * CRASH-TESTS des « Contrôles de confidentialité » façon Strava (29/11/2026).
 *
 * Cyprien : « c'est un paramètre majeur, fais quelque chose de très similaire à Strava,
 * voire mieux ». Un onglet à part, et quatre nouveautés qui touchent à ce que les autres
 * voient : détails masqués, comptes bloqués, aperçu « comme un inconnu », et l'option
 * des ligues qui ne faisait RIEN (enregistrée, lue nulle part). Ce qui est pur se teste
 * avec des entrées absurdes ; ce qui protège une donnée se garde dans le code des routes.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  appliquerDetailsMasques, blocageEntre, BLOQUES_MAX, DETAILS_MASQUABLES, normaliserBloques, normaliserDetails, visibiliteDe,
} from "../src/lib/social/confidentialite";
import { chiffresActivite } from "../src/components/social/ProfilAthlete";
import { CONFIDENTIALITE_I18N } from "../src/components/settings/ControlesConfidentialite";

let passed = 0; const fails: string[] = [];
function test(nom: string, fn: () => void) {
  try { fn(); passed++; console.log("  OK " + nom); }
  catch (e) { fails.push(`${nom} — ${(e as Error).message}`); console.log("  ✗ " + nom + "\n      " + (e as Error).message); }
}
const codeNu = (f: string) => readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
const A = "0f8fad5b-d9cb-469f-a165-70867728950e";
const B = "7c9e6679-7425-40de-944b-e07fc1f90ae7";
const ABSURDES: unknown[] = [undefined, null, "", "titre", 42, {}, true, [null], ["TITRE"], ["titre", "titre"], ["x".repeat(9999)]];

// ── Détails masqués ──────────────────────────────────────────────────────────
test("détails masqués : seules les valeurs connues passent, dans l'ordre, sans doublon", () => {
  for (const v of ABSURDES) {
    const r = normaliserDetails(v);
    assert.ok(r.every((x) => (DETAILS_MASQUABLES as readonly string[]).includes(x)), `« ${JSON.stringify(v)} » laisse passer une valeur inconnue`);
  }
  assert.deepEqual(normaliserDetails(["allure", "titre", "allure", "pirate"]), ["titre", "allure"]);
  assert.deepEqual(normaliserDetails("titre"), [], "une chaîne n'est pas une liste");
});

test("détails masqués : retirés de l'activité AVANT d'être envoyés, la durée emporte l'allure", () => {
  const w = { title: "Rouen – Course à pied", duration_seconds: 3600, elevation_gain_m: 120, distance_km: 10 };
  assert.deepEqual(appliquerDetailsMasques(w, []), w, "rien de masqué doit tout garder");
  assert.equal(appliquerDetailsMasques(w, ["titre"]).title, null, "le titre (souvent la ville) sort encore");
  const sansDuree = appliquerDetailsMasques(w, ["duree"]);
  assert.equal(sansDuree.duration_seconds, null);
  assert.equal(sansDuree.sans_allure, true, "la durée masquée laisse l'allure, qui la trahit");
  assert.equal(appliquerDetailsMasques(w, ["allure"]).duration_seconds, 3600, "masquer l'allure ne doit pas retirer la durée");
  assert.equal(appliquerDetailsMasques(w, ["denivele"]).elevation_gain_m, null);
  assert.equal(w.title, "Rouen – Course à pied", "l'activité d'origine a été modifiée en place");
  // Et l'écran respecte l'allure masquée.
  const k = (a: Parameters<typeof chiffresActivite>[0]) => chiffresActivite(a).map((c) => c.k);
  assert.ok(k({ id: "1", ...appliquerDetailsMasques(w, ["allure"]) }).includes("duree"));
  assert.ok(!k({ id: "1", ...appliquerDetailsMasques(w, ["allure"]) }).includes("allure"), "l'allure masquée s'affiche quand même");
  assert.ok(!k({ id: "1", ...appliquerDetailsMasques(w, ["duree"]) }).some((x) => x === "allure" || x === "duree"));
});

// ── Comptes bloqués ──────────────────────────────────────────────────────────
test("comptes bloqués : des UUID seulement, dédoublonnés, en minuscules, 200 au plus", () => {
  for (const v of ABSURDES) assert.deepEqual(normaliserBloques(v), [], `« ${JSON.stringify(v)} » donne un blocage`);
  assert.deepEqual(normaliserBloques([A, A.toUpperCase(), "pas-un-uuid", B]), [A, B]);
  const beaucoup = Array.from({ length: 500 }, (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`);
  assert.equal(normaliserBloques(beaucoup).length, BLOQUES_MAX);
});

test("un blocage compte dans les DEUX sens", () => {
  const r = new Map<string, Record<string, unknown>>([[A, { bloques: [B] }]]);
  assert.equal(blocageEntre(r, A, B), true);
  assert.equal(blocageEntre(r, B, A), true, "celui qui est bloqué voit encore celui qui l'a bloqué");
  assert.equal(blocageEntre(new Map(), A, B), false);
  assert.equal(blocageEntre(new Map([[A, { bloques: "B" }]]), A, B), false, "une valeur absurde bloque");
});

test("la visibilité des activités : défaut « tous », valeur absurde ignorée", () => {
  assert.equal(visibiliteDe(undefined), "tous");
  assert.equal(visibiliteDe({ activitesVisibles: "moi" }), "moi");
  assert.equal(visibiliteDe({ activitesVisibles: "MOI" }), "tous");
});

// ── Les routes et pages : ce qui protège ne doit pas disparaître ──────────────
test("bloquer : lecture fatale, abonnements coupés dans les deux sens, échecs journalisés", () => {
  const r = codeNu("src/app/api/social/bloquer/route.ts");
  assert.match(r, /if \(eLecture\) return NextResponse\.json\([^;]*status: 503 \}\);/, "une lecture ratée écraserait toutes les préférences");
  assert.match(r, /if \(!estUuid\(athleteId\) \|\| typeof bloquer !== "boolean"\)/);
  assert.match(r, /if \(cible === user\.id\)/, "on peut se bloquer soi-même");
  assert.match(r, /and\(follower_id\.eq\.\$\{user\.id\},following_id\.eq\.\$\{cible\}\),and\(follower_id\.eq\.\$\{cible\},following_id\.eq\.\$\{user\.id\}\)/, "les abonnements ne sont plus coupés dans les deux sens");
  assert.equal((r.match(/await journaliserEchec\(/g) ?? []).length, 2, "un échec d'écriture du blocage n'atteint plus error_logs");
  assert.match(r, /if \(eSuivis\) \{[\s\S]{0,300}status: 500/, "des abonnements restés en place s'annoncent réussis");
});

test("un compte bloqué disparaît partout : profil, recherche, contacts, fil, abonnement", () => {
  const page = codeNu("src/app/dashboard/athletes/[id]/page.tsx");
  const iBloque = page.indexOf("normaliserBloques(reglage.get(id)?.bloques).includes(user.id)) return introuvable");
  assert.ok(iBloque > 0, "un athlète qui m'a bloqué reste visible sur son profil");
  assert.ok(iBloque < page.indexOf('from("workouts")'), "les séances sont lues avant de vérifier le blocage");
  assert.match(page, /const voitActivites = !jeLaiBloque && peutVoirActivites\(/, "on voit les activités de quelqu'un qu'on a bloqué");
  const follow = codeNu("src/app/api/social/follow/route.ts");
  assert.match(follow, /athleteAccessible\(createAdminClient\(\), athleteId, user\.id\)/, "on peut s'abonner à qui nous a bloqués");
  assert.match(follow, /!bloques\.has\(a\.id\)/, "la recherche et les suggestions montrent les comptes bloqués");
  assert.match(codeNu("src/app/api/social/feed/route.ts"), /athleteAccessible\(createAdminClient\(\), auteur, user\.id\)/, "le fil d'un athlète ignore le blocage");
  const contacts = codeNu("src/app/api/social/contacts/route.ts");
  assert.match(contacts, /!bloques\.has\(p\.id\)/, "les contacts montrent les comptes bloqués");
  assert.match(contacts, /if \(error \|\| eSuivis \|\| bloques === null\) return NextResponse\.json\([^;]*status: 503 \}\);/, "une panne des abonnements affiche « Suivre » à un abonné (le clic le désabonnerait)");
  const vis = codeNu("src/lib/social/visibilite.ts");
  assert.match(vis, /if \(visiteur && blocageEntre\(reglages, id, visiteur\)\) return false;/);
  assert.match(vis, /if \(error \|\| reglages === null\) return null;/, "une panne des préférences passe pour « accessible »");
});

test("détails masqués appliqués côté SERVEUR, sauf pour soi-même", () => {
  const page = codeNu("src/app/dashboard/athletes/[id]/page.tsx");
  assert.match(page, /const details = soiMeme \? \[\] : normaliserDetails\(reglage\.get\(id\)\?\.detailsMasques\);/);
  assert.match(page, /\.map\(\(w\) => appliquerDetailsMasques\(/, "les détails masqués partent quand même vers le navigateur");
  assert.match(codeNu("src/app/api/settings/route.ts"), /if \(Array\.isArray\(body\.detailsMasques\)\) patch\.detailsMasques = normaliserDetails\(body\.detailsMasques\);/, "le réglage accepte du texte libre");
});

test("l'aperçu « comme un inconnu » ne s'ouvre que sur SON profil, et applique toutes les règles", () => {
  const page = codeNu("src/app/dashboard/athletes/[id]/page.tsx");
  assert.match(page, /const enApercu = vraiMoi && apercu === "1";/, "l'aperçu s'ouvre sur le profil d'un autre");
  assert.match(page, /const soiMeme = vraiMoi && !enApercu;/, "l'aperçu montre tout, comme à soi-même");
  assert.match(page, /const etat = enApercu \? "aucun" :/, "l'aperçu se voit comme un abonné");
});

test("les ligues : l'option « avec mon nom » est enfin LUE (elle ne faisait rien)", () => {
  const l = codeNu("src/app/dashboard/leagues/page.tsx");
  assert.match(l, /const cache = reglages === null \|\| reglages\.get\(id\)\?\.leaguePublic === false;/, "l'option des ligues est de nouveau ignorée (ou une panne expose les noms)");
  assert.match(l, /cache \? \{ \.\.\.m, profiles: \{ full_name: null, avatar_url: null,/);
  assert.match(l, /if \(id === user\.id\) return m;/, "le coureur ne se voit plus lui-même");
});

test("l'onglet « Confidentialité » : en deuxième, seul endroit du réglage, aperçu proposé", () => {
  const v = codeNu("src/components/settings/SettingsView.tsx");
  const iProfil = v.indexOf('{ k: "profil", tk: "tab.profile"');
  const iConf = v.indexOf('{ k: "confidentialite", tk: "tab.privacy"');
  assert.ok(iProfil > 0 && iConf > iProfil && iConf < v.indexOf('{ k: "securite"'), "l'onglet n'est plus en deuxième position");
  assert.doesNotMatch(v, /lt\("pv\.title"\)/, "l'ancienne carte enfouie dans Préférences est revenue");
  assert.match(v, /const cible = o;/, "le lien ?onglet=confidentialite ne mène plus à l'onglet");
  const c = codeNu("src/components/settings/ControlesConfidentialite.tsx");
  for (const k of ["profil", "activites", "recherche", "ligues", "details", "bloques"]) assert.match(c, new RegExp(`<Ligne k="${k}" />`), `ligne manquante : ${k}`);
  assert.match(c, /href=\{`\/dashboard\/athletes\/\$\{userId\}\?apercu=1`\}/, "l'aperçu a disparu");
  const dico = readFileSync("src/lib/i18n/translations.ts", "utf8");
  assert.equal((dico.match(/"tab\.privacy": "/g) ?? []).length, 5, "le nom de l'onglet manque à une langue");
});

test("les textes des contrôles existent dans les 5 langues, sans trou", () => {
  const cles = Object.keys(CONFIDENTIALITE_I18N.fr).sort();
  for (const lg of ["fr", "en", "de", "es", "pt"]) {
    assert.deepEqual(Object.keys(CONFIDENTIALITE_I18N[lg] ?? {}).sort(), cles, `${lg} : clés différentes`);
    for (const k of cles) assert.ok(CONFIDENTIALITE_I18N[lg][k].trim(), `${lg} : « ${k} » vide`);
  }
  for (const d of DETAILS_MASQUABLES) assert.ok(CONFIDENTIALITE_I18N.fr[`d.${d}`], `détail sans libellé : ${d}`);
});

console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
if (fails.length) { for (const f of fails) console.log(`  ✗ ${f}`); process.exit(1); }
