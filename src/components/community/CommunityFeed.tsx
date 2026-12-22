"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { useT } from "@/lib/i18n/LanguageProvider";
import type { Lang } from "@/lib/i18n/base";
import { estAppliNative } from "@/lib/natif/appli";
import { categorieDe } from "@/lib/news/categorie";
import { Newspaper, RefreshCw, Mail } from "lucide-react";
import { NewsletterSignup } from "@/components/NewsletterSignup";

type Item = { title: string; source: string; link: string; date: string; domain?: string; favicon?: string };
type Cat = "all" | "running" | "trail" | "ultra" | "marathon" | "gear" | "nutrition" | "elite";
const CATS: Cat[] = ["all", "running", "trail", "ultra", "marathon", "gear", "nutrition", "elite"];

// i18n local de la page (5 langues) — la page naît traduite.
const L: Record<string, Record<string, string>> = {
  fr: { now: "à l'instant", title: "Actualité", subtitle: "La presse running et trail du moment, à lire chez chaque média", une: "À la une", dernieres: "Dernières actualités", all: "Tout", running: "Running", trail: "Trail", ultra: "Ultra", marathon: "Marathon", gear: "Matériel", nutrition: "Nutrition", elite: "Élites", read: "Lire", loading: "Chargement de l'actu…", empty: "Aucune actualité pour le moment.", via: "Revue de presse : titre, éditeur et lien. Aucun article ni photo n'est reproduit — clique pour lire chez la source.", refresh: "Actualiser" },
  en: { now: "just now", title: "News", subtitle: "Running and trail press of the moment, read at each publisher", une: "Top story", dernieres: "Latest news", all: "All", running: "Running", trail: "Trail", ultra: "Ultra", marathon: "Marathon", gear: "Gear", nutrition: "Nutrition", elite: "Elites", read: "Read", loading: "Loading news…", empty: "No news right now.", via: "Press review: headline, publisher and link. No article or photo is reproduced — click to read at the source.", refresh: "Refresh" },
  de: { now: "gerade eben", title: "Nachrichten", subtitle: "Die aktuelle Lauf- und Trail-Presse, direkt beim jeweiligen Medium lesen", une: "Top-Meldung", dernieres: "Neueste Meldungen", all: "Alle", running: "Laufen", trail: "Trail", ultra: "Ultra", marathon: "Marathon", gear: "Ausrüstung", nutrition: "Ernährung", elite: "Elite", read: "Lesen", loading: "News werden geladen…", empty: "Aktuell keine News.", via: "Pressespiegel: Titel, Verlag und Link. Kein Artikel und kein Foto wird wiedergegeben — zum Lesen auf die Quelle klicken.", refresh: "Aktualisieren" },
  es: { now: "ahora", title: "Actualidad", subtitle: "La prensa de running y trail del momento, para leer en cada medio", une: "Destacado", dernieres: "Últimas noticias", all: "Todo", running: "Running", trail: "Trail", ultra: "Ultra", marathon: "Maratón", gear: "Material", nutrition: "Nutrición", elite: "Élites", read: "Leer", loading: "Cargando noticias…", empty: "No hay noticias por ahora.", via: "Revista de prensa: titular, editor y enlace. No se reproduce ningún artículo ni foto — haz clic para leer en la fuente.", refresh: "Actualizar" },
  pt: { now: "agora", title: "Notícias", subtitle: "A imprensa de corrida e trail do momento, para ler em cada meio", une: "Destaque", dernieres: "Últimas notícias", all: "Tudo", running: "Corrida", trail: "Trail", ultra: "Ultra", marathon: "Maratona", gear: "Material", nutrition: "Nutrição", elite: "Elites", read: "Ler", loading: "A carregar notícias…", empty: "Nenhuma notícia por agora.", via: "Revista de imprensa: título, editor e ligação. Nenhum artigo ou foto é reproduzido — clica para ler na fonte.", refresh: "Atualizar" },
};
const LOCALE: Record<string, string> = { fr: "fr-FR", en: "en-GB", de: "de-DE", es: "es-ES", pt: "pt-PT" };

// La rubrique d'un article : une pastille de couleur devant son nom, comme la rubrique
// d'une page de journal. ⚠️ Plus de dégradé ni de voile teinté sur les photos (16/12/2026) :
// la page se lit comme une revue de presse, la couleur ne sert qu'à reconnaître la rubrique.
const PASTILLE: Record<Cat, string> = {
  all: "bg-zinc-400",
  running: "bg-emerald-600",
  trail: "bg-green-800",
  ultra: "bg-orange-600",
  marathon: "bg-sky-600",
  gear: "bg-zinc-500",
  nutrition: "bg-amber-500",
  elite: "bg-yellow-600",
};

// Photos d'illustration par catégorie — sources LÉGALES pour usage COMMERCIAL, sans
// attribution requise : Unsplash + Pexels. Ce ne sont PAS les photos des articles
// sources (qui seraient protégées) : juste un visuel de thème.
// Plusieurs par catégorie → varié d'une carte à l'autre.
const UN = (id: string) => `https://images.unsplash.com/photo-${id}?w=640&q=70&auto=format&fit=crop`;
const PX = (id: number) => `https://images.pexels.com/photos/${id}/pexels-photo-${id}.jpeg?auto=compress&cs=tinysrgb&w=640`;
// ⚠️ CE COMMENTAIRE AFFIRMAIT « ~100 photos vérifiées une par une, AUCUN logo de
// marque ». C'ÉTAIT FAUX, et deux fois : le compte réel était de 162 photos (154 Pexels
// + 8 Unsplash), et la liste « vérifiée » contenait les pires images du projet.
//
// AUDIT RÉEL — 20/08/2026. Les 162 ont été regardées, en planches-contacts de 16
// vignettes à 400 px. Ce format n'est pas un raccourci : le critère du projet est la
// PROÉMINENCE, donc ce qui ne se voit pas dans une vignette n'est, par définition, pas
// proéminent. 74 photos Pexels ont été retirées. Ce qu'elles portaient :
//
//  · des DOSSARDS LISIBLES (692, 684, 546, 403, 56224, 9664, 10286…) — donnée
//    nominative, les résultats de course étant publics ;
//  · des ATHLÈTES PROFESSIONNELS IDENTIFIABLES. Trois photos montraient Jacob
//    KIPLIMO, nom lisible sur le dossard, à l'arrivée du marathon de Lisbonne, en
//    maillot Nike. Le droit à l'image d'un athlète élite est un actif géré ;
//  · des BANDEAUX SPONSORS (EDP, LUSO, IMCUFIDE LERMA, SPOR A.Ş., « pessoal ») et
//    une banderole d'arrivée au grand logo ADIDAS (21K Buenos Aires) ;
//  · des VISAGES nets, de face, parfaitement identifiables.
//
// CE QUI RESTE — 80 photos Pexels, toutes vues : silhouettes à contre-jour, coureurs de
// dos, sujets lointains dans un paysage, jambes ou mains seules. La catégorie
// `marathon` est tombée de 38 à 4 (la photo de course EST le problème) : complétée avec
// des validées du même thème plutôt que laissée à quatre images en boucle.
//
// ⚠️ tests/photos.test.ts VÉRIFIE cette liste. Ajouter un PX() inconnu fait ROUGIR la
// suite — c'est voulu : on n'ajoute pas une photo ici sans l'avoir ouverte.
// Sources : Pexels + Unsplash (toutes deux licence usage commercial sans attribution).
const PHOTOS: Record<Cat, string[]> = {
  all: [PX(35115744), PX(2402734), PX(32798746), PX(35765666), PX(8454901), PX(37718409), UN("1504025468847-0e438279542c")],
  running: [PX(35115744), PX(35765666), PX(23857950), PX(19783892), PX(19881117), PX(5198385), PX(33378482), PX(10615641), PX(37046063), PX(37718409), PX(10516108), PX(8533790), PX(31675724), PX(30144519), PX(12698200), PX(32130258), PX(4348640), PX(7879913), PX(10615645), PX(16980804), PX(32381195), PX(4920448), PX(5319325), PX(37993134), PX(8454900), PX(4422913), PX(34730429), PX(36732202), PX(36645343), PX(16949283), PX(33491424), PX(13631464), PX(28768323), PX(30652598), PX(34210063), PX(12562821), PX(20789142), PX(12360284), PX(19439272), PX(6455591), PX(36665709), PX(35425192), PX(6455667), PX(35718700), PX(7026516), PX(35527724), PX(9563709), UN("1560052767-406e947cc273"), UN("1476480862126-209bfaa8edc8"), UN("1502904550040-7534597429ae")],
  trail: [PX(32798746), PX(32798745), PX(33284136), PX(33284135), PX(32798744), PX(35206081), PX(33874843), PX(29116008), PX(25078526), PX(30932860), PX(31805881), PX(9790261), PX(33522755), PX(32798754), PX(38074682), PX(33076361), PX(30932855), PX(32962276), PX(32798757), PX(6778610), PX(31238485), PX(30416813), PX(35684458), UN("1504025468847-0e438279542c"), UN("1486218119243-13883505764c"), UN("1454496522488-7a8e488e8606")],
  ultra: [PX(33284135), PX(25078526), PX(30932860), PX(31805881), PX(33522755), PX(38074682), PX(29116008), PX(32798754), PX(32962276), UN("1551632811-561732d1e306")],
  marathon: [PX(2402734), PX(4606708), PX(10168171), PX(19783892), PX(19881117), PX(23857950), PX(30144519), PX(32381195), PX(33378482), PX(35115744), PX(35718700), PX(37046063), PX(10516108), PX(10615641), PX(12360284), PX(28768323), PX(36645343), PX(36732202), UN("1590333748338-d629e4564ad9")],
  gear: [PX(8454904), PX(8497536), PX(3763869), PX(32145212), PX(9207813), PX(8454901), PX(8456074)],
  // ⚠️ Aucune photo NOUVELLE ici : ces identifiants sont déjà dans le lot audité (voir
  // `tests/photos.test.ts`). Introduire une image non auditée pour deux rubriques
  // décoratives ne vaut pas le risque — une photo vit à plusieurs endroits.
  nutrition: [PX(8454901), PX(37718409), PX(35115744), PX(8454900)],
  elite: [PX(2402734), PX(4606708), PX(10168171), PX(33284135), PX(25078526)],
};

const fmtDate = (d: string, lang: string) => {
  const t = new Date(d).getTime();
  if (!t) return "";
  const h = Math.floor((Date.now() - t) / 3600000);
  // Moins d'une heure : « à l'instant », plus le point seul qu'on prenait pour un séparateur.
  if (h < 1) return L[lang]?.now ?? L.fr.now;
  if (h < 24) return `${h} h`;
  return new Date(t).toLocaleDateString(LOCALE[lang] ?? "fr-FR", { day: "numeric", month: "short" });
};

const photoDe = (c: Cat, seed: number) => {
  const pool = PHOTOS[c] ?? PHOTOS.running;
  return pool[((seed % pool.length) + pool.length) % pool.length];
};

// ⚠️ `Rubrique`, `Meta` ET `Vignette` VIVENT HORS DU COMPOSANT (29/09/2026). Déclarés dedans,
// ils étaient de NOUVEAUX composants à chaque rendu : React démontait et remontait les 48
// images à chaque changement d'état (chargement, rubrique) — d'où le clignotement.
function Rubrique({ c, libelle }: { c: Cat; libelle: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-500">
      <span className={`h-1.5 w-1.5 rounded-full ${PASTILLE[c]}`} aria-hidden="true" />
      {libelle}
    </span>
  );
}

function Meta({ it, lang }: { it: Item; lang: string }) {
  return (
    <div className="mt-auto flex items-center gap-1.5 pt-2 text-xs text-zinc-500">
      <span className="truncate font-medium">{it.source}</span>
      {/* L'heure relative se calcule au rendu : le serveur et le navigateur peuvent différer d'une minute. */}
      {it.date && <><span aria-hidden="true">·</span><span className="shrink-0 tabular-nums" suppressHydrationWarning>{fmtDate(it.date, lang)}</span></>}
    </div>
  );
}

/**
 * La photo de thème d'une carte (Unsplash/Pexels, usage commercial sans attribution).
 * ⚠️ PAR L'OPTIMISEUR, PAS EN DIRECT (22/09/2026) : depuis notre domaine et en cache.
 * ⚠️ À LA TAILLE AFFICHÉE (16/12/2026) : sur téléphone, une carte du fil est une ligne avec
 * une vignette de 84 px ; elle demandait une image de demi-écran (640 px de large à DPR 3)
 * pour chacun des 48 articles. `sizes` dit maintenant la vraie largeur, et seule la photo de
 * la une est prioritaire. ⚠️ Aucune largeur en `vw` dans `sizes` des vignettes : Next retire
 * alors du `srcset` les largeurs sous 45 % de 640 px, et le téléphone recevait 384 px au lieu de 256.
 */
function Vignette({ c, seed, sizes, une = false }: { c: Cat; seed: number; sizes: string; une?: boolean }) {
  const photo = photoDe(c, seed);
  return (
    <Image src={photo} alt="" fill sizes={sizes}
      preload={une} fetchPriority={une ? "high" : undefined} loading={une ? undefined : seed <= 3 ? "eager" : "lazy"} quality={55}
      className="object-cover" />
  );
}

/** Le squelette du fil, à sa forme exacte : la une, puis des lignes (téléphone) ou des cartes. */
function SqueletteListe() {
  return (
    <div aria-hidden="true">
      <div className="overflow-hidden rounded-2xl border border-zinc-200 bg-white sm:grid sm:grid-cols-5">
        <div className="aspect-[16/9] animate-pulse bg-zinc-100 sm:col-span-3 sm:aspect-auto sm:min-h-[280px]" />
        <div className="space-y-3 p-4 sm:col-span-2 sm:p-6">
          <div className="h-3 w-20 rounded bg-zinc-100" />
          <div className="h-5 w-11/12 rounded bg-zinc-100" />
          <div className="h-5 w-3/4 rounded bg-zinc-100" />
        </div>
      </div>
      <div className="mt-6 h-4 w-40 rounded bg-zinc-100" />
      <div className="mt-2 divide-y divide-zinc-100 sm:mt-4 sm:grid sm:grid-cols-2 sm:gap-4 sm:divide-y-0 lg:grid-cols-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="flex gap-3 py-3 sm:flex-col sm:gap-0 sm:overflow-hidden sm:rounded-2xl sm:border sm:border-zinc-200 sm:bg-white sm:py-0">
            <div className="flex-1 space-y-2 sm:order-2 sm:p-4">
              <div className="h-3 w-16 rounded bg-zinc-100" />
              <div className="h-4 w-full rounded bg-zinc-100" />
              <div className="h-4 w-2/3 rounded bg-zinc-100" />
            </div>
            <div className="h-[84px] w-[84px] shrink-0 animate-pulse rounded-xl bg-zinc-100 sm:order-1 sm:aspect-[16/10] sm:h-auto sm:w-full sm:rounded-none" />
          </div>
        ))}
      </div>
    </div>
  );
}

function EnTete({ titre, sousTitre, action }: { titre: string; sousTitre: string; action?: React.ReactNode }) {
  return (
    <header className="flex items-end justify-between gap-4">
      <div className="min-w-0">
        <h1 className="text-2xl font-semibold tracking-tight text-zinc-900 sm:text-3xl">{titre}</h1>
        <p className="mt-1 text-sm text-zinc-500">{sousTitre}</p>
      </div>
      {action}
    </header>
  );
}

/**
 * Ce que la page montre AVANT d'avoir le fil (rendu en flux, voir la page) : l'en-tête,
 * les rubriques et un squelette à la forme du fil, pour que rien ne saute à son arrivée.
 */
export function FilSquelette() {
  const { lang } = useT();
  const tr = (k: string) => L[lang]?.[k] ?? L.fr[k] ?? k;
  return (
    <div className="mx-auto max-w-5xl pb-8">
      <EnTete titre={tr("title")} sousTitre={tr("subtitle")} />
      <div className="-mx-4 mt-4 flex gap-1 overflow-x-hidden px-4 sm:mx-0 sm:px-0" aria-hidden="true">
        {CATS.map((c) => <span key={c} className="shrink-0 rounded-full px-3 py-1.5 text-sm font-medium text-zinc-400">{tr(c)}</span>)}
      </div>
      <div className="mt-4"><SqueletteListe /></div>
    </div>
  );
}

/**
 * Les rubriques déjà lues, gardées le temps de la visite : revenir sur « Trail » après
 * « Tout » est instantané.
 *
 * ⚠️ JAMAIS PLUS DE DIX MINUTES SANS REDEMANDER (06/12/2026). Cette mémoire vit aussi
 * longtemps que l'onglet ou l'application : une rubrique lue une fois n'était plus jamais
 * redemandée, et l'application ouverte depuis l'avant-veille montrait, le dimanche du
 * marathon de Valence, les articles du 4 décembre. Au-delà de `FRAICHEUR_MS`, on affiche
 * ce qu'on a et on redemande aussitôt.
 */
const FRAICHEUR_MS = 10 * 60 * 1000;
/**
 * ⚠️ UN FIL PAR LANGUE (06/12/2026) : la mémoire est rangée par langue ET par rubrique. Sans
 * cela, passer de l'allemand au français ressortait le fil allemand pendant dix minutes.
 */
type Cle = `${Lang}:${Cat}`;
const cleDe = (c: Cat, l: Lang): Cle => `${l}:${c}`;
const memoire = new Map<Cle, { items: Item[]; at: number }>();
const enVol = new Map<Cle, Promise<Item[]>>();
const frais = (k: Cle) => { const m = memoire.get(k); return !!m && Date.now() - m.at < FRAICHEUR_MS; };
/**
 * En panne, la mémoire n'est ressortie que si elle a moins de 24 heures : au-delà, ce
 * n'est plus l'actu du jour, et l'écran dit « aucune actualité » plutôt que de la présenter
 * comme fraîche (c'était le défaut d'origine sous un autre chemin).
 * ⚠️ Même limite que le fil servi à l'ouverture (`FRAIS_IMMEDIAT_MS`, 24 h, 16/12/2026) :
 * à trois heures, un fil de vingt heures affiché tout de suite DISPARAISSAIT de l'écran
 * dès que son rafraîchissement échouait.
 */
const SECOURS_MAX_MS = 24 * 3600 * 1000;
const secours = (k: Cle): Item[] => { const m = memoire.get(k); return m && Date.now() - m.at < SECOURS_MAX_MS ? m.items : []; };
const porteGoogle = (l: Item[]) => l.some((i) => /^https?:\/\/news\.google\.com\//.test(i.link));
function lireRubrique(c: Cat, l: Lang, forcer = false): Promise<Item[]> {
  const k = cleDe(c, l);
  if (!forcer && frais(k)) return Promise.resolve(memoire.get(k)!.items);
  if (enVol.has(k)) return enVol.get(k)!;
  // Dans l'appli des stores, un fil sans Google Actualités (voir `collecterFilAppli`).
  const p = (estAppliNative()
    ? fetch(`/api/community/news?cat=${c}&lang=${l}&appli=1`)
    : fetch(`/api/community/news?cat=${c}&lang=${l}`))
    .then((r) => r.json())
    .then((j) => {
      const items: Item[] = Array.isArray(j.items) ? j.items : [];
      if (items.length) memoire.set(k, { items, at: Date.now() });
      // Une réponse vide (sources injoignables) n'efface pas ce qu'on avait déjà.
      return items.length ? items : secours(k);
    })
    .catch(() => secours(k))
    .finally(() => enVol.delete(k));
  enVol.set(k, p);
  return p;
}

/**
 * `initial` : le fil « Tout », rendu par le serveur dans `langueInitiale` (celle du compte) —
 * les titres sont là dès l'affichage. Il ne sert que si l'interface est dans cette langue.
 */
export function CommunityFeed({ initial, initialAt, langueInitiale = "fr" }: { initial?: Item[] | null; initialAt?: number; langueInitiale?: Lang }) {
  const { t, lang } = useT();
  const tr = (k: string) => L[lang]?.[k] ?? L.fr[k] ?? k;
  // Le fil du serveur remplace une mémoire qui n'est plus fraîche. Il est daté de SA collecte
  // (`initialAt`, 16/12/2026) : le serveur sert désormais tout de suite un fil de moins de
  // 24 heures ; s'il a plus de dix minutes, le navigateur le redemande aussitôt, en arrière-plan.
  // ⚠️ Le service worker refait la navigation lui-même : sur certains Android, la signature de
  // l'appli peut s'y perdre, et le serveur rendre le fil du site. Un fil qui porte du Google
  // n'entre donc jamais dans la mémoire de l'appli : elle redemande aussitôt le sien.
  if (initial?.length && !(estAppliNative() && porteGoogle(initial)) && !frais(cleDe("all", langueInitiale))) memoire.set(cleDe("all", langueInitiale), { items: initial, at: initialAt ?? Date.now() });
  const [cat, setCat] = useState<Cat>("all");
  // ⚠️ Au rendu serveur, `memoire` (niveau du module) est partagée entre les requêtes : la lire
  // donnerait un HTML qui diffère de la première image du navigateur (erreur React #418).
  // Le premier état ne vient donc que du fil du serveur, s'il est dans la langue de l'interface.
  const premier = (): Item[] | undefined =>
    initial?.length && langueInitiale === lang ? initial
      : typeof window === "undefined" ? undefined : memoire.get(cleDe("all", lang))?.items;
  const [items, setItems] = useState<Item[]>(() => premier() ?? []);
  const [loading, setLoading] = useState(() => !premier());
  // Rafraîchissement d'une rubrique déjà affichée : seule l'icône tourne, sans squelette.
  const [rafraichit, setRafraichit] = useState(false);

  // Une réponse arrivée après un changement de rubrique OU DE LANGUE ne doit pas remplacer la nouvelle.
  const courante = useRef<Cle>(cleDe(cat, lang));
  courante.current = cleDe(cat, lang);
  const load = (c: Cat, l: Lang, forcer = false) => {
    const k = cleDe(c, l);
    const deja = memoire.get(k);
    if (deja) { setItems(deja.items); setLoading(false); }
    // Une actualisation en vol pour l'ancienne rubrique ou langue ne laisse pas l'icône tourner.
    if (deja && !forcer && frais(k)) { setRafraichit(false); return; }
    // Rien en mémoire (première visite, ou nouvelle langue) : on attend, sans montrer le fil
    // d'une autre langue. Une mémoire périmée reste affichée pendant qu'on redemande.
    if (!deja) { setItems([]); setLoading(true); }
    setRafraichit(true);
    void lireRubrique(c, l, true).then((x) => { if (courante.current === k) { setItems(x); setLoading(false); } }).finally(() => { if (courante.current === k) setRafraichit(false); });
  };
  // Changer de rubrique ou de langue recharge le fil de CETTE langue.
  useEffect(() => { load(cat, lang); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [cat, lang]);
  // ⚠️ L'application native reste montée sur cette page des jours entiers : au retour au
  // premier plan, le composant ne se remonte pas. On redemande alors la rubrique si elle
  // n'est plus fraîche.
  useEffect(() => {
    const auRetour = () => {
      if (document.visibilityState !== "visible" || frais(courante.current)) return;
      const [l, c] = courante.current.split(":") as [Lang, Cat];
      load(c, l);
    };
    document.addEventListener("visibilitychange", auRetour);
    window.addEventListener("pageshow", auRetour);
    return () => { document.removeEventListener("visibilitychange", auRetour); window.removeEventListener("pageshow", auRetour); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const itemCat = (it: Item): Cat => (cat !== "all" ? cat : categorieDe(it.title));
  const [tete, ...suite] = items;

  return (
    <div className="mx-auto max-w-5xl pb-8">
      {/* Un titre de page, pas un bandeau : l'ancien aplat vert dégradé ressemblait à toutes
          les pages générées, et repoussait le premier article sous la ligne de flottaison. */}
      <EnTete titre={tr("title")} sousTitre={tr("subtitle")} action={
        <button onClick={() => load(cat, lang, true)} disabled={loading || rafraichit} title={tr("refresh")} aria-label={tr("refresh")}
          className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full text-zinc-500 ring-1 ring-zinc-200 transition-colors hover:bg-zinc-50 hover:text-zinc-900 disabled:opacity-50">
          <RefreshCw className={`h-4 w-4 ${loading || rafraichit ? "animate-spin" : ""}`} />
        </button>
      } />

      {/* Rubriques : une ligne qui défile sur téléphone. */}
      <nav className="-mx-4 mt-4 flex items-center gap-1 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {CATS.map((c) => {
          const active = cat === c;
          // Précharger au survol / au toucher : la rubrique est souvent prête avant le clic.
          const precharger = () => { if (!frais(cleDe(c, lang))) void lireRubrique(c, lang); };
          return (
            <button key={c} onClick={() => setCat(c)} onPointerEnter={precharger} onTouchStart={precharger} onFocus={precharger}
              aria-pressed={active}
              className={`inline-flex flex-shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-medium transition-colors ${active ? "bg-zinc-900 text-white" : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900"}`}>
              {c !== "all" && <span className={`h-1.5 w-1.5 rounded-full ${active ? "bg-white" : PASTILLE[c]}`} aria-hidden="true" />}
              {tr(c)}
            </button>
          );
        })}
      </nav>

      <div className="mt-4">
        {loading ? (
          <SqueletteListe />
        ) : !tete ? (
          <div className="py-12 text-center text-sm text-zinc-500"><Newspaper className="mx-auto mb-3 h-10 w-10 text-zinc-300" />{tr("empty")}</div>
        ) : (
          <>
            {/* LA UNE : le dernier article, grande photo et titre lisible. */}
            <a href={tete.link} target="_blank" rel="noopener noreferrer" aria-label={`${tr("une")} : ${tete.title}`}
              className="group block overflow-hidden rounded-2xl border border-zinc-200 bg-white transition-colors hover:border-zinc-300 sm:grid sm:grid-cols-5">
              <div className="relative aspect-[16/9] bg-zinc-100 sm:col-span-3 sm:aspect-auto sm:min-h-[280px]">
                <Vignette c={itemCat(tete)} seed={0} une sizes="(max-width: 639px) 100vw, 600px" />
              </div>
              <div className="flex flex-col p-4 sm:col-span-2 sm:p-6">
                <div className="flex items-center gap-2 text-xs">
                  <span className="font-semibold text-emerald-700">{tr("une")}</span>
                  <span className="text-zinc-300" aria-hidden="true">/</span>
                  <Rubrique c={itemCat(tete)} libelle={tr(itemCat(tete))} />
                </div>
                <h2 className="mt-2 text-lg font-semibold leading-snug text-zinc-900 transition-colors group-hover:text-emerald-700 sm:text-2xl sm:leading-tight">{tete.title}</h2>
                <Meta it={tete} lang={lang} />
              </div>
            </a>

            {suite.length > 0 && <h2 className="mt-6 text-sm font-semibold text-zinc-900">{tr("dernieres")}</h2>}
            {/* Téléphone : des lignes (titre à gauche, vignette à droite), lisibles d'un coup
                d'œil. Au-delà : des cartes, deux ou trois par rangée. */}
            <div className="mt-1 divide-y divide-zinc-100 sm:mt-3 sm:grid sm:grid-cols-2 sm:gap-4 sm:divide-y-0 lg:grid-cols-3">
              {suite.map((it, j) => {
                const c = itemCat(it);
                return (
                  <a key={it.link} href={it.link} target="_blank" rel="noopener noreferrer"
                    className="group flex gap-3 py-3 sm:flex-col sm:gap-0 sm:overflow-hidden sm:rounded-2xl sm:border sm:border-zinc-200 sm:bg-white sm:py-0 sm:transition-colors sm:hover:border-zinc-300">
                    <div className="flex min-w-0 flex-1 flex-col sm:order-2 sm:p-4">
                      <Rubrique c={c} libelle={tr(c)} />
                      <h3 className="mt-1 text-[15px] font-medium leading-snug text-zinc-900 line-clamp-3 transition-colors group-hover:text-emerald-700">{it.title}</h3>
                      <Meta it={it} lang={lang} />
                    </div>
                    <div className="relative h-[84px] w-[84px] shrink-0 overflow-hidden rounded-xl bg-zinc-100 sm:order-1 sm:aspect-[16/10] sm:h-auto sm:w-full sm:rounded-none">
                      <Vignette c={c} seed={j + 1} sizes="(max-width: 639px) 84px, (max-width: 1023px) 480px, 300px" />
                    </div>
                  </a>
                );
              })}
            </div>
          </>
        )}
        <p className="mt-6 text-center text-xs text-zinc-500">{tr("via")}</p>
      </div>

      {/* Lettre d'information : APRÈS le fil. On vient ici pour lire l'actualité ; l'encart
          d'inscription en tête repoussait le premier article sous la ligne de flottaison. */}
      <div data-hors-appli className="mt-6 overflow-hidden rounded-2xl border border-emerald-100 bg-white p-4 sm:flex sm:items-center sm:justify-between sm:gap-6 sm:p-5">
        <div className="mb-3 flex items-start gap-3 sm:mb-0">
          <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-2xl bg-emerald-100"><Mail className="h-4 w-4 text-emerald-600" /></span>
          <div>
            <h3 className="font-semibold text-zinc-900">{t("news.title")}</h3>
            <p className="text-sm text-zinc-500">{t("news.sub")}</p>
          </div>
        </div>
        <div className="w-full sm:max-w-sm"><NewsletterSignup /></div>
      </div>
    </div>
  );
}
