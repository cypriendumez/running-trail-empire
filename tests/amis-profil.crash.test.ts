/**
 * CRASH-TESTS du volet amis refait le 29/11/2026 : profil d'athlète, compte privé à la
 * Strava (demandes d'abonnement), lien et QR code qui ouvrent le profil de celui qui
 * partage, feuille d'invitation vérifiée application par application.
 *
 * Cyprien : « fais plein de crash tests, vérifie que les liens fonctionnent, tout doit
 * marcher sans bug ». Ce qui est pur se teste avec des entrées absurdes ; ce qui touche
 * la base se garde en lisant le code des routes (les règles qui protègent une donnée
 * personnelle ne doivent pas pouvoir disparaître sans qu'un test rougisse).
 */
import assert from "node:assert/strict";
import { authAccords } from "./aides/accords";
import { readFileSync } from "node:fs";
import { estComptePrive, etatDeStatut, peutVoirProfil, statutNouveauSuivi } from "../src/lib/social/confidentialite";
import { actionPartage, ciblesPour, CIBLES, estApple, estMobile, repliWeb, type Cible } from "../src/lib/social/invitation";
import { cheminProfil, idDepuisLien, lienAmi, CLE_SUIVRE } from "../src/lib/social/amisLiens";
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
const ABSURDES: unknown[] = [undefined, null, "", " ", "ACCEPTED", "Pending", "suivi", 0, 1, true, {}, [], "accepted ", "'; drop table follows; --"];

// ── 1. Compte public / privé ────────────────────────────────────────────────
test("le statut d'un nouveau suivi : demande pour un privé, direct pour un public", () => {
  assert.equal(statutNouveauSuivi(true), "pending");
  assert.equal(statutNouveauSuivi(false), "accepted");
});

test("l'état du bouton ne devine jamais « suivi » sur une valeur absurde", () => {
  assert.equal(etatDeStatut("accepted"), "suivi");
  assert.equal(etatDeStatut("pending"), "attente");
  for (const v of ABSURDES) assert.equal(etatDeStatut(v as string), "aucun", `« ${String(v)} » donne autre chose que « aucun »`);
});

test("qui voit le profil : les 12 combinaisons", () => {
  for (const soiMeme of [true, false]) for (const prive of [true, false]) for (const etat of ["aucun", "attente", "suivi"] as const) {
    const attendu = soiMeme || !prive || etat === "suivi";
    assert.equal(peutVoirProfil({ soiMeme, prive, etat }), attendu, `soi=${soiMeme} privé=${prive} état=${etat}`);
  }
  // La règle qui compte : une DEMANDE en attente ne donne rien à voir d'un compte privé.
  assert.equal(peutVoirProfil({ soiMeme: false, prive: true, etat: "attente" }), false);
});

test("lire le réglage : une panne se dit (null), une ligne absente compte comme « privé »", async () => {
  const faux = (r: { data: unknown; error: unknown }) => ({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => r }) }) }) }) as never;
  assert.equal(await estComptePrive(faux({ data: { is_private: false }, error: null }), ID), false);
  assert.equal(await estComptePrive(faux({ data: { is_private: true }, error: null }), ID), true);
  assert.equal(await estComptePrive(faux({ data: null, error: { message: "timeout" } }), ID), null, "une panne se déguise en valeur (privé ou public)");
  assert.equal(await estComptePrive(faux({ data: null, error: null }), ID), true, "un profil illisible est traité comme public");
  assert.equal(await estComptePrive(faux({ data: { is_private: null }, error: null }), ID), false, "colonne vide = défaut public (migration 021)");
});

// ── 2. Les liens : QR code, invitation, profil ──────────────────────────────
test("le lien partagé et le QR code mènent au profil de celui qui partage", () => {
  const url = lienAmi("https://pacevo.fr/", ID);
  assert.equal(url, `https://pacevo.fr/amis/${ID}`);
  assert.equal(idDepuisLien(url, "https://pacevo.fr"), ID, "le scanner ne relit plus le lien qu'il a lui-même produit");
  assert.equal(cheminProfil(ID), `/dashboard/athletes/${ID}`);
  const page = codeNu("src/app/amis/[id]/page.tsx");
  assert.match(page, /if \(porte === "profil"\) redirect\(cheminProfil\(valide, jeton\)\);/);
  assert.equal(CLE_SUIVRE, "pacevo.suivre", "la clé change : une intention déposée avant la mise à jour serait perdue");
});

test("le scanner refuse tout ce qui n'est pas un lien Pacevo vers un athlète", () => {
  const o = "https://pacevo.fr";
  for (const t of [...ABSURDES, `https://pacevo.fr/dashboard/athletes/${ID}`, `https://evil.example/amis/${ID}`, `javascript:alert(1)//pacevo.fr/amis/${ID}`,
    `https://pacevo.fr/amis/${ID}/../../admin`, `https://pacevo.fr/amis/not-a-uuid`, `https://pacevo.fr/amis/${ID}x`, "x".repeat(5000)]) {
    assert.equal(idDepuisLien(t, o), null, `accepté : ${String(t).slice(0, 60)}`);
  }
  assert.equal(idDepuisLien(`https://pacevo.fr/amis/${ID.toUpperCase()}/`, o), ID, "un QR code en majuscules n'ouvre plus le profil");
});

// ── 3. La feuille d'invitation, application par application ────────────────
const INV = { texte: "Rejoins-moi sur Pacevo !", sujet: "Pacevo", url: `https://pacevo.fr/amis/${ID}` };
const AGENTS: [string, string, boolean, boolean][] = [
  ["iPhone", "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1", true, true],
  ["Android", "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36", true, false],
  ["Mac Safari", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15", false, true],
  ["Windows Chrome", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36", false, false],
];

test("chaque appareil reconnu, et « Messages » seulement là où il s'ouvre", () => {
  for (const [nom, ua, mobile, apple] of AGENTS) {
    assert.equal(estMobile(ua), mobile, `${nom} : mobile`);
    assert.equal(estApple(ua), apple, `${nom} : Apple`);
    const cibles = ciblesPour({ mobile, apple });
    assert.equal(cibles.includes("messages"), mobile || apple, `${nom} : « Messages » ${mobile || apple ? "manque" : "est un bouton mort"}`);
    assert.equal(cibles.length, CIBLES.length - (mobile || apple ? 0 : 1));
  }
});

test("chaque application, sur chaque appareil : une adresse valide qui porte le lien", () => {
  for (const [nom, , mobile] of AGENTS) {
    for (const c of CIBLES) {
      const a = actionPartage(c, INV, { mobile });
      assert.ok(a.href && !/undefined|null/.test(a.href), `${nom} / ${c} : adresse vide ou cassée`);
      assert.match(a.href, /^(https:\/\/|sms:|mailto:|fb-messenger:\/\/)/, `${nom} / ${c} : schéma inattendu ${a.href.slice(0, 30)}`);
      // Soit l'adresse porte le lien, soit on le COPIE avant d'ouvrir : jamais ni l'un ni l'autre.
      const porte = decodeURIComponent(a.href).includes(INV.url);
      assert.ok(porte || a.copier, `${nom} / ${c} : l'ami ne recevrait jamais le lien`);
      if (/^https:/.test(a.href)) assert.doesNotThrow(() => new URL(a.href), `${nom} / ${c} : URL invalide`);
    }
  }
});

test("un texte d'invitation piégé reste encodé (pas d'injection de paramètre)", () => {
  const piege = { texte: "a&url=https://evil.example#?", sujet: "x&cc=victime@example.com", url: INV.url };
  for (const c of CIBLES) {
    const h = actionPartage(c, piege, { mobile: false }).href;
    assert.ok(!/[?&]url=https:\/\/evil/.test(h), `${c} : le texte a injecté un paramètre`);
    assert.ok(!/&cc=victime/.test(h), `${c} : le sujet a injecté un destinataire`);
  }
});

test("Messenger sans application : le lien est copié et le repli web existe", () => {
  assert.equal(actionPartage("messenger", INV, { mobile: true }).copier, true);
  assert.equal(repliWeb("messenger"), "https://www.messenger.com/");
  for (const c of CIBLES.filter((x) => x !== "messenger") as Cible[]) assert.equal(repliWeb(c), null);
  const f = codeNu("src/components/social/FeuilleInvitation.tsx");
  assert.match(f, /document\.visibilityState === "visible"\) window\.open\(repli/, "le repli s'ouvrirait même quand l'application s'est lancée");
  assert.match(f, /ciblesPour\(\{ mobile, apple \}\)\.map/, "la feuille affiche de nouveau toutes les applications, boutons morts compris");
});

test("une DEMANDE en attente n'est pas un suivi : ni ami, ni messagerie (relecture du 29/11)", async () => {
  const { amisMutuels, peutEcrire } = await import("../src/lib/social/amis");
  // B (privé) suit A ; A a seulement DEMANDÉ à suivre B.
  const liens = [{ follower_id: "B", following_id: "A", status: "accepted" }, { follower_id: "A", following_id: "B", status: "pending" }];
  assert.deepEqual(amisMutuels("A", liens), [], "une demande non acceptée fait un ami");
  assert.equal(peutEcrire("A", "B", liens), false, "une demande non acceptée ouvre la messagerie d'un compte privé");
  liens[1].status = "accepted";
  assert.equal(peutEcrire("A", "B", liens), true, "une demande acceptée n'ouvre plus la messagerie");
  assert.match(codeNu("src/app/api/messages/route.ts"), /\.select\("follower_id,following_id,status"\)\s*\.or\([^)]*\)\s*\.eq\("status", "accepted"\)/, "messages : les demandes en attente comptent comme des suivis");
  // La liste d'amis lit AUSSI les demandes (06/12/2026, « Demande envoyée » dans la recherche) :
  // elle doit donc garder le statut et passer par `amisMutuels`, qui écarte les `pending`.
  const amisRoute = codeNu("src/app/api/social/amis/route.ts");
  assert.match(amisRoute, /\.select\("follower_id,following_id,status"\)/, "amis : le statut n'est plus lu, une demande compterait comme un suivi");
  assert.match(amisRoute, /amisMutuels\(user\.id, liens\)/, "amis : la liste n'est plus calculée par amisMutuels");
});

test("un profil privé ne livre que le nom et la photo à un non-abonné", () => {
  const p = codeNu("src/app/dashboard/athletes/[id]/page.tsx");
  assert.match(p, /ligue: visible && !jeLaiBloque \? a\.league : null/, "la ligue d'un compte privé (ou bloqué) sort");
  assert.match(p, /abonnes: !visible \|\| jeLaiBloque \|\| abonnes\.error \? null/, "les compteurs d'un compte privé (ou bloqué) sortent");
  assert.match(p, /abonnements: !visible \|\| jeLaiBloque \|\| abonnements\.error \? null/);
});

test("pannes et réglage : jamais de faux « Suivre », de faux vide ni d'interrupteur menteur (2e relecture)", () => {
  const page = codeNu("src/app/dashboard/athletes/[id]/page.tsx");
  assert.match(page, /\{ data: lien, error: eLien \}/, "le lien de suivi est lu sans son erreur");
  assert.match(page, /if \(eA \|\| eLien \|\| prive === null \|\| reglage === null \|\| blocage === null \|\| \(masques\.has\("\*"\) && !soiMeme\)\) \{/, "une panne affiche « Suivre » à un abonné (et le clic le désabonnerait)");
  const feed = codeNu("src/app/api/social/feed/route.ts");
  assert.match(feed, /if \(eSuivis\) return NextResponse\.json\(\{ error: "Fil indisponible" \}, \{ status: 503 \}\);/, "une panne des abonnements passe pour « compte privé »");
  // Depuis le profil « à la Strava » : des activités illisibles se disent, jamais « aucune activité ».
  assert.match(codeNu("src/app/dashboard/athletes/[id]/page.tsx"), /activites = liste\.error \? null : \(liste\.data \?\? \[\]\)\.map\(\(w\) => appliquerDetailsMasques\(/, "une panne des activités passe pour « aucune activité »");
  assert.match(codeNu("src/components/social/ProfilAthlete.tsx"), /\) : activites === null \? \(\s*<p[^>]*>\{d\.indispo\}/, "l'écran ne dit plus la panne des activités");
  assert.match(codeNu("src/components/social/AjouterAmis.tsx"), /if \(!r\.ok\) \{ setPanne\(true\); return; \}\s*const j = await r\.json\(\);\s*setDemandes/, "des demandes illisibles passent pour « aucune demande »");
  const reglages = codeNu("src/components/settings/SettingsView.tsx");
  // Les interrupteurs de confidentialité ont quitté SettingsView ; le retour en arrière vit là où ils sont (22/12/2026).
  assert.match(codeNu("src/components/settings/ControlesConfidentialite.tsx"), /if \(await enregistrer\(patch\)\) \{[^}]*\}\s*else \{ poser\(avant\);/, "l'interrupteur reste allumé quand le serveur refuse");
  // Profil n'écrit plus is_private du tout : un seul écrivain, l'onglet Confidentialité.
  const profil = codeNu("src/components/profile/ProfileSettings.tsx");
  assert.doesNotMatch(profil, /is_private: form\.is_private|comptePrive: form|update\(\{ is_private/, "Profil écrit de nouveau is_private (deux interrupteurs pour un réglage)");
  assert.match(profil, /href="\/dashboard\/settings\?onglet=confidentialite"/, "Profil ne mène plus aux contrôles de confidentialité");
});

test("l'annuaire ne livre ni ligue ni score d'un compte privé qu'on ne suit pas (2e relecture)", () => {
  const r = codeNu("src/app/api/social/follow/route.ts");
  assert.match(r, /const cache = is_private === true && !followingIds\.has\(a\.id\);/, "l'annuaire livre la ligue d'un compte privé");
  assert.match(r, /cache \? \{ league: null, discipline_score: null \}/);
  assert.match(r, /\(\{ is_private, \.\.\.a \}: A\)/, "is_private sort vers le client");
});

// ── 3 bis. Les activités sur le profil, comme Strava (29/11/2026) ──────────────
test("qui voit les activités : les 36 combinaisons", async () => {
  const { peutVoirActivites } = await import("../src/lib/social/confidentialite");
  for (const soiMeme of [true, false]) for (const prive of [true, false]) for (const etat of ["aucun", "attente", "suivi"] as const) for (const reglage of ["tous", "abonnes", "moi"] as const) {
    const profil = soiMeme || !prive || etat === "suivi";
    const attendu = soiMeme || (profil && (reglage === "tous" || (reglage === "abonnes" && etat === "suivi")));
    assert.equal(peutVoirActivites({ soiMeme, prive, etat, reglage }), attendu, `soi=${soiMeme} privé=${prive} état=${etat} réglage=${reglage}`);
  }
  // Les cas qui comptent : une demande en attente ne voit rien d'un compte privé ; « moi seul » ne montre rien aux abonnés.
  assert.equal(peutVoirActivites({ soiMeme: false, prive: true, etat: "attente", reglage: "tous" }), false);
  assert.equal(peutVoirActivites({ soiMeme: false, prive: false, etat: "suivi", reglage: "moi" }), false);
});

test("le réglage des activités : défaut « tous », valeur absurde ignorée, panne = rien ne sort", async () => {
  const { lireVisibiliteActivites, estVisibiliteActivites, COLONNES_ACTIVITE_PUBLIQUE } = await import("../src/lib/social/confidentialite");
  const faux = (r: { data: unknown; error: unknown }) => ({ from: () => ({ select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: async () => r }) }) }) }) }) as never;
  assert.equal(await lireVisibiliteActivites(faux({ data: null, error: null }), ID), "tous", "le défaut n'est plus « tous » (choix de Cyprien, comme Strava)");
  assert.equal(await lireVisibiliteActivites(faux({ data: { data: { activitesVisibles: "moi" } }, error: null }), ID), "moi");
  assert.equal(await lireVisibiliteActivites(faux({ data: { data: { activitesVisibles: "abonnes" } }, error: null }), ID), "abonnes");
  assert.equal(await lireVisibiliteActivites(faux({ data: { data: { activitesVisibles: "n'importe quoi" } }, error: null }), ID), "tous");
  assert.equal(await lireVisibiliteActivites(faux({ data: null, error: { message: "timeout" } }), ID), null, "une panne montre les activités");
  for (const v of ABSURDES) assert.equal(estVisibiliteActivites(v), false, `« ${String(v)} » accepté comme réglage`);
  // Jamais FC, tracé, notes, ressenti : la liste des colonnes est fermée.
  assert.equal(COLONNES_ACTIVITE_PUBLIQUE, "id, title, type, sport, date, distance_km, duration_seconds, elevation_gain_m");
  assert.doesNotMatch(COLONNES_ACTIVITE_PUBLIQUE, /hr|heart|fc|gps|polyline|trace|note|rpe|ressenti|\*/i);
  const r = codeNu("src/app/api/settings/route.ts");
  assert.match(r, /if \(estVisibiliteActivites\(body\.activitesVisibles\)\) patch\.activitesVisibles = body\.activitesVisibles;/, "le réglage accepte une valeur libre");
  assert.match(codeNu("src/components/settings/ControlesConfidentialite.tsx"), /choisir\(activites, v as VisibiliteActivites, setActivites, \{ activitesVisibles: v \}\)/, "le choix des activités a quitté l'onglet Confidentialité");
});

test("une activité affichée : date stable serveur/navigateur, aucun chiffre inventé", async () => {
  const { dateActivite, chiffresActivite } = await import("../src/components/social/ProfilAthlete");
  assert.equal(dateActivite("2026-11-28", "fr"), "28 nov. 2026");
  assert.equal(dateActivite("2026-11-28T23:59:00+14:00", "fr"), "28 nov. 2026", "la date dépend du fuseau (erreur #418 la nuit)");
  assert.equal(dateActivite("2026-01-05", "en"), "Jan 5, 2026");
  for (const v of [null, undefined, "", "hier", "2026-13-01", "2026-00-10"]) assert.equal(dateActivite(v as string, "fr"), null, `« ${String(v)} » donne une date`);
  const k = (a: Parameters<typeof chiffresActivite>[0]) => chiffresActivite(a).map((c) => `${c.k}=${c.v}`);
  assert.deepEqual(k({ id: "1", distance_km: 10, duration_seconds: 3600, elevation_gain_m: 120, sport: "running" }), ["distance=10,00 km", "duree=1 h 00", "allure=6:00 /km", "denivele=120 m"]);
  // 359,6 s pour 1 km : arrondi à la seconde AVANT le découpage → « 6:00 », jamais « 5:60 ».
  assert.ok(k({ id: "2", distance_km: 1, duration_seconds: 359.6 }).includes("allure=6:00 /km"), "l'allure arrondie est fausse");
  assert.ok(!k({ id: "2", distance_km: 1, duration_seconds: 359.6 }).some((x) => /:60/.test(x)), "une allure affiche « :60 »");
  assert.deepEqual(k({ id: "3" }), [], "une séance sans mesure affiche des zéros");
  assert.deepEqual(k({ id: "4", distance_km: 0, duration_seconds: 0, elevation_gain_m: 0 }), []);
  assert.ok(!k({ id: "5", distance_km: 40, duration_seconds: 5400, sport: "Vélo" }).some((x) => x.startsWith("allure")), "une sortie à vélo affiche une allure de course");
  assert.ok(!k({ id: "6", distance_km: 0.01, duration_seconds: 3600 }).some((x) => x.startsWith("allure")), "une allure absurde (100 min/km) est affichée");
});

// ── 4. Les routes : ce qui protège les données ne doit pas disparaître ───────
test("suivre : le statut se décide côté serveur, jamais d'après le client", () => {
  const r = codeNu("src/app/api/social/follow/route.ts");
  assert.match(r, /const prive = await estComptePrive\(createAdminClient\(\), athleteId\);\s*if \(prive === null\) return NextResponse\.json\([^;]*status: 503 \}\);\s*const statut = statutNouveauSuivi\(prive\);/, "un compte privé ne reçoit plus de demande (ou une panne passe pour un réglage)");
  assert.match(r, /\.insert\(\{ follower_id: user\.id, following_id: athleteId, status: statut \}\)/, "le statut inséré ne vient plus du serveur");
  assert.doesNotMatch(r, /status: body|status: req|\bstatus: (["'])accepted\1 \}\)/, "un suivi s'insère de nouveau « accepté » d'office");
  assert.match(r, /if \(!estUuid\(corps\.athleteId\)\)/, "un identifiant absurde part en base (500 au lieu de 400)");
  assert.match(r, /if \(eLecture\) return NextResponse\.json/, "une lecture en échec passe pour « pas encore suivi »");
});

test("répondre à une demande : seulement aux demandes qui ME visent", () => {
  const r = codeNu("src/app/api/social/demandes/route.ts");
  const ecritures = [...r.matchAll(/\.(update|delete)\([^)]*\)\.eq\("follower_id", followerId\)\.eq\("following_id", user\.id\)\.eq\("status", "pending"\)/g)];
  assert.equal(ecritures.length, 2, "accepter ou refuser peut toucher la demande d'un autre (client admin, RLS contournée)");
  assert.match(r, /if \(!estUuid\(followerId\) \|\| typeof accepter !== "boolean"\)/, "une demande absurde arrive jusqu'à la base");
  assert.match(r, /if \(!data\?\.length\) return NextResponse\.json\(\{ error: "Cette demande n'existe plus\." \}, \{ status: 404 \}\)/, "une réponse sans effet s'annonce réussie");
  assert.match(r, /if \(!user\) return NextResponse\.json\(\{ error: "Non authentifié" \}, \{ status: 401 \}\)/);
});

test("les publications d'un compte privé ne sortent pas pour un non-abonné", () => {
  const r = codeNu("src/app/api/social/feed/route.ts");
  assert.match(r, /if \(!peutVoirProfil\(\{ soiMeme, prive, etat \}\)\) return NextResponse\.json\(\{ posts: \[\]/, "le fil d'un athlète ignore son compte privé");
  assert.match(r, /if \(auteur !== null && !estUuid\(auteur\)\)/, "un auteur absurde part en base");
  const iGarde = r.indexOf("peutVoirProfil(");
  const iAuteurs = r.indexOf("authors = [auteur]");
  assert.ok(iGarde > 0 && iAuteurs > iGarde, "les publications sont lues AVANT de vérifier le droit de les voir");
});

test("un athlète masqué ou inachevé n'existe pas pour les autres : ni fil, ni abonnement (relecture du 29/11)", async () => {
  const { athleteAccessible } = await import("../src/lib/social/visibilite");
  const faux = (profil: { data: unknown; error: unknown }, reglages: unknown[]) => ({
    auth: authAccords(),
    from: (t: string) => t === "athletes_publics"
      ? { select: () => ({ eq: () => ({ maybeSingle: async () => profil }) }) }
      : { select: () => ({ eq: async () => ({ data: reglages, error: null }) }) },
  }) as never;
  const masque = [{ user_id: ID, data: { communityVisible: false } }];
  assert.equal(await athleteAccessible(faux({ data: { onboarding_completed: true }, error: null }, []), ID), true);
  assert.equal(await athleteAccessible(faux({ data: { onboarding_completed: true }, error: null }, masque), ID), false, "un masqué reste accessible");
  assert.equal(await athleteAccessible(faux({ data: { onboarding_completed: false }, error: null }, []), ID), false, "un inachevé reste accessible");
  assert.equal(await athleteAccessible(faux({ data: null, error: null }, []), ID), false, "un inexistant est accessible");
  assert.equal(await athleteAccessible(faux({ data: null, error: { message: "timeout" } }, []), ID), null, "une panne passe pour « introuvable » (ou pour « accessible »)");
  const feed = codeNu("src/app/api/social/feed/route.ts");
  assert.ok(feed.indexOf("athleteAccessible(") > 0 && feed.indexOf("athleteAccessible(") < feed.indexOf("authors = [auteur]"), "le fil d'un athlète ne vérifie plus qu'il est visible");
  const follow = codeNu("src/app/api/social/follow/route.ts");
  assert.ok(follow.indexOf("athleteAccessible(") > 0 && follow.indexOf("athleteAccessible(") < follow.indexOf(".insert("), "on peut de nouveau s'abonner à un athlète masqué");
  const refus = /if \(accessible === null\) return NextResponse\.json\([^;]*status: 503 \}\);\s*if \(!accessible\) return NextResponse\.json\(\{ error: "Athlète introuvable" \}, \{ status: 404 \}\);/;
  assert.match(feed, refus, "le fil d'un athlète masqué n'est plus refusé (ou une panne passe pour introuvable)");
  assert.match(follow, refus, "l'abonnement à un athlète masqué n'est plus refusé (ou une panne passe pour introuvable)");
});

test("la page profil : colonnes publiques seulement, masqués et inachevés invisibles", () => {
  const p = codeNu("src/app/dashboard/athletes/[id]/page.tsx");
  assert.match(p, /from\("athletes_publics"\)\.select\("id, full_name, avatar_url, league, onboarding_completed"\)/, "le profil lit d'autres colonnes que les publiques");
  assert.doesNotMatch(p, /from\("profiles"\)\.select\("\*"\)/, "le profil lit `profiles` en entier (clé intervals.icu, e-mail…)");
  assert.match(p, /const acces = accesAthlete\(\{ soiMeme, inscrit: a\?\.onboarding_completed === true, masque: estMasque\(masques, id\), parLien: jeton !== null \}\);\s*if \(!a \|\| acces === "aucun"\) return introuvable;/, "un compte masqué ou inachevé se dévoile par son identifiant");
  assert.match(p, /const visible = peutVoirProfil\(\{ soiMeme, prive, etat \}\);/);
  assert.match(p, /const id = estUuid\(brut\) \? brut\.toLowerCase\(\) : null;/, "un identifiant absurde part en base");
  // Les séances d'un autre athlète : SEULEMENT si la règle l'autorise, colonnes publiques seulement.
  const iRegle = p.indexOf("const voitActivites = !jeLaiBloque && peutVoirActivites(");
  const iLecture = p.indexOf('from("workouts")');
  assert.ok(iRegle > 0 && iLecture > iRegle, "les séances sont lues avant de vérifier le droit de les voir");
  assert.match(p, /if \(voitActivites\) \{/, "les séances d'un autre athlète sont lues sans condition");
  // 07/12/2026 : + `title_custom`, le nom choisi par l'athlète, retiré par `appliquerDetailsMasques` s'il masque son titre.
  assert.match(p, /\.from\("workouts"\)\.select\(`\$\{COLONNES_ACTIVITE_PUBLIQUE\}, title_custom`\)\.eq\("user_id", id\)/, "les séances d'un autre athlète sortent avec d'autres colonnes que les publiques");
  assert.match(p, /appliquerDetailsMasques\(w as \{[^}]*title_custom/, "le nom choisi sortirait même titre masqué");
  // 3 lectures : la liste, sa relecture sans `title_custom` si la colonne manque, le total.
  assert.equal((p.match(/from\("workouts"\)\.select\(/g) ?? []).length, 3, "une lecture de séances contourne les colonnes publiques");
  assert.match(p, /return lecteur\.from\("workouts"\)\.select\(COLONNES_ACTIVITE_PUBLIQUE\)\.eq\("user_id", id\)/, "la relecture de secours sort d'autres colonnes");
});

test("le réglage « Compte privé » s'écrit dans le profil, et son échec se dit", () => {
  const r = codeNu("src/app/api/settings/route.ts");
  assert.match(r, /await sb\.from\("profiles"\)\.update\(\{ is_private: body\.comptePrive \}\)\.eq\("id", user\.id\)/);
  assert.match(r, /if \(ePrive\) \{\s*await journaliserEchec\([^;]*\);\s*return NextResponse\.json\([^;]*status: 500 \}\);/, "un compte resté public s'annonce « privé » (ou l'échec ne va pas dans error_logs)");
  assert.match(r, /if \(eDemandes\) \{\s*await journaliserEchec\([^;]*\);\s*return NextResponse\.json\([^;]*status: 500 \}\);/, "des demandes restées bloquées s'annoncent réussies (relecture du 29/11)");
  assert.match(r, /if \(body\.comptePrive === false\) \{[\s\S]{0,200}\.eq\("following_id", user\.id\)\.eq\("status", "pending"\)/, "repasser public laisse des demandes bloquées");
  // 29/11/2026 : l'onglet « Confidentialité » (façon Strava) porte le réglage, et revient en arrière si le serveur refuse.
  const ctrl = codeNu("src/components/settings/ControlesConfidentialite.tsx");
  assert.match(ctrl, /onChoix=\{\(v\) => choisir\(prive, v === "abonnes", setPrive, \{ comptePrive: v === "abonnes" \}\)\}/, "le réglage a quitté Paramètres");
  assert.match(ctrl, /if \(await enregistrer\(patch\)\) \{[^}]*\}\s*else \{ poser\(avant\);/, "un choix refusé par le serveur reste affiché");
});

test("la page « Ajouter des amis » : pleine largeur, sans « Fil », chaque carte ouvre un profil", () => {
  const a = codeNu("src/components/social/AjouterAmis.tsx");
  assert.match(a, /max-w-7xl/, "la page est de nouveau étroite");
  assert.match(a, /<Link href=\{cheminProfil\(a\.id\)\}/, "une carte d'athlète n'ouvre plus son profil");
  assert.match(a, /onScan=\{\(id, jeton\) => router\.push\(cheminProfil\(id, jeton\)\)\}/, "un code scanné ne mène plus au profil");
  assert.doesNotMatch(codeNu("src/components/social/SocialHub.tsx"), /Rss|club\.tab\.feed/, "le bouton « Fil » est revenu");
  // Inconnu = « — », jamais un 0 inventé.
  assert.match(codeNu("src/app/dashboard/communaute/page.tsx"), /abonnes: abonnes\.error \? null : abonnes\.count \?\? 0/);
});

test("les textes du profil existent dans les 5 langues, sans trou", () => {
  const cles = Object.keys(PROFIL_I18N.fr).sort();
  for (const lg of ["fr", "en", "de", "es", "pt"]) {
    assert.deepEqual(Object.keys(PROFIL_I18N[lg] ?? {}).sort(), cles, `${lg} : clés différentes`);
    for (const k of cles) assert.ok(PROFIL_I18N[lg][k as keyof typeof PROFIL_I18N.fr].trim(), `${lg} : « ${k} » vide`);
  }
});

void Promise.all(enAttente).then(() => {
  console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
  if (fails.length) { for (const f of fails) console.log(`  ✗ ${f}`); process.exit(1); }
});
