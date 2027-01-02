/**
 * « AJOUTER MA COURSE » (30/11/2026) : un organisateur déclare sa course, Cyprien la valide.
 *
 * Pourquoi : les grands calendriers refusent qu'on reprenne leurs données (CPI L342-1). La voie
 * propre est l'organisateur qui déclare sa course ET autorise sa publication. Décision de Cyprien :
 * « je dois le confirmer avant que ça se mette automatiquement sur mon application » : RIEN n'est
 * publié par la route publique, seule la route admin écrit dans `races`.
 *
 *   npx tsx tests/ajout-course.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { lireProposition, lignesCourse, litProposition, urlPublique, VERSION_AUTORISATION } from "../src/lib/races/proposition";
import { AJOUT } from "../src/components/races/ajoutCourseI18n";

let passed = 0; const fails: string[] = [];
async function test(nom: string, fn: () => void | Promise<void>) {
  try { await fn(); passed++; console.log("  ✓ " + nom); }
  catch (e) { fails.push(`${nom} — ${(e as Error).message.split("\n")[0]}`); console.log("  ✗ " + nom + "\n      " + (e as Error).message.split("\n")[0]); }
}
const code = (p: string) => readFileSync(p, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

const AUJ = "2026-11-30";
const MAINT = "2026-11-30T10:00:00.000Z";
const BON = {
  nom: "Trail des Coteaux", date: "2027-04-18", discipline: "trail", ville: "Vernon", codePostal: "27200",
  distances: "12, 25,5 ; 42", denivele: "1250", siteOfficiel: "https://trail-des-coteaux.fr", inscriptionUrl: "",
  organisateur: "Club Athlétique de Vernon", contactNom: "Marie Dupont", contactEmail: "Marie@Exemple.fr",
  contactTel: "06 12 34 56 78", message: "", site_web: "", autorisation: true, langue: "fr",
};
const lire = (patch: Record<string, unknown> = {}) => lireProposition({ ...BON, ...patch }, AUJ, MAINT);
const refus = (patch: Record<string, unknown>) => { const r = lire(patch); return r.ok ? null : r.refus; };

(async () => {
  console.log("\nAjouter ma course — validation");

  await test("un envoi complet est accepté, normalisé, et rangé « en_attente »", () => {
    const r = lire();
    assert.ok(r.ok);
    const p = r.proposition;
    assert.deepEqual(p.distances, [12, 25.5, 42]);
    assert.equal(p.denivele, 1250);
    assert.equal(p.contactEmail, "marie@exemple.fr");
    assert.equal(p.inscriptionUrl, null);
    assert.equal(p.statut, "en_attente");
    assert.deepEqual(p.autorisation, { version: VERSION_AUTORISATION, acceptee_le: MAINT });
  });

  await test("le navigateur ne choisit ni le statut ni la version d'autorisation", () => {
    const r = lire({ statut: "publiee", recue_le: "2020-01-01", autorisation: true });
    assert.ok(r.ok);
    assert.equal(r.proposition.statut, "en_attente");
    assert.equal(r.proposition.recue_le, MAINT);
  });

  await test("sans la case d'autorisation cochée (vrai booléen), rien n'est accepté", () => {
    assert.equal(refus({ autorisation: false }), "autorisation");
    assert.equal(refus({ autorisation: "true" }), "autorisation");
    assert.equal(refus({ autorisation: undefined }), "autorisation");
  });

  await test("le champ piège rempli est reconnu comme un robot", () => {
    assert.equal(refus({ site_web: "http://spam.example" }), "pot_de_miel");
  });

  await test("dates : passée, à plus de deux ans ou impossible → refusée ; aujourd'hui → acceptée", () => {
    assert.equal(refus({ date: "2026-11-29" }), "date_passee");
    assert.equal(refus({ date: "2029-01-01" }), "date_lointaine");
    assert.equal(refus({ date: "2027-02-30" }), "date");
    assert.equal(refus({ date: "18/04/2027" }), "date");
    assert.ok(lire({ date: AUJ }).ok);
  });

  await test("lieu : code postal français obligatoire", () => {
    assert.equal(refus({ codePostal: "1000" }), "code_postal");
    assert.equal(refus({ codePostal: "99999" }), "code_postal");
    assert.equal(refus({ ville: " " }), "ville");
  });

  await test("distances : 1 à 400 km, 8 au plus ; dénivelé inconnu = null, jamais 0", () => {
    assert.equal(refus({ distances: "" }), "distances");
    assert.equal(refus({ distances: "0,5" }), "distances");
    assert.equal(refus({ distances: "500" }), "distances");
    assert.equal(refus({ distances: "1; 2; 3; 4; 5; 6; 7; 8; 9" }), "distances");
    // La virgule décimale française n'est pas un séparateur (défaut vu le 30/11 : « 21,1 » → 21 et 1 km).
    const d = (v: string) => { const r = lire({ distances: v }); return r.ok ? r.proposition.distances : null; };
    assert.deepEqual(d("10, 21,1"), [10, 21.1]);
    assert.deepEqual(d("10 km et 21,1 km"), [10, 21.1]);
    assert.deepEqual(d("5 / 10 / 42.195"), [5, 10, 42.195]);
    assert.equal(d("0x15"), null, "« 0x15 » lu comme 21 km");
    assert.equal(d("1e1"), null, "« 1e1 » lu comme 10 km");
    assert.equal(d("5,10,21"), null, "une suite de virgules collées est ambiguë : refusée plutôt que devinée");
    const r = lire({ denivele: "" });
    assert.ok(r.ok);
    assert.equal(r.proposition.denivele, null);
    assert.equal(refus({ denivele: "12.5" }), "denivele");
  });

  await test("liens : http(s) public seulement (ni javascript:, ni identifiants, ni réseau local)", () => {
    assert.equal(refus({ siteOfficiel: "javascript:alert(1)" }), "site");
    assert.equal(refus({ siteOfficiel: "https://user:pw@exemple.fr" }), "site");
    assert.equal(refus({ siteOfficiel: "http://192.168.1.1/admin" }), "site");
    assert.equal(refus({ inscriptionUrl: "ftp://exemple.fr" }), "inscription");
    assert.equal(urlPublique("https://www.klikego.com/inscription/x"), "https://www.klikego.com/inscription/x");
  });

  await test("contact : e-mail valide, téléphone plausible, message borné", () => {
    assert.equal(refus({ contactEmail: "pas-un-mail" }), "contact_email");
    // L'adresse part en `reply_to` : une virgule ou un guillemet y ajouterait un destinataire.
    assert.equal(refus({ contactEmail: "a@b.fr,victime@c.fr" }), "contact_email");
    assert.equal(refus({ contactEmail: '"x"@b.fr' }), "contact_email");
    assert.equal(refus({ contactTel: "abc" }), "contact_tel");
    assert.equal(refus({ message: "x".repeat(1501) }), "message");
    const r = lire({ contactTel: "" });
    assert.ok(r.ok);
    assert.equal(r.proposition.contactTel, null);
  });

  await test("le texte est nettoyé : aucun chevron ni caractère de contrôle n'est gardé", () => {
    const r = lire({ nom: "<script>Trail</script>\u0007 des Coteaux" });
    assert.ok(r.ok);
    assert.doesNotMatch(r.proposition.nom, /[<>\u0000-\u001f]/);
  });

  console.log("\nAjouter ma course — publication");

  await test("une ligne de races par distance, source_id stable, dénivelé inconnu laissé vide", () => {
    const r = lire({ denivele: "" });
    assert.ok(r.ok);
    const lignes = lignesCourse(r.proposition, "abc", MAINT, { latitude: 49.09, longitude: 1.48 });
    assert.equal(lignes.length, 3);
    assert.deepEqual(lignes.map((l) => l.source_id), ["org:abc:12", "org:abc:25.5", "org:abc:42"]);
    assert.ok(lignes.every((l) => l.elevation_gain_m === null));
    assert.equal(lignes[0].registration_url, "https://trail-des-coteaux.fr/");
    assert.equal(lignes[0].department, "Eure");
    assert.equal(lignes[0].source_createur, "Club Athlétique de Vernon");
  });

  await test("chaque colonne écrite existe dans races (relevé en production, lecture seule, 30/11/2026)", () => {
    // PostgREST rejette TOUT l'insert si une seule colonne manque : « Publier » échouerait à chaque clic.
    // Relevé : information_schema.columns de public.races. source_createur et source_date_maj viennent
    // du SQL 046 exécuté à la main par Cyprien (aucun fichier de migration dans le dépôt).
    const COLONNES = new Set(["id", "name", "type", "region", "department", "city", "date", "distance_km",
      "elevation_gain_m", "max_participants", "difficulty", "terrain", "time_limits", "registration_url", "gpx_url",
      "altitude_profile_url", "historical_weather", "organization", "description", "latitude", "longitude", "edition",
      "is_itra_certified", "itra_points", "created_at", "updated_at", "site_officiel", "inscription_url",
      "resultats_url", "resultats_annee", "heure_depart", "date_confirmee", "source_id", "source_maj_at",
      "resultats_editions", "parcours_url", "veille_at", "source_createur", "source_date_maj"]);
    const r = lire();
    assert.ok(r.ok);
    for (const cle of Object.keys(lignesCourse(r.proposition, "x", MAINT, null)[0])) {
      assert.ok(COLONNES.has(cle), `colonne inconnue de races : ${cle}`);
    }
    // Les colonnes NOT NULL sont toutes remplies.
    const l = lignesCourse(r.proposition, "x", MAINT, null)[0];
    for (const c of ["name", "type", "region", "department", "date", "distance_km"]) assert.ok(l[c] != null && l[c] !== "", c);
  });

  await test("position introuvable : latitude et longitude restent vides, rien n'est inventé", () => {
    const r = lire();
    assert.ok(r.ok);
    const l = lignesCourse(r.proposition, "x", MAINT, null)[0];
    assert.equal(l.latitude, null);
    assert.equal(l.longitude, null);
  });

  await test("une proposition stockée illisible ou au statut inconnu est écartée", () => {
    assert.equal(litProposition(null), null);
    assert.equal(litProposition({ nom: "x" }), null);
    const r = lire();
    assert.ok(r.ok);
    assert.equal(litProposition({ ...r.proposition, statut: "bidon" }), null);
    assert.ok(litProposition(r.proposition));
  });

  console.log("\nAjouter ma course — routes");

  const publique = code("src/app/api/courses/proposer/route.ts");
  const admin = code("src/app/api/admin/courses-proposees/route.ts");

  await test("la route publique n'écrit JAMAIS dans races", () => {
    assert.doesNotMatch(publique, /from\("races"\)|from\("races_reserve"\)/);
    assert.doesNotMatch(publique, /lignesCourse/);
  });

  await test("route publique : débit, anti-robot et validation AVANT l'écriture", () => {
    const iDebit = publique.indexOf("autoriserPartage(admin, `course-proposee:");
    const iCaptcha = publique.indexOf("controlerCaptcha(");
    const iLire = publique.indexOf("lireProposition(");
    const iEcrit = publique.indexOf('.from("notifications").insert(');
    assert.ok(iDebit > 0 && iCaptcha > iDebit && iLire > iCaptcha && iEcrit > iLire, "ordre des barrières rompu");
    assert.match(publique, /\n\s*if \(\(await controlerCaptcha\(corps\.captcha, ipDe\(req\), "\/api\/courses\/proposer"\)\) === "refuse"\) \{\s*return NextResponse\.json\(\{ ok: false, error: "captcha_refuse" \}/);
    assert.match(publique, /\n\s*if \(!\(await autoriserPartage\(admin, `course-proposee:\$\{ipDe\(req\)\}`, 5, 60 \* 60_000\)\)\) \{/);
  });

  await test("route publique : l'erreur d'écriture est lue (pas de « merci » sur une panne)", () => {
    assert.match(publique, /if \(error \|\| !cree\) \{[^}]*journaliserEchec[\s\S]*?return NextResponse\.json\(\{ ok: false, error: "indisponible" \}, \{ status: 503 \}\);\s*\}/);
  });

  await test("route admin : chaque méthode garde admin ET appareil de confiance en tête", () => {
    for (const m of ["GET", "POST"]) {
      const debut = admin.indexOf(`export async function ${m}(`);
      assert.ok(debut >= 0, m);
      const tete = admin.slice(debut, debut + 400);
      assert.match(tete, /if \(!user \|\| !estAdmin\(user\?\.email\) \|\| await appareilRefuse\(user\.id\)\)/, `${m} sans garde`);
    }
  });

  await test("chaque échec serveur est journalisé (error_logs), pas seulement renvoyé au navigateur", () => {
    assert.equal((publique.match(/journaliserEchec\(admin, \{ source: "course_proposee"/g) ?? []).length, 2);
    assert.equal((admin.match(/journaliserEchec\(admin, \{ source: "course_proposee"/g) ?? []).length, 3);
  });

  await test("publier invalide le cache du catalogue (sinon une heure d'attente)", () => {
    assert.match(admin, /if \(eIns\) \{[\s\S]*?\}\s*revalidateTag\("catalogue", "max"\);/);
  });

  await test("route admin : une décision déjà prise ne se rejoue pas, chaque écriture lit son erreur", () => {
    assert.match(admin, /if \(p\.statut !== "en_attente"\) return NextResponse\.json\(/);
    assert.match(admin, /const \{ error: eIns \} = await admin\.from\("races"\)\.insert\(nouvelles\);\s*if \(eIns\)/);
    assert.equal((admin.match(/\.update\(/g) ?? []).length, 2);
    // Lecture de la liste (GET) + refus + marquage « publiee » : trois `if (error)`.
    assert.equal((admin.match(/if \(error\) (return NextResponse\.json\(\{ ok: false|\{\s*await journaliserEchec)/g) ?? []).length, 3, "une mise à jour ne lit pas son erreur");
  });

  console.log("\nAjouter ma course — textes");

  await test("le texte d'autorisation existe dans les 5 langues et nomme le retrait possible", () => {
    for (const l of ["fr", "en", "de", "es", "pt"] as const) {
      assert.ok(AJOUT[l].autorisation.length > 150, l);
      assert.match(AJOUT[l].autorisation, /contact@pacevo\.fr/, `${l} : pas d'adresse de retrait`);
      assert.match(AJOUT[l].donnees, /contact@pacevo\.fr/, `${l} : pas d'adresse pour les droits`);
    }
  });

  await test("chaque refus du serveur a son message dans les 5 langues", () => {
    const refusPossibles = ["nom", "date", "date_passee", "date_lointaine", "ville", "code_postal", "discipline", "distances",
      "denivele", "site", "inscription", "organisateur", "contact_nom", "contact_email", "contact_tel", "message",
      "autorisation", "captcha_refuse", "trop_de_demandes", "trop_long", "indisponible", "defaut"];
    for (const l of ["fr", "en", "de", "es", "pt"] as const) {
      for (const k of refusPossibles) assert.ok(AJOUT[l].erreurs[k], `${l} : message manquant pour « ${k} »`);
    }
  });

  await test("la politique de confidentialité décrit les données des organisateurs, dans les 5 langues", () => {
    const legal = readFileSync("src/app/legalI18n.ts", "utf8");
    assert.equal((legal.match(/title: "12\. (Organisateurs de courses|Race organisers|Veranstalter von Läufen|Organizadores de carreras|Organizadores de provas)"/g) ?? []).length, 5);
  });

  await test("la page publique et le lien admin existent", () => {
    assert.match(code("src/app/courses/ajouter/page.tsx"), /<FormulaireAjoutCourse \/>/);
    assert.match(code("src/components/admin/AdminDashboard.tsx"), /href="\/admin\/courses-proposees"/);
    assert.match(code("src/components/layout/SiteFooter.tsx"), /href: "\/courses\/ajouter"/);
  });

  // Défaut réel du 02/01/2027 : un organisateur bloqué sur la case anti-robot est parti sans confirmation.
  await test("envoi bloqué ou lent : l'adresse mail de secours s'affiche, dans les 5 langues", () => {
    const f = code("src/components/races/FormulaireAjoutCourse.tsx");
    assert.match(f, /if \(CLE_TURNSTILE && !jeton\) \{ setSecours\(true\); return; \}/, "captcha sans jeton : pas de secours");
    assert.match(f, /const lent = setTimeout\(\(\) => setSecours\(true\), DELAI_SECOURS_MS\);\s*try \{/, "envoi lent : pas de secours");
    assert.match(f, /finally \{\s*clearTimeout\(lent\);/, "minuterie jamais arrêtée : secours affiché après un envoi réussi");
    const delai = Number(f.match(/DELAI_SECOURS_MS = ([\d_]+);/)?.[1].replace(/_/g, ""));
    assert.ok(delai > 0 && delai <= 15_000, `secours trop tardif : ${delai} ms`);
    assert.match(f, /setSecours\(!j\?\.error \|\| ECHECS_SANS_ISSUE\.has\(j\.error\) \|\| !t\.erreurs\[j\.error\]\);/, "panne : pas de secours, ou champ mal rempli : secours resté affiché");
    assert.match(f, /\[secours, setSecours\] = useState\(false\)/, "secours affiché dès l'ouverture");
    assert.match(f, /setEnvoye\(true\); setSecours\(false\);/, "secours resté affiché après un envoi réussi");
    assert.equal((f.match(/setSecours\(/g) ?? []).length, 4, "un autre endroit du formulaire change le secours : vérifier qu'il ne s'affiche pas à tort");
    assert.ok(f.indexOf('<button type="submit"') < f.indexOf("{secours ?"), "le secours sépare la case anti-robot du bouton");
    // Liste EXACTE : un code de champ (« nom », « date »…) n'a rien à y faire.
    const sansIssue = [...(f.match(/ECHECS_SANS_ISSUE = new Set\(\[([^\]]*)\]/)?.[1] ?? "").matchAll(/"(\w+)"/g)].map((m) => m[1]).sort();
    assert.deepEqual(sansIssue, ["captcha_refuse", "indisponible", "trop_de_demandes"]);
    assert.match(f, /<div role="status"[^>]*>\{secours \? \([\s\S]*?\{t\.secours\}[\s\S]*?href=\{`mailto:\$\{EDITEUR\.email\}\?subject=[\s\S]*?>\{EDITEUR\.email\}<\/a>/, "l'adresse n'est pas affichée");
    const textes = (["fr", "en", "de", "es", "pt"] as const).map((l) => AJOUT[l].secours);
    assert.ok(textes.every((x) => x?.length > 30), "texte de secours manquant");
    assert.equal(new Set(textes).size, 5, "texte de secours non traduit");
  });

  console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
  if (fails.length) { for (const f of fails) console.log("  ✗ " + f); process.exit(1); }
})();
