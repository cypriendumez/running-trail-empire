/**
 * CRASH TEST DU 16/12/2026 — profil, ligues, partage et page contact.
 *
 * Chaque bloc fige un défaut trouvé en relisant le code (aucune donnée de coureur lue) :
 *  · Profil : année et mois lus sur l'horloge UTC du serveur, série « N jours de suite » à zéro
 *    tant qu'on n'a pas couru le matin, objectifs « km par semaine / mois » à 0 % à vie,
 *    lecture des séances sans `error` (une panne s'affichait « 0 km »), étiquettes du formulaire
 *    toutes reliées au même champ.
 *  · Ligues : ex aequo classés au hasard (1er et 2e pour le même score), semaine du calcul de
 *    nuit prise en UTC alors que les actions sont rangées au jour de Paris.
 *  · Partage : invitation « introuvable » sur une simple panne, phrase trouée sans prénom,
 *    appariement des contacts sans limite par heure (annuaire par paquets de cent).
 *  · Contact : nom de l'éditeur écrit en dur (hors de la source unique), objet du mail en français
 *    dans les cinq langues.
 *
 *   npx tsx tests/profil-ligues-partage.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { execSync } from "node:child_process";
import { statsDuProfil, serieDeJours, avancementObjectifs, premierJourALire, bornesDuJour, statsInconnues, compteur } from "../src/lib/profile/statsProfil";
import { membreAnonyme } from "../src/lib/social/visibilite";
import { classer, semaineDuCalcul, cibleDeLaSemaine, palierDuScore, scoresEnDirect, SEUILS_PALIER, PALIERS } from "../src/lib/leagues/engine";
import { rangOrdinal } from "../src/components/gamification/LeaguesHub";
import { LX } from "../src/components/gamification/leaguesI18n";
import { champsConsentement } from "../src/lib/auth/consentement";
import type { SupabaseClient } from "@supabase/supabase-js";
import { AMI_I18N, textesInvitation } from "../src/app/amis/[id]/amiI18n";

let passed = 0; const fails: string[] = [];
const asynchrones: Promise<void>[] = [];
function testAsync(nom: string, fn: () => Promise<void>) {
  asynchrones.push(fn().then(() => { passed++; console.log(`  OK ${nom}`); }, (e) => { fails.push(`${nom} — ${(e as Error).message}`); console.log(`  ✗ ${nom}`); }));
}
/** Une fausse base : chaque requête rend les lignes de sa table (ou une erreur pour `panne`). */
function fausseBase(tables: Record<string, unknown[]>, panne?: string): SupabaseClient {
  return { from(t: string) {
    const q: unknown = new Proxy({}, { get(_, k) {
      if (k === "then") return (ok: (v: unknown) => void) => ok(panne === t ? { data: null, error: { message: "panne" } } : { data: tables[t] ?? [], error: null });
      return () => q;
    } });
    return q;
  // L'accord santé de chacun est en vigueur : son absence se teste dans `ligues.test.ts`.
  }, auth: { admin: { getUserById: async () => ({ data: { user: { app_metadata: champsConsentement("ecran") } }, error: null }) } } } as unknown as SupabaseClient;
}
function test(nom: string, fn: () => void) {
  try { fn(); passed++; console.log(`  OK ${nom}`); }
  catch (e) { fails.push(`${nom} — ${(e as Error).message}`); console.log(`  ✗ ${nom}`); }
}
/** Le code sans ses commentaires (sans couper `://`). */
const code = (f: string) => readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "")
  .split("\n").map((l) => l.replace(/(^|[^:])\/\/.*$/, "$1")).join("\n");
const LANGUES = ["fr", "en", "de", "es", "pt"] as const;

// ── PROFIL ──────────────────────────────────────────────────────────────────
const r = (date: string, km: number, sport: string | null = "run", type: string | null = null) => ({ date, distance_km: km, sport, type });

test("profil : l'année et le mois suivent le jour du coureur, pas l'horloge du serveur", () => {
  // Le 1er janvier 2027 à Paris : la séance du 31/12 appartient à l'année FINIE.
  const seances = [r("2026-12-31", 12), r("2027-01-01", 8)];
  const s = statsDuProfil(seances, "2027-01-01");
  assert.equal(s.kmYear, 8, "la séance de 2026 compte dans 2027");
  assert.equal(s.kmMonth, 8);
  assert.equal(s.sessionsMonth, 1);
  assert.equal(s.longestRun, 8, "la plus longue sortie de l'année vient de l'année passée");
  const p = code("src/app/dashboard/profile/page.tsx");
  assert.doesNotMatch(p, /getFullYear\(\)|getMonth\(\)/, "la page relit l'année sur l'horloge du serveur");
  assert.match(p, /const jour = aujourdhui\(fuseauOuDefaut\(decodeURIComponent\(\(await cookies\(\)\)\.get\("pacevo_tz"\)/, "le jour du coureur vient du cookie pacevo_tz");
  assert.match(p, /: statsDuProfil\(seances, jour\);/);
});

test("profil : la course est mise en avant, le vélo et la marche ne vont que dans la répartition", () => {
  const s = statsDuProfil([r("2026-12-02", 10), r("2026-12-03", 60, "bike"), r("2026-12-04", 15, "run", "Trail"), r("2026-12-05", 5, "walk"), r("2026-11-10", 20)], "2026-12-16");
  assert.equal(s.kmYear, 45);
  assert.equal(s.kmMonth, 25);
  assert.equal(s.sessionsMonth, 2);
  assert.equal(s.longestRun, 20, "60 km à vélo ne sont pas la plus longue sortie d'un coureur");
  assert.deepEqual(s.bySport.month, { road: 10, trail: 15, bike: 60, hike: 5 });
});

test("profil : une distance illisible ou une séance datée demain ne gonflent rien", () => {
  const s = statsDuProfil([{ date: "2026-12-10", distance_km: "abc", sport: "run" }, { date: "2026-12-11", distance_km: null, sport: "run" }, r("2026-12-17", 30)], "2026-12-16");
  assert.equal(s.kmYear, 0);
  assert.ok(Number.isFinite(s.longestRun) && s.longestRun === 0);
  assert.equal(s.sessionsMonth, 2, "une séance sans distance reste une séance");
});

test("profil : la série reste vivante jusqu'au soir, et se lit au jour du coureur", () => {
  const dix = Array.from({ length: 10 }, (_, i) => `2026-12-${String(6 + i).padStart(2, "0")}`); // 06 → 15
  assert.equal(serieDeJours(dix, "2026-12-16"), 10, "à 8 h, dix jours d'affilée s'affichaient 0");
  assert.equal(serieDeJours([...dix, "2026-12-16"], "2026-12-16"), 11);
  assert.equal(serieDeJours(dix, "2026-12-17"), 0, "un jour sans séance casse la série");
  assert.equal(serieDeJours(["2026-12-17"], "2026-12-16"), 0, "une séance de demain ne compte pas");
  // Au Nouvel An, la série n'est pas coupée au 1er janvier : la lecture remonte assez loin.
  assert.equal(serieDeJours(["2026-12-30", "2026-12-31", "2027-01-01"], "2027-01-01"), 3);
  assert.ok(premierJourALire("2027-01-01") <= "2026-12-01", "la lecture s'arrêtait au 1er janvier");
  assert.equal(premierJourALire("2026-12-16"), "2026-01-01");
});

test("profil : les objectifs de kilométrage avancent avec les séances, les autres ne s'inventent pas", () => {
  assert.equal(bornesDuJour("2026-12-16").debutSemaine, "2026-12-14", "la semaine commence le lundi");
  const objectifs = [
    { id: "a", type: "weekly_km", current_value: 0 }, { id: "b", type: "monthly_km", current_value: 0 },
    { id: "c", type: "weight", current_value: 0 }, { id: "d", type: "race", current_value: 3 },
  ];
  const seances = [r("2026-12-14", 10), r("2026-12-16", 5.25), r("2026-12-13", 20), r("2026-12-15", 40, "bike"), r("2026-11-30", 7)];
  const [sem, mois, poids, course] = avancementObjectifs(objectifs, seances, "2026-12-16");
  assert.equal(sem.current_value, 15.3, "la semaine (lundi → aujourd'hui), course seulement");
  assert.equal(mois.current_value, 35.3, "le mois en cours");
  assert.equal(poids.current_value, 0, "un poids ne se déduit pas des séances");
  assert.equal(course.current_value, 3, "la valeur enregistrée est rendue telle quelle");
  assert.equal((sem as { id: string }).id, "a", "le reste de l'objectif est gardé");
  assert.match(code("src/app/dashboard/profile/page.tsx"), /goals=\{objectifs\}/, "la page envoie encore les objectifs bruts (0 % à vie)");
});

test("profil : la lecture des séances lit son erreur, pagine, et une panne se DIT", () => {
  const p = code("src/app/dashboard/profile/page.tsx");
  assert.match(p, /if \(r\.error\) return \{ data: null, error: r\.error \};/, "une panne rendait « 0 km cette année »");
  assert.match(p, /\.range\(page \* 1000, page \* 1000 \+ 999\)/, "PostgREST tronque à 1000 lignes sans erreur");
  assert.match(p, /\["seances", \{ error: eSeances \}\]/, "la panne des compteurs n'est pas signalée au coureur");
  assert.match(p, /\["objectif", \{ error: eObjectifs \}\]/, "la panne des objectifs n'est pas signalée");
});

test("profil : chaque étiquette du formulaire (âge, taille, poids) mène à SON champ", () => {
  const f = code("src/components/profile/ProfileSettings.tsx");
  assert.doesNotMatch(f, /id=\{`\$\{cid\}-k`\}/, "les trois champs partageaient le même identifiant");
  assert.match(f, /htmlFor=\{`\$\{cid\}-\$\{k\}`\}[\s\S]{0,200}id=\{`\$\{cid\}-\$\{k\}`\}/);
});

test("profil : une panne de lecture de la VMA n'est pas « aucune VMA mesurée »", () => {
  const v = code("src/app/api/vma/route.ts");
  assert.match(v, /const \{ data: base, error \} = await admin\.from\("performance_baselines"\)[\s\S]{0,250}if \(error\) \{[\s\S]{0,400}status: 503/); // 400 : le bloc journalise aussi (17/12/2026)
});

// ── LIGUES ──────────────────────────────────────────────────────────────────
test("ligues : les ex aequo partagent leur rang, le suivant prend la place d'après", () => {
  const c = classer([{ user_id: "z", score: 40 }, { user_id: "a", score: 10 }, { user_id: "m", score: 40 }, { user_id: "b", score: 55 }]);
  assert.deepEqual(c.map((m) => [m.user_id, m.rank]), [["b", 1], ["z", 2], ["m", 2], ["a", 4]]);
});

test("ligues : les coureurs sans séance (0 point) sont derniers, à égalité, et un score illisible ne casse rien", () => {
  const c = classer([{ user_id: "x", score: 0 }, { user_id: "y", score: 12.5 }, { user_id: "w", score: 0 }, { user_id: "v", score: NaN }]);
  assert.equal(c[0].user_id, "y");
  assert.deepEqual(c.slice(1).map((m) => m.rank), [2, 2, 2], "même zéro, même place");
  assert.deepEqual(classer([]), []);
  assert.deepEqual(classer([{ user_id: "seul", score: 0 }]).map((m) => m.rank), [1], "seul dans sa ligue : premier");
});

test("ligues : l'écran affiche le rang du classement, pas la position dans la liste", () => {
  const h = code("src/components/gamification/LeaguesHub.tsx");
  assert.match(h, /\{rangAffiche\(m, i\)\}<\/div>/, "la ligne affichait i + 1 : deux ex aequo y étaient 1er et 2e");
  assert.doesNotMatch(h, /tabular-nums text-zinc-500">\{i \+ 1\}<\/div>/);
});

test("ligues : la semaine du calcul de nuit est celle du jour de Paris (lundi 0 h 30)", () => {
  // Dimanche 13/12 à 23 h 30 UTC = lundi 14/12 à 0 h 30 à Paris : la NOUVELLE semaine.
  const s = semaineDuCalcul(new Date("2026-12-13T23:30:00Z"));
  assert.equal(s.jour, "2026-12-14");
  assert.equal(s.weekStart, "2026-12-14", "le calcul réécrivait la semaine finie");
  assert.equal(s.weekEnd, "2026-12-20");
  // En été (UTC+2), dimanche 22 h 30 UTC est déjà lundi.
  assert.equal(semaineDuCalcul(new Date("2026-06-14T22:30:00Z")).weekStart, "2026-06-15");
  // Et le reste de la semaine ne bouge pas.
  assert.equal(semaineDuCalcul(new Date("2026-12-16T12:00:00Z")).weekStart, "2026-12-14");
  const m = code("src/lib/leagues/engine.ts");
  assert.match(m, /const \{ weekStart, weekEnd, jour: aujourdhui, repere \} = semaineDuCalcul\(maintenant\);/);
  assert.match(m, /palierDesSeances\(parAthlete\.get\(u\.id\) \?\? \[\], repere,/, "le palier se lisait encore sur l'horloge UTC");
  assert.doesNotMatch(m, /weekBounds\(\);/);
});

// ── PARTAGE ET INVITATION ───────────────────────────────────────────────────
test("invitation : sans prénom, une phrase entière dans les cinq langues ; avec, le prénom partout", () => {
  for (const l of LANGUES) {
    const L = AMI_I18N[l];
    assert.ok(L.titreSansNom && L.sousSansNom && L.panne && L.panneSous, `${l} : textes manquants`);
    for (const p of [null, "", "   "]) {
      const t = textesInvitation(L, p);
      for (const x of [t.titre, t.sous]) {
        assert.doesNotMatch(x, /\{prenom\}|^\s|\s{2}/, `${l} : phrase trouée « ${x} »`);
      }
    }
    const t = textesInvitation(L, "Léa");
    assert.match(t.titre, /Léa/); assert.match(t.sous, /Léa/);
    assert.doesNotMatch(t.titre + t.sous, /\{prenom\}/);
  }
});

test("invitation : une panne de lecture n'est pas « invitation introuvable »", () => {
  const p = code("src/app/amis/[id]/page.tsx");
  assert.match(p, /const \[\{ data, error \}, masques\]/, "l'erreur de lecture du profil n'était pas lue");
  assert.match(p, /if \(error \|\| \(masques\.has\("\*"\) && !jeton\)\) \{\s*panne = true;/);
  assert.match(p, /\{panne \? L\.panne : L\.introuvable\}/);
  assert.match(p, /textesInvitation\(L, prenom\)/);
  // La page ne montre que le prénom et l'avatar : jamais l'adresse, ni une donnée de santé.
  assert.match(p, /\.select\("full_name, avatar_url, onboarding_completed"\)/);
  assert.doesNotMatch(p, /email|weight|health|injury|avg_hr|vma/i);
});

test("contacts : l'appariement est borné par heure (pas d'annuaire par paquets de cent)", () => {
  const c = code("src/app/api/social/contacts/route.ts");
  assert.match(c, /if \(!\(await autoriserPartage\(admin, `contacts:\$\{user\.id\}`, APPARIEMENTS_PAR_HEURE, 3_600_000\)\)\) \{\s*return NextResponse\.json\([^\n]*status: 429/);
  // La borne passe AVANT la lecture des adresses.
  assert.ok(c.indexOf("autoriserPartage(") < c.indexOf('.in("email", emails)'), "la limite tombe après la lecture des adresses");
  assert.match(c, /const APPARIEMENTS_PAR_HEURE = \d+;/);
  assert.doesNotMatch(c, /export const APPARIEMENTS/, "une route Next n'exporte que ses méthodes");
  const a = code("src/components/social/AjouterAmis.tsx");
  assert.match(a, /if \(r\.status === 429\) \{ toast\.error\(d\.contactsDebit\);/, "le coureur lisait « lecture impossible »");
  const nb = (a.match(/contactsDebit: "/g) ?? []).length;
  assert.equal(nb, 5, "le message de limite manque dans une langue");
});

// ── PAGE CONTACT ────────────────────────────────────────────────────────────
test("contact : l'éditeur vient de la source unique, l'objet du mail est traduit", () => {
  const c = code("src/app/contact/page.tsx");
  assert.doesNotMatch(c, />Cyprien Dumez</, "nom écrit en dur hors de EDITEUR");
  assert.match(c, /\{EDITEUR\.nom\}/);
  assert.match(c, /mailto:\$\{EMAIL\}\?subject=\$\{encodeURIComponent\(t\.sujet\)\}/);
  for (const l of LANGUES) assert.match(c, new RegExp(`\\n  ${l}: \\{[^\\n]*sujet: "[^"]+"`), `${l} : objet du mail manquant`);
  // Aucun formulaire : la page ouvre la messagerie du visiteur, rien ne part de Pacevo.
  assert.doesNotMatch(c, /<form|fetch\(/);
});


test("profil : séances illisibles → des tirets sous le bandeau, jamais « 0 km, 0 séance, 0 jour »", () => {
  const s = statsInconnues();
  for (const v of [s.kmYear, s.kmMonth, s.sessionsMonth, s.longestRun, s.streak]) assert.equal(compteur(v), "—");
  assert.equal(s.bySport, null, "la répartition par sport s'afficherait à 0 km");
  assert.equal(compteur(0), 0, "un vrai zéro reste un zéro");
  assert.equal(compteur(12.6), 13);
  assert.equal(compteur(NaN), "—");
  const p = code("src/app/dashboard/profile/page.tsx");
  assert.match(p, /const stats = eSeances \? statsInconnues\(\) : statsDuProfil\(seances, jour\);/, "une panne s'affichait « 0 km »");
  assert.match(p, /const objectifs = eSeances \? \(goals \?\? \[\]\) : avancementObjectifs\(/, "une panne remettait les objectifs à 0 %");
  const f = code("src/components/profile/ProfileSettings.tsx");
  assert.doesNotMatch(f, /Math\.round\(stats\.|\{stats\.streak\}|value=\{stats\.sessionsMonth\}/, "un compteur s'affiche encore sans passer par compteur()");
  for (const k of ["kmYear", "kmMonth", "sessionsMonth", "longestRun"]) assert.match(f, new RegExp(`value=\\{compteur\\(stats\\.${k}\\)\\}`), `${k} sans tiret possible`);
  assert.match(f, /\{compteur\(stats\.streak\)\}/);
});

test("ligues : un membre masqué de la communauté reste anonyme, même avec « visible dans les ligues »", () => {
  const reglages = new Map<string, Record<string, unknown>>([["m", { leaguePublic: true, communityVisible: false }], ["v", { leaguePublic: true }]]);
  const base = { reglages, bloques: new Set<string>(), masques: new Set(["m"]) };
  assert.equal(membreAnonyme({ ...base, id: "m" }), true, "le masqué apparaissait avec son nom");
  assert.equal(membreAnonyme({ ...base, id: "v" }), false, "un membre visible garde son nom");
  assert.equal(membreAnonyme({ ...base, id: "v", masques: new Set(["*"]) }), true, "réglages illisibles : anonyme");
  assert.equal(membreAnonyme({ ...base, id: "v", reglages: null }), true);
  assert.equal(membreAnonyme({ ...base, id: "v", bloques: null }), true);
  assert.equal(membreAnonyme({ ...base, id: "v", bloques: new Set(["v"]) }), true);
  assert.equal(membreAnonyme({ ...base, id: "x", reglages: new Map([["x", { leaguePublic: false }]]) }), true);
  const p = code("src/app/dashboard/leagues/page.tsx");
  assert.match(p, /const masques = accordsLus \? await athletesMasques\(admin, \[\]\) : new Set\(\["\*"\]\);/);
  assert.match(p, /const cache = membreAnonyme\(\{ id, reglages, bloques, masques \}\);/);
});

// ── CONSTATS DU 16/12/2026 SUR LE COMPTE DE CYPRIEN ─────────────────────────
testAsync("ligues : le classement se recalcule avec la formule de la carte, et une panne rend null", async () => {
  const base = { workouts: [
    { id: 1, user_id: "a", date: "2026-12-14", sport: "run", distance_km: 10, elevation_gain_m: 72 },
    { id: 2, user_id: "b", date: "2026-12-15", sport: "bike", distance_km: 60, elevation_gain_m: 500 },
  ] };
  const { scores: s } = await scoresEnDirect(fausseBase(base), ["a", "b"], "2026-12-14", "2026-12-16", "Europe/Paris");
  assert.ok(s);
  assert.equal(s!.get("a"), 22.72, "10 km + 0,72 (D+) + 5 (un jour) + 7 (sortie longue)");
  assert.equal(s!.get("b"), 0, "le vélo ne compte pas dans la ligue de course");
  assert.equal((await scoresEnDirect(fausseBase(base, "workouts"), ["a"], "2026-12-14", "2026-12-16")).scores, null, "une panne se lisait « 0 point »");
  // `lireActions` relit aussi les séances : la lecture du classement doit lire SA propre erreur.
  assert.match(code("src/lib/leagues/engine.ts"), /\.order\("id", \{ ascending: true \}\)\.range\(page \* 1000, page \* 1000 \+ 999\);\s*if \(error\) return \{ accords, scores: null \};/);
  const p = code("src/app/dashboard/leagues/page.tsx");
  assert.match(p, /const \{ accords, scores: direct \} = await scoresEnDirect\(admin, lignes\.map\(\(m\) => m\.user_id\), weekStart, aujourdhuiAthlete, fuseauAthlete\);/);
  assert.match(p, /scoreTotal\(coursesPalier, mesActions, weekStart\)/, "mon score doit être celui de la carte");
  assert.match(p, /myMembership = \{ \.\.\.myMembership, score: moi\.score, rank: moi\.rank \}/, "« Ton classement » gardait le rang de la nuit");
  assert.match(code("src/components/gamification/LeaguesHub.tsx"), /\{classementEnDirect \? d\["lb\.live"\] : d\["lb\.fresh"\]\}/, "le sous-titre doit dire d'où viennent les points");
  for (const l of LANGUES) assert.ok(LX[l]["lb.live"], `${l} : lb.live manquant`);
});

test("ligues : le rang s'écrit juste dans les cinq langues (« 1er », pas « 1e »)", () => {
  assert.deepEqual([1, 2, 3, 11].map((n) => rangOrdinal(n, "fr")), ["1er", "2e", "3e", "11e"]);
  assert.deepEqual([1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 101, 111].map((n) => rangOrdinal(n, "en")), ["1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "21st", "22nd", "23rd", "101st", "111th"]);
  assert.equal(rangOrdinal(1, "de"), "1."); assert.equal(rangOrdinal(1, "es"), "1.º"); assert.equal(rangOrdinal(2, "pt"), "2.º");
  for (const l of LANGUES) {
    assert.equal(LX[l]["rankVal"], "{n} / {m}", `${l} : le suffixe est dans rangOrdinal, pas dans le texte`);
  }
  assert.match(code("src/components/gamification/LeaguesHub.tsx"), /fillT\(d\["rankVal"\], \{ n: rangOrdinal\(myRank, lang\), m: nbMembres \}\)/);
});

test("ligues : « vise N pts » est exactement ce qu'il faut pour passer le palier lundi", () => {
  // Le cas de Cyprien : moyenne 46 sur 4 semaines, Or dès 50 → 39 pts si les 3 dernières font 161.
  const cas = [23, 50, 55, 56];
  assert.equal(cas.reduce((a, b) => a + b, 0) / 4, 46);
  assert.equal(cibleDeLaSemaine(cas, "silver").monter, 39);
  // Propriété, sur des semaines variées : viser la cible fait monter, un point de moins non.
  const lundi = (sem: number[], cette: number) => palierDuScore(Math.round(((sem.slice(-3).reduce((a, b) => a + b, 0) + cette) / 4) * 10) / 10);
  for (const sem of [[0, 0, 0, 0], [10, 20, 30, 40], [23, 50, 55, 56], [80, 95, 70, 101.4], [140, 150, 139.9, 141], [12.3, 47.85, 66.6, 3]]) {
    const moy = sem.reduce((a, b) => a + b, 0) / 4;
    const palier = palierDuScore(Math.round(moy * 10) / 10);
    const suivant = PALIERS[PALIERS.indexOf(palier) + 1];
    const { monter } = cibleDeLaSemaine(sem, palier);
    if (!suivant) { assert.equal(monter, null); continue; }
    assert.ok(monter !== null && monter >= 0);
    assert.ok(PALIERS.indexOf(lundi(sem, monter!)) >= PALIERS.indexOf(suivant), `${sem} : ${monter} pts ne suffisent pas`);
    if (monter! > 0) assert.ok(PALIERS.indexOf(lundi(sem, monter! - 1)) < PALIERS.indexOf(suivant) || SEUILS_PALIER[suivant] * 4 - sem.slice(-3).reduce((a, b) => a + b, 0) <= monter! - 1, `${sem} : la cible est surévaluée`);
  }
});

test("ligues et profil : chaque compteur dit sa période, avec la même définition (course à pied)", () => {
  for (const l of LANGUES) {
    assert.match(LX[l]["s.sessions"], /année|year|Jahr|año|ano/, `${l} : « Séances » sans période`);
    assert.match(LX[l]["s.elev"], /année|year|Jahr|año|ano/, `${l} : dénivelé sans période`);
  }
  const f = readFileSync("src/components/profile/ProfileSettings.tsx", "utf8");
  for (const m of f.matchAll(/"stat\.sessions": "([^"]+)"/g)) assert.match(m[1], /mois|month|Monat|mes|mês/, `« ${m[1]} » sans période`);
  assert.match(code("src/app/dashboard/leagues/page.tsx"), /const allWorkouts = \(workouts \?\? \[\]\)\.filter\(\(w\) => isRun\(/);
});

test("profil : un score jamais calculé ne s'affiche pas « 0/100 »", () => {
  const f = code("src/components/profile/ProfileSettings.tsx");
  assert.match(f, /\{Number\(profile\?\.discipline_score\) > 0 && \(/, "« Score 0/100 » s'affichait comme une mesure");
  assert.doesNotMatch(f, /discipline_score \?\? 0/);
  // Et c'est bien qu'aucun code ne le calcule : le jour où quelqu'un l'alimente, ce test le dira.
  const appels = ["src", "scripts", ".github"].flatMap((d) => {
    return execSync(`grep -rlE '"compute_discipline_score"|compute_discipline_score\\(' ${d} || true`, { encoding: "utf8" }).trim().split("\n").filter(Boolean);
  });
  assert.deepEqual(appels, [], "le score est désormais calculé : remettre l'affichage et retirer ce test");
});

Promise.all(asynchrones).then(() => {
console.log(`\n${passed} test(s) profil, ligues et partage passé(s), ${fails.length} échec(s)`);
if (fails.length) { for (const f of fails) console.log("  ✗ " + f); process.exit(1); }
});
