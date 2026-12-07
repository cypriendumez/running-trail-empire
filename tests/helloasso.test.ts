/**
 * HELLOASSO (30/11/2026) : une association confie ses clés d'API, Cyprien active, la nuit synchronise.
 *
 * Ce que ce fichier fige :
 *   - aucune distance inventée (un tarif sans distance lisible ne crée aucune course) ;
 *   - source_id `helloasso:<org>:<formSlug>:<km>`, dénivelé inconnu = null, colonnes existantes de races ;
 *   - le secret : chiffré (aller-retour, lié à l'association), jamais dans une réponse ni dans la liste admin ;
 *   - des clés refusées ne laissent rien en base ; admin gardée (estAdmin + appareilRefuse) ;
 *   - AUCUNE écriture dans races hors « Activer » / « Révoquer » (admin) et la synchro des connexions ACTIVES ;
 *   - synchro : incident passager = rien changé ; refus durable = derniere_erreur, connexion mise de côté.
 *
 *   npx tsx tests/helloasso.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import {
  distancesDuLibelle, evenementDepuisApi, lignesHelloAsso, sourceIdHelloAsso, baseHelloAsso, BASES_HELLOASSO,
  slugAssociation, verifierCles, viderJetons, lireDemandeConnexion, estSourceHelloAsso, lireEvenements, PAGES_MAX, DETAILS_MAX,
  type FormulaireListe, type DetailEvenement,
} from "../src/lib/races/helloasso";
import { chiffrerSecret, dechiffrerSecret, cleChiffrement, masquerId } from "../src/lib/races/helloassoSecret";
import { synchroniserHelloAsso, activerConnexion, revoquerConnexion, listerConnexions, appliquerLignes, CHAMPS_HELLOASSO } from "../src/lib/races/helloassoConnexions";
import { HELLOASSO_TEXTES } from "../src/components/races/helloassoI18n";
import { C } from "../src/app/courses/coursesI18n";

let passed = 0; const fails: string[] = [];
async function test(nom: string, fn: () => void | Promise<void>) {
  try { await fn(); passed++; console.log("  ✓ " + nom); }
  catch (e) { fails.push(`${nom} — ${(e as Error).message.split("\n")[0]}`); console.log("  ✗ " + nom + "\n      " + (e as Error).message.split("\n")[0]); }
}
const code = (p: string) => readFileSync(p, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

const AUJ = "2026-11-30";
const MAINT = "2026-11-30T10:00:00.000Z";
const URL_EV = "https://www.helloasso-sandbox.com/associations/club-test-pacevo/evenements/trail-test-pacevo";
const LISTE: FormulaireListe = { title: "Trail test Pacevo", formSlug: "trail-test-pacevo", startDate: "2027-04-18T00:00:00+02:00", endDate: "2027-04-18T23:59:00+02:00", url: URL_EV, state: "Public", formType: "Event" };
// Forme relevée dans le bac à sable le 30/11/2026 (champs lus seulement).
const DETAIL: DetailEvenement = {
  organizationName: "Club test Pacevo", title: "Trail test Pacevo", startDate: "2027-04-18T00:00:00+02:00", url: URL_EV, state: "Public", activityType: "Compétition",
  place: { name: "Citadelle de Lille", city: "Lille", zipCode: "59800", geoLocation: { latitude: 50.630925, longitude: 3.070892 } },
  tiers: [{ label: "Trail 10 km", tierType: "Registration", price: 1200 }, { label: "Trail 21 km", tierType: "Registration", price: 1800 }],
};
const ev = (d: Partial<DetailEvenement> = {}, l: Partial<FormulaireListe> = {}) => evenementDepuisApi({ ...LISTE, ...l }, { ...DETAIL, ...d }, AUJ)!;

/** Faux client Supabase : enregistre chaque opération, répond par `repondre`. */
type Op = { table: string; op: string; val: unknown; filtres: unknown[][] };
function fauxClient(repondre: (o: Op) => { data?: unknown; error?: unknown }) {
  const ops: Op[] = [];
  return {
    ops,
    from(table: string) {
      const o: Op = { table, op: "", val: null, filtres: [] };
      const b: Record<string, unknown> = {};
      const f = (nom: string) => (...a: unknown[]) => { o.filtres.push([nom, ...a]); return b; };
      Object.assign(b, {
        select: (...a: unknown[]) => { if (!o.op) o.op = "select"; o.filtres.push(["select", ...a]); return b; },
        insert: (v: unknown) => { o.op = "insert"; o.val = v; return b; },
        update: (v: unknown) => { o.op = "update"; o.val = v; return b; },
        delete: () => { o.op = "delete"; return b; },
        eq: f("eq"), is: f("is"), like: f("like"), in: f("in"), order: f("order"), maybeSingle: f("maybeSingle"), limit: f("limit"), gte: f("gte"),
        then: (res: (v: unknown) => void) => { ops.push(o); res({ data: null, error: null, ...repondre(o) }); },
      });
      return b;
    },
  };
}
/** Faux HelloAsso : jeton, « mes organisations », liste, détail. */
const compteur = { jetons: 0 };
function fauxHelloAsso(o: { jeton?: number; orgs?: string[]; panne?: boolean; secretAttendu?: string; formulaires?: FormulaireListe[]; totalPages?: number; detail404?: string[] } = {}): typeof fetch {
  return (async (url: string | URL, init?: RequestInit) => {
    const u = String(url);
    if (o.panne) throw new Error("fetch failed");
    const rep = (status: number, corps: unknown) => new Response(JSON.stringify(corps), { status, headers: { "Content-Type": "application/json" } });
    if (u.endsWith("/oauth2/token")) {
      compteur.jetons++;
      if (o.secretAttendu && new URLSearchParams(String(init?.body ?? "")).get("client_secret") !== o.secretAttendu) return rep(401, { error: "unauthorized_client" });
      return o.jeton && o.jeton !== 200 ? rep(o.jeton, { error: "unauthorized_client" }) : rep(200, { access_token: "jeton-factice", expires_in: 1800 });
    }
    if (u.includes("/users/me/organizations")) return rep(200, (o.orgs ?? ["club-test-pacevo"]).map((s) => ({ organizationSlug: s, name: "Club test Pacevo" })));
    if (/\/forms\?formTypes=Event/.test(u)) return rep(200, { data: o.formulaires ?? [LISTE], pagination: { totalPages: o.totalPages ?? 1 } });
    const m = u.match(/\/forms\/Event\/([a-z0-9-]+)\/public$/);
    if (m && !(o.detail404 ?? []).includes(m[1])) return rep(200, { ...DETAIL, title: m[1] === "trail-test-pacevo" ? DETAIL.title : m[1], url: `${URL_EV.replace("trail-test-pacevo", m[1])}` });
    return rep(404, {});
  }) as typeof fetch;
}

const CLE = randomBytes(32);
process.env.HELLOASSO_CLE_CHIFFREMENT = CLE.toString("base64");
delete process.env.HELLOASSO_API_BASE;
const SECRET = "secret-de-test-tres-long-123";
const CONNEXION = { id: "c1", organisation_slug: "club-test-pacevo", client_id: "abcdef0123456789", client_secret_chiffre: chiffrerSecret(SECRET, "club-test-pacevo", CLE), statut: "active", derniere_erreur: null };

(async () => {
  console.log("\nHelloAsso — distances lues, jamais inventées");

  await test("libellés de tarifs : distances lisibles seulement", () => {
    assert.deepEqual(distancesDuLibelle("Trail 10 km"), [10]);
    assert.deepEqual(distancesDuLibelle("Semi 21,1 km"), [21.1]);
    assert.deepEqual(distancesDuLibelle("Marathon 42.195km"), [42.195]);
    assert.deepEqual(distancesDuLibelle("Course 10K"), [10]);
    assert.deepEqual(distancesDuLibelle("Semi-marathon"), [21.1]);
    assert.deepEqual(distancesDuLibelle("Marathon"), [42.195]);
  });

  await test("refus d'inventer : un tarif sans distance lisible ne donne RIEN", () => {
    for (const l of ["Inscription adulte", "Repas d'après-course", "Tarif 12 €", "Marathon relais", "0,5 km enfants", "1000 km", "", null]) {
      assert.deepEqual(distancesDuLibelle(l), [], String(l));
    }
  });

  await test("événement réel du bac à sable : 10 et 21 km, lieu et position lus, publiable", () => {
    const e = ev();
    assert.deepEqual(e.distances, [10, 21]);
    assert.deepEqual(e.aConfirmer, []);
    assert.equal(e.date, "2027-04-18");
    assert.equal(e.lieu.codePostal, "59800");
    assert.equal(e.lieu.latitude, 50.630925);
  });

  await test("tarif « Adulte » : événement « distance à confirmer », AUCUNE ligne de races", () => {
    const e = ev({ tiers: [{ label: "Inscription adulte", tierType: "Registration", price: 1500 }] });
    assert.deepEqual(e.aConfirmer, ["distance"]);
    assert.deepEqual(e.tarifsSansDistance, ["Inscription adulte"]);
    assert.deepEqual(lignesHelloAsso(e, "club-test-pacevo", MAINT), []);
  });

  await test("un don ou une adhésion ne porte pas de distance (seuls les tarifs d'inscription comptent)", () => {
    const e = ev({ tiers: [{ label: "Don de 10 k€", tierType: "Donation" }, { label: "Trail 15 km", tierType: "Registration" }] });
    assert.deepEqual(e.distances, [15]);
  });

  await test("passé, brouillon, sans lieu français ou sans page HelloAsso : rien n'est publié", () => {
    assert.ok(ev({ startDate: "2026-01-10T09:00:00+01:00" }).aConfirmer.includes("passe"));
    assert.ok(ev({ state: "Draft" }).aConfirmer.includes("non_public"));
    assert.ok(ev({ place: { city: "Genève", zipCode: "1201" } }).aConfirmer.includes("lieu"));
    assert.ok(ev({ url: "https://exemple.fr/inscription" }, { url: "https://exemple.fr/x" }).aConfirmer.includes("non_public"));
    for (const e of [ev({ state: "Draft" }), ev({ place: null })]) assert.deepEqual(lignesHelloAsso(e, "club-test-pacevo", MAINT), []);
  });

  console.log("\nHelloAsso — lignes de races");

  await test("une ligne par distance, source_id helloasso:<org>:<formSlug>:<km>, dénivelé null", () => {
    const l = lignesHelloAsso(ev(), "club-test-pacevo", MAINT);
    assert.deepEqual(l.map((x) => x.source_id), ["helloasso:club-test-pacevo:trail-test-pacevo:10", "helloasso:club-test-pacevo:trail-test-pacevo:21"]);
    assert.equal(sourceIdHelloAsso("a-b", "c", 21.1), "helloasso:a-b:c:21.1");
    assert.ok(l.every((x) => x.elevation_gain_m === null));
    assert.equal(l[0].registration_url, URL_EV);
    assert.equal(l[0].organization, "Club test Pacevo");
    assert.equal(l[0].source_createur, "HelloAsso");
    assert.equal(l[0].date_confirmee, true);
    assert.equal(l[0].department, "Nord");
    assert.equal(l[0].type, "trail_s");
    assert.ok(estSourceHelloAsso(l[0].source_id) && !estSourceHelloAsso("org:x:10"));
  });

  await test("chaque colonne écrite existe dans races (relevé en production du 30/11/2026), NOT NULL remplies", () => {
    const COLONNES = new Set(["id", "name", "type", "region", "department", "city", "date", "distance_km",
      "elevation_gain_m", "max_participants", "difficulty", "terrain", "time_limits", "registration_url", "gpx_url",
      "altitude_profile_url", "historical_weather", "organization", "description", "latitude", "longitude", "edition",
      "is_itra_certified", "itra_points", "created_at", "updated_at", "site_officiel", "inscription_url",
      "resultats_url", "resultats_annee", "heure_depart", "date_confirmee", "source_id", "source_maj_at",
      "resultats_editions", "parcours_url", "veille_at", "source_createur", "source_date_maj"]);
    const l = lignesHelloAsso(ev(), "club-test-pacevo", MAINT)[0];
    for (const k of Object.keys(l)) assert.ok(COLONNES.has(k), `colonne inconnue : ${k}`);
    for (const c of ["name", "type", "region", "department", "date", "distance_km"]) assert.ok(l[c] != null && l[c] !== "", c);
  });

  await test("adresse d'API : production par défaut, bac à sable admis, tout autre hôte refusé", () => {
    assert.equal(baseHelloAsso(undefined), BASES_HELLOASSO.prod);
    assert.equal(baseHelloAsso("https://api.helloasso-sandbox.com/"), BASES_HELLOASSO.sandbox);
    assert.throws(() => baseHelloAsso("https://pirate.example"));
    // Jamais codée en dur ailleurs que dans helloasso.ts (le script et l'aperçu passent par BASES_HELLOASSO).
    const autres = ["src/lib/races/helloassoConnexions.ts", "src/app/api/courses/helloasso/route.ts", "src/app/api/admin/helloasso/route.ts",
      "src/app/api/cron/helloasso/route.ts", "src/app/admin/courses-proposees/apercu-helloasso/page.tsx", "scripts/helloasso-demo.ts"];
    for (const f of autres) assert.doesNotMatch(code(f), /api\.helloasso(-sandbox)?\.com/, f);
  });

  await test("slug d'association : tapé ou extrait de l'adresse de la page", () => {
    assert.equal(slugAssociation("https://www.helloasso.com/associations/club-test-pacevo/evenements/x"), "club-test-pacevo");
    assert.equal(slugAssociation("Club-Test"), "club-test");
    assert.equal(slugAssociation("club_test%"), null);
  });

  console.log("\nHelloAsso — le secret");

  await test("chiffrement aller-retour ; autre association, autre clé ou secret effacé ('') : illisible", () => {
    const c = chiffrerSecret(SECRET, "club-test-pacevo", CLE);
    assert.ok(!c.includes(SECRET));
    assert.equal(dechiffrerSecret(c, "club-test-pacevo", CLE), SECRET);
    assert.throws(() => dechiffrerSecret(c, "autre-asso", CLE));
    assert.throws(() => dechiffrerSecret(c, "club-test-pacevo", randomBytes(32)));
    assert.throws(() => dechiffrerSecret("", "club-test-pacevo", CLE));
    assert.notEqual(chiffrerSecret(SECRET, "club-test-pacevo", CLE), c, "le vecteur d'initialisation doit changer");
  });

  await test("clé de chiffrement : exactement 32 octets, sinon null ; l'admin ne voit que la fin de l'ID", () => {
    assert.ok(cleChiffrement(CLE.toString("base64")));
    assert.equal(cleChiffrement(""), null);
    assert.equal(cleChiffrement(randomBytes(16).toString("base64")), null);
    assert.equal(masquerId("abcdef0123456789"), "…6789");
  });

  await test("le secret n'est dans AUCUNE réponse, ni dans la liste admin, ni dans un journal", async () => {
    const publique = code("src/app/api/courses/helloasso/route.ts");
    for (const m of publique.matchAll(/NextResponse\.json\(([\s\S]*?)\)\s*;/g)) {
      assert.doesNotMatch(m[1], /clientSecret|client_secret|chiffr/, `réponse avec secret : ${m[1].slice(0, 80)}`);
    }
    for (const m of publique.matchAll(/journaliserEchec\(([\s\S]*?)\);/g)) assert.doesNotMatch(m[1], /clientSecret|chiffrerSecret|valeurs/);
    assert.doesNotMatch(publique, /console\./);
    // La liste admin ne SÉLECTIONNE pas la colonne chiffrée.
    const admin = fauxClient(() => ({ data: [{ ...CONNEXION, created_at: MAINT }] }));
    const r = await listerConnexions(admin as never);
    assert.ok(r.ok);
    assert.doesNotMatch(JSON.stringify(admin.ops[0].filtres), /client_secret_chiffre/);
    assert.doesNotMatch(JSON.stringify(r), new RegExp(CONNEXION.client_id + "|" + SECRET));
    for (const f of ["src/app/api/admin/helloasso/route.ts", "src/app/api/cron/helloasso/route.ts", "src/lib/races/helloassoConnexions.ts"]) {
      assert.doesNotMatch(code(f), /clientSecret\b[^:]|console\.(log|error)\([^)]*secret/i, f);
    }
  });

  console.log("\nHelloAsso — vérification des clés (route publique)");

  await test("clés refusées, association d'un autre, panne : rien n'est validé", async () => {
    const cles = { base: BASES_HELLOASSO.prod, clientId: "abcdef0123456789", clientSecret: SECRET };
    viderJetons();
    assert.deepEqual(await verifierCles(cles, "club-test-pacevo", fauxHelloAsso({ jeton: 401 })), { ok: false, raison: "cles_refusees" });
    viderJetons();
    assert.deepEqual(await verifierCles(cles, "club-test-pacevo", fauxHelloAsso({ orgs: ["une-autre"] })), { ok: false, raison: "pas_votre_association" });
    viderJetons();
    assert.deepEqual(await verifierCles(cles, "club-test-pacevo", fauxHelloAsso({ panne: true })), { ok: false, raison: "indisponible" });
    viderJetons();
    assert.deepEqual(await verifierCles(cles, "club-test-pacevo", fauxHelloAsso()), { ok: true, nom: "Club test Pacevo", evenements: 1 });
  });

  await test("route publique : barrières puis vérification EN DIRECT avant toute écriture ; jamais races", () => {
    const r = code("src/app/api/courses/helloasso/route.ts");
    const i = (s: string) => r.indexOf(s);
    const iDebit = i("autoriserPartage(admin, `helloasso:"), iCaptcha = i("controlerCaptcha("), iLire = i("lireDemandeConnexion(corps)");
    const iVerif = i("await verifierCles("), iRefus = i("if (!verdict.ok) {"), iChiffre = i("chiffrerSecret("), iEcrit = i('.from("helloasso_connexions").');
    assert.ok(iDebit > 0 && iCaptcha > iDebit && iLire > iCaptcha && iVerif > iLire && iRefus > iVerif && iChiffre > iRefus && iEcrit > iChiffre, "ordre des barrières rompu");
    assert.match(r, /if \(!verdict\.ok\) \{\s*return NextResponse\.json\(\{ ok: false, error: verdict\.raison \}/);
    // Avant le refus, aucune écriture (seule la lecture « déjà connectée ? »).
    assert.doesNotMatch(r.slice(0, iRefus), /\.(insert|update|upsert|delete)\(/);
    assert.doesNotMatch(r, /from\("races"\)|lignesHelloAsso/);
    assert.match(r, /if \(error\) \{\s*await journaliserEchec/);
  });

  await test("validation du formulaire : autorisation (vrai booléen), clés de forme plausible, champ piège", () => {
    const BON = { organisation: "helloasso.com/associations/club-test-pacevo", clientId: "abcdef0123456789", clientSecret: SECRET, contactEmail: "A@b.fr", autorisation: true };
    const r = lireDemandeConnexion(BON);
    assert.ok(r.ok && r.demande.org === "club-test-pacevo" && r.demande.contactEmail === "a@b.fr");
    const refus = (p: Record<string, unknown>) => { const x = lireDemandeConnexion({ ...BON, ...p }); return x.ok ? null : x.refus; };
    assert.equal(refus({ autorisation: "true" }), "autorisation");
    assert.equal(refus({ clientId: "a b" }), "client_id");
    assert.equal(refus({ clientSecret: "avec espace dedans" }), "client_secret");
    assert.equal(refus({ organisation: "x" }), "organisation");
    assert.equal(refus({ contactEmail: "a@b.fr,c@d.fr" }), "contact_email");
    assert.equal(refus({ site_web: "spam" }), "pot_de_miel");
  });

  console.log("\nHelloAsso — admin et écritures dans races");

  await test("route admin : chaque méthode garde admin ET appareil de confiance en tête", () => {
    const a = code("src/app/api/admin/helloasso/route.ts");
    for (const m of ["GET", "POST"]) {
      const d = a.indexOf(`export async function ${m}(`);
      assert.ok(d >= 0, m);
      assert.match(a.slice(d, d + 400), /if \(!user \|\| !estAdmin\(user\?\.email\) \|\| await appareilRefuse\(user\.id\)\)/, `${m} sans garde`);
    }
    assert.match(code("src/app/api/cron/helloasso/route.ts"), /if \(!attendu \|\| req\.headers\.get\("authorization"\) !== `Bearer \$\{attendu\}`\)/);
  });

  await test("aucune écriture dans races hors activation / révocation (admin) et synchro des connexions actives", () => {
    const fichiers: string[] = [];
    (function marche(d: string) { for (const e of readdirSync(d)) { const p = join(d, e); if (statSync(p).isDirectory()) marche(p); else if (/\.tsx?$/.test(p)) fichiers.push(p); } })("src");
    const ecrivainsHA = fichiers.filter((f) => /helloasso/i.test(f) && /from\("races"\)[\s\S]{0,80}\.(insert|update|delete|upsert)\(/.test(code(f)));
    assert.deepEqual(ecrivainsHA, [join("src", "lib", "races", "helloassoConnexions.ts")]);
    const appelants = (nom: string) => fichiers.filter((f) => !f.endsWith("helloassoConnexions.ts") && new RegExp(`\\b${nom}\\(`).test(code(f)));
    assert.deepEqual(appelants("activerConnexion"), [join("src", "app", "api", "admin", "helloasso", "route.ts")]);
    assert.deepEqual(appelants("revoquerConnexion"), [join("src", "app", "api", "admin", "helloasso", "route.ts")]);
    assert.deepEqual(appelants("synchroniserHelloAsso"), [join("src", "app", "api", "cron", "helloasso", "route.ts")]);
    assert.deepEqual(appelants("appliquerLignes"), []);
    assert.match(code("src/lib/races/helloassoConnexions.ts"), /\.eq\("statut", "active"\)\.is\("derniere_erreur", null\)/);
    for (const f of ["src/app/admin/courses-proposees/apercu-helloasso/page.tsx", "scripts/helloasso-demo.ts", "src/lib/races/helloasso.ts"]) {
      assert.doesNotMatch(code(f), /\.from\(|createAdminClient/, `${f} touche la base`);
    }
  });

  await test("activer : publie les 2 courses puis marque la connexion active ; révoquer : secret '' et courses retirées", async () => {
    viderJetons();
    const admin = fauxClient((o) => o.table === "helloasso_connexions" && o.op === "select" ? { data: CONNEXION } : o.table === "races" && o.op === "select" ? { data: [] } : {});
    const r = await activerConnexion(admin as never, "c1", AUJ, MAINT, fauxHelloAsso());
    assert.ok(r.ok, JSON.stringify(r));
    const ins = admin.ops.find((o) => o.table === "races" && o.op === "insert");
    assert.equal((ins?.val as unknown[]).length, 2);
    assert.deepEqual(admin.ops.find((o) => o.table === "helloasso_connexions" && o.op === "update")?.val, { statut: "active", derniere_synchro: MAINT, derniere_erreur: null });

    const adm2 = fauxClient((o) => o.table === "helloasso_connexions" && o.op === "select" ? { data: CONNEXION } : o.op === "delete" ? { data: [{ id: 1 }, { id: 2 }] } : {});
    const rv = await revoquerConnexion(adm2 as never, "c1");
    assert.deepEqual(rv, { ok: true, retirees: 2 });
    assert.deepEqual(adm2.ops.find((o) => o.op === "update")?.val, { client_secret_chiffre: "", contact_email: null, statut: "revoquee" });
    assert.deepEqual(adm2.ops.find((o) => o.op === "delete")?.filtres.find((f) => f[0] === "like"), ["like", "source_id", "helloasso:club-test-pacevo:%"]);
  });

  await test("activation qui lit une erreur de races : PAS de faux succès, connexion non marquée active", async () => {
    viderJetons();
    const admin = fauxClient((o) => o.table === "helloasso_connexions" && o.op === "select" ? { data: CONNEXION }
      : o.table === "races" && o.op === "insert" ? { error: { message: "refus" } } : o.table === "races" ? { data: [] } : {});
    const r = await activerConnexion(admin as never, "c1", AUJ, MAINT, fauxHelloAsso());
    assert.equal(r.ok, false);
    assert.ok(!admin.ops.some((o) => o.table === "helloasso_connexions" && o.op === "update"));
  });

  console.log("\nHelloAsso — synchronisation");

  const sync = async (f: typeof fetch) => {
    viderJetons();
    const admin = fauxClient((o) => o.table === "helloasso_connexions" && o.op === "select" ? { data: [CONNEXION] } : o.table === "races" && o.op === "select" ? { data: [] } : o.table === "error_logs" && o.op === "select" ? { data: [] } : {});
    const r = await synchroniserHelloAsso(admin as never, AUJ, MAINT, f);
    return { r, ops: admin.ops };
  };

  await test("synchro réussie : courses ajoutées, derniere_synchro écrite", async () => {
    const { r, ops } = await sync(fauxHelloAsso());
    assert.ok(r.ok);
    assert.equal((ops.find((o) => o.table === "races" && o.op === "insert")?.val as unknown[]).length, 2);
    assert.deepEqual(ops.find((o) => o.table === "helloasso_connexions" && o.op === "update")?.val, { derniere_synchro: MAINT });
  });

  await test("incident passager : rien n'est changé (ni races ni connexion), c'est journalisé", async () => {
    const { ops } = await sync(fauxHelloAsso({ panne: true }));
    assert.ok(!ops.some((o) => o.table === "races"));
    assert.ok(!ops.some((o) => o.table === "helloasso_connexions" && o.op === "update"));
    assert.ok(ops.some((o) => o.table === "error_logs" && o.op === "insert"));
  });

  await test("refus durable (clés retirées) : derniere_erreur écrite, aucune course touchée", async () => {
    const { r, ops } = await sync(fauxHelloAsso({ jeton: 401 }));
    assert.equal(r.ok, false);
    const maj = ops.find((o) => o.table === "helloasso_connexions" && o.op === "update")?.val as { derniere_erreur?: string };
    assert.match(String(maj?.derniere_erreur), /^refus durable/);
    assert.ok(String(maj?.derniere_erreur).length <= 500);
    assert.ok(!ops.some((o) => o.table === "races"));
  });

  await test("table absente : message clair, pas de faux « aucune connexion »", async () => {
    const admin = fauxClient((o) => o.table === "helloasso_connexions" ? { error: { code: "PGRST205", message: "Could not find the table 'public.helloasso_connexions' in the schema cache" } } : { data: [] });
    const r = await listerConnexions(admin as never);
    assert.ok(!r.ok && /049_helloasso_connexions/.test(r.erreur));
    const s = await synchroniserHelloAsso(admin as never, AUJ, MAINT, fauxHelloAsso());
    assert.ok(!s.ok && s.erreur);
  });

  console.log("\nHelloAsso — fiche, textes, migration");

  await test("fiche course : bloc HelloAsso (logo + lien d'inscription) pour une course helloasso:", () => {
    const fiche = code("src/app/courses/[slug]/page.tsx");
    assert.match(fiche, /estSourceHelloAsso\(\(c as \{ source_id\?: unknown \}\)\.source_id\)/);
    assert.match(fiche, /<InscriptionHelloAsso url=\{helloasso\}/);
    assert.match(fiche, /const CHAMPS_032 = "[^"]*,source_id";/);
    const bloc = code("src/components/races/InscriptionHelloAsso.tsx");
    assert.match(bloc, /alt="HelloAsso"/);
    assert.match(bloc, /href=\{url\}/);
    assert.ok(existsSync("public/partenaires/helloasso-logo.svg"), "logo HelloAsso absent");
    const svg = readFileSync("public/partenaires/helloasso-logo.svg", "utf8");
    assert.doesNotMatch(svg, /<script|href=|on[a-z]+=/i);
    assert.match(svg, /viewBox="0 0 279\.1758 60\.1348"/, "le logo n'est plus celui de la charte : revoir RATIO_LOGO_HELLOASSO");
  });

  await test("textes en 5 langues : fiche, formulaire (chaque refus du serveur), politique de confidentialité", () => {
    const refus = ["organisation", "client_id", "client_secret", "contact_email", "autorisation", "cles_refusees", "pas_votre_association",
      "deja_connectee", "captcha_refuse", "trop_de_demandes", "trop_long", "illisible", "indisponible", "defaut"];
    for (const l of ["fr", "en", "de", "es", "pt"] as const) {
      for (const k of refus) assert.ok(HELLOASSO_TEXTES[l].erreurs[k], `${l} : ${k}`);
      assert.match(HELLOASSO_TEXTES[l].autorisation, /contact@pacevo\.fr/, l);
      for (const k of ["helloasso.bouton", "helloasso.mention", "helloasso.note"]) assert.ok(C[l][k], `${l} : ${k}`);
    }
    const legal = readFileSync("src/app/legalI18n.ts", "utf8");
    assert.equal((legal.match(/AES-256/g) ?? []).length, 5, "la phrase sur les clés HelloAsso manque dans une langue");
  });

  await test("migration 049 : RLS sans politique, anon et authenticated révoqués, secret NOT NULL", () => {
    const sql = readFileSync("supabase/migrations/049_helloasso_connexions.sql", "utf8");
    assert.match(sql, /alter table public\.helloasso_connexions enable row level security;/);
    assert.match(sql, /revoke all on table public\.helloasso_connexions from anon, authenticated;/);
    assert.doesNotMatch(sql, /create policy/i);
    assert.match(sql, /client_secret_chiffre text not null/);
  });

  await test("composants client : imports de TYPE seulement des modules HelloAsso serveur", () => {
    for (const f of ["src/components/admin/ConnexionsHelloAsso.tsx", "src/components/races/FormulaireHelloAsso.tsx"]) {
      const s = code(f);
      assert.doesNotMatch(s, /import \{[^}]*\} from "@\/lib\/races\/helloasso(Connexions|Secret)?"/, f);
    }
  });


  console.log("\nHelloAsso — corrections de la double relecture (30/11)");

  await test("cache de jetons : un client ID valide + secret FAUX ne réutilise pas le jeton en cache", async () => {
    viderJetons();
    const f = fauxHelloAsso({ secretAttendu: SECRET });
    const bon = { base: BASES_HELLOASSO.prod, clientId: "abcdef0123456789", clientSecret: SECRET };
    await lireEvenements(bon, "club-test-pacevo", AUJ, f); // met un jeton en cache pour le bon secret
    // Le cache ne sert pas le jeton du bon secret à un autre secret (lecture d'abord : un refus de jeton
    // vide l'entrée du cache, ce qui masquerait un cache indexé sans le secret).
    await assert.rejects(lireEvenements({ ...bon, clientSecret: "secret-faux-mais-bien-forme" }, "club-test-pacevo", AUJ, f));
    viderJetons();
    await lireEvenements(bon, "club-test-pacevo", AUJ, f);
    const r = await verifierCles({ ...bon, clientSecret: "secret-faux-mais-bien-forme" }, "club-test-pacevo", f);
    assert.deepEqual(r, { ok: false, raison: "cles_refusees" });
  });

  await test("verifierCles demande TOUJOURS un jeton frais (jamais le cache)", async () => {
    viderJetons();
    const f = fauxHelloAsso();
    const bon = { base: BASES_HELLOASSO.prod, clientId: "abcdef0123456789", clientSecret: SECRET };
    const avant = compteur.jetons;
    assert.ok((await verifierCles(bon, "club-test-pacevo", f)).ok);
    assert.ok((await verifierCles(bon, "club-test-pacevo", f)).ok);
    assert.equal(compteur.jetons - avant, 2, "deux vérifications = deux jetons demandés");
  });

  await test("route publique : « déjà reliée » répondu APRÈS la vérification des clés (pas d'énumération anonyme)", () => {
    const r = code("src/app/api/courses/helloasso/route.ts");
    const iRefus = r.indexOf("if (!verdict.ok) {");
    const iDejaLu = r.indexOf(".from(TABLE_HELLOASSO)");
    const iDeja = r.indexOf('error: "deja_connectee"');
    assert.ok(iRefus > 0 && iDejaLu > iRefus && iDeja > iDejaLu, "le 409 « deja_connectee » précède la vérification des clés");
  });

  await test("lecture tronquée (pages ou détails au-delà des plafonds) : signalée, et RIEN n'est retiré", async () => {
    viderJetons();
    const bon = { base: BASES_HELLOASSO.prod, clientId: "abcdef0123456789", clientSecret: SECRET };
    const pages = await lireEvenements(bon, "club-test-pacevo", AUJ, fauxHelloAsso({ totalPages: PAGES_MAX + 1 }));
    assert.equal(pages.tronquee, true);
    assert.equal(pages.complete, false);
    const beaucoup = Array.from({ length: DETAILS_MAX + 1 }, (_, i) => ({ ...LISTE, formSlug: `course-${i}` }));
    const details = await lireEvenements(bon, "club-test-pacevo", AUJ, fauxHelloAsso({ formulaires: beaucoup }));
    assert.equal(details.tronquee, true);
    assert.equal(details.evenements.length, DETAILS_MAX);
    assert.equal((await lireEvenements(bon, "club-test-pacevo", AUJ, fauxHelloAsso())).complete, true);
    // appliquerLignes : une course absente de la lecture incomplète reste au calendrier.
    const admin = fauxClient((o) => o.table === "races" && o.op === "select" ? { data: [{ id: "r9", source_id: "helloasso:club-test-pacevo:ancienne:10", date: "2027-05-01" }] } : {});
    const b = await appliquerLignes(admin as never, "club-test-pacevo", lignesHelloAsso(ev(), "club-test-pacevo", MAINT), AUJ, false);
    assert.ok(!admin.ops.some((o) => o.op === "delete"), "une lecture tronquée a retiré une course");
    assert.equal(b.retraitSuspendu, true);
    const admin2 = fauxClient((o) => o.table === "races" && o.op === "select" ? { data: [{ id: "r9", source_id: "helloasso:club-test-pacevo:ancienne:10", date: "2027-05-01" }] } : {});
    await appliquerLignes(admin2 as never, "club-test-pacevo", lignesHelloAsso(ev(), "club-test-pacevo", MAINT), AUJ, true);
    assert.ok(admin2.ops.some((o) => o.op === "delete"), "une lecture complète doit retirer l'événement disparu");
  });

  await test("synchro : un détail en 404 n'écarte pas la connexion ; les autres événements sont publiés, rien n'est retiré", async () => {
    viderJetons();
    const deux = [LISTE, { ...LISTE, formSlug: "course-retiree" }];
    const admin = fauxClient((o) => o.table === "helloasso_connexions" && o.op === "select" ? { data: [CONNEXION] }
      : o.table === "races" && o.op === "select" ? { data: [{ id: "r9", source_id: "helloasso:club-test-pacevo:course-retiree:10", date: "2027-05-01" }] }
      : o.table === "error_logs" && o.op === "select" ? { data: [] } : {});
    const r = await synchroniserHelloAsso(admin as never, AUJ, MAINT, fauxHelloAsso({ formulaires: deux, detail404: ["course-retiree"] }));
    assert.ok(r.ok, JSON.stringify(r.bilans));
    const majConnexion = admin.ops.filter((o) => o.table === "helloasso_connexions" && o.op === "update").map((o) => o.val as Record<string, unknown>);
    assert.ok(majConnexion.every((v) => !("derniere_erreur" in v)), "la connexion a été mise de côté pour un seul détail en 404");
    assert.equal((admin.ops.find((o) => o.table === "races" && o.op === "insert")?.val as unknown[]).length, 2);
    assert.ok(!admin.ops.some((o) => o.table === "races" && o.op === "delete"));
    assert.ok(admin.ops.some((o) => o.table === "error_logs" && o.op === "insert" && /course-retiree/.test(JSON.stringify(o.val))));
  });

  await test("mise à jour d'une course existante : seuls les champs venus de HelloAsso sont réécrits", async () => {
    const admin = fauxClient((o) => o.table === "races" && o.op === "select" ? { data: [{ id: "r1", source_id: "helloasso:club-test-pacevo:trail-test-pacevo:10", date: "2027-04-18" }] } : {});
    await appliquerLignes(admin as never, "club-test-pacevo", lignesHelloAsso(ev(), "club-test-pacevo", MAINT), AUJ, true);
    const maj = admin.ops.find((o) => o.table === "races" && o.op === "update")?.val as Record<string, unknown>;
    assert.ok(maj, "aucune mise à jour");
    for (const k of Object.keys(maj)) assert.ok((CHAMPS_HELLOASSO as readonly string[]).includes(k), `champ réécrit à tort : ${k}`);
    for (const k of ["type", "distance_km", "organization", "elevation_gain_m", "source_id"]) assert.ok(!(k in maj), k);
    assert.equal(maj.date, "2027-04-18");
    assert.equal(maj.registration_url, URL_EV);
  });

  await test("révocation : l'adresse de contact est effacée aussi, et la politique le dit (5 langues)", () => {
    const legal = readFileSync("src/app/legalI18n.ts", "utf8");
    for (const t of ["le secret et l'adresse de contact sont alors effacés", "the secret and the contact address are then erased",
      "Das Secret und die Kontaktadresse werden dann gelöscht", "el secreto y la dirección de contacto se borran",
      "o segredo e o endereço de contacto são então apagados"]) assert.ok(legal.includes(t), t);
  });

  console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
  if (fails.length) { for (const f of fails) console.log("  ✗ " + f); process.exit(1); }
})();
