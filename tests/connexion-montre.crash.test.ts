/**
 * CRASH-TEST DU BRANCHEMENT DE LA MONTRE (12/10/2026).
 *
 * Demandé par Cyprien avant qu'un ami branche son Apple Watch : « fais plein de crash
 * tests, et teste avec COROS et Suunto ». Sans le matériel, on ne porte pas de COROS. On
 * jette en revanche sur CHAQUE maillon du chemin tout ce qu'un vrai client, un vrai serveur
 * ou une vraie panne peuvent produire :
 *
 *  1 à 3 (clé collée, réponse à la clé, verdict du suivi) : retirées le 02/12/2026 avec le
 *     collage de clé (OAuth seulement) ;
 *  4. CHAQUE MARQUE × CHAQUE LANGUE — aucun texte vide, aucune variable oubliée ;
 *  5. LES DONNÉES DE CHAQUE MARQUE — qui est reconnu, quel message, quel format de séance.
 *
 * Trois défauts trouvés en l'écrivant, corrigés avant la mise en ligne :
 *  · « Activités détectées — tout est prêt » s'affichait après une synchronisation VIDE ;
 *  · un porteur d'Apple Watch relié par Intervals Companion lisait « cette montre ne peut
 *    pas recevoir de séance » (l'appareil s'appelle « Intervals Companion », pas « Apple ») ;
 *  · en cas de panne d'intervals.icu, un identifiant mal saisi était enregistré tel quel —
 *    et « .. » saisi comme identifiant envoyait la requête ailleurs dans l'API.
 *
 *   npx tsx tests/connexion-montre.crash.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { MARQUES, type Marque } from "../src/app/onboarding/marquesMontre";
import { OB } from "../src/app/onboarding/onboardingI18n";
import {
  lectureDe, estAppleWatch, viaCompanion, messageLecture, montreDe, metriquesMixtesSupportees,
  buildWorkoutDescription,
} from "../src/lib/watch/intervals";

let passes = 0; let cas = 0; const echecs: string[] = [];
async function test(nom: string, fn: () => void | Promise<void>) {
  try { await fn(); passes++; console.log(`  ✓ ${nom}`); }
  catch (e) { echecs.push(`${nom} — ${(e as Error).message}`); console.log(`  ✗ ${nom}`); }
}
// Générateur pseudo-aléatoire À GRAINE : un échec se rejoue à l'identique.
function mulberry32(a: number) {
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const hasard = mulberry32(20261012);
const codeNu = (f: string) => readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "")
  .split("\n").map((l) => l.replace(/(^|[^:])\/\/.*$/, "$1")).join("\n");

async function main() {
  // Sections 1 à 3 (clé collée, réponse à la clé, verdict du suivi) retirées le 02/12/2026 :
  // Pacevo ne recueille plus de clé API (conditions d'API d'intervals.icu, OAuth seulement,
  // tests/intervals-conditions.test.ts) et le suivi qui les suivait n'existe plus.

  console.log("\n4. CHAQUE MARQUE × CHAQUE LANGUE");
  const LANGUES = ["fr", "en", "de", "es", "pt"] as const;
  /** Le même `tr` que la page : TOUTES les occurrences d'une variable sont remplacées. */
  const trDe = (lang: (typeof LANGUES)[number]) => (k: string, v?: Record<string, string | number>) => {
    let s = OB[lang][k];
    if (typeof s !== "string") throw new Error(`${lang}.${k} manque`);
    if (v) for (const key in v) s = s.split(`{${key}}`).join(String(v[key]));
    return s;
  };
  /** Tout ce que l'étape affiche pour une marque — dans l'ordre de l'écran. */
  const textesDe = (m: Marque, tr: ReturnType<typeof trDe>): string[] => {
    const communs = ["mQ", "mQAide", "mAutre", "mAutreEx", "mAucune",
      "mEtape3OAuth", "mOAuthIntro", "mPasDeCompte", "mOAuthBouton", "mOAuthEnCours", "mAutorise", "mDejaReliee", "mCherche", "mOAuthIndispo", "mOAuthChargement",
      "tSaveError", "wFinish", "wSkip2"].map((k) => tr(k));
    if (m.chemin === "aucun") return [...communs, tr("mAucuneTxt")];
    if (m.chemin === "companion") {
      return [...communs, tr("mEtape2Apple"), ...["mAppleIntro", "mAppleStore", "mAppleQr", "mAppleQrLabel", "mAppleDans",
        "mApple1", "mApple2", "mApple3", "mApple4", "mAppleEnvoiTitre", "mAppleEnvoiTxt", "mAuto1", "mAuto2", "mAuto3", "mAuto4",
        "mAppleApres", "mEnsuiteApple", "w1Done"].map((k) => tr(k))];
    }
    const n = m.nom;
    return [...communs,
      n ? tr("mEtape2Lien", { m: n }) : tr("wStep2"),
      n ? tr("mEnsuite", { m: n }) : tr("mEnsuiteAutre"),
      n ? tr("mLienOuvre", { m: n }) : tr("mLienOuvreAutre"),
      n ? tr("mCompteMarque", { m: n }) : tr("mCompteAutre"),
      n ? tr("mCoche", { m: n }) : tr("mCocheAutre"),
      tr("w1Perm1"), tr("w1Perm2"), ...(m.recoit ? [tr("w1Perm4")] : []), tr("w1Perm3"),
      ...(m.recoit ? [] : [tr("mPolar")]), tr("w1Open"), tr("w1Done")];
  };

  await test(`${MARQUES.length} marques × ${LANGUES.length} langues : aucun texte vide, aucune variable oubliée`, () => {
    for (const lang of LANGUES) for (const m of MARQUES) {
      const textes = textesDe(m, trDe(lang));
      for (const t of textes) {
        cas++;
        assert.ok(t.trim().length > 0, `${lang}/${m.id} : texte vide`);
        assert.ok(!/[{}]/.test(t), `${lang}/${m.id} : variable non remplacée — ${t}`);
        assert.ok(!/\bundefined\b|\bnull\b|\bNaN\b/.test(t), `${lang}/${m.id} : ${t}`);
      }
      if (m.nom && m.chemin === "connexion") {
        const tr = trDe(lang);
        for (const k of ["mEtape2Lien", "mEnsuite", "mLienOuvre", "mCompteMarque", "mCoche"]) {
          assert.ok(tr(k, { m: m.nom }).includes(m.nom), `${lang}/${m.id} : « ${k} » ne nomme pas la marque`);
        }
        // « ton compte {m} » cite DEUX fois la marque : les deux sont remplacées.
        assert.ok(tr("mCompteMarque", { m: m.nom }).split(m.nom).length >= 3, `${lang}/${m.id} : une seule occurrence remplacée`);
      }
    }
  });

  await test("Polar ne voit jamais la case « envoyer les entraînements » ; les autres montres, toujours", () => {
    for (const lang of LANGUES) for (const m of MARQUES.filter((x) => x.chemin === "connexion")) {
      cas++;
      const tr = trDe(lang);
      const a = textesDe(m, tr).includes(tr("w1Perm4"));
      assert.equal(a, m.recoit, `${lang}/${m.id}`);
    }
  });

  // ── 5. LES DONNÉES DE CHAQUE MARQUE ──────────────────────────────────────────
  console.log("\n5. LES DONNÉES DE CHAQUE MARQUE");
  // Ce qu'intervals.icu renvoie pour chaque marque : le réglage d'envoi du compte, et
  // l'appareil déclaré par les séances. « Intervals Companion » : relevé sur le forum
  // intervals.icu (sujet 124208, message du 03/08/2026).
  const PROFILS: { marque: string; reglages: Record<string, unknown>; appareil: string; source: string; montre: string | null; message: string }[] = [
    { marque: "Garmin", reglages: { icu_garmin_upload_workouts: true }, appareil: "Garmin Forerunner 165", source: "GARMIN_CONNECT", montre: "Garmin", message: "acc.readonly" },
    { marque: "COROS", reglages: { coros_upload_workouts: true }, appareil: "COROS PACE 3", source: "COROS", montre: "Coros", message: "acc.readonly" },
    { marque: "Suunto", reglages: { suunto_upload_workouts: true }, appareil: "Suunto Race S", source: "SUUNTO", montre: "Suunto", message: "acc.readonly" },
    { marque: "Wahoo", reglages: { wahoo_upload_workouts: true }, appareil: "ELEMNT RIVAL", source: "WAHOO", montre: "Wahoo", message: "acc.readonly" },
    { marque: "Amazfit", reglages: { zepp_upload_workouts: true }, appareil: "Amazfit T-Rex 3", source: "ZEPP", montre: "Amazfit", message: "acc.readonly" },
    { marque: "Huawei", reglages: { huawei_upload_workouts: true }, appareil: "HUAWEI WATCH GT 5", source: "HUAWEI", montre: "Huawei", message: "acc.readonly" },
    { marque: "Polar", reglages: { polar_sync_activities: true }, appareil: "Polar Vantage V3", source: "POLAR", montre: null, message: "acc.readonly" },
    { marque: "Apple (Companion)", reglages: {}, appareil: "Intervals Companion", source: "UPLOAD", montre: null, message: "acc.companion" },
    { marque: "Apple (nom de montre)", reglages: {}, appareil: "Apple Watch Ultra 2", source: "UPLOAD", montre: null, message: "acc.apple" },
    { marque: "Apple (minuscules)", reglages: {}, appareil: "apple watch series 9", source: "UPLOAD", montre: null, message: "acc.apple" },
  ];

  await test("chaque marque est reconnue comme il faut : montre prête, et message quand on lit seulement", () => {
    for (const p of PROFILS) {
      cas++;
      assert.equal(montreDe(p.reglages)?.nom ?? null, p.montre, `${p.marque} : montre prête`);
      const l = lectureDe([{ device_name: p.appareil, source: p.source, start_date_local: "2026-10-11T07:00:00" }]);
      assert.equal(messageLecture(l), p.message, `${p.marque} : message`);
    }
  });

  await test("LE DÉFAUT CORRIGÉ : l'Apple Watch reliée par Intervals Companion n'est plus « une montre qui ne peut pas recevoir »", () => {
    cas += 3;
    const l = lectureDe([{ device_name: "Intervals Companion", source: "UPLOAD" }]);
    assert.ok(viaCompanion(l));
    assert.equal(messageLecture(l), "acc.companion");
    assert.ok(!estAppleWatch(l), "estAppleWatch garde son sens : le NOM de l'appareil dit Apple");
  });

  await test("le Ghost Runner choisit son message par `messageLecture`, aux deux endroits, et le texte existe en 5 langues", () => {
    const src = codeNu("src/components/ghost-runner/GhostRunner.tsx");
    assert.equal((src.match(/tg\(messageLecture\(watchStatus\.lecture\)/g) ?? []).length, 2, "un des deux messages ne passe plus par messageLecture");
    assert.ok(!/estAppleWatch\(watchStatus\.lecture\) \? "acc\.apple" : "acc\.readonly"/.test(src), "l'ancien choix à deux messages est revenu");
    const dico = readFileSync("src/components/ghost-runner/ghostI18n.tsx", "utf8");
    assert.equal((dico.match(/"acc\.companion": "/g) ?? []).length, 5, "« acc.companion » manque dans une langue");
  });

  await test("200 activités hostiles : la lecture de l'appareil ne casse jamais", () => {
    const valeurs: unknown[] = [null, undefined, "", "   ", 42, {}, [], "Intervals Companion", "APPLE WATCH", "x".repeat(5000), "🙂", "<b>Garmin</b>"];
    for (let i = 0; i < 200; i++) {
      cas++;
      const pick = () => valeurs[Math.floor(hasard() * valeurs.length)];
      const acts = Array.from({ length: Math.floor(hasard() * 4) }, () => ({ device_name: pick(), source: pick(), start_date_local: pick() }));
      const l = lectureDe(acts as Record<string, unknown>[]);
      assert.ok(["acc.companion", "acc.apple", "acc.readonly"].includes(messageLecture(l)));
    }
  });

  // Le format de la séance envoyée : Garmin seule lit les métriques mixtes ; une Apple Watch
  // (aucun réglage d'envoi chez intervals.icu → montre inconnue) reçoit EXACTEMENT le format
  // universel tout-allure d'une COROS, que l'app Companion convertit.
  const SEANCES = [
    { title: "Footing en endurance", detail: "45 min en endurance fondamentale", type: "Endurance" },
    { title: "VMA courte", detail: "10×400 m à 3'45/km, récup 1 min", type: "VMA" },
    { title: "Seuil", detail: "3×10 min à 4'20/km, récup 2 min", type: "Seuil" },
    { title: "Sortie longue", detail: "1h40 en endurance", type: "Sortie longue" },
    { title: "Allure spécifique objectif", detail: "3×15 min à 4'30/km", type: "Spécifique" },
    { title: "Côtes", detail: "8×1 min en côte, récup descente", type: "Côtes" },
  ];

  await test("chaque marque reçoit une séance construite, et l'Apple Watch le format universel d'une COROS", () => {
    for (const s of SEANCES) {
      const coros = buildWorkoutDescription(s.title, s.detail, s.type, "Marathon de Lille", 17, 15, 10, "Coros");
      for (const montre of ["Garmin", "Coros", "Suunto", "Wahoo", "Amazfit", "Huawei", null]) {
        cas++;
        const b = buildWorkoutDescription(s.title, s.detail, s.type, "Marathon de Lille", 17, 15, 10, montre);
        assert.ok(b && b.description.trim().length > 0, `${montre ?? "Apple"} / ${s.title} : séance vide`);
        assert.equal(metriquesMixtesSupportees(montre), montre === "Garmin");
        if (montre === null) assert.equal(b!.description, coros!.description, `Apple ≠ COROS sur « ${s.title} »`);
      }
    }
  });

  console.log(`\n${passes} crash-test(s) passé(s), ${echecs.length} échec(s) · ${cas.toLocaleString("fr-FR")} cas passés au crible`);
  if (echecs.length) { for (const e of echecs) console.log("  ✗ " + e); process.exit(1); }
}
main();
