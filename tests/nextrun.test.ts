/**
 * Courses reprises de NextRun (accord écrit du 17/12/2026, courriel de leur gérant) : seulement nom, date,
 * ville et distances ; la mention « Source : NextRun » avec un lien vers leur site ; le bouton « S'inscrire »
 * vers LEUR page d'événement ; ni texte, ni photo, ni tarif ; retrait sur simple courriel (NEXTRUN_EXCLUES) ;
 * une lecture ratée ou vide ne retire rien ; une distance illisible n'est jamais inventée.
 * Repères [Nxx] : cités dans le rapport des mutations.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  lienNextrun, slugDeSourceNextrun, estSourceNextrun, evenementDeFiche, evenementsDuPlan, lignesNextrun, distanceDeLaPhrase,
  kmDeLEpreuve, pageEvenementNextrun, NEXTRUN_EXCLUES, SOURCE_NEXTRUN, URL_PLAN_NEXTRUN, mentionNextrun, lienNextrunDuLien,
  DISCIPLINES_COURSE,
} from "../src/lib/races/nextrun";
import {
  synchroniserNextrun, SEUILS_NEXTRUN, RELECTURE_JOURS_NEXTRUN, PAUSE_MIN_MS, ROBOTS_ILLISIBLE, type Lecture,
} from "../src/lib/races/nextrunSynchro";
import { sansCoursesNextrunExclues, ligneNextrunExclue, lienVersExclueNextrun, normaliserLienNextrun } from "../src/lib/races/nextrunLien";
import { construireEmail, LANGS as LANGUES_LETTRE } from "../src/lib/newsletter/email";
import { estPlateformeInscription, lienInscriptionSite } from "../src/lib/races/inscriptionSite";
import { CHRONOMETREURS } from "../src/lib/races/resultatsSite";
import { lienInscription } from "../src/lib/races/liensCourse";
import { sourceSuivie, mentionsDeLaCourse, sourceCreditee } from "../src/lib/races/sourcesSuivies";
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

// ─── Pages de NextRun reconstituées (forme relevée le 18/12/2026 sur nextrun.fr/events/10-km-de-guichen) ──
// Leur JSON-LD porte un texte, une image et des TARIFS (`offers`) : ils sont là pour prouver qu'ils ne sortent pas.
const TEXTE = "10 km de Guichen : inscriptions en ligne. Course à pied à Guichen";
const IMAGE = "https://media.nextrun.fr/editions/essai/cover-essai__1024-full.webp";
const ORGA = "Athletic Club Essai";
const COURRIEL = "orga@exemple.fr";
type EpreuveFixture = { nom: string; debut?: string; desc: string; statut?: string; ville?: string; cp?: string; pays?: string };
type EvFixture = { nom?: string; debut?: string; statut?: string; ville?: string | null; cp?: string; pays?: string; epreuves?: EpreuveFixture[]; url?: string };
const adresse = (ville: string | null | undefined, cp: string | undefined, pays = "FR") => ({
  "@type": "Place", name: ville, address: { "@type": "PostalAddress", streetAddress: "Avenue Charles de Gaulle",
    ...(ville ? { addressLocality: ville } : {}), postalCode: cp, addressRegion: "Bretagne", addressCountry: pays },
  geo: { "@type": "GeoCoordinates", latitude: "47.96403900", longitude: "-1.80519100" },
});
const GUICHEN: EpreuveFixture[] = [
  { nom: "10 km Hyper U Guichen", debut: "2027-02-07T09:45:00Z", desc: "10 km à Guichen le 07 février 2027." },
  { nom: "5 km Peugeot-Fiat Châteaubourg", debut: "2027-02-07T08:30:00Z", desc: "5 km à Guichen le 07 février 2027." },
  { nom: "Course enfants (6 à 8 ans)", debut: "2027-02-07T10:15:00Z", desc: "Course sur route de 0,5 km à Guichen le 07 février 2027." },
  { nom: "La marche gourmande", debut: "2027-02-07T08:00:00Z", desc: "Randonnée de 10 km à Guichen le 07 février 2027." },
];
const jsonld = (slug: string, o: EvFixture = {}) => {
  const url = o.url ?? pageEvenementNextrun(slug);
  const ville = o.ville === undefined ? "Guichen" : o.ville;
  const sous = (o.epreuves ?? GUICHEN).map((e) => ({
    "@type": "SportsEvent", name: e.nom, url, description: e.desc, image: IMAGE, startDate: e.debut,
    eventStatus: `https://schema.org/${e.statut ?? "EventScheduled"}`, eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
    location: adresse(e.ville ?? ville, e.cp ?? o.cp ?? "35580", e.pays ?? o.pays ?? "FR"),
    organizer: { "@type": "Organization", name: ORGA, url: "https://club-essai.fr/" },
    offers: { "@type": "Offer", name: e.nom, url, price: "14.00", priceCurrency: "EUR", availability: "https://schema.org/InStock" },
  }));
  return { "@context": "https://schema.org", "@graph": [
    { "@type": "SportsEvent", name: o.nom ?? "10 km de Guichen 2027", url, description: `${TEXTE} le 07 février 2027.`, image: IMAGE,
      startDate: o.debut ?? "2027-02-07", endDate: o.debut ?? "2027-02-07", eventStatus: `https://schema.org/${o.statut ?? "EventScheduled"}`,
      location: adresse(ville, o.cp ?? "35580", o.pays ?? "FR"),
      organizer: { "@type": "Organization", name: ORGA, url: "https://club-essai.fr/" },
      offers: sous.map((s) => s.offers), subEvent: sous },
    { "@type": "BreadcrumbList", itemListElement: [{ "@type": "ListItem", position: 1, name: "Accueil", item: "https://nextrun.fr/" }] },
  ] };
};
// La page embarque aussi la réponse de LEUR API (adresse de l'organisateur, distance) : jamais lue.
const API = (slug: string) => `<script type="application/json" data-sveltekit-fetched data-url="/api/events/${slug}">${JSON.stringify({ status: 200,
  body: JSON.stringify({ slug, organizer_email: COURRIEL, edition: { races: [{ name: "Mystère", distance: "21.10", base_price: "14.00" }] } }) })}</script>`;
const page = (slug: string, o: EvFixture = {}) =>
  `<!doctype html><html><head><script type="application/ld+json">${JSON.stringify(jsonld(slug, o))}</script></head><body>${API(slug)}</body></html>`;
const plan = (slugs: (string | { slug: string; lastmod: string })[]) => `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>https://nextrun.fr/</loc></url><url><loc>https://nextrun.fr/events</loc></url>
${slugs.map((s) => { const x = typeof s === "string" ? { slug: s, lastmod: "2026-11-22" } : s;
    return `  <url><loc>https://nextrun.fr/events/${x.slug}</loc> <lastmod>${x.lastmod}</lastmod></url>
  <url><loc>https://nextrun.fr/events/${x.slug}/editions/2026/results</loc></url>`; }).join("\n")}
</urlset>`;
const MAINTENANT = "2026-12-18T03:40:00.000Z";
const AUJ = "2026-12-18";
const G = "10-km-de-guichen";

// ─── Une base en mémoire qui comprend les requêtes de la synchro (même banc que Chronométrage.com) ─────
type Ligne = Record<string, unknown>;
type Panne = { table?: string; op: string; error: { message: string; code?: string }; status: number; fois?: number; si?: (filtres: string) => boolean };
function fausseBase(lignes: Ligne[], o: { examens?: Ligne[] | null; pannes?: Panne[]; avantEcriture?: () => void } = {}) {
  const ecritures: string[] = [];
  const examens = o.examens === undefined ? [] : o.examens;
  let premiereEcriture = true;
  const lectures: { table: string; chaine: string; n: number }[] = [];
  let graine = 7;
  const melange = <T,>(xs: T[]) => { const r = [...xs]; for (let i = r.length - 1; i > 0; i--) { graine = (graine * 1103515245 + 12345) % 2147483648; const j = graine % (i + 1); [r[i], r[j]] = [r[j], r[i]]; } return r; };
  const like = (v: unknown, motif: string) => typeof v === "string" && new RegExp(`^${motif.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/%/g, ".*")}$`).test(v);
  const from = (table: string) => {
    let op = "select"; let charge: unknown = null; let de = 0, a = Infinity; let ordre: string | null = null; const chaine: string[] = [];
    const filtres: ((l: Ligne) => boolean)[] = []; const traces: string[] = [];
    const rangs = table === "nextrun_examens" ? examens : lignes;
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
        if (op === "select") {
          const tries = ordre ? [...vise].sort((x, y) => (String(x[ordre!]) < String(y[ordre!]) ? -1 : String(x[ordre!]) > String(y[ordre!]) ? 1 : 0)) : melange(vise);
          const data = tries.slice(de, Math.min(a + 1, de + 1000));
          lectures.push({ table, chaine: chaine.join(" "), n: data.length });
          return Promise.resolve(ok({ data, error: null, status: 200 }));
        }
        if (premiereEcriture) { premiereEcriture = false; o.avantEcriture?.(); }
        ecritures.push(table === "races" ? op : `${table}:${op}`);
        if (op === "insert") for (const l of charge as Ligne[]) rangs.push({ id: `n${rangs.length}`, ...l });
        if (op === "upsert") for (const l of charge as Ligne[]) { const i = rangs.findIndex((r) => r.slug === l.slug); if (i >= 0) rangs[i] = l; else rangs.push(l); }
        if (op === "update") for (const l of vise) Object.assign(l, charge);
        if (op === "delete") for (const l of vise) rangs.splice(rangs.indexOf(l), 1);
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
const base1 = (pages: Record<string, string>): Record<string, string> => ({ [URL_PLAN_NEXTRUN]: plan(Object.keys(pages)), ...Object.fromEntries(Object.entries(pages).map(([s, h]) => [pageEvenementNextrun(s), h])) });

async function main() {
  await test("[N01] le lien de la mention mène à la page de l'événement chez NextRun ; aucune valeur piégée n'en fabrique un", () => {
    assert.equal(lienNextrun(`nextrun:${G}:10`), "https://nextrun.fr/events/10-km-de-guichen");
    assert.equal(lienNextrun("nextrun:semi-de-la-baie:21.1"), "https://nextrun.fr/events/semi-de-la-baie");
    assert.equal(slugDeSourceNextrun("nextrun:3-me-dition-trail-au-fil-de-l-aff:22.7"), "3-me-dition-trail-au-fil-de-l-aff");
    assert.equal(estSourceNextrun("chronometrage:a:1"), false);
    for (const p of [null, undefined, 0, {}, [], "", ":", "nextrun:", "nextrun::10", "nextrun:x", "NEXTRUN:x:1", " nextrun:x:1",
      "nextrun:https://evil.com:10", "nextrun://evil.com:10", "nextrun:../admin:10", "nextrun:a/b:10", "nextrun:A:10", "nextrun:a--b:10",
      "nextrun:<script>:10", `nextrun:${"a".repeat(121)}:10`]) {
      let r: string | null = "pas appelé";
      assert.doesNotThrow(() => { r = lienNextrun(p); });
      assert.equal(r, null, `lien fabriqué depuis ${JSON.stringify(typeof p === "string" ? p : typeof p)}`);
    }
  });

  await test("[N02] exclusion : une course retirée sur demande n'a plus de mention ni de lien ; la liste livrée est vide", () => {
    assert.equal(lienNextrun(`nextrun:${G}:10`, [G]), null);
    assert.equal(lienNextrun(`nextrun:${G}:10`, ["autre"]), pageEvenementNextrun(G));
    assert.deepEqual(NEXTRUN_EXCLUES, []);
  });

  await test("[N03] le bouton S'inscrire mène à LEUR page d'événement (aucun dossard vendu chez nous)", () => {
    const { lignes } = lignesNextrun(evenementDeFiche(page(G), G)!, MAINTENANT);
    assert.equal(lignes.length, 2);
    for (const l of lignes) {
      assert.equal(l.inscription_url, "https://nextrun.fr/events/10-km-de-guichen");
      assert.equal(l.registration_url, l.inscription_url);
      assert.deepEqual(lienInscription(l as never, l as never), { url: pageEvenementNextrun(G), sorte: "inscription" });
    }
    assert.equal(estPlateformeInscription(pageEvenementNextrun(G)), true);
    assert.equal(estPlateformeInscription("https://www.nextrun.fr/events/x"), true);
    assert.equal(estPlateformeInscription("https://nextrun.fr.evil.com/events/x"), false);
    assert.ok((CHRONOMETREURS as readonly string[]).includes("nextrun.fr"), "leurs classements ne sont pas reconnus");
  });

  await test("[N04] seuls nom, date, ville et distances sortent : ni tarif, ni texte, ni photo, ni contact, ni position", () => {
    const ev = evenementDeFiche(page(G), G)!;
    const { lignes } = lignesNextrun(ev, MAINTENANT);
    const permises = new Set(["name", "type", "city", "department", "region", "date", "date_confirmee", "distance_km",
      "registration_url", "inscription_url", "source_id", "source_createur", "source_maj_at", "source_date_maj"]);
    for (const l of lignes) for (const k of Object.keys(l)) assert.ok(permises.has(k), `colonne non promise : ${k}`);
    const tout = JSON.stringify({ ev, lignes });
    for (const interdit of [TEXTE, "inscriptions en ligne", IMAGE, "media.nextrun.fr", "14.00", "price", "EUR", "offers", COURRIEL, ORGA,
      "club-essai", "47.96", "-1.80", "Charles de Gaulle", "Mystère", "21.1", "février"]) {
      assert.ok(!tout.includes(interdit), `« ${interdit} » est sorti de leur page`);
    }
    assert.deepEqual(lignes.map((l) => [l.name, l.date, l.city, l.distance_km, l.department, l.type]), [
      ["10 km de Guichen 2027", "2027-02-07", "Guichen", 10, "Ille-et-Vilaine", "road_10k"],
      ["10 km de Guichen 2027", "2027-02-07", "Guichen", 5, "Ille-et-Vilaine", "road_5k"],
    ]);
    assert.equal(lignes[0].source_id, "nextrun:10-km-de-guichen:10");
    assert.equal(lignes[0].source_createur, "NextRun");
  });

  await test("[N05] la distance : lue dans la phrase de leur fiche, forme exacte et discipline de course à pied, jamais devinée", () => {
    assert.deepEqual(distanceDeLaPhrase("Trail de 22,7 km à Beignon le 30 mai 2027."), { km: 22.7, discipline: "trail" });
    assert.deepEqual(distanceDeLaPhrase("10 km à Guichen le 07 février 2027."), { km: 10, discipline: "" });
    assert.deepEqual(distanceDeLaPhrase("Ultra-trail de 173 km à Telgruc-sur-Mer le 17 septembre 2027."), { km: 173, discipline: "ultra-trail" });
    assert.deepEqual(distanceDeLaPhrase("Trail de 9 km à Le Bourg le Grand le 3 avril 2027."), { km: 9, discipline: "trail" });
    for (const p of ["Course festive à Porspoder le 06 juin 2026.", "Triathlon M à Porspoder le 06 juin 2026.", "PeristeRun à Paris le 21 février 2027.",
      "Course sur route de 2\u202f000 km à Rennes le 1 mai 2027.", "Trail de 12 km", "Trail de 12 km à Lantic.", "environ 12 km à Lantic le 07 mars 2027. Venez !",
      "Trail de 12.5 km à Lantic le 07 mars 2027.", null, 12, ""]) {
      assert.equal(distanceDeLaPhrase(p), null, `distance lue dans ${JSON.stringify(p)}`);
    }
    // Les disciplines écartées, relevées sur leurs 143 pages le 18/12/2026.
    for (const d of ["randonnée", "marche nordique", "course en boucle", "course festive", "raid", "vtt", "cyclisme sur route", "gravel",
      "swim & run", "aquathlon", "vente"]) {
      assert.equal(DISCIPLINES_COURSE.has(d), false, `discipline « ${d} » prise pour une course`);
      assert.equal(typeof kmDeLEpreuve({ nom: "Épreuve", km: 12, discipline: d }), "string", `« ${d} » donne une distance`);
    }
    for (const d of ["", "trail", "ultra-trail", "trail urbain", "course nature", "course sur route", "semi-marathon", "marathon"]) {
      assert.equal(kmDeLEpreuve({ nom: "Épreuve", km: 12, discipline: d }), 12, `« ${d} » écartée`);
    }
    // Titres : enfants, marche, relais, duo, équipe ; répétitions et cumuls ; titre qui annonce une autre distance.
    for (const nom of ["Course Enfant 3km", "Marche Gourmande 10km", "GRF173 Relais", "Semi Marathon Duo de la Baie", "14 km en équipe by X",
      "LE CHALLENGE ENTREPRISE 2 x 5 Kms", "4x14km individuel à éliminations", "La Triple des Vallées 42K + 34K + 27K", "Le Défi 18k + 27k",
      "KANERDALL 2026 8 Km ou 16 Km", "10 km de la plage"]) {
      assert.equal(typeof kmDeLEpreuve({ nom, km: nom.startsWith("10 km") ? 5 : 16, discipline: "trail" }), "string", `« ${nom} » gardée`);
    }
    // Le titre arrondi (« 130 Km » pour 125,9 km, « 10km » pour 9,4 km) n'écarte pas l'épreuve : la fiche fait foi.
    assert.equal(kmDeLEpreuve({ nom: "Ultra Trail des Vallées 130 Km (XXL)", km: 125.9, discipline: "ultra-trail" }), 125.9);
    assert.equal(kmDeLEpreuve({ nom: "Le 10km", km: 9.4, discipline: "trail" }), 9.4);
    // Sous 4 km (enfants) ou au-delà de 400 km : écartée.
    assert.equal(typeof kmDeLEpreuve({ nom: "Les petits as", km: 3, discipline: "trail" }), "string");
    assert.equal(kmDeLEpreuve({ nom: "Trail du lac", km: 4, discipline: "course nature" }), 4);
    assert.equal(typeof kmDeLEpreuve({ nom: "Épreuve", km: null, discipline: null }), "string");
  });

  await test("[N06] annulé, reporté, multisport, hors de France, sans ville : aucune ligne (rien d'inventé)", () => {
    for (const statut of ["EventCancelled", "EventPostponed"]) {
      assert.equal(lignesNextrun(evenementDeFiche(page(G, { statut }), G)!, MAINTENANT).lignes.length, 0, statut);
    }
    const annulee = lignesNextrun(evenementDeFiche(page(G, { epreuves: [{ ...GUICHEN[0], statut: "EventCancelled" }, GUICHEN[1]] }), G)!, MAINTENANT);
    assert.deepEqual(annulee.lignes.map((l) => l.distance_km), [5], "une épreuve annulée a été gardée");
    for (const nom of ["MAZOUMAN TRIATHLON 2026", "RUN AND BIKE 2026", "6h carhaix vtt 2026", "Fontainebleau Swim Run 2027"]) {
      assert.equal(lignesNextrun(evenementDeFiche(page(G, { nom }), G)!, MAINTENANT).lignes.length, 0, nom);
    }
    assert.equal(lignesNextrun(evenementDeFiche(page(G, { pays: "BE", cp: "4000" }), G)!, MAINTENANT).lignes.length, 0, "la Belgique prise pour la France");
    assert.equal(lignesNextrun(evenementDeFiche(page(G, { cp: "ABCDE" }), G)!, MAINTENANT).lignes.length, 0, "code postal inventé");
    assert.equal(lignesNextrun(evenementDeFiche(page(G, { ville: null }), G)!, MAINTENANT).lignes.length, 0, "ville inventée");
    const sansKm = lignesNextrun(evenementDeFiche(page(G, { epreuves: [{ nom: "Le 5 km du MAZOU", desc: "Course festive à Guichen le 07 février 2027." }] }), G)!, MAINTENANT);
    assert.equal(sansKm.lignes.length, 0);
    assert.match(String(sansKm.incomplete), /distance/);
  });

  await test("[N07] la ville et le jour : ceux du DÉPART de l'épreuve (heure de Paris), sinon ceux de l'événement", () => {
    const ev = evenementDeFiche(page("trail-de-l-estran", { nom: "Trail de l'Estran 2027", ville: "Trévou-Tréguignec", cp: "22660", debut: "2027-09-19", epreuves: [
      { nom: "La Bernique 14 km", debut: "2027-09-19T11:30:00Z", desc: "Trail de 14,1 km à Plougrescant le 19 septembre 2027.", ville: "Plougrescant", cp: "22820" },
      { nom: "La nocturne", debut: "2027-09-19T22:30:00Z", desc: "Trail urbain de 8 km à Trévou-Tréguignec le 20 septembre 2027." },
      { nom: "Le long", debut: "2027-09-19", desc: "Course sur route de 21,1 km à Trévou-Tréguignec le 19 septembre 2027." },
    ] }), "trail-de-l-estran")!;
    const { lignes } = lignesNextrun(ev, MAINTENANT);
    assert.deepEqual(lignes.map((l) => [l.city, l.department, l.date, l.distance_km, l.type]), [
      ["Plougrescant", "Côtes-d'Armor", "2027-09-19", 14.1, "trail_s"],
      ["Trévou-Tréguignec", "Côtes-d'Armor", "2027-09-20", 8, "trail_s"],
      ["Trévou-Tréguignec", "Côtes-d'Armor", "2027-09-19", 21.1, "trail_s"],
    ]);
  });

  await test("[N08] le plan du site : seulement /events/<slug> (ni éditions, ni résultats, ni autre hôte), avec lastmod ; forme changée = null", () => {
    const p = evenementsDuPlan(plan([G, { slug: "semi-de-la-baie", lastmod: "2026-12-01" }]) +
      "<url><loc>https://nextrun.fr.evil.com/events/piege</loc></url>");
    assert.deepEqual(p, [{ slug: G, modifie: "2026-11-22" }, { slug: "semi-de-la-baie", modifie: "2026-12-01" }]);
    assert.deepEqual(evenementsDuPlan(`<urlset><url><loc>https://www.nextrun.fr/events/x-y</loc></url><url><loc>https://nextrun.fr/events/A_B</loc></url><url><loc>http://nextrun.fr/events/z</loc></url></urlset>`),
      [{ slug: "x-y", modifie: null }]);
    assert.equal(evenementsDuPlan("<html>autre forme</html>"), null);
    assert.deepEqual(evenementsDuPlan("<urlset></urlset>"), []);
  });

  await test("[N09] la page : seul le JSON-LD de CET événement est lu ; leur API embarquée ne l'est jamais", () => {
    assert.equal(evenementDeFiche("<html>autre forme</html>", G), null);
    assert.equal(evenementDeFiche(page(G, { url: "https://nextrun.fr/events/autre" }), G), null, "la page d'un autre événement a été prise");
    assert.equal(evenementDeFiche(`<script type="application/ld+json">{pas du json</script>`, G), null);
    // L'API embarquée porte une distance (« 21.10 ») pour une épreuve dont la phrase n'en dit rien : rien n'est lu.
    const ev = evenementDeFiche(page(G, { epreuves: [{ nom: "Mystère", desc: "Course sur route à Guichen le 07 février 2027." }] }), G)!;
    assert.equal(lignesNextrun(ev, MAINTENANT).lignes.length, 0, "une distance a été lue hors du JSON-LD");
    for (const f of ["src/lib/races/nextrun.ts", "src/lib/races/nextrunSynchro.ts", "src/lib/races/nextrunLien.ts"]) {
      assert.ok(!/\/api\/events|sveltekit|organizer_email|base_price/.test(sans(f)), `${f} lit leur API`);
    }
  });

  await test("[N10] synchro à blanc : lit le plan et la page, compte, et n'écrit RIEN", async () => {
    const base = fausseBase([]);
    const { lire, lues } = repond(base1({ [G]: page(G) }));
    const b = await synchroniserNextrun(base.admin, AUJ, MAINTENANT, { ecrire: false, lire, geo: geoNul, pauseMs: 0 });
    assert.equal(b.erreur, undefined);
    assert.equal(b.nouvelles.length, 2);
    assert.deepEqual(base.ecritures, []);
    assert.deepEqual(lues, [URL_PLAN_NEXTRUN, pageEvenementNextrun(G)]);
  });

  await test("[N11] synchro : ajoute, puis ne relit ni ne double une course À VENIR déjà reprise", async () => {
    const base = fausseBase([]);
    const pages = base1({ [G]: page(G) });
    const b1 = await synchroniserNextrun(base.admin, AUJ, MAINTENANT, { ecrire: true, lire: repond(pages).lire, geo: geoNul, pauseMs: 0 });
    assert.equal(b1.ajoutees, 2);
    const r2 = repond(pages);
    const b2 = await synchroniserNextrun(base.admin, AUJ, MAINTENANT, { ecrire: true, lire: r2.lire, geo: geoNul, pauseMs: 0 });
    assert.equal(b2.ajoutees, 0); assert.equal(b2.dejaPresentes, 1);
    assert.deepEqual(r2.lues, [URL_PLAN_NEXTRUN], "la page d'une course déjà reprise a été relue");
    assert.equal(base.lignes.length, 2);
    assert.ok(base.ecritures.includes("update"), "la date du relevé n'est pas rafraîchie");
  });

  await test("[N12] nouvelle édition (même slug) : l'édition passée en base n'empêche pas d'ajouter la suivante", async () => {
    const base = fausseBase([{ id: "p1", source_id: `nextrun:${G}:10`, date: "2026-02-08", name: "10 km de Guichen 2026", city: "Guichen", distance_km: 10, inscription_url: pageEvenementNextrun(G) }]);
    const { lire, lues } = repond(base1({ [G]: page(G) }));
    const b = await synchroniserNextrun(base.admin, AUJ, MAINTENANT, { ecrire: true, lire, geo: geoNul, pauseMs: 0 });
    assert.ok(lues.includes(pageEvenementNextrun(G)), "la page n'a pas été relue");
    assert.equal(b.ajoutees, 2);
    assert.equal(base.lignes.find((l) => l.id === "p1")?.date, "2026-02-08", "l'édition passée a été modifiée");
  });

  await test("[N13] dédoublonnage : une course déjà là sous une autre source est ENRICHIE de leur lien, pas doublée", async () => {
    const base = fausseBase([
      { id: "s1", source_id: "sasdepart:x:10", name: "10 km de Guichen", date: "2027-02-07", city: "Guichen", department: "Ille-et-Vilaine", distance_km: 10, inscription_url: null },
      { id: "s2", source_id: "sasdepart:y:5", name: "10 km de Guichen", date: "2027-02-07", city: "Guichen", department: "Ille-et-Vilaine", distance_km: 5, inscription_url: "https://organisateur.fr/inscription" },
    ]);
    const { lire } = repond(base1({ [G]: page(G) }));
    const b = await synchroniserNextrun(base.admin, AUJ, MAINTENANT, { ecrire: true, lire, geo: geoNul, pauseMs: 0 });
    assert.equal(b.ajoutees, 0); assert.equal(b.doublons.length, 2);
    assert.deepEqual(b.enrichies.map((e) => e.id), ["s1"]);
    assert.equal(base.lignes[0].inscription_url, pageEvenementNextrun(G));
    assert.equal(base.lignes[1].inscription_url, "https://organisateur.fr/inscription", "un lien déjà posé a été remplacé");
  });

  await test("[N14] exclusion : la synchro retire leurs lignes et leur lien posé ailleurs, rien d'autre ; la page exclue n'est pas lue", async () => {
    const lien = pageEvenementNextrun("retiree");
    const base = fausseBase([
      { id: "c1", source_id: "nextrun:retiree:12", date: "2027-01-17", inscription_url: lien },
      { id: "c2", source_id: "nextrun:gardee:11", date: "2027-01-24", inscription_url: pageEvenementNextrun("gardee") },
      { id: "s1", source_id: "sasdepart:x:30", date: "2027-01-17", inscription_url: "http://www.nextrun.fr/events/retiree/editions/2027?x=1" },
      { id: "s2", source_id: "sasdepart:y:10", date: "2027-01-17", inscription_url: "https://organisateur.fr" },
      { id: "s3", source_id: "sasdepart:z:11", date: "2027-01-24", inscription_url: pageEvenementNextrun("gardee") },
      { id: "s4", source_id: "chronometrage:retiree:12", date: "2027-01-17", inscription_url: "https://evil.fr/nextrun.fr/events/retiree" },
    ]);
    const { lire, lues } = repond(base1({ retiree: page("retiree"), gardee: page("gardee"), avantimport: page("avantimport") }));
    const b = await synchroniserNextrun(base.admin, AUJ, MAINTENANT, { ecrire: true, lire, geo: geoNul, pauseMs: 0, exclues: ["retiree", "avantimport"] });
    assert.equal(b.erreur, undefined);
    assert.deepEqual(base.lignes.map((l) => l.id), ["c2", "s1", "s2", "s3", "s4"]);
    assert.equal(base.lignes[1].inscription_url, null, "leur lien est resté sur la course d'une autre source");
    assert.equal(base.lignes[3].inscription_url, pageEvenementNextrun("gardee"), "le lien d'une course NON exclue a été retiré");
    assert.equal(base.lignes[4].inscription_url, "https://evil.fr/nextrun.fr/events/retiree", "une adresse qui n'est pas la leur a été touchée");
    for (const s of ["retiree", "avantimport"]) assert.ok(!lues.includes(pageEvenementNextrun(s)), `la page exclue ${s} a été lue`);
  });

  await test("[N15] plan illisible (refus, 5xx, vide, forme changée, robots.txt illisible) : rien n'est ajouté ; l'exclusion est quand même faite", async () => {
    for (const reponse of [null, 500, 503, ROBOTS_ILLISIBLE, "<urlset></urlset>", "<html>autre forme</html>"]) {
      const base = fausseBase([
        { id: "c1", source_id: "nextrun:retiree:12", date: "2027-01-17", inscription_url: null },
        { id: "c2", source_id: "nextrun:gardee:12", date: "2027-01-17", inscription_url: null },
      ]);
      const { lire } = repond({ [URL_PLAN_NEXTRUN]: reponse });
      const b = await synchroniserNextrun(base.admin, AUJ, MAINTENANT, { ecrire: true, lire, geo: geoNul, pauseMs: 0, exclues: ["retiree"] });
      assert.ok(b.erreur, `aucune erreur pour ${String(reponse).slice(0, 20)}`);
      assert.deepEqual(base.lignes.map((l) => l.id), ["c2"], `course exclue gardée, ou autre course retirée, après ${String(reponse).slice(0, 20)}`);
      assert.deepEqual(base.ecritures, ["delete"], `autre écriture après une lecture ${String(reponse).slice(0, 20)}`);
    }
    const passager = await synchroniserNextrun(fausseBase([]).admin, AUJ, MAINTENANT, { ecrire: true, lire: repond({ [URL_PLAN_NEXTRUN]: ROBOTS_ILLISIBLE }).lire, geo: geoNul, pauseMs: 0 });
    assert.equal(passager.passager, true, "robots.txt illisible compté comme refus");
    const refus = await synchroniserNextrun(fausseBase([]).admin, AUJ, MAINTENANT, { ecrire: true, lire: repond({ [URL_PLAN_NEXTRUN]: null }).lire, geo: geoNul, pauseMs: 0 });
    assert.equal(refus.passager, false, "un vrai refus compté comme passager");
  });

  await test("[N16] exclusion à l'AFFICHAGE : une course exclue encore en base ne se montre plus nulle part, son lien n'est plus un bouton", () => {
    const exclues = NEXTRUN_EXCLUES as string[];
    exclues.push("retiree");
    try {
      const appels: string[] = [];
      const q = { or(f: string) { appels.push(f); return q; } };
      sansCoursesNextrunExclues(q);
      assert.deepEqual(appels, ['source_id.is.null,source_id.not.like."nextrun:retiree:*"']);
      const vide: string[] = []; const q2 = { or(f: string) { vide.push(f); return q2; } };
      sansCoursesNextrunExclues(q2, []);
      assert.deepEqual(vide, [], "filtre posé sans exclusion");
      assert.equal(ligneNextrunExclue({ source_id: "nextrun:retiree:12" }), true);
      assert.equal(ligneNextrunExclue({ source_id: "nextrun:gardee:12" }), false);
      assert.equal(ligneNextrunExclue({ source_id: null }), false);
      for (const u of [pageEvenementNextrun("retiree"), "http://www.nextrun.fr/events/retiree/?x=1"]) {
        assert.equal(lienVersExclueNextrun(u), true);
        assert.deepEqual(lienInscription({ inscription_url: u, site_officiel: "https://organisateur.fr", registration_url: u }),
          { url: "https://organisateur.fr", sorte: "officiel" });
        const html = renderToStaticMarkup(createElement(LiensCourse, { detail: { source_id: "sasdepart:x:12", inscription_url: u, site_officiel: "https://organisateur.fr" } as never,
          course: { name: "X", date: "2027-01-17" }, d: RX.fr }));
        assert.ok(!html.toLowerCase().includes("nextrun"), `lien vers la course exclue affiché : ${u}`);
      }
    } finally { exclues.pop(); }
    assert.deepEqual(NEXTRUN_EXCLUES, []);
    // Chaque lecture publique passe par les DEUX filtres (liste, carte, catalogue, recherche, sitemap, tableau de bord)
    // ou écarte la ligne (fiche, détail, lettre, compteur).
    for (const [f, n] of [["src/lib/races/catalogue.ts", 3], ["src/app/api/races/list/route.ts", 1], ["src/app/api/races/search/route.ts", 1],
      ["src/app/sitemap.ts", 2], ["src/app/dashboard/races/page.tsx", 2]] as const) {
      assert.equal((sans(f).match(/sansCoursesNextrunExclues\(sansCoursesExclues\((sb|supabaseAdmin|admin)\s*\.from\("races"\)/g) ?? []).length, n, `${f} lit des courses NextRun exclues`);
    }
    assert.match(sans("src/app/api/races/detail/route.ts"), /if \(ligneNextrunExclue\(data as [^)]*\)\) return NextResponse\.json\(\{ error: "introuvable" \}, \{ status: 404 \}\);/);
    assert.match(sans("src/app/courses/[slug]/page.tsx"), /if \(ligneNextrunExclue\(data\[0\] as [^)]*\)\) return null;/);
    assert.match(sans("src/app/api/newsletter/weekly/route.ts"), /if \(ligneNextrunExclue\(r\)\) continue;/);
    assert.match(sans("src/lib/races/sortieCourse.ts"), /if \(ligneNextrunExclue\(course, deps\.exclusNextrun\)\) return non\("course exclue"\);/);
  });

  await test("[N17] mémoire : un refusé n'est relu que si le plan le dit modifié depuis, ou après 30 jours ; les neufs d'abord", async () => {
    const jour = (j: number) => new Date(Date.parse(MAINTENANT) + j * 864e5).toISOString();
    const passe = (s: string) => page(s, { nom: `Trail ${s} 2026`, debut: "2026-06-01", epreuves: [{ nom: "Trail 12", debut: "2026-06-01T08:00:00Z", desc: "Trail de 12 km à Guichen le 01 juin 2026." }] });
    const refuses = Array.from({ length: 15 }, (_, i) => `passe${i}`);
    const pagesPlan = (lastmod: string) => ({ [URL_PLAN_NEXTRUN]: plan([...refuses.map((s) => ({ slug: s, lastmod })), { slug: G, lastmod }]),
      ...Object.fromEntries(refuses.map((s) => [pageEvenementNextrun(s), passe(s)])), [pageEvenementNextrun(G)]: page(G) });
    const base = fausseBase([]);
    const r1 = repond(pagesPlan("2026-11-22"));
    const b1 = await synchroniserNextrun(base.admin, AUJ, jour(0), { ecrire: true, lire: r1.lire, geo: geoNul, pauseMs: 0, maxFiches: 15 });
    assert.equal(b1.ajoutees, 0, "le 1er jour lit les 15 premiers du plan");
    assert.equal(base.examens!.length, 15);
    const r2 = repond(pagesPlan("2026-11-22"));
    const b2 = await synchroniserNextrun(base.admin, AUJ, jour(1), { ecrire: true, lire: r2.lire, geo: geoNul, pauseMs: 0, maxFiches: 15 });
    assert.equal(b2.ajoutees, 2, "le bon reste bloqué derrière les refusés");
    assert.deepEqual(r2.lues, [URL_PLAN_NEXTRUN, pageEvenementNextrun(G)], "des refusés ont été relus le lendemain");
    const r3 = repond(pagesPlan("2026-11-22"));
    await synchroniserNextrun(base.admin, AUJ, jour(RELECTURE_JOURS_NEXTRUN - 1), { ecrire: true, lire: r3.lire, geo: geoNul, pauseMs: 0, maxFiches: 15 });
    assert.deepEqual(r3.lues, [URL_PLAN_NEXTRUN], "relus avant 30 jours sans modification");
    // Le plan dit une page modifiée APRÈS l'examen (même le jour de l'examen) : elle est relue.
    const r4 = repond(pagesPlan(jour(0).slice(0, 10)));
    await synchroniserNextrun(base.admin, AUJ, jour(2), { ecrire: true, lire: r4.lire, geo: geoNul, pauseMs: 0, maxFiches: 15 });
    assert.equal(r4.lues.length, 16, "une page modifiée depuis l'examen n'a pas été relue");
    const r5 = repond(pagesPlan("2026-11-22"));
    await synchroniserNextrun(base.admin, AUJ, jour(2 + RELECTURE_JOURS_NEXTRUN), { ecrire: true, lire: r5.lire, geo: geoNul, pauseMs: 0, maxFiches: 15 });
    assert.equal(r5.lues.length, 16, "pas relus après 30 jours");
  });

  await test("[N18] mémoire absente (migration 060 non exécutée) : la synchro marche, le signale, et fait tourner son point de départ", async () => {
    const base = fausseBase([], { examens: null });
    const { lire } = repond(base1({ [G]: page(G) }));
    const b = await synchroniserNextrun(base.admin, AUJ, MAINTENANT, { ecrire: true, lire, geo: geoNul, pauseMs: 0 });
    assert.equal(b.erreur, undefined); assert.equal(b.ajoutees, 2); assert.equal(b.memoire, false);
    assert.match(b.avertissements.join(" "), /migration 060/);
    // Sans mémoire, deux jours de suite ne lisent pas les mêmes pages (sinon la fin du plan ne serait jamais lue).
    const slugs = Array.from({ length: 30 }, (_, i) => `ev${String(i).padStart(2, "0")}`);
    const pages = { [URL_PLAN_NEXTRUN]: plan(slugs) };
    const jour = (j: number) => new Date(Date.parse(MAINTENANT) + j * 864e5).toISOString();
    const lu = async (j: number) => { const r = repond(pages); await synchroniserNextrun(fausseBase([], { examens: null }).admin, AUJ, jour(j), { ecrire: false, lire: r.lire, geo: geoNul, pauseMs: 0, maxFiches: 10 }); return r.lues.slice(1); };
    const j0 = await lu(0), j1 = await lu(1);
    assert.equal(j0.length, 10);
    assert.ok(!j0.some((u) => j1.includes(u)), "les mêmes pages sont lues chaque jour sans mémoire");
  });

  await test("[N19] garde-fous : au-delà du seuil de retraits, rien n'est retiré ni ajouté ; au-delà du seuil d'ajouts, rien n'est ajouté", async () => {
    assert.equal(SEUILS_NEXTRUN.retraits, 30, "seuil de retraits changé sans relecture");
    const n = 31;
    const base = fausseBase(Array.from({ length: n }, (_, i) => ({ id: `c${i}`, source_id: `nextrun:course${i}:10`, date: "2027-01-17", inscription_url: null })));
    const b = await synchroniserNextrun(base.admin, AUJ, MAINTENANT, { ecrire: true, geo: geoNul, pauseMs: 0,
      lire: repond(base1({ [G]: page(G) })).lire, exclues: Array.from({ length: n }, (_, i) => `course${i}`) });
    assert.match(String(b.erreur), /ARRÊT des retraits/);
    assert.equal(b.passager, false, "seuil de retraits classé passager : la tâche resterait verte");
    assert.deepEqual(base.ecritures, []);
    const auSeuil = fausseBase(Array.from({ length: 30 }, (_, i) => ({ id: `c${i}`, source_id: `nextrun:k${i}:10`, date: "2027-01-17", inscription_url: null })));
    const bs = await synchroniserNextrun(auSeuil.admin, AUJ, MAINTENANT, { ecrire: true, geo: geoNul, pauseMs: 0,
      lire: repond(base1({ [G]: page(G) })).lire, exclues: Array.from({ length: 30 }, (_, i) => `k${i}`) });
    assert.equal(bs.retirees, 30);
    const slugs = Array.from({ length: SEUILS_NEXTRUN.ajouts / 2 + 1 }, (_, i) => `ev${i}`);
    const pages: Record<string, string> = { [URL_PLAN_NEXTRUN]: plan(slugs) };
    for (const s of slugs) pages[pageEvenementNextrun(s)] = page(s, { nom: `Course ${s} 2027` });
    const base2 = fausseBase([]);
    const b2 = await synchroniserNextrun(base2.admin, AUJ, MAINTENANT, { ecrire: true, lire: repond(pages).lire, geo: geoNul, pauseMs: 0, maxFiches: slugs.length });
    assert.ok(b2.nouvelles.length > SEUILS_NEXTRUN.ajouts);
    assert.match(String(b2.erreur), /ARRÊT/);
    assert.deepEqual(base2.ecritures, []);
  });

  await test("[N20] passager ou refus : décidé avec le STATUT de la réponse ; un ajout refusé fait rougir la tâche", async () => {
    const lit = () => repond(base1({ [G]: page(G) })).lire;
    const panne = (op: string, status: number, code?: string) => fausseBase([], { pannes: [{ op, error: { message: "réponse inattendue", code }, status }] });
    const b503 = await synchroniserNextrun(panne("select", 503).admin, AUJ, MAINTENANT, { ecrire: true, lire: lit(), geo: geoNul, pauseMs: 0 });
    assert.ok(b503.erreur); assert.equal(b503.passager, true, "un 503 de la base compté comme refus");
    const b403 = await synchroniserNextrun(panne("select", 403, "42501").admin, AUJ, MAINTENANT, { ecrire: true, lire: lit(), geo: geoNul, pauseMs: 0 });
    assert.ok(b403.erreur); assert.equal(b403.passager, false, "un refus de droits compté comme passager");
    const bIns = await synchroniserNextrun(panne("insert", 403, "42501").admin, AUJ, MAINTENANT, { ecrire: true, lire: lit(), geo: geoNul, pauseMs: 0 });
    assert.match(String(bIns.erreur), /ajout refusé/); assert.equal(bIns.passager, false);
    // Page d'événement en 404 : notée refusée (mémoire) ; en 503 : reportée à demain, sans mémoire.
    const b404 = await synchroniserNextrun(fausseBase([]).admin, AUJ, MAINTENANT, { ecrire: true, geo: geoNul, pauseMs: 0,
      lire: repond({ [URL_PLAN_NEXTRUN]: plan([G]), [pageEvenementNextrun(G)]: 404 }).lire });
    assert.deepEqual(b404.examines, [{ slug: G, resultat: "refusee" }]);
    const b5xx = await synchroniserNextrun(fausseBase([]).admin, AUJ, MAINTENANT, { ecrire: true, geo: geoNul, pauseMs: 0,
      lire: repond({ [URL_PLAN_NEXTRUN]: plan([G]), [pageEvenementNextrun(G)]: 503 }).lire });
    assert.deepEqual(b5xx.examines, []); assert.equal(b5xx.reportees, 1);
  });

  await test("[N21] mention : due dès que le bouton d'inscription AFFICHÉ mène chez eux ; leurs adresses reconnues, les imitations non", () => {
    const lien = pageEvenementNextrun(G);
    assert.equal(mentionNextrun({ source_id: "sasdepart:x:12", inscription_url: lien, registration_url: "https://sasdepart.fr/x" }), lien);
    assert.equal(mentionNextrun({ source_id: `nextrun:${G}:10` }), lien);
    assert.equal(mentionNextrun({ source_id: "sasdepart:x:12", inscription_url: "https://organisateur.fr", registration_url: lien }), null);
    assert.equal(mentionNextrun({ source_id: "sasdepart:x:12", inscription_url: lien }, [G]), null, "course exclue");
    for (const u of [`${lien}/`, `${lien}?x=1`, `${lien}#inscription`, "https://www.nextrun.fr/events/10-km-de-guichen", "http://nextrun.fr/events/10-km-de-guichen",
      "https://NEXTRUN.fr/events/10-KM-de-Guichen/editions/2026/results", "https://nextrun.fr./events/10-km-de-guichen"]) {
      assert.equal(lienNextrunDuLien(u), lien, `forme non reconnue : ${u}`);
      assert.equal(normaliserLienNextrun(u), lien, `forme non normalisée : ${u}`);
      assert.equal(mentionNextrun({ source_id: "sasdepart:x:12", inscription_url: u }), lien, `bouton sans mention : ${u}`);
    }
    assert.equal(lienNextrunDuLien("https://nextrun.fr/services/assurance"), "https://nextrun.fr/");
    for (const u of ["https://nextrun.fr.evil.com/events/x", "https://evilnextrun.fr/events/x", "https://evil.fr/https://nextrun.fr/events/x",
      "https://x@nextrun.fr/events/x", "https://nextrun.fr:8443/events/x", "ftp://nextrun.fr/events/x", "javascript:alert(1)", null, 3]) {
      assert.equal(lienNextrunDuLien(u), null, `lien reconnu à tort : ${String(u)}`);
    }
    // À l'écriture (veille des sites d'organisateurs) : leur lien est ramené à sa forme canonique.
    assert.equal(lienInscriptionSite(`<a href="http://www.nextrun.fr/events/10-km-de-guichen/?utm=x">Inscriptions</a>`, "https://organisateur.fr/", 2026)?.url, lien);
    // Le compteur des sources partenaires : même règle que la mention.
    assert.equal(sourceSuivie(`nextrun:${G}:10`)?.cle, "nextrun");
    const m = mentionsDeLaCourse({ source_id: "sasdepart:x:12", inscription_url: lien });
    assert.equal(m.nextrun, true);
    assert.equal(sourceCreditee(m, lien)?.cle, "nextrun");
    assert.equal(mentionsDeLaCourse({ source_id: "sasdepart:x:12", inscription_url: "https://organisateur.fr" }).nextrun, false);
  });

  await test("[N22] lettre hebdomadaire : une course NextRun part avec « Source : NextRun » et son lien, en 5 langues", () => {
    const lien = pageEvenementNextrun(G);
    const attendu: Record<string, string> = { fr: "Source :", en: "Source:", de: "Quelle:", es: "Fuente:", pt: "Fonte:" };
    for (const l of LANGUES_LETTRE) {
      const { html, texte } = construireEmail(l, [], [{ nom: "10 km de Guichen", date: "2027-02-07", ville: "Guichen", distance: 10, url: lien,
        source: { nom: SOURCE_NEXTRUN, lien } }], "https://pacevo.fr/d", "https://pacevo.fr");
      assert.match(html, new RegExp(`${attendu[l]} <a href="${lien.replace(/[.]/g, "\\.")}"[^>]*>NextRun</a>`), `mention absente du HTML en ${l}`);
      assert.ok(texte.includes(`${attendu[l]} NextRun (${lien})`), `mention absente du texte brut en ${l}`);
    }
    const route = sans("src/app/api/newsletter/weekly/route.ts");
    const objet = /courses\.push\(\{([\s\S]*?)\}\);/.exec(route)?.[1] ?? "";
    assert.match(objet, /: nextrun \? \{ nom: SOURCE_NEXTRUN, lien: nextrun \} : null,/, "la lettre ne nomme pas NextRun");
    assert.match(route, /const nextrunInscription = mentionNextrun\(r\);/);
    assert.match(route, /const nextrun = nextrunInscription \?\? lienNextrunDuLien\(urlCourse\);/);
    assert.match(route, /: chronoInscription \?\? nextrunInscription \?\? \(r\.registration_url/, "le lien cliquable n'est pas le leur");
  });

  await test("[N23] la fiche publique et l'application affichent « Source : NextRun » avec le lien vers leur site, en 5 langues", () => {
    const src = sans("src/app/courses/[slug]/page.tsx");
    assert.match(src, /const nextrun = mentionNextrun\(c as /);
    assert.match(src, /\{nextrun && \(\s*<p[^>]*data-source="nextrun">\s*\{t\("nextrun\.source"\)\}\{" "\}\s*<a href=\{nextrun\}[^>]*>\{SOURCE_NEXTRUN\}<\/a>/,
      "le nom NextRun n'est pas un lien vers leur page");
    assert.equal(SOURCE_NEXTRUN, "NextRun", "le nom promis dans la mention a changé");
    const attendu: Record<string, string> = { fr: "Source :", en: "Source:", de: "Quelle:", es: "Fuente:", pt: "Fonte:" };
    const lien = pageEvenementNextrun(G);
    for (const l of Object.keys(attendu)) {
      assert.equal((T_COURSES as Record<string, Record<string, string>>)[l]["nextrun.source"], attendu[l], `fiche : mention absente en ${l}`);
      assert.equal(RX[l]["nextrun.source"], attendu[l], `appli : mention absente en ${l}`);
      const html = renderToStaticMarkup(createElement(LiensCourse, { detail: { source_id: `nextrun:${G}:10`, inscription_url: lien, registration_url: lien } as never,
        course: { name: "10 km de Guichen", date: "2027-02-07" }, d: RX[l] }));
      assert.ok(html.includes(`data-source="nextrun"`), `mention absente en ${l}`);
      assert.ok(html.includes(`${attendu[l]} <a href="${lien}"`), `lien de la mention absent en ${l}`);
      assert.ok(html.includes(">NextRun</a>"), `nom absent en ${l}`);
    }
    // Course d'une autre source dont le bouton AFFICHÉ mène chez eux : mention aussi ; vers l'organisateur : aucune.
    const rendu = (detail: Record<string, unknown>) => renderToStaticMarkup(createElement(LiensCourse, { detail: detail as never, course: { name: "X", date: "2027-02-07" }, d: RX.fr }));
    assert.ok(rendu({ source_id: "sasdepart:x:12", inscription_url: lien }).includes(`data-source="nextrun"`), "course enrichie sans mention");
    assert.ok(!rendu({ source_id: "sasdepart:x:12", inscription_url: "https://organisateur.fr/inscription" }).includes("nextrun"));
    // Le module embarqué dans le navigateur est le module LÉGER (sans la lecture des pages).
    const liens = sans("src/components/races/LiensCourse.tsx");
    assert.match(liens, /from "@\/lib\/races\/nextrunLien"/);
    assert.ok(!/from "@\/lib\/races\/nextrun"/.test(liens), "LiensCourse importe le module lourd");
    assert.ok(!/^import /m.test(sans("src/lib/races/nextrunLien.ts")), "le module léger a des dépendances");
  });

  await test("[N24] rafraîchissement : workflow quotidien vers la route protégée par CRON_SECRET, journal, supervision, politesse", () => {
    const wf = readFileSync(".github/workflows/nextrun.yml", "utf8");
    assert.match(wf, /cron: "\d+ \d+ \* \* \*"/);
    assert.match(wf, /https:\/\/pacevo\.fr\/api\/cron\/nextrun"/);
    assert.match(wf, /Authorization: Bearer \$\{CRON_SECRET\}/);
    const route = sans("src/app/api/cron/nextrun/route.ts");
    assert.match(route, /if \(!attendu \|\| req\.headers\.get\("authorization"\) !== `Bearer \$\{attendu\}`\) \{\s*return NextResponse\.json\(\{ error: "Non autorisé" \}, \{ status: 401 \}\);/);
    assert.match(route, /if \(b\.passager\) await journaliserEchecUneFois\(admin, e\); else await journaliserEchec\(admin, e\);/);
    assert.match(route, /for \(const m of b\.avertissements\) \{\s*await journaliserEchecUneFois\(/, "avertissements non journalisés");
    assert.match(route, /const \{ nouvelles, enrichies, doublons, examines, ecartees, incompletes, \.\.\.resume \} = b;/, "le bilan public publie les lignes");
    assert.match(sans("src/lib/cron/supervision.ts"), /fichier: "nextrun"/);
    // Une page par seconde au plus : la vraie lecture (PacevoBot, robots.txt) attend au moins PAUSE_MIN_MS.
    assert.equal(PAUSE_MIN_MS, 1000);
    const synchro = sans("src/lib/races/nextrunSynchro.ts");
    assert.match(synchro, /const pauseMs = o\.lire \? \(o\.pauseMs \?\? PAUSE_MIN_MS\) : Math\.max\(PAUSE_MIN_MS, o\.pauseMs \?\? 1500\);/);
    assert.match(synchro, /const lire = o\.lire \?\? lireDefaut,/);
    assert.match(readFileSync("supabase/migrations/060_nextrun_examens.sql", "utf8"), /create table if not exists public\.nextrun_examens/);
  });

  await test("[N25] politesse mesurée : deux pages lues avec le lecteur fourni et la pause par défaut sont espacées d'au moins une seconde", async () => {
    const instants: number[] = [];
    const pages = base1({ a1: page("a1"), a2: page("a2") });
    const lire = async (url: string): Promise<Lecture> => { if (url !== URL_PLAN_NEXTRUN) instants.push(Date.now()); return new Response(pages[url] as string, { status: 200 }); };
    await synchroniserNextrun(fausseBase([]).admin, AUJ, MAINTENANT, { ecrire: false, lire, geo: geoNul });
    assert.equal(instants.length, 2);
    assert.ok(instants[1] - instants[0] >= 990, `pages lues à ${instants[1] - instants[0]} ms d'intervalle`);
  });

  console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
  for (const f of fails) console.log(`  ✗ ${f}`);
  if (fails.length) process.exit(1);
}
main().catch((e) => { console.error(e); process.exit(1); });
