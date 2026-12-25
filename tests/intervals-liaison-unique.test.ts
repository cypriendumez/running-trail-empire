/**
 * UN COMPTE INTERVALS.ICU NE SERT QU'UN SEUL COMPTE PACEVO, ET L'ÉCRAN DIT LEQUEL EST RELIÉ (24/12/2026).
 *
 * Constaté en production le 24/12/2026 : un compte d'essai Pacevo, créé dans un navigateur déjà
 * connecté à intervals.icu, s'est relié au MÊME compte intervals.icu qu'un compte existant.
 * intervals.icu n'avait demandé qu'un clic, Pacevo n'a jamais dit quel compte venait d'être relié,
 * et rien n'empêchait deux comptes Pacevo sur le même athlète : deux plans dans le même calendrier
 * (deux séances par jour sur la montre), les séances importées deux fois.
 *
 * Ce qui est figé ici :
 *  · au retour d'autorisation, les AUTRES comptes Pacevo reliés au même compte intervals.icu sont
 *    détachés, APRÈS l'écriture réussie du nouveau lien, et chacun reçoit la trace qui le lui dit ;
 *  · on ne révoque pas l'ancien jeton (cela couperait aussi la nouvelle autorisation) ;
 *  · les séances de l'ancien compte quittent le calendrier intervals.icu ;
 *  · le nom du compte relié est lu chez intervals.icu, jamais inventé, jamais mis dans une adresse ;
 *  · la page Synchro montre le compte relié, et dit au compte détaché pourquoi sa montre ne l'est plus.
 *
 *   npx tsx tests/intervals-liaison-unique.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { TYPE_MONTRE_DELIEE, dateDetachement, detacherAutresComptes, faireDeLaPlace, fenetreNettoyage, retirerDansLeDelai, type RetirerSeances } from "../src/lib/intervals/liaisonUnique";
import { lireNomCompte, nomDuCompte } from "../src/lib/intervals/compte";
import { secretOAuth } from "../src/lib/intervals/auth";
import { SY } from "../src/app/dashboard/sync/syncI18n";

const ROOT = join(import.meta.dirname, "..");

let passed = 0;
const fails: string[] = [];
function test(nom: string, fn: () => void) {
  try { fn(); passed++; console.log(`  ✓ ${nom}`); }
  catch (e) { fails.push(`${nom} — ${(e as Error).message.split("\n")[0]}`); console.log(`  ✗ ${nom}`); }
}
async function testA(nom: string, fn: () => Promise<void>) {
  try { await fn(); passed++; console.log(`  ✓ ${nom}`); }
  catch (e) { fails.push(`${nom} — ${(e as Error).message.split("\n")[0]}`); console.log(`  ✗ ${nom}`); }
}

/** Le code sans ses commentaires ni ses imports — sans couper les `://` des adresses. */
const codeSeul = (chemin: string): string =>
  readFileSync(join(ROOT, chemin), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .split("\n")
    .filter((l) => !/^\s*(import\b|\/\/)/.test(l))
    .map((l) => l.replace(/(^|[^:])\/\/.*$/, "$1"))
    .join("\n");

function fichiersSrc(dir = join(ROOT, "src"), out: string[] = []): string[] {
  for (const nom of readdirSync(dir)) {
    const chemin = join(dir, nom);
    if (statSync(chemin).isDirectory()) fichiersSrc(chemin, out);
    else if (/\.tsx?$/.test(nom)) out.push(chemin.slice(ROOT.length + 1));
  }
  return out;
}

// ── Une fausse base, juste assez fidèle : filtres `eq` / `neq`, et une erreur RENDUE, jamais levée. ──
type Profil = { id: string; intervals_athlete_id: string | null; intervals_api_key: string | null };
type Notif = { user_id: string; type: string; title?: string; data?: unknown };
type Base = { profiles: Profil[]; notifications: Notif[] };
type Panne = Partial<Record<`${"profiles" | "notifications"}.${"select" | "update" | "delete" | "insert"}`, string>> & { updateSauf?: string };

function fausseBase(base: Base, pannes: Panne = {}) {
  const gestes: string[] = [];
  const from = (table: "profiles" | "notifications") => {
    let geste: "select" | "update" | "delete" | "insert" = "select";
    let valeurs: Record<string, unknown> = {};
    const filtres: [string, string, unknown][] = [];
    let rendLignes = false;
    const garde = (l: Record<string, unknown>) => filtres.every(([op, col, v]) =>
      op === "eq" ? l[col] === v : op === "in" ? (v as unknown[]).includes(l[col]) : l[col] !== v);
    const executer = () => {
      gestes.push(`${table}.${geste}`);
      const lignes = base[table] as unknown as Record<string, unknown>[];
      const cible = filtres.find(([op, col]) => op === "eq" && (col === "id" || col === "user_id"))?.[2];
      const code = pannes[`${table}.${geste}`];
      if (code && !(geste === "update" && pannes.updateSauf === cible)) return { data: null, error: { code, message: "panne simulée" } };
      if (geste === "select") return { data: lignes.filter(garde).map((l) => ({ ...l })), error: null };
      // Comme PostgREST : sans `.select()` APRÈS l'update, les lignes touchées ne reviennent pas (`data: null`).
      if (geste === "update") { const t = lignes.filter(garde); for (const l of t) Object.assign(l, valeurs); return { data: rendLignes ? t.map((l) => ({ id: l.id })) : null, error: null }; }
      if (geste === "delete") { base[table] = lignes.filter((l) => !garde(l)) as never; return { data: null, error: null }; }
      lignes.push({ ...valeurs });
      return { data: null, error: null };
    };
    const q = {
      select: (_c?: string) => { if (geste !== "select") rendLignes = true; return q; },
      update: (v: Record<string, unknown>) => { geste = "update"; valeurs = v; return q; },
      delete: () => { geste = "delete"; return q; },
      insert: (v: Record<string, unknown>) => { geste = "insert"; valeurs = v; return q; },
      eq: (col: string, v: unknown) => { filtres.push(["eq", col, v]); return q; },
      neq: (col: string, v: unknown) => { filtres.push(["neq", col, v]); return q; },
      in: (col: string, v: unknown[]) => { filtres.push(["in", col, v]); return q; },
      then: (ok: (r: unknown) => unknown) => Promise.resolve(executer()).then(ok),
    };
    return q;
  };
  return { client: { from } as never, gestes };
}

const deuxComptes = (): Base => ({
  profiles: [
    { id: "ancien", intervals_athlete_id: "i123", intervals_api_key: "oauth:jeton-ancien-0000000" },
    { id: "nouveau", intervals_athlete_id: "i123", intervals_api_key: "oauth:jeton-nouveau-000000" },
    { id: "voisin", intervals_athlete_id: "i999", intervals_api_key: "oauth:jeton-voisin-0000000" },
    { id: "sans-montre", intervals_athlete_id: null, intervals_api_key: null },
  ],
  notifications: [{ user_id: "voisin", type: TYPE_MONTRE_DELIEE, data: { cause: "autre_compte", le: "2026-12-01T10:00:00.000Z" } }],
});

const CALLBACK = "src/app/api/intervals/oauth/callback/route.ts";
const CREDENTIALS = "src/app/api/intervals/credentials/route.ts";
const PAGE = "src/app/dashboard/sync/page.tsx";
const LG = ["fr", "en", "de", "es", "pt"] as const;

void (async () => {

// ─────────────────────────────────────────────────────────────────────────────
console.log("\n🔗 LE DERNIER RELIÉ L'EMPORTE — les autres comptes Pacevo sont détachés et prévenus\n");
// ─────────────────────────────────────────────────────────────────────────────

await testA("l'autre compte relié au même compte intervals.icu est détaché ; ni le nouveau, ni un voisin ne bougent", async () => {
  const base = deuxComptes();
  const { client } = fausseBase(base);
  const r = await detacherAutresComptes(client, { athleteId: "i123", userId: "nouveau", maintenant: new Date("2026-12-24T16:00:00.000Z") });
  assert.deepEqual(r, { detaches: ["ancien"], echecs: [] });
  const p = (id: string) => base.profiles.find((x) => x.id === id)!;
  assert.deepEqual([p("ancien").intervals_athlete_id, p("ancien").intervals_api_key], [null, null], "l'ancien compte garde son lien ou son jeton");
  assert.equal(p("nouveau").intervals_athlete_id, "i123", "le compte qui vient de se relier a été détaché lui aussi");
  assert.equal(p("nouveau").intervals_api_key, "oauth:jeton-nouveau-000000");
  assert.deepEqual([p("voisin").intervals_athlete_id, p("voisin").intervals_api_key], ["i999", "oauth:jeton-voisin-0000000"], "un compte relié à un AUTRE athlète a été touché");
});

await testA("le compte détaché reçoit UNE trace, avec la cause et la date, et celle d'un voisin n'est pas effacée", async () => {
  const base = deuxComptes();
  base.notifications.push({ user_id: "ancien", type: TYPE_MONTRE_DELIEE, data: { cause: "autre_compte", le: "2026-11-01T08:00:00.000Z" } });
  base.notifications.push({ user_id: "ancien", type: "user_settings", data: { langue: "fr" } });
  const { client } = fausseBase(base);
  await detacherAutresComptes(client, { athleteId: "i123", userId: "nouveau", maintenant: new Date("2026-12-24T16:00:00.000Z") });
  const traces = base.notifications.filter((n) => n.user_id === "ancien" && n.type === TYPE_MONTRE_DELIEE);
  assert.equal(traces.length, 1, "l'ancienne trace devait partir, et une seule nouvelle arriver");
  assert.deepEqual(traces[0].data, { cause: "autre_compte", le: "2026-12-24T16:00:00.000Z" });
  assert.ok(traces[0].title, "la colonne `title` est obligatoire en base : sans elle l'insertion est refusée");
  assert.equal(dateDetachement(traces[0]), "2026-12-24T16:00:00.000Z", "la trace écrite n'est pas celle que l'écran sait lire");
  assert.equal(base.notifications.filter((n) => n.user_id === "ancien" && n.type === "user_settings").length, 1, "les réglages du compte détaché ont été effacés");
  assert.equal(base.notifications.filter((n) => n.user_id === "voisin").length, 1, "la trace d'un autre compte a été effacée");
  assert.equal(base.notifications.filter((n) => n.user_id === "nouveau").length, 0, "le compte qui se relie n'a pas à être prévenu");
});

await testA("personne d'autre sur ce compte intervals.icu : une lecture, aucune écriture", async () => {
  const base = deuxComptes();
  const { client, gestes } = fausseBase(base);
  const r = await detacherAutresComptes(client, { athleteId: "i999", userId: "voisin" });
  assert.deepEqual(r, { detaches: [], echecs: [] });
  assert.deepEqual(gestes, ["profiles.select"]);
});

await testA("sans identifiant d'athlète, aucune requête ne part", async () => {
  const { client, gestes } = fausseBase(deuxComptes());
  assert.deepEqual(await detacherAutresComptes(client, { athleteId: "", userId: "nouveau" }), { detaches: [], echecs: [] });
  assert.deepEqual(await detacherAutresComptes(client, { athleteId: "i123", userId: "" }), { detaches: [], echecs: [] });
  assert.deepEqual(gestes, [], "un filtre vide aurait pu viser tous les profils sans montre");
});

await testA("une lecture en panne est RENDUE, et rien n'est détaché à l'aveugle", async () => {
  const base = deuxComptes();
  const { client, gestes } = fausseBase(base, { "profiles.select": "57014" });
  const r = await detacherAutresComptes(client, { athleteId: "i123", userId: "nouveau" });
  assert.deepEqual(r.detaches, []);
  assert.deepEqual(r.echecs, ["lecture des autres comptes : 57014"]);
  assert.deepEqual(gestes, ["profiles.select"]);
  assert.equal(base.profiles[0].intervals_athlete_id, "i123");
});

await testA("un détachement refusé n'est pas annoncé comme fait, et le compte ne reçoit pas de trace", async () => {
  const base = deuxComptes();
  base.profiles.push({ id: "troisieme", intervals_athlete_id: "i123", intervals_api_key: "oauth:jeton-troisieme-00" });
  const { client } = fausseBase(base, { "profiles.update": "42501", updateSauf: "troisieme" });
  const r = await detacherAutresComptes(client, { athleteId: "i123", userId: "nouveau" });
  assert.deepEqual(r.detaches, ["troisieme"], "le refus sur un compte ne doit pas arrêter les suivants, ni compter comme fait");
  assert.deepEqual(r.echecs, ["détachement : 42501"]);
  assert.deepEqual(base.notifications.filter((n) => n.type === TYPE_MONTRE_DELIEE).map((n) => n.user_id).sort(), ["troisieme", "voisin"], "une trace « montre déliée » a été laissée à un compte toujours relié");
});

await testA("un compte dont le lien est parti ailleurs entre la lecture et l'écriture n'est ni détaché ni prévenu", async () => {
  const base = deuxComptes();
  const { client } = fausseBase(base);
  // La lecture voit « ancien » sur i123 ; avant l'écriture, il se relie à un autre athlète.
  const vrai = (client as unknown as { from: (t: string) => { then: (ok: (r: unknown) => unknown) => Promise<unknown> } }).from;
  let premiere = true;
  const piege = { from: (t: string) => {
    const q = vrai(t);
    if (t === "profiles" && premiere) {
      premiere = false;
      const alors = q.then.bind(q);
      q.then = (ok) => alors((res) => { base.profiles[0].intervals_athlete_id = "i555"; return ok(res); });
    }
    return q;
  } } as never;
  const r = await detacherAutresComptes(piege, { athleteId: "i123", userId: "nouveau" });
  assert.deepEqual(r, { detaches: [], echecs: [] }, "un update qui n'a touché aucune ligne a été compté comme un détachement");
  assert.equal(base.profiles[0].intervals_athlete_id, "i555", "le nouveau lien de ce compte a été effacé");
  assert.equal(base.notifications.filter((n) => n.user_id === "ancien").length, 0, "« ta montre est déliée » annoncé à un compte toujours relié");
});

await testA("la trace qui ne s'écrit pas est signalée, sans annuler le détachement", async () => {
  const base = deuxComptes();
  const { client } = fausseBase(base, { "notifications.insert": "23502" });
  const r = await detacherAutresComptes(client, { athleteId: "i123", userId: "nouveau" });
  assert.deepEqual(r.detaches, ["ancien"]);
  assert.deepEqual(r.echecs, ["trace au compte détaché : 23502"]);
});

test("l'écran ne lit qu'une trace bien formée", () => {
  assert.equal(dateDetachement({ data: { cause: "autre_compte", le: "2026-12-24T16:00:00.000Z" } }), "2026-12-24T16:00:00.000Z");
  assert.equal(dateDetachement({ data: { cause: "autre_compte", le: "hier" } }), null, "une date illisible s'afficherait « Invalid Date »");
  assert.equal(dateDetachement({ data: { cause: "autre", le: "2026-12-24T16:00:00.000Z" } }), null);
  assert.equal(dateDetachement({ data: { le: "2026-12-24T16:00:00.000Z" } }), null);
  assert.equal(dateDetachement({ data: null }), null);
  assert.equal(dateDetachement(null), null);
});

await testA("une ancienne saisie en majuscule est détachée elle aussi, par la valeur réellement lue", async () => {
  const base = deuxComptes();
  base.profiles[0].intervals_athlete_id = "I123";
  const { client } = fausseBase(base);
  const r = await detacherAutresComptes(client, { athleteId: "i123", userId: "nouveau" });
  assert.deepEqual(r, { detaches: ["ancien"], echecs: [] }, "un profil saisi « I123 » resterait relié au même compte que « i123 »");
  assert.equal(base.profiles[0].intervals_athlete_id, null);
});

test("la période nettoyée va de la veille à 60 jours, dans le bon sens", () => {
  assert.deepEqual(fenetreNettoyage(new Date("2026-12-24T23:30:00.000Z")), { oldest: "2026-12-23", newest: "2027-02-22" });
  const f = fenetreNettoyage(new Date("2027-03-01T00:10:00.000Z"));
  assert.deepEqual(f, { oldest: "2027-02-28", newest: "2027-04-30" });
  assert.ok(f.oldest < f.newest, "fenêtre inversée : intervals.icu ne rendrait aucune séance, sans erreur");
});

await testA("après la liaison : l'ancien compte est détaché, puis SES séances quittent le calendrier avec le NOUVEAU jeton", async () => {
  const base = deuxComptes();
  const { client } = fausseBase(base);
  const appels: Parameters<RetirerSeances>[0][] = [];
  const retirer: RetirerSeances = async (o) => { appels.push(o); return { ok: true, supprimees: 7 }; };
  const r = await faireDeLaPlace(client, { athleteId: "i123", userId: "nouveau", apiKey: "oauth:jeton-nouveau-000000", maintenant: new Date("2026-12-24T16:00:00.000Z") }, retirer);
  assert.deepEqual(r, { deplace: true, journal: [] });
  assert.deepEqual(appels, [{ athleteId: "i123", apiKey: "oauth:jeton-nouveau-000000", userId: "ancien", oldest: "2026-12-23", newest: "2027-02-22" }],
    "le retrait doit viser les séances de l'ANCIEN compte, avec le jeton du nouveau");
  assert.equal(base.profiles[0].intervals_athlete_id, null);
});

await testA("personne à détacher : rien n'est retiré du calendrier, et le retour ne parle pas de déplacement", async () => {
  const { client } = fausseBase(deuxComptes());
  let appels = 0;
  const r = await faireDeLaPlace(client, { athleteId: "i999", userId: "voisin", apiKey: "oauth:jeton-voisin-0000000" }, async () => { appels++; return { ok: true, supprimees: 0 }; });
  assert.deepEqual(r, { deplace: false, journal: [] });
  assert.equal(appels, 0, "les séances du compte qui se relie seul auraient été retirées");
});

await testA("un retrait refusé, ou qui lève, laisse une ligne au journal sans annuler la liaison", async () => {
  for (const retirer of [
    (async () => ({ ok: false, supprimees: 2, error: "HTTP 403", status: 403 })) as RetirerSeances,
    (async () => { throw new TypeError("réseau coupé"); }) as RetirerSeances,
  ]) {
    const { client } = fausseBase(deuxComptes());
    const r = await faireDeLaPlace(client, { athleteId: "i123", userId: "nouveau", apiKey: "oauth:jeton-nouveau-000000" }, retirer);
    assert.equal(r.deplace, true);
    assert.equal(r.journal.length, 1, "un calendrier non nettoyé doit laisser une ligne au journal");
    assert.match(r.journal[0].message, /^séances de l'ancien compte restées au calendrier intervals\.icu \((HTTP 403|TypeError)\)$/);
    assert.ok(!/ancien|nouveau|jeton/.test(JSON.stringify(r.journal[0].meta)), "un identifiant de compte ou un jeton part au journal");
  }
});

await testA("un intervals.icu muet ne suspend ni la liaison ni la déconnexion : le retrait est borné", async () => {
  // Une réponse TARDIVE plutôt qu'une promesse jamais tenue : sans la borne, le test lirait ce succès
  // tardif et rougirait (une promesse jamais tenue arrêterait le fichier sans rien faire échouer).
  const jamais: RetirerSeances = () => new Promise((r) => setTimeout(() => r({ ok: true, supprimees: 9 }), 400));
  const o = { athleteId: "i123", apiKey: "oauth:jeton-nouveau-000000", userId: "ancien", oldest: "2026-12-23", newest: "2027-02-22" };
  const debut = Date.now();
  assert.deepEqual(await retirerDansLeDelai(jamais, o, 30), { ok: false, supprimees: 0, error: "délai dépassé", status: null });
  assert.ok(Date.now() - debut < 300, "le retrait attend la réponse tardive au lieu de s'arrêter au délai");
  // À temps, la réponse passe telle quelle.
  assert.deepEqual(await retirerDansLeDelai(async () => ({ ok: true, supprimees: 3 }), o, 30), { ok: true, supprimees: 3 });
  // Dans l'enchaînement complet : la liaison se termine, et la ligne part au journal.
  const { client } = fausseBase(deuxComptes());
  const r = await faireDeLaPlace(client, { athleteId: "i123", userId: "nouveau", apiKey: "oauth:jeton-nouveau-000000", delaiMs: 30 }, jamais);
  assert.equal(r.deplace, true);
  assert.deepEqual(r.journal.map((l) => l.message), ["séances de l'ancien compte restées au calendrier intervals.icu (délai dépassé)"]);
});

await testA("un détachement incomplet est rendu pour le journal, sans identifiant de compte", async () => {
  const { client } = fausseBase(deuxComptes(), { "profiles.update": "42501" });
  let appels = 0;
  const r = await faireDeLaPlace(client, { athleteId: "i123", userId: "nouveau", apiKey: "oauth:jeton-nouveau-000000" }, async () => { appels++; return { ok: true, supprimees: 0 }; });
  assert.deepEqual(r, { deplace: false, journal: [{ message: "compte intervals.icu partagé : détachement incomplet (détachement : 42501)", meta: { detaches: 0, echecs: 1 } }] });
  assert.equal(appels, 0, "les séances d'un compte resté relié ne doivent pas être retirées");
});

// ─────────────────────────────────────────────────────────────────────────────
console.log("\n↩️  LE RETOUR D'AUTORISATION — l'ordre, et ce qui ne doit pas s'y trouver\n");
// ─────────────────────────────────────────────────────────────────────────────

test("le retour fait de la place APRÈS l'écriture réussie du nouveau lien, sans condition, avec le client de service", () => {
  const code = codeSeul(CALLBACK);
  const ecrit = code.search(/\.update\(\{ intervals_athlete_id: r\.athleteId/);
  const refus = code.indexOf('return sortie("erreur");', ecrit);
  // En début d'instruction, à deux espaces : pas dans un `if`, pas derrière un `?`.
  const place = code.search(/\n  const place = await faireDeLaPlace\(createAdminClient\(\), \{ athleteId: r\.athleteId, userId: user\.id, apiKey: secretOAuth\(r\.jeton\) \}, retirerSeancesCoachDesJours\);\n/);
  assert.ok(ecrit >= 0 && refus > ecrit, "l'écriture du lien ou sa sortie en erreur est introuvable");
  assert.ok(place >= 0, "le retour d'autorisation ne détache plus les autres comptes Pacevo du même compte intervals.icu, ou seulement sous condition");
  assert.ok(place > refus, "détachement AVANT l'écriture : un échec laisserait l'ancien compte sans montre et le nouveau sans lien");
  assert.match(code, /\n  for \(const l of place\.journal\) await journaliser\(user\.id, l\.message, l\.meta\);\n/, "ce qui n'a pas pu se faire doit aller au journal");
});

test("l'ancien jeton n'est pas révoqué : cela couperait aussi l'autorisation qui vient d'être donnée", () => {
  assert.ok(!/revoquer\s*\(/.test(codeSeul(CALLBACK)), "`disconnect-app` coupe l'application pour l'athlète entier");
  assert.ok(!/revoquer/.test(codeSeul("src/lib/intervals/liaisonUnique.ts")));
});

test("les causes d'échec ne portent jamais l'identifiant d'un compte", () => {
  const lib = codeSeul("src/lib/intervals/liaisonUnique.ts");
  const causes = [...lib.matchAll(/r\.echecs\.push\(`([^`]*)`\)/g)].map((m) => m[1]);
  assert.ok(causes.length >= 5, "les causes d'échec ne sont plus trouvées : le test ne vise plus rien");
  for (const c of causes) assert.ok(!/\$\{(autre|lu|p\.userId|p\.athleteId)\}/.test(c), `identifiant dans une cause d'échec : ${c}`);
});

test("l'adresse de retour ne porte qu'un drapeau : ni nom, ni identifiant", () => {
  const code = codeSeul(CALLBACK);
  const poses = [...code.matchAll(/page\.searchParams\.set\(\s*"([^"]+)"\s*,\s*([^)]+)\)/g)].map((m) => `${m[1]}=${m[2].trim()}`);
  assert.deepEqual(poses.sort(), ['deplace="1"', 'depuis="inscription"', "intervals=statut", "manque=manque", "marque=lu.marque"], `paramètre inattendu dans l'adresse de retour : ${poses}`);
  assert.match(code, /return r\.manquantes\.length \? sortie\("partiel", codeManquantes\(r\.manquantes\), place\.deplace\) : sortie\("ok", undefined, place\.deplace\);/);
});

test("se relier efface sa propre trace de détachement, et l'erreur est lue", () => {
  const code = codeSeul(CALLBACK);
  assert.match(code, /const \{ error: eTrace \} = await supabase\.from\("notifications"\)\.delete\(\)\.eq\("user_id", user\.id\)\.eq\("type", TYPE_MONTRE_DELIEE\);\s*if \(eTrace\) await journaliser\(/);
});

test("le retour d'autorisation reste le SEUL endroit qui écrit un compte intervals.icu dans un profil", () => {
  // La règle « un compte intervals.icu, un compte Pacevo » ne tient que là où le lien s'écrit.
  const autres = fichiersSrc()
    .filter((f) => f !== CALLBACK && f !== "src/lib/intervals/identifiants.ts")
    // Une ÉCRITURE (`update`, `insert`, `upsert`) d'une valeur autre que `null` : pas une déclaration de type.
    .filter((f) => /\.(update|insert|upsert)\(\s*\{[^}]*intervals_athlete_id:(?!\s*null\b)/.test(codeSeul(f)));
  assert.deepEqual(autres, [], `un autre fichier relie un compte intervals.icu sans passer par la règle : ${autres.join(", ")}`);
});

test("délier sa montre retire ses séances du calendrier : après l'effacement, avant la révocation", () => {
  // Sans cela, quelqu'un relié par mégarde au compte d'un autre et qui se délie y laisse son plan.
  const code = codeSeul(CREDENTIALS);
  const supprime = code.indexOf("export async function DELETE()");
  const efface = code.indexOf(".update({ intervals_athlete_id: null, intervals_api_key: null })", supprime);
  const refus = code.indexOf("{ status: 500 }", efface);
  const retire = code.search(/\n  const relie = identifiantsDe\(profile\);\n  if \(relie\) \{\n    const m = await retirerDansLeDelai\(retirerSeancesCoachDesJours, \{ athleteId: relie\.athleteId, apiKey: relie\.apiKey, userId: user\.id, \.\.\.fenetreNettoyage\(\) \}\);\n    if \(!m\.ok\) await journaliserEchec\(/);
  const revoque = code.indexOf("await revoquer(", supprime);
  assert.ok(supprime >= 0 && efface > supprime && refus > efface && revoque > 0, "la suppression des identifiants ne se retrouve plus");
  assert.ok(retire >= 0, "délier sa montre laisse de nouveau les séances du coach au calendrier intervals.icu");
  assert.ok(refus < retire, "des séances seraient retirées alors que l'effacement a échoué");
  assert.ok(retire < revoque, "retrait APRÈS la révocation : le jeton ne vaut plus rien, rien ne part");
});

// ─────────────────────────────────────────────────────────────────────────────
console.log("\n🪪 QUEL COMPTE EST RELIÉ — le nom vient d'intervals.icu, ou il manque\n");
// ─────────────────────────────────────────────────────────────────────────────

test("le nom du compte : rogné, borné, jamais inventé", () => {
  assert.equal(nomDuCompte({ name: "  Camille   Durand " }), "Camille Durand");
  assert.equal(nomDuCompte({ firstname: "Camille", lastname: "Durand" }), "Camille Durand");
  assert.equal(nomDuCompte({ name: "", firstname: "Camille" }), "Camille");
  assert.equal(nomDuCompte({ name: "x".repeat(200) })?.length, 80);
  for (const vide of [null, undefined, "Camille", 42, {}, { name: 42 }, { name: "   " }]) assert.equal(nomDuCompte(vide), null, `nom inventé pour ${JSON.stringify(vide)}`);
});

await testA("le nom est lu sur la fiche de l'athlète, avec son propre jeton", async () => {
  const vus: { url: string; auth: string | null }[] = [];
  const f = async (url: string, init?: RequestInit) => {
    vus.push({ url, auth: new Headers(init?.headers).get("authorization") });
    return new Response(JSON.stringify({ id: "i123", name: "Camille Durand" }), { status: 200 });
  };
  assert.equal(await lireNomCompte({ athleteId: "i123", apiKey: secretOAuth("d842c1fc25f241e5ae440d09756448a9") }, f), "Camille Durand");
  assert.deepEqual(vus, [{ url: "https://intervals.icu/api/v1/athlete/i123", auth: "Bearer d842c1fc25f241e5ae440d09756448a9" }]);
});

await testA("refus, panne ou réponse illisible : pas de nom, et jamais d'exception", async () => {
  const ids = { athleteId: "i123", apiKey: secretOAuth("d842c1fc25f241e5ae440d09756448a9") };
  // Le corps d'un refus peut porter un champ `name` : ce n'est pas le nom d'un compte.
  assert.equal(await lireNomCompte(ids, async () => new Response(JSON.stringify({ name: "Unauthorized" }), { status: 401 })), null);
  assert.equal(await lireNomCompte(ids, async () => new Response("<html>", { status: 200 })), null);
  assert.equal(await lireNomCompte(ids, async () => new Response(JSON.stringify({ id: "i123" }), { status: 200 })), null);
  assert.equal(await lireNomCompte(ids, async () => { throw new Error("réseau coupé"); }), null);
});

test("la route des identifiants rend le nom du compte relié, et la date d'un détachement seulement quand rien n'est relié", () => {
  const code = codeSeul(CREDENTIALS);
  assert.match(code, /const ids = identifiantsDe\(profile\);/);
  assert.match(code, /const compte = ids \? await lireNomCompte\(ids\) : null;/, "le nom serait demandé sans identifiants, ou plus du tout");
  assert.match(code, /let detacheeLe: string \| null = null;\s*if \(!ids\) \{\s*const \{ data: trace, error: eTrace \} = await supabase\.from\("notifications"\)\.select\("data"\)\s*\.eq\("user_id", user\.id\)\.eq\("type", TYPE_MONTRE_DELIEE\)/,
    "la trace doit se lire avec la session du coureur, pour son propre compte, et seulement quand sa montre n'est pas reliée");
  assert.match(code, /if \(eTrace\) await journaliserEchecUneFois\([^;]*\);\s*else detacheeLe = dateDetachement\(trace\);/, "une lecture ratée de la trace doit aller au journal");
  assert.match(code, /hasCredentials: identifiantsDe\(profile\) !== null,\s*compte,\s*detacheeLe,/);
});

// ─────────────────────────────────────────────────────────────────────────────
console.log("\n🖥️  LA PAGE SYNCHRO — le compte relié se voit, le détachement s'explique\n");
// ─────────────────────────────────────────────────────────────────────────────

test("le compte relié est montré au retour (bandeau ou carte) et dans l'onglet Configuration", () => {
  const code = codeSeul(PAGE);
  assert.equal((code.match(/<CompteRelie /g) ?? []).length, 3, "le compte relié doit se voir au retour avec la carte, au retour avec le bandeau, et dans Configuration");
  const bloc = code.search(/\{retourOAuth\?\.statut === "ok" && montreARelier && existingCreds\?\.athleteId && \(\s*<div role="status"[^>]*>\s*<CompteRelie nom=\{existingCreds\.compte \?\? null\} id=\{existingCreds\.athleteId\} textes=\{textesCompte\} \/>/);
  assert.ok(bloc >= 0, "quand la carte « relier ta montre » remplace le bandeau de retour, plus rien ne dit quel compte est relié");
  // AVANT la carte : elle envoie relier la montre chez intervals.icu, autant savoir d'abord sur quel compte.
  assert.ok(bloc < code.indexOf("{carteMontre && <CarteRelierMontre"), "le compte relié est sous la carte : on part relier sa montre sans l'avoir lu");
  assert.match(code, /\{\(retourOAuth\.statut === "ok" \|\| retourOAuth\.statut === "partiel"\) && existingCreds\?\.athleteId && \(\s*<CompteRelie className="mt-1\.5" nom=\{existingCreds\.compte \?\? null\}/);
  // L'aide cite l'onglet et le bouton par leur libellé AFFICHÉ, dans chaque langue.
  assert.match(code, /const textesCompte = \{ relie: d\["cpt\.relie"\], pasMoi: d\["cpt\.pasMoi"\], pasMoiAide: fillY\(d\["cpt\.pasMoiAide"\], \{ onglet: d\["tab\.setup"\], bouton: d\["disconnect"\] \}\) \};/,
    "l'aide nommerait de nouveau l'onglet à sa façon (« Configuration tab » alors qu'il s'appelle « Setup »)");
});

test("le nom affiché n'est jamais supposé : une chaîne reçue, ou l'identifiant seul", () => {
  const code = codeSeul(PAGE);
  assert.match(code, /compte: typeof d\.compte === "string" && d\.compte \? d\.compte : null,/);
  assert.match(code, /detacheeLe: typeof d\.detacheeLe === "string" && !Number\.isNaN\(Date\.parse\(d\.detacheeLe\)\) \? d\.detacheeLe : null,/);
  const carte = codeSeul("src/components/intervals/CompteRelie.tsx");
  assert.match(carte, /\{nom \? <><strong className="font-semibold">\{nom\}<\/strong> <span className="font-mono">\(\{id\}\)<\/span><\/> : <span className="font-mono font-semibold">\{id\}<\/span>\}/, "sans nom, l'identifiant seul doit s'afficher");
  assert.match(carte, /<button type="button" aria-expanded=\{aide\} aria-controls=\{`\$\{cid\}-aide`\}/, "« Ce n'est pas ton compte ? » doit être un vrai bouton, annoncé ouvert ou fermé");
  assert.match(carte, /<p id=\{`\$\{cid\}-aide`\} hidden=\{!aide\}/);
});

test("le compte déplacé et le compte détaché sont prévenus à l'écran", () => {
  const code = codeSeul(PAGE);
  assert.match(code, /deplace: p\.get\("deplace"\) === "1"/);
  assert.equal((code.match(/retourOAuth\.deplace && <p className="mt-1\.5 max-w-prose">\{d\["ret\.deplace"\]\}<\/p>|retourOAuth\.deplace && \(\s*<p className="mt-1\.5 max-w-prose">\{d\["ret\.deplace"\]\}<\/p>/g) ?? []).length, 2, "le déplacement doit se dire avec le bandeau comme avec la carte");
  // UN seul avis pour le compte détaché, et il ne voisine plus avec « pas encore reliée » (les deux se contredisaient).
  // 25/12/2026 : il se lit DANS la carte d'autorisation, au-dessus du bouton qu'il désigne (« tu peux le relier de
  // nouveau ici »). La carte ne s'affiche que si rien n'est relié (`aAutoriser`), Polar en direct compris.
  assert.match(code, /\{aAutoriser && \(\s*<CarteAutoriser [^>]*>[\s\S]{0,900}\{avisLiaison\}\s*<\/CarteAutoriser>/, "l'avis de détachement a quitté la carte d'autorisation");
  assert.match(code, /const avisLiaison = \(\s*<>\s*(?:\{\s*\}\s*)?\{existingCreds\?\.detacheeLe && \(\s*<p role="status"[^>]*>\{fillY\(d\["det\.autre"\], \{ date: new Date\(existingCreds\.detacheeLe\)\.toLocaleDateString\(lang, \{ day: "numeric", month: "long" \}\) \}\)\}<\/p>\s*\)\}/,
    "le compte détaché ne sait plus pourquoi sa montre n'est plus reliée");
  assert.ok(!/nc\.(title|desc)/.test(code), "« pas encore reliée » est revenu à côté de l'avis de détachement");
  const carte = codeSeul("src/components/intervals/CarteAutoriser.tsx");
  assert.ok(carte.indexOf("{children}") > 0 && carte.indexOf("{children}") < carte.indexOf("{bouton ? ("), "l'avis de détachement passerait sous le bouton, ou disparaîtrait quand la liaison est indisponible");
  assert.equal((code.match(/d\["det\.autre"\]/g) ?? []).length, 1, "l'avis de détachement s'affiche deux fois");
  assert.match(code, /setExistingCreds\(null\);\s*setRetourOAuth\(null\);/, "le bandeau « montre autorisée » survivrait à la déconnexion");
});

test("les cinq textes existent dans les cinq langues, et le détachement porte sa date", () => {
  for (const l of LG) {
    for (const k of ["cpt.relie", "cpt.pasMoi", "cpt.pasMoiAide", "ret.deplace", "det.autre"]) {
      assert.ok(typeof SY[l][k] === "string" && SY[l][k].length > 8, `${l} : texte « ${k} » manquant`);
      if (l !== "fr") assert.notEqual(SY[l][k], SY.fr[k], `${l} : « ${k} » est resté en français`);
    }
    assert.ok(SY[l]["det.autre"].includes("{date}"), `${l} : l'avis de détachement ne dit plus quand`);
    assert.ok(!/\{(?!date\})\w+\}/.test(SY[l]["det.autre"] + SY[l]["ret.deplace"]), `${l} : une variable non remplacée s'afficherait telle quelle`);
    // L'aide reçoit le libellé de l'onglet et celui du bouton : elle ne les écrit pas elle-même.
    const aide = SY[l]["cpt.pasMoiAide"];
    assert.deepEqual([...aide.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort(), ["bouton", "onglet"], `${l} : l'aide doit recevoir {onglet} et {bouton}, rien d'autre`);
    assert.ok(!aide.includes(SY[l]["tab.setup"]) && !/Configuration|Konfiguration|Configuración|Configuração/.test(aide), `${l} : l'aide écrit le nom de l'onglet en dur`);
    // Une cause que Pacevo ne connaît pas ne s'affirme pas : la phrase commence par une condition.
    assert.match(aide, /^(Si |If |Wenn |Se )/, `${l} : l'aide affirme que le navigateur était déjà connecté`);
    // « Déconnecter » fait disparaître l'aide : la déconnexion chez intervals.icu se lit donc AVANT. Sinon la
    // personne clique « Autoriser Pacevo » encore connectée, et se relie au même mauvais compte.
    assert.ok(aide.includes("intervals.icu") && aide.lastIndexOf("intervals.icu") < aide.indexOf("{onglet}"), `${l} : l'aide envoie à « Déconnecter » avant de faire quitter intervals.icu`);
    assert.ok(/intervals\.icu/.test(SY[l]["cpt.relie"]) && /Pacevo/.test(SY[l]["ret.deplace"]), `${l} : le texte ne nomme plus les deux services`);
    // 25/12/2026 : le bouton porte son nom, ce n'est plus une corbeille sans texte.
    assert.ok(!/corbeille|\bbin\b|Papierkorb|papelera|caixote/i.test(aide), `${l} : l'aide envoie à une corbeille qui n'existe plus`);
  }
  assert.ok(/\u00a0:$/.test(SY.fr["cpt.relie"]) && /\u00a0\?$/.test(SY.fr["cpt.pasMoi"]), "fr : espace insécable avant « : » et « ? »");
});

// ─────────────────────────────────────────────────────────────────────────────
console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
if (fails.length) { for (const f of fails) console.log(`   · ${f}`); process.exit(1); }
})();
