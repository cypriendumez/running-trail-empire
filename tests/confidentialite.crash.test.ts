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
import { appliquerDetailsMasques, DETAILS_MASQUABLES, normaliserDetails, visibiliteDe } from "../src/lib/social/confidentialite";
import { blocageAvec, bloquesPour, tableBlocagesAbsente } from "../src/lib/social/blocages";
import { chiffresActivite } from "../src/components/social/ProfilAthlete";
import { CONFIDENTIALITE_I18N } from "../src/components/settings/ControlesConfidentialite";

let passed = 0; const fails: string[] = [];
const enAttente: Promise<void>[] = [];
function test(nom: string, fn: () => void | Promise<void>) {
  const echec = (e: unknown) => { fails.push(`${nom} — ${(e as Error).message}`); console.log("  ✗ " + nom + "\n      " + (e as Error).message); };
  try {
    const r = fn();
    if (r instanceof Promise) enAttente.push(r.then(() => { passed++; console.log("  OK " + nom); }, echec));
    else { passed++; console.log("  OK " + nom); }
  } catch (e) { echec(e); }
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
  // « allure » seule n'existe plus (elle se recalculait depuis la durée envoyée) : ignorée.
  assert.deepEqual(normaliserDetails(["allure", "titre", "duree", "titre", "pirate"]), ["titre", "duree"]);
  assert.deepEqual(normaliserDetails("titre"), [], "une chaîne n'est pas une liste");
});

test("détails masqués : retirés de l'activité AVANT d'être envoyés, la durée emporte l'allure", () => {
  const w = { title: "Rouen – Course à pied", duration_seconds: 3600, elevation_gain_m: 120, distance_km: 10 };
  assert.deepEqual(appliquerDetailsMasques(w, []), w, "rien de masqué doit tout garder");
  assert.equal(appliquerDetailsMasques(w, ["titre"]).title, null, "le titre (souvent la ville) sort encore");
  const sansDuree = appliquerDetailsMasques(w, ["duree"]);
  assert.equal(sansDuree.duration_seconds, null);
  assert.equal(sansDuree.sans_allure, true, "la durée masquée laisse l'allure, qui la trahit");
  assert.equal(appliquerDetailsMasques(w, ["denivele"]).elevation_gain_m, null);
  assert.equal(w.title, "Rouen – Course à pied", "l'activité d'origine a été modifiée en place");
  // Et l'écran respecte l'allure masquée.
  const k = (a: Parameters<typeof chiffresActivite>[0]) => chiffresActivite(a).map((c) => c.k);
  assert.ok(!k({ id: "1", ...appliquerDetailsMasques(w, ["duree"]) }).some((x) => x === "allure" || x === "duree"));
});

// ── Comptes bloqués (table `blocages`, migration 045) ─────────────────────────
type R = { data: unknown; error: unknown };
const faux = (r: R) => ({ from: () => ({ select: () => ({ or: async () => r }) }) }) as never;
const ABSENTE = { code: "PGRST205", message: "Could not find the table 'public.blocages' in the schema cache" };

test("la table pas encore créée : aucun blocage n'existe, rien ne casse", async () => {
  assert.equal(tableBlocagesAbsente(ABSENTE), true);
  assert.equal(tableBlocagesAbsente({ code: "42P01", message: 'relation "blocages" does not exist' }), true);
  assert.equal(tableBlocagesAbsente({ code: "57014", message: "timeout" }), false, "une panne passe pour « table absente » (donc « personne de bloqué »)");
  assert.equal(tableBlocagesAbsente(null), false);
  assert.deepEqual([...(await bloquesPour(faux({ data: null, error: ABSENTE }), A))!], []);
  assert.deepEqual(await blocageAvec(faux({ data: null, error: ABSENTE }), A, B), { jeLaiBloque: false, ilMaBloque: false });
});

test("une panne de lecture des blocages se dit (null), jamais « personne »", async () => {
  assert.equal(await bloquesPour(faux({ data: null, error: { code: "57014", message: "timeout" } }), A), null);
  assert.equal(await blocageAvec(faux({ data: null, error: { code: "57014", message: "timeout" } }), A, B), null);
});

test("un blocage compte dans les DEUX sens, et l'on sait qui a bloqué qui", async () => {
  const lignes = [{ bloqueur: A, bloque: B }];
  assert.deepEqual([...(await bloquesPour(faux({ data: lignes, error: null }), A))!], [B], "celui que j'ai bloqué reste dans mes listes");
  assert.deepEqual([...(await bloquesPour(faux({ data: lignes, error: null }), B))!], [A], "celui qui m'a bloqué reste dans mes listes");
  assert.deepEqual(await blocageAvec(faux({ data: lignes, error: null }), A, B), { jeLaiBloque: true, ilMaBloque: false });
  assert.deepEqual(await blocageAvec(faux({ data: lignes, error: null }), B, A), { jeLaiBloque: false, ilMaBloque: true });
});

test("le SQL 045 : table, deux sens, abonnement refusé, publications fermées, sans DROP", () => {
  const sql = readFileSync("supabase/migrations/045_blocages.sql", "utf8");
  assert.doesNotMatch(sql.replace(/--.*$/gm, ""), /\bdrop\b/i, "un DROP ferait afficher un avertissement destructif à Cyprien");
  assert.match(sql, /primary key \(bloqueur, bloque\)/);
  assert.match(sql, /using \(auth\.uid\(\) = bloqueur\) with check \(auth\.uid\(\) = bloqueur\)/, "chacun pourrait lire ou écrire les blocages des autres");
  assert.match(sql, /\(bloqueur = a and bloque = b\) or \(bloqueur = b and bloque = a\)/, "le blocage ne compte que dans un sens");
  // Relecture du 29/11 : hors de `public` (sinon RPC PostgREST) ET limitée à sa propre paire.
  assert.match(sql, /create or replace function prive\.bloque_entre\(a uuid, b uuid\)/, "bloque_entre est de nouveau publiée en RPC (qui m'a bloqué ?)");
  assert.doesNotMatch(sql.replace(/--.*$/gm, ""), /function public\.bloque_entre/);
  assert.match(sql, /select \(auth\.uid\(\) is null or auth\.uid\(\) in \(a, b\)\) and exists \(/, "un inscrit peut tester qui a bloqué qui");
  assert.match(sql, /revoke all on function prive\.bloque_entre\(uuid, uuid\) from public, anon;/);
  assert.match(sql, /raise exception 'Abonnement impossible';/, "le message du verrou révèle le blocage");
  assert.match(sql, /before insert on public\.follows[\s\S]{0,80}follows_refuse_bloques/, "la base laisse recréer l'abonnement");
  assert.match(sql, /not prive\.bloque_entre\(user_id, auth\.uid\(\)\)/, "les publications restent lisibles entre comptes bloqués");
  assert.match(sql, /exiger_aal2_si_mfa on public\.blocages as restrictive/, "la double authentification ne protège pas la table");
});

test("la visibilité des activités : défaut « tous », valeur absurde ignorée", () => {
  assert.equal(visibiliteDe(undefined), "tous");
  assert.equal(visibiliteDe({ activitesVisibles: "moi" }), "moi");
  assert.equal(visibiliteDe({ activitesVisibles: "MOI" }), "tous");
});

// ── Les routes et pages : ce qui protège ne doit pas disparaître ──────────────
test("bloquer : une ligne atomique, seulement quelqu'un de visible, abonnements coupés, échecs dits", () => {
  const r = codeNu("src/app/api/social/bloquer/route.ts");
  assert.match(r, /from\("blocages"\)\.upsert\(\{ bloqueur: user\.id, bloque: cible \}/, "le blocage n'est plus une ligne atomique");
  assert.doesNotMatch(r, /from\("notifications"\)/, "le blocage repasse par la ligne de préférences réécrite en entier");
  assert.match(r, /if \(!estUuid\(athleteId\) \|\| typeof bloquer !== "boolean"\)/);
  assert.match(r, /if \(cible === user\.id\)/, "on peut se bloquer soi-même");
  assert.match(r, /const accessible = await athleteAccessible\(admin, cible\);[\s\S]{0,250}status: 404/, "un identifiant deviné peut être bloqué (et son nom lu)");
  assert.match(r, /and\(follower_id\.eq\.\$\{user\.id\},following_id\.eq\.\$\{cible\}\),and\(follower_id\.eq\.\$\{cible\},following_id\.eq\.\$\{user\.id\}\)/, "les abonnements ne sont plus coupés dans les deux sens");
  assert.equal((r.match(/await journaliserEchec\(/g) ?? []).length, 3, "un échec d'écriture n'atteint plus error_logs");
  assert.match(r, /!estMasque\(masques, id\) \? \{ id, full_name: p\.full_name/, "la liste des bloqués dévoile le nom d'un athlète masqué");
});

test("un compte bloqué disparaît partout : profil, recherche, contacts, fil, abonnement", () => {
  const page = codeNu("src/app/dashboard/athletes/[id]/page.tsx");
  const iBloque = page.indexOf("if (blocage.ilMaBloque) return introuvable;");
  assert.ok(iBloque > 0, "un athlète qui m'a bloqué reste visible sur son profil");
  assert.ok(iBloque < page.indexOf('from("workouts")'), "les séances sont lues avant de vérifier le blocage");
  assert.match(page, /const voitActivites = !jeLaiBloque && peutVoirActivites\(/, "on voit les activités de quelqu'un qu'on a bloqué");
  const follow = codeNu("src/app/api/social/follow/route.ts");
  assert.match(follow, /athleteAccessible\(createAdminClient\(\), athleteId, user\.id\)/, "on peut s'abonner à qui nous a bloqués");
  assert.match(follow, /!bloques\.has\(a\.id\)/, "la recherche et les suggestions montrent les comptes bloqués");
  assert.match(codeNu("src/app/api/social/feed/route.ts"), /athleteAccessible\(createAdminClient\(\), auteur, user\.id\)/, "le fil d'un athlète ignore le blocage");
  const contacts = codeNu("src/app/api/social/contacts/route.ts");
  assert.match(contacts, /!bloques\.has\(p\.id\)/, "les contacts montrent les comptes bloqués");
  assert.match(contacts, /if \(error \|\| eSuivis \|\| bloques === null \|\| masques\.has\("\*"\)\) return NextResponse\.json\([^;]*status: 503 \}\);/, "une panne des abonnements affiche « Suivre » à un abonné (le clic le désabonnerait)");
  const vis = codeNu("src/lib/social/visibilite.ts");
  assert.match(vis, /visiteur \? bloqueEntre\(admin, id, visiteur\)/);
  assert.match(vis, /if \(error \|\| bloque === null\) return null;/, "une panne des blocages passe pour « accessible »");
  assert.match(vis, /if \(bloque\) return false;/);
  // Commentaires et « j'aime » (relecture du 29/11) : refusés entre comptes bloqués.
  const inter = codeNu("src/app/api/social/interact/route.ts");
  assert.match(inter, /const bloque = await bloqueEntre\(createAdminClient\(\), String\(\(post as \{ user_id: string \}\)\.user_id\), user\.id\);\s*if \(bloque === null\)[^;]*;\s*if \(bloque\) return NextResponse\.json\(\{ error: "Publication introuvable" \}, \{ status: 404 \}\);/, "un compte bloqué peut encore commenter ou aimer");
  assert.ok(inter.indexOf("bloqueEntre(") < inter.indexOf('if (raw.action === "comment")'), "le blocage est vérifié après l'écriture");
  // La LECTURE des commentaires aussi (2e relecture) : ni la publication d'un bloqué, ni ses commentaires ailleurs.
  const get = inter.slice(inter.indexOf("export async function GET"));
  assert.match(get, /if \(bloques\.has\(String\(\(post as \{ user_id: string \}\)\.user_id\)\)\) return NextResponse\.json\(\{ error: "Publication introuvable" \}, \{ status: 404 \}\);/, "on lit les commentaires sous la publication d'un compte bloqué");
  assert.match(get, /return !id \|\| !bloques\.has\(String\(id\)\);/, "les commentaires d'un compte bloqué restent affichés sous les publications des autres");
  assert.match(get, /if \(bloques === null\) return NextResponse\.json\([^;]*status: 503 \}\);/);
  // Fil de club : un membre masqué n'y apparaît pas.
  assert.match(codeNu("src/app/api/social/feed/route.ts"), /\.filter\(\(id\) => id === user\.id \|\| !estMasque\(masques, id\)\)/, "le fil de club montre un athlète masqué");
  const feed = codeNu("src/app/api/social/feed/route.ts");
  assert.match(feed, /canSee\(p, user\.id, followingIds\) && !bloques\.has\(String\(p\.user_id\)\)/, "le fil (club compris) montre les comptes bloqués");
  assert.match(feed, /if \(bloques === null\) return NextResponse\.json\(\{ error: "Fil indisponible" \}, \{ status: 503 \}\);/);
});

test("détails masqués appliqués côté SERVEUR, sauf pour soi-même — profil ET fil", () => {
  const feed = codeNu("src/app/api/social/feed/route.ts");
  assert.match(feed, /const masques = reglages === null \? DETAILS_MASQUABLES : normaliserDetails\(reglages\.get\(String\(p\.user_id\)\)\?\.detailsMasques\);/, "le fil laisse passer les détails masqués (ou les montre sur panne)");
  assert.match(feed, /return \{ \.\.\.p, workout: appliquerDetailsMasques\(w, masques\) \};/);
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
  // 16/12/2026 : la règle vit dans `membreAnonyme` (visibilite.ts), qui lit aussi « masqué de la communauté ».
  assert.match(l, /const cache = membreAnonyme\(\{ id, reglages, bloques, masques \}\);/, "la page des ligues ne passe plus par la règle d'anonymat");
  assert.match(codeNu("src/lib/social/visibilite.ts"), /return o\.reglages === null \|\| o\.reglages\.get\(o\.id\)\?\.leaguePublic === false\s*\|\| o\.bloques === null \|\| o\.bloques\.has\(o\.id\) \|\| estMasque\(o\.masques, o\.id\);/, "l'option des ligues est de nouveau ignorée (ou une panne expose les noms)");
  assert.match(l, /cache \? \{ \.\.\.m, user_id: `anonyme-\$\{i\}`, profiles: \{ full_name: null, avatar_url: null \} \}/, "un membre anonyme garde son identifiant (qui ouvre son profil)");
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

test("l'onglet enregistre un choix à la fois (deux choix croisés s'écrasaient)", () => {
  const c = codeNu("src/components/settings/ControlesConfidentialite.tsx");
  assert.match(c, /file\.derniere = file\.derniere\.then\(async \(\) => \{/, "les choix repartent en parallèle et s'écrasent");
});

void Promise.all(enAttente).then(() => {
  console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
  if (fails.length) { for (const f of fails) console.log(`  ✗ ${f}`); process.exit(1); }
});
