/**
 * Courses reprises de Chronométrage.com (accord écrit du 14/12/2026) : la mention « Source :
 * Chronométrage.com » avec le lien, le bouton vers LEUR page d'inscription, rien d'autre que nom,
 * date, ville et distances (ni prix, ni texte, ni photo), la liste d'exclusion qui retire une course
 * sur demande, et une lecture ratée ou vide qui ne retire rien.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  lienChronometrage, slugDeSource, estSourceChronometrage, evenementDeFiche, evenementsDeListe, lignesChronometrage,
  kmDuTitre, jourLocal, pageEvenement, CHRONOMETRAGE_EXCLUES, SOURCE_CHRONOMETRAGE, mentionChronometrage, lienChronometrageDuLien,
} from "../src/lib/races/chronometrage";
import { synchroniserChronometrage, communeDuCodePostal, SEUILS, RELECTURE_JOURS, ROBOTS_ILLISIBLE, nomProche, type Lecture } from "../src/lib/races/chronometrageSynchro";
import { construireEmail, LANGS as LANGUES_LETTRE } from "../src/lib/newsletter/email";
import { estPlateformeInscription } from "../src/lib/races/inscriptionSite";
import { lienInscription } from "../src/lib/races/liensCourse";
import { lienInscriptionSite } from "../src/lib/races/inscriptionSite";
import { sansCoursesExclues, ligneChronometrageExclue, lienVersExclue, normaliserLienChronometrage } from "../src/lib/races/chronometrageLien";
import { C as T_COURSES } from "../src/app/courses/coursesI18n";
import { RX } from "../src/components/races/racesI18n";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { LiensCourse } from "../src/components/races/LiensCourse";

let passed = 0; const fails: string[] = [];
async function test(nom: string, fn: () => void | Promise<void>) {
  try { await fn(); passed++; console.log(`  ✓ ${nom}`); } catch (e) { fails.push(`${nom} — ${(e as Error).message}`); console.log(`  ✗ ${nom}`); }
}
const sans = (f: string) => readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

// ─── Pages de Chronométrage.com reconstituées (forme relevée le 14/12/2026) ──────────
const page = (props: unknown) =>
  `<html><body><div id="__next"></div><script id="__NEXT_DATA__" type="application/json">${JSON.stringify({ props: { pageProps: props }, page: "/events" })}</script></body></html>`;
const DESCRIPTION = "Au cœur du Beaujolais, le Trail d’Avenas vous emmène sur des sentiers sauvages";
const PHOTO = "https://media.dag-system.com/images/1789318524030-1-8531-big.png";
const poi = (slug: string, extra: Record<string, unknown> = {}) => ({
  id: 2000, id_personne: 1827787, name: "Trail d'Avenas 2027", slug,
  short_description: { fr: "Pour cette dixième édition nous vous proposons 3 parcours de 12, 30 et 41KM !" },
  long_description: { fr: `<p>${DESCRIPTION}</p>` },
  latitude: 46.1951, longitude: 4.60526, address: "le bourg", city: "AVENAS", region: "Rhône", country: "FR", postal_code: "69430",
  is_active: true, start_date: "2027-01-17T07:00:29.000Z", end_date: "2027-01-17T13:30:29.000Z", phone: "0600000000", email: "orga@exemple.fr",
  medias: [{ type: "image", image_type: 2, url: PHOTO }],
  additional_contacts: [{ raison_sociale: "Amicale", lastname: "NOM", firstname: "Prénom", phone1: "0611111111" }],
  tourism_category: { id: 24, type: "TRAIL" }, timezone: "Europe/Paris",
  jetcodes: [
    { id: 1, type: "eventsubscription", title: "12KM", event_start_date: "2027-01-17T09:45:29.000Z", nb_subscriptions: 298, prices: [{ title: "12KM", price: 15 }] },
    { id: 2, type: "eventsubscription", title: "30KM", event_start_date: "2027-01-17T08:00:29.000Z", prices: [{ title: "30KM", price: 27 }] },
    { id: 3, type: "eventsubscription", title: "ENFANT 3KM", event_start_date: "2027-01-17T11:00:29.000Z", prices: [{ title: "ENFANT", price: 3 }] },
    { id: 4, type: "eventsubscription", title: "Marche 12 Km", event_start_date: "2027-01-17T08:30:29.000Z", prices: [{ title: "Marche", price: 8 }] },
  ],
  ...extra,
});
const fiche = (slug: string, extra: Record<string, unknown> = {}) => page({ initialPoi: poi(slug, extra) });
const liste = (slugs: string[]) => page({ initialEvents: { pages: [{ count: slugs.length, result: slugs.map((s) => poi(s)) }] } });
const MAINTENANT = "2026-12-14T03:25:00.000Z";

// ─── Une base en mémoire qui comprend les quelques requêtes de la synchro ──────────
type Ligne = Record<string, unknown>;
type Panne = { table?: string; op: string; error: { message: string; code?: string }; status: number; fois?: number; si?: (filtres: string) => boolean };
function fausseBase(lignes: Ligne[], o: { examens?: Ligne[] | null; pannes?: Panne[]; avantEcriture?: () => void } = {}) {
  const ecritures: string[] = [];
  const examens = o.examens === undefined ? [] : o.examens;   // null : table absente (migration 056 non exécutée)
  let premiereEcriture = true;
  // Chaque lecture : sa chaîne d'appels (« like:… order:id range:0-999 ») et le nombre de lignes rendues.
  const lectures: { table: string; chaine: string; n: number }[] = [];
  // Sans `order`, Postgres ne garantit AUCUN ordre d'une page à l'autre : la fausse base MÉLANGE alors
  // ses lignes à chaque lecture (graine changeante) — une pagination sans order perd ou double des lignes.
  let graine = 7;
  const melange = <T,>(xs: T[]) => { const r = [...xs]; for (let i = r.length - 1; i > 0; i--) { graine = (graine * 1103515245 + 12345) % 2147483648; const j = graine % (i + 1); [r[i], r[j]] = [r[j], r[i]]; } return r; };
  const like = (v: unknown, motif: string) => typeof v === "string" && new RegExp(`^${motif.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/%/g, ".*")}$`).test(v);
  const from = (table: string) => {
    let op = "select"; let charge: unknown = null; let de = 0, a = Infinity; let ordre: string | null = null; const chaine: string[] = [];
    const filtres: ((l: Ligne) => boolean)[] = []; const traces: string[] = [];
    const rangs = table === "chronometrage_examens" ? examens : lignes;
    const q = {
      select() { return q; },
      order(c: string) { ordre = c; chaine.push(`order:${c}`); return q; },
      like(c: string, m: string) { filtres.push((l) => like(l[c], m)); chaine.push(`like:${c}:${m}`); return q; },
      in(c: string, vs: unknown[]) { filtres.push((l) => vs.includes(l[c])); traces.push(`in:${c}:${vs.join(",")}`); return q; },
      eq(c: string, v: unknown) { filtres.push((l) => l[c] === v); traces.push(`eq:${c}:${String(v)}`); return q; },
      is(c: string, v: unknown) { filtres.push((l) => (l[c] ?? null) === v); return q; },
      gte(c: string, v: string) { filtres.push((l) => String(l[c] ?? "") >= v); return q; },
      range(x: number, y: number) { de = x; a = y; chaine.push(`range:${x}-${y}`); return q; },
      insert(x: Ligne[]) { op = "insert"; charge = x; return q; },
      update(x: Ligne) { op = "update"; charge = x; return q; },
      delete() { op = "delete"; return q; },
      upsert(x: Ligne[]) { op = "upsert"; charge = x; return q; },
      then(ok: (r: unknown) => unknown) {
        const panne = (o.pannes ?? []).find((p) => (p.table ?? "races") === table && p.op === op && (p.fois ?? 1) > 0 && (!p.si || p.si(traces.join(" "))));
        if (panne) { panne.fois = (panne.fois ?? 1) - 1; return Promise.resolve(ok({ data: null, error: panne.error, status: panne.status })); }
        if (rangs === null) return Promise.resolve(ok({ data: null, error: { message: "relation does not exist", code: "42P01" }, status: 404 }));
        const vise = rangs.filter((l) => filtres.every((f) => f(l)));
        // PostgREST plafonne CHAQUE réponse à 1 000 lignes, `range` ou pas (max-rows).
        if (op === "select") {
          const tries = ordre ? [...vise].sort((x, y) => (String(x[ordre!]) < String(y[ordre!]) ? -1 : String(x[ordre!]) > String(y[ordre!]) ? 1 : 0)) : melange(vise);
          const data = tries.slice(de, Math.min(a + 1, de + 1000));
          lectures.push({ table, chaine: chaine.join(" "), n: data.length });
          return Promise.resolve(ok({ data, error: null, status: 200 }));
        }
        if (premiereEcriture) { premiereEcriture = false; o.avantEcriture?.(); }
        const vise2 = rangs.filter((l) => filtres.every((f) => f(l)));
        ecritures.push(table === "races" ? op : `${table}:${op}`);
        if (op === "insert") for (const l of charge as Ligne[]) rangs.push({ id: `n${rangs.length}`, ...l });
        if (op === "upsert") for (const l of charge as Ligne[]) { const i = rangs.findIndex((r) => r.slug === l.slug); if (i >= 0) rangs[i] = l; else rangs.push(l); }
        if (op === "update") for (const l of vise2) Object.assign(l, charge);
        if (op === "delete") for (const l of vise2) rangs.splice(rangs.indexOf(l), 1);
        return Promise.resolve(ok({ data: null, error: null, status: 201 }));
      },
    };
    return q;
  };
  return { admin: { from } as unknown as SupabaseClient, lignes, ecritures, examens, lectures };
}
const repond = (pages: Record<string, string | number | null | typeof ROBOTS_ILLISIBLE>) => {
  const lues: string[] = [];
  const lire = async (url: string): Promise<Lecture> => {
    lues.push(url);
    const p = pages[url];
    if (p === null || p === undefined) return null;
    if (p === ROBOTS_ILLISIBLE) return ROBOTS_ILLISIBLE;
    if (typeof p === "number") return new Response("", { status: p });
    return new Response(p, { status: 200 });
  };
  return { lire, lues };
};
const geoNul = async () => null;
const URL_LISTE = "https://www.chronometrage.com/events";

async function main() {
  await test("le lien de la mention mène à la page de l'événement chez Chronométrage.com", () => {
    assert.equal(lienChronometrage("chronometrage:traildavenas2027:12"), "https://www.chronometrage.com/events/traildavenas2027");
    assert.equal(lienChronometrage("chronometrage:corridadenoel-2:21.1"), "https://www.chronometrage.com/events/corridadenoel-2");
    assert.equal(slugDeSource("chronometrage:lanuitblanchedupilat2027-2:20"), "lanuitblanchedupilat2027-2");
    assert.equal(estSourceChronometrage("topchrono:a:1"), false);
  });

  await test("aucune valeur piégée ne devient un lien ni ne fait tomber la fonction", () => {
    const pieges: unknown[] = [null, undefined, 0, NaN, {}, [], ["chronometrage:x:1"], "", ":", "chronometrage:", "chronometrage::10",
      "chronometrage:x", "CHRONOMETRAGE:x:1", " chronometrage:x:1", "topchrono:x:1", "chronometrage:https://evil.com:10",
      "chronometrage://evil.com:10", "chronometrage:../admin:10", "chronometrage:a/b:10", "chronometrage:a?x=1:10",
      "chronometrage:A:10", "chronometrage:a b:10", "chronometrage:-a:10", "chronometrage:a--b:10", "chronometrage:<script>:10",
      `chronometrage:${"a".repeat(121)}:10`];
    for (const p of pieges) {
      let r: string | null = "pas appelé";
      assert.doesNotThrow(() => { r = lienChronometrage(p); });
      assert.equal(r, null, `lien fabriqué depuis ${JSON.stringify(typeof p === "string" ? p : typeof p)}`);
    }
  });

  await test("exclusion : une course retirée sur demande n'a plus de mention ni de lien", () => {
    assert.equal(lienChronometrage("chronometrage:traildavenas2027:12", ["traildavenas2027"]), null);
    assert.equal(lienChronometrage("chronometrage:traildavenas2027:12", ["autre"]), "https://www.chronometrage.com/events/traildavenas2027");
    assert.ok(Array.isArray(CHRONOMETRAGE_EXCLUES));
  });

  await test("le bouton S'inscrire mène à LEUR page d'inscription (aucun dossard vendu chez nous)", () => {
    const ev = evenementDeFiche(fiche("traildavenas2027"))!;
    const { lignes } = lignesChronometrage(ev, MAINTENANT);
    assert.equal(lignes.length, 2);
    for (const l of lignes) {
      assert.equal(l.inscription_url, "https://www.chronometrage.com/events/traildavenas2027");
      assert.equal(l.registration_url, l.inscription_url);
      assert.deepEqual(lienInscription(l as never, l as never), { url: "https://www.chronometrage.com/events/traildavenas2027", sorte: "inscription" });
    }
    assert.equal(estPlateformeInscription("https://www.chronometrage.com/events/traildavenas2027"), true);
  });

  await test("seuls nom, date, ville et distances sortent : ni prix, ni texte, ni photo, ni contact, ni position", () => {
    const ev = evenementDeFiche(fiche("traildavenas2027"))!;
    const { lignes } = lignesChronometrage(ev, MAINTENANT);
    const permises = new Set(["name", "type", "city", "department", "region", "date", "date_confirmee", "distance_km",
      "registration_url", "inscription_url", "source_id", "source_createur", "source_maj_at", "source_date_maj"]);
    for (const l of lignes) for (const k of Object.keys(l)) assert.ok(permises.has(k), `colonne non promise : ${k}`);
    const tout = JSON.stringify({ ev, lignes });
    for (const interdit of [DESCRIPTION, "dixième édition", PHOTO, "media.dag-system.com", "price", "prix", "0600000000", "0611111111",
      "orga@exemple.fr", "Amicale", "46.19", "4.605", "nb_subscriptions", "298"]) {
      assert.ok(!tout.includes(interdit), `« ${interdit} » est sorti de leur page`);
    }
    assert.deepEqual(lignes.map((l) => [l.name, l.date, l.city, l.distance_km, l.department, l.type]), [
      ["Trail d'Avenas 2027", "2027-01-17", "Avenas", 12, "Rhône", "trail_s"],
      ["Trail d'Avenas 2027", "2027-01-17", "Avenas", 30, "Rhône", "trail_m"],
    ]);
    assert.equal(lignes[0].source_id, "chronometrage:traildavenas2027:12");
    assert.equal(lignes[0].source_createur, "Chronométrage.com");
  });

  await test("épreuves : enfants, marche, relais, vélo, repas écartés ; distances lues dans le titre seulement", () => {
    assert.equal(kmDuTitre("12KM"), 12);
    assert.equal(kmDuTitre("Trail 21,1 km"), 21.1);
    assert.equal(kmDuTitre("Trail du Bourdon 20km"), 20);
    assert.equal(kmDuTitre("Volcanique 15 km"), 15);
    assert.equal(kmDuTitre("Semi-marathon"), 21.1);
    // Le demi n'est PAS un marathon (relecture du 14/12/2026 : ces trois titres rendaient 42,2).
    for (const t of ["Demi-marathon", "Demi Marathon", "1/2 Marathon", "½ marathon"]) assert.equal(kmDuTitre(t), 21.1, t);
    assert.equal(kmDuTitre("Marathon"), 42.2);
    assert.equal(kmDuTitre("Tour du lac 15 km"), 15);
    for (const t of ["900 M COURSE ENFANTS", "2 KM COURSE ENFANTS", "ENFANT 3KM", "MARCHE 5 KM", "Randonnée nocturne 10 km",
      "RELAIS 2 X 5KM", "CHALLENGE-EQUIPE-DE-2-CYCLO+TRAIL-5KM", "Repas Accompagnateurs", "La Virada Adultes", "Trail 3 km", "Marche 12 Km",
      "2 boucles de 5 km", "3 x 6 km", "3X6KM", "Boucle 5 km", "Trail 4 × 10 km",
      "10 km - 2 tours", "3 tours de 5 km", "5 km x 3", "5KM X 3"]) {
      assert.equal(kmDuTitre(t), null, `« ${t} » pris pour une course`);
    }
  });

  await test("la date est le jour LOCAL de la course (La Réunion : la veille au soir en UTC)", () => {
    assert.equal(jourLocal("2026-12-04T21:00:23.000Z", "Indian/Reunion"), "2026-12-05");
    assert.equal(jourLocal("2027-01-17T07:00:29.000Z", "Europe/Paris"), "2027-01-17");
    assert.equal(jourLocal("2027-01-17T07:00:29.000Z", "Fuseau/Inconnu"), "2027-01-17");
    assert.equal(jourLocal("n'importe quoi", "Europe/Paris"), null);
  });

  await test("une fiche incomplète ou hors de France ne produit aucune ligne (rien d'inventé)", () => {
    const sansKm = evenementDeFiche(fiche("x", { jetcodes: [{ type: "eventsubscription", title: "La corrida de Noël" }] }))!;
    assert.equal(lignesChronometrage(sansKm, MAINTENANT).lignes.length, 0);
    assert.match(String(lignesChronometrage(sansKm, MAINTENANT).incomplete), /distance/);
    assert.equal(lignesChronometrage(evenementDeFiche(fiche("x", { country: "BE", postal_code: "4000" }))!, MAINTENANT).lignes.length, 0);
    assert.equal(lignesChronometrage(evenementDeFiche(fiche("x", { postal_code: null }))!, MAINTENANT).lignes.length, 0);
    assert.equal(evenementDeFiche("<html>autre forme</html>"), null);
    assert.equal(evenementsDeListe("<html>autre forme</html>"), null);
    assert.equal(evenementsDeListe(page({ initialEvents: { pages: [{ result: "x" }] } })), null);
  });

  await test("pays : la France d'outre-mer en ISO alpha-2 (RE, GP, MQ, GF, YT) comme en alpha-3", () => {
    for (const pays of ["RE", "GP", "MQ", "GF", "YT", "REU", "FR"]) {
      const ev = evenementDeFiche(fiche("traildavenas2027", { country: pays }))!;
      assert.ok(lignesChronometrage(ev, MAINTENANT).lignes.length > 0, `${pays} pris pour l'étranger`);
    }
    const ev = evenementDeFiche(fiche("traildavenas2027", { country: "BE" }))!;
    assert.equal(lignesChronometrage(ev, MAINTENANT).lignes.length, 0, "la Belgique prise pour la France");
  });

  await test("la commune : nom officiel et position seulement si le NOM concorde (jamais devinée)", async () => {
    const f = (async () => new Response(JSON.stringify([{ nom: "Le Tampon", centre: { coordinates: [55.5, -21.2] } }]))) as unknown as typeof fetch;
    assert.equal(await communeDuCodePostal("97430", "Saint-Leu", f), null, "la seule commune du code postal a remplacé la ville");
    assert.deepEqual(await communeDuCodePostal("97430", "LE TAMPON", f), { nom: "Le Tampon", latitude: -21.2, longitude: 55.5 });
  });

  await test("synchro à blanc : lit, compte, et n'écrit RIEN", async () => {
    const base = fausseBase([]);
    const { lire, lues } = repond({ [URL_LISTE]: liste(["traildavenas2027"]), [pageEvenement("traildavenas2027")]: fiche("traildavenas2027") });
    const b = await synchroniserChronometrage(base.admin, "2026-12-14", MAINTENANT, { ecrire: false, lire, geo: geoNul, pauseMs: 0 });
    assert.equal(b.erreur, undefined);
    assert.equal(b.nouvelles.length, 2);
    assert.deepEqual(base.ecritures, []);
    assert.equal(base.lignes.length, 0);
    assert.deepEqual(lues, [URL_LISTE, pageEvenement("traildavenas2027")]);
  });

  await test("synchro : ajoute, puis ne relit ni ne double une course déjà reprise", async () => {
    const base = fausseBase([]);
    const { lire } = repond({ [URL_LISTE]: liste(["traildavenas2027"]), [pageEvenement("traildavenas2027")]: fiche("traildavenas2027") });
    const b1 = await synchroniserChronometrage(base.admin, "2026-12-14", MAINTENANT, { ecrire: true, lire, geo: geoNul, pauseMs: 0 });
    assert.equal(b1.ajoutees, 2);
    const r2 = repond({ [URL_LISTE]: liste(["traildavenas2027"]) });
    const b2 = await synchroniserChronometrage(base.admin, "2026-12-14", MAINTENANT, { ecrire: true, lire: r2.lire, geo: geoNul, pauseMs: 0 });
    assert.equal(b2.ajoutees, 0); assert.equal(b2.dejaPresentes, 1);
    assert.deepEqual(r2.lues, [URL_LISTE], "la fiche d'une course déjà reprise a été relue");
    assert.equal(base.lignes.length, 2);
  });

  await test("dédoublonnage : une course déjà là sous une autre source est ENRICHIE de leur lien, pas doublée", async () => {
    const base = fausseBase([
      { id: "s1", source_id: "sasdepart:calendrier/rhone-69/#course-trail-davenas:12", name: "Trail d'Avenas", date: "2027-01-17", city: "Avenas", department: "Rhône", distance_km: 12, inscription_url: null },
      { id: "s2", source_id: "sasdepart:calendrier/rhone-69/#course-trail-davenas:30", name: "Trail d'Avenas", date: "2027-01-17", city: "Avenas", department: "Rhône", distance_km: 30, inscription_url: "https://organisateur.fr/inscription" },
    ]);
    const { lire } = repond({ [URL_LISTE]: liste(["traildavenas2027"]), [pageEvenement("traildavenas2027")]: fiche("traildavenas2027") });
    const b = await synchroniserChronometrage(base.admin, "2026-12-14", MAINTENANT, { ecrire: true, lire, geo: geoNul, pauseMs: 0 });
    assert.equal(b.ajoutees, 0); assert.equal(b.doublons.length, 2);
    assert.deepEqual(b.enrichies.map((e) => e.id), ["s1"], "un lien déjà posé a été compté pour remplacement");
    assert.equal(base.lignes.length, 2);
    assert.equal(base.lignes[0].inscription_url, "https://www.chronometrage.com/events/traildavenas2027");
    assert.equal(base.lignes[1].inscription_url, "https://organisateur.fr/inscription", "un lien déjà posé a été remplacé");
  });

  await test("exclusion : la synchro retire leurs lignes et leur lien posé ailleurs, rien d'autre", async () => {
    const lien = pageEvenement("traildavenas2027");
    const base = fausseBase([
      { id: "c1", source_id: "chronometrage:traildavenas2027:12", date: "2027-01-17", inscription_url: lien },
      { id: "c2", source_id: "chronometrage:traildescastors:11", date: "2027-01-24", inscription_url: pageEvenement("traildescastors") },
      { id: "s1", source_id: "sasdepart:x:30", date: "2027-01-17", inscription_url: lien },
      { id: "s2", source_id: "sasdepart:y:10", date: "2027-01-17", inscription_url: "https://organisateur.fr" },
      { id: "s3", source_id: "sasdepart:z:11", date: "2027-01-24", inscription_url: pageEvenement("traildescastors") },
    ]);
    // « leutraildesmusees » : exclue AVANT d'avoir été importée — sa fiche ne doit même pas être lue.
    const { lire, lues } = repond({ [URL_LISTE]: liste(["traildavenas2027", "traildescastors", "leutraildesmusees"]),
      [pageEvenement("leutraildesmusees")]: fiche("leutraildesmusees") });
    const b = await synchroniserChronometrage(base.admin, "2026-12-14", MAINTENANT, { ecrire: true, lire, geo: geoNul, pauseMs: 0, exclues: ["traildavenas2027", "leutraildesmusees"] });
    assert.equal(b.erreur, undefined);
    assert.deepEqual(base.lignes.map((l) => l.id), ["c2", "s1", "s2", "s3"]);
    assert.equal(base.lignes[3].inscription_url, pageEvenement("traildescastors"), "le lien d'une course NON exclue a été retiré");
    assert.equal(base.lignes[1].inscription_url, null, "leur lien est resté sur la course d'une autre source");
    assert.equal(base.lignes[2].inscription_url, "https://organisateur.fr");
    assert.ok(!lues.includes(lien), "la fiche d'une course exclue a été lue");
    assert.ok(!lues.includes(pageEvenement("leutraildesmusees")), "la fiche d'une course exclue avant import a été lue");
    assert.equal(b.ajoutees, 0);
  });

  await test("une lecture ratée, refusée, vide ou de forme changée ne retire RIEN de plus et n'ajoute rien", async () => {
    for (const reponse of [null, 500, 503, ROBOTS_ILLISIBLE, liste([]), "<html>autre forme</html>"]) {
      const base = fausseBase([{ id: "c1", source_id: "chronometrage:traildavenas2027:12", date: "2027-01-17", inscription_url: null }]);
      const { lire } = repond({ [URL_LISTE]: reponse });
      const b = await synchroniserChronometrage(base.admin, "2026-12-14", MAINTENANT, { ecrire: true, lire, geo: geoNul, pauseMs: 0 });
      assert.ok(b.erreur, `aucune erreur pour ${String(reponse).slice(0, 20)}`);
      assert.deepEqual(base.ecritures, [], `écriture après une lecture ${String(reponse).slice(0, 20)}`);
      assert.equal(base.lignes.length, 1);
    }
  });

  await test("liste illisible (refus, 5xx, forme changée, robots.txt illisible) : la course EXCLUE est quand même retirée", async () => {
    for (const reponse of [null, 503, ROBOTS_ILLISIBLE, "<html>autre forme</html>"]) {
      const base = fausseBase([
        { id: "c1", source_id: "chronometrage:retiree:12", date: "2027-01-17", inscription_url: null },
        { id: "c2", source_id: "chronometrage:gardee:12", date: "2027-01-17", inscription_url: null },
        { id: "s1", source_id: "sasdepart:x:10", date: "2027-01-17", inscription_url: pageEvenement("retiree") },
      ]);
      const { lire } = repond({ [URL_LISTE]: reponse });
      const b = await synchroniserChronometrage(base.admin, "2026-12-14", MAINTENANT, { ecrire: true, lire, geo: geoNul, pauseMs: 0, exclues: ["retiree"] });
      assert.ok(b.erreur, `aucune erreur pour ${String(reponse).slice(0, 20)}`);
      assert.deepEqual(base.lignes.map((l) => l.id), ["c2", "s1"], `course exclue gardée après ${String(reponse).slice(0, 20)}`);
      assert.equal(base.lignes[1].inscription_url, null, "leur lien posé ailleurs gardé");
      assert.equal(b.retirees, 1);
    }
  });

  await test("plus de 1 000 lignes : leurs lignes sont lues PAR PAGES (retrait fait, course déjà là pas redoublée)", async () => {
    const lignes: Ligne[] = Array.from({ length: 1000 }, (_, i) => ({ id: `c${String(i).padStart(4, "0")}`, source_id: `chronometrage:ev${i}:10`, date: "2027-01-17", inscription_url: null }));
    lignes.push({ id: "c1000", source_id: "chronometrage:retiree:12", date: "2027-01-17", inscription_url: null });
    lignes.push({ id: "c1001", source_id: "chronometrage:traildavenas2027:12", date: "2027-01-17", inscription_url: null });
    const autres: Ligne[] = Array.from({ length: 1000 }, (_, i) => ({ id: `s${String(i).padStart(4, "0")}`, source_id: `autre:${i}`, date: "2027-01-17", inscription_url: `https://www.chronometrage.com/events/ev${i}` }));
    autres.push({ id: "s1000", source_id: "autre:x", date: "2027-01-17", inscription_url: pageEvenement("retiree") });
    const base = fausseBase([...lignes, ...autres]);
    const { lire, lues } = repond({ [URL_LISTE]: liste(["traildavenas2027"]), [pageEvenement("traildavenas2027")]: fiche("traildavenas2027") });
    const b = await synchroniserChronometrage(base.admin, "2026-12-14", MAINTENANT, { ecrire: true, lire, geo: geoNul, pauseMs: 0, exclues: ["retiree"] });
    assert.equal(b.retirees, 1, "retrait muet au-delà de 1 000 lignes");
    assert.ok(!base.lignes.some((l) => l.id === "c1000"));
    assert.equal(base.lignes.find((l) => l.id === "s1000")?.inscription_url, null, "lien vers la course exclue gardé au-delà de 1 000 lignes");
    assert.deepEqual(lues, [URL_LISTE], "course déjà en base (au-delà de 1 000 lignes) relue pour être ajoutée de nouveau");
    assert.equal(b.ajoutees, 0);
    // Chaque page est TRIÉE par id avant d'être découpée (sans quoi Postgres rend un ordre arbitraire).
    const nos = base.lectures.filter((l) => l.chaine.startsWith("like:source_id:chronometrage:%"));
    const leurs = base.lectures.filter((l) => l.chaine.startsWith("like:inscription_url:%chronometrage.com%"));
    assert.deepEqual(nos.map((l) => l.chaine), ["like:source_id:chronometrage:% order:id range:0-999", "like:source_id:chronometrage:% order:id range:1000-1999"]);
    assert.deepEqual(leurs.map((l) => l.chaine), ["like:inscription_url:%chronometrage.com% order:id range:0-999", "like:inscription_url:%chronometrage.com% order:id range:1000-1999"]);
  });

  await test("pagination : une page incomplète (999 lignes) est la dernière ; la lecture des doublons est triée aussi", async () => {
    const base = fausseBase(Array.from({ length: 999 }, (_, i) => ({ id: `c${String(i).padStart(4, "0")}`, source_id: `chronometrage:ev${i}:10`, date: "2027-01-17", inscription_url: null })));
    const { lire } = repond({ [URL_LISTE]: liste(["traildavenas2027"]), [pageEvenement("traildavenas2027")]: fiche("traildavenas2027") });
    await synchroniserChronometrage(base.admin, "2026-12-14", MAINTENANT, { ecrire: false, lire, geo: geoNul, pauseMs: 0 });
    assert.equal(base.lectures.filter((l) => l.chaine.startsWith("like:source_id:chronometrage:%")).length, 1, "page de 999 lignes suivie d'une lecture de plus");
    // La lecture du reste du catalogue aux mêmes dates (doublons) : triée par id, puis découpée.
    const autres = base.lectures.filter((l) => l.chaine.includes("range:") && !l.chaine.startsWith("like:"));
    assert.ok(autres.length >= 1);
    for (const l of autres) assert.match(l.chaine, /order:id range:\d+-\d+$/, `lecture des doublons sans ordre : ${l.chaine}`);
  });

  await test("leur lien posé ailleurs sous une AUTRE forme (http, sans www, /fr/, requête) est retiré aussi s'il mène à une course exclue", async () => {
    const base = fausseBase([
      { id: "s1", source_id: "sasdepart:a:10", date: "2027-01-17", inscription_url: "http://chronometrage.com/fr/events/retiree/?x=1" },
      { id: "s2", source_id: "sasdepart:b:10", date: "2027-01-17", inscription_url: "https://chronometrage.com/events/gardee" },
      { id: "s3", source_id: "sasdepart:c:10", date: "2027-01-17", inscription_url: "https://evil.fr/chronometrage.com/events/retiree" },
    ]);
    const { lire } = repond({ [URL_LISTE]: liste(["autre"]), [pageEvenement("autre")]: fiche("autre") });
    const b = await synchroniserChronometrage(base.admin, "2026-12-14", MAINTENANT, { ecrire: true, lire, geo: geoNul, pauseMs: 0, exclues: ["retiree"] });
    assert.equal(b.liensARetirer, 1);
    assert.deepEqual(base.lignes.filter((l) => String(l.id).startsWith("s")).map((l) => l.inscription_url), [null, "https://chronometrage.com/events/gardee", "https://evil.fr/chronometrage.com/events/retiree"]);
  });

  await test("retrait : la garde « source_id chronometrage:% » protège une ligne d'une autre source au même id", async () => {
    // Deux lignes partagent l'id « x » (cas d'école) : seule la nôtre peut partir, en lot comme ligne par ligne.
    for (const repli of [false, true]) {
      const base = fausseBase([
        { id: "x", source_id: "chronometrage:retiree:12", date: "2027-01-17", inscription_url: null },
        { id: "x", source_id: "sasdepart:autre:12", date: "2027-01-17", inscription_url: null },
      ], { pannes: repli ? [{ op: "delete", error: { message: "violates foreign key constraint", code: "23503" }, status: 409, si: (f) => f.includes("in:id") }] : [] });
      const { lire } = repond({ [URL_LISTE]: liste(["autre"]), [pageEvenement("autre")]: fiche("autre") });
      await synchroniserChronometrage(base.admin, "2026-12-14", MAINTENANT, { ecrire: true, lire, geo: geoNul, pauseMs: 0, exclues: ["retiree"] });
      assert.deepEqual(base.lignes.filter((l) => l.id === "x").map((l) => l.source_id), ["sasdepart:autre:12"], `ligne d'une autre source supprimée (repli ${repli})`);
    }
  });

  await test("ajout refusé pour de bon (droits, 403/42501) : erreur NON passagère, la tâche rougit", async () => {
    const base = fausseBase([], { pannes: [{ op: "insert", error: { message: "permission denied", code: "42501" }, status: 403 }] });
    const { lire } = repond({ [URL_LISTE]: liste(["traildavenas2027"]), [pageEvenement("traildavenas2027")]: fiche("traildavenas2027") });
    const b = await synchroniserChronometrage(base.admin, "2026-12-14", MAINTENANT, { ecrire: true, lire, geo: geoNul, pauseMs: 0 });
    assert.match(String(b.erreur), /ajout refusé/);
    assert.equal(b.passager, false);
  });

  await test("retrait en 503 : reporté (passager), pas relancé ligne par ligne, rien de retiré", async () => {
    const base = fausseBase([{ id: "c1", source_id: "chronometrage:retiree:12", date: "2027-01-17", inscription_url: null }],
      { pannes: [{ op: "delete", error: { message: "réponse inattendue" }, status: 503, si: (f) => f.includes("in:id") }] });
    const { lire } = repond({ [URL_LISTE]: liste(["autre"]), [pageEvenement("autre")]: fiche("autre") });
    const b = await synchroniserChronometrage(base.admin, "2026-12-14", MAINTENANT, { ecrire: true, lire, geo: geoNul, pauseMs: 0, exclues: ["retiree"] });
    assert.match(b.avertissements.join(" "), /retrait reporté \(passager\)/);
    assert.equal(b.retirees, 0, "un 503 relancé ligne par ligne comme un refus");
    assert.equal(base.lignes.filter((l) => l.id === "c1").length, 1);
  });

  await test("exclusion à l'AFFICHAGE : une course exclue encore en base ne se montre plus nulle part, son lien n'est plus un bouton", () => {
    const exclues = CHRONOMETRAGE_EXCLUES as string[];
    exclues.push("retiree");
    try {
      // Le filtre unique des lectures publiques : sans toucher aux lignes sans source (NULL).
      const appels: string[] = [];
      const q = { or(f: string) { appels.push(f); return q; } };
      sansCoursesExclues(q);
      assert.deepEqual(appels, ['source_id.is.null,source_id.not.like."chronometrage:retiree:*"']);
      const vide: string[] = []; const q2 = { or(f: string) { vide.push(f); return q2; } };
      sansCoursesExclues(q2, []);
      assert.deepEqual(vide, [], "filtre posé sans exclusion");
      assert.equal(ligneChronometrageExclue({ source_id: "chronometrage:retiree:12" }), true);
      assert.equal(ligneChronometrageExclue({ source_id: "chronometrage:gardee:12" }), false);
      assert.equal(ligneChronometrageExclue({ source_id: null }), false);
      // Le bouton passe au lien suivant : jamais vers la course retirée, sous aucune forme.
      for (const u of [pageEvenement("retiree"), "http://chronometrage.com/fr/events/retiree/?x=1"]) {
        assert.equal(lienVersExclue(u), true);
        assert.deepEqual(lienInscription({ inscription_url: u, site_officiel: "https://organisateur.fr", registration_url: u }),
          { url: "https://organisateur.fr", sorte: "officiel" });
        assert.equal(lienInscription({ inscription_url: u, registration_url: u }), null);
        const html = renderToStaticMarkup(createElement(LiensCourse, { detail: { source_id: "sasdepart:x:12", inscription_url: u, site_officiel: "https://organisateur.fr" } as never,
          course: { name: "X", date: "2027-01-17" }, d: RX.fr }));
        assert.ok(!html.toLowerCase().includes("chronometrage.com"), `lien vers la course exclue affiché : ${u}`);
      }
    } finally { exclues.pop(); }
    assert.deepEqual(CHRONOMETRAGE_EXCLUES, []);
    // Chaque lecture publique passe par le filtre (liste, carte, catalogue, recherche, sitemap, tableau de bord)
    // ou écarte la ligne (fiche, détail, lettre).
    for (const [f, n] of [["src/lib/races/catalogue.ts", 3], ["src/app/api/races/list/route.ts", 1], ["src/app/api/races/search/route.ts", 1],
      ["src/app/sitemap.ts", 2], ["src/app/dashboard/races/page.tsx", 2]] as const) {
      assert.equal((sans(f).match(/sansCoursesExclues\((sb|supabaseAdmin|admin)\s*\.from\("races"\)/g) ?? []).length, n, `${f} lit des courses exclues`);
    }
    assert.match(sans("src/app/api/races/detail/route.ts"), /if \(ligneChronometrageExclue\(data as [^)]*\)\) return NextResponse\.json\(\{ error: "introuvable" \}, \{ status: 404 \}\);/);
    assert.match(sans("src/app/courses/[slug]/page.tsx"), /if \(ligneChronometrageExclue\(data\[0\] as [^)]*\)\) return null;/);
    assert.match(sans("src/app/api/newsletter/weekly/route.ts"), /if \(ligneChronometrageExclue\(r\)\) continue;/);
  });

  await test("à l'écriture : un lien d'inscription lu chez un organisateur vers leur site est ramené à la forme canonique", () => {
    const html = `<a href="http://chronometrage.com/fr/events/traildavenas2027/?utm=x">Inscriptions</a>`;
    assert.equal(lienInscriptionSite(html, "https://organisateur.fr/", 2026)?.url, pageEvenement("traildavenas2027"));
  });

  await test("ajout refusé (insert en échec) : le retrait demandé est quand même fait", async () => {
    const base = fausseBase([{ id: "c1", source_id: "chronometrage:retiree:12", date: "2027-01-17", inscription_url: null }],
      { pannes: [{ op: "insert", error: { message: "permission denied", code: "42501" }, status: 403 }] });
    const { lire } = repond({ [URL_LISTE]: liste(["traildavenas2027"]), [pageEvenement("traildavenas2027")]: fiche("traildavenas2027") });
    const b = await synchroniserChronometrage(base.admin, "2026-12-14", MAINTENANT, { ecrire: true, lire, geo: geoNul, pauseMs: 0, exclues: ["retiree"] });
    assert.match(String(b.erreur), /ajout refusé/);
    assert.deepEqual(base.lignes.map((l) => l.id), [], "la course exclue est restée");
    assert.equal(b.retirees, 1);
  });

  await test("robots.txt illisible (5xx, délai) : PASSAGER, jamais un refus ; une fiche est reportée, pas notée refusée", async () => {
    const base = fausseBase([]);
    const b = await synchroniserChronometrage(base.admin, "2026-12-14", MAINTENANT,
      { ecrire: true, lire: repond({ [URL_LISTE]: ROBOTS_ILLISIBLE }).lire, geo: geoNul, pauseMs: 0 });
    assert.equal(b.passager, true, "robots.txt illisible compté comme refus");
    const bRefus = await synchroniserChronometrage(base.admin, "2026-12-14", MAINTENANT,
      { ecrire: true, lire: repond({ [URL_LISTE]: null }).lire, geo: geoNul, pauseMs: 0 });
    assert.equal(bRefus.passager, false, "un vrai refus compté comme passager");
    const base2 = fausseBase([]);
    const b2 = await synchroniserChronometrage(base2.admin, "2026-12-14", MAINTENANT, { ecrire: true, geo: geoNul, pauseMs: 0,
      lire: repond({ [URL_LISTE]: liste(["traildavenas2027"]), [pageEvenement("traildavenas2027")]: ROBOTS_ILLISIBLE }).lire });
    assert.equal(b2.reportees, 1);
    assert.deepEqual(b2.examines, [], "fiche notée (refusée) alors que robots.txt était seulement illisible");
    // Le lecteur par défaut distingue les deux : etatLecture rend « inconnu » pour un robots.txt illisible.
    const synchro = sans("src/lib/races/chronometrageSynchro.ts");
    assert.match(synchro, /if \(etat === "inconnu"\) return ROBOTS_ILLISIBLE;/);
    assert.match(sans("src/lib/races/lecturePolie.ts"), /if \(rb === "inconnu"\) return "inconnu";/);
  });

  await test("garde-fou : au-delà du seuil de retraits, rien n'est retiré (et c'est signalé)", async () => {
    assert.equal(SEUILS.retraits, 30, "seuil de retraits changé sans relecture");
    // Les LIENS seuls dépassent le seuil (aucune de nos lignes) : la tâche échoue aussi.
    const liensSeuls = fausseBase(Array.from({ length: 31 }, (_, i) => ({ id: `s${i}`, source_id: `sasdepart:${i}:10`, date: "2027-01-17", inscription_url: pageEvenement(`lien${i}`) })));
    const bl = await synchroniserChronometrage(liensSeuls.admin, "2026-12-14", MAINTENANT, { ecrire: true, geo: geoNul, pauseMs: 0,
      lire: repond({ [URL_LISTE]: liste(["autre"]), [pageEvenement("autre")]: fiche("autre") }).lire, exclues: Array.from({ length: 31 }, (_, i) => `lien${i}`) });
    assert.match(String(bl.erreur), /ARRÊT des retraits/, "31 liens à retirer passés sans arrêt");
    assert.deepEqual(liensSeuls.ecritures, []);
    // Exactement au seuil (30) : les retraits se font.
    const auSeuil = fausseBase(Array.from({ length: 30 }, (_, i) => ({ id: `c${i}`, source_id: `chronometrage:k${i}:10`, date: "2027-01-17", inscription_url: null })));
    const bs = await synchroniserChronometrage(auSeuil.admin, "2026-12-14", MAINTENANT, { ecrire: true, geo: geoNul, pauseMs: 0,
      lire: repond({ [URL_LISTE]: liste(["autre"]), [pageEvenement("autre")]: fiche("autre") }).lire, exclues: Array.from({ length: 30 }, (_, i) => `k${i}`) });
    assert.equal(bs.retirees, 30);
    const n = 31;
    const base = fausseBase(Array.from({ length: n }, (_, i) => ({ id: `c${i}`, source_id: `chronometrage:course${i}:10`, date: "2027-01-17", inscription_url: null })));
    const { lire } = repond({ [URL_LISTE]: liste(["autre"]), [pageEvenement("autre")]: fiche("autre") });
    const b = await synchroniserChronometrage(base.admin, "2026-12-14", MAINTENANT,
      { ecrire: true, lire, geo: geoNul, pauseMs: 0, exclues: Array.from({ length: n }, (_, i) => `course${i}`) });
    // Une promesse faite à la source : la TÂCHE échoue (500 + error_logs), pas un simple avertissement.
    assert.match(String(b.erreur), /ARRÊT des retraits/);
    assert.equal(b.passager, false, "seuil de retraits classé passager : la tâche resterait verte");
    assert.ok(!base.ecritures.includes("delete"), "retraits faits au-delà du seuil");
    assert.equal(base.lignes.filter((l) => String(l.source_id).startsWith("chronometrage:course")).length, n);
    // Au-delà du seuil d'AJOUTS, rien n'est ajouté.
    const slugs = Array.from({ length: SEUILS.ajouts }, (_, i) => `ev${i}`);
    const pages: Record<string, string> = { [URL_LISTE]: liste(slugs) };
    for (const s of slugs) pages[pageEvenement(s)] = fiche(s, { name: `Trail ${s}` });
    const base2 = fausseBase([]);
    const b2 = await synchroniserChronometrage(base2.admin, "2026-12-14", MAINTENANT, { ecrire: true, lire: repond(pages).lire, geo: geoNul, pauseMs: 0, maxFiches: SEUILS.ajouts });
    assert.match(String(b2.erreur), /ARRÊT/);
    assert.deepEqual(base2.ecritures, []);
  });


  await test("mention : due dès que le bouton d'inscription AFFICHÉ mène chez eux (course enrichie d'une autre source)", () => {
    const lien = pageEvenement("traildavenas2027");
    assert.equal(mentionChronometrage({ source_id: "sasdepart:x:12", inscription_url: lien, registration_url: "https://sasdepart.fr/x" }), lien);
    assert.equal(mentionChronometrage({ source_id: "chronometrage:traildavenas2027:12" }), lien);
    // Le bouton affiché mène ailleurs (inscription directe chez l'organisateur) : pas de mention.
    assert.equal(mentionChronometrage({ source_id: "sasdepart:x:12", inscription_url: "https://organisateur.fr", registration_url: lien }), null);
    assert.equal(mentionChronometrage({ source_id: "sasdepart:x:12", inscription_url: lien }, ["traildavenas2027"]), null, "course exclue");
    // Toutes les formes de LEUR adresse (relecture du 14/12/2026) : la mention suit, vers la page canonique.
    for (const u of [`${lien}/`, `${lien}?x=1`, `${lien}#inscription`, "https://chronometrage.com/events/traildavenas2027",
      "http://www.chronometrage.com/events/traildavenas2027", "https://WWW.Chronometrage.com/fr/events/traildavenas2027/",
      "https://www.chronometrage.com/en-gb/events/TrailDavenas2027"]) {
      assert.equal(lienChronometrageDuLien(u), lien, `forme non reconnue : ${u}`);
      assert.equal(normaliserLienChronometrage(u), lien, `forme non normalisée : ${u}`);
      assert.equal(mentionChronometrage({ source_id: "sasdepart:x:12", inscription_url: u }), lien, `bouton sans mention : ${u}`);
      assert.equal(lienChronometrageDuLien(u, ["traildavenas2027"]), null, `exclue sous la forme ${u}`);
    }
    // Tout sous-domaine et le point final, et la suite du chemin après le slug : même règle que les
    // plateformes d'inscription (relecture du 14/12/2026 : « inscription.chronometrage.com » donnait un
    // bouton sans mention, jamais retiré).
    for (const u of ["https://inscription.chronometrage.com/events/traildavenas2027", "https://www.chronometrage.com./events/traildavenas2027",
      "https://chronometrage.com/events/traildavenas2027/inscription", "https://a.b.chronometrage.com/fr/events/traildavenas2027/x/y?z=1"]) {
      assert.equal(lienChronometrageDuLien(u), lien, `forme non reconnue : ${u}`);
      assert.equal(estPlateformeInscription(u), true, `plateforme non reconnue : ${u}`);
      assert.equal(lienVersExclue(u, ["traildavenas2027"]), true, `exclue non reconnue sous la forme ${u}`);
    }
    for (const u of ["https://www.chronometrage.com.evil.fr/events/x", "https://evilchronometrage.com/events/x", "https://chronometrage.com.evil.fr./events/x"]) {
      assert.equal(estPlateformeInscription(u), false, `plateforme reconnue à tort : ${u}`);
    }
    // Leur site sans événement lisible : mention vers leur accueil (le bouton mène bien chez eux).
    assert.equal(lienChronometrageDuLien("https://www.chronometrage.com/evenements"), "https://www.chronometrage.com/");
    assert.equal(lienChronometrageDuLien("https://www.chronometrage.com/events/"), "https://www.chronometrage.com/");
    assert.equal(normaliserLienChronometrage("https://organisateur.fr/inscription"), "https://organisateur.fr/inscription");
    for (const u of ["https://www.chronometrage.com.evil.fr/events/x", "https://evilchronometrage.com/events/x", "https://evil.fr/https://www.chronometrage.com/events/x",
      "https://x@www.chronometrage.com/events/x", "ftp://www.chronometrage.com/events/x", "javascript:alert(1)", null, 3]) {
      assert.equal(lienChronometrageDuLien(u), null, `lien reconnu à tort : ${String(u)}`);
    }
    const page = sans("src/app/courses/[slug]/page.tsx");
    assert.match(page, /const chronometrage = mentionChronometrage\(c as /, "la fiche ne regarde que source_id");
    // L'application : LiensCourse lit le lien du bouton qu'il AFFICHE (`insc`), pas seulement source_id.
    assert.match(sans("src/components/races/LiensCourse.tsx"), /\?\? lienChronometrageDuLien\(insc\?\.url\);/, "l'appli ne regarde que source_id");
  });

  await test("lettre hebdomadaire : une course Chronométrage.com part avec « Source : Chronométrage.com » et son lien, en 5 langues", () => {
    const lien = pageEvenement("traildavenas2027");
    const attendu: Record<string, string> = { fr: "Source :", en: "Source:", de: "Quelle:", es: "Fuente:", pt: "Fonte:" };
    for (const l of LANGUES_LETTRE) {
      const { html, texte } = construireEmail(l, [], [{ nom: "Trail d'Avenas", date: "2027-01-17", ville: "Avenas", distance: 12, url: lien,
        source: { nom: SOURCE_CHRONOMETRAGE, lien } }], "https://pacevo.fr/d", "https://pacevo.fr");
      assert.match(html, new RegExp(`${attendu[l]} <a href="${lien.replace(/[.]/g, "\\.")}"[^>]*>Chronométrage\\.com</a>`), `mention absente du HTML en ${l}`);
      assert.ok(texte.includes(`${attendu[l]} Chronométrage.com (${lien})`), `mention absente du texte brut en ${l}`);
    }
    const sansSource = construireEmail("fr", [], [{ nom: "X", date: "2027-01-17", ville: null, distance: null, url: null }], "https://pacevo.fr/d", "https://pacevo.fr");
    assert.ok(!sansSource.html.includes("Source :"), "une mention sans source");
    const route = sans("src/app/api/newsletter/weekly/route.ts");
    assert.match(route, /\.select\("name, date, city, distance_km, registration_url, inscription_url, site_officiel, source_id"\)/, "la lettre ne lit pas la source");
    // Ancré DANS l'objet poussé (relecture du 14/12/2026 : `source: null` au site d'appel survivait).
    const objet = /courses\.push\(\{([\s\S]*?)\}\);/.exec(route)?.[1] ?? "";
    assert.match(objet, /\burl: urlCourse,/, "le lien cliquable n'est pas celui que désigne la mention");
    assert.match(objet, /\bsource: tick \? \{ nom: "TickRace", lien: tick\.lien \} : chrono \? \{ nom: SOURCE_CHRONOMETRAGE, lien: chrono \}\s*: nextrun \? \{ nom: SOURCE_NEXTRUN, lien: nextrun \} : null,/);
    // Course enrichie (autre source, LEUR lien d'inscription) : le lien cliquable est le leur, pas registration_url.
    assert.match(route, /const chronoInscription = mentionChronometrage\(r\);/);
    assert.match(route, /const urlCourse = estLienTickRacePacevo\(r\.inscription_url\) \? String\(r\.inscription_url\)\s*: chronoInscription \?\? nextrunInscription \?\? \(r\.registration_url \? String\(r\.registration_url\) : null\);/);
    assert.match(route, /const chrono = chronoInscription \?\? lienChronometrageDuLien\(urlCourse\);/);
  });

  await test("mémoire : 12 événements refusés devant 1 bon — le bon est importé, les refusés ne sont relus qu'après 7 jours", async () => {
    const slugs = [...Array.from({ length: 12 }, (_, i) => `kids${i}`), "bon"];
    const pages: Record<string, string> = { [URL_LISTE]: liste(slugs) };
    for (const s of slugs) pages[pageEvenement(s)] = fiche(s, { name: `Trail ${s}`, jetcodes: [{ type: "eventsubscription", title: s === "bon" ? "15KM" : "ENFANT 2KM" }] });
    const base = fausseBase([]);
    const jour = (j: number) => new Date(Date.parse(MAINTENANT) + j * 864e5).toISOString();
    const r1 = repond(pages);
    const b1 = await synchroniserChronometrage(base.admin, "2026-12-14", jour(0), { ecrire: true, lire: r1.lire, geo: geoNul, pauseMs: 0, maxFiches: 12 });
    assert.equal(b1.ajoutees, 0, "le 1er jour lit les 12 premiers");
    assert.equal(base.examens!.length, 12);
    const r2 = repond(pages);
    const b2 = await synchroniserChronometrage(base.admin, "2026-12-14", jour(1), { ecrire: true, lire: r2.lire, geo: geoNul, pauseMs: 0, maxFiches: 12 });
    assert.equal(b2.ajoutees, 1, "le bon reste bloqué derrière les refusés");
    assert.deepEqual(r2.lues, [URL_LISTE, pageEvenement("bon")], "des refusés ont été relus le lendemain");
    const r3 = repond(pages);
    await synchroniserChronometrage(base.admin, "2026-12-14", jour(RELECTURE_JOURS - 1), { ecrire: true, lire: r3.lire, geo: geoNul, pauseMs: 0, maxFiches: 12 });
    assert.deepEqual(r3.lues, [URL_LISTE], "relus avant 7 jours");
    const r4 = repond(pages);
    await synchroniserChronometrage(base.admin, "2026-12-14", jour(RELECTURE_JOURS), { ecrire: true, lire: r4.lire, geo: geoNul, pauseMs: 0, maxFiches: 12 });
    assert.equal(r4.lues.length, 13, "pas relus après 7 jours");
  });

  await test("tri : au jour 8, 12 refusés redevenus dus, listés AVANT 12 événements neufs — les neufs sont lus d'abord", async () => {
    const refuses = Array.from({ length: 12 }, (_, i) => `kids${i}`), neufs = Array.from({ length: 12 }, (_, i) => `neuf${i}`);
    const slugs = [...refuses, ...neufs];
    const pages: Record<string, string> = { [URL_LISTE]: liste(slugs) };
    for (const s of slugs) pages[pageEvenement(s)] = fiche(s, { name: `Trail ${s}`, jetcodes: [{ type: "eventsubscription", title: s.startsWith("neuf") ? "15KM" : "ENFANT 2KM" }] });
    const jour = (j: number) => new Date(Date.parse(MAINTENANT) + j * 864e5).toISOString();
    const base = fausseBase([], { examens: refuses.map((s) => ({ slug: s, resultat: "incomplete", examine_le: jour(0) })) });
    const r = repond(pages);
    const b = await synchroniserChronometrage(base.admin, "2026-12-14", jour(RELECTURE_JOURS + 1), { ecrire: true, lire: r.lire, geo: geoNul, pauseMs: 0, maxFiches: 12 });
    assert.deepEqual(r.lues.slice(1), neufs.map(pageEvenement), "des refusés ont été relus avant les neufs");
    assert.equal(b.ajoutees, 12);
    assert.equal(b.reportees, 12);
  });

  await test("mémoire absente (migration 056 non exécutée) : la synchro marche quand même et le signale", async () => {
    const base = fausseBase([], { examens: null });
    const { lire } = repond({ [URL_LISTE]: liste(["traildavenas2027"]), [pageEvenement("traildavenas2027")]: fiche("traildavenas2027") });
    const b = await synchroniserChronometrage(base.admin, "2026-12-14", MAINTENANT, { ecrire: true, lire, geo: geoNul, pauseMs: 0 });
    assert.equal(b.erreur, undefined); assert.equal(b.ajoutees, 2); assert.equal(b.memoire, false);
    assert.match(b.avertissements.join(" "), /migration 056/);
  });

  await test("doublon par nom : seulement si la distance concorde (une course en 41 km ne cache pas nos 12 et 30 km)", async () => {
    const base = fausseBase([
      { id: "x1", source_id: "autre:1", name: "Trail d'Avenas", date: "2027-01-17", city: "Deux-Grosnes", department: "Rhône", distance_km: 41, inscription_url: null },
      { id: "x2", source_id: "autre:2", name: "Trail d'Avenas", date: "2027-01-17", city: "Deux-Grosnes", department: "Rhône", distance_km: 30.2, inscription_url: null },
    ]);
    const { lire } = repond({ [URL_LISTE]: liste(["traildavenas2027"]), [pageEvenement("traildavenas2027")]: fiche("traildavenas2027") });
    const b = await synchroniserChronometrage(base.admin, "2026-12-14", MAINTENANT, { ecrire: true, lire, geo: geoNul, pauseMs: 0 });
    assert.deepEqual(b.nouvelles.map((l) => l.distance_km), [12], "la 12 km a été perdue, ou la 30 km doublée");
    assert.equal(b.doublons.length, 1);
    assert.deepEqual(b.enrichies.map((e) => e.id), ["x2"]);
    // Une ligne d'une autre source SANS distance couvre le nom : prudence, pas de doublon possible.
    const base2 = fausseBase([{ id: "y", source_id: "autre:3", name: "Trail d'Avenas", date: "2027-01-17", city: "Ailleurs", department: "Rhône", distance_km: null, inscription_url: null }]);
    const b2 = await synchroniserChronometrage(base2.admin, "2026-12-14", MAINTENANT, { ecrire: false, lire, geo: geoNul, pauseMs: 0 });
    assert.equal(b2.nouvelles.length, 0); assert.equal(b2.enrichies.length, 0, "lien posé sur une ligne sans distance");
  });

  await test("même lieu, même jour, même distance mais AUTRE NOM : ce n'est pas un doublon, rien n'est enrichi", async () => {
    const base = fausseBase([
      { id: "z1", source_id: "autre:1", name: "Corrida de la Saint-Sylvestre", date: "2027-01-17", city: "Avenas", department: "Ain", distance_km: 12, inscription_url: null },
      { id: "z2", source_id: "autre:2", name: "Les Foulées d'Avenas", date: "2027-01-17", city: "Avenas", department: "Ain", distance_km: 30, inscription_url: null },
    ]);
    const { lire } = repond({ [URL_LISTE]: liste(["traildavenas2027"]), [pageEvenement("traildavenas2027")]: fiche("traildavenas2027") });
    const b = await synchroniserChronometrage(base.admin, "2026-12-14", MAINTENANT, { ecrire: false, lire, geo: geoNul, pauseMs: 0 });
    assert.deepEqual(b.nouvelles.map((l) => l.distance_km), [12], "une autre course au même lieu a caché la nôtre");
    assert.deepEqual(b.enrichies.map((e) => e.id), ["z2"], "lien posé sur une autre course du même lieu");
    assert.equal(nomProche("Trail d'Avenas 2027", "TRAIL D'AVENAS"), true);
    assert.equal(nomProche("Les Foulées de Beaugeay", "Foulées de Beaugeay 2026"), true);
    assert.equal(nomProche("Trail d'Avenas 2027", "Corrida de la Saint-Sylvestre"), false);
    assert.equal(nomProche("Trail du Pilat", "Trail des Crêtes"), false);
  });

  await test("même fournée : deux événements identiques (nom, date, ville, distance) ne font qu'une ligne", async () => {
    const base = fausseBase([]);
    const { lire } = repond({ [URL_LISTE]: liste(["traildavenas2027", "traildavenas2027-2"]),
      [pageEvenement("traildavenas2027")]: fiche("traildavenas2027"), [pageEvenement("traildavenas2027-2")]: fiche("traildavenas2027-2") });
    const b = await synchroniserChronometrage(base.admin, "2026-12-14", MAINTENANT, { ecrire: true, lire, geo: geoNul, pauseMs: 0 });
    assert.equal(b.ajoutees, 2); assert.equal(b.doublons.length, 2);
  });

  await test("retrait refusé (course liée à un résultat) : les ajouts passent, les autres retraits aussi, l'échec est signalé", async () => {
    const base = fausseBase([
      { id: "c1", source_id: "chronometrage:liee:12", date: "2027-01-17", inscription_url: null },
      { id: "c2", source_id: "chronometrage:libre:12", date: "2027-01-17", inscription_url: null },
    ], { pannes: [
      { op: "delete", error: { message: "update or delete on table races violates foreign key constraint", code: "23503" }, status: 409, si: (f) => f.includes("in:id") },
      { op: "delete", error: { message: "update or delete on table races violates foreign key constraint", code: "23503" }, status: 409, si: (f) => f.includes("eq:id:c1") },
    ] });
    const { lire } = repond({ [URL_LISTE]: liste(["traildavenas2027"]), [pageEvenement("traildavenas2027")]: fiche("traildavenas2027") });
    const b = await synchroniserChronometrage(base.admin, "2026-12-14", MAINTENANT, { ecrire: true, lire, geo: geoNul, pauseMs: 0, exclues: ["liee", "libre"] });
    assert.equal(b.erreur, undefined);
    assert.equal(b.ajoutees, 2, "les ajouts du jour ont été bloqués");
    assert.deepEqual(base.lignes.filter((l) => String(l.source_id).startsWith("chronometrage:li")).map((l) => l.id), ["c1"]);
    assert.equal(b.retirees, 1);
    assert.match(b.avertissements.join(" "), /retrait refusé/);
    const route = sans("src/app/api/cron/chronometrage/route.ts");
    assert.match(route, /for \(const m of b\.avertissements\) \{\s*await journaliserEchecUneFois\(/, "avertissements non journalisés");
  });

  await test("passager ou refus : décidé avec le STATUT de la réponse, pas sur le seul message", async () => {
    const lit = () => repond({ [URL_LISTE]: liste(["traildavenas2027"]), [pageEvenement("traildavenas2027")]: fiche("traildavenas2027") }).lire;
    const panne = (status: number, code?: string) => fausseBase([], { pannes: [{ op: "select", error: { message: "réponse inattendue", code }, status }] });
    const b503 = await synchroniserChronometrage(panne(503).admin, "2026-12-14", MAINTENANT, { ecrire: true, lire: lit(), geo: geoNul, pauseMs: 0 });
    assert.ok(b503.erreur); assert.equal(b503.passager, true, "un 503 de la base compté comme refus");
    const b403 = await synchroniserChronometrage(panne(403, "42501").admin, "2026-12-14", MAINTENANT, { ecrire: true, lire: lit(), geo: geoNul, pauseMs: 0 });
    assert.ok(b403.erreur); assert.equal(b403.passager, false, "un refus de droits compté comme passager");
    const bIns = await synchroniserChronometrage(fausseBase([], { pannes: [{ op: "insert", error: { message: "réponse inattendue" }, status: 504 }] }).admin,
      "2026-12-14", MAINTENANT, { ecrire: true, lire: lit(), geo: geoNul, pauseMs: 0 });
    assert.equal(bIns.passager, true, "insert : statut ignoré");
  });

  await test("enrichir : un lien posé ENTRE la lecture et l'écriture (la veille) n'est jamais écrasé", async () => {
    const lignes: Ligne[] = [{ id: "s1", source_id: "sasdepart:a:12", name: "Trail d'Avenas", date: "2027-01-17", city: "Avenas", department: "Rhône", distance_km: 12, inscription_url: null }];
    const base = fausseBase(lignes, { avantEcriture: () => { lignes[0].inscription_url = "https://veille.fr/inscription"; } });
    const { lire } = repond({ [URL_LISTE]: liste(["traildavenas2027"]), [pageEvenement("traildavenas2027")]: fiche("traildavenas2027") });
    const b = await synchroniserChronometrage(base.admin, "2026-12-14", MAINTENANT, { ecrire: true, lire, geo: geoNul, pauseMs: 0 });
    assert.equal(b.enrichies.length, 1);
    assert.equal(lignes[0].inscription_url, "https://veille.fr/inscription");
  });

  await test("la fiche publique affiche « Source : Chronométrage.com » avec le lien, dans les 5 langues", () => {
    const src = sans("src/app/courses/[slug]/page.tsx");
    assert.match(src, /\{chronometrage && \(\s*<p[^>]*data-source="chronometrage">\s*\{t\("chronometrage\.source"\)\}\{" "\}\s*<a href=\{chronometrage\}[^>]*>\{SOURCE_CHRONOMETRAGE\}<\/a>/,
      "le nom Chronométrage.com n'est pas un lien vers leur page");
    assert.equal(SOURCE_CHRONOMETRAGE, "Chronométrage.com", "le nom promis dans la mention a changé");
    const attendu: Record<string, string> = { fr: "Source :", en: "Source:", de: "Quelle:", es: "Fuente:", pt: "Fonte:" };
    for (const l of Object.keys(attendu)) {
      assert.equal((T_COURSES as Record<string, Record<string, string>>)[l]["chronometrage.source"], attendu[l], `fiche : mention absente en ${l}`);
      assert.equal(RX[l]["chronometrage.source"], attendu[l], `appli : mention absente en ${l}`);
    }
  });

  await test("l'application aussi : LiensCourse (liste ET fenêtre de la carte) affiche la mention avec le lien, en 5 langues", () => {
    const lien = pageEvenement("traildavenas2027");
    const rendu = (detail: Record<string, unknown>, lang = "fr") =>
      renderToStaticMarkup(createElement(LiensCourse, { detail: detail as never, course: { name: "Trail d'Avenas", date: "2027-01-17" }, d: RX[lang] }));
    for (const lang of ["fr", "en", "de", "es", "pt"]) {
      const html = rendu({ source_id: "chronometrage:traildavenas2027:12", inscription_url: lien, registration_url: lien }, lang);
      assert.ok(html.includes(`data-source="chronometrage"`), `mention absente en ${lang}`);
      assert.ok(html.includes(`${RX[lang]["chronometrage.source"]} <a href="${lien}"`), `lien de la mention absent en ${lang}`);
      assert.ok(html.includes(">Chronométrage.com</a>"), `nom absent en ${lang}`);
    }
    // Course d'une autre source dont le bouton AFFICHÉ mène chez eux : mention aussi.
    assert.ok(rendu({ source_id: "sasdepart:x:12", inscription_url: lien }).includes(`data-source="chronometrage"`), "course enrichie sans mention");
    // Bouton vers l'organisateur : aucune mention.
    assert.ok(!rendu({ source_id: "sasdepart:x:12", inscription_url: "https://organisateur.fr/inscription" }).includes("chronometrage"));
    // Le module embarqué dans le navigateur est le module LÉGER (sans la lecture des pages ni les tables).
    const liens = sans("src/components/races/LiensCourse.tsx");
    assert.match(liens, /from "@\/lib\/races\/chronometrageLien"/);
    assert.ok(!/from "@\/lib\/races\/chronometrage"/.test(liens), "LiensCourse importe le module lourd");
    assert.ok(!/^import /m.test(sans("src/lib/races/chronometrageLien.ts")), "le module léger a des dépendances");
    // Plus de doublon dans le panneau : la mention vient de LiensCourse, monté par la liste ET la carte.
    assert.ok(!sans("src/components/races/RacesHub.tsx").includes("chronometrage"), "doublon dans RacesHub");
    assert.match(sans("src/components/races/RacesMapView.tsx"), /<LiensCourse detail=\{details\[selected\.id\]\}/);
  });

  await test("rafraîchissement : workflow quotidien vers la route protégée par CRON_SECRET, suivi dans la supervision", () => {
    const wf = readFileSync(".github/workflows/chronometrage.yml", "utf8");
    assert.match(wf, /cron: "\d+ \d+ \* \* \*"/);
    assert.match(wf, /https:\/\/pacevo\.fr\/api\/cron\/chronometrage/);
    const route = sans("src/app/api/cron/chronometrage/route.ts");
    assert.match(route, /req\.headers\.get\("authorization"\) !== `Bearer \$\{attendu\}`/);
    assert.match(route, /journaliserEchec(UneFois)?\(admin, e\)/);
    assert.match(sans("src/lib/cron/supervision.ts"), /fichier: "chronometrage"/);
  });

  console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
  for (const f of fails) console.log(`  ✗ ${f}`);
  if (fails.length) process.exit(1);
}
main().catch((e) => { console.error(e); process.exit(1); });
