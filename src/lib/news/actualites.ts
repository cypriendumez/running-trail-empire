import { unstable_cache } from "next/cache";
import { UA_PACEVOBOT } from "@/lib/races/robot";
import { QUERIES, FILTRES, REQUETES_FIL, PROMO_FIL, horsCourseFil, type Cat } from "@/lib/news/rubriques";
import { decodeEntites as decode, texteDuFlux } from "@/lib/news/rss";
import { EDITION_GOOGLE, REQUETES_LANGUE, PROMO_LANGUE, pertinentDansLaLangue } from "@/lib/news/langues";
import type { Lang } from "@/lib/i18n/base";

/**
 * L'ACTUALITÉ AGRÉGÉE — une fonction, partagée par l'API et par la page.
 *
 * ⚠️ POURQUOI CE MODULE (29/09/2026, Cyprien : « quand je clique sur l'actualité, les
 * images et les textes mettent trop de temps »). Trois causes, mesurées dans le code :
 *   1. `Promise.all` attendait le flux LE PLUS LENT de la dizaine interrogée, jusqu'à 12 s :
 *      un seul média qui traîne, et la page restait vide.
 *   2. Le cache était une `Map` en mémoire : chaque nouvelle instance serverless repartait
 *      de zéro, et la réponse n'avait aucun en-tête de cache.
 *   3. La page s'affichait vide, puis le navigateur demandait les articles.
 * Désormais : une LIMITE de temps (on sert ce qui est arrivé), un cache PARTAGÉ entre les
 * instances (`unstable_cache`, 30 min), et la page rend le fil côté serveur.
 */

/** Un flux qui ne répond pas en 6 s ne répondra pas utilement. */
const DELAI_FLUX_MS = 6000;
/** Au-delà, on sert ce qui est arrivé plutôt que d'attendre les retardataires. */
export const DELAI_TOTAL_MS = 5000;

// Actualité running/trail agrégée depuis des FLUX RSS publics : Google News (syndication
// prévue pour ça) + des médias spécialisés (RSS public de chaque éditeur). On n'affiche
// que titre + source + lien (clic → site source). Aucun article copié → légal.

// Médias spécialisés (flux RSS publics vérifiés). `cats` = catégories où le flux est pertinent.
/**
 * `langue` = celle dans laquelle CE MÉDIA écrit ses titres.
 *
 * ⚠️ Sans elle, un abonné français recevait des titres en anglais. Les résumés étaient
 * bien traduits — les titres, jamais : ils sortaient du flux tels quels et personne ne
 * savait dire s'il fallait les traduire. La moitié des sources d'« Élites » et de
 * « Nutrition » écrivent en anglais.
 */
type Feed = { url: string; source: string; domain: string; cats: Cat[]; langue: "fr" | "en" };
const FEEDS: Feed[] = [
  // — Francophones —
  { url: "https://www.lepape-info.com/feed/", source: "Lepape Info", domain: "lepape-info.com", cats: ["all", "running", "marathon", "gear", "conseils"], langue: "fr" },
  { url: "https://u-run.fr/feed", source: "U-Run", domain: "u-run.fr", cats: ["all", "running", "trail", "marathon", "conseils"], langue: "fr" },
  { url: "https://www.jogging-international.net/feed", source: "Jogging International", domain: "jogging-international.net", cats: ["all", "running", "marathon", "conseils"], langue: "fr" },
  { url: "https://running-addict.fr/feed/", source: "Running Addict", domain: "running-addict.fr", cats: ["all", "running", "gear", "conseils"], langue: "fr" },
  // Ajoutés le 10/11/2026 : leur flux donne le LIEN DIRECT de l'article (Google News ne
  // donne qu'une redirection que son robots.txt interdit d'ouvrir), et leurs pages
  // autorisent PacevoBot. Vérifié ce jour : texte lu sur les trois derniers articles de
  // chacun. Leurs tests sont donc résumables, ceux venus de Google News ne l'étaient pas.
  { url: "https://www.runactu.com/feed/", source: "Run Actu", domain: "runactu.com", cats: ["running", "gear"], langue: "fr" },
  { url: "https://www.montre-cardio-gps.fr/feed/", source: "Montre cardio GPS", domain: "montre-cardio-gps.fr", cats: ["gear"], langue: "fr" },
  { url: "https://esprit-trail.com/feed/", source: "Esprit Trail", domain: "esprit-trail.com", cats: ["all", "trail", "ultra"], langue: "fr" },
  { url: "https://nakan.ch/wp/feed/", source: "Nakan", domain: "nakan.ch", cats: ["all", "trail", "running", "gear"], langue: "fr" },
  // — Internationaux —
  { url: "https://www.runnersworld.com/rss/all.xml/", source: "Runner's World", domain: "runnersworld.com", cats: ["all", "running", "marathon", "gear", "conseils"], langue: "en" },
  { url: "https://www.irunfar.com/feed", source: "iRunFar", domain: "irunfar.com", cats: ["all", "trail", "ultra", "elite"], langue: "en" },
  { url: "https://www.trailrunnermag.com/feed", source: "Trail Runner", domain: "trailrunnermag.com", cats: ["all", "trail", "ultra", "elite"], langue: "en" },
  { url: "https://believeintherun.com/feed/", source: "Believe in the Run", domain: "believeintherun.com", cats: ["all", "gear", "running"], langue: "en" },
  // — Ajoutés pour la lettre du lundi (nutrition + élites), vérifiés un par un le 21/08/2026 —
  // podiumrunner.com et outsideonline.com/rss/running renvoyaient 404 : ils ne sont pas ici.
  // ⚠️ Pas dans « elite » : LetsRun couvre l'athlétisme sur PISTE (Diamond League, 1500 m)
  // et publie plusieurs fois par jour. Il remplissait les trois places de la rubrique
  // Élites avec du 1500 m, alors que cette rubrique existe pour les stars du trail.
  { url: "https://www.letsrun.com/feed/", source: "LetsRun", domain: "letsrun.com", cats: ["all", "running", "marathon"], langue: "en" },
  { url: "https://runningmagazine.ca/feed/", source: "Canadian Running", domain: "runningmagazine.ca", cats: ["all", "running", "marathon", "elite", "gear", "conseils"], langue: "en" },
  { url: "https://marathonhandbook.com/feed/", source: "Marathon Handbook", domain: "marathonhandbook.com", cats: ["all", "running", "marathon", "nutrition", "conseils"], langue: "en" },
  // Le blog d'Asker Jeukendrup, chercheur en nutrition sportive. Il publie peu — c'est
  // voulu de le garder : c'est la source la plus solide de la rubrique.
  { url: "https://www.mysportscience.com/blog-feed.xml", source: "MySportScience", domain: "mysportscience.com", cats: ["nutrition"], langue: "en" },
];

export type Item = { title: string; source: string; link: string; date: string; domain: string; favicon: string; texte?: string; langue: Lang };

function hostOf(u: string): string {
  try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return ""; }
}
// Parse un flux RSS. Si defaultSource/Domain fournis (média spécialisé), on les utilise ;
// sinon on lit la balise <source> (format Google News → vrai éditeur).
function parseRss(xml: string, defaultSource?: string, defaultDomain?: string, langue: Lang = "fr"): Item[] {
  return [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map((m) => {
    const b = m[1];
    const pick = (re: RegExp) => decode(b.match(re)?.[1] ?? "");
    let title = pick(/<title>([\s\S]*?)<\/title>/);
    const srcM = b.match(/<source\b([^>]*)>([\s\S]*?)<\/source>/);
    const sourceUrl = srcM?.[1]?.match(/url="([^"]*)"/)?.[1] ?? "";
    const gnSource = decode(srcM?.[2] ?? "");
    const source = defaultSource || gnSource || "Actualité";
    if (gnSource && title.endsWith(" - " + gnSource)) title = title.slice(0, -(gnSource.length + 3)).trim();
    // <link> standard, sinon attribut href (Atom).
    let link = pick(/<link>([\s\S]*?)<\/link>/);
    if (!link) link = b.match(/<link[^>]*href="([^"]*)"/)?.[1] ?? "";
    const domain = defaultDomain || hostOf(sourceUrl) || hostOf(link);
    return {
      title,
      source,
      link,
      date: pick(/<pubDate>([\s\S]*?)<\/pubDate>/) || pick(/<dc:date>([\s\S]*?)<\/dc:date>/) || pick(/<updated>([\s\S]*?)<\/updated>/),
      domain,
      // Aucune icône (03/12/2026) : celles de DuckDuckGo n'ont aucune condition d'utilisation publiée
      // (voir lib/images/relais). Le fil affiche l'initiale de la source.
      favicon: "",
      // Servi UNIQUEMENT sur demande (voir plus bas) : 2 600 caractères par article
      // alourdiraient de plus de 100 ko la réponse que lit le fil Communauté.
      texte: texteDuFlux(b).slice(0, 2600) || undefined,
      // Google News est interrogé en `hl=fr&gl=FR` : ce qu'il remonte est francophone.
      langue,
    };
  }).filter((i) => i.title && i.link);
}

async function fetchFeed(url: string): Promise<string> {
  const r = await fetch(url, { headers: { "User-Agent": UA_PACEVOBOT }, signal: AbortSignal.timeout(DELAI_FLUX_MS) });
  if (!r.ok) throw new Error(`${r.status}`);
  return r.text();
}

const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, " ").trim();


/**
 * Collecte, fusionne, trie. N'attend JAMAIS plus de `DELAI_TOTAL_MS` : les flux arrivés
 * à temps sont servis, les autres le seront au prochain rafraîchissement du cache.
 */
export async function collecterActualites(cat: Cat): Promise<Item[]> {
  return (await collecterActualitesDetail(cat)).items;
}

/**
 * La même collecte, avec le nombre de flux qui ont RÉPONDU à temps.
 *
 * ⚠️ POURQUOI (16/11/2026, double relecture). « Aucun article » a deux causes que rien ne
 * distinguait : aucun flux n'a répondu (une PANNE), ou les flux ont répondu et le filtre
 * de la rubrique n'a rien gardé (une semaine CALME). Signaler une panne sur une liste vide
 * criait au loup les semaines calmes ; ne rien signaler laissait une vraie panne muette.
 * `repondus` tranche : 0 = panne, sinon la liste dit vrai, même vide.
 */
export async function collecterActualitesDetail(cat: Cat): Promise<{ items: Item[]; repondus: number }> {
  const { items: merged, repondus } = await fusionnerCompte([QUERIES[cat]], FEEDS.filter((f) => f.cats.includes(cat)), DELAI_TOTAL_MS);
  const filtre = FILTRES[cat];
  return { items: (filtre ? merged.filter((it) => filtre.test(it.title)) : merged).slice(0, 48), repondus };
}

/** Le message d'une collecte dont AUCUN flux n'a répondu : une panne, pas une semaine calme. */
export const AUCUN_FLUX = "aucun flux n'a répondu";

/** Une recherche Google Actualités, dans l'édition d'une langue (française par défaut : la lettre). */
export const urlGoogleNews = (q: string, lang: Lang = "fr") => {
  const e = EDITION_GOOGLE[lang];
  return `https://news.google.com/rss/search?q=${encodeURIComponent(q)}&hl=${e.hl}&gl=${e.gl}&ceid=${e.ceid}`;
};

/**
 * Les requêtes qui couvrent LA SEMAINE pour la une de la lettre.
 *
 * ⚠️ Une seule requête ne suffit pas, mesuré le 09/11/2026 : Google Actualités rend au
 * plus 100 articles par requête, et « course à pied OR trail OR marathon » n'en contenait
 * qu'UN sur la backyard de Clem qui court, l'événement de la semaine. « trail » seul en
 * contenait 12, « running » 5, « marathon » aucun. Chaque requête voit une autre partie
 * de l'actualité ; leur union approche la semaine entière.
 * `when:7d` borne la recherche à la semaine écoulée.
 */
export const REQUETES_SEMAINE = [
  "course à pied", "trail", "marathon", "running", "coureur",
  "ultra-trail OR ultramarathon OR backyard",
].map((q) => `${q} when:7d`);

/**
 * TOUTE l'actualité des sept derniers jours, pour la une de la lettre.
 *
 * ⚠️ La lettre lisait le fil du site, coupé à 48 articles : lundi 9/11, le 48e datait de
 * dimanche 9 h 42 (Marathon Handbook avait publié sept articles dans la même minute) et
 * l'article sur la backyard, publié samedi, n'existait déjà plus pour elle. La lettre
 * couvre une semaine : elle lit la semaine, sans plafond.
 */
export async function collecterSemaine(maintenant = Date.now()): Promise<Item[]> {
  const depuis = maintenant - 7 * 24 * 3600 * 1000;
  // Une fois par semaine, on peut attendre les flux plus longtemps que pour le fil.
  const { items: tout, repondus } = await fusionnerCompte(REQUETES_SEMAINE, FEEDS.filter((f) => f.cats.includes("all")), DELAI_FLUX_MS + 2000);
  // Aucun flux n'a répondu : c'est une panne, et elle LÈVE, pour que l'appelant la dise.
  if (!repondus) throw new Error(AUCUN_FLUX);
  return tout.filter((it) => {
    const t = new Date(it.date).getTime();
    return Number.isFinite(t) && t >= depuis;
  });
}

/**
 * La nutrition de la semaine, pour la rubrique du même nom.
 *
 * ⚠️ La rubrique est sortie VIDE le 9/11/2026 alors que Google Actualités comptait, la
 * même semaine, 28 articles pour « nutrition course à pied » (« Régularité, nutrition,
 * confiance… les trois conseils d'un coach », Ouest-France). La lettre lisait le fil
 * « nutrition » du site : une requête SANS borne de date et deux flux anglophones qui
 * publient peu, puis gardait la semaine. Il ne restait rien.
 * « nutrition sportive » n'en fait pas partie : elle remonte surtout l'industrie
 * (« prévisions du marché des produits de nutrition sportive à l'horizon 2035 »).
 */
export const REQUETES_NUTRITION = [
  "nutrition course à pied", "nutrition running", "alimentation coureur", "hydratation course",
].map((q) => `${q} when:7d`);

export const collecterNutritionSemaine = (maintenant = Date.now()) =>
  collecterRubriqueSemaine(REQUETES_NUTRITION, "nutrition", maintenant);

/**
 * Le matériel testé EN FRANÇAIS cette semaine.
 *
 * ⚠️ « Matériel & chaussures » était entièrement anglophone le 9/11/2026 : trois tests
 * vidéo de Believe in the Run. Les flux de la rubrique sont tous anglais ; la presse
 * française (Run Actu, u-Trail, runninglab, Montre cardio GPS) n'y entrait que par une
 * requête Google News sans borne de date. Ces requêtes ramènent aussi beaucoup de
 * promotions : la route les filtre par `PROMO`.
 */
export const REQUETES_MATERIEL = [
  "test chaussure running", "chaussure trail test", "montre GPS course à pied", "nouvelle chaussure running",
].map((q) => `${q} when:7d`);

export const collecterMaterielSemaine = (maintenant = Date.now()) =>
  collecterRubriqueSemaine(REQUETES_MATERIEL, "gear", maintenant);

/** Les conseils d'entraînement de la semaine : Google News + les flux qui en publient. */
export const REQUETES_CONSEILS = [
  "conseils course à pied", "entraînement running", "entraînement trail", "blessure coureur",
].map((q) => `${q} when:7d`);

export const collecterConseilsSemaine = (maintenant = Date.now()) =>
  collecterRubriqueSemaine(REQUETES_CONSEILS, "conseils", maintenant);

/** Un lien Google News est une redirection qu'on ne peut pas ouvrir : son article ne sera pas résumé. */
export const lienGoogleNews = (lien: string) => /^https?:\/\/news\.google\.com\//.test(lien);

/** Des requêtes Google News de la semaine (+ les flux d'une rubrique), bornées à 7 jours. */
async function collecterRubriqueSemaine(requetes: string[], cat: Cat | null, maintenant: number): Promise<Item[]> {
  const depuis = maintenant - 7 * 24 * 3600 * 1000;
  const feeds = cat ? FEEDS.filter((f) => f.cats.includes(cat)) : [];
  const { items: tout, repondus } = await fusionnerCompte(requetes, feeds, DELAI_FLUX_MS + 2000);
  // Même règle que la semaine : aucun flux n'a répondu = une panne qui lève. Des flux qui
  // répondent sans article de la semaine rendent une liste vide, et ce n'est pas une panne.
  if (!repondus) throw new Error(AUCUN_FLUX);
  return tout.filter((it) => {
    const t = new Date(it.date).getTime();
    return Number.isFinite(t) && t >= depuis;
  });
}

/**
 * Fusion + dédoublonnage (par lien ET par titre normalisé) + tri du plus récent au plus
 * ancien. Exportée pour être testée : c'est elle qui choisit, entre deux copies d'un même
 * article, celle qui pourra être résumée.
 */
export function fusionnerListes(arrives: Item[][]): Item[] {
  const seen = new Set<string>();
  const parTitre = new Map<string, number>();
  const merged: Item[] = [];
  for (const list of [...arrives]) {
    for (const it of list) {
      const key = it.link.split("?")[0];
      const tkey = norm(it.title).slice(0, 60);
      if (!key || seen.has(key)) continue;
      if (tkey && seen.has(tkey)) {
        // ⚠️ Le même article arrive souvent deux fois : par Google News (lien opaque, texte
        // inaccessible) et par le flux de l'éditeur (lien direct). On garde le direct, qui
        // pourra être résumé, quel que soit l'ordre d'arrivée des flux.
        const i = parTitre.get(tkey);
        if (i !== undefined && lienGoogleNews(merged[i].link) && !lienGoogleNews(it.link)) { merged[i] = it; seen.add(key); }
        continue;
      }
      seen.add(key); if (tkey) { seen.add(tkey); parTitre.set(tkey, merged.length); }
      merged.push(it);
    }
  }
  merged.sort((a, b) => (new Date(b.date).getTime() || 0) - (new Date(a.date).getTime() || 0));
  return merged;
}

/** Interroge Google Actualités et les flux, fusionne, dédoublonne, trie du plus récent au plus ancien. */
async function fusionnerCompte(requetes: string[], feeds: Feed[], delaiTotal: number, lang: Lang = "fr"): Promise<{ items: Item[]; repondus: number }> {
  const arrives: Item[][] = [];
  // Google News + flux spécialisés pertinents, en parallèle (tolérant aux pannes).
  const jobs: Promise<void>[] = [
    // Ce que remonte l'édition d'une langue est écrit dans cette langue.
    ...requetes.map((q) => fetchFeed(urlGoogleNews(q, lang)).then((x) => parseRss(x, undefined, undefined, lang))),
    ...feeds.map((f) => fetchFeed(f.url).then((x) => parseRss(x, f.source, f.domain, f.langue))),
  ].map((p) => p.then((items) => { arrives.push(items); }, () => undefined));
  await Promise.race([Promise.all(jobs), new Promise((r) => setTimeout(r, delaiTotal))]);

  // `repondus` : les flux arrivés à temps, qu'ils portent des articles ou non. Un flux en
  // erreur ou trop lent n'y est pas. Zéro = personne n'a répondu.
  return { items: fusionnerListes(arrives), repondus: arrives.length };
}

/** Au plus autant d'articles d'un même média dans le fil : Marathon Handbook en publie sept dans la minute. */
export const MAX_PAR_SOURCE = 5;

/**
 * UN FIL SURTOUT FRANÇAIS, OÙ AUCUN MÉDIA NE PREND TOUTE LA PLACE.
 *
 * ⚠️ Le 06/12/2026 au matin, le fil « Tout » comptait 30 articles anglophones sur 48 :
 * LetsRun, Marathon Handbook et Runner's World publient plusieurs fois par jour, la presse
 * française moins. On garde l'ordre chronologique, mais au plus `MAX_PAR_SOURCE` articles
 * par média et au plus un article anglophone pour deux français (dix au minimum, pour
 * qu'une rubrique où la presse française écrit peu ne reste pas vide). Les promotions et
 * les autres sports (`PROMO_FIL`, `horsCourseFil`, voir `rubriques`) n'y entrent pas.
 */
export function equilibrerFil(items: Item[], max = 48, lang: Lang = "fr"): Item[] {
  const parSource = new Map<string, number>();
  const garde = (it: Item) => {
    if (PROMO_FIL.test(it.title) || horsCourseFil(it.title) || (lang !== "fr" && PROMO_LANGUE.test(it.title))) return false;
    const n = parSource.get(it.source) ?? 0;
    if (n >= MAX_PAR_SOURCE) return false;
    parSource.set(it.source, n + 1);
    return true;
  };
  const retenus = items.filter(garde);
  // La langue du fil passe toujours ; les autres (l'anglais, pour le fil français) sont plafonnées.
  const dansLaLangue = retenus.filter((it) => it.langue === lang).length;
  const plafondAutres = Math.max(10, Math.ceil(dansLaLangue / 2));
  let autres = 0;
  return retenus.filter((it) => it.langue === lang || autres++ < plafondAutres).slice(0, max);
}

/**
 * Ce que lit le fil du site : la rubrique, plus ses requêtes françaises du moment
 * (`REQUETES_FIL`), équilibrée. Lève si AUCUN flux n'a répondu (une panne).
 */
export async function collecterFil(cat: Cat, lang: Lang = "fr"): Promise<Item[]> {
  const { requetes, feeds } = sourcesDuFil(cat, lang);
  const { items: merged, repondus } = await fusionnerCompte(requetes, feeds, DELAI_TOTAL_MS, lang);
  if (!repondus) throw new Error(AUCUN_FLUX);
  // Les filtres de rubrique sont écrits en français et en anglais : dans les autres langues,
  // ils videraient la rubrique ; ses requêtes, déjà ciblées, en tiennent lieu.
  const filtre = lang === "fr" || lang === "en" ? FILTRES[cat] : undefined;
  // Hors du français, un résultat de Google doit parler de course (`PERTINENCE`, voir `langues`).
  const pertinents = merged.filter((it) => !lienGoogleNews(it.link) || pertinentDansLaLangue(it.title, lang));
  return equilibrerFil(filtre ? pertinents.filter((it) => filtre.test(it.title)) : pertinents, 48, lang);
}

/**
 * Les sources du fil d'une langue. Le français : ses requêtes et tous les flux de la rubrique
 * (l'anglais y reste plafonné). L'anglais : ses requêtes et les flux anglophones. L'allemand,
 * l'espagnol, le portugais : leur édition de Google Actualités seule, aucun flux n'écrivant
 * dans leur langue.
 */
export function sourcesDuFil(cat: Cat, lang: Lang): { requetes: string[]; feeds: Feed[] } {
  const duSujet = FEEDS.filter((f) => f.cats.includes(cat));
  if (lang === "fr") return { requetes: [QUERIES[cat], ...(REQUETES_FIL[cat] ?? [])], feeds: duSujet };
  const requetes = cat === "conseils" ? REQUETES_LANGUE[lang].all : REQUETES_LANGUE[lang][cat];
  return { requetes, feeds: duSujet.filter((f) => f.langue === lang) };
}

/**
 * LE FIL DE L'APPLI DES STORES, SANS GOOGLE ACTUALITÉS (22/12/2026, décision de Cyprien).
 *
 * ⚠️ Le flux de Google Actualités est réservé à un usage « personal, non-commercial ».
 * L'appli iPhone et Android ne lit donc que les flux des médias ; le site garde les deux.
 * Aucun de ces médias n'écrit en allemand, en espagnol ni en portugais : dans ces langues,
 * l'appli montre la presse anglophone plutôt qu'une page vide.
 */
export const langueFilAppli = (lang: Lang): "fr" | "en" => (lang === "fr" ? "fr" : "en");

/**
 * ⚠️ Sans Google pour remplir le fil, les flux des médias qui publient peu y laissaient des
 * articles de novembre 2024, affichés « 25 nov. » comme s'ils étaient du mois. Trente jours au plus.
 */
export const AGE_MAX_ARTICLE_APPLI_MS = 30 * 24 * 3600 * 1000;

export async function collecterFilAppli(cat: Cat, lang: Lang = "fr", maintenant = Date.now()): Promise<Item[]> {
  const langue = langueFilAppli(lang);
  const { feeds } = sourcesDuFil(cat, langue);
  const { items: tout, repondus } = await fusionnerCompte([], feeds, DELAI_TOTAL_MS, langue);
  if (!repondus) throw new Error(AUCUN_FLUX);
  // Une date illisible sort aussi : on ne peut pas dire que l'article est récent.
  const items = tout.filter((it) => maintenant - new Date(it.date).getTime() <= AGE_MAX_ARTICLE_APPLI_MS);
  const filtre = FILTRES[cat];
  return equilibrerFil(filtre ? items.filter((it) => filtre.test(it.title)) : items, 48, langue);
}

/** Le fil du site ne sert jamais une collecte plus vieille que quinze minutes, sauf panne. */
export const GARDE_FIL_MS = 15 * 60 * 1000;

/**
 * La dernière collecte RÉUSSIE de chaque rubrique, sur cette instance : le secours en panne.
 * ⚠️ Pas de second `unstable_cache` : il n'est rempli que lorsqu'on l'appelle, donc froid
 * précisément au moment de la panne, et l'appeler relançait une collecte qui échouait pareil.
 */
const derniereCollecte = new Map<string, { items: Item[]; at: number }>();
/**
 * En panne, le secours a la même limite que le fil servi tout de suite (`FRAIS_IMMEDIAT_MS`,
 * 24 h) : un fil qu'on affiche sans attendre quand les sources répondent ne devient pas
 * « trop vieux » parce qu'elles ne répondent plus. Au-delà, l'échec est dit, jamais maquillé.
 * (Il était de trois heures quand le fil immédiat était limité à une heure.)
 */
export const AGE_MAX_SECOURS_MS = 24 * 3600 * 1000;

/** La collecte du fil, gardée pour SA tranche de quinze minutes seulement (voir `trancheDe`). */
const filParTranche = unstable_cache(async (cat: Cat, lang: Lang, _tranche: number) => {
  const items = await collecterFil(cat, lang);
  if (!items.length) throw new Error(AUCUN_FLUX);
  return items;
}, ["fil-tranche-v2"], { revalidate: 900 });

/**
 * LE DERNIER FIL CONNU, PARTAGÉ ENTRE LES INSTANCES, servi sans attendre.
 *
 * ⚠️ POURQUOI (16/12/2026, Cyprien : « les photos et les articles mettent du temps à
 * charger, je veux que ce soit instantané »). Le fil n'était gardé que pour SA tranche de
 * quinze minutes (`filParTranche`) : la clé change toutes les quinze minutes, et avec
 * quelques visiteurs par heure, presque chaque visite tombait sur une tranche VIDE. La page
 * attendait alors la collecte (jusqu'à 2,5 s), puis abandonnait ; le navigateur relançait
 * une seconde collecte par l'API (jusqu'à 5 s). Soit 3 à 8 s d'écran vide, à chaque fois.
 * Cette entrée-ci a une clé FIXE : `unstable_cache` la sert tout de suite et la
 * rafraîchit en arrière-plan passé dix minutes. Elle porte sa date de collecte, pour ne
 * jamais servir comme « du moment » un fil trop vieux (voir `FRAIS_IMMEDIAT_MS`).
 */
const filPartage = unstable_cache(async (cat: Cat, lang: Lang): Promise<FilDate> => {
  const items = await collecterFil(cat, lang);
  if (!items.length) throw new Error(AUCUN_FLUX);
  return { items, at: Date.now() };
}, ["fil-partage-v1"], { revalidate: 600 });

/** Les mêmes gardes pour le fil de l'appli, sous LEURS clés : jamais le fil du site, qui contient Google. */
const filAppliParTranche = unstable_cache(async (cat: Cat, lang: Lang, _tranche: number) => {
  const items = await collecterFilAppli(cat, lang);
  if (!items.length) throw new Error(AUCUN_FLUX);
  return items;
}, ["fil-appli-tranche-v1"], { revalidate: 900 });
const filAppliPartage = unstable_cache(async (cat: Cat, lang: Lang): Promise<FilDate> => {
  const items = await collecterFilAppli(cat, lang);
  if (!items.length) throw new Error(AUCUN_FLUX);
  return { items, at: Date.now() };
}, ["fil-appli-partage-v1"], { revalidate: 600 });

/** Un fil et l'instant de sa collecte. */
export type FilDate = { items: Item[]; at: number };

/**
 * LA PAGE S'OUVRE TOUT DE SUITE avec un fil collecté il y a moins de 24 heures.
 *
 * ⚠️ POURQUOI (16/12/2026, Cyprien : un fil d'un à trois jours affiché tout de suite lui
 * va, ce qui compte est que la page s'ouvre instantanément). La limite était d'une heure :
 * avec peu de visiteurs, le dernier fil partagé avait presque toujours plus d'une heure, et
 * la page attendait encore une collecte (jusqu'à 2,5 s). On prend 24 h, le bas de sa
 * fourchette, pour rester frais. Ce fil porte sa VRAIE date de collecte (`at`), jamais
 * maquillée en « maintenant ».
 *
 * Le fil récent arrive ensuite SANS BLOQUER l'affichage, par deux chemins :
 *   - `filPartage` (`unstable_cache`, 10 min) relance sa collecte en arrière-plan dès qu'on
 *     le lit périmé : le visiteur suivant a le fil neuf ;
 *   - le navigateur, qui voit `at` vieux de plus de dix minutes, redemande aussitôt le fil
 *     par l'API (`filActualites`), qui n'accepte pas plus vieux que `FRAIS_ACTUALISATION_MS`
 *     et attend une collecte neuve, pendant que l'ancien fil reste affiché.
 * Le dimanche du marathon de Valence (06/12/2026), le fil de la veille servi seul, SANS
 * cette relève, montrait les articles du 4 décembre.
 */
export const FRAIS_IMMEDIAT_MS = 24 * 3600 * 1000;

/**
 * L'âge maximal du fil rendu par l'API, lue par le navigateur pour RAFRAÎCHIR un fil déjà
 * affiché (ou une rubrique demandée) : une heure. Ce n'est pas le fil de l'ouverture de la
 * page ; ici, attendre une collecte ne retarde aucun affichage.
 */
export const FRAIS_ACTUALISATION_MS = 60 * 60 * 1000;

/**
 * LE FIL DU SITE, AVEC SA DATE DE COLLECTE.
 *
 * Dans l'ordre, et on s'arrête au premier qui convient :
 *   1. la dernière collecte de CETTE instance, si elle a moins de quinze minutes (aucun
 *      aller-retour) ;
 *   2. le dernier fil partagé (`filPartage`), s'il a moins de `fraisMax` : 24 h pour la
 *      page (`FRAIS_IMMEDIAT_MS`), une heure pour l'API (`FRAIS_ACTUALISATION_MS`) ;
 *   3. une collecte de la tranche de quinze minutes, attendue (le cas d'une page que
 *      personne n'a ouverte depuis 24 h, ou d'un cache vidé par un déploiement).
 * Si la collecte échoue (aucun flux), on sert le dernier fil connu de cette instance s'il a
 * moins de 24 h (`AGE_MAX_SECOURS_MS`) ; sinon, l'échec remonte et l'appelant le dit
 * (« sources injoignables »), plutôt qu'un fil inventé.
 */
export async function filActualitesDate(
  cat: Cat, lang: Lang = "fr", maintenant = Date.now(),
  collecte = filParTranche,
  partage: (cat: Cat, lang: Lang) => Promise<FilDate> = filPartage,
  fraisMax = FRAIS_IMMEDIAT_MS,
): Promise<FilDate> {
  // Chaque langue a son fil, sa collecte et son secours : jamais le fil d'une autre langue.
  const cle = `${lang}:${cat}`;
  return servirFil(cle, cat, lang, maintenant, collecte, partage, fraisMax);
}

/** Le fil de l'appli, avec la même règle de fraîcheur et sa propre mémoire (`appli:`). */
export async function filAppliDate(
  cat: Cat, lang: Lang = "fr", maintenant = Date.now(),
  collecte = filAppliParTranche,
  partage: (cat: Cat, lang: Lang) => Promise<FilDate> = filAppliPartage,
  fraisMax = FRAIS_IMMEDIAT_MS,
): Promise<FilDate> {
  const langue = langueFilAppli(lang);
  return servirFil(`appli:${langue}:${cat}`, cat, langue, maintenant, collecte, partage, fraisMax);
}

async function servirFil(
  cle: string, cat: Cat, lang: Lang, maintenant: number,
  collecte: (cat: Cat, lang: Lang, tranche: number) => Promise<Item[]>,
  partage: (cat: Cat, lang: Lang) => Promise<FilDate>,
  fraisMax: number,
): Promise<FilDate> {
  const local = derniereCollecte.get(cle);
  if (local && maintenant - local.at < GARDE_FIL_MS) return local;
  try {
    const p = await partage(cat, lang);
    if (p.items.length) {
      // Gardé comme secours même s'il est trop vieux pour être servi ici : si la collecte
      // ci-dessous échoue, il vaut mieux que rien (dans la limite de `AGE_MAX_SECOURS_MS`).
      if (!local || p.at > local.at) derniereCollecte.set(cle, p);
      if (maintenant - p.at <= fraisMax) return p;
    }
  } catch { /* le cache partagé est vide ou sa collecte a échoué : on collecte ci-dessous */ }
  try {
    const items = await collecte(cat, lang, trancheDe(maintenant, GARDE_FIL_MS));
    const frais = { items, at: maintenant };
    derniereCollecte.set(cle, frais);
    return frais;
  } catch (e) {
    const secours = derniereCollecte.get(cle);
    if (secours && maintenant - secours.at <= AGE_MAX_SECOURS_MS) return secours;
    throw e;
  }
}

/** Le fil du site, sans sa date, pour la route d'API : le rafraîchissement, jamais plus vieux qu'une heure. */
export async function filActualites(
  cat: Cat, lang: Lang = "fr", maintenant = Date.now(),
  collecte = filParTranche,
  partage: (cat: Cat, lang: Lang) => Promise<FilDate> = filPartage,
): Promise<Item[]> {
  return (await filActualitesDate(cat, lang, maintenant, collecte, partage, FRAIS_ACTUALISATION_MS)).items;
}

/** Durée de garde d'une collecte : trente minutes. */
export const GARDE_COLLECTE_MS = 30 * 60 * 1000;

/**
 * LE NUMÉRO DE LA TRANCHE DE TRENTE MINUTES où tombe un instant.
 *
 * ⚠️ POURQUOI (16/11/2026). `unstable_cache` ne JETTE PAS une valeur périmée : passé son
 * délai, il la sert encore au premier appel et ne relance la collecte qu'en arrière-plan.
 * Pour le fil du site, visité souvent, c'est le but (une page instantanée). Pour ce qui
 * n'est lu qu'UNE FOIS PAR SEMAINE, c'est un piège : le dimanche 15/11/2026, @Gazette a
 * reçu de `/api/newsletter/candidats` la collecte du 09/11 (`genere` vieux de six jours),
 * a choisi son édition dessus, et @Maestro a bloqué la PR. Constaté en ligne le 16/11 : un
 * appel non servi par le CDN rendait une collecte de 12 heures pour un délai de 30 minutes.
 * Passer ce numéro en ARGUMENT d'une fonction mise en cache en fait une partie de sa clé :
 * une tranche neuve n'a encore aucune valeur, donc la collecte se fait AVANT de répondre.
 */
export const trancheDe = (maintenant: number, duree = GARDE_COLLECTE_MS): number => Math.floor(maintenant / duree);

/** La collecte d'une rubrique, gardée pour SA tranche de trente minutes seulement. */
const actualitesParTranche = unstable_cache(async (cat: Cat, _tranche: number) => {
  const { items, repondus } = await collecterActualitesDetail(cat);
  // ⚠️ La panne, c'est « aucun flux n'a répondu », PAS « aucun article » : des flux qui
  // répondent quand le filtre de la rubrique ne garde rien, c'est une semaine calme, et la
  // lettre ne doit pas la lire comme « sources injoignables ».
  if (!repondus) throw new Error(AUCUN_FLUX);
  return items;
}, ["actualites-tranche-v2"], { revalidate: 1800 });

/**
 * Le fil d'une rubrique, JAMAIS plus vieux que sa tranche de trente minutes : pour la lettre
 * du lundi et les candidats de @Gazette, qui ne passent qu'une fois par semaine. Le fil du
 * site lit `filActualites` (sa tranche de quinze minutes).
 */
export const actualitesDeLaTranche = (cat: Cat, maintenant = Date.now()): Promise<Item[]> =>
  actualitesParTranche(cat, trancheDe(maintenant));

/** Ce que voit le fil : sans le texte intégral (2 600 caractères par article, pour la lettre seulement). */
export const sansTexte = (items: Item[]) => items.map(({ texte: _t, ...r }) => r);
