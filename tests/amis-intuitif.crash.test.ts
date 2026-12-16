/**
 * CRASH-TESTS « AJOUTER DES AMIS » VU PAR UN DÉBUTANT (16/12/2026).
 *
 * Défauts trouvés en refaisant le parcours d'un débutant :
 *  1. « elodie » ne trouvait pas « Élodie » ; « % » tapé listait tout le monde (joker SQL) ;
 *     « dupont jean » ne trouvait pas « Jean Dupont ».
 *  2. Un lien de profil collé dans la barre était cherché comme un NOM (aucun résultat).
 *  3. Le bouton était une BASCULE : un double clic, ou un écran périmé, retirait un suivi
 *     qu'on voulait poser ; et toucher « Abonné » désabonnait sans rien demander.
 *  4. Deux clics simultanés : le second insert (clé en double) s'annonçait « Impossible
 *     de suivre » alors que le suivi existait.
 *  5. La liste des masqués illisible masquait tout le monde : la panne s'affichait
 *     « aucun athlète » (recherche) ou « aucun contact sur Pacevo ».
 *  6. Une demande acceptée disparaissait : rien ne disait que la messagerie restait fermée
 *     tant qu'on ne suivait pas en retour. Les compteurs d'abonnés ne menaient nulle part.
 *  7. Les erreurs du bouton s'affichaient en français dans les cinq langues.
 *
 *   npx tsx tests/amis-intuitif.crash.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chercherParPages, memeNom, motifRecherche, motifsRecherche, motsRecherche, nomCorrespond, sansAccents } from "../src/lib/social/rechercheNom";
import { lienColle, lienAmi } from "../src/lib/social/amisLiens";
import { actionPour } from "../src/lib/social/confidentialite";
import { PROFIL_I18N } from "../src/components/social/profilI18n";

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
/** Le code sans ses commentaires (sans couper les `://`). */
const codeNu = (f: string) => readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
const ID = "0f8fad5b-d9cb-469f-a165-70867728950e";

/** Ce que ferait la base avec le motif (`ilike`, `_` = un caractère, `%` = n'importe quoi). */
const ilike = (nom: string, motif: string) =>
  new RegExp("^" + motif.split("").map((c) => (c === "%" ? ".*" : c === "_" ? "." : c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))).join("") + "$", "is").test(nom.normalize("NFC"));
/** La recherche complète : la base filtre par le motif, puis le serveur trie mot par mot. */
const trouve = (nom: string, q: string) => {
  const mots = motsRecherche(q);
  const motifs = motifsRecherche(mots);
  return motifs.length > 0 && motifs.every((m) => ilike(nom, m)) && nomCorrespond(nom, mots);
};

console.log("\n=== AJOUTER DES AMIS — PARCOURS D'UN DÉBUTANT ===\n");

// ── 1. Recherche ─────────────────────────────────────────────────────────────
test("les accents ne comptent pas, dans un sens comme dans l'autre", () => {
  for (const [nom, q] of [["Élodie Martin", "elodie"], ["Elodie Martin", "Élodie"], ["Léa", "lea"], ["François Pérez", "francois"],
    ["Núria", "nuria"], ["Jürgen Müller", "muller"], ["ÇA VA", "ça"], ["Zoë", "ZOE"],
    // Lettres sans accent combinable et ligatures (relecture du 16/12) : la base garde la lettre d'origine.
    ["Søren Kierkegaard", "soren"], ["Søren", "SØREN"], ["Łukasz Kowalski", "lukasz"], ["Johann Strauß", "strauss"],
    ["Johann Strauss", "strauß"], ["Ærø Hansen", "aero"], ["Cœur Vaillant", "coeur"], ["Coeur Vaillant", "cœur"], ["Thomas Đoković", "dokovic"]] as const) {
    assert.ok(trouve(nom, q), `« ${q} » ne trouve pas « ${nom} »`);
  }
  assert.equal(sansAccents("ÉÈÊËéèêë"), "eeeeeeee");
  assert.equal(sansAccents("ØøŁłßÆæŒœĐđ"), "oolls" + "saeaeoeoedd");
});

test("plusieurs mots, dans n'importe quel ordre, tirets et apostrophes compris", () => {
  assert.ok(trouve("Jean Dupont", "dupont jean"));
  assert.ok(trouve("Jean-Pierre Dupont", "jean pierre"));
  assert.ok(trouve("Jean-Pierre Dupont", "jean-pierre"));
  assert.ok(trouve("Anne D'Arc", "d'arc"));
  assert.ok(trouve("Anne D'Arc", "darc") === false, "un mot collé n'est pas le même mot");
  assert.ok(!trouve("Jean Dupont", "jean martin"), "un mot absent du nom passe quand même");
  assert.ok(trouve("Marie", "  MAR  "), "espaces et majuscules autour d'un mot");
});

test("aucun caractère tapé ne devient un joker SQL (%, _, *, \\)", () => {
  for (const q of ["%", "_", "*", "\\", "%%%", "a%b", "_e_", "jean*", "100%", "a\\%"]) {
    const motif = motifRecherche(motsRecherche(q));
    if (motif === null) continue;
    // Seuls « _ », des lettres sûres et les « % » que pose le serveur (ligatures) : rien du texte tapé.
    assert.match(motif, /^%[_%bfgjkmpqrvwx0-9]*%$/, `motif dangereux pour « ${q} » : ${motif}`);
    assert.ok(!motif.includes("*") && !motif.includes("\\"), `joker transmis pour « ${q} »`);
  }
  // « % » seul ne doit lister personne : il n'y a aucun mot à chercher.
  assert.equal(motifRecherche(motsRecherche("%")), null);
  assert.deepEqual(motsRecherche("jean*"), ["jean"], "un joker tapé colle au mot");
  assert.match(codeNu("src/app/api/social/follow/route.ts"), /if \(!motif && \(params\.get\("q"\) \?\? ""\)\.trim\(\) !== ""\) return NextResponse\.json\(\{ athletes: \[\] \}\);/, "« % » tapé renvoie les suggestions sous « Résultats »");
  assert.ok(!trouve("Jean Dupont", "%"), "« % » trouve n'importe qui");
  assert.ok(!trouve("Jean Dupont", "*"), "« * » (joker PostgREST) trouve n'importe qui");
});

test("entrées absurdes : jamais de plantage, jamais de recherche fantôme", () => {
  for (const q of [undefined, null, 42, {}, [], "", "   ", "-'.,", "\n\t", "%", "*_*"]) {
    assert.deepEqual(motsRecherche(q), [], `mots inventés pour ${JSON.stringify(q)}`);
  }
  assert.equal(motifRecherche([]), null);
  assert.equal(nomCorrespond(null, ["a"]), false);
  assert.equal(nomCorrespond("Jean", []), false, "une recherche vide trouve tout le monde");
  assert.ok(motsRecherche("a ".repeat(500)).length <= 5, "un paragraphe collé devient 500 mots");
  assert.ok(motsRecherche("x".repeat(5000)).join("").length <= 80, "une chaîne géante n'est pas bornée");
  // Le motif part du mot le plus long, le plus sélectif.
  assert.equal(motifRecherche(motsRecherche("al bertrand")), "%b_r_r___%");
  // Un motif par mot (les 3 plus longs), sans ordre imposé : bien plus sélectif.
  assert.deepEqual(motifsRecherche(motsRecherche("jean dupont")), ["%__p___%", "%j___%"]);
  assert.equal(motifsRecherche(motsRecherche("a b c d e")).length, 3);
});

test("la route cherche avec le motif sûr et trie mot par mot ; plus jamais `%${q}%`", () => {
  const r = codeNu("src/app/api/social/follow/route.ts");
  assert.doesNotMatch(r, /ilike\("full_name", `%\$\{q\}%`\)/, "la recherche brute (jokers, accents) est revenue");
  assert.match(r, /const mots = motsRecherche\(params\.get\("q"\)\);\s*const motifs = motifsRecherche\(mots\);/);
  assert.match(r, /for \(const m of motifs\) page = page\.ilike\("full_name", m\);\s*return page\.order\("id"\)\.range\(de, a\);/, "la recherche n'est plus lue par pages, dans un ordre stable, avec tous les mots");
  assert.match(r, /\(a: \{ id: string; full_name\?: string \| null \}\) => garde\(a\) && nomCorrespond\(a\.full_name, mots\)/, "les candidats larges ne sont plus triés mot par mot");
  assert.match(r, /if \(!resultat\) return NextResponse\.json\([^;]*status: 503 \}\);/, "une page illisible passe pour « personne »");
  assert.match(r, /\.\.\.\(tronque \? \{ tronque: true \} : \{\}\)/, "la borne atteinte ne se dit plus");
  assert.match(codeNu("src/components/social/AjouterAmis.tsx"), /\{tronque && athletes !== null && <p[^>]*>\{d\.tropDeNoms\}<\/p>\}/, "l'écran ne dit plus que la recherche a été bornée");
});

test("les suggestions n'affichent ni moi, ni un second compte à mon nom (constat en production du 16/12)", () => {
  assert.ok(memeNom("Cyprien Dumez", "cyprien  dumez"));
  assert.ok(memeNom("Cyprien Dumez", "CYPRIEN-DUMEZ"));
  assert.ok(memeNom("Élodie Martin", "elodie martin"));
  assert.ok(!memeNom("Cyprien Dumez", "Cyprien Dumezil"), "un nom plus long passe pour un homonyme");
  for (const [a, b] of [[null, null], ["", ""], ["  ", " "], [undefined, "x"], ["x", 3]] as const) {
    assert.equal(memeNom(a, b), false, `homonyme inventé : ${JSON.stringify([a, b])}`);
  }
  const r = codeNu("src/app/api/social/follow/route.ts");
  // 16/12/2026 : le filtre vit dans `dansAnnuaire` (visibilite.ts), appelé avec MON identifiant.
  assert.match(r, /const garde = dansAnnuaire\(masques, bloques, user\.id\);/, "mon propre compte revient dans la liste");
  assert.match(codeNu("src/lib/social/visibilite.ts"), /a\.id !== moi/, "mon propre compte revient dans la liste");
  assert.match(r, /sb\.from\(TABLE_ATHLETES\)\.select\("full_name"\)\.eq\("id", user\.id\)\.maybeSingle\(\)/);
  assert.match(r, /suggestable\(visible, user\.id, new Set\(statuts\.keys\(\)\)\)\s*\.filter\(\(a\) => !memeNom\(a\.full_name, \(moi as \{ full_name\?: string \| null \} \| null\)\?\.full_name\)\)/, "un second compte à mon nom m'est suggéré");
  // Seulement les suggestions : la recherche trouve toujours un vrai homonyme.
  assert.match(r, /athletes: \(q \? visible : suggestable/);
});

test("au-delà de 200 candidats, la bonne personne est trouvée (lecture par pages)", async () => {
  // 450 homonymes larges (« Elena … » passe le motif de « elodie »), la vraie Élodie au 330e rang.
  const motifs = motifsRecherche(motsRecherche("elodie"));
  const base = Array.from({ length: 450 }, (_, i) => ({ id: String(i).padStart(4, "0"), full_name: i === 330 ? "Élodie Martin" : `Elena ${i}` }));
  assert.ok(base.filter((l) => motifs.every((m) => ilike(l.full_name, m))).length > 400, "la base factice ne tend pas assez de candidats");
  const lectures: [number, number][] = [];
  const lire = async (de: number, a: number) => {
    lectures.push([de, a]);
    return { data: base.filter((l) => motifs.every((m) => ilike(l.full_name, m))).slice(de, a + 1), error: null };
  };
  const r = await chercherParPages(lire, (l) => nomCorrespond(l.full_name, motsRecherche("elodie")));
  assert.ok(r, "la recherche est tombée en panne");
  assert.deepEqual(r!.trouves.map((l) => l.full_name), ["Élodie Martin"], "Élodie, au-delà de la 200e ligne, est coupée en silence");
  assert.equal(r!.tronque, false, "la fin des candidats est prise pour une borne");
  assert.deepEqual(lectures, [[0, 199], [200, 399], [400, 599]], "les pages ne se suivent pas");
  // Borne atteinte : on le dit. Panne : null.
  const sansFin = async (de: number, a: number) => ({ data: Array.from({ length: a - de + 1 }, (_, i) => ({ full_name: `Elena ${de + i}` })), error: null });
  const borne = await chercherParPages(sansFin, () => false);
  assert.equal(borne?.tronque, true, "5 pages pleines sans fin ne se signalent pas");
  assert.equal(await chercherParPages(async () => ({ data: null, error: { message: "timeout" } }), () => true), null, "une page illisible passe pour « personne »");
  // 30 correspondances suffisent : on s'arrête.
  const nb = await chercherParPages(async (de, a) => ({ data: Array.from({ length: a - de + 1 }, (_, i) => de + i), error: null }), () => true);
  assert.equal(nb?.trouves.length, 30);
});

test("son propre lien collé : une réponse encore en route ne s'affiche pas", () => {
  assert.match(codeNu("src/components/social/AjouterAmis.tsx"), /if \(colle === moi\.id\) \{ tour\.current\+\+; return; \}/);
});

// ── 2. Un lien collé ─────────────────────────────────────────────────────────
test("un lien de profil ou un identifiant collé ouvre l'athlète ; un nom reste un nom", () => {
  assert.equal(lienColle(lienAmi("https://pacevo.fr", ID)), ID);
  assert.equal(lienColle(`  ${lienAmi("https://pacevo.fr", ID.toUpperCase())}  `), ID);
  assert.equal(lienColle(ID.toUpperCase()), ID);
  for (const x of ["Jean Dupont", "https://pacevo.fr/blog", `https://pacevo.fr/amis/${ID}/x`, "javascript:alert(1)", `ftp://pacevo.fr/amis/${ID}`, "", null, 3, "h".repeat(400)]) {
    assert.equal(lienColle(x), null, `pris pour un lien de profil : ${JSON.stringify(x)}`);
  }
  const a = codeNu("src/components/social/AjouterAmis.tsx");
  assert.match(a, /fetch\(id \? `\/api\/social\/follow\?id=\$\{id\}` : `\/api\/social\/follow\?q=\$\{encodeURIComponent\(query\)\}`\)/, "un lien collé est cherché comme un nom");
  assert.match(a, /vueColle === "moi" \?/, "son propre lien collé affiche « introuvable » au lieu de le dire");
});

test("une réponse en retard ne remplace pas les résultats de la frappe suivante", () => {
  const a = codeNu("src/components/social/AjouterAmis.tsx");
  assert.match(a, /const n = \+\+tour\.current;/);
  assert.ok((a.match(/n !== tour\.current\) return;/g) ?? []).length >= 2, "la réponse d'une ancienne frappe s'affiche");
  assert.match(a, /setAthletes\(null\);\s*setTronque\(false\);\s*const id = setTimeout/, "les suggestions restent affichées sous « Résultats » pendant la recherche");
  assert.match(a, /const recherche = q\.trim\(\);/, "des espaces seuls passent pour une recherche");
});

// ── 3. Suivre, retirer, double clic ──────────────────────────────────────────
test("le bouton envoie l'action voulue, jamais une bascule", () => {
  assert.equal(actionPour("aucun"), "suivre");
  assert.equal(actionPour("suivi"), "retirer");
  assert.equal(actionPour("attente"), "retirer");
  const b = codeNu("src/components/social/BoutonSuivre.tsx");
  assert.match(b, /JSON\.stringify\(\{ athleteId: id, action: actionPour\(avant\), \.\.\.\(jeton \? \{ jeton \} : \{\}\) \}\)/, "le bouton n'envoie plus d'action : un double clic retire le suivi");
});

test("retirer un ami ou annuler une demande demande un second geste", () => {
  const b = codeNu("src/components/social/BoutonSuivre.tsx");
  assert.match(b, /if \(courant === "aucun" \|\| confirme\) \{ void envoyer\(\); return; \}\s*setConfirme\(true\);/, "toucher « Abonné » désabonne sans confirmation");
  assert.match(b, /if \(occupe\) return;/, "un second clic pendant l'envoi repart");
  assert.match(b, /disabled=\{occupe\}/);
});

test("la route : une action dite ne s'inverse jamais, un doublon simultané est un succès", () => {
  const r = codeNu("src/app/api/social/follow/route.ts");
  assert.match(r, /if \(corps\.action !== undefined && corps\.action !== "suivre" && corps\.action !== "retirer"\) \{\s*return NextResponse\.json\(\{ error: "Action invalide" \}, \{ status: 400 \}\);/);
  assert.match(r, /const seulementSuivre = corps\.seulementSuivre === true \|\| action === "suivre";/, "« suivre » sur un athlète déjà suivi le retire");
  const iSuivre = r.indexOf("if (existing && seulementSuivre)");
  const iRetirerRien = r.indexOf('if (!existing && action === "retirer") return NextResponse.json({ following: false, etat: "aucun" });');
  const iDelete = r.indexOf('.from("follows").delete()');
  const iInsert = r.indexOf(".insert(");
  assert.ok(iSuivre > 0 && iSuivre < iDelete, "« suivre » passe après le retrait");
  assert.ok(iRetirerRien > 0 && iRetirerRien < iInsert, "« retirer » sur un athlète non suivi crée un suivi");
  assert.match(r, /if \(error\?\.code === "23505"\) \{[\s\S]{0,400}return NextResponse\.json\(\{ following: st === "accepted", etat: etatDeStatut\(st\) \}\);/, "deux clics simultanés : le second s'annonce en échec");
  assert.match(r, /const athleteId = corps\.athleteId\.toLowerCase\(\);/, "un identifiant en majuscules crée un second suivi du même athlète");
});

// ── 4. Pannes déguisées en vide ──────────────────────────────────────────────
test("masqués illisibles = panne dite, jamais « aucun athlète » ni « aucun contact »", () => {
  assert.match(codeNu("src/app/api/social/follow/route.ts"), /if \(eHors \|\| eSuivis \|\| bloques === null \|\| masques\.has\("\*"\)\) \{\s*return NextResponse\.json\([^;]*status: 503 \}\);/);
  assert.match(codeNu("src/app/api/social/contacts/route.ts"), /if \(error \|\| eSuivis \|\| bloques === null \|\| masques\.has\("\*"\)\) return NextResponse\.json\([^;]*status: 503 \}\);/);
});

// ── 5. Demandes et réseau ────────────────────────────────────────────────────
test("une demande acceptée propose « Suivre en retour » ; l'état vient du serveur", () => {
  const r = codeNu("src/app/api/social/demandes/route.ts");
  assert.match(r, /sb\.from\("follows"\)\.select\("following_id, status"\)\.eq\("follower_id", user\.id\)\.in\("following_id", ids\)/);
  assert.match(r, /if \(eA \|\| eS\) \{/, "mon suivi illisible passe pour « je ne le suis pas » (un « Suivre en retour » qui retirerait)");
  assert.match(r, /etat: etatDeStatut\(statuts\.get\(id\)\)/);
  // Les colonnes d'un demandeur : publiques, énumérées.
  assert.match(r, /from\("athletes_publics"\)\.select\("id, full_name, avatar_url, league"\)/);
  const a = codeNu("src/components/social/AjouterAmis.tsx");
  assert.match(a, /<BoutonSuivre id=\{a\.id\} etat=\{etatDe\(a\)\} libelleSuivre=\{p\.suivreRetour\} \/>/, "plus de « Suivre en retour » après l'acceptation");
  assert.match(a, /setDemandes\(\(l\) => l\?\.map\(\(x\) => \(x\.id === id \? \{ \.\.\.x, acceptee: true \} : x\)\) \?\? null\);/, "la demande acceptée disparaît sans rien dire");
  assert.match(a, /if \(r\.status === 404\) \{ toast\.info\(d\.demandePartie\);/, "une demande annulée entre-temps disparaît en silence");
});

test("les compteurs d'abonnés ouvrent la liste, d'où l'on retire un ami", () => {
  const a = codeNu("src/components/social/AjouterAmis.tsx");
  assert.match(a, /onClick=\{\(\) => onReseau\(k\)\}/, "les compteurs ne mènent nulle part");
  assert.match(a, /fetch\("\/api\/social\/amis"\)/);
  assert.match(a, /vue === "abonnes" \? x\.ilMeSuit : x\.jeSuis !== null/);
  assert.match(a, /if \(!r\.ok\) \{ setPanne\(true\); return; \}\s*const j = await r\.json\(\);\s*setListe\(/, "une liste illisible passe pour « personne »");
  // La route ne rend que nom, photo, identifiant (jamais l'e-mail).
  const amis = codeNu("src/app/api/social/amis/route.ts");
  assert.match(amis, /admin\.from\("profiles"\)\s*\.select\("id, full_name, avatar_url, onboarding_completed"\)/);
  assert.match(amis, /\{ id: net\.id, nom: net\.full_name \|\| "Athlète", avatar: net\.avatar_url \?\? null \}/);
});

// ── 6. Langues ───────────────────────────────────────────────────────────────
test("les erreurs du bouton et les nouveaux textes existent dans les 5 langues", () => {
  const b = codeNu("src/components/social/BoutonSuivre.tsx");
  assert.match(b, /throw new Error\(r\.status === 404 \? d\.introuvable : d\.erreur\)/, "le bouton affiche le texte français du serveur");
  assert.doesNotMatch(b, /j\.error/, "le bouton affiche de nouveau le texte français du serveur");
  for (const lg of ["fr", "en", "de", "es", "pt"]) {
    for (const k of ["retirerQ", "annulerQ", "suivreRetour", "voirSonProfil"] as const) assert.ok(PROFIL_I18N[lg][k]?.trim(), `${lg}.${k} manque`);
  }
  const a = readFileSync("src/components/social/AjouterAmis.tsx", "utf8");
  for (const k of ["tropDeNoms", "pasEncore", "toi", "lienIntrouvable", "demandePartie", "teSuit", "ami", "videAbonnes", "videAbonnements"]) {
    assert.equal((a.match(new RegExp(`\\b${k}: "[^"]+"`, "g")) ?? []).length, 5, `« ${k} » n'existe pas dans les 5 langues`);
  }
});

test("design : plus de dégradé de couleur sur la page « Ajouter des amis »", () => {
  const a = codeNu("src/components/social/AjouterAmis.tsx");
  assert.doesNotMatch(a, /bg-gradient-to/, "un dégradé émeraude → noir est revenu");
});

void Promise.all(enAttente).then(() => {
  console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
  if (fails.length) process.exit(1);
});
