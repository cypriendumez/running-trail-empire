/**
 * LA MESSAGERIE ENTRE AMIS, ET LA RECHERCHE DE SES ABONNÉS.
 *
 * Demande de Cyprien (06/12/2026) : « enlève le Ton coach, ici il faut juste que des amis
 * puissent parler ; mets une fonctionnalité pour taper dans la barre de recherche l'un de mes
 * abonnés comme sur Strava ou Instagram, puis lui écrire ».
 *
 * Ce que ces tests figent :
 *   1. le coach n'est plus épinglé : son fil n'existe que s'il a un historique ;
 *   2. la recherche trouve abonnés ET abonnements, avec ce qui les lie à moi ;
 *   3. TROUVER n'est pas ÉCRIRE : le droit d'écrire reste le suivi réciproque ;
 *   4. « Suivre en retour » n'appelle la route (une BASCULE) que sur quelqu'un que je ne suis pas ;
 *   5. l'aide n'envoie plus « parler à l'équipe » dans la messagerie.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { procheDe, peutEcrire, type Lien } from "../src/lib/social/amis";

let passed = 0;
const fails: string[] = [];
function test(nom: string, fn: () => void) {
  try { fn(); passed++; console.log(`  ✓ ${nom}`); }
  catch (e) { fails.push(`${nom} — ${(e as Error).message}`); console.log(`  ✗ ${nom}`); }
}
const codeNu = (f: string) => readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
const VUE = "src/components/messages/MessageThread.tsx";

console.log("Messagerie : recherche des abonnés");

test("le réseau : abonnés, abonnements et demandes, chacun avec son lien", () => {
  const L: Lien[] = [
    { follower_id: "moi", following_id: "ami", status: "accepted" }, { follower_id: "ami", following_id: "moi", status: "accepted" },
    { follower_id: "abonne", following_id: "moi", status: "accepted" },
    { follower_id: "moi", following_id: "suivi", status: "accepted" },
    { follower_id: "moi", following_id: "prive", status: "pending" },
    // Une demande QU'IL m'a faite n'est pas un abonnement.
    { follower_id: "demandeur", following_id: "moi", status: "pending" },
    { follower_id: "moi", following_id: "moi", status: "accepted" },
  ];
  const r = Object.fromEntries(procheDe("moi", L).map((p) => [p.id, p]));
  assert.deepEqual(r.ami, { id: "ami", ilMeSuit: true, jeSuis: "accepted", ami: true });
  assert.deepEqual(r.abonne, { id: "abonne", ilMeSuit: true, jeSuis: null, ami: false });
  assert.deepEqual(r.suivi, { id: "suivi", ilMeSuit: false, jeSuis: "accepted", ami: false });
  assert.deepEqual(r.prive, { id: "prive", ilMeSuit: false, jeSuis: "pending", ami: false });
  assert.equal(r.demandeur, undefined, "une demande reçue en attente compte comme un abonné");
  assert.equal(r.moi, undefined, "on se trouve soi-même dans ses abonnés");
  assert.deepEqual(procheDe("", L), []);
});

test("trouver un abonné ne donne pas le droit de lui écrire", () => {
  const L: Lien[] = [{ follower_id: "abonne", following_id: "moi", status: "accepted" }];
  assert.equal(procheDe("moi", L)[0].ilMeSuit, true);
  assert.equal(peutEcrire("moi", "abonne", L), false, "un abonné non suivi en retour peut recevoir un message");
  L.push({ follower_id: "moi", following_id: "abonne", status: "accepted" });
  assert.equal(peutEcrire("moi", "abonne", L), true, "suivre en retour n'ouvre pas la conversation");
});

test("la route du réseau ne rend que nom, avatar et lien, et écarte les bloqués", () => {
  const src = codeNu("src/app/api/social/amis/route.ts");
  assert.match(src, /procheDe\(user\.id, liens\)\.filter\(\(p\) => !bloques\.has\(p\.id\)\)/, "un athlète bloqué apparaît dans la recherche");
  assert.match(src, /bloques === null\) return NextResponse\.json\(\{ error/, "une panne des blocages ne se dit pas");
  assert.match(src, /\.select\("id, full_name, avatar_url, onboarding_completed"\)/);
  // Un athlète masqué de la communauté ou inscrit à moitié ne se TROUVE pas (sauf un ami).
  assert.match(src, /onboarding_completed === true && !estMasque\(masques, String\(p\.id\)\)/, "un athlète masqué se trouve par son nom");
  assert.match(src, /if \(!idsAmis\.has\(p\.id\) && !trouvable\.has\(p\.id\)\) return \[\];/, "le filtre « trouvable » n'est pas appliqué au réseau");
  assert.ok(!/email|intervals|weight|birth/i.test(src), "un champ sensible est nommé dans la route");
  assert.match(src, /if \(eProfils \|\| masques\.has\("\*"\)\) return/, "des noms illisibles donneraient une recherche vide sans un mot");
});

test("le coach n'est plus épinglé : son fil n'existe qu'avec un historique", () => {
  const v = codeNu(VUE);
  assert.ok(!/new Set<string>\(\[COACH,/.test(v), "le coach est encore ajouté d'office aux conversations");
  assert.ok(!/Number\(b\.id === COACH\)/.test(v), "le coach est encore épinglé en tête");
  assert.match(v, /const accueil = !aQui && !coachAHistorique;/, "sans conversation, l'écran ouvre encore le coach");
  assert.ok(!/TEMPLATES/.test(v), "les modèles « Bonjour coach » sont encore proposés");
  for (const lg of ["fr", "en", "de", "es", "pt"]) {
    const bloc = v.slice(v.indexOf(`  ${lg}: {`), v.indexOf("\n  },", v.indexOf(`  ${lg}: {`)));
    assert.ok(!/"tp\d\./.test(bloc), `${lg} : un modèle au coach traîne`);
    for (const k of ["reseau", "teSuit", "tuSuis", "demande", "aucunResultat", "suivreRetour", "suivreEchec", "attenteRetour", "attenteDemande", "accueil.titre", "accueil.texte"])
      assert.match(bloc, new RegExp(`"${k.replace(".", "\\.")}": "[^"]{3,}"`), `${lg} : texte « ${k} » absent`);
  }
});

test("la barre de recherche trouve les abonnés et abonnements par leur nom", () => {
  const v = codeNu(VUE);
  assert.match(v, /reseau\.filter\(\(p\) => p\.nom\.toLowerCase\(\)\.includes\(q\)\)/, "la recherche ne parcourt pas le réseau");
  assert.match(v, /trouves\.map\(\(p\) => \([\s\S]{0,120}onClick=\{\(\) => ouvrir\(p\.id\)\}/, "toucher un résultat n'ouvre pas la conversation");
});

test("« Suivre en retour » ne s'offre qu'à un abonné que je ne suis pas, et relit l'état", () => {
  const v = codeNu(VUE);
  // La route /api/social/follow est une BASCULE : sur quelqu'un que je suis, elle me désabonne.
  assert.match(v, /if \(suivi \|\| procheDe\(id\)\?\.jeSuis\) return;/, "le bouton peut désabonner quelqu'un que je suis déjà");
  // Et la route, même appelée par un écran périmé, ne retire rien en mode « suivre seulement ».
  assert.match(v, /JSON\.stringify\(\{ athleteId: id, seulementSuivre: true \}\)/, "l'appel n'est pas en mode « suivre seulement »");
  const f = codeNu("src/app/api/social/follow/route.ts");
  const iMode = f.indexOf("if (existing && seulementSuivre)"), iRetrait = f.indexOf('.from("follows").delete()');
  assert.match(f, /const seulementSuivre = corps\.seulementSuivre === true \|\| action === "suivre";/, "le mode « suivre seulement » ne lit plus la demande de la messagerie");
  assert.ok(iMode > 0 && iMode < iRetrait, "le mode « suivre seulement » ne passe pas avant le retrait");
  assert.ok(!/delete\(\)/.test(f.slice(iMode, f.indexOf("if (existing) {", iMode))), "le mode « suivre seulement » peut retirer un suivi");
  assert.match(v, /lien\?\.ilMeSuit && !lien\.jeSuis \?/, "le bouton s'affiche sans vérifier qu'il me suit et que je ne le suis pas");
  const i = v.indexOf("const suivreEnRetour");
  const corps = v.slice(i, i + 700);
  assert.match(corps, /if \(!r\.ok\) \{ setErreur/, "un refus du suivi passe sous silence");
  assert.match(corps, /await chargerAmis\(\)/, "l'écran ne relit pas l'état après le suivi");
});

test("sans abonné, un chemin vers de nouveaux amis ; une liste en panne le dit", () => {
  const v = codeNu(VUE);
  assert.ok((v.match(/href="\/dashboard\/communaute"/g) ?? []).length >= 3, "l'état vide, l'accueil ou « aucun résultat » ne mène pas à « Ajouter des amis »");
  assert.match(v, /amisEchec && !amisLus \? \(\s*<p role="alert"/, "une liste d'abonnés en panne laisse une roue sans fin");
  assert.match(v, /onClick=\{\(\) => void chargerAmis\(\)\}/, "aucun moyen de réessayer");
  assert.match(v, /\{amisEchec && !amisLus && !query\.trim\(\) && \(\s*<p role="alert"/, "sans recherche, une panne ne se dit pas");
  assert.match(v, /\{amisLus && amis\.length === 0 &&/, "« aucun ami » s'affiche alors que la liste n'a pas été lue");
  const iAcc = v.indexOf("{accueil ? (");
  assert.match(v.slice(iAcc, iAcc + 500), /onClick=\{\(\) => setOuverte\(false\)\}/, "l'accueil n'a pas de retour sur téléphone");
  for (const lg of ["fr", "en", "de", "es", "pt"]) {
    const bloc = v.slice(v.indexOf(`  ${lg}: {`), v.indexOf("\n  },", v.indexOf(`  ${lg}: {`)));
    for (const k of ["trouverAmis", "amisEchec", "reessayer", "chargement"]) assert.match(bloc, new RegExp(`"${k}": "[^"]{3,}"`), `${lg} : « ${k} » absent`);
  }
});

test("l'aide n'envoie plus « parler à l'équipe » dans la messagerie", () => {
  assert.ok(!/href="\/dashboard\/messages"/.test(codeNu("src/components/support/SupportBubble.tsx")), "la bulle d'aide renvoie à la messagerie");
  for (const f of ["src/app/api/ai/support/route.ts", "src/lib/support/fallback.ts"])
    assert.ok(!/Messagerie|über Nachrichten|desde Mensajería|das Mensagens|from Messages/.test(readFileSync(f, "utf8")), `${f} renvoie encore à la messagerie`);
});

test("le fil ouvert au rendu serveur écrit ses heures dans le fuseau du coureur (React #418, 06/12/2026)", () => {
  const v = codeNu(VUE);
  // Le serveur tourne en UTC : « 17:18 » à Paris s'y écrivait « 16:18 », et React jetait #418.
  assert.ok(!/toLocale(Time|Date)?String\(/.test(v), "une heure du fil est écrite dans le fuseau de la machine");
  assert.match(v, /const tz = useFuseau\(\);/, "le fuseau du coureur n'est pas lu");
  assert.match(v, /const heure = \(ts: string\) => formatInstant\(ts, lang, tz,/, "l'heure d'un message ignore le fuseau");
  assert.match(v, /const j = jourCivil\(ts, tz\), auj = jourCivil\(Date\.now\(\), tz\);/, "« aujourd'hui » se juge dans le fuseau du serveur");
  assert.match(v, /suppressHydrationWarning>· \{timeAgo\(/, "« il y a N min » peut différer d'une minute entre serveur et navigateur");
});

test("pas de « Club » fantôme, pas de champ d'écriture avant de savoir qu'on peut écrire", () => {
  const v = codeNu(VUE);
  for (const lg of ["fr", "en", "de", "es", "pt"]) {
    const bloc = v.slice(v.indexOf(`  ${lg}: {`), v.indexOf("\n  },", v.indexOf(`  ${lg}: {`)));
    const plusAmi = /"plusAmi": "([^"]+)"/.exec(bloc)?.[1] ?? "";
    assert.ok(plusAmi && !/Club/.test(plusAmi), `${lg} : « plusAmi » renvoie à un « Club » absent du menu`);
  }
  assert.match(v, /const attenteAmis = !!aQui && !amisLus && !amisEchec;/);
  assert.match(v, /\) : attenteAmis \? \(\s*<p role="status"/, "le champ « Écris un message » s'affiche avant de savoir si l'écriture est permise");
});

console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
if (fails.length) { for (const f of fails) console.log("  ✗ " + f); process.exit(1); }
