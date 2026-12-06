"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { motion } from "framer-motion";
import { useT } from "@/lib/i18n/LanguageProvider";
import type { Lang } from "@/lib/i18n/base";
import { FILTRES } from "@/lib/news/rubriques";
import {
  Newspaper, ExternalLink, RefreshCw,
  Footprints, Mountain, Flame, Medal, Watch, Mail, Apple, Trophy, type LucideIcon,
} from "lucide-react";
import { NewsletterSignup } from "@/components/NewsletterSignup";

type Item = { title: string; source: string; link: string; date: string; domain?: string; favicon?: string };
type Cat = "all" | "running" | "trail" | "ultra" | "marathon" | "gear" | "nutrition" | "elite";
const CATS: Cat[] = ["all", "running", "trail", "ultra", "marathon", "gear", "nutrition", "elite"];

// i18n local de la page (5 langues) — la page naît traduite.
const L: Record<string, Record<string, string>> = {
  fr: { title: "Actualité", subtitle: "Toute l'actu running & trail, en direct des médias spécialisés.", all: "Tout", running: "Running", trail: "Trail", ultra: "Ultra", marathon: "Marathon", gear: "Matériel", nutrition: "Nutrition", elite: "Élites", read: "Lire", loading: "Chargement de l'actu…", empty: "Aucune actualité pour le moment.", via: "Revue de presse : titre, éditeur et lien. Aucun article ni photo n'est reproduit — clique pour lire chez la source.", refresh: "Actualiser" },
  en: { title: "News", subtitle: "All the running & trail news, live from specialist media.", all: "All", running: "Running", trail: "Trail", ultra: "Ultra", marathon: "Marathon", gear: "Gear", nutrition: "Nutrition", elite: "Elites", read: "Read", loading: "Loading news…", empty: "No news right now.", via: "Press review: headline, publisher and link. No article or photo is reproduced — click to read at the source.", refresh: "Refresh" },
  de: { title: "Nachrichten", subtitle: "Alle Lauf- & Trail-News, live aus den Fachmedien.", all: "Alle", running: "Laufen", trail: "Trail", ultra: "Ultra", marathon: "Marathon", gear: "Ausrüstung", nutrition: "Ernährung", elite: "Elite", read: "Lesen", loading: "News werden geladen…", empty: "Aktuell keine News.", via: "Pressespiegel: Titel, Verlag und Link. Kein Artikel und kein Foto wird wiedergegeben — zum Lesen auf die Quelle klicken.", refresh: "Aktualisieren" },
  es: { title: "Actualidad", subtitle: "Toda la actualidad de running y trail, en directo de los medios especializados.", all: "Todo", running: "Running", trail: "Trail", ultra: "Ultra", marathon: "Maratón", gear: "Material", nutrition: "Nutrición", elite: "Élites", read: "Leer", loading: "Cargando noticias…", empty: "No hay noticias por ahora.", via: "Revista de prensa: titular, editor y enlace. No se reproduce ningún artículo ni foto — haz clic para leer en la fuente.", refresh: "Actualizar" },
  pt: { title: "Notícias", subtitle: "Todas as notícias de corrida e trail, ao vivo da mídia especializada.", all: "Tudo", running: "Corrida", trail: "Trail", ultra: "Ultra", marathon: "Maratona", gear: "Material", nutrition: "Nutrição", elite: "Elites", read: "Ler", loading: "A carregar notícias…", empty: "Nenhuma notícia por agora.", via: "Revista de imprensa: título, editor e ligação. Nenhum artigo ou foto é reproduzido — clica para ler na fonte.", refresh: "Atualizar" },
};
const LOCALE: Record<string, string> = { fr: "fr-FR", en: "en-GB", de: "de-DE", es: "es-ES", pt: "pt-PT" };

// Habillage par catégorie : un dégradé + une icône en lien avec le thème de l'article.
const THEME: Record<Cat, { grad: string; icon: LucideIcon }> = {
  all: { grad: "from-zinc-600 to-zinc-800", icon: Newspaper },
  running: { grad: "from-emerald-700 to-emerald-800", icon: Footprints },
  trail: { grad: "from-emerald-800 to-emerald-900", icon: Mountain },
  ultra: { grad: "from-orange-700 to-orange-800", icon: Flame },
  marathon: { grad: "from-sky-700 to-sky-800", icon: Medal },
  gear: { grad: "from-zinc-600 to-zinc-800", icon: Watch },
  nutrition: { grad: "from-amber-700 to-amber-800", icon: Apple },
  elite: { grad: "from-amber-800 to-amber-900", icon: Trophy },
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

// Déduit la catégorie d'un article depuis son titre → choisit une photo en LIEN avec
// le sujet (mots-clés enrichis FR + EN). Ordre = du plus spécifique au plus général.
function catOf(title: string): Cat {
  const s = title.toLowerCase();
  // ⚠️ Ce vocabulaire était RECOPIÉ ici, et la copie avait divergé : « nutrition » et
  // « ravitaillement » y renvoyaient vers « Matériel », si bien qu'un article sur
  // l'alimentation s'affichait sous « Matériel & chaussures ». Les filtres viennent
  // maintenant de `lib/news/rubriques`, la même source que l'agrégateur et la lettre.
  if (FILTRES.nutrition?.test(title)) return "nutrition";
  // Matériel avant le reste : un test de chaussure peut contenir « trail » ou « marathon ».
  if (FILTRES.gear?.test(title)) return "gear";
  if (/ultra|utmb|\b100\s?km\b|\b100\s?miles\b|ultramarathon|ultra-?trail|backyard|diagonale des fous|grand raid|tor des|western states|barkley|hardrock|\b6000d\b|\b160\s?km|endurance extr/.test(s)) return "ultra";
  if (/trail|sentier|montagne|\bmont\b|kilom[èe]tre vertical|\bkv\b|verticale|skyrace|sky\s?running|d[ée]nivel[ée]|single\s?track|for[êe]t|cross\b/.test(s)) return "trail";
  if (/marathon|semi[- ]?marathon|\bsemi\b|42\s?km|42[.,]195|21\s?km|21[.,]1|record.*(marathon|route)/.test(s)) return "marathon";
  return "running";
}

// Favicon de l'éditeur (logo public) avec repli sur une initiale si l'image manque.
function Favicon({ src, name, className = "h-4 w-4" }: { src?: string; name: string; className?: string }) {
  const [ok, setOk] = useState(true);
  if (src && ok) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={src} alt="" loading="lazy" onError={() => setOk(false)} className={`${className} rounded-sm object-contain`} />;
  }
  return (
    <span className={`${className} flex items-center justify-center rounded-sm bg-zinc-200 text-[11px] font-semibold text-zinc-500`}>
      {(name || "?").charAt(0).toUpperCase()}
    </span>
  );
}

const fmtDate = (d: string, lang: string) => {
  const t = new Date(d).getTime();
  if (!t) return "";
  const h = Math.floor((Date.now() - t) / 3600000);
  if (h < 1) return "•";
  if (h < 24) return `${h} h`;
  return new Date(t).toLocaleDateString(LOCALE[lang] ?? "fr-FR", { day: "numeric", month: "short" });
};

// ⚠️ `Cover` ET `Footer` VIVENT HORS DU COMPOSANT (29/09/2026). Déclarés dedans, ils
// étaient de NOUVEAUX composants à chaque rendu : React démontait et remontait les 48
// images à chaque changement d'état (chargement, rubrique) — d'où le clignotement et des
// images qui semblaient « mettre du temps ».
function Footer({ it, lang, lire }: { it: Item; lang: string; lire: string }) {
  return (
    <div className="mt-auto flex items-center gap-2 pt-2.5 text-xs">
      <Favicon src={it.favicon} name={it.source} className="h-4 w-4" />
      <span className="truncate font-medium text-zinc-500">{it.source}</span>
      {it.date && <><span className="text-zinc-300">·</span><span className="shrink-0 text-zinc-400">{fmtDate(it.date, lang)}</span></>}
      <span className="ml-auto flex shrink-0 items-center gap-1 font-semibold text-emerald-600 opacity-0 transition-opacity group-hover:opacity-100">
        {lire} <ExternalLink className="h-3 w-3" />
      </span>
    </div>
  );
}

function Cover({ c, libelle, big = false, seed = 0, priorite = false }: { c: Cat; libelle: string; big?: boolean; seed?: number; priorite?: boolean }) {
  const Icon = THEME[c].icon;
  const pool = PHOTOS[c] ?? PHOTOS.running;
  const photo = pool[((seed % pool.length) + pool.length) % pool.length];
  return (
    <div className={`relative overflow-hidden bg-gradient-to-br ${THEME[c].grad} ${big ? "h-40 sm:h-auto sm:w-[40%]" : "h-24 sm:h-28"}`}>
      {/* Photo représentative libre de droits (Unsplash/Pexels, usage commercial OK).
          ⚠️ PAR L'OPTIMISEUR, PAS EN DIRECT (22/09/2026) : AVIF/WebP à la taille affichée,
          depuis notre domaine et en cache. Les premières cartes sont prioritaires. */}
      <Image src={photo} alt="" fill sizes={big ? "(max-width: 640px) 100vw, 40vw" : "(max-width: 640px) 50vw, 33vw"}
        priority={priorite} loading={priorite ? undefined : "lazy"} quality={55}
        className="absolute inset-0 h-full w-full object-cover transition-transform duration-500" />
      {/* Voile dégradé teinté : lisibilité du badge + identité couleur de la catégorie */}
      <div className={`pointer-events-none absolute inset-0 bg-gradient-to-br ${THEME[c].grad} opacity-50 mix-blend-multiply`} />
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/45 via-black/5 to-black/10" />
      <span className="absolute left-2.5 top-2.5 inline-flex items-center gap-1 rounded-full bg-black/30 px-2 py-0.5 text-[11px] font-semibold text-white ring-1 ring-white/25 backdrop-blur-sm first-letter:uppercase">
        <Icon className="h-3 w-3" /> {libelle}
      </span>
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
 * En panne, la mémoire n'est ressortie que si elle a moins de trois heures : au-delà, ce
 * n'est plus l'actu du jour, et l'écran dit « aucune actualité » plutôt que de la présenter
 * comme fraîche (c'était le défaut d'origine sous un autre chemin).
 */
const SECOURS_MAX_MS = 3 * 3600 * 1000;
const secours = (k: Cle): Item[] => { const m = memoire.get(k); return m && Date.now() - m.at < SECOURS_MAX_MS ? m.items : []; };
function lireRubrique(c: Cat, l: Lang, forcer = false): Promise<Item[]> {
  const k = cleDe(c, l);
  if (!forcer && frais(k)) return Promise.resolve(memoire.get(k)!.items);
  if (enVol.has(k)) return enVol.get(k)!;
  const p = fetch(`/api/community/news?cat=${c}&lang=${l}`)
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
export function CommunityFeed({ initial, langueInitiale = "fr" }: { initial?: Item[] | null; langueInitiale?: Lang }) {
  const { t, lang } = useT();
  const tr = (k: string) => L[lang]?.[k] ?? L.fr[k] ?? k;
  // Le fil du serveur est du quart d'heure : il remplace une mémoire qui ne l'est plus.
  if (initial?.length && !frais(cleDe("all", langueInitiale))) memoire.set(cleDe("all", langueInitiale), { items: initial, at: Date.now() });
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

  const itemCat = (it: Item): Cat => (cat !== "all" ? cat : catOf(it.title));

  return (
    <div className="mx-auto max-w-5xl pb-8">
      {/* En-tête compact : sur téléphone, le fil commence dans le premier écran. */}
      <div className="relative overflow-hidden rounded-2xl px-5 py-4 text-white sm:p-6" style={{ background: "linear-gradient(170deg,#065f46 0%,#064e3b 100%)" }}>
        <div className="relative z-10 flex items-center gap-3">
          <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-2xl bg-white/10 ring-1 ring-white/20"><Newspaper className="h-5 w-5" /></span>
          <div className="min-w-0">
            <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">{tr("title")}</h1>
            <p className="text-[13px] leading-snug text-white/80 sm:text-[15px]">{tr("subtitle")}</p>
          </div>
        </div>
      </div>

      {/* Filtres : une ligne qui défile sur téléphone, au lieu de trois lignes empilées. */}
      <div className="-mx-4 mt-3 flex items-center gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {CATS.map((c) => {
          const Icon = THEME[c].icon;
          const active = cat === c;
          // Précharger au survol / au toucher : la rubrique est souvent prête avant le clic.
          const precharger = () => { if (!frais(cleDe(c, lang))) void lireRubrique(c, lang); };
          return (
            <button key={c} onClick={() => setCat(c)} onPointerEnter={precharger} onTouchStart={precharger} onFocus={precharger}
              className={`relative inline-flex flex-shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-semibold transition-colors ${active ? "text-white" : "bg-white text-zinc-600 ring-1 ring-zinc-200 hover:bg-zinc-50"}`}>
              {active && <motion.span layoutId="community-cat-pill" transition={{ type: "spring", stiffness: 460, damping: 34 }} className="absolute inset-0 rounded-full bg-zinc-900" />}
              <span className="relative flex items-center gap-1.5"><Icon className="h-3.5 w-3.5" /> {tr(c)}</span>
            </button>
          );
        })}
        <button onClick={() => load(cat, lang, true)} disabled={loading || rafraichit} title={tr("refresh")} aria-label={tr("refresh")}
          className="ml-auto flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-white text-zinc-500 ring-1 ring-zinc-200 transition-colors hover:bg-zinc-50 disabled:opacity-50">
          <RefreshCw className={`h-4 w-4 ${loading || rafraichit ? "animate-spin" : ""}`} />
        </button>
      </div>

      {/* Liste */}
      <div className="mt-3">
        {loading ? (
          <div className="grid grid-cols-2 gap-3 sm:gap-4">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className={`overflow-hidden rounded-2xl border border-zinc-200 bg-white ${i === 0 ? "col-span-2" : ""}`}>
                <div className="h-24 animate-pulse bg-zinc-100" />
                <div className="space-y-2 p-3">
                  <div className="h-4 w-5/6 animate-pulse rounded bg-zinc-100" />
                  <div className="h-4 w-2/3 animate-pulse rounded bg-zinc-100" />
                </div>
              </div>
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="py-12 text-center text-sm text-zinc-400"><Newspaper className="mx-auto mb-3 h-10 w-10 text-zinc-200" />{tr("empty")}</div>
        ) : (
          /* Deux colonnes dès le téléphone : un titre + une vignette tiennent dans une
             demi-largeur, et on voit deux fois plus d'articles par écran. */
          <div className="grid grid-cols-2 gap-3 sm:gap-4">
            {items.map((it, i) => {
              const c = itemCat(it);
              if (i === 0) {
                return (
                  <a key={it.link} href={it.link} target="_blank" rel="noopener noreferrer"
                    className="group col-span-2 flex flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white transition-[border-color,box-shadow,transform] hover:border-emerald-300 hover:shadow-[0_18px_44px_-22px_rgba(16,185,129,0.45)] sm:flex-row">
                    <Cover c={c} libelle={tr(c)} big seed={i} priorite />
                    <div className="flex flex-1 flex-col p-4 sm:p-6">
                      <h2 className="text-base font-semibold leading-snug text-zinc-900 line-clamp-3 group-hover:text-emerald-700 sm:text-xl">{it.title}</h2>
                      <Footer it={it} lang={lang} lire={tr("read")} />
                    </div>
                  </a>
                );
              }
              return (
                <a key={it.link} href={it.link} target="_blank" rel="noopener noreferrer"
                  className="group flex flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white transition-[border-color,box-shadow,transform] hover:border-emerald-300 hover:shadow-[0_16px_40px_-22px_rgba(16,185,129,0.4)]">
                  <Cover c={c} libelle={tr(c)} seed={i} priorite={i <= 4} />
                  <div className="flex flex-1 flex-col p-3 sm:p-4">
                    <h3 className="text-[13px] font-semibold leading-snug text-zinc-900 line-clamp-4 group-hover:text-emerald-700 sm:text-[15px] sm:line-clamp-3">{it.title}</h3>
                    <Footer it={it} lang={lang} lire={tr("read")} />
                  </div>
                </a>
              );
            })}
          </div>
        )}
        <p className="mt-4 text-center text-[11px] text-zinc-400">{tr("via")}</p>
      </div>

      {/* Lettre d'information : APRÈS le fil. On vient ici pour lire l'actualité ; l'encart
          d'inscription en tête repoussait le premier article sous la ligne de flottaison. */}
      <div className="mt-6 overflow-hidden rounded-2xl border border-emerald-100 bg-white p-4 sm:flex sm:items-center sm:justify-between sm:gap-6 sm:p-5">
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
