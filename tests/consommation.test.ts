/**
 * LE DROIT DE LA CONSOMMATION AVANT LA PREMIÈRE VENTE (09/10/2026).
 *
 * Trois écarts relevés dans les CGV et le parcours d'abonnement, à combler avant d'ouvrir
 * les paiements :
 *   - aucune « fonction de rétractation » (« Renoncer au contrat ici »), obligatoire depuis
 *     le 19/06/2026 pour un contrat conclu en ligne ;
 *   - aucun médiateur de la consommation NOMMÉ, et un renvoi vers la plateforme européenne
 *     de règlement en ligne des litiges, fermée le 20/07/2025 ;
 *   - aucun rappel avant la reconduction d'un abonnement annuel (art. L215-1).
 *
 * ⚠️ LES DATES SONT DES CAS RÉELS DE 2027, l'année du lancement : un lundi de Pâques, un
 * week-end, un abonnement souscrit à 23 h 30 en UTC (déjà le lendemain à Paris). Le délai de
 * rétractation se joue au jour près ; un jour de moins prive l'abonné de son droit.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mediateurConso } from "../src/lib/brand/mediateur";
import { LEGAL, phraseMediateur } from "../src/app/legalI18n";
import {
  dernierJourRetractation, fenetreRetractation, joursFeries, montantDu, montantRembourse,
} from "../src/lib/billing/retractation";
import { doitRappelerReconduction } from "../src/lib/billing/reconduction";
import { emailAccuseRetractation, emailRappelReconduction } from "../src/lib/billing/emailsAbonnement";
import { PRIX_AFFICHES } from "../src/lib/billing/prix";
import { litEtatAbo, type EtatAbonnement } from "../src/lib/billing/etatAbonnement";

let ok = 0, ko = 0;
function t(nom: string, f: () => void) {
  try { f(); ok++; } catch (e) { ko++; console.error(`✗ ${nom}\n  ${(e as Error).message}`); }
}
// Le CODE seul : blocs /* */, lignes // et fins de ligne // (jamais « :// » d'une adresse).
const code = (f: string) => readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
const LANGUES = ["fr", "en", "de", "es", "pt"] as const;
const section = (lg: (typeof LANGUES)[number], numero: string) => {
  const s = LEGAL[lg].terms.sections.find((x) => x.title.startsWith(`${numero}. `));
  assert.ok(s, `${lg} : section ${numero} des CGV introuvable`);
  return [...(s.paras ?? []), ...(s.list ?? [])].join(" ");
};

// ── 1. LE MÉDIATEUR ─────────────────────────────────────────────────────────────
t("le médiateur n'est retenu que s'il est plausible (nom + adresse https)", () => {
  assert.equal(mediateurConso({}), null);
  assert.equal(mediateurConso({ MEDIATEUR_NOM: "ok", MEDIATEUR_SITE: "https://cm2c.net" }), null);
  assert.equal(mediateurConso({ MEDIATEUR_NOM: "CM2C", MEDIATEUR_SITE: "http://cm2c.net" }), null);
  assert.equal(mediateurConso({ MEDIATEUR_NOM: "CM2C", MEDIATEUR_SITE: "www.cm2c.net" }), null);
  assert.equal(mediateurConso({ MEDIATEUR_NOM: "CM2C", MEDIATEUR_SITE: "https://localhost" }), null);
  assert.deepEqual(mediateurConso({ MEDIATEUR_NOM: " CM2C ", MEDIATEUR_SITE: "https://www.cm2c.net" }),
    { nom: "CM2C", site: "https://www.cm2c.net" });
});

t("les CGV nomment le médiateur dans les cinq langues, ou disent qu'il le sera — jamais un recours vague", () => {
  const m = { nom: "Médiateur Exemple", site: "https://mediateur.example.fr" };
  for (const lg of LANGUES) {
    const avec = phraseMediateur(lg, m);
    assert.ok(avec.includes(m.nom) && avec.includes(m.site), `${lg} : le médiateur désigné n'apparaît pas`);
    const sans = phraseMediateur(lg, null);
    assert.ok(sans.length > 40 && !sans.includes("[À COMPLÉTER"), `${lg} : la phrase d'attente est absente ou brute`);
    assert.notEqual(avec, sans);
  }
});

t("l'adresse postale du médiateur s'affiche dans les cinq langues quand elle est posée, et son absence ne retire rien", () => {
  const base = { MEDIATEUR_NOM: "CM2C", MEDIATEUR_SITE: "https://www.cm2c.net" };
  const sans = { nom: "CM2C", site: "https://www.cm2c.net" };
  assert.deepEqual(mediateurConso({ ...base, MEDIATEUR_ADRESSE: " 5 rue de l'Exemple 12000 Rodez " }), { ...sans, adresse: "5 rue de l'Exemple 12000 Rodez" });
  assert.deepEqual(mediateurConso({ ...base, MEDIATEUR_ADRESSE: "5 rue" }), sans, "une adresse trop courte est affichée");
  assert.deepEqual(mediateurConso({ ...base, MEDIATEUR_ADRESSE: "à compléter plus tard" }), sans, "un texte d'attente est affiché comme une adresse");
  for (const lg of LANGUES) {
    assert.ok(phraseMediateur(lg, { ...sans, adresse: "5 rue de l'Exemple 12000 Rodez" }).includes("CM2C, 5 rue de l'Exemple 12000 Rodez — https://www.cm2c.net"), `${lg} : l'adresse du médiateur manque`);
    const p = phraseMediateur(lg, sans);
    assert.ok(p.includes(": CM2C — https://www.cm2c.net.") && !p.includes("undefined"), `${lg} : la phrase sans adresse est abîmée`);
  }
});

t("la plateforme européenne de règlement des litiges (fermée le 20/07/2025) n'est plus citée", () => {
  const fermee = /plateforme européenne|online dispute resolution|Online-Streitbeilegung|resolución de litigios en línea|resolução de litígios em linha/i;
  for (const lg of LANGUES) assert.doesNotMatch(section(lg, "11"), fermee, `${lg} : la section 11 renvoie encore à une plateforme fermée`);
});

t("pas de vente sans médiateur : le paiement refuse de s'ouvrir", () => {
  // Le médiateur est l'une des trois conditions du verrou unique (`lib/billing/vente`, audit
  // du 30/11/2026) ; son comportement est éprouvé dans tests/vente-conformite.test.ts.
  assert.match(code("src/lib/billing/vente.ts"), /if \(!mediateurConso\(env\)\) manques\.push\("mediateur"\)/, "le verrou de vente ne vérifie plus le médiateur");
  const src = code("src/app/api/stripe/checkout/route.ts");
  assert.match(src, /if \(!vente\.ouverte\)/, "la route de paiement ne passe plus par le verrou");
  const avant = src.indexOf("etatVente()"), session = src.indexOf("checkout.sessions.create");
  assert.ok(avant > 0 && avant < session, "le verrou doit précéder la création de la session");
});

// ── 2. LA FONCTION DE RÉTRACTATION ──────────────────────────────────────────────
t("le délai court du lendemain : souscrit le vendredi 1er janvier 2027 → dernier jour le vendredi 15", () => {
  assert.equal(dernierJourRetractation(new Date("2027-01-01T10:00:00Z")), "2027-01-15");
});

t("un délai qui finit un dimanche est prolongé au lundi", () => {
  assert.equal(dernierJourRetractation(new Date("2027-01-03T10:00:00Z")), "2027-01-18");
});

t("l'heure de Paris décide du jour : 23 h 30 UTC le 1er janvier = le 2 à Paris", () => {
  // 2 janvier + 14 = samedi 16 → lundi 18.
  assert.equal(dernierJourRetractation(new Date("2027-01-01T23:30:00Z")), "2027-01-18");
});

t("un délai qui finit le lundi de Pâques 2027 est prolongé au mardi", () => {
  assert.ok(joursFeries(2027).has("2027-03-29"), "lundi de Pâques 2027 absent");
  assert.ok(joursFeries(2026).has("2026-04-06") && joursFeries(2026).has("2026-05-14") && joursFeries(2026).has("2026-05-25"),
    "Pâques, Ascension ou Pentecôte 2026 mal calculés");
  assert.equal(dernierJourRetractation(new Date("2027-03-15T10:00:00Z")), "2027-03-30");
});

t("le bouton reste ouvert jusqu'à 23 h 59 (heure de Paris) du dernier jour, pas une minute de plus", () => {
  const souscrit = "2027-01-01T10:00:00Z";
  assert.equal(fenetreRetractation(souscrit, new Date("2027-01-15T22:59:00Z")).ouverte, true);
  assert.equal(fenetreRetractation(souscrit, new Date("2027-01-15T23:01:00Z")).ouverte, false);
  assert.deepEqual(fenetreRetractation(null), { ouverte: false, dernierJour: null });
  assert.deepEqual(fenetreRetractation("n'importe quoi"), { ouverte: false, dernierJour: null });
});

t("l'abonné paie la part fournie, au prorata, et on lui rend le reste", () => {
  const debut = new Date("2027-01-01T00:00:00Z"), fin = new Date("2027-01-31T00:00:00Z");
  const apres3jours = new Date("2027-01-04T00:00:00Z");
  assert.equal(montantDu(999, debut, fin, apres3jours), 100); // 99,9 centimes arrondis
  assert.equal(montantRembourse(999, debut, fin, apres3jours), 899);
  assert.equal(montantRembourse(999, debut, fin, new Date("2026-12-31T00:00:00Z")), 999);
  assert.equal(montantRembourse(999, debut, fin, new Date("2027-02-15T00:00:00Z")), 0);
  assert.equal(montantRembourse(0, debut, fin, apres3jours), 0);
});

t("l'écran affiche « Renoncer au contrat ici » et appelle la route ; les CGV disent le même libellé", () => {
  const ecran = readFileSync("src/components/profile/ProfileSettings.tsx", "utf8");
  const libelles = [...ecran.matchAll(/"retr\.cta": "([^"]+)"/g)].map((m) => m[1]);
  assert.equal(libelles.length, 5, "le libellé du bouton manque dans une langue");
  assert.equal(libelles[0], "Renoncer au contrat ici", "le libellé français imposé par le décret a changé");
  LANGUES.forEach((lg, i) => assert.ok(section(lg, "6").includes(libelles[i]),
    `${lg} : les CGV ne nomment pas le bouton tel que l'écran l'affiche (« ${libelles[i]} »)`));
  const src = code("src/components/profile/ProfileSettings.tsx");
  assert.match(src, /fetch\("\/api\/stripe\/retractation"/, "aucun écran n'appelle la route de rétractation");
  assert.match(src, /tr\("retr\.cta"\)/, "le bouton n'est pas rendu");
});

t("la route enregistre la demande AVANT Stripe, ne rembourse qu'une fois, et envoie l'accusé quoi qu'il arrive", () => {
  const src = code("src/app/api/stripe/retractation/route.ts");
  const trace = src.indexOf("type: TYPE_RETRACTATION"), rembourse = src.indexOf("refunds.create"), accuse = src.indexOf('envoyerEmail("retractation"');
  assert.ok(trace > 0 && rembourse > trace, "la trace doit être écrite avant le remboursement");
  assert.ok(accuse > rembourse, "l'accusé doit partir après la tentative Stripe, pas à sa place");
  assert.match(src, /idempotencyKey: `retractation-\$\{subId\}`/, "un second clic pourrait rembourser deux fois");
  assert.match(src, /confirmation !== true/, "l'étape de confirmation n'est pas exigée");
  assert.match(src, /fenetreRetractation\(/, "la route ne vérifie pas le délai avec la même fonction que l'écran");
});

t("l'accusé de réception dit la date, le contrat, le remboursement, et n'injecte pas le nom saisi", () => {
  const m = emailAccuseRetractation({
    lang: "fr", nom: "<script>alert(1)</script>", email: "a@b.fr",
    recueLe: new Date("2027-01-05T09:30:00Z"), souscritLe: new Date("2027-01-01T10:00:00Z"),
    formule: "starter", rembourseCentimes: 899,
  });
  assert.match(m.texte, /5 janvier 2027/);
  assert.match(m.texte, /Starter/);
  assert.match(m.texte, /8,99\s€/u);
  assert.doesNotMatch(m.html, /<script>/, "le nom saisi est écrit tel quel dans le HTML");
  assert.match(emailAccuseRetractation({ lang: "en", nom: "Al", email: "a@b.fr", recueLe: new Date(), souscritLe: null, formule: "premium", rembourseCentimes: 0 }).texte,
    /nothing to refund/);
});

// ── 3. LE RAPPEL AVANT RECONDUCTION ─────────────────────────────────────────────
t("seul un abonnement ANNUEL actif est annoncé, entre J-60 et J-35", () => {
  const annuel = (periodeFin: string, autre: Partial<EtatAbonnement> = {}): EtatAbonnement =>
    ({ statut: "active", periodeFin, annuleALaFin: false, echecPaiement: false, intervalle: "an", souscritLe: null, ...autre });
  const ajd = "2027-11-01";
  assert.equal(doitRappelerReconduction(annuel("2027-12-31"), ajd), true);  // J-60
  assert.equal(doitRappelerReconduction(annuel("2028-01-01"), ajd), false); // J-61 : trop tôt
  assert.equal(doitRappelerReconduction(annuel("2027-12-06"), ajd), true);  // J-35
  assert.equal(doitRappelerReconduction(annuel("2027-12-05"), ajd), false); // J-34 : trop tard
  assert.equal(doitRappelerReconduction(annuel("2027-12-15", { intervalle: "mois" }), ajd), false);
  assert.equal(doitRappelerReconduction(annuel("2027-12-15", { annuleALaFin: true }), ajd), false);
  assert.equal(doitRappelerReconduction(annuel("2027-12-15", { statut: "trialing" }), ajd), false);
  assert.equal(doitRappelerReconduction(null, ajd), false);
});

t("le rappel dit la date, le prix plein, le lien pour résilier et l'article de loi", () => {
  const m = emailRappelReconduction({ lang: "fr", formule: "premium", montantCentimes: 14990, echeance: "2028-01-01", lien: "https://pacevo.fr/dashboard/profile?onglet=abonnement" });
  assert.match(m.objet, /1 janvier 2028|1er janvier 2028/);
  assert.match(m.texte, /149,90\s€/u);
  assert.match(m.texte, /onglet=abonnement/);
  assert.match(m.texte, /L215-1/);
});

t("le rappel part de la tâche quotidienne, et l'état d'abonnement garde la souscription et la périodicité", () => {
  assert.match(code("src/app/api/cron/sync-all/route.ts"), /envoyerRappelsReconduction\(admin\)/, "aucune tâche n'envoie le rappel");
  const hook = code("src/app/api/stripe/webhook/route.ts");
  assert.match(hook, /souscritLe: souscriptionDe\(sub\)/, "le webhook ne mémorise pas la date de souscription");
  assert.match(hook, /intervalle: intervalleDe\(sub\)/, "le webhook ne mémorise pas la périodicité");
  const lu = litEtatAbo({ statut: "active", periodeFin: "2028-01-01", souscritLe: "2027-01-01T10:00:00.000Z", intervalle: "an" });
  assert.equal(lu?.souscritLe, "2027-01-01T10:00:00.000Z");
  assert.equal(lu?.intervalle, "an");
  const douteux = litEtatAbo({ statut: "active", souscritLe: "hier", intervalle: "semaine" });
  assert.equal(douteux?.souscritLe, null);
  assert.equal(douteux?.intervalle, null);
});

t("les CGV annoncent le rappel annuel et préservent la garantie légale de conformité", () => {
  assert.match(section("fr", "5"), /entre un et trois mois avant l'échéance/);
  assert.match(section("fr", "9"), /garantie légale de conformité/);
  for (const lg of LANGUES) assert.ok(section(lg, "6").length > 600, `${lg} : la section 6 n'a pas le formulaire type de rétractation`);
});

// ── L'ACHAT FAIT DANS L'APPLI IPHONE (04/12/2026) ───────────────────────────────────────
// OPTION A (04/12/2026, décision de Cyprien) : Pacevo reste le professionnel face à l'abonné
// de l'appli. Apple encaisse POUR NOTRE COMPTE (contrat développeur d'Apple, Schedule 2, § 1.1 et § 1.3 ; preuve datée : sources/PREUVES.md du dossier des preuves)
// et le développeur répond du droit de la consommation (§ 5.4) : le bouton « Renoncer au
// contrat ici » et le rappel avant reconduction sont dus à TOUS les abonnés. Les CGV le
// promettent ; le code doit tenir la promesse (route, webhook, rappel).
t("un abonnement payé dans l'appli : les CGV promettent le bouton et le rappel à tous, et le code les tient", () => {
  const ATTENDU: Record<(typeof LANGUES)[number], { s5: RegExp[]; s6: RegExp[] }> = {
    fr: { s5: [/Sur le site, le paiement est traité par notre prestataire Stripe/, /Apple Distribution International Ltd\. \(Irlande\) te le vend en son nom, comme « commerçant officiel » selon les conditions d'Apple, mais pour notre compte/, /Pacevo fournit le service et reste ton interlocuteur/, /Pour un abonnement annuel, payé sur le site ou dans l'application, tu reçois/],
      s6: [/« Renoncer au contrat ici » dans Profil → Abonnement, que tu aies payé sur le site ou dans l'application/, /c'est par Apple que se fait le remboursement ; nous ne pouvons pas le verser nous-mêmes/, /Apple applique son propre délai : envoie-lui ta demande avant la fin des 14 jours qui suivent la réception de son reçu/, /Nous mettons fin à ton accès une fois le remboursement effectué/, /Si tu as payé dans l'application autrement que par Apple, nous te remboursons la part du prix qui n'a pas servi au plus tard dans les 14 jours/, /Le jour même où tu renonces, demande donc aussi le remboursement à Apple/, /rightofwithdrawal@apple\.com/, /nous restons responsables de ton contrat/, /il vaut quel que soit le mode de paiement/] },
    en: { s5: [/On the website, payment is processed by our provider Stripe/, /Apple Distribution International Ltd\. \(Ireland\) sells it to you in its own name, as the « merchant of record » under Apple's terms, but on our behalf/, /Pacevo provides the service and remains your point of contact/, /For an annual subscription, paid on the website or in the app, you receive/],
      s6: [/in Profile → Subscription, whether you paid on the website or in the app/, /the refund is made through Apple; we cannot pay it ourselves/, /Apple applies its own deadline: you must send your request before the end of the 14 days after you receive its receipt/, /We end your access once the refund has been made/, /If you paid in the app other than through Apple, we refund the unused part of the price within 14 days at the latest/, /So on the same day you withdraw, also ask Apple for the refund/, /rightofwithdrawal@apple\.com/, /we remain responsible for your contract/, /it applies whatever the payment method/] },
    de: { s5: [/Auf der Website erfolgt die Zahlung über unseren Anbieter Stripe/, /Apple Distribution International Ltd\. \(Irland\) verkauft es dir im eigenen Namen, laut den Bedingungen von Apple als offizieller Händler, aber in unserem Auftrag/, /Pacevo erbringt die Leistung und bleibt dein Ansprechpartner/, /Bei einem Jahresabo, ob auf der Website oder in der App bezahlt, erhältst du/],
      s6: [/unter Profil → Abo, egal ob du auf der Website oder in der App bezahlt hast/, /die Erstattung erfolgt über Apple; wir können sie nicht selbst leisten/, /Apple wendet eine eigene Frist an: Du musst deinen Antrag vor Ablauf von 14 Tagen nach Erhalt der Quittung von Apple absenden/, /Wir beenden deinen Zugang, sobald die Erstattung erfolgt ist/, /Hast du in der App nicht über Apple bezahlt, erstatten wir dir den nicht genutzten Teil des Preises spätestens innerhalb von 14 Tagen/, /am selben Tag, an dem du widerrufst, auch bei Apple/, /rightofwithdrawal@apple\.com/, /Wir bleiben für deinen Vertrag verantwortlich/, /es gilt unabhängig von der Zahlungsart/] },
    es: { s5: [/En el sitio web, el pago lo procesa nuestro proveedor Stripe/, /Apple Distribution International Ltd\. \(Irlanda\) te la vende en su propio nombre, como «comerciante oficial» según las condiciones de Apple, pero por cuenta nuestra/, /Pacevo presta el servicio y sigue siendo tu interlocutor/, /En una suscripción anual, pagada en el sitio web o en la aplicación, recibes/],
      s6: [/en Perfil → Suscripción, tanto si pagaste en el sitio web como en la aplicación/, /el reembolso se hace a través de Apple; no podemos abonarlo nosotros mismos/, /Apple aplica su propio plazo: debes enviarle tu solicitud antes de que terminen los 14 días siguientes a la recepción de su recibo/, /Ponemos fin a tu acceso una vez hecho el reembolso/, /Si pagaste en la aplicación por otro medio que no sea Apple, te reembolsamos la parte del precio no utilizada en un plazo máximo de 14 días/, /el mismo día en que desistas, solicita también el reembolso a Apple/, /rightofwithdrawal@apple\.com/, /seguimos siendo responsables de tu contrato/, /vale sea cual sea el medio de pago/] },
    pt: { s5: [/No site, o pagamento é processado pelo nosso fornecedor Stripe/, /a Apple Distribution International Ltd\. \(Irlanda\) vende-ta em nome próprio, como «comerciante oficial» segundo as condições da Apple, mas por nossa conta/, /A Pacevo presta o serviço e continua a ser o teu interlocutor/, /Numa subscrição anual, paga no site ou na aplicação, recebes/],
      s6: [/em Perfil → Subscrição, quer tenhas pago no site quer na aplicação/, /o reembolso faz-se através da Apple; não o podemos pagar nós próprios/, /A Apple aplica o seu próprio prazo: tens de lhe enviar o teu pedido antes de terminarem os 14 dias seguintes à receção do recibo da Apple/, /Pomos fim ao teu acesso depois de o reembolso ser feito/, /Se pagaste na aplicação por outro meio que não a Apple, reembolsamos-te a parte do preço não utilizada no prazo máximo de 14 dias/, /no mesmo dia em que te retratares, pede também o reembolso à Apple/, /rightofwithdrawal@apple\.com/, /continuamos responsáveis pelo teu contrato/, /vale seja qual for o meio de pagamento/] },
  };
  for (const lg of LANGUES) {
    for (const r of ATTENDU[lg].s5) assert.match(section(lg, "5"), r, `${lg} : §5 des CGV, abonnement payé dans l'appli mal décrit`);
    for (const r of ATTENDU[lg].s6) assert.match(section(lg, "6"), r, `${lg} : §6 des CGV, rétractation d'un abonnement payé dans l'appli mal décrite`);
    // Les conditions d'Apple disent d'ENVOYER la demande avant la fin du délai, pas qu'elle
    // doive y PARVENIR (plus strict que la source), ni que l'accès cesse tout seul.
    assert.doesNotMatch(section(lg, "6"), /doit lui parvenir|must reach Apple|dort eingehen|debe llegarle|tem de lhe chegar|accès prend fin quand|access ends once|Zugang endet, sobald|acceso termina cuando|acesso termina quando/, `${lg} : §6, délai d'Apple plus strict que sa source, ou fin d'accès promise d'office`);
    // Un prix différent du site, annoncé dans les CGV, se lit comme une incitation à payer
    // ailleurs (règle 3.1.1 d'Apple) : la phrase a été retirée le 04/12/2026.
    assert.doesNotMatch(section(lg, "5"), /diff[ée]r|abweichen|distinto|diferente/, `${lg} : les CGV annoncent de nouveau un prix différent de celui du site`);
    // Apple est « commerçant officiel » dans SES conditions (France, 14/09/2026) : les CGV le
    // disent, mais toujours avec « pour notre compte » (vérifié ci-dessus par langue).
    // L'ancienne phrase confondait le délai d'Apple (14 jours après SON reçu, pour lui
    // écrire) avec un délai de traitement : elle ne doit pas revenir.
    assert.doesNotMatch(section(lg, "6"), /traite ces demandes|handles these requests|bearbeitet solche Anträge|tramita estas solicitudes|trata estes pedidos/, `${lg} : les CGV confondent de nouveau le délai d'Apple avec un délai de traitement`);
  }
  // LE CODE TIENT LA PROMESSE. Sans abonnement du site, la route passe la main au chemin de
  // l'appli AVANT d'exiger Stripe (sinon « Paiement non configuré » pour un abonné d'Apple).
  const route = code("src/app/api/stripe/retractation/route.ts");
  const ecranRetr = () => code("src/components/profile/ProfileSettings.tsx");
  const iStore = route.search(/if \(!subId\) \{\s*const r = await retractationStore\(/);
  const iStripe = route.indexOf("if (!stripeConfigured)");
  assert.ok(iStore > 0 && iStripe > iStore, "la route de rétractation refuse de nouveau un abonné de l'appli (ou exige Stripe avant de le servir)");
  // Le webhook RevenueCat écrit l'état lu par l'écran et par le rappel annuel.
  assert.match(code("src/lib/billing/revenuecat.ts"), /await memoriserEtatStore\(admin, userId, ev, maintenant\)/, "les achats de l'appli n'écrivent plus l'état d'abonnement : ni bouton ni rappel pour eux");
  // Le rappel annuel ne donne pas le prix du site à un abonné de l'appli.
  assert.match(code("src/lib/billing/reconduction.ts"), /store\s*\?\s*\{ \.\.\.commun, montantCentimes: null, store: \{ magasin: etat\.magasin \?\? null \} \}\s*:\s*\{ \.\.\.commun, montantCentimes: PRIX_AFFICHES\[formule\]\.an \}/, "le rappel annonce le prix du site à un abonné de l'appli");
  // L'écran ne dit pas « l'accusé vient de partir » quand il n'est pas parti, et donne la
  // marche à suivre d'Apple (son délai court pendant que l'e-mail manque).
  assert.match(ecranRetr(), /retrRes\.accuse === false\s*\? tr\("retr\.okSansAccuse"/, "l'écran affirme que l'accusé est parti même quand l'envoi a échoué");
  assert.match(ecranRetr(), /retrRes\.apple \? tr\("retr\.okApple"\)/, "la marche à suivre d'Apple n'est plus à l'écran");
  assert.match(ecranRetr(), /accuse: j\.accuse !== false/, "l'écran ne lit plus si l'accusé est parti");
  // Un profil illisible n'envoie pas un abonné du site sur le chemin de l'appli.
  assert.match(route, /if \(eProfil && eProfil\.code !== "PGRST116"\) \{/, "la route prend un profil illisible pour « pas d'abonnement du site »");
  // L'écran ne promet pas « le reste t'est remboursé » à un abonné de l'appli.
  const ecran = code("src/components/profile/ProfileSettings.tsx");
  assert.match(ecran, /retrStore \? "retr\.descStore" : "retr\.desc"/, "l'écran promet le remboursement de Pacevo à un abonné de l'appli");
  // Essai gratuit de la boutique : rien n'a été prélevé, l'écran ne parle pas de remboursement.
  assert.match(ecran, /tr\(retrEssaiStore \? "retr\.descEssaiStore" : retrStore/, "pendant l'essai, l'écran parle d'un paiement à rembourser");
  assert.match(ecran, /const retrEssaiStore = retrStore && etatAbo\?\.statut === "trialing";/);
  assert.match(ecran, /retrRes\.essai \? tr\(retrRes\.apple \? "retr\.okEssaiApple" : "retr\.okEssaiStore"\)/, "après la demande pendant l'essai, l'écran parle d'un remboursement, ou oublie le délai d'Apple");
  // Apple : résilier « au moins vingt-quatre (24) heures avant la fin de la période d'essai
  // gratuit » (ses conditions pour la France, l. 193). Les autres boutiques : non lu, rien affirmé.
  assert.equal((ecran.match(/"retr\.okEssaiApple": "[^"]*\b24 (heures|hours|Stunden|horas)\b[^"]*"/g) ?? []).length, 5, "l'écran d'un essai Apple oublie les 24 heures d'Apple");
  assert.equal((ecran.match(/"retr\.okEssaiStore": "[^"]*\b24\b[^"]*"/g) ?? []).length, 0, "l'écran prête le délai d'Apple aux autres boutiques");
  // Le bandeau d'abonnement d'un achat dans l'appli : Apple débite jusqu'à 24 h AVANT la date
  // (ses conditions, l. 191 et 193) ; « aucun prélèvement d'ici là » ne vaut que pour Stripe.
  for (const cle of ["essaiApple", "renouvelleApple"]) {
    assert.equal((ecran.match(new RegExp(`"sub\\.${cle}": "[^"]*\\b24 (heures|hours|Stunden|horas)\\b[^"]*"`, "g")) ?? []).length, 5, `bandeau ${cle} : les 24 heures d'Apple manquent`);
  }
  for (const cle of ["essaiStore", "renouvelleStore"]) {
    const textes = ecran.match(new RegExp(`"sub\\.${cle}": "[^"]*"`, "g")) ?? [];
    assert.equal(textes.length, 5, `bandeau ${cle} absent d'une langue`);
    for (const t of textes) assert.doesNotMatch(t, /\b24\b|prélèvement|charge|abgebucht|Abbuchung|cobro|cobrança|Apple/, `bandeau ${cle} : règle de prélèvement prêtée à une boutique non lue`);
  }
  assert.match(ecran, /essai: j\.essai === true,/, "l'écran ne lit pas si la demande tombait pendant l'essai");
  assert.match(ecran, /const retrStore = etatAbo\?\.source === "store";/);
});

t("l'accusé d'un abonnement payé dans l'appli : qui rembourse, comment, et sans montant inventé", () => {
  const base = { nom: "Al", email: "a@b.fr", recueLe: new Date("2027-01-05T09:30:00Z"), souscritLe: new Date("2027-01-01T10:00:00Z"), formule: "premium", rembourseCentimes: null };
  const fr = emailAccuseRetractation({ ...base, lang: "fr", store: { magasin: "apple" } }).texte;
  assert.match(fr, /c'est Apple, qui a encaissé le paiement pour notre compte, qui te rembourse/);
  assert.match(fr, /rightofwithdrawal@apple\.com/);
  assert.match(fr, /Apple applique son propre délai : envoie-lui ta demande avant la fin des 14 jours qui suivent la réception de son reçu/);
  assert.match(fr, /Nous mettons fin à ton accès une fois le remboursement effectué/);
  assert.doesNotMatch(fr, /doit lui parvenir|Ton accès prend fin quand|Annuler la transaction/, "l'accusé reprend un délai plus strict que la source, une fin d'accès d'office ou un libellé de bouton");
  // Pendant l'essai gratuit, rien n'a été prélevé : ni remboursement à demander, ni marche à suivre d'Apple.
  for (const lang of ["fr", "en", "de", "es", "pt"]) {
    const essai = emailAccuseRetractation({ ...base, lang, store: { magasin: "apple", essai: true } }).texte;
    assert.match(essai, /rien n'a été prélevé, il n'y a rien à rembourser|nothing has been charged, so there is nothing to refund|Es wurde nichts abgebucht, es gibt also nichts zu erstatten|no se ha cobrado nada, así que no hay nada que reembolsar|nada foi cobrado, por isso não há nada a reembolsar/, `${lang} : l'accusé d'un essai gratuit ne dit pas que rien n'a été prélevé`);
    assert.doesNotMatch(essai, /rightofwithdrawal|Demande-le aujourd'hui|Request it today|noch heute|Solicítalo hoy|Pede-o hoje/, `${lang} : l'accusé d'un essai gratuit demande un remboursement`);
    assert.match(essai, /au moins 24 heures avant la fin de l'essai|at least 24 hours before the trial ends|mindestens 24 Stunden vor dem Ende der Testphase|al menos 24 horas antes de que termine la prueba|pelo menos 24 horas antes do fim do teste/, `${lang} : l'accusé d'un essai Apple oublie les 24 heures d'Apple`);
    const essaiG = emailAccuseRetractation({ ...base, lang, store: { magasin: "google", essai: true } }).texte;
    assert.match(essaiG, /rien n'a été prélevé|nothing has been charged|nichts abgebucht|no se ha cobrado nada|nada foi cobrado/, `${lang} : l'accusé d'un essai hors Apple ne dit pas que rien n'a été prélevé`);
    assert.doesNotMatch(essaiG, /\b24\b|Apple/, `${lang} : l'accusé d'un essai hors Apple prête la règle d'Apple`);
  }
  assert.match(fr, /Demande-le aujourd'hui même/);
  assert.match(fr, /section « Gérer les abonnements » des réglages de ton compte Apple/);
  assert.doesNotMatch(fr, /Ton abonnement est arrêté|€|te sera remboursée au plus tard/, "l'accusé promet un arrêt ou un remboursement que Pacevo ne peut pas faire");
  // Hors Apple, Pacevo rembourse lui-même sous 14 jours (L221-24 ; décision de Cyprien du
  // 04/12/2026) : l'accusé ne dit pas que la boutique rembourse, il promet le remboursement.
  const autre = emailAccuseRetractation({ ...base, lang: "de", store: { magasin: null } }).texte;
  assert.doesNotMatch(autre, /Apple|erfolgt daher dort/, "une boutique inconnue est donnée pour Apple, ou pour celle qui rembourse");
  assert.match(autre, /Wir erstatten dir den nicht genutzten Teil des Preises spätestens innerhalb von 14 Tagen/);
  for (const lang of ["fr", "en", "de", "es", "pt"]) {
    const g = emailAccuseRetractation({ ...base, lang, store: { magasin: "google" } }).texte;
    assert.doesNotMatch(g, /Apple|rightofwithdrawal|qui te rembourse|is the one that refunds|erfolgt daher dort|quien te reembolsa|quem te reembolsa/, `${lang} : l'accusé d'un achat Google affirme qui rembourse`);
    assert.match(g, /Nous te remboursons la part du prix qui n'a pas servi au plus tard dans les 14 jours|We refund the unused part of the price within 14 days at the latest|Wir erstatten dir den nicht genutzten Teil des Preises spätestens innerhalb von 14 Tagen|Te reembolsamos la parte del precio no utilizada en un plazo máximo de 14 días|Reembolsamos-te a parte do preço não utilizada no prazo máximo de 14 dias/, `${lang} : l'accusé d'un achat Google ne promet pas le remboursement sous 14 jours`);
    assert.doesNotMatch(g, /organiser ton remboursement|arrange your refund|deine Erstattung zu regeln|organizar tu reembolso|organizar o teu reembolso/, `${lang} : l'accusé d'un achat Google promet seulement de revenir vers l'abonné`);
  }
  for (const lang of ["en", "es", "pt"]) {
    assert.match(emailAccuseRetractation({ ...base, lang, store: { magasin: "apple" } }).texte, /rightofwithdrawal@apple\.com/, `${lang} : marche à suivre absente`);
  }
  // Le site garde son accusé : arrêt et remboursement par Pacevo.
  assert.match(emailAccuseRetractation({ ...base, lang: "fr", rembourseCentimes: 0 }).texte, /Ton abonnement est arrêté/);
});

t("le rappel annuel d'un abonnement payé dans l'appli : sans le prix du site, avec le chemin de la boutique", () => {
  const m = emailRappelReconduction({ lang: "fr", formule: "premium", montantCentimes: null, echeance: "2028-01-01", lien: "https://pacevo.fr/x", store: { magasin: "apple" } });
  assert.match(m.texte, /payé dans l'application, sera reconduit automatiquement le 1 janvier 2028, au prix indiqué par Apple/);
  assert.match(m.texte, /réglages de ton compte Apple, au moins 24 heures avant/);
  assert.match(m.texte, /L215-1/);
  assert.doesNotMatch(m.texte, /€|Profil → Abonnement/, "le rappel donne un prix ou un chemin du site à un abonné de l'appli");
  for (const lang of ["fr", "en", "de", "es", "pt"]) {
    const g = emailRappelReconduction({ lang, formule: "premium", montantCentimes: null, echeance: "2028-01-01", lien: "https://pacevo.fr/x", store: { magasin: "google" } }).texte;
    assert.doesNotMatch(g, /24/, `${lang} : le rappel d'un achat Google reprend le délai de 24 heures d'Apple`);
  }
  const g = emailRappelReconduction({ lang: "fr", formule: "premium", montantCentimes: null, echeance: "2028-01-01", lien: "https://pacevo.fr/x", store: { magasin: "google" } }).texte;
  assert.match(g, /gestion des abonnements de ton compte avant cette date\./);
  // Aucun chemin d'écran d'une boutique (il change sans prévenir et n'a pas de preuve datée).
  for (const lang of ["fr", "en", "de", "es", "pt"]) for (const magasin of ["apple", "google", null] as const) {
    const txt = emailRappelReconduction({ lang, formule: "premium", montantCentimes: null, echeance: "2028-01-01", lien: "https://pacevo.fr/x", store: { magasin } }).texte
      + emailAccuseRetractation({ nom: "Al", email: "a@b.fr", recueLe: new Date("2027-01-05T09:30:00Z"), souscritLe: new Date("2027-01-01T10:00:00Z"), formule: "premium", rembourseCentimes: null, lang, store: { magasin } }).texte;
    assert.doesNotMatch(txt, /→|Play Store/, `${lang}/${magasin} : un e-mail donne un chemin d'écran non prouvé`);
  }
  const site = emailRappelReconduction({ lang: "fr", formule: "premium", montantCentimes: PRIX_AFFICHES.premium.an, echeance: "2028-01-01", lien: "https://pacevo.fr/x" });
  const attendu = (PRIX_AFFICHES.premium.an / 100).toFixed(2).replace(".", ",");
  assert.ok(site.texte.includes(attendu), `le rappel du site n'annonce pas le prix affiché (${attendu} €)`);
});


console.log(`consommation : ${ok} réussi(s), ${ko} échec(s)`);
if (ko) process.exit(1);
