/**
 * DEUX CASES, DEUX ACCORDS — ET PAS DE TRAITEMENT DE NUIT SANS ACCORD SANTÉ (30/11/2026).
 *
 * Audit RGPD du 30/11/2026 (B2 et I1) : une SEULE case valait acceptation des CGU, de la
 * politique ET du traitement des données de santé, avec une liste incomplète (ni antécédents
 * cardiaques, ni grossesse, ni poids, ni GPS, ni l'envoi à Google). RGPD art. 7(2) et
 * 9(2)(a) : le consentement santé doit être distinct, explicite et éclairé. Et les tâches de
 * fond (`/api/cron/sync-all`, `/api/cron/auto-coach`) traitaient tout compte relié ou
 * inscrit, accord enregistré ou non.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  aConsenti, champsConsentement, CONSENTEMENT_EFFACE, deuxAccords, champsAccordIA,
  VERSION_CONSENTEMENT, VERSION_CONSENTEMENT_EXIGEE,
} from "../src/lib/auth/consentement";
import { accordDuCompte, comptesAvecAccord, separerParAccord } from "../src/lib/auth/accordsComptes";
import { AUTH } from "../src/components/auth/authI18n";
import { LEGAL } from "../src/app/legalI18n";

let passed = 0; const fails: string[] = [];
async function test(nom: string, fn: () => void | Promise<void>) {
  try { await fn(); passed++; console.log(`  OK ${nom}`); }
  catch (e) { fails.push(`${nom} — ${(e as Error).message}`); console.log(`  ✗ ${nom}`); }
}
const code = (f: string) => readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "")
  .split("\n").map((l) => l.replace(/(^|[^:])\/\/.*$/, "$1")).join("\n");
const LANGUES = ["fr", "en", "de", "es", "pt"] as const;

async function main() {
  await test("l'accord de l'ANCIENNE case unique ne vaut plus : tout le monde repasse par /consentement", () => {
    assert.ok(VERSION_CONSENTEMENT_EXIGEE > "2026-10-11", "la version exigée n'a pas monté : les accords de la case unique restent valables");
    assert.ok(VERSION_CONSENTEMENT >= VERSION_CONSENTEMENT_EXIGEE, "la version écrite est plus ancienne que la version exigée : personne ne pourrait passer");
    const ancien = { consentement_sante_le: "2026-10-12T08:00:00.000Z", consentement_sante_via: "inscription", consentement_version: "2026-10-11" };
    assert.equal(aConsenti(ancien), false, "un accord de la version 2026-10-11 (case unique) est encore accepté");
    assert.equal(aConsenti({ consentement_sante_le: "2026-11-30T08:00:00.000Z" }), false, "un accord SANS version est accepté");
    assert.equal(aConsenti({ consentement_sante_le: "2026-11-30T08:00:00.000Z", consentement_version: "n'importe" }), false, "une version illisible est acceptée");
    assert.equal(aConsenti({ consentement_version: VERSION_CONSENTEMENT }), false, "une version sans date d'accord est acceptée");
    assert.equal(aConsenti(champsConsentement("ecran")), true, "un accord donné maintenant est refusé");
    const ch = champsConsentement("inscription", new Date("2026-11-30T09:00:00Z"));
    assert.equal(ch.consentement_cgu_le, "2026-11-30T09:00:00.000Z", "l'accord aux CGU n'est pas daté à part");
    assert.equal(ch.consentement_sante_le, "2026-11-30T09:00:00.000Z", "l'accord santé n'est pas daté");
    assert.equal(ch.consentement_version, VERSION_CONSENTEMENT);
    // Il efface aussi l'accord IA (06/12/2026) : un compte réinscrit repart sans aucun accord.
    assert.deepEqual(Object.keys(CONSENTEMENT_EFFACE).sort(), [...Object.keys(ch), ...Object.keys(champsAccordIA(true))].sort(), "CONSENTEMENT_EFFACE oublie un champ");
  });

  await test("le serveur exige les DEUX cases, chacune par un `true` strict", () => {
    assert.equal(deuxAccords({ accordCgu: true, accordSante: true }), true);
    for (const c of [{ accordCgu: true }, { accordSante: true }, { accordCgu: true, accordSante: false }, { accordCgu: "true", accordSante: true }, { accordCgu: 1, accordSante: 1 }, {}, null, undefined, { accord: true }]) {
      assert.equal(deuxAccords(c as never), false, `accepté : ${JSON.stringify(c)}`);
    }
    for (const f of ["src/app/api/auth/confirmation/route.ts", "src/app/api/auth/consentement/route.ts"]) {
      const src = code(f);
      assert.match(src, /if \(!deuxAccords\(corps\)\)/, `${f} n'exige plus les deux accords`);
      assert.doesNotMatch(src, /accord !== true/, `${f} se contente encore de l'ancienne case unique`);
      assert.ok(src.indexOf("deuxAccords(corps)") < src.indexOf("champsConsentement("), `${f} enregistre l'accord avant de vérifier les cases`);
    }
  });

  await test("deux cases distinctes, jamais pré-cochées, à l'inscription ET sur /consentement", () => {
    const cases = code("src/components/auth/CasesAccord.tsx");
    const inputs = [...cases.matchAll(/<input\b[^>]*>/g)].map((m) => m[0]);
    assert.equal(inputs.length, 2, `${inputs.length} case(s) au lieu de deux`);
    for (const i of inputs) {
      assert.match(i, /type="checkbox"/);
      assert.doesNotMatch(i, /defaultChecked|checked=\{true\}/, "une case est pré-cochée");
    }
    assert.match(inputs[0], /checked=\{cgu\}/, "la première case n'est pas celle des CGU");
    assert.match(inputs[1], /checked=\{sante\}/, "la seconde case n'est pas celle de la santé");
    assert.match(cases, /\{S\.consentSante\}/, "la case santé n'affiche pas son texte");
    assert.match(cases, /S\.consentRetrait\.replace\("\{email\}", EDITEUR\.email\)/, "la case santé ne dit plus comment retirer l'accord");
    for (const f of ["src/app/(auth)/signup/page.tsx", "src/app/(auth)/consentement/page.tsx"]) {
      const src = code(f);
      assert.match(src, /<CasesAccord\b/, `${f} n'utilise plus les deux cases`);
      assert.match(src, /const \[accordCgu, setAccordCgu\] = useState\(false\)/, `${f} : case CGU pré-cochée ou absente`);
      assert.match(src, /const \[accordSante, setAccordSante\] = useState\(false\)/, `${f} : case santé pré-cochée ou absente`);
      assert.doesNotMatch(src, /\{L\.consentPost\}|\{S\.consentPost\}/, `${f} rend encore l'ancienne case unique`);
    }
  });

  await test("le texte : les CGU d'un côté, la santé de l'autre, éclairée, dans les 5 langues", () => {
    const sante = /santé|health|Gesundheit|salud|saúde/i;
    for (const lg of LANGUES) {
      const S = AUTH[lg].signup;
      const caseCgu = `${S.consentPre}${S.cgu}${S.consentMid}${S.privacy}${S.consentPost}`;
      assert.doesNotMatch(caseCgu, sante, `${lg} : la case des CGU parle encore des données de santé`);
      assert.match(S.consentSante, sante, `${lg} : la case santé ne dit pas qu'il s'agit de données de santé`);
      for (const mot of ["Google", "Gemini", "GPS"]) assert.ok(S.consentSante.includes(mot), `${lg} : la case santé ne mentionne pas ${mot}`);
      assert.match(S.consentSante, /VFC|HRV/, `${lg} : la VFC n'est pas citée`);
      assert.ok(S.consentRetrait.includes("{email}"), `${lg} : le retrait par e-mail a disparu`);
      assert.ok(S.consentRetrait.includes("›"), `${lg} : le retrait ne dit plus OÙ (Paramètres › …)`);
      const C = AUTH[lg].consentement;
      assert.ok(C.intro && C.relance, `${lg} : textes de /consentement incomplets`);
    }
    const fr = AUTH.fr.signup.consentSante;
    for (const mot of ["fréquence cardiaque", "sommeil", "poids", "douleurs", "cardiaques", "grossesse"]) {
      assert.ok(fr.includes(mot), `fr : la case santé ne cite pas « ${mot} »`);
    }
  });

  await test("Google : le cookie vaut la version du texte, pas « 1 »", () => {
    const cb = code("src/app/auth/callback/route.ts");
    assert.match(cb, /jar\.get\(COOKIE_ACCORD\)\?\.value === VERSION_CONSENTEMENT/, "un cookie posé par l'ancienne case unique serait encore enregistré");
  });

  await test("comptesAvecAccord : lit l'accord des SEULS comptes demandés, ne garde que l'accord en vigueur, et ne devine rien en panne", async () => {
    const bon = champsConsentement("ecran");
    const ancien = { consentement_sante_le: "2026-10-12T08:00:00.000Z", consentement_version: "2026-10-11" };
    const comptes: Record<string, Record<string, unknown>> = { a: bon, b: ancien, c: {}, d: bon };
    const lus: string[] = [];
    type Rep = { data: { user: { id: string; app_metadata: Record<string, unknown> } | null }; error: { message: string; status?: number; code?: string } | null };
    const faux = (panne: (id: string) => Rep["error"] | null) => ({ auth: { admin: { getUserById: async (id: string): Promise<Rep> => {
      lus.push(id);
      const e = panne(id);
      if (e) return { data: { user: null }, error: e };
      if (!(id in comptes)) return { data: { user: null }, error: { message: "User not found", status: 404, code: "user_not_found" } };
      return { data: { user: { id, app_metadata: comptes[id] } }, error: null };
    } } } }) as unknown as SupabaseClient;
    const r = await comptesAvecAccord(faux(() => null), ["a", "b", "c", "d", "efface", "a"]);
    assert.ok(r.ok, "lecture refusée sans panne");
    if (r.ok) assert.deepEqual([...r.ids].sort(), ["a", "d"], "un compte sans accord en vigueur est retenu, ou un bon est perdu");
    assert.deepEqual([...lus].sort(), ["a", "b", "c", "d", "efface"], "des comptes hors du lot sont lus, ou un compte est lu deux fois");
    assert.deepEqual(await accordDuCompte(faux(() => null), "efface"), { etat: "sans_accord" }, "un compte effacé d'Auth (404) n'est pas « sans accord »");
    const passagere = await comptesAvecAccord(faux((id) => (id === "c" ? { message: "upstream request timeout", status: 504 } : null)), ["a", "c"]);
    assert.deepEqual([passagere.ok, !passagere.ok && passagere.passager], [false, true], "une passerelle en panne vaut « accord donné », ou passe pour un refus durable");
    const durable = await comptesAvecAccord(faux((id) => (id === "a" ? { message: "Database error finding user", status: 500, code: "unexpected_failure" } : null)), ["a", "d"]);
    assert.deepEqual([durable.ok, !durable.ok && durable.passager], [false, false], "une panne durable vaut « accord donné », ou passe pour un incident passager");
    const leve = { auth: { admin: { getUserById: async () => { throw new Error("@supabase/auth-js: Expected parameter to be UUID but is not"); } } } } as unknown as SupabaseClient;
    assert.equal((await accordDuCompte(leve, "x")).etat, "panne", "une exception vaut « accord donné »");
    const { traites, sautes } = separerParAccord([{ id: "a" }, { id: "b" }, { id: "inconnu" }], new Set(["a"]));
    assert.deepEqual(traites.map((p) => p.id), ["a"]);
    assert.equal(sautes, 2);
  });

  await test("les tâches de nuit et les alertes lisent l'accord AVANT de traiter, et journalisent les comptes sautés", () => {
    for (const [f, lecture, appel] of [
      ["src/app/api/cron/sync-all/route.ts", "await comptesAvecAccord(admin, tranche.map(", "syncAndCoachForUser("],
      ["src/app/api/cron/auto-coach/route.ts", "await comptesAvecAccord(admin, (profiles", "autoCoachForUser("],
      ["src/app/api/webhooks/intervals/route.ts", "await accordDuCompte(admin, r.userId)", "await synchroniser(admin"],
    ] as const) {
      const src = code(f);
      const iLecture = src.indexOf(lecture);
      const iAppel = src.indexOf(appel);
      assert.ok(iLecture > 0 && iLecture < iAppel, `${f} : l'accord n'est plus lu avant de traiter les comptes`);
      assert.match(src, /journaliserEchecUneFois\(admin, \{[^}]*message: MESSAGE_SANS_ACCORD/, `${f} : les comptes sautés ne sont plus journalisés`);
      assert.doesNotMatch(src, /listUsers/, `${f} relit toute la liste des comptes à chaque passage`);
    }
    assert.match(code("src/app/api/cron/auto-coach/route.ts"), /const aFaire = aTraiterCetteNuit\(traites, dejaFaits\);/, "auto-coach parcourt encore TOUS les profils");
  });

  await test("la politique de confidentialité décrit les deux cases et le retrait, dans les 5 langues", () => {
    for (const lg of LANGUES) {
      const s4 = LEGAL[lg].privacy.sections.find((s) => /^4\./.test(s.title));
      assert.ok(s4?.list, `${lg} : section 4 introuvable`);
      const texte = s4!.list!.join(" ");
      assert.match(texte, /Gemini/, `${lg} : l'envoi à Google (Gemini) n'est pas dit dans les bases légales`);
      assert.match(texte, /9/, `${lg} : l'article 9 n'est pas cité`);
      assert.match(texte, /›/, `${lg} : le chemin du retrait n'est pas donné`);
      assert.ok(texte.includes("contact@pacevo.fr"), `${lg} : l'adresse de retrait manque`);
    }
  });

  console.log(`\n${passed} test(s) du consentement santé passé(s), ${fails.length} échec(s)`);
  if (fails.length) { for (const f of fails) console.log(`  ✗ ${f}`); process.exit(1); }
}

main().catch((e) => { console.error(e); process.exit(1); });
