/**
 * GARDE — la case Cloudflare « Vérifiez que vous êtes humain » disparaît dans l'appli des stores et
 * reste sur le site (demande de Cyprien, 22/12/2026, captures de l'iPhone simulé).
 *
 * Deux façons de mal faire : cacher la case sans changer le serveur (plus personne ne se connecte
 * dans l'appli, GoTrue exige un jeton), ou croire l'appli sur parole (sa signature s'imite, le site
 * perdrait sa protection). D'où des plafonds, au-delà desquels la case revient.
 *
 *   npx tsx tests/captcha-appli.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dispenseAppli, dispenseConnexion, PAR_IP, EN_TOUT, EN_TOUT_JOUR, E_MAILS_JOUR, PAR_ADRESSE, FENETRE_MS } from "../src/lib/auth/antiRobotAppli";
import { JETON_APPLI } from "../src/lib/auth/jetonAppli";
import { AUTH } from "../src/components/auth/authI18n";
import { captchaDispense, exigerCaptchaAppli, jetonPourEnvoi, type TurnstileRef } from "../src/components/auth/Turnstile";
import { toast } from "sonner";

let passes = 0;
const fails: string[] = [];
async function test(nom: string, fn: () => void | Promise<void>): Promise<void> {
  try { await fn(); passes++; console.log(`  ✓ ${nom}`); }
  catch (e) { fails.push(nom); console.log(`  ✗ ${nom}\n      ${e instanceof Error ? e.message : String(e)}`); }
}
function code(f: string): string {
  return readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").split("\n").map((l) => l.replace(/(^|[^:"'`])\/\/.*$/, "$1")).join("\n");
}
const APPLI = "Mozilla/5.0 (iPhone) PacevoApp";
const SITE = "Mozilla/5.0 (Macintosh) Safari/605";
const requete = (ua: string, ip = "1.1.1.1") => new Request("https://pacevo.fr/x", { headers: { "user-agent": ua, "x-forwarded-for": ip } });
/** Un compteur en mémoire à la place de la base. */
function compteur() {
  const n = new Map<string, number>();
  const f = async (_a: unknown, cle: string, max: number) => { const v = (n.get(cle) ?? 0) + 1; n.set(cle, v); return v <= max; };
  return { n, f: f as unknown as Parameters<typeof dispenseAppli>[4] };
}
const admin = {} as Parameters<typeof dispenseAppli>[2];
function navigateur(ua: string) {
  (globalThis as { window?: unknown }).window = { location: { pathname: "/login" } };
  Object.defineProperty(globalThis, "navigator", { value: { userAgent: ua }, configurable: true, writable: true });
}

void (async () => {
  await test("serveur : seule l'appli est dispensée, jamais le site ni un autre jeton", async () => {
    const c = compteur();
    assert.equal(await dispenseAppli(requete(APPLI), JETON_APPLI, admin, "r", c.f), true);
    assert.equal(await dispenseAppli(requete(SITE), JETON_APPLI, admin, "r", c.f), false, "un navigateur du site évite la case");
    for (const j of [null, undefined, "", "autre", 1]) assert.equal(await dispenseAppli(requete(APPLI), j, admin, "r", c.f), false);
  });

  await test("serveur : un même réseau s'arrête au plafond, sans épuiser la part des autres", async () => {
    const c = compteur();
    let ok = 0;
    for (let i = 0; i < PAR_IP + 200; i++) if (await dispenseAppli(requete(APPLI), JETON_APPLI, admin, "r", c.f)) ok++;
    assert.equal(ok, PAR_IP);
    assert.equal(await dispenseAppli(requete(APPLI, "2.2.2.2"), JETON_APPLI, admin, "r", c.f), true, "un seul réseau a épuisé la part de tous");
  });

  await test("serveur : un robot qui change d'adresse IP s'arrête au plafond général", async () => {
    const c = compteur();
    let ok = 0;
    for (let i = 0; i < EN_TOUT + 50; i++) if (await dispenseAppli(requete(APPLI, `9.9.${i}.1`), JETON_APPLI, admin, "r", c.f)) ok++;
    assert.equal(ok, EN_TOUT);
  });

  await test("serveur : plafond sur 24 h, même quand la fenêtre de 10 minutes se recharge", async () => {
    const c = compteur();
    let ok = 0;
    for (let i = 0; i < EN_TOUT_JOUR + 50; i++) {
      if (i % EN_TOUT === 0) for (const k of [...c.n.keys()]) if (k.startsWith("appli-total:")) c.n.delete(k); // nouvelle fenêtre
      if (await dispenseAppli(requete(APPLI, `8.8.${i}.1`), JETON_APPLI, admin, "r", c.f)) ok++;
    }
    assert.equal(ok, EN_TOUT_JOUR);
    assert.ok(PAR_IP <= 10 && EN_TOUT <= 60 && EN_TOUT_JOUR <= 200 && PAR_ADRESSE <= 10 && FENETRE_MS >= 600_000, "un plafond a été relevé sans décision");
  });

  await test("serveur : les routes qui envoient un e-mail partagent un plafond du jour, sous le quota d'envoi", async () => {
    const c = compteur();
    let ok = 0;
    const routes = ["confirmation", "reset", "proposer", "helloasso"];
    for (let i = 0; i < 160; i++) if (await dispenseAppli(requete(APPLI, `5.5.${i}.1`), JETON_APPLI, admin, routes[i % 4], c.f)) ok++;
    assert.equal(ok, E_MAILS_JOUR);
    assert.ok(2 * E_MAILS_JOUR <= 50, "un robot pourrait vider le quota d'e-mails (100 par jour)");
  });

  await test("connexion : un compte visé depuis plusieurs réseaux s'arrête à son plafond, les autres passent", async () => {
    const c = compteur();
    let ok = 0;
    for (let i = 0; i < PAR_ADRESSE + 10; i++) if (await dispenseConnexion(requete(APPLI, `7.7.${i}.1`), JETON_APPLI, admin, "a@b.fr", c.f)) ok++;
    assert.equal(ok, PAR_ADRESSE);
    assert.equal(await dispenseConnexion(requete(APPLI, "6.6.6.6"), JETON_APPLI, admin, "c@d.fr", c.f), true);
    assert.equal(await dispenseConnexion(requete(SITE, "6.6.6.7"), JETON_APPLI, admin, "c@d.fr", c.f), false);
  });

  await test("chaque route compte la dispense, puis retombe sur le contrôle normal", () => {
    for (const [f, nom] of [["auth/confirmation", "confirmation"], ["auth/reset", "reset"], ["courses/proposer", "proposer"], ["courses/helloasso", "helloasso"]]) {
      assert.match(code(`src/app/api/${f}/route.ts`), new RegExp(`if \\(!\\(await dispenseAppli\\(req, (corps\\.)?captcha, (limiteurAdmin|admin), "${nom}"\\)\\)\\)\\s*if \\(\\(await controlerCaptcha\\(`), `${f} : dispense absente ou sans repli`);
    }
    assert.doesNotMatch(code("src/app/api/auth/statut/route.ts"), /dispenseAppli/, "« cette adresse a-t-elle un compte ? » répond sans Cloudflare");
    const mdp = code("src/app/api/auth/mot-de-passe/route.ts");
    assert.match(mdp, /if \(captcha !== JETON_APPLI\) return verifierMotDePasseActuel\(email, motActuel, captcha\);\s*if \(!\(await dispenseAppli\([^)]*\)\)\) return "captcha";/);
  });

  await test("connexion de l'appli : plafonds AVANT le mot de passe, garde 2FA, aucun secret renvoyé", () => {
    const r = code("src/app/api/auth/connexion-appli/route.ts");
    const a = r.indexOf("if (!(await dispenseConnexion(req, captcha, admin, adresse))) {"), s = r.indexOf(".signInWithPassword(");
    assert.ok(a > 0 && s > a, "le mot de passe est essayé avant les plafonds");
    assert.match(r.slice(a, s), /return NextResponse\.json\(\{ ok: false, error: "captcha_refuse" \}, \{ status: 400 \}\)/);
    assert.match(r, /const supabase = await createClient\(\);/);
    assert.match(r, /persistSession: false/);
    assert.match(r, /if \(!REFUS_ORDINAIRES\.has\(code \?\? ""\) && !estErreurTransitoire\(error, error\?\.status\)\) \{\s*await noter\(/, "une panne de la connexion de l'appli ne laisse aucune trace");
    assert.doesNotMatch(r.slice(r.indexOf("REFUS_ORDINAIRES"), r.indexOf("]")), /captcha_failed/);
    assert.deepEqual(r.match(/NextResponse\.json\(\{ ok: true[^)]*\)/g), ["NextResponse.json({ ok: true })"], "la réponse porte autre chose que « ok »");
    assert.match(r, /const \{ error: e \} = await supabase\.auth\.setSession\(.*\);\s*if \(e\) \{\s*await noter\([\s\S]*?\);\s*return NextResponse\.json\(\{ ok: false/, "une session non posée passe pour une réussite");
  });

  const widget = { current: { jetonFrais: () => "jeton-cloudflare" } as unknown as TurnstileRef };
  const m = { attente: "", cocher: "", indisponible: "", delai: "" };
  (toast as unknown as Record<string, unknown>).error = () => "";

  await test("site : le jeton de Cloudflare part toujours, et rien ne peut l'éteindre", async () => {
    navigateur(SITE);
    assert.equal(captchaDispense(), false);
    exigerCaptchaAppli(); // sans effet hors de l'appli
    assert.equal(await jetonPourEnvoi(widget, null, m), "jeton-cloudflare");
  });

  await test("appli : aucune case, puis la case revient si le serveur la redemande", async () => {
    navigateur(APPLI);
    assert.equal(captchaDispense(), true);
    assert.equal(await jetonPourEnvoi({ current: null }, null, m), JETON_APPLI);
    exigerCaptchaAppli();
    assert.equal(captchaDispense(), false);
    assert.equal(await jetonPourEnvoi(widget, null, m), "jeton-cloudflare");
    const w = code("src/components/auth/Turnstile.tsx");
    const effet = w.slice(w.indexOf("if (!CLE_TURNSTILE || !boite.current) return;"));
    assert.ok(effet.indexOf("if (captchaDispense()) return;") > 0 && effet.indexOf("if (captchaDispense()) return;") < effet.indexOf("chargerScript()"), "l'appli charge encore Cloudflare");
    assert.match(w, /\[langue, publier, a, relances, exigee\]/, "la case redemandée n'apparaît jamais");
  });

  await test("message : l'appli ne conseille pas un bouton Google qu'elle n'affiche pas", () => {
    for (const lg of ["fr", "en", "de", "es", "pt"] as const) {
      const { login } = AUTH[lg];
      assert.ok(login.errBadCredentialsAppli.includes(login.forgot), `${lg} : le lien à toucher n'est pas nommé comme à l'écran`);
      assert.ok(!login.errBadCredentialsAppli.includes(login.google), `${lg} : bouton Google conseillé`);
    }
    assert.match(code("src/app/(auth)/login/page.tsx"), /jeton === JETON_APPLI\) return \{ cas: "message", texte: L\.errBadCredentialsAppli \}/);
  });

  await test("écrans : l'appli se connecte par notre serveur, et chaque refus ramène la case", () => {
    const l = code("src/app/(auth)/login/page.tsx");
    assert.match(l, /jeton === JETON_APPLI \? await connexionAppli\(email, password\) : await supabase\.auth\.signInWithPassword/);
    assert.match(l, /if \(jeton === JETON_APPLI\) return \{ cas: "message"/);
    assert.match(l, /=== "captcha_failed"\) \{\s*exigerCaptchaAppli\(\);/);
    for (const f of ["src/app/(auth)/signup/page.tsx", "src/app/(auth)/forgot-password/page.tsx", "src/components/settings/SettingsView.tsx", "src/components/races/FormulaireAjoutCourse.tsx", "src/components/races/FormulaireHelloAsso.tsx"]) {
      assert.match(code(f), /if \(j\?\.error === "captcha_refuse"\) exigerCaptchaAppli\(\);/, `${f} : l'appli resterait bloquée`);
    }
  });

  console.log(`\n${passes} test(s) passé(s), ${fails.length} échec(s)`);
  if (fails.length) process.exit(1);
})();
