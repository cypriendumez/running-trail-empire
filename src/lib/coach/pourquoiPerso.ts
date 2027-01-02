// ─────────────────────────────────────────────────────────────────────────────
//  LE « POURQUOI » D'UNE SÉANCE PARLE DE SA SEMAINE À LUI (01/01/2027).
//
//  ⚠️ CONSTAT (dix coureurs rejoués) : chaque séance dure portait la même phrase, mot pour mot, toutes les semaines et chez tout le
//  monde (« La séance de qualité de ton bloc, calée sur ta VMA et ton objectif. C'est elle qui te fait progresser. »), et chaque footing
//  d'une même semaine répétait le même « socle aérobie ».
//
//  LA RÈGLE : sur la semaine FINIE, la phrase GÉNÉRIQUE, et elle seule, est remplacée par la raison d'être de la séance à cette place :
//  ce que ce type d'effort apporte, la séance dure de la veille ou du lendemain, l'échéance, sa plus longue sortie récente. Uniquement
//  des faits lus dans le plan ou dans ses séances ; un fait inconnu n'est pas dit. Tout autre motif (douleur, reprise, séance
//  raccourcie, consigne du kinésithérapeute…) reste intact : il explique une décision, et il prime.
//  Rien ici ne touche au titre ni au détail, que la montre lit.
// ─────────────────────────────────────────────────────────────────────────────
import { POURQUOI_MAX } from "@/lib/coach/consignesPlan";
import type { Lang } from "@/lib/i18n/translations";
import type { AthleteContext } from "@/lib/ai/coachContext";
import type { PlanDay, PlanDayText } from "@/lib/ai/autoPlan";
import { PLAN_T } from "@/lib/ai/planI18n";
import { SEMAINE_T, type RenfoPhase } from "@/lib/coach/pourquoiReposI18n";
import { nRaw } from "@/lib/i18n/multi";
import { decaleJour, ecartJours } from "@/lib/streak/compute";

type Qualite = "VMA" | "Seuil" | "Spécifique" | "Côtes";
const QUALITES: readonly string[] = ["VMA", "Seuil", "Spécifique", "Côtes"];
const AUTRES: readonly Lang[] = ["en", "de", "es", "pt"];

type Textes = {
  /** Pas de « Spécifique » : elle se court souvent plus lentement que la course visée, ou sans chrono, parfois après elle. Sa phrase ordinaire reste. */
  qualite: Record<Exclude<Qualite, "Spécifique">, readonly [string, string]>;
  /** Le nom de la séance dans une phrase. */
  nom: Record<Qualite | "longue", string>;
  echeance: (semaines: number, course: string) => string;
  apresDure: (s: string) => string; apresLongue: string; avantDure: (s: string) => string; avantLongue: string; entre: readonly [string, string, string];
  longuePlus: (km: string, max: string) => string; longueEgale: (km: string, max: string) => string;
};

export const POURQUOI_T: Record<Lang, Textes> = {
  fr: {
    qualite: {
      VMA: ["Des efforts rapides, coupés de récupérations, pour relever ton plafond : quand il monte, toutes tes autres allures deviennent plus faciles.", "Ici, tu travailles ta vitesse maximale aérobie. Ce sont les dernières répétitions, courues aussi régulièrement que les premières, qui comptent."],
      Seuil: ["Une allure soutenue mais maîtrisée : elle repousse le moment où les jambes se mettent à brûler.", "Le seuil t'apprend à tenir un effort soutenu sans t'épuiser. Tu dois finir en te disant que tu aurais pu continuer un peu."],
      "Côtes": ["La montée fait travailler la force de tes jambes et ton souffle, avec moins de chocs qu'une séance rapide sur le plat.", "Des côtes pour gagner en puissance : cherche une foulée courte et régulière jusqu'en haut."],
    },
    nom: { VMA: "ta séance de VMA", Seuil: "ta séance au seuil", "Spécifique": "ta séance exigeante", "Côtes": "ta séance de côtes", longue: "ta sortie longue" },
    echeance: (n, c) => ` Il reste environ ${n} semaines avant ta course (${c}).`,
    apresDure: (s) => `Le lendemain de ${s}, tu cours lentement pour récupérer : c'est maintenant que ton corps assimile l'effort de la veille.`,
    apresLongue: "Le lendemain de ta sortie longue, un footing tranquille suffit. Si tes jambes sont lourdes, c'est normal : ralentis encore.",
    avantDure: (s) => `Tu cours ${s} le lendemain. Garde ce footing vraiment facile pour y arriver avec des jambes fraîches.`,
    avantLongue: "Ta sortie longue est le lendemain. Garde ce footing facile, pour ne pas entamer tes réserves.",
    entre: ["Un footing facile, sans rien chercher de plus : ce sont ces kilomètres tranquilles, semaine après semaine, qui construisent ton endurance.", "Rien à prouver aujourd'hui : tu dois pouvoir parler en courant. C'est à cette allure que ton endurance progresse sans t'user.", "Cours à l'aise, sans regarder le chrono. Si tu hésites entre deux allures, prends la plus lente."],
    longuePlus: (km, max) => `Ta plus longue sortie des 30 derniers jours faisait ${max} km ; celle-ci en fait ${km}. Un petit pas de plus, à allure facile du début à la fin.`,
    longueEgale: (km, max) => `${km} km, dans la limite de ce que tu as déjà couru ces 30 derniers jours (${max} km). Le but est de durer, pas d'aller vite : si tu finis épuisé, c'était trop rapide.`,
  },
  en: {
    qualite: {
      VMA: ["Fast efforts, separated by recoveries, to raise your ceiling: when it goes up, all your other paces become easier.", "Here you work on your maximal aerobic speed. What counts is running the last repetitions as evenly as the first ones."],
      Seuil: ["A sustained but controlled pace: it pushes back the moment your legs start to burn.", "Threshold work teaches you to hold a sustained effort without wearing yourself out. You should finish feeling you could have kept going a little longer."],
      "Côtes": ["Climbing works your leg strength and your breathing, with less impact than a fast session on the flat.", "Hills to build power: look for a short, even stride all the way up."],
    },
    nom: { VMA: "your VO2max session", Seuil: "your threshold session", "Spécifique": "your demanding session", "Côtes": "your hill session", longue: "your long run" },
    echeance: (n, c) => ` About ${n} weeks to go before your race (${c}).`,
    apresDure: (s) => `The day after ${s}, you run slowly to recover: this is when your body absorbs the effort.`,
    apresLongue: "The day after your long run, a quiet easy run is enough. If your legs feel heavy, that is normal: slow down further.",
    avantDure: (s) => `The next day is ${s}. Keep this run really easy so that you get there with fresh legs.`,
    avantLongue: "Your long run comes the next day. Keep this run easy so you don't dig into your reserves.",
    entre: ["An easy run, with nothing more to chase: these quiet kilometres, week after week, are what build your endurance.", "Nothing to prove today: you should be able to talk while running. At this pace your endurance grows without wearing you down.", "Run relaxed and forget the clock. If you hesitate between two paces, take the slower one."],
    longuePlus: (km, max) => `Your longest run of the last 30 days was ${max} km; this one is ${km}. One small step further, at an easy pace from start to finish.`,
    longueEgale: (km, max) => `${km} km, within what you have already run over the last 30 days (${max} km). The aim is to last, not to go fast: if you finish exhausted, it was too quick.`,
  },
  de: {
    qualite: {
      VMA: ["Schnelle Belastungen mit Erholungspausen, um deine Obergrenze anzuheben: Steigt sie, werden alle anderen Tempi leichter.", "Hier arbeitest du an deiner maximalen aeroben Geschwindigkeit. Entscheidend ist, die letzten Wiederholungen so gleichmäßig zu laufen wie die ersten."],
      Seuil: ["Ein zügiges, aber kontrolliertes Tempo: Es schiebt den Moment hinaus, in dem die Beine anfangen zu brennen.", "Schwellentraining lehrt dich, eine zügige Belastung zu halten, ohne dich zu verausgaben. Am Ende solltest du das Gefühl haben, dass noch etwas mehr gegangen wäre."],
      "Côtes": ["Bergauf trainierst du Beinkraft und Atmung, mit weniger Stößen als bei einer schnellen Einheit in der Ebene.", "Anstiege für mehr Kraft: Suche einen kurzen, gleichmäßigen Schritt bis oben."],
    },
    nom: { VMA: "deine VO2max-Einheit", Seuil: "deine Schwelleneinheit", "Spécifique": "deine fordernde Einheit", "Côtes": "deine Bergeinheit", longue: "dein langer Lauf" },
    echeance: (n, c) => ` Noch etwa ${n} Wochen bis zu deinem Wettkampf (${c}).`,
    apresDure: (s) => `Am Vortag stand ${s} an, jetzt läufst du langsam, um dich zu erholen: So verarbeitet dein Körper die Belastung.`,
    apresLongue: "Am Tag nach deinem langen Lauf reicht ein ruhiger Dauerlauf. Schwere Beine sind normal: Lauf dann noch langsamer.",
    avantDure: (s) => `Am nächsten Tag steht ${s} an. Halte diesen Lauf wirklich locker, damit du mit frischen Beinen startest.`,
    avantLongue: "Am nächsten Tag steht dein langer Lauf an. Halte diesen Lauf locker, um deine Reserven zu schonen.",
    entre: ["Ein lockerer Lauf, mehr musst du nicht suchen: Diese ruhigen Kilometer bauen Woche für Woche deine Ausdauer auf.", "Heute musst du nichts beweisen: Du solltest dich beim Laufen unterhalten können. In diesem Tempo wächst deine Ausdauer, ohne dich zu verschleißen.", "Lauf entspannt und vergiss die Uhr. Wenn du zwischen zwei Tempi schwankst, nimm das langsamere."],
    longuePlus: (km, max) => `Dein längster Lauf der letzten 30 Tage war ${max} km lang, dieser hat ${km} km. Ein kleiner Schritt mehr, von Anfang bis Ende locker.`,
    longueEgale: (km, max) => `${km} km, im Rahmen dessen, was du in den letzten 30 Tagen schon gelaufen bist (${max} km). Es geht ums Durchhalten, nicht um Tempo: Bist du am Ende erschöpft, war es zu schnell.`,
  },
  es: {
    qualite: {
      VMA: ["Esfuerzos rápidos, separados por recuperaciones, para subir tu techo: cuando sube, todos tus demás ritmos se vuelven más fáciles.", "Aquí trabajas tu velocidad aeróbica máxima. Lo que cuenta es correr las últimas repeticiones con la misma regularidad que las primeras."],
      Seuil: ["Un ritmo sostenido pero controlado: retrasa el momento en que las piernas empiezan a arder.", "El umbral te enseña a mantener un esfuerzo sostenido sin agotarte. Debes terminar pensando que podrías haber seguido un poco más."],
      "Côtes": ["La subida trabaja la fuerza de tus piernas y tu respiración, con menos impacto que una sesión rápida en llano.", "Cuestas para ganar potencia: busca una zancada corta y regular hasta arriba."],
    },
    nom: { VMA: "tu sesión de VAM", Seuil: "tu sesión de umbral", "Spécifique": "tu sesión exigente", "Côtes": "tu sesión de cuestas", longue: "tu tirada larga" },
    echeance: (n, c) => ` Quedan unas ${n} semanas para tu carrera (${c}).`,
    apresDure: (s) => `Al día siguiente de ${s}, corres despacio para recuperar: es ahí cuando tu cuerpo asimila el esfuerzo.`,
    apresLongue: "Al día siguiente de tu tirada larga basta con un rodaje tranquilo. Si sientes las piernas pesadas, es normal: ve aún más despacio.",
    avantDure: (s) => `Al día siguiente toca ${s}. Haz este rodaje realmente fácil para llegar con las piernas frescas.`,
    avantLongue: "Al día siguiente toca tu tirada larga. Haz este rodaje fácil para no gastar tus reservas.",
    entre: ["Un rodaje fácil, sin buscar nada más: son estos kilómetros tranquilos, semana tras semana, los que construyen tu resistencia.", "Hoy no hay nada que demostrar: debes poder hablar mientras corres. A este ritmo tu resistencia mejora sin desgastarte.", "Corre a gusto, sin mirar el crono. Si dudas entre dos ritmos, elige el más lento."],
    longuePlus: (km, max) => `Tu salida más larga de los últimos 30 días fue de ${max} km; esta es de ${km}. Un pequeño paso más, a ritmo fácil de principio a fin.`,
    longueEgale: (km, max) => `${km} km, dentro de lo que ya has corrido en los últimos 30 días (${max} km). Se trata de durar, no de ir rápido: si acabas agotado, fue demasiado rápido.`,
  },
  pt: {
    qualite: {
      VMA: ["Esforços rápidos, separados por recuperações, para subir o teu teto: quando ele sobe, todos os teus outros ritmos ficam mais fáceis.", "Aqui trabalhas a tua velocidade aeróbia máxima. O que conta é correr as últimas repetições com a mesma regularidade das primeiras."],
      Seuil: ["Um ritmo sustentado mas controlado: adia o momento em que as pernas começam a arder.", "O limiar ensina-te a manter um esforço sustentado sem te esgotares. Deves acabar a pensar que podias ter continuado mais um pouco."],
      "Côtes": ["A subida trabalha a força das tuas pernas e a respiração, com menos impacto do que uma sessão rápida em plano.", "Subidas para ganhar potência: procura uma passada curta e regular até ao cimo."],
    },
    nom: { VMA: "a tua sessão de VAM", Seuil: "a tua sessão de limiar", "Spécifique": "a tua sessão exigente", "Côtes": "a tua sessão de subidas", longue: "a tua corrida longa" },
    echeance: (n, c) => ` Faltam cerca de ${n} semanas para a tua prova (${c}).`,
    apresDure: (s) => `No dia seguinte à ${s.replace(/^a /, "")}, corres devagar para recuperar: é assim que o teu corpo assimila o esforço.`,
    apresLongue: "No dia seguinte à tua corrida longa, basta uma corrida tranquila. Se sentires as pernas pesadas, é normal: abranda ainda mais.",
    avantDure: (s) => `No dia seguinte tens ${s}. Mantém esta corrida mesmo fácil para chegares com as pernas frescas.`,
    avantLongue: "No dia seguinte tens a tua corrida longa. Mantém esta corrida fácil para não gastares as tuas reservas.",
    entre: ["Uma corrida fácil, sem procurar mais nada: são estes quilómetros tranquilos, semana após semana, que constroem a tua resistência.", "Hoje não há nada a provar: deves conseguir falar enquanto corres. A este ritmo, a tua resistência cresce sem te desgastar.", "Corre à vontade, sem olhar para o cronómetro. Se hesitares entre dois ritmos, escolhe o mais lento."],
    longuePlus: (km, max) => `A tua corrida mais longa dos últimos 30 dias foi de ${max} km; esta tem ${km}. Um pequeno passo a mais, a ritmo fácil do princípio ao fim.`,
    longueEgale: (km, max) => `${km} km, dentro do que já correste nos últimos 30 dias (${max} km). O objetivo é durar, não ir depressa: se acabares esgotado, foi rápido demais.`,
  },
};

const kmDe = (d: PlanDay) => { const t = (d.tags ?? []).find((x) => /^[\d,.]+ km$/.test(x)); return t ? Number(t.replace(",", ".").replace(" km", "")) : null; };
const SANS_PHRASE = /→ Corps : (Effort de course|Allure marathon) : \d+×\d+ min à l'effort|→ Corps : Côtes \+ descente/;
const estCotes = (d: PlanDay) => d.type === "Côtes" || /→ Corps : Côtes /.test(d.detail);
/** La phase d'un renforcement ordinaire, lue dans sa consigne ; `null` pour les autres (douleur) : leur phrase reste. */
const phaseRenfo = (detail: string): RenfoPhase | null => (/, FONDATIONS :/.test(detail) ? "base" : /, DÉVELOPPEMENT :/.test(detail) ? "developpement" : /, FORCE UTILE À LA COURSE :/.test(detail) ? "specifique"
  : /, ENTRETIEN seulement :/.test(detail) ? "affutage" : /, version LÉGÈRE :/.test(detail) ? "leger" : /, POUR COMMENCER :/.test(detail) ? "debut" : /, (SANS SAUT|RÉCUPÉRATION) :/.test(detail) ? "sansSaut" : null);
/** Le numéro de la semaine, pour que deux semaines de suite ne lisent pas la même phrase. */
const semaineDe = (date: string) => Math.floor((Date.parse(`${date}T12:00:00Z`) / 86400000 - 4) / 7);

/**
 * Lu une semaine sur deux, et un jour de la semaine après l'autre : jamais d'après la place dans le plan. ⚠️ Le plan se refait chaque matin,
 * le footing du jour y est donc toujours le premier : numérotées par rang, toutes ses phrases retombaient sur la même (relecture, 02/01/2027).
 */
const jourDeSemaine = (date: string) => (new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7;

/** La séance dure ou longue courue la veille de `des`. Une VMA a pu être des côtes : seul le seuil se nomme, le reste est « exigeant ». */
export function courueHier(ctx: Pick<AthleteContext, "longuesCourues" | "duresCourues">, des: string): string | null {
  const veille = decaleJour(des, -1), dure = ctx.duresCourues?.find((d) => d.date === veille)?.type;
  return dure ? (dure === "Seuil" ? dure : "Spécifique") : ctx.longuesCourues?.includes(veille) ? "Sortie longue" : null;
}

/**
 * @param hier  type de la séance dure ou longue courue la veille de `des`, que le plan ne porte plus (`null` : inconnu, on n'en dit rien)
 * @param des   premier jour publié. Un jour d'avant reste figé au calendrier : ce que le plan rebâti y pose n'est pas ce que le coureur lit.
 */
export function pourquoiPersonnels(ctx: AthleteContext, plan: readonly PlanDay[], hier: string | null = null, des: string | null = null): PlanDay[] {
  // À la sensation, l'allure et la vitesse ne se citent pas : ces coureurs gardent leur phrase à eux. Sous consignes du kiné ou en attente d'un avis médical, rien non plus.
  if (ctx.pilotageSensation || ctx.consignes || ctx.aptitude?.attente) return [...plan];
  const parJour = new Map<string, string>();
  const note = (date: string, type: string) => { if (QUALITES.includes(type) || (type === "Sortie longue" && !QUALITES.includes(parJour.get(date) ?? ""))) parJour.set(date, type); };
  for (const d of plan) if (!des || d.date >= des) note(d.date, estCotes(d) ? "Côtes" : d.type);
  if (hier && plan.length) { const v = decaleJour(des ?? plan[0].date, -1); if (!parJour.has(v)) note(v, hier); }
  const o = ctx.objective, max = Math.round((ctx.plusLongue30Km ?? 0) * 10) / 10; // Comparé comme il s'affiche : 13,97 km se lisaient « 14 km ; celle-ci en fait 14 ».
  let echeanceDite = false;
  // Avec une douleur, la séance d'à côté change du jour au lendemain : on ne l'annonce pas (relecture, 02/01/2027).
  const mal = !!ctx.douleursActives?.length;
  return plan.map((d) => {
    const s = semaineDe(d.date), wd = jourDeSemaine(d.date);
    if (des && d.date < des) return d;
    let generique: (l: Lang, why: string) => string | null, neuf: (l: Lang) => string;
    const remplace = (l: Lang, t: PlanDayText): PlanDayText => { const g = generique(l, t.why); if (!g) return t; const why = t.why.replace(g, () => neuf(l));
      // Un conseil Premium a pu remplir la place : une phrase plus longue le ferait couper à l'écriture, l'ordinaire reste.
      return why.length <= POURQUOI_MAX ? { ...t, why } : t; };
    const rendre = (): PlanDay => { const fr = remplace("fr", d);
      return { ...d, why: fr.why, i18n: d.i18n ? { ...d.i18n, ...Object.fromEntries(AUTRES.flatMap((l) => { const t = d.i18n?.[l]; return t ? [[l, remplace(l, t as PlanDayText)]] : []; })) } : d.i18n }; };
    const voisin = (n: number) => parJour.get(decaleJour(d.date, n));
    if (d.type === "Renfo") {
      const phase = phaseRenfo(d.detail); if (!phase || d.detail.includes(PLAN_T.fr.renfoDouleur)) return d;
      generique = (l, why) => (why.includes(PLAN_T[l].renfoWhy) ? PLAN_T[l].renfoWhy : null);
      neuf = (l) => SEMAINE_T[l].renfo[phase][(s + (wd >= 3 ? 1 : 0)) % 2]; // Deux renforcements, en début puis en fin de semaine : deux phrases.
      return rendre();
    }
    if (d.type === "Repos") {
      // Un repos qui a sa raison (absence, reprise, course, jour bloqué) la garde.
      // Une semaine sur deux, la phrase ne parle pas de la séance voisine : à semaine stable, il relirait la même chaque fois.
      const avant = s % 2 || mal ? undefined : voisin(-1), apres = s % 2 || mal ? undefined : voisin(1);
      generique = (l, why) => [PLAN_T[l].reposIndispoWhy, PLAN_T[l].reposCompletWhy, PLAN_T[l].reposFinalWhy].find((g) => why.includes(g)) ?? null;
      neuf = (l) => { const T = SEMAINE_T[l]; return avant === "Sortie longue" ? T.apresLongue : avant ? T.apresDure : apres === "Sortie longue" ? T.avantLongue : apres ? T.avantDure : T.simple[(wd + s) % 3]; };
      return rendre();
    }
    // Un jour à deux séances garde ses textes : ils s'expliquent l'un par l'autre.
    if (d.moment) return d;
    if (QUALITES.includes(d.type)) {
      // Une séance à l'effort n'a pas d'allure à répéter, et des côtes qui travaillent la descente ne ménagent pas les jambes : phrase ordinaire.
      if (SANS_PHRASE.test(d.detail)) return d;
      if (d.type === "Spécifique" && !estCotes(d)) return d; // Voir `qualite`.
      // Les côtes se rangent sous « VMA » : c'est leur contenu qui les nomme.
      const q = (estCotes(d) ? "Côtes" : d.type) as Exclude<Qualite, "Spécifique">, semaines = o?.raceDate ? Math.round(ecartJours(d.date, o.raceDate) / 7) : 0;
      const dire = !echeanceDite && semaines >= 2 && semaines <= 20 && !!o?.race;
      if (dire && d.why.includes(PLAN_T.fr.qualiteWhy)) echeanceDite = true;
      generique = (l, why) => (why.includes(PLAN_T[l].qualiteWhy) ? PLAN_T[l].qualiteWhy : null);
      neuf = (l) => POURQUOI_T[l].qualite[q][(s + Math.floor(wd / 2)) % 2] + (dire ? POURQUOI_T[l].echeance(semaines, o!.race.slice(0, 60)) : "");
    } else if (d.type === "Sortie longue") {
      const km = kmDe(d);
      if (d.why.includes(PLAN_T.fr.longPasDeSaut)) return d; // Elle parle déjà de sa plus longue sortie des 30 jours.
      // Nettement plus courte que d'habitude (affûtage, semaine allégée) : « dans la limite de » la ferait passer pour un maximum.
      // Plus qu'un petit pas au-dessus de ce qu'on a vu (des kilomètres déclarés, pas encore courus) : la phrase serait fausse, l'ordinaire reste.
      if (mal) return d; // « Un petit pas de plus » ne se dit pas avec une gêne.
      if (km == null || !(max > 0) || km > max * 1.1 || km < max * 0.85) return d;
      generique = (l, why) => (why.includes(PLAN_T[l].longWhy(nRaw(km, l))) ? PLAN_T[l].longWhy(nRaw(km, l)) : null);
      neuf = (l) => km <= max && s % 2 ? SEMAINE_T[l].longueTenue(nRaw(km, l)) : (km > max ? POURQUOI_T[l].longuePlus : POURQUOI_T[l].longueEgale)(nRaw(km, l), nRaw(max, l));
    } else if (d.type === "Endurance") {
      // Un footing qui finit plus vite ou en lignes droites : « ralentis encore » contredirait sa consigne, il a sa phrase à lui.
      const vif = d.detail.includes(PLAN_T.fr.footingProgressif.trim()) ? "progressif" : d.detail.includes(PLAN_T.fr.lignesDroites.trim()) ? "lignes" : null;
      const avant = s % 2 ? undefined : voisin(-1), apres = s % 2 ? undefined : voisin(1);
      const dur = (t?: string): t is Qualite => !!t && QUALITES.includes(t);
      // Un jour sur quatre garde la phrase qui donne le volume de la semaine.
      const seul = !vif && !voisin(-1) && !voisin(1), tour = (wd + s) % 4; if (seul && !tour) return d;
      if (mal && !vif && !seul) return d; // Ni « jambes lourdes, c'est normal », ni la séance du lendemain, avec une douleur.
      // L'avertissement sur l'intensité (« ralentis ») n'est pas générique : il reste sous chaque footing (relecture, 02/01/2027).
      // La phrase générique porte le volume de la semaine, qu'on ne recalcule pas : on la reconnaît à son début et à sa fin.
      generique = (l, why) => { const [a, z] = PLAN_T[l].enduranceWhy("§").split("§"), sans = PLAN_T[l].enduranceWhy(null), i = why.indexOf(a), j = i < 0 ? -1 : why.indexOf(z, i); return j >= 0 ? why.slice(i, j + z.length) : why.includes(sans) ? sans : null; };
      neuf = (l) => { const T = POURQUOI_T[l]; return vif ? SEMAINE_T[l][vif] : dur(avant) ? T.apresDure(T.nom[avant]) : avant === "Sortie longue" ? T.apresLongue : dur(apres) ? T.avantDure(T.nom[apres]) : apres === "Sortie longue" ? T.avantLongue : T.entre[(seul ? tour - 1 : wd) % 3]; };
    } else return d;
    return rendre();
  });
}
