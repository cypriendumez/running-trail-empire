import type { Lang } from "@/lib/i18n/base";
import type { Cat } from "@/lib/news/rubriques";

/**
 * UN FIL D'ACTUALITÉ PAR LANGUE.
 *
 * ⚠️ POURQUOI (06/12/2026, Cyprien : « quand on change de langue, est-ce que l'actualité se
 * traduit dans la bonne langue ? »). Non : seule l'interface se traduisait. Le fil était le
 * même pour tous, et un coureur allemand lisait « Nachrichten » au-dessus de titres
 * d'Ouest-France. On ne TRADUIT pas les titres (une IA par titre, approximative, et l'article
 * ouvert restait en français) : chaque langue interroge Google Actualités dans SON édition,
 * et lit la presse running de son pays, écrite dans sa langue. Même source qu'avant, aucun
 * coût d'IA. Mesuré ce jour : SPORT1 et SRF en allemand, RTVE en espagnol, RTP et A Bola en
 * portugais, Runner's World en anglais.
 */
export const LANGUES_FIL: readonly Lang[] = ["fr", "en", "de", "es", "pt"];

export const estLangueFil = (v: unknown): v is Lang =>
  typeof v === "string" && (LANGUES_FIL as readonly string[]).includes(v);

/** L'édition de Google Actualités de chaque langue (pays de référence de la langue de l'appli). */
export const EDITION_GOOGLE: Record<Lang, { hl: string; gl: string; ceid: string }> = {
  fr: { hl: "fr", gl: "FR", ceid: "FR:fr" },
  en: { hl: "en-US", gl: "US", ceid: "US:en" },
  de: { hl: "de", gl: "DE", ceid: "DE:de" },
  es: { hl: "es", gl: "ES", ceid: "ES:es" },
  // Le portugais de l'appli est celui du Portugal (« clica », « A carregar »).
  pt: { hl: "pt-PT", gl: "PT", ceid: "PT:pt-150" },
};

/**
 * Les requêtes du fil, par langue autre que le français (le français garde `QUERIES` +
 * `REQUETES_FIL`, voir `rubriques`). Chaque rubrique des onglets y figure.
 *
 * ⚠️ Pas de mot trop courant : « laufen » seul ramenait « Silvestervorbereitungen laufen »
 * (des pétards dans une voiture) ; « corrida » seul couvre aussi la Formule 1 et la tauromachie.
 */
export const REQUETES_LANGUE: Record<Exclude<Lang, "fr">, Record<Exclude<Cat, "conseils">, string[]>> = {
  en: {
    all: [
      "marathon OR \"road race\" OR runners when:2d",
      "marathon results OR \"race results\" running when:3d",
      "\"trail running\" OR ultramarathon when:3d",
      "\"running shoes\" review when:5d",
      "runner nutrition OR \"running nutrition\" OR fueling when:7d",
      "\"running training\" OR \"marathon training\" when:5d",
    ],
    running: ["\"road race\" OR \"running race\" OR parkrun when:2d", "\"half marathon\" OR 10K results when:3d"],
    trail: ["\"trail running\" OR \"trail race\" when:4d"],
    ultra: ["ultramarathon OR \"ultra trail\" OR UTMB OR \"backyard ultra\" when:5d"],
    marathon: ["marathon when:2d"],
    gear: ["\"running shoes\" review when:7d", "\"GPS running watch\" OR \"running watch\" when:7d"],
    nutrition: ["\"running nutrition\" OR \"runner diet\" OR \"race fueling\" when:7d"],
    elite: ["\"marathon record\" OR \"world athletics\" road running when:4d", "\"trail running\" results OR UTMB OR \"Golden Trail\" when:7d"],
  },
  de: {
    all: [
      "Laufsport OR Marathon OR Volkslauf when:2d",
      "Marathon Ergebnisse OR Laufergebnisse when:3d",
      "Trailrunning OR Ultramarathon OR Berglauf when:4d",
      "Laufschuhe Test when:7d",
      "Ernährung Läufer OR Läufer Ernährung when:7d",
      "Lauftraining OR Marathontraining when:5d",
    ],
    running: ["Laufsport OR Volkslauf OR Stadtlauf when:2d", "Halbmarathon OR \"10-km-Lauf\" when:3d"],
    trail: ["Trailrunning OR Traillauf OR Berglauf when:7d", "Trail Lauf OR Ultratrail when:7d"],
    ultra: ["Ultramarathon OR Ultratrail OR UTMB when:5d"],
    marathon: ["Marathon when:2d"],
    gear: ["Laufschuhe Test when:7d", "Laufuhr when:7d"],
    nutrition: ["Ernährung Läufer OR Läufer Ernährung OR Marathon Ernährung when:7d"],
    elite: ["Marathon Rekord OR Straßenlauf Rekord when:4d", "Trailrunning Ergebnisse OR UTMB when:7d"],
  },
  es: {
    all: [
      "running OR maratón OR \"carrera popular\" when:2d",
      "\"resultados maratón\" OR \"clasificación carrera\" when:3d",
      "\"trail running\" OR \"carreras de montaña\" OR ultratrail when:4d",
      "\"zapatillas running\" OR \"zapatillas de correr\" when:7d",
      "\"nutrición corredor\" OR \"alimentación running\" when:7d",
      "\"entrenamiento running\" OR \"plan maratón\" when:5d",
    ],
    running: ["running OR \"carrera popular\" when:2d", "\"media maratón\" OR \"10K\" resultados when:3d"],
    trail: ["\"trail running\" OR \"carreras de montaña\" when:4d"],
    ultra: ["ultratrail OR ultramaratón OR UTMB when:5d"],
    marathon: ["maratón when:2d"],
    gear: ["\"zapatillas running\" OR \"zapatillas de correr\" when:7d", "\"reloj GPS\" running when:7d"],
    nutrition: ["\"nutrición corredor\" OR \"alimentación running\" OR \"hidratación carrera\" when:7d"],
    elite: ["\"récord maratón\" OR \"atletismo en ruta\" when:4d", "\"resultados trail\" OR UTMB when:7d"],
  },
  pt: {
    all: [
      "maratona OR \"corrida de rua\" OR running when:2d",
      "\"resultados maratona\" OR \"classificação corrida\" when:3d",
      "\"trail running\" OR \"trail\" corrida montanha OR ultratrail when:4d",
      "\"sapatilhas de corrida\" OR \"ténis de corrida\" OR \"sapatilhas running\" when:7d",
      "\"nutrição corredor\" OR \"alimentação corrida\" when:7d",
      "\"treino de corrida\" OR \"plano maratona\" when:5d",
    ],
    running: ["\"corrida de rua\" OR running OR atletismo when:2d", "\"meia maratona\" OR \"corrida 10 km\" when:3d"],
    trail: ["trail OR ultratrail when:7d", "trail corrida when:7d"],
    ultra: ["ultratrail OR ultramaratona OR UTMB when:5d"],
    marathon: ["maratona when:2d"],
    gear: ["\"sapatilhas de corrida\" OR \"ténis de corrida\" when:7d", "\"relógio GPS\" corrida when:7d", "sapatilhas running OR trail when:14d"],
    nutrition: ["\"nutrição corredor\" OR \"alimentação corrida\" OR \"hidratação corrida\" when:7d"],
    elite: ["\"recorde maratona\" OR \"recorde nacional\" atletismo when:4d", "\"resultados trail\" OR UTMB when:7d"],
  },
};

/**
 * CE QUI PARLE VRAIMENT DE COURSE À PIED, par langue : appliqué aux résultats de Google
 * Actualités seulement (les médias running branchés ne publient que du running).
 *
 * ⚠️ Mesuré le 06/12/2026 sur les premières collectes : « running » ramenait en anglais
 * « Chuck Schumer not running for reelection », « Saints run defense » et des stations
 * électriques « to keep your home running » ; « Marathon » en allemand, l'action
 * « Marathon Digital » ; « maratona » en portugais, un set de volley « en marathon ».
 * Un titre doit donc porter un mot de course (`garde`) et aucun intrus connu (`ecarte`).
 */
// en.ecarte, 17/12/2026 : vu sur pacevo.fr en anglais, en tête du fil, un match de foot (« Marathon vs
// Coral Shores »), le jeu vidéo « Marathon » de Bungie, des courses de chevaux, les « runners-up » d'un prix.
export const PERTINENCE: Record<Exclude<Lang, "fr">, { garde: RegExp; ecarte: RegExp }> = {
  en: {
    garde: /marathon|\brunners?\b|\brunning (shoes?|watch|race|club|training|form|coach|tips|injur|economy|pace|plan|gear)|\b(5|10|21|42)k\b|half[- ]marathon|ultra(marathon|[- ]?trail|runner)|\btrail (run|race|shoe)|world athletics|track and field|road race|cross[- ]country|\b\d{4,5}\s?m(eters?)?\b|\bsub[- ]?2\b|parkrun|utmb|western states|hardrock|\bmile\b.*\b(record|run)|\b(hoka|asics|brooks|saucony|nike|adidas|on cloud|new balance|garmin|coros)\b.*\b(review|tested|shoe)/i,
    ecarte: /running (for|mate|back|game|out of)|run defense|power station|reelection|election|senat|\bstocks?\b|share price|shares (fell|rose|jump|drop|slid|surg)|crypto|\bnfl\b|\bnba\b|\bmlb\b|oakland|marathon digital|marathon petroleum|varsity|soccer|basketball|volleyball|hockey|softball|baseball|watch live|bungie|extraction shooter|starter edition|free[- ]to[- ]play|playstation|\bps5\b|xbox|nintendo|video ?game|gameplay|patch notes|symbiosis update|\bhorses?\b|thoroughbred|tapeta|\bjockey|racehorse|runners?[- ]ups?\b|business awards/i,
  },
  de: {
    garde: /\blauf|\bläuf|lauf\b|laufschuh|läufer|jogging|marathon|trailrun|\btrail\b|ultratrail|ultramarathon|leichtathlet|\b(5|10|21)\s?km\b|parkrun/i,
    ecarte: /\bnba\b|trail ?blazers|\b(ver|ab|um|zu|vor|aus|an|ein)lauf|lebenslauf|kreislauf|wettlauf|spielverlauf|aktie|krypto|bitcoin|marathon digital|börse|\blaufen (die|gut|schlecht|weiter|noch|auf hochtouren)|vorbereitungen laufen|laufende|läuft (weiter|gut|schlecht|noch|nicht|an|aus|bereits)|prozess|filmkritik|\bfilm\b/i,
  },
  es: {
    garde: /marat[oó]n|carrera popular|carreras? de montaña|corredor(a|es|as)? (de|popular)|running|\btrail\b|ultratrail|ultramarat|ultra trail|atletismo|\b(5|10|21)\s?k(m)?\b|zapatillas|san silvestre|\bcorrer\b|marcha atl[eé]tica/i,
    ecarte: /\bnba\b|trail ?blazers|f[uú]tbol|baloncesto|tenis|f[oó]rmula ?1|\bf1\b|motogp|elecciones|ultraderecha|ultraproces|corredor (mediterr|ferrov|atl[aá]nt)|carrera (profesional|pol[ií]tica|armament)|correr (riesgos?|el riesgo|peligro)/i,
  },
  pt: {
    garde: /marat|corrida (de rua|de montanha|de \d|popular|solid)|corredor(a|es|as)? (de|amador)|running|\btrail\b|ultratrail|ultramarat|ultra trail|atletismo|sapatilhas|\b(5|10|21)\s?km\b|são silvestre|trilha|\d+ milhas|\bcorrer\b|marcha atl[eé]tica/i,
    ecarte: /\bnba\b|trail ?blazers|\bsets?\b|v[oô]lei|futebol|f[oó]rmula ?1|\bf1\b|touros|tourada|elei[çc]|ultraliberal|ultradireita|corredor (ferrovi|de alta)|corrida (presidencial|eleitoral|armament|ao ouro|pelo t[ií]tulo)|motogp|corrida de (carros|autom[oó]veis|cavalos)|correr (riscos?|o risco|atr[aá]s)/i,
  },
};

/** Un titre venu de Google Actualités dans une autre langue que le français parle-t-il de course ? */
export const pertinentDansLaLangue = (titre: string, lang: Lang): boolean =>
  lang === "fr" || (PERTINENCE[lang].garde.test(titre) && !PERTINENCE[lang].ecarte.test(titre));

/**
 * Les promotions des autres langues (« im Angebot », « descuento », « desconto »…), écartées
 * du fil de LEUR langue seulement : le fil français garde `PROMO_FIL` tel quel. ⚠️ « deal » seul
 * aurait écarté « Kipchoge signs deal on new shoe contract » (un contrat, pas une promotion).
 */
export const PROMO_LANGUE = /im angebot|prozent g[üu]nstiger|\bdeals? of the (day|week)|\bdescuento|rebajad|\bofert(a|ón) |\bdesconto|promo[çc][ãa]o|passa(m|ram)? de \d+\s?€ para/i;
