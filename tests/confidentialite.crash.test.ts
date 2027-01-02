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
import { authAccords } from "./aides/accords";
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
  assert.match(r, /const accessible = await athleteAccessible\(admin, cible, undefined, \{ memeSansAccord: true \}\);[\s\S]{0,250}status: 404/, "un identifiant deviné peut être bloqué (et son nom lu)");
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
  assert.match(follow, /athleteAccessible\(createAdminClient\(\), athleteId, user\.id, \{ parLien \}\)/, "on peut s'abonner à qui nous a bloqués");
  assert.match(follow, /const garde = dansAnnuaire\(masques, bloques, user\.id\);/, "la recherche et les suggestions montrent les comptes bloqués");
  assert.match(codeNu("src/lib/social/visibilite.ts"), /!estMasque\(masques, a\.id\) && a\.id !== moi && !bloques\.has\(a\.id\)/, "l'annuaire montre les comptes bloqués");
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
  assert.match(feed, /if \(bloques === null \|\| sansAccord === null\) return NextResponse\.json\(\{ error: "Fil indisponible" \}, \{ status: 503 \}\);/);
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
  // Depuis le 17/12/2026, l'onglet suit l'adresse à chaque navigation (`useSearchParams`), plus au seul montage.
  assert.match(v, /const cible = ongletDemande;\s*if \(cible && TABS\.some\(\(x\) => x\.k === cible\)\) setTab\(cible as TabKey\);/, "le lien ?onglet=confidentialite ne mène plus à l'onglet");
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

// ── Le lien d'un coureur MASQUÉ mène à lui, et à rien d'autre (16/12/2026) ─────────
// Défaut relevé la nuit du 16/12 : masqué, le coureur partageait son lien ou son QR code et
// l'ami lisait « Invitation introuvable ». Décision de Cyprien : partager SON lien est un choix
// explicite, il doit mener à lui. Caché partout ailleurs, et rien d'autre ne fuit.
const CLE = "cle-de-test-du-serveur";
const MASQUE_A = [{ user_id: A, data: { communityVisible: false } }];
/** Un faux client admin : `athletes_publics`, préférences (`notifications`) et blocages. */
const fauxAdmin = (o: { inscrit?: boolean; reglages?: unknown[]; blocages?: unknown[]; accords?: Parameters<typeof authAccords>[0] }) => ({
  auth: authAccords(o.accords),
  from: (t: string) => t === "athletes_publics"
    ? { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { onboarding_completed: o.inscrit ?? true }, error: null }) }) }) }
    : t === "blocages"
      ? { select: () => ({ or: async () => ({ data: o.blocages ?? [], error: null }) }) }
      : { select: () => ({ eq: async () => ({ data: o.reglages ?? [], error: null }) }) },
}) as never;

test("le lien d'un coureur masqué mène à lui : jeton vérifié, page, profil et bouton Suivre", async () => {
  const { jetonInvitation, jetonValide } = await import("../src/lib/social/jetonInvitation");
  const { lienAmi, invitationDepuisLien, cheminProfil, intentionDe, lireIntention, estJeton } = await import("../src/lib/social/amisLiens");
  const { accesAthlete, athleteAccessible } = await import("../src/lib/social/visibilite");
  const j = jetonInvitation(A, CLE)!;
  assert.ok(estJeton(j), `jeton mal formé : ${j}`);
  assert.equal(jetonValide(A, j, CLE), true, "le jeton de A n'ouvre pas A");
  // Le lien produit se relit, et le jeton traverse la connexion et l'inscription.
  const lien = lienAmi("https://pacevo.fr", A, j);
  assert.deepEqual(invitationDepuisLien(lien, "https://pacevo.fr"), { id: A, jeton: j }, "le scanner perd le jeton");
  assert.equal(cheminProfil(A, j), `/dashboard/athletes/${A}?c=${j}`);
  assert.deepEqual(lireIntention(intentionDe(A, j)), { id: A, jeton: j }, "l'inscription perd le jeton");
  assert.deepEqual(lireIntention(A), { id: A, jeton: null }, "une intention d'avant la mise à jour n'est plus reprise");
  // La décision : masqué + son lien = « lien » ; inscription inachevée = rien, lien ou pas.
  assert.equal(accesAthlete({ soiMeme: false, inscrit: true, masque: true, parLien: true }), "lien", "le lien d'un masqué ne mène toujours à personne");
  assert.equal(accesAthlete({ soiMeme: false, inscrit: false, masque: true, parLien: true }), "aucun", "un compte inachevé s'ouvre par un lien");
  assert.equal(accesAthlete({ soiMeme: false, inscrit: true, masque: false, parLien: false }), "complet");
  assert.equal(accesAthlete({ soiMeme: false, inscrit: true, masque: true, parLien: false }), "aucun", "un masqué s'ouvre SANS son lien");
  assert.equal(accesAthlete({ soiMeme: true, inscrit: false, masque: true, parLien: false }), "complet", "on ne se voit plus soi-même (masqué ou inachevé)");
  // L'abonnement (POST /api/social/follow) : le lien permet de suivre (ou de demander) un masqué…
  assert.equal(await athleteAccessible(fauxAdmin({ reglages: MASQUE_A }), A, B, { parLien: true }), true, "on ne peut pas suivre un masqué par son lien");
  // … mais pas un inachevé, ni quelqu'un qui nous a bloqués (ou qu'on a bloqué).
  assert.equal(await athleteAccessible(fauxAdmin({ reglages: MASQUE_A, inscrit: false }), A, B, { parLien: true }), false, "le lien ouvre un compte inachevé");
  assert.equal(await athleteAccessible(fauxAdmin({ reglages: MASQUE_A, blocages: [{ bloqueur: A, bloque: B }] }), A, B, { parLien: true }), false, "le lien passe un blocage");
  // Câblage : chaque porte vérifie le jeton reçu, jamais sa seule forme.
  assert.match(codeNu("src/app/api/social/follow/route.ts"), /const parLien = jetonValide\(athleteId, corps\.jeton\);\s*const accessible = await athleteAccessible\(createAdminClient\(\), athleteId, user\.id, \{ parLien \}\);/);
  assert.match(codeNu("src/app/dashboard/athletes/[id]/page.tsx"), /const jeton = id && typeof c === "string" && jetonValide\(id, c\) \? c : null;/);
  assert.match(codeNu("src/components/social/ProfilAthlete.tsx"), /<BoutonSuivre id=\{profil\.id\} etat=\{etat\} onChange=\{changerEtat\} grand jeton=\{profil\.parLien \? profil\.jeton : null\} \/>/, "le bouton Suivre n'envoie plus le jeton");
  // Le coureur partage bien un lien qui porte son jeton (annuaire, QR code, son profil).
  assert.match(codeNu("src/app/dashboard/communaute/page.tsx"), /jeton: jetonInvitation\(user\.id\),/, "mon lien n'emporte plus mon jeton");
  assert.match(codeNu("src/components/social/ProfilAthlete.tsx"), /lienAmi\(window\.location\.origin, profil\.id, profil\.soiMeme \? profil\.jeton : null\)/);
});

test("le jeton ne se devine pas : il n'ouvre que son coureur, et seulement avec la clé du serveur", async () => {
  const { jetonInvitation, jetonValide } = await import("../src/lib/social/jetonInvitation");
  const j = jetonInvitation(A, CLE)!;
  assert.equal(j.length, 22, "moins de 128 bits");
  assert.equal(jetonValide(B, j, CLE), false, "le jeton de A ouvre B");
  assert.notEqual(jetonInvitation(B, CLE), j);
  assert.equal(jetonValide(A, j, "une-autre-cle"), false, "le jeton se calcule sans la clé du serveur");
  assert.equal(jetonInvitation(A, ""), null, "un jeton calculé sans clé serait devinable");
  assert.equal(jetonValide(A, j, ""), false);
  assert.equal(jetonInvitation(A.toUpperCase(), CLE), j, "un lien en majuscules change de jeton");
  for (const x of [undefined, null, "", A, "a".repeat(22), j.slice(0, 21), j + "x", j.toUpperCase() === j ? "Z" + j.slice(1) : j.toUpperCase(), 42, {}, [j]]) {
    assert.equal(jetonValide(A, x, CLE), false, `accepté : ${JSON.stringify(x)}`);
  }
  for (const id of [undefined, null, "", "pas-un-uuid", 42]) assert.equal(jetonValide(id, j, CLE), false);
  // La comparaison se fait à temps constant : un `===` laisserait mesurer, caractère par
  // caractère, combien du jeton est juste.
  const jt = codeNu("src/lib/social/jetonInvitation.ts");
  assert.match(jt, /return a\.length === b\.length && timingSafeEqual\(a, b\);/, "le jeton n'est plus comparé à temps constant");
  assert.doesNotMatch(jt, /attendu === jeton|jeton === attendu/, "le jeton est comparé par `===`");
  // Le module de jeton (node:crypto, clé du serveur) ne part jamais dans un composant client.
  for (const f of ["src/components/social/AjouterAmis.tsx", "src/components/social/ProfilAthlete.tsx", "src/components/social/BoutonSuivre.tsx", "src/lib/social/amisLiens.ts"]) {
    assert.doesNotMatch(codeNu(f), /jetonInvitation"/, `${f} importe le module serveur du jeton`);
  }
});

test("le coureur masqué reste absent de la recherche, des suggestions et des ligues, lien ou pas", async () => {
  const { dansAnnuaire, athletesMasques, membreAnonyme, athleteAccessible } = await import("../src/lib/social/visibilite");
  const masques = await athletesMasques(fauxAdmin({ reglages: MASQUE_A }), []);
  const garde = dansAnnuaire(masques, new Set(), B);
  const trouves = [{ id: A }, { id: "11111111-2222-4333-8444-555555555555" }].filter(garde).map((x) => x.id);
  assert.ok(!trouves.includes(A), "le coureur masqué apparaît dans la recherche ou les suggestions");
  assert.equal(trouves.length, 1, "le filtre écarte aussi les visibles");
  assert.equal(membreAnonyme({ id: A, reglages: new Map(), bloques: new Set(), masques }), true, "le coureur masqué apparaît avec son nom dans les ligues");
  // Sans son lien, son identifiant seul ne suffit toujours pas (fil, abonnement).
  assert.equal(await athleteAccessible(fauxAdmin({ reglages: MASQUE_A }), A, B), false, "l'identifiant seul ouvre un masqué");
  // La recherche ne lit jamais de jeton : seul le POST (suivre) le fait.
  const route = codeNu("src/app/api/social/follow/route.ts");
  const get = route.slice(route.indexOf("export async function GET"), route.indexOf("export async function POST"));
  assert.doesNotMatch(get, /jeton|parLien/, "la recherche ou les suggestions lisent le jeton");
  assert.match(get, /const garde = dansAnnuaire\(masques, bloques, user\.id\);/, "la recherche ne passe plus par le filtre de l'annuaire");
  // Le fil d'un masqué reste fermé même à qui a son lien (il ne reçoit pas de jeton).
  assert.doesNotMatch(codeNu("src/app/api/social/feed/route.ts"), /parLien|jeton/, "le fil d'un masqué s'ouvre par son lien");
});

test("par son lien, rien d'autre ne fuit : prénom et photo, ni ligue, ni compteurs, ni activités", async () => {
  const { profilParLien } = await import("../src/lib/social/visibilite");
  const v = profilParLien({ id: A, nom: "Élodie Martin-Durand", avatar: "https://x/a.jpg", prive: true, etat: "suivi", bloque: false, jeton: "j" });
  assert.equal(v.nom, "Élodie", "le nom complet sort par le lien");
  assert.equal(v.visible, false, "le profil s'ouvre en entier (même à un abonné : masqué, ses abonnés ne le voient plus)");
  assert.equal(v.ligue, null, "la ligue sort");
  assert.equal(v.abonnes, null, "le nombre d'abonnés sort");
  assert.equal(v.abonnements, null, "le nombre d'abonnements sort");
  assert.equal(v.nbActivites, null, "le nombre d'activités sort");
  assert.equal(v.activitesCachees, "masque", "les activités ne sont pas dites cachées");
  assert.equal(v.prive, true, "un compte privé ne dit plus qu'il faut une demande");
  assert.deepEqual(Object.keys(v).sort(), ["abonnements", "abonnes", "activitesCachees", "avatar", "bloque", "etat", "id", "jeton", "ligue", "nbActivites", "nom", "parLien", "prive", "soiMeme", "visible"], "un champ de plus sort par le lien");
  // La page s'arrête AVANT toute lecture de séance, de photo ou de galerie.
  const p = codeNu("src/app/dashboard/athletes/[id]/page.tsx");
  const iArret = p.indexOf("if (parLien) {");
  assert.ok(iArret > 0, "le profil ouvert par lien ne s'arrête plus avant les activités");
  assert.match(p.slice(iArret, iArret + 260), /return <ProfilAthlete profil=\{profilParLien\(\{[^}]*\}\)\} activites=\{\[\]\} \/>;/, "le profil par lien n'est plus construit par `profilParLien`");
  for (const lecture of ['from("workouts")', "galerieDe(admin"]) assert.ok(p.indexOf(lecture) > iArret, `${lecture} est lu avant l'arrêt du profil par lien`);
  // La page publique : prénom seul, par la même fonction.
  assert.match(codeNu("src/app/amis/[id]/page.tsx"), /athlete = \{ full_name: prenomSeul\(p\.full_name\), avatar_url: p\.avatar_url \?\? null \};/);
});

test("un lien `?c=` collé dans la recherche : la carte (avec Suivre) d'un coureur visible, « Voir son profil » pour un masqué", async () => {
  const { invitationColle, vueLienColle } = await import("../src/lib/social/amisLiens");
  const { jetonInvitation } = await import("../src/lib/social/jetonInvitation");
  const { PROFIL_I18N } = await import("../src/components/social/profilI18n");
  const colle = invitationColle(`https://pacevo.fr/amis/${A}?c=${jetonInvitation(A, CLE)}`)!;
  assert.ok(colle.jeton, "le jeton du lien collé est perdu");
  const vue = (athletes: { id: string }[] | null, panne = false) => vueLienColle({ colle: colle.id, jeton: colle.jeton, moi: B, athletes, panne });
  // Coureur VISIBLE : l'annuaire le trouve → sa carte et Suivre, pas un simple bouton.
  assert.equal(vue([{ id: A }]), "liste", "le lien d'un coureur visible n'affiche plus sa carte avec Suivre");
  // Pendant la lecture et en panne : la liste garde la main (squelette, panne dite).
  assert.equal(vue(null), "liste", "« ouvrir le profil » s'affiche avant que l'annuaire ait répondu");
  assert.equal(vue([], true), "liste", "une panne passe pour un coureur masqué");
  // Coureur MASQUÉ : l'annuaire ne le trouve pas (404) → ouvrir son profil, jeton compris.
  assert.equal(vue([]), "ouvrir", "le lien d'un coureur masqué ne mène plus à lui depuis la recherche");
  // Sans jeton, un introuvable reste introuvable ; mon propre lien se dit.
  assert.equal(vueLienColle({ colle: A, jeton: null, moi: B, athletes: [], panne: false }), "liste");
  assert.equal(vueLienColle({ colle: B, jeton: colle.jeton, moi: B, athletes: null, panne: false }), "moi");
  // Le bouton parle du profil d'un AUTRE (« Voir son profil »), dans les 5 langues.
  for (const lg of ["fr", "en", "de", "es", "pt"]) {
    assert.ok(PROFIL_I18N[lg].voirSonProfil?.trim(), `${lg}.voirSonProfil manque`);
    assert.notEqual(PROFIL_I18N[lg].voirSonProfil, PROFIL_I18N[lg].voirProfil, `${lg} : « Voir mon profil » pour le profil d'un autre`);
  }
  assert.equal(PROFIL_I18N.fr.voirSonProfil, "Voir son profil");
  const a = codeNu("src/components/social/AjouterAmis.tsx");
  assert.match(a, /const vueColle = vueLienColle\(\{ colle, jeton: jetonColle, moi: moi\.id, athletes, panne \}\);/, "l'écran ne passe plus par `vueLienColle`");
  assert.match(a, /\{p\.voirSonProfil\}/, "le bouton dit « Voir mon profil » pour le profil d'un autre");
  assert.doesNotMatch(a, /colle === moi\.id \|\| jetonColle/, "un lien avec jeton saute de nouveau la recherche");
});

// ── Clé dédiée du jeton d'invitation (16/12/2026) ──────────────────────────────
// `INVITATION_HMAC_SECRET` d'abord ; absente, l'ancienne clé (même jeton qu'avant) ; aucune
// des deux : pas de jeton. Et les liens déjà partagés restent acceptés quand on l'ajoute.
// Les tests asynchrones s'entrelacent : chaque passage par l'environnement attend le précédent.
let fileEnv: Promise<unknown> = Promise.resolve();
function avecEnv<T>(env: { dediee?: string; ancienne?: string }, fn: () => T | Promise<T>): Promise<T> {
  const tour = fileEnv.then(() => sousEnv(env, fn));
  fileEnv = tour.catch(() => undefined);
  return tour;
}
async function sousEnv<T>(env: { dediee?: string; ancienne?: string }, fn: () => T | Promise<T>): Promise<T> {
  const avant = { d: process.env.INVITATION_HMAC_SECRET, a: process.env.SUPABASE_SERVICE_ROLE_KEY };
  const poser = (k: string, v: string | undefined) => { if (v === undefined) delete process.env[k]; else process.env[k] = v; };
  poser("INVITATION_HMAC_SECRET", env.dediee); poser("SUPABASE_SERVICE_ROLE_KEY", env.ancienne);
  try { return await fn(); } finally { poser("INVITATION_HMAC_SECRET", avant.d); poser("SUPABASE_SERVICE_ROLE_KEY", avant.a); }
}
// La formule d'AVANT, recopiée ici : le jeton des liens déjà partagés ne doit pas bouger.
const ancienneFormule = async (id: string, cle: string) => {
  const { createHmac } = await import("node:crypto");
  const k = createHmac("sha256", cle).update("pacevo/amis/invitation/v1").digest();
  return createHmac("sha256", k).update(id.toLowerCase()).digest().subarray(0, 16).toString("base64url");
};
const DEDIEE = "cle-dediee-de-test", ANCIENNE = "cle-service-de-test";

test("clé dédiée présente : le jeton est fabriqué avec elle, pas avec l'ancienne", async () => {
  const { jetonInvitation, jetonValide } = await import("../src/lib/social/jetonInvitation");
  await avecEnv({ dediee: DEDIEE, ancienne: ANCIENNE }, async () => {
    const j = jetonInvitation(A)!;
    assert.equal(j, await ancienneFormule(A, DEDIEE), "la clé dédiée n'est pas utilisée");
    assert.notEqual(j, await ancienneFormule(A, ANCIENNE), "le jeton est encore signé par l'ancienne clé");
    assert.equal(jetonValide(A, j), true, "le jeton de la clé dédiée est refusé");
    assert.equal(jetonValide(B, j), false);
  });
  // Seule la clé dédiée (sans l'ancienne) : elle suffit.
  await avecEnv({ dediee: DEDIEE }, async () => {
    assert.equal(jetonInvitation(A), await ancienneFormule(A, DEDIEE));
    assert.equal(jetonValide(A, jetonInvitation(A)), true);
  });
});

test("clé dédiée absente (ou vide) : l'ancienne clé, et EXACTEMENT le jeton d'avant", async () => {
  const { jetonInvitation, jetonValide } = await import("../src/lib/social/jetonInvitation");
  for (const dediee of [undefined, ""]) {
    await avecEnv({ dediee, ancienne: ANCIENNE }, async () => {
      const avant = await ancienneFormule(A, ANCIENNE);
      assert.equal(jetonInvitation(A), avant, `les liens déjà partagés changent de jeton (clé dédiée ${JSON.stringify(dediee)})`);
      assert.equal(jetonValide(A, avant), true, "un lien déjà partagé ne mène plus à son coureur");
      assert.equal(jetonValide(A, await ancienneFormule(A, DEDIEE)), false, "un jeton d'une autre clé passe");
    });
  }
});

test("ni clé dédiée ni ancienne clé : aucun jeton, aucun accepté", async () => {
  const { jetonInvitation, jetonValide } = await import("../src/lib/social/jetonInvitation");
  for (const vide of [undefined, ""]) {
    await avecEnv({ dediee: vide, ancienne: vide }, async () => {
      assert.equal(jetonInvitation(A), null, "un jeton est calculé sans clé (devinable)");
      for (const cle of [DEDIEE, ANCIENNE, "", "undefined"]) assert.equal(jetonValide(A, await ancienneFormule(A, cle)), false, `accepté sans clé : ${cle}`);
    });
  }
  // Aucune valeur par défaut codée en dur dans le module.
  assert.doesNotMatch(codeNu("src/lib/social/jetonInvitation.ts"), /(INVITATION_HMAC_SECRET|SUPABASE_SERVICE_ROLE_KEY)\s*(\?\?|\|\|)\s*["'`]/, "une clé de repli est codée en dur");
});

test("la clé dédiée ajoutée, les liens DÉJÀ partagés (ancienne clé) restent acceptés, à temps constant", async () => {
  const { jetonInvitation, jetonValide } = await import("../src/lib/social/jetonInvitation");
  const ancien = await ancienneFormule(A, ANCIENNE);
  await avecEnv({ dediee: DEDIEE, ancienne: ANCIENNE }, async () => {
    assert.equal(jetonValide(A, ancien), true, "ajouter la clé dédiée casse les liens déjà partagés");
    assert.equal(jetonValide(B, ancien), false, "l'ancien jeton de A ouvre B");
    assert.equal(jetonValide(A, await ancienneFormule(A, "une-troisieme-cle")), false, "n'importe quelle clé passe");
    assert.notEqual(jetonInvitation(A), ancien, "la fabrication reste sur l'ancienne clé");
  });
  // Sans l'ancienne clé, l'ancien jeton ne vaut plus rien (la clé dédiée seule ne l'ouvre pas).
  await avecEnv({ dediee: DEDIEE }, () => assert.equal(jetonValide(A, ancien), false, "l'ancien jeton passe sans l'ancienne clé"));
  // Les deux comparaisons à temps constant, sans court-circuit sur la première.
  const jt = codeNu("src/lib/social/jetonInvitation.ts");
  assert.match(jt, /return a\.length === b\.length && timingSafeEqual\(a, b\);/);
  assert.match(jt, /for \(const m of cles\) ok = egalA\(id, jeton, m\) \|\| ok;/, "la vérification s'arrête à la première clé (durée révélatrice) ou n'essaie plus chaque clé");
});

test("compte pas encore prêt : l'intention (id + jeton vérifié) est retenue AVANT le détour par l'accord ou le questionnaire", async () => {
  const { porteInvitation, cheminProfil, intentionDe, lireIntention } = await import("../src/lib/social/amisLiens");
  const { jetonInvitation } = await import("../src/lib/social/jetonInvitation");
  // La décision.
  assert.equal(porteInvitation({ connecte: false, idValide: true, consenti: false, profilIncomplet: true }), "page", "un visiteur sans compte n'a plus la page publique");
  assert.equal(porteInvitation({ connecte: true, idValide: false, consenti: true, profilIncomplet: false }), "page", "un identifiant invalide part vers un profil");
  assert.equal(porteInvitation({ connecte: true, idValide: true, consenti: true, profilIncomplet: false }), "profil", "un compte prêt ne va plus tout droit au profil");
  assert.equal(porteInvitation({ connecte: true, idValide: true, consenti: false, profilIncomplet: false }), "retenir", "sans accord santé, le jeton se perd sur /consentement");
  assert.equal(porteInvitation({ connecte: true, idValide: true, consenti: true, profilIncomplet: true }), "retenir", "questionnaire inachevé : le jeton se perd sur /onboarding");
  // Ce qui est retenu se reprend tel quel à la fin (`ReprendreInvitation` → `lireIntention`).
  const j = jetonInvitation(A, CLE)!;
  assert.deepEqual(lireIntention(intentionDe(A, j)), { id: A, jeton: j });
  assert.equal(cheminProfil(A, j), `/dashboard/athletes/${A}?c=${j}`);
  // Câblage : la page lit l'accord et le questionnaire, ne redirige tout droit que pour un compte
  // prêt, et sinon retient AVANT de partir ; rien de l'athlète n'est lu ni affiché sur ce chemin.
  const p = codeNu("src/app/amis/[id]/page.tsx");
  const iUser = p.indexOf("if (user && valide) {");
  const iFin = p.indexOf("let athlete");
  assert.ok(iUser > 0 && iFin > iUser, "le chemin du visiteur connecté a disparu");
  const bloc = p.slice(iUser, iFin);
  assert.match(bloc, /const porte = porteInvitation\(\{ connecte: true, idValide: true, consenti: aConsenti\(user\.app_metadata\), profilIncomplet \}\);/, "la page ne lit plus l'accord santé");
  assert.match(bloc, /\.from\("profiles"\)\.select\("onboarding_completed"\)\.eq\("id", user\.id\)/, "la page ne lit plus le questionnaire du visiteur");
  assert.match(bloc, /const profilIncomplet = !!eMoi \|\| \(moi !== null && \(moi as \{ onboarding_completed\?: boolean \| null \}\)\.onboarding_completed !== true\);/, "un profil illisible ou inachevé part sans retenir");
  assert.match(bloc, /if \(porte === "profil"\) redirect\(cheminProfil\(valide, jeton\)\);/);
  assert.match(bloc, /<RetenirIntention id=\{valide\} jeton=\{jeton\} suite=\{cheminProfil\(valide, jeton\)\} \/>/, "l'intention n'est pas retenue avant le détour");
  assert.doesNotMatch(bloc, /full_name|avatar_url|athlete/, "le chemin « retenir » affiche quelque chose de l'athlète");
  // Le jeton retenu est celui VÉRIFIÉ (un faux ne traverse pas), lu avant ce chemin.
  assert.ok(p.indexOf("jetonValide(valide, c)") < iUser, "le jeton retenu n'est pas vérifié");
  // Le composant écrit le stockage AVANT de partir.
  const r = codeNu("src/app/amis/[id]/RetenirIntention.tsx");
  const iEcrit = r.indexOf("localStorage.setItem(CLE_SUIVRE, intentionDe(id, jeton))");
  const iPart = r.indexOf("if (suite) router.replace(suite);");
  assert.ok(iEcrit > 0 && iPart > iEcrit, "on part vers le profil avant d'avoir retenu l'intention");
  // Et c'est bien `ReprendreInvitation` (tableau de bord) qui la reprend.
  assert.match(codeNu("src/components/social/ReprendreInvitation.tsx"), /const intention = lireIntention\(brut\);\s*if \(intention && intention\.id !== moi\) router\.push\(cheminProfil\(intention\.id, intention\.jeton\)\);/);
});

void Promise.all(enAttente).then(() => {
  console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
  if (fails.length) { for (const f of fails) console.log(`  ✗ ${f}`); process.exit(1); }
});
