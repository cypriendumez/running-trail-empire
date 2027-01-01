/**
 * LE COACH IA AVANCÉ — invisible, et plus puissant en Premium.
 *
 * Cyprien, 28/09/2026 : « le coach IA, c'est l'intelligence qui donne les meilleures
 * séances possibles, pas un onglet ; la personne ne doit rien voir, juste un coach plus
 * puissant selon l'abonnement ». L'onglet de conversation a donc été retiré, et l'IA
 * travaille là où elle sert : DANS les séances.
 *
 *  · Starter : le moteur (`autoPlan`) — VFC, charge, météo, objectif, douleurs,
 *    séances manquées. Déterministe, recalculé à chaque synchronisation.
 *  · Premium (et l'essai) : le même moteur, plus une RELECTURE par le modèle des séances
 *    clés à venir. Pour chacune, un conseil d'exécution personnalisé — ce que la dernière
 *    séance a montré, la dérive cardiaque, la nuit, la chaleur du jour, la douleur en
 *    cours — ajouté au « pourquoi » de la séance, dans la langue de l'athlète. Il le lit
 *    à l'accueil, dans le calendrier et dans l'e-mail, sans rien avoir à demander.
 *
 * ⚠️ L'IA N'ÉCRIT PAS LE PLAN. La séance (distance, allure, structure) reste celle du
 * moteur, testée sur 4 000 scénarios : le conseil dit COMMENT l'exécuter, jamais QUOI
 * courir. Un conseil qui contient un chiffre absent des données est REJETÉ entier
 * (`chiffresInconnus`) — pas corrigé, rejeté : un chiffre inventé ne se répare pas.
 *
 * ⚠️ LE COÛT EST BORNÉ. Le plan se republie jusqu'à ~6 fois par jour ; la relecture ne
 * repart que si les séances relues ont CHANGÉ (empreinte) et au plus `APPELS_MAX_JOUR`
 * fois par jour et par athlète. Sinon les conseils mémorisés sont réappliqués.
 */
import type { Lang } from "@/lib/i18n/base";
// La borne UNIQUE du « pourquoi » écrit (lib/coach/consignesPlan, = la coupe d'autoCoach).
import { POURQUOI_MAX } from "@/lib/coach/consignesPlan";

export type JourPlan = { date: string; type: string; title: string; detail: string; why: string };
export type Conseil = { date: string; lang: Lang; texte: string };

/** Séances relues au plus : aujourd'hui, puis les séances CLÉS de la semaine. */
export const JOURS_MAX = 4;
export const APPELS_MAX_JOUR = 3;
export const LONGUEUR_MAX = 240;
export const LONGUEUR_MIN = 25;

// `test` : le test VMA (6 min à fond) est une séance libre, sans allure ; aucun conseil ne s'y écrit (20/12/2026).
const SANS_CONSEIL = /^(repos|renfo|vélo|velo|test)$/i;
const CLE = /vma|seuil|sp[ée]cifique|sortie longue|course/i;

/**
 * Les jours à relire : aujourd'hui s'il y a de la course, puis les séances CLÉS (qualité,
 * sortie longue, course) dans l'ordre chronologique — le reste est du footing, où un
 * conseil de plus serait du bruit.
 */
export function joursARelire(week: readonly JourPlan[], from: string): JourPlan[] {
  const avenir = week.filter((d) => d.date >= from && !SANS_CONSEIL.test(d.type.trim()));
  const choisis: JourPlan[] = [];
  const aujourdhui = avenir.find((d) => d.date === from);
  if (aujourdhui) choisis.push(aujourdhui);
  for (const d of avenir) {
    if (choisis.length >= JOURS_MAX) break;
    if (d === aujourdhui || !CLE.test(`${d.type} ${d.title}`)) continue;
    choisis.push(d);
  }
  return choisis.sort((a, b) => a.date.localeCompare(b.date));
}

/** Empreinte des séances relues : si elle n'a pas bougé, les conseils mémorisés valent encore. */
export function empreinte(jours: readonly JourPlan[], lang: Lang): string {
  const s = `${lang}|${jours.map((d) => `${d.date}|${d.type}|${d.detail}`).join("¶")}`;
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

const NOM_LANGUE: Record<Lang, string> = {
  fr: "français (tutoiement)", en: "anglais", de: "allemand (« du »)", es: "espagnol (« tú »)", pt: "portugais européen (« tu »)",
};

/** Le jour de la semaine d'une date, dans la langue du conseil. */
const jourDe = (date: string, lang: Lang) => new Date(`${date}T12:00:00Z`).toLocaleDateString(lang, { weekday: "long", timeZone: "UTC" }).toLowerCase();
const SEMAINE = ["2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24", "2026-12-25", "2026-12-26", "2026-12-27"];

/**
 * « Sous 4'50/km » : plus vite, ou plus lentement ? Écrit sous une sortie facile, il faisait accélérer (22/12/2026).
 *
 * ⚠️ UNE RÈGLE, PAS UNE LISTE (24/12/2026). Énumérer les tournures puis leurs exceptions a été refusé deux fois : chaque relecture
 * en trouvait une oubliée. Après « sous », dans le même membre de phrase :
 *  · un NOM D'ALLURE (« sous ton allure habituelle », « below marathon pace », « sous 90 % de ton allure ») → écarté ;
 *  · un PREMIER NOMBRE inférieur à 16 → écarté, quelle que soit l'unité : une allure au kilomètre ou au mile s'écrit toujours ainsi ;
 *  · 16 ou plus (« 150 bpm », « 85 % », « 40:00 », « 30 min ») n'est pas une allure de course → admis.
 * Le prix est connu et accepté : « récups sous 1'30 » ou « marathon sous 3 h 30 » sont écartés. C'est un conseil perdu, pas un conseil faux.
 * Seule locution admise : « sous contrôle », qui ne borne rien.
 */
const SOUS = /(?<!\p{L})(?:sous(?!-)|dessous|under|underneath|below|beneath|sub|unter|unterm|unterhalb|debajo|bajo|abaixo|debaixo|por\s+baixo|sob)(?!\p{L}|\s+(?:contr[ôo]l|kontroll))/giu;
// Un point ne finit la phrase que devant une majuscule : « sous env. ton allure » continue. En allemand, tout nom en porte une,
// d'où les abréviations nommées (« unter ca. Renntempo »).
const FIN_DE_MEMBRE = /[,;!?]|(?<!(?<!\p{L})(?:ca|sog|ggf|evtl|bzw))\.\s+(?=\p{Lu})/u;
const NOM_ALLURE = /(?:allure|rythme|vitesse|pace|speed|ritmo|velocidade?|geschwindigkeit|(?<!\p{L})\p{L}*tempo)(?!\p{L}{2})(?!\s+(?:card|d[eo]l? cora|du c[œo]))/iu;
const ALLURE_MAX_MIN = 16;
function sousUneAllure(texte: string): boolean {
  return [...texte.matchAll(SOUS)].some((m) => {
    const suite = texte.slice(m.index + m[0].length).split(FIN_DE_MEMBRE)[0];
    return NOM_ALLURE.test(suite) || Number(suite.match(/\d+/)?.[0] ?? ALLURE_MAX_MIN) < ALLURE_MAX_MIN;
  });
}

/** La VFC citée, sigle ou mot, composés allemands compris. Sans exception pour « variabilité d'allure » : la règle ne joue que si la tendance n'est pas lisible. */
const VFC_CITEE = /(?<!\p{L})(?:vfc|hrv|hfv|vrc|rmssd|sdnn)(?!\p{L})|variabili[td]/iu;

/**
 * Le texte nomme-t-il ce jour, pluriel compris (« Thursdays ») ? En portugais, « na quinta » vaut « na quinta-feira » : le jour abrégé
 * compte aussi, sauf devant un nom qu'il numérote (« na segunda metade », « a quinta repetição ») ; « na quinta volta a correr » reste un jour.
 */
function nommeJour(texte: string, jour: string): boolean {
  const nom = jour.endsWith("-feira") ? `${jour.slice(0, -6)}s?(?!\\s+(?:metade|parte|s[ée]rie|repeti|volta(?!\\s+a\\s+\\p{L})|vez|bloco|hora|semana))` : `${jour}s?`;
  return new RegExp(`(?<!\\p{L})(?:${nom})(?!\\p{L})`, "iu").test(texte);
}

/** Pourquoi écarter un conseil qui contredit le calendrier ou le coach ; `null` s'il passe. */
export function conseilContredit(texte: string, date: string, lang: Lang, source: string): string | null {
  const sien = jourDe(date, lang);
  const autre = SEMAINE.map((d) => jourDe(d, lang)).find((j) => j !== sien && nommeJour(texte, j));
  if (autre) return `mauvais jour (${autre})`;
  if (sousUneAllure(texte)) return "« sous » une allure";
  if (/Tendance VFC[^\n]*non lisible/.test(source) && VFC_CITEE.test(texte)) return "VFC sans tendance lisible";
  return null;
}

/** L'invite. Le contexte est en français ; les conseils, dans la langue de l'athlète. */
export function inviteRelecture(e: { systeme: string; contexte: string; jours: readonly JourPlan[]; lang: Lang; aujourdhui?: string }): string {
  const seances = e.jours.map((d) => `- ${d.date} (${jourDe(d.date, e.lang)}) — ${d.title} : ${d.detail.slice(0, 300)} (pourquoi : ${d.why.slice(0, 200)})`).join("\n");
  return `${e.systeme}

TOUT CE QUE TU SAIS DE L'ATHLÈTE :
${e.contexte}

SES PROCHAINES SÉANCES, CALCULÉES PAR LE MOTEUR DU PLAN — elles sont FIXÉES :
${seances}

MISSION : pour chaque séance ci-dessus, écris UN conseil d'exécution personnalisé que l'athlète lira sous la séance.
- Il dit COMMENT réussir CETTE séance avec CES données : ce que la dernière séance ou la dernière séance de qualité a montré, la dérive cardiaque, le sommeil et la VFC, la chaleur prévue ce jour-là, une douleur en cours, une séance manquée, l'objectif proche.
- Tu ne modifies JAMAIS la séance : ni distance, ni allure, ni structure, ni intensité en plus. Tu peux dire de lever le pied, jamais d'en faire plus.
- Chiffres : UNIQUEMENT ceux qui figurent ci-dessus. Aucun autre.
- ALLURES : si tu en cites une, c'est EXACTEMENT celle écrite dans CETTE séance (elle est déjà corrigée de la chaleur). Jamais une autre allure du contexte. N'écris jamais « sous » ou « en dessous de » (« under », « below », « unter », « por debajo de », « abaixo de ») devant une allure, un chrono ou une durée : on ne sait pas si c'est plus vite ou plus lentement.
- VFC : si le contexte dit sa tendance « non lisible », n'en parle pas.
- Le « pourquoi » de chaque séance est DÉJÀ affiché juste au-dessus de ton conseil : ne le répète pas, complète-le.
- Les étiquettes du contexte (🟢🟡🟠🔴, « vert », « jaune », « feu orange », « verdict », « badge ») sont des repères INTERNES : ne les cite JAMAIS. Dis la raison en mots simples (« tu sors d'un marathon », « ta nuit a été courte »).
- Temps : ${e.aujourdhui ? `aujourd'hui, c'est le ${e.aujourdhui}. N'écris « aujourd'hui » que pour cette date ; pour les autres, le jour écrit entre parenthèses à côté de SA date, ou rien. Ne nomme jamais un autre jour de la semaine.` : "n'écris pas « aujourd'hui » : tu ne sais pas quel jour l'athlète lira."}
- 2 phrases COURTES au maximum, ${LONGUEUR_MAX} caractères AU TOTAL au maximum — la plus importante d'abord, car au-delà la fin est coupée. En ${NOM_LANGUE[e.lang]}, directement à l'athlète, sans salutation.
- S'il n'y a rien de PERSONNEL à dire pour une séance, mets "" : un conseil générique ne vaut rien.

Réponds UNIQUEMENT par ce JSON, sans texte autour :
{"conseils":[{"date":"AAAA-MM-JJ","conseil":"…"}]}`;
}

/** Normalise un texte pour comparer des chiffres : décimale en point, sans espace avant l'unité, sans accent typographique. */
const norm = (s: string) => s.toLowerCase().replace(/[’‘]/g, "'").replace(/(\d),(\d)/g, "$1.$2").replace(/(\d)\s+(?=[a-z%°'])/g, "$1");

/**
 * Les chiffres du conseil qui n'apparaissent NULLE PART dans les données. Allures
 * (« 3'47 »), et nombres suivis d'une unité (km, m, ms, bpm, %, °C, min, h, s).
 */
export function chiffresInconnus(conseil: string, source: string, seance?: string): string[] {
  const src = norm(source);
  const c = norm(conseil);
  // ⚠️ UNE ALLURE EST UNE CONSIGNE : elle doit venir de LA SÉANCE, pas du contexte. Mesuré
  // le 28/09/2026 : « vise 4'57/km » sur un footing prescrit à 5'07 — 4'57 existait bien
  // dans les données (l'allure facile AVANT correction de chaleur), donc le contrôle
  // global le laissait passer, alors qu'il contredisait la séance.
  const allures = c.match(/\d{1,2}'\d{2}/g) ?? [];
  const alluresInconnues = seance != null ? allures.filter((a) => !norm(seance).includes(a)) : [];
  // « 4:50 » est la même consigne que « 4'50 », et l'écriture courante en anglais : une allure inventée sous cette forme passait
  // (24/12/2026). Moins de 16 min : elle vient de la séance, ou le conseil est écarté, chronos en heures compris (« marathon en 3:45 »).
  // N'est retiré du texte que ce qui est jugé ici : « 38:20 min » reste lu comme une durée, plus bas.
  let reste = c;
  if (seance != null) reste = c.replace(/(?<![\d:])(\d{1,2}):(\d{2})(?!\d|:\d)/g, (ecrit, min: string, sec: string) => {
    if (Number(min) >= ALLURE_MAX_MIN) return ecrit;
    if (!new RegExp(`(?<!\\d)${min}[':]${sec}(?!\\d)`).test(norm(seance))) alluresInconnues.push(ecrit);
    return " ";
  });
  const jetons = [
    ...(seance != null ? [] : allures),
    // L'ordre des unités compte : « min » avant « m », « ms » avant « m ».
    ...(reste.match(/\d+(?:\.\d+)?(?:km|ms|min|bpm|m|%|°c|°|h|s)(?![a-z])/g) ?? []),
  ];
  // ⚠️ UN NOMBRE ENTIER, PAS UN MORCEAU DE NOMBRE (30/10/2026). `src.includes("7%")` trouvait
  // « 7 % » dans « 3,7 % » : un chiffre inventé passait dès qu'il terminait un vrai chiffre.
  const present = (j: string) => new RegExp(`(^|[^0-9.])${j.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`).test(src);
  return [...new Set([...alluresInconnues, ...jetons.filter((j) => !present(j))])];
}

/**
 * Garde les premières phrases COMPLÈTES qui tiennent dans `max`. Mesuré le 28/09/2026 : le
 * modèle rend 360 à 460 caractères malgré une consigne à 240. Couper au milieu d'une phrase
 * la rendrait fausse ; retirer des phrases entières, jamais — d'où la consigne de mettre
 * la plus importante en premier. `null` si même la première phrase est trop longue.
 */
export function raccourcir(texte: string, max = LONGUEUR_MAX): string | null {
  if (texte.length <= max) return texte;
  const phrases = texte.match(/[^.!?…]+[.!?…]+(?=\s|$)|[^.!?…]+$/g) ?? [texte];
  let out = "";
  for (const p of phrases) {
    const suite = (out ? `${out} ${p.trim()}` : p.trim());
    if (suite.length > max) break;
    out = suite;
  }
  return out.length >= LONGUEUR_MIN ? out : null;
}

/**
 * LES ÉTIQUETTES INTERNES DU CONTEXTE, que l'athlète ne doit jamais lire. Constaté le
 * 06/11/2026 : « avec ton verdict "feu orange léger" » — la règle du niveau JAUNE du
 * prompt, recopiée entre guillemets. Un conseil qui en contient une est écarté, à
 * l'écriture COMME à l'application (les conseils mémorisés ne repassent pas par le modèle).
 */
export const ETIQUETTE_INTERNE = /\bfeu (?:vert|orange|rouge)\b|\bverdict\b|[🟢🟡🟠🔴]|\b(?:green|yellow|amber|red|orange) light\b|\bampel\b|\bsem[áa]foro\b/i;

/** Les conseils du modèle, validés un par un. Tout ce qui ne passe pas est écarté. */
export function validerConseils(brut: string, jours: readonly JourPlan[], lang: Lang, source: string, motifs?: string[]): Conseil[] {
  const json = String(brut ?? "").replace(/^```(?:json)?\s*/i, "").replace(/\s*```\s*$/, "").match(/\{[\s\S]*\}/)?.[0];
  if (!json) { motifs?.push("pas de JSON"); return []; }
  let items: unknown;
  try { items = (JSON.parse(json) as { conseils?: unknown }).conseils; } catch { motifs?.push("JSON illisible"); return []; }
  if (!Array.isArray(items)) { motifs?.push("pas de liste"); return []; }
  const dates = new Set(jours.map((d) => d.date));
  const vus = new Set<string>();
  const out: Conseil[] = [];
  for (const it of items) {
    const date = String((it as { date?: unknown })?.date ?? "").slice(0, 10);
    const brutTexte = String((it as { conseil?: unknown })?.conseil ?? "").replace(/\s+/g, " ").trim();
    if (!brutTexte) continue;   // « rien de personnel à dire » : voulu, pas une erreur
    if (!dates.has(date) || vus.has(date)) { motifs?.push(`date ${date}`); continue; }
    const texte = raccourcir(brutTexte);
    if (!texte || texte.length < LONGUEUR_MIN) { motifs?.push(`longueur ${brutTexte.length}`); continue; }
    const jour = jours.find((d) => d.date === date);
    const seance = jour ? `${jour.title} ${jour.detail} ${jour.why}` : "";
    if (ETIQUETTE_INTERNE.test(texte)) { motifs?.push("étiquette interne"); continue; }
    const contredit = conseilContredit(texte, date, lang, source);
    if (contredit) { motifs?.push(contredit); continue; }
    const inconnus = chiffresInconnus(texte, source, seance);
    if (inconnus.length) { motifs?.push(`chiffres inventés ${inconnus.join(",")}`); continue; }
    vus.add(date);
    out.push({ date, lang, texte });
  }
  return out;
}

/**
 * Le « pourquoi » enrichi du conseil. Le motif du moteur passe TOUJOURS en premier : il
 * explique la décision ; le conseil dit comment l'exécuter. Le total tient dans `max`.
 */
export function composerPourquoi(base: string, conseil: string | null | undefined, max = POURQUOI_MAX): string {
  const b = String(base ?? "").trim();
  const c = String(conseil ?? "").trim();
  if (!c) return b.slice(0, max);
  const place = Math.max(0, max - c.length - 1);
  return `${b.slice(0, place)} ${c}`.trim();
}

/** État mémorisé dans `auto_coach_state.data.relecture`. */
export type EtatRelecture = { jour: string; empreinte: string; appels: number; conseils: Conseil[] };

/**
 * Les conseils MÉMORISÉS repassent le filtre à chaque réutilisation : sans cela, un conseil écrit avant qu'une règle
 * n'existe restait affiché jusqu'au lendemain (relecture du 23/12/2026). Même règle qu'à l'écriture.
 */
export function conseilsEncoreValables(conseils: readonly Conseil[], source: string): Conseil[] {
  return conseils.filter((c) => !ETIQUETTE_INTERNE.test(c.texte) && conseilContredit(c.texte, c.date, c.lang, source) == null);
}

/** Faut-il rappeler le modèle ? Non si les séances n'ont pas changé, ni au-delà du plafond du jour. */
export function decisionRelecture(prec: EtatRelecture | null | undefined, jour: string, emp: string): "reutiliser" | "relire" | "plafond" {
  if (prec && prec.empreinte === emp && prec.jour === jour) return "reutiliser";
  const appels = prec && prec.jour === jour ? prec.appels : 0;
  return appels >= APPELS_MAX_JOUR ? "plafond" : "relire";
}

/**
 * L'étiquette posée devant chaque conseil de la relecture Premium. Le conseil est collé au
 * « pourquoi » du moteur, dans UNE même chaîne : sans elle, le coureur ne pouvait pas
 * distinguer la phrase du moteur de celle du modèle (règlement IA, art. 50 ; audit
 * juridique du 30/11/2026 : les CGU disent ces textes « signalés comme rédigés par IA »).
 */
export const ETIQUETTE_IA: Record<Lang, string> = {
  fr: "Conseil rédigé par IA (Gemini, de Google) : ",
  en: "Tip written by AI (Gemini, by Google): ",
  de: "Von KI verfasster Hinweis (Gemini von Google): ",
  es: "Consejo redactado por IA (Gemini, de Google): ",
  pt: "Conselho redigido por IA (Gemini, da Google): ",
};

/**
 * Applique les conseils au plan : au « pourquoi » FRANÇAIS si l'athlète lit en français,
 * sinon à SA traduction (`i18n[lang].why`). Le français canonique d'un athlète allemand
 * n'est pas touché : c'est la version que lisent la montre et les autres modules.
 * Chaque conseil est précédé de `ETIQUETTE_IA` dans la langue du coureur.
 */
export function appliquerConseils<T extends { date: string; why: string; i18n?: Partial<Record<Lang, { why: string }>> }>(
  week: readonly T[], conseils: readonly Conseil[],
): T[] {
  const par = new Map(conseils.filter((c) => !ETIQUETTE_INTERNE.test(c.texte)).map((c) => [c.date, c]));
  // Un conseil vide reste vide : une étiquette seule ne doit jamais s'afficher.
  const etiquete = (c: Conseil) => (c.texte.trim() ? `${ETIQUETTE_IA[c.lang] ?? ETIQUETTE_IA.fr}${c.texte}` : "");
  return week.map((d) => {
    const c = par.get(d.date);
    // Un renforcement posé le même jour que la sortie ne reçoit pas le conseil de la sortie (26/12/2026).
    if (!c || SANS_CONSEIL.test(((d as { type?: string }).type ?? "").trim())) return d;
    if (c.lang === "fr") return { ...d, why: composerPourquoi(d.why, etiquete(c)) };
    const tr = d.i18n?.[c.lang];
    if (!tr) return d;   // pas de traduction de ce jour : on n'invente pas un pourquoi
    return { ...d, i18n: { ...d.i18n, [c.lang]: { ...tr, why: composerPourquoi(tr.why, etiquete(c)) } } };
  });
}
