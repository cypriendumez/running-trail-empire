/**
 * LA VMA APRÈS UNE COUPURE, UNE BLESSURE OU UN EFFORT ISOLÉ (règle validée par Cyprien le 16/12/2026,
 * proposée par @HeadCoach).
 *
 *  1. Le test VMA prime, mais il PÉRIME : plus de 120 jours, ou une coupure / une douleur déclarée
 *     depuis. Il n'est alors plus « la VMA sûre », et le coach le sait (date du test dans le contexte).
 *  2. Après une coupure ou une blessure, seuls les efforts d'APRÈS la reprise comptent ; sans effort
 *     depuis, AUCUNE VMA n'est fabriquée : « à remesurer », à l'écran et au coach.
 *  3. Un effort isolé ne fixe plus les allures : on retient le 2e meilleur effort (un seul : gardé).
 *  4. Les efforts sans FC sont écartés, comme ceux en forte descente (World Athletics, 1 m par km).
 *  5. Aucune décroissance selon l'âge dans la fenêtre.
 *
 * Jour figé (16/12/2026), PASSÉ à chaque fonction fenêtrée : le test ne rougit pas quand le calendrier avance.
 *
 *   npx tsx tests/vma-regle-reprise.test.ts
 */
process.env.TZ = "UTC";   // le fuseau des fonctions Vercel — AVANT toute date
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { execSync } from "node:child_process";
import { finDuJourCoureur } from "../src/lib/time/fuseau";
import { effectiveVma, meilleurEffort, testValable, effortEnDescente, vmaFromEffort } from "../src/lib/running/fitness";
import { vmaAffichee, repriseVma, BAISSE_APRES_REPRISE, ARRET_MAX_ESTIMABLE_JOURS } from "../src/lib/dashboard/vmaAffichee";
import { derniereBlessureDeclaree, derniereBlessureNonGuerie, DOULEUR_ILLISIBLE } from "../src/lib/dashboard/seancesVma";
import { motifVma, testVmaPermis } from "../src/lib/coach/vmaMotif";

let passed = 0; const fails: string[] = [];
function test(nom: string, fn: () => void) {
  try { fn(); passed++; console.log("  ✓ " + nom); }
  catch (e) { fails.push(`${nom} — ${(e as Error).message}`); console.log("  ✗ " + nom + "\n      " + (e as Error).message); }
}
const code = (f: string) => readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

const J = "2026-12-16";
const M = finDuJourCoureur(J, "Europe/Paris");
const jour = (n: number) => { const d = new Date(`${J}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - n); return d.toISOString().slice(0, 10); };
type S = { date: string; type: string; sport: string; distance_km: number; duration_seconds: number; avg_hr: number | null; max_hr: number | null; elevation_gain_m: number; elevation_loss_m: number };
const footing = (n: number): S => ({ date: jour(n), type: "easy", sport: "run", distance_km: 10, duration_seconds: 3300, avg_hr: 140, max_hr: 152, elevation_gain_m: 50, elevation_loss_m: 50 });
const course = (n: number, km: number, sec: number, o: Partial<S> = {}): S =>
  ({ date: jour(n), type: "race", sport: "run", distance_km: km, duration_seconds: sec, avg_hr: 172, max_hr: 186, elevation_gain_m: 40, elevation_loss_m: 40, ...o });
/** Trois footings par semaine, du jour `de` (le plus ancien) au jour `a` (le plus récent), en jours passés. */
const footings = (de: number, a: number): S[] => { const r: S[] = []; for (let n = de; n >= a; n--) if (n % 7 === 1 || n % 7 === 3 || n % 7 === 5) r.push(footing(n)); return r; };
const FC = 188;
const vma = (km: number, sec: number) => vmaFromEffort(km, sec)!;

console.log("\nVMA — la règle du 16/12/2026 (reprise, test qui périme, effort confirmé)");

test("coureur qui progresse : la VMA retient le 2e meilleur effort, avec un effort de retard", () => {
  const s = [...footings(118, 1), course(110, 10, 2700), course(70, 10, 2640), course(30, 10, 2580), course(8, 10, 2520)];
  const r = vmaAffichee({ seances: s, baseline: null, profil: null, fcMax: FC, maintenant: M });
  assert.equal(r.vma, vma(10, 2580), "le 2e meilleur effort (42'00 il y a 30 j) fixe la VMA");
  assert.equal(r.source?.type, "seances");
  assert.equal(r.source?.type === "seances" ? r.source.efforts : -1, 4, "quatre efforts valables");
  assert.equal(r.effort?.aussiFixePar, jour(8), "le meilleur effort (42'00) est nommé : sa sortie de fenêtre change le chiffre");
  assert.equal(r.reprise, null, "pas de coupure : trois sorties par semaine sans trou de six jours");
});

test("aucune décroissance selon l'âge : un effort de J-115 compte entier dans la fenêtre", () => {
  const s = [course(115, 10, 2400), course(110, 10, 2460)];
  const e = meilleurEffort(s, FC, 120, 1, M);
  assert.equal(e?.vma, vma(10, 2460), "le 2e effort, à sa valeur pleine (aucun coefficient d'âge)");
});

test("reprise après une coupure : l'ancien record ne compte plus, seul l'effort d'après la reprise", () => {
  // Record à 40'00 avant un arrêt de 28 jours, reprise depuis le J-20, un 10 km en 44'00 au J-5.
  const s = [...footings(118, 49), course(60, 10, 2400), ...footings(20, 1), course(5, 10, 2640)];
  const r = vmaAffichee({ seances: s, baseline: null, profil: null, fcMax: FC, maintenant: M });
  assert.ok(r.reprise && r.reprise.cause === "arret", "la coupure est vue");
  assert.equal(r.vma, vma(10, 2640), "seul le 10 km d'après la reprise (44'00) compte");
  assert.notEqual(r.vma, vma(10, 2400), "le record d'avant (40'00) ne pilote plus les allures");
});

test("un arrêt court (8 à 14 jours) n'est pas une coupure : la VMA d'avant tient (Daniels : −1,5 % à 10 jours)", () => {
  // Arrêt de 11 jours (du J-31 au J-21), reprise depuis : le record d'avant compte encore, le test aussi.
  const s = [...footings(118, 32), course(60, 10, 2400), course(40, 10, 2460), ...footings(20, 1)];
  const r = vmaAffichee({ seances: s, baseline: null, profil: null, fcMax: FC, maintenant: M });
  assert.equal(r.reprise, null, "onze jours sans courir ne sont pas une coupure pour la VMA");
  assert.equal(r.vma, vma(10, 2460));
  const t = vmaAffichee({ seances: s, baseline: { vma_kmh: 18, tested_at: jour(45) }, profil: null, fcMax: FC, maintenant: M });
  assert.equal(t.source?.type, "test", "un test d'avant un arrêt de 11 jours règle encore les allures");
});

test("reprise sans aucun effort depuis : aucune VMA fabriquée, « à remesurer »", () => {
  const s = [...footings(118, 49), course(60, 10, 2400), ...footings(20, 1)];
  const r = vmaAffichee({ seances: s, baseline: null, profil: { garmin_vo2max: 60, pace_curve: null }, fcMax: FC, maintenant: M });
  assert.equal(r.vma, 0, "aucune VMA");
  assert.equal(r.source?.type, "aRemesurer", "l'écran dit « à remesurer »");
  // La VO2max de la montre attend 42 jours de sorties après la reprise (ici 19) ; la courbe, idem.
  const e = effectiveVma({ fromRuns: null, garminVo2: 60, reprise: r.reprise, maintenant: M });
  assert.equal(e.vma, null, "ni la VO2max d'avant la reprise, ni une estimation des footings du retour");
  assert.equal(e.aRemesurer, true);
  // Après 42 jours de sorties depuis la reprise, la VO2max de la montre revient (elle a été remise à jour).
  const tard = effectiveVma({ garminVo2: 60, reprise: { cause: "arret", le: jour(80), enCours: false, repriseLe: jour(50) }, maintenant: M });
  assert.equal(tard.source, "vo2max");
  const m = motifVma({ testPerime: null, aRemesurer: true, test: "propose" });
  assert.match(m?.fr ?? "", /VMA à remesurer/, "le plan le dit au coureur");
});

test("blessure déclarée : les efforts du jour et d'avant ne comptent plus", () => {
  const s = [...footings(118, 1), course(40, 10, 2400), course(30, 10, 2460), course(12, 10, 2520), course(3, 10, 2580)];
  const blessureAu = derniereBlessureDeclaree([{ data: { date: jour(20) } }, { data: { date: jour(12) } }]);
  assert.equal(blessureAu, jour(12), "la DERNIÈRE déclaration");
  const r = vmaAffichee({ seances: s, baseline: null, profil: null, fcMax: FC, blessureAu, maintenant: M });
  assert.equal(r.reprise?.cause, "blessure");
  assert.equal(r.vma, vma(10, 2580), "seul l'effort d'après la déclaration (J-3) compte, celui du jour même non");
});

test("effort isolé (GPS) : le 2e meilleur effort est retenu", () => {
  const s = [...footings(118, 1), course(50, 10, 1980), course(40, 10, 2580), course(20, 10, 2640)];
  const r = vmaAffichee({ seances: s, baseline: null, profil: null, fcMax: FC, maintenant: M });
  assert.equal(r.vma, vma(10, 2580), "le 10 km en 33'00 (GPS) ne fixe pas les allures");
  assert.ok(r.vma < vma(10, 1980));
});

test("un seul effort valable : il est gardé (efforts: 1)", () => {
  const e = meilleurEffort([course(10, 10, 2580)], FC, 120, 1, M);
  assert.equal(e?.vma, vma(10, 2580));
  assert.equal(e?.efforts, 1);
});

test("une séance importée deux fois ne se confirme pas elle-même", () => {
  const e = meilleurEffort([course(10, 10, 1980), course(10, 10, 1980), course(20, 10, 2640)], FC, 120, 1, M);
  assert.equal(e?.vma, vma(10, 2640), "le doublon compte une fois : le 2e effort est le 44'00");
});

test("test VMA récent : il prime sur les efforts et la courbe", () => {
  const s = [...footings(118, 1), course(20, 10, 2400), course(10, 10, 2400)];
  const r = vmaAffichee({ seances: s, baseline: { vma_kmh: 18, tested_at: jour(30) }, profil: null, fcMax: FC, maintenant: M });
  assert.equal(r.vma, 18);
  assert.equal(r.source?.type, "test");
  assert.equal(r.testPerime, null);
});

test("test VMA de plus de 120 jours : périmé, la VMA vient des efforts, le coach propose un nouveau test", () => {
  const s = [...footings(118, 1), course(40, 10, 2520), course(20, 5, 1230)];
  const r = vmaAffichee({ seances: s, baseline: { vma_kmh: 18, tested_at: jour(150) }, profil: null, fcMax: FC, maintenant: M });
  assert.notEqual(r.source?.type, "test", "un test de 150 jours ne règle plus les allures");
  assert.deepEqual(r.testPerime, { date: jour(150), raison: "age", jours: 150 });
  assert.ok(r.vma > 0 && r.vma < 18);
  // Même bord que les efforts : un test compte exactement les jours où un effort du même jour compterait.
  for (let n = 117; n <= 123; n++)
    assert.equal(testValable(jour(n), M, null) == null, meilleurEffort([course(n, 10, 2580)], FC, 120, 1, M) != null, `test et effort de J-${n} : même verdict`);
  assert.equal(testValable(jour(119), M, null), null, "à J-119, il compte encore");
  assert.equal(testValable(jour(121), M, null)?.raison, "age");
  const m = motifVma({ testPerime: r.testPerime, aRemesurer: false, test: "propose" });
  assert.match(m?.fr ?? "", /refais un test VMA/, "le plan propose de refaire un test");
  assert.doesNotMatch(motifVma({ testPerime: r.testPerime, aRemesurer: false, test: "non" })?.fr ?? "", /refais/, "jamais à qui le test n'est pas permis");
});

test("test VMA fait avant une coupure : périmé (raison « arret »)", () => {
  const s = [...footings(118, 49), course(60, 10, 2400), ...footings(20, 1), course(5, 10, 2640)];
  const r = vmaAffichee({ seances: s, baseline: { vma_kmh: 18, tested_at: jour(55) }, profil: null, fcMax: FC, maintenant: M });
  assert.equal(r.testPerime?.raison, "arret");
  assert.equal(r.vma, vma(10, 2640));
});

test("test VMA sans date : il ne se suppose pas récent", () => {
  assert.equal(testValable(null, M, null)?.raison, "sans-date");
  assert.equal(effectiveVma({ vmaStored: 18, testedAt: null, maintenant: M }).source, null);
});

test("effort sans FC : écarté (ni effort, ni estimation)", () => {
  const s = [...footings(118, 1), course(30, 10, 2400, { avg_hr: null, max_hr: null }), course(10, 5, 1140, { avg_hr: null, max_hr: null }), course(20, 10, 2640)];
  const e = meilleurEffort(s, FC, 120, 1, M);
  assert.equal(e?.vma, vma(10, 2640), "seul l'effort avec FC compte");
  assert.equal(e?.efforts, 1);
  const r = vmaAffichee({ seances: s.map((w) => ({ ...w, avg_hr: null, max_hr: null })), baseline: null, profil: null, fcMax: null, maintenant: M });
  assert.equal(r.vma, 0, "sans aucune FC : aucune VMA, pas une estimation à 80 % supposés");
});

test("effort en forte descente : écarté (World Athletics, 1 m par km de perte nette)", () => {
  assert.equal(effortEnDescente({ distance_km: 10, elevation_gain_m: 20, elevation_loss_m: 40 }), true, "2 m/km de perte nette");
  assert.equal(effortEnDescente({ distance_km: 10, elevation_gain_m: 30, elevation_loss_m: 40 }), false, "1 m/km pile : homologable");
  assert.equal(effortEnDescente({ distance_km: 10, elevation_gain_m: 0, elevation_loss_m: 0 }), false, "sans dénivelé enregistré");
  const e = meilleurEffort([course(30, 10, 2160, { elevation_gain_m: 10, elevation_loss_m: 160 }), course(20, 10, 2580), course(10, 10, 2640)], FC, 120, 1, M);
  assert.equal(e?.vma, vma(10, 2640), "la descente sortie, le 2e effort est le 44'00");
});

test("la reprise de plus de 120 jours ne borne plus rien", () => {
  const s = [...footings(118, 1), course(30, 10, 2580), course(10, 10, 2640)];
  assert.equal(repriseVma(s, M, jour(130)), null);
});

test("le coach lit la règle : test daté, reprise, « à remesurer » dans son contexte", () => {
  const c = code("src/lib/ai/coachContext.ts");
  assert.match(c, /testedAt: b\?\.tested_at/, "le coach passe la date du test à effectiveVma");
  assert.match(c, /reprise: repriseDeLaVma/, "le coach passe la reprise à effectiveVma");
  assert.match(c, /TEST VMA PÉRIMÉ/, "le contexte dit le test périmé");
  assert.match(c, /VMA À REMESURER/, "le contexte dit « à remesurer »");
  assert.match(c, /infoFlags\.push\(vmaMotif\)/, "le plan l'affiche au coureur");
  // VMA inconnue mais FC max connue : la ligne du contexte dit la FC max, pas « FC max ? » (relecture du 16/12/2026).
  assert.match(c, /· FC max \$\{maxHr \?\? \(fcMaxEst \? `~\$\{fcMaxEst\}/, "la FC max connue n'est dite qu'avec une VMA estimée");
});

// Le COMPORTEMENT (lecture des douleurs, règle des écrans, contexte et verrou du coach) : tests/vma-douleur-sans-test.test.ts.
test("douleur active : le motif du plan n'invite pas au test (5 langues) ; coach et Profil câblés sur la douleur (lecture du code)", () => {
  // Test VMA fait avant une douleur déclarée (périmé, raison « blessure »), et la douleur est toujours active.
  const s = [...footings(118, 1), course(30, 10, 2460)];
  const blessureAu = derniereBlessureDeclaree([{ data: { date: jour(10) } }]);
  const r = vmaAffichee({ seances: s, baseline: { vma_kmh: 18, tested_at: jour(40) }, profil: null, fcMax: FC, blessureAu, maintenant: M });
  assert.equal(r.testPerime?.raison, "blessure");
  const test = testVmaPermis({ interdit: false, douleurActive: true, enReprise: false });
  assert.equal(test, "apres-douleur", "la douleur active passe avant la proposition du test");
  assert.equal(testVmaPermis({ interdit: false, douleurActive: true, enReprise: true }), "apres-douleur", "et avant la reprise");
  assert.equal(testVmaPermis({ interdit: true, douleurActive: true, enReprise: false }), "non", "un test interdit le reste");
  for (const aRemesurer of [false, true]) {
    const m = motifVma({ testPerime: r.testPerime, aRemesurer, test });
    for (const l of ["fr", "en", "de", "es", "pt"] as const) {
      assert.doesNotMatch(m?.[l] ?? "", /refais|new MAS test|neuen vVO2max-Test|nuevo test de VAM para|novo teste de VAM para|ou un test VMA|or a MAS test|oder ein vVO2max-Test|o un test de VAM|ou um teste de VAM/i,
        `${l} : le motif invite au test sur une douleur active`);
    }
    assert.match(m?.fr ?? "", /quand la douleur sera passée/, "le motif dit quand le test viendra");
  }
  // « À remesurer » sans douleur et test permis : le test est cité comme moyen de remesurer.
  assert.match(motifVma({ testPerime: null, aRemesurer: true, test: "propose" })?.fr ?? "", /effort soutenu et continu d'au moins 2 km avec la fréquence cardiaque \(moyenne d'au moins 85 % de ta FC max\), ou un test VMA/);
  // Le coach lit les douleurs actives ; sa consigne le dit.
  const c = code("src/lib/ai/coachContext.ts");
  assert.match(c, /testVmaPermis\(\{ interdit: noMaxEffort \|\| !!marcheCourse \|\| aptitudeAttente \|\| kineSansEffort \|\| testVmaDesLe != null, douleurActive: pains\.length > 0,/, "le coach ne lit plus les douleurs pour le test");
  assert.match(c, /testVma === "apres-douleur" \? "DOULEUR ACTIVE : ne propose AUCUN test à fond/);
  // Le Profil : l'état des douleurs (panne comprise) écarte « Refais un test ».
  const page = code("src/app/dashboard/profile/page.tsx");
  assert.match(page, /const testVmaExclu = testVmaAEviterDe\(\.\.\.lectSante, \{ jour \}\);\s*const douleur = lectSante\[3\];/, "le Profil ne lit plus la règle commune (douleur comprise)");
  assert.match(page, /const douleurActive = douleur\.active \|\| douleur\.error != null;/, "le Profil ne lit plus les douleurs");
  assert.match(page, /testPerime, aRemesurer, douleurActive,/, "le Profil ne passe plus l'état des douleurs");
  assert.match(code("src/components/profile/ProfileSettings.tsx"), /tr\(fitness\?\.douleurActive \? "perf\.testApresDouleur" : "perf\.refaisTest"\)/, "le Profil invite au test sur une douleur");
  // « À remesurer » : le Profil et la tuile prennent le mode décidé côté serveur avec la règle du test.
  assert.match(code("src/components/profile/ProfileSettings.tsx"), /\$\{tr\("perf\.aRemesurer"\)\} \$\{REMESURE_T\[lang\]\[fitness\?\.remesure \?\? "plus-tard"\]\}/, "« à remesurer » du Profil ne suit plus la décision du test");
  assert.match(page, /remesure: modeRemesureDe\(\.\.\.lectSante, \{ jour \}\)/, "le Profil ne passe plus le mode de remesure");
  const dash = code("src/app/dashboard/page.tsx");
  assert.match(dash, /const remesureVma = remesureSelonCadre\(modeRemesureDe\(\{ data: lignesApt, error: eApt \}, etatCoachRes, profileRes, douleurRes, consignesRes, \{ jour: streakToday \}\), effortDurExclu\);/, "la tuile ne lit plus la décision du test");
  assert.match(dash, /remesureVma=\{remesureVma\}/);
  assert.match(code("src/components/dashboard/BentoDashboard.tsx"), /\$\{t\("dash\.vma\.aRemesurer"\)\} \$\{REMESURE_T\[lang\]\[remesureVma\]\}/, "la tuile ne suit plus la décision du test");
});

test("« à remesurer » : le texte promet ce qui remesure VRAIMENT (≥ 2 km continus avec la FC)", () => {
  // meilleurEffort n'accepte qu'un effort d'au moins EFFORT_MIN_KM km à au moins 85 % de la FC max : une
  // « séance dure » de fractionné ne remesure rien.
  const tous = ["src/lib/i18n/translations.ts", "src/components/profile/ProfileSettings.tsx", "src/app/methode/methodeI18n.ts", "src/lib/coach/vmaMotif.ts"].map(code).join("\n");
  assert.doesNotMatch(tous, /séance dure, avec la fréquence|hard session, with heart rate|harte Einheit mit Herzfrequenz|sesión dura, con frecuencia|sessão dura, com frequência/, "la « séance dure » est de retour");
  const f = code("src/lib/running/fitness.ts");
  assert.match(f, /export const EFFORT_MIN_KM = 2;/);
  // Une seule source pour le motif, le Profil et la tuile (lib/coach/remesureVma) : « soutenu », pas « à fond ».
  // Le mode « effort » (l'effort décrit, sans le test) ; « après la reprise » a désormais son propre texte, sans chiffre.
  const motif = motifVma({ testPerime: null, aRemesurer: true, test: "non", remesure: "effort" })!;
  for (const l of ["fr", "en", "de", "es", "pt"] as const) {
    assert.match(motif[l], /85 ?%/, `${l} : le motif ne dit plus la FC moyenne exigée`);
    assert.doesNotMatch(motif[l], /à fond|run hard|voller Kraft|a tope|a fundo/, `${l} : « à fond » est de retour (le critère est un effort soutenu)`);
  }
  assert.match(motif.fr, /effort soutenu et continu d'au moins 2 km/);
  const methode = code("src/app/methode/methodeI18n.ts");
  assert.equal((methode.match(/(effort soutenu et continu|sustained, continuous effort|anhaltende, durchgehende Belastung|esfuerzo sostenido y continuo|esforço sustentado e contínuo) (d'au moins|of at least|von mindestens|de al menos|de pelo menos) \$\{EFFORT_MIN_KM\} km/g) ?? []).length, 5, "la page Méthode ne dit plus « soutenu » dans les 5 langues");
  for (const f of ["src/lib/i18n/translations.ts", "src/components/profile/ProfileSettings.tsx", "src/app/methode/methodeI18n.ts", "src/lib/coach/remesureVma.ts"])
    assert.doesNotMatch(code(f), /km (à fond|run hard|mit voller Kraft|a tope|a fundo) \(/, `${f} : « à fond » est de retour`);
});

test("la même VMA partout : aucune lecture de `vma_kmh` brut hors des sources (relecture du 16/12/2026)", () => {
  // Un `vma_kmh` lu tel quel ignore la péremption du test, la reprise et « à remesurer ». Seuls le lisent : les
  // sources (fitness, vmaAffichee, /api/vma qui l'écrit), le coach qui le passe à effectiveVma, le Profil qui le
  // soumet à `testValable`, et les deux signaux « un test existe » (verrou du coach, bandeau du test).
  // Plus `migrate-full`, qui ne fait que CRÉER la colonne (SQL).
  const PERMIS = ["src/lib/running/fitness.ts", "src/lib/dashboard/vmaAffichee.ts", "src/app/api/vma/route.ts", "src/lib/ai/coachContext.ts",
    "src/app/dashboard/profile/page.tsx", "src/components/profile/ProfileSettings.tsx", "src/lib/ai/autoCoach.ts", "src/app/dashboard/page.tsx",
    "src/app/api/admin/migrate-full/route.ts"];
  // Une LECTURE = toute occurrence de `vma_kmh` hors commentaires, hors `.select("…")` et hors clé de propriété
  // (`vma_kmh:` / `vma_kmh?:` : écriture ou type) : `.vma_kmh`, `{ vma_kmh }`, `["vma_kmh"]` comptent tous.
  const lectures = (src: string) => (src.replace(/\.select\(\s*(["'`])[^"'`]*\1/g, ".select(").replace(/\bvma_kmh\??\s*:/g, "").match(/\bvma_kmh\b/g) ?? []).length;
  assert.equal(lectures(`const { vma_kmh } = b;`), 1, "précondition : la déstructuration est vue");
  assert.equal(lectures(`const v = b["vma_kmh"];`), 1, "précondition : l'accès par crochets est vu");
  assert.equal(lectures(`sb.from("performance_baselines").select("vma_kmh, tested_at"); const t: { vma_kmh?: number } = { vma_kmh: 1 };`), 0, "précondition : select, type et écriture ne sont pas des lectures");
  const fichiers = execSync("grep -rlE 'vma_kmh' src --include=*.ts --include=*.tsx || true", { encoding: "utf8" }).trim().split("\n").filter(Boolean);
  const lecteurs = fichiers.filter((f) => lectures(code(f)) > 0);
  assert.deepEqual(lecteurs.filter((f) => !PERMIS.includes(f)), [], "une lecture de vma_kmh brut est de retour");
  // Les sept endroits corrigés passent par la VMA commune.
  for (const f of ["src/app/dashboard/ghost-runner/page.tsx", "src/app/api/watch/push/route.ts", "src/app/api/admin/coach-analyze/route.ts",
    "src/app/api/admin/analyze-session/route.ts", "src/app/api/admin/generate-plan/route.ts", "src/app/api/admin/client-detail/route.ts"])
    assert.match(code(f), /getEffectiveVma\((supabase|admin), user(_id|!?\.id)\)/, `${f} ne passe plus par getEffectiveVma`);
  assert.match(code("src/components/ghost-runner/GhostRunner.tsx"), /const vmaEff: number \| null = effectiveVma \?\? null;/);
  // Sans VMA, aucun seuil fabriqué n'est écrit chez intervals.icu (l'allure CIBLE n'est pas un seuil mesuré).
  const push = code("src/app/api/watch/push/route.ts");
  assert.doesNotMatch(push, /1000 \/ \(targetSeconds \/ distanceKm\)/, "le seuil retombe sur l'allure cible de la séance");
  assert.match(push, /if \(vma != null && vma > 0\) \{\s*const thrMps = \(vma \* 0\.88\) \/ 3\.6;/, "un seuil est écrit sans VMA");
});

// ── 20/12/2026 : PLUS AUCUNE DONNÉE DE VMA, ESTIMER QUAND MÊME UNE VMA ─────────────
// Seize jours sans courir après un marathon : la règle du 16/12 effaçait tout. Choix retenu : après une
// COUPURE de 15 à 21 jours sans effort depuis, le dernier effort réel d'avant, moins 7 % (Coyle 1984 : −7 % à
// 21 jours), dit « estimée », pour l'écran ET le plan. Une blessure, un arrêt plus long ou en cours : à remesurer.
const avantCoupure = (n = 22) => [...footings(118, 40), course(70, 10, 2400), course(50, 10, 2460), ...footings(n, 1)];
const estimee = (km: number, sec: number) => Math.round(vma(km, sec) * (1 - BAISSE_APRES_REPRISE) * 10) / 10;

test("coupure de 17 jours, aucun effort depuis : VMA estimée = l'effort d'avant (le 2e meilleur) moins 7 %", () => {
  const r = vmaAffichee({ seances: avantCoupure(), baseline: null, profil: null, fcMax: FC, maintenant: M });
  assert.equal(r.reprise?.cause, "arret", "la coupure est vue");
  assert.equal(r.reprise?.le, jour(40)); assert.equal(r.reprise?.repriseLe, jour(22));
  assert.equal(BAISSE_APRES_REPRISE, 0.07, "la baisse sourcée (Coyle 1984 : −7 % à 21 jours)");
  assert.equal(r.vma, estimee(10, 2460), "le 2e meilleur effort d'avant (41'00), moins 7 %");
  assert.ok(r.vma > 0 && r.vma < vma(10, 2460), "plus lente que l'effort d'avant : jamais plus rapide");
  assert.deepEqual(r.source, { type: "avantReprise", date: jour(50), km: 10 }, "l'écran nomme la séance d'où vient l'estimation");
  // Le coach lit la MÊME VMA (`vmaDesSeances` → `effectiveVma`) : plus « à remesurer ».
  const e = effectiveVma({ fromRuns: r.vma, reprise: r.reprise, maintenant: M });
  assert.equal(e.aRemesurer, false); assert.equal(e.vma, r.vma);
});

test("après la coupure, un effort couru depuis la reprise l'emporte sur l'estimation", () => {
  const s = [...avantCoupure(), course(5, 10, 2700)];
  const r = vmaAffichee({ seances: s, baseline: null, profil: null, fcMax: FC, maintenant: M });
  assert.equal(r.source?.type, "seances", "l'effort d'après la reprise, mesuré");
  assert.equal(r.vma, vma(10, 2700), "même plus lent que l'estimation, la mesure prime");
});

test("pas d'estimation : arrêt de plus de 21 jours, arrêt en cours, blessure déclarée", () => {
  // 30 jours sans courir (J-50 → J-19) : la forme d'avant ne s'estime plus.
  const long = [...footings(118, 49), course(70, 10, 2400), course(60, 10, 2460), ...footings(18, 1)];
  const rl = vmaAffichee({ seances: long, baseline: null, profil: null, fcMax: FC, maintenant: M });
  assert.equal(rl.source?.type, "aRemesurer", `arrêt de plus de 21 jours : ${JSON.stringify(rl.reprise)}`);
  assert.equal(rl.vma, 0);
  // Toujours à l'arrêt (aucune course depuis 20 jours).
  const enCours = [...footings(118, 20), course(70, 10, 2400), course(50, 10, 2460)];
  const rc = vmaAffichee({ seances: enCours, baseline: null, profil: null, fcMax: FC, maintenant: M });
  assert.equal(rc.reprise?.enCours, true, "précondition : arrêt en cours");
  assert.equal(rc.source?.type, "aRemesurer", "pas repris : rien à estimer");
  // Blessure déclarée au J-12, des efforts avant, aucun après : la douleur peut être encore là.
  const blesse = [...footings(118, 1), course(40, 10, 2400), course(30, 10, 2460)];
  const rb = vmaAffichee({ seances: blesse, baseline: null, profil: null, fcMax: FC, blessureAu: jour(12), maintenant: M });
  assert.equal(rb.reprise?.cause, "blessure");
  assert.equal(rb.source?.type, "aRemesurer", "une blessure n'est pas une coupure : à remesurer");
});

test("bornes de l'arrêt : 21 jours sans courir → estimée, 22 → à remesurer (la durée de la source)", () => {
  assert.equal(ARRET_MAX_ESTIMABLE_JOURS, 21);
  // Dernière sortie au J-40, reprise au J-18 : 21 jours sans courir ; au J-17 : 22.
  const arret = (repriseLe: number) => [...footings(118, 41), course(70, 10, 2400), course(50, 10, 2460), footing(40), footing(repriseLe), ...footings(repriseLe - 1, 1)];
  const r21 = vmaAffichee({ seances: arret(18), baseline: null, profil: null, fcMax: FC, maintenant: M });
  assert.equal(r21.reprise?.repriseLe, jour(18)); assert.equal(r21.source?.type, "avantReprise", "21 jours : estimée");
  const r22 = vmaAffichee({ seances: arret(17), baseline: null, profil: null, fcMax: FC, maintenant: M });
  assert.equal(r22.reprise?.repriseLe, jour(17)); assert.equal(r22.source?.type, "aRemesurer", "22 jours : à remesurer");
});

test("douleur déclarée le jour de la dernière sortie (ou avant), puis 17 jours d'arrêt : à remesurer, pas d'estimation", () => {
  // « Je cours, j'ai mal, je le déclare, j'arrête » : l'arrêt, plus récent ou égal, est retenu comme reprise,
  // mais la forme d'avant la douleur ne se suppose pas (relecture du 20/12/2026).
  for (const n of [40, 41, 45]) {
    const r = vmaAffichee({ seances: avantCoupure(), baseline: null, profil: null, fcMax: FC, blessureAu: jour(n), maintenant: M });
    assert.equal(r.source?.type, "aRemesurer", `douleur déclarée au J-${n} : ${JSON.stringify(r.source)}`);
    assert.equal(r.vma, 0);
  }
  // Le coach lit la même règle : il passe la douleur déclarée à `vmaDesSeances` (sinon il estimerait seul).
  assert.match(code("src/lib/ai/coachContext.ts"), /vmaDesSeances\(seancesVma as never, fcMaxEst, now, repriseDeLaVma, blessureNonGuerieVma\)/, "le coach estime la VMA d'avant une douleur déclarée");
  // GUÉRIE (choix de Cyprien, 20/12/2026) : la même douleur, marquée « resolu », ne bloque plus l'estimation.
  const lignes = [{ data: { date: jour(41), etat: "resolu" } }];
  assert.equal(derniereBlessureNonGuerie(lignes), null, "une douleur guérie n'est plus « non guérie »");
  assert.equal(derniereBlessureNonGuerie([...lignes, { data: { date: jour(45), etat: "mieux" } }]), jour(45), "« mieux » n'est pas guérie");
  // Déclarée AVANT l'effort, aggravée APRÈS : datée par `majA`, elle bloque l'estimation.
  const aggravee = [{ data: { date: jour(100), etat: "pire", majA: jour(30) } }];
  assert.equal(derniereBlessureNonGuerie(aggravee), jour(30), "une douleur aggravée se date par sa mise à jour");
  const bloquee = vmaAffichee({ seances: avantCoupure(), baseline: null, profil: null, fcMax: FC, blessureAu: jour(100), blessureNonGuerieAu: derniereBlessureNonGuerie(aggravee), maintenant: M });
  assert.notEqual(bloquee.source?.type, "avantReprise", "douleur aggravée après l'effort : pas d'estimation");
  const gueri = vmaAffichee({ seances: avantCoupure(), baseline: null, profil: null, fcMax: FC, blessureAu: jour(41), blessureNonGuerieAu: derniereBlessureNonGuerie(lignes), maintenant: M });
  assert.equal(gueri.source?.type, "avantReprise", `douleur guérie : l'estimation revient (${JSON.stringify(gueri.source)})`);
  const active = vmaAffichee({ seances: avantCoupure(), baseline: null, profil: null, fcMax: FC, blessureAu: jour(41), blessureNonGuerieAu: jour(41), maintenant: M });
  assert.equal(active.source?.type, "aRemesurer", "douleur encore active : à remesurer");
  // Douleur déclarée PENDANT l'arrêt (J-30) ou après la reprise (J-10) : la reprise retenue devient la douleur.
  // Guérie, elle ne bloque pas l'estimation (on relit la coupure) ; non guérie, si.
  for (const n of [30, 10]) {
    const g = vmaAffichee({ seances: avantCoupure(), baseline: null, profil: null, fcMax: FC, blessureAu: jour(n), blessureNonGuerieAu: null, maintenant: M });
    assert.equal(g.reprise?.cause, "blessure", `précondition J-${n} : la douleur est la reprise retenue`);
    assert.equal(g.source?.type, "avantReprise", `douleur guérie au J-${n} : l'estimation revient (${JSON.stringify(g.source)})`);
    assert.equal(g.vma, estimee(10, 2460));
    const a = vmaAffichee({ seances: avantCoupure(), baseline: null, profil: null, fcMax: FC, blessureAu: jour(n), blessureNonGuerieAu: jour(n), maintenant: M });
    assert.equal(a.source?.type, "aRemesurer", `douleur non guérie au J-${n} : à remesurer`);
  }
  // Effort mesuré depuis la reprise (J-12, J-10), PUIS douleur guérie déclarée (J-5) : la mesure l'emporte.
  const mesure = [...avantCoupure(), course(12, 10, 2700), course(10, 10, 2700)];
  const m = vmaAffichee({ seances: mesure, baseline: null, profil: null, fcMax: FC, blessureAu: jour(5), blessureNonGuerieAu: null, maintenant: M });
  assert.equal(m.source?.type, "seances", `effort depuis la reprise masqué par une douleur guérie déclarée ensuite (${JSON.stringify(m.source)})`);
  assert.equal(m.vma, vma(10, 2700));
  // Douleur guérie SANS coupure : rien à estimer, la règle du 16/12 tient.
  const sansCoupure = vmaAffichee({ seances: [...footings(118, 1), course(40, 10, 2400), course(30, 10, 2460)], baseline: null, profil: null, fcMax: FC, blessureAu: jour(12), blessureNonGuerieAu: null, maintenant: M });
  assert.equal(sansCoupure.source?.type, "aRemesurer", "douleur guérie sans coupure : à remesurer");
  // Douleurs ILLISIBLES : supposées encore là, pas d'estimation (la panne remonte par `error`).
  assert.equal(DOULEUR_ILLISIBLE > jour(0), true);
  const panne = vmaAffichee({ seances: avantCoupure(), baseline: null, profil: null, fcMax: FC, blessureAu: null, blessureNonGuerieAu: DOULEUR_ILLISIBLE, maintenant: M });
  assert.equal(panne.source?.type, "aRemesurer", "douleurs illisibles : la VMA est estimée malgré la panne (elle doit rester à remesurer)");
  assert.match(code("src/lib/dashboard/seancesVma.ts"), /if \(r\.error\) return \{ blessureAu: null, blessureNonGuerieAu: DOULEUR_ILLISIBLE, error/, "une panne de lecture des douleurs n'interdit plus l'estimation");
  // Une douleur déclarée AVANT l'effort retenu (J-50) ne l'empêche pas : l'effort la suit, il a été couru guéri.
  const avant = vmaAffichee({ seances: avantCoupure(), baseline: null, profil: null, fcMax: FC, blessureAu: jour(60), maintenant: M });
  assert.equal(avant.source?.type, "avantReprise", "douleur antérieure à l'effort retenu : l'estimation tient");
});

test("l'effort estimé vient du DERNIER bloc d'entraînement : une coupure plus ancienne le borne", () => {
  // Efforts au J-100/J-99, 48 jours de creux, footings du J-50 au J-40, arrêt de 17 jours, reprise au J-22.
  const s = [course(100, 10, 2400), course(99, 10, 2460), ...footings(50, 40), ...footings(22, 1)];
  const r = vmaAffichee({ seances: s, baseline: null, profil: null, fcMax: FC, maintenant: M });
  assert.equal(r.reprise?.le, jour(40), "précondition : la coupure récente");
  assert.equal(r.source?.type, "aRemesurer", `l'effort d'avant le long creux ne revient pas à −7 % : ${JSON.stringify(r.source)}`);
});

test("chaque calcul de la VMA qui reçoit la douleur déclarée reçoit aussi son état « non guérie »", () => {
  const { execSync: ex } = { execSync };
  const fichiers = ex("grep -rl 'blessureAu' src", { encoding: "utf8" }).trim().split("\n")
    .filter((f) => !/vmaAffichee\.ts$|seancesVma\.ts$/.test(f));
  assert.ok(fichiers.length >= 12, `précondition : les lecteurs de la VMA (${fichiers.length})`);
  for (const f of fichiers) {
    const src = code(f);
    if (!/vmaAffichee\(\{/.test(src)) continue;
    assert.match(src, /blessureNonGuerieAu/, `${f} : la VMA y reçoit la douleur mais pas son état (guérie ou non)`);
  }
});

test("l'écran dit d'où vient l'estimation (5 langues) et la carte de l'accueil la cite", () => {
  const tr = code("src/lib/i18n/translations.ts");
  for (const cle of ["dash.vma.src.avantReprise", "dash.vma.confirmer"]) assert.equal((tr.match(new RegExp(`"${cle.replace(/\./g, "\\.")}":`, "g")) ?? []).length, 5, `${cle} : 5 langues`);
  assert.match(tr, /"dash\.vma\.src\.avantReprise": "Estimée d'après ta séance du \{d\} \(\{km\} km\), d'avant ta reprise, moins 7 %"/);
  const bento = code("src/components/dashboard/BentoDashboard.tsx");
  assert.match(bento, /sourceVma\.type === "avantReprise" && sourceVma\.date \? t\("dash\.vma\.src\.avantReprise"/, "la carte VMA ne cite plus la séance d'avant la coupure");
  assert.match(code("src/lib/indicateurs/fiches.ts"), /src\?\.type === "avantReprise" && src\.date \? \(d\.testVmaExclu \|\| sansEffort \? t\.srcAvantRepriseSansEffort : t\.srcAvantReprise\)\(/, "la fiche « Vitesse » ne dit plus d'où vient l'estimation");
  assert.match(code("src/lib/indicateurs/fiches.ts"), /const sansEffort = horsEffortDur\(d\) \|\| courseApproche\(d\);/, "le cadre de santé ne retire plus l'effort à fond");
});

console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
if (fails.length) { for (const f of fails) console.log("  ✗ " + f); process.exit(1); }
