// ─────────────────────────────────────────────────────────────────────────────
//  LES ALERTES DU COACH SUR LE TÉLÉPHONE (Premium et essai, 21/12/2026)
//
//  Deux notifications, envoyées par la porte unique `envoyerPush` :
//   1. « Ta séance du jour a changé » : quand un passage AUTOMATIQUE (nuit arrivée, séance
//      nouvelle) change la séance d'aujourd'hui, et que le coureur n'a pas encore couru.
//   2. « Ton entraînement mérite un coup d'œil » : quand la charge monte trop vite (ratio
//      aigu:chronique > 1,5, hors reprise après un arrêt, ou monotonie > 2,2, le même `loadRisk`
//      que le bandeau du tableau de bord), au plus une fois par semaine.
//
//  ⚠️ MÊME ACCORD QUE L'E-MAIL : `profiles.notif_coach` (interrupteur « Conseils du coach IA »).
//  ⚠️ PAS LA NUIT : rien entre 21 h et 7 h, à l'heure DU COUREUR (lib/time/fuseauCoureur). Une séance
//     changée pendant ces heures est gardée (`seanceEnAttente`) et annoncée au premier passage après
//     7 h, si elle est toujours changée et pas encore courue (`envoyerSeanceEnAttente`).
//  ⚠️ AUCUNE DONNÉE DE SANTÉ DANS LE TEXTE : Apple lit le texte des notifications de l'appli, et la
//     politique de confidentialité promet « ta prochaine séance, et ton prénom », jamais de donnée de
//     santé. On n'écrit donc ni la nuit, ni la VFC, ni le ratio : le tableau de bord explique. Et la
//     séance se nomme par son TYPE (`lib/notify/nomNeutre`), jamais par son titre.
//  ⚠️ JAMAIS DEUX FOIS LA MÊME : l'état du coach garde le jour de la dernière séance annoncée (une par
//     jour au plus) et celui de la dernière alerte de charge ; une notification tentée est notée, qu'un
//     appareil l'ait reçue ou non.
// ─────────────────────────────────────────────────────────────────────────────
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Lang } from "@/lib/i18n/base";
import { JOURS_LUS_CHARGE, loadRisk } from "@/lib/running/fitness";
import { decaleJour, ecartJours } from "@/lib/streak/compute";
import { aujourdhui, FUSEAU_DEFAUT, fuseauOuDefaut } from "@/lib/time/fuseau";
import { journaliserEchecUneFois, causeStable } from "@/lib/journal/echecServeur";
import type { ChargePush } from "@/lib/push/envoyer";
import { nomsNeutres } from "@/lib/notify/nomNeutre";
import { recalageDeLaNuit, type RecalageNuit } from "./planDuMatin";

/** Rien n'est envoyé avant 7 h ni à partir de 21 h. */
export const HEURE_DEBUT = 7;
export const HEURE_FIN = 21;
/** Une alerte de charge au plus tous les 7 jours. */
export const JOURS_ENTRE_ALERTES_CHARGE = 7;

export type MarquesAlertes = {
  /** La dernière séance du jour annoncée : la même ne repart pas. */
  seancePrevenue?: { jour: string; apres: string };
  /** Le jour de la dernière alerte de charge. */
  chargeAlerteLe?: string;
  /** Une séance changée pendant les heures calmes, à annoncer après 7 h : ce qu'elle ÉTAIT avant. */
  seanceEnAttente?: { jour: string; avant: string };
};

const LANGUES: readonly Lang[] = ["fr", "en", "de", "es", "pt"];
const langueDe = (v: unknown): Lang => (LANGUES as readonly string[]).includes(String(v)) ? (String(v) as Lang) : "fr";

export const TEXTES_ALERTES: Record<Lang, { seanceTitre: string; seanceCorps: string; chargeTitre: string; chargeCorps: string }> = {
  fr: { seanceTitre: "Ta séance du jour a changé", seanceCorps: "Au programme maintenant : {titre}.", chargeTitre: "Un conseil de ton coach", chargeCorps: "Ton entraînement de ces derniers jours mérite un coup d'œil. Ouvre Pacevo pour voir pourquoi." },
  en: { seanceTitre: "Today’s session has changed", seanceCorps: "Now on the plan: {titre}.", chargeTitre: "A tip from your coach", chargeCorps: "Your training over the last few days deserves a look. Open Pacevo to see why." },
  de: { seanceTitre: "Deine heutige Einheit hat sich geändert", seanceCorps: "Jetzt auf dem Plan: {titre}.", chargeTitre: "Ein Tipp von deinem Coach", chargeCorps: "Dein Training der letzten Tage verdient einen Blick. Öffne Pacevo, um zu sehen, warum." },
  es: { seanceTitre: "Tu sesión de hoy ha cambiado", seanceCorps: "Ahora en el plan: {titre}.", chargeTitre: "Un consejo de tu entrenador", chargeCorps: "Tu entrenamiento de los últimos días merece un vistazo. Abre Pacevo para ver por qué." },
  pt: { seanceTitre: "O teu treino de hoje mudou", seanceCorps: "Agora no plano: {titre}.", chargeTitre: "Um conselho do teu treinador", chargeCorps: "O teu treino dos últimos dias merece uma vista de olhos. Abre o Pacevo para veres porquê." },
};

/** L'heure (0-23) dans le fuseau donné (Paris par défaut) : les fonctions serveur ne tournent pas dans le fuseau des coureurs. */
export function heureDe(maintenant: Date, tz: string = FUSEAU_DEFAUT): number {
  const h = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hourCycle: "h23", timeZone: tz }).format(maintenant));
  return Number.isFinite(h) ? h : 0;
}
export const heureCalme = (maintenant: Date, tz: string = FUSEAU_DEFAUT) => { const h = heureDe(maintenant, tz); return h < HEURE_DEBUT || h >= HEURE_FIN; };

/** La séance du jour est à annoncer : elle a changé, il y en avait une, pas encore courue, et aucune
 *  séance n'a déjà été annoncée CE JOUR-LÀ (une par jour au plus : A → B → A ne sonne pas trois fois). */
export function seanceAAnnoncer(change: RecalageNuit | null, deja: MarquesAlertes["seancePrevenue"], couruAujourdhui: boolean): boolean {
  if (!change?.change || !change.avant || !change.apres || couruAujourdhui) return false;
  return deja?.jour !== change.jour;
}

/** L'alerte de charge part : charge à risque (avec assez d'historique), pas déjà envoyée cette semaine. */
export function chargeAAlerter(risque: { deload: boolean; base?: boolean }, derniere: string | undefined, jour: string): boolean {
  if (!risque.deload || risque.base === false) return false;
  return !derniere || ecartJours(derniere, jour) >= JOURS_ENTRE_ALERTES_CHARGE;
}

/** Les marques de l'état précédent, à recopier quand ce passage n'envoie rien (l'état est réécrit en entier). */
export function marquesDe(etat: unknown): MarquesAlertes {
  const e = (etat ?? {}) as MarquesAlertes;
  return {
    ...(e.seancePrevenue && typeof e.seancePrevenue.jour === "string" ? { seancePrevenue: e.seancePrevenue } : {}),
    ...(typeof e.chargeAlerteLe === "string" ? { chargeAlerteLe: e.chargeAlerteLe } : {}),
    ...(typeof e.seanceEnAttente?.jour === "string" && typeof e.seanceEnAttente.avant === "string" ? { seanceEnAttente: e.seanceEnAttente } : {}),
  };
}

type Envoyer = (userId: string, charge: ChargePush) => Promise<{ envoyes: number; morts: number }>;

const ENVOI_REEL: Envoyer = async (u, c) => (await import("@/lib/push/envoyer")).envoyerPush(u, c);
/** L'envoi ne se retente pas (une marque retirée évite le doublon), mais son échec se dit. */
const rate = (admin: SupabaseClient, userId: string) => async (e: unknown) => {
  await journaliserEchecUneFois(admin, { source: "alertes-coach", userId, message: `Notification non envoyée : ${causeStable(e)}` });
  return null;
};
const adresse = (appUrl?: string) => `${(appUrl ?? process.env.NEXT_PUBLIC_APP_URL ?? "https://pacevo.fr").replace(/\/+$/, "")}/dashboard`;

/**
 * Décide et envoie les deux alertes ; renvoie les marques à garder dans l'état du coach (celles
 * d'avant, mises à jour). Jamais d'exception, jamais muet : une lecture ratée va au journal et
 * n'envoie rien.
 */
export async function alertesDuCoach(
  admin: SupabaseClient,
  opts: {
    userId: string; jour: string; maintenant?: Date;
    /** Le fuseau du coureur (`fuseauDuCoureur`) ; Paris s'il est inconnu. */
    fuseau?: string;
    /** La séance du jour avant et après ce passage (`recalageDeLaNuit`), ou null. */
    changeDuJour: RecalageNuit | null;
    /** Le ou les types canoniques des séances du jour : la notification ne nomme QUE le type. */
    typesDuJour?: readonly (string | null | undefined)[];
    etatAvant: unknown;
    appUrl?: string;
    envoyer?: Envoyer;
  },
): Promise<MarquesAlertes> {
  const avant = marquesDe(opts.etatAvant);
  const marques: MarquesAlertes = { ...avant };
  // Ce que le coureur a lu en dernier : si un changement attend déjà depuis cette nuit, on compare à
  // la séance d'AVANT la nuit (A → B → A ne s'annonce pas). Celle d'un autre jour ne dit plus rien.
  const attente = avant.seanceEnAttente?.jour === opts.jour ? avant.seanceEnAttente : undefined;
  const c = opts.changeDuJour;
  const change: RecalageNuit | null = c && attente ? { ...c, avant: attente.avant, change: attente.avant !== c.apres } : c;
  // Gardé tant que ce passage n'a pas pu conclure : heures calmes, lecture en panne, plan précédent illisible.
  delete marques.seanceEnAttente;
  if (change ? seanceAAnnoncer(change, avant.seancePrevenue, false) : attente) {
    marques.seanceEnAttente = attente ?? { jour: opts.jour, avant: change!.avant! };
  }
  if (heureCalme(opts.maintenant ?? new Date(), opts.fuseau)) return marques;

  const { data: prof, error: eProf } = await admin.from("profiles").select("notif_coach, preferred_language").eq("id", opts.userId).maybeSingle();
  if (eProf) {
    await journaliserEchecUneFois(admin, { source: "alertes-coach", userId: opts.userId, message: `Profil illisible, alertes du coach remises : ${eProf.code ?? "?"} ${causeStable(eProf)}` });
    return marques;
  }
  const p = prof as { notif_coach?: boolean | null; preferred_language?: string | null } | null;
  if (!p?.notif_coach) { delete marques.seanceEnAttente; return marques; }

  // La fenêtre de `loadRisk` (28 jours, plus de quoi voir un arrêt juste avant), et la séance déjà courue aujourd'hui. Tous sports : un tour de vélo fatigue aussi.
  const { data: seances, error: eSeances } = await admin.from("workouts").select("date, tss, type, duration_seconds")
    .eq("user_id", opts.userId).gte("date", decaleJour(opts.jour, -JOURS_LUS_CHARGE)).order("date", { ascending: false }).limit(500);
  if (eSeances) {
    await journaliserEchecUneFois(admin, { source: "alertes-coach", userId: opts.userId, message: `Séances illisibles, alertes du coach remises : ${eSeances.code ?? "?"} ${causeStable(eSeances)}` });
    return marques;
  }
  const liste = (seances ?? []) as { date: string; tss?: number | null; type?: string | null; duration_seconds?: number | null }[];
  const couru = liste.some((s) => String(s.date).slice(0, 10) === opts.jour);
  const lang = langueDe(p.preferred_language);
  const textes = TEXTES_ALERTES[lang];
  const envoyer = opts.envoyer ?? ENVOI_REEL;
  const url = adresse(opts.appUrl);

  if (change) delete marques.seanceEnAttente;
  if (change && seanceAAnnoncer(change, avant.seancePrevenue, couru)) {
    const titre = nomsNeutres(opts.typesDuJour ?? [], lang);
    // Marquée AVANT l'envoi : une exception après coup ne doit pas la faire renvoyer.
    marques.seancePrevenue = { jour: change.jour, apres: change.apres! };
    await envoyer(opts.userId, { title: textes.seanceTitre, body: textes.seanceCorps.replace("{titre}", titre), url, tag: "seance-changee" }).catch(rate(admin, opts.userId));
  }

  if (chargeAAlerter(loadRisk(liste, opts.jour), avant.chargeAlerteLe, opts.jour)) {
    marques.chargeAlerteLe = opts.jour;
    await envoyer(opts.userId, { title: textes.chargeTitre, body: textes.chargeCorps, url, tag: "charge" }).catch(rate(admin, opts.userId));
  }
  return marques;
}

/**
 * LA SÉANCE CHANGÉE PENDANT LES HEURES CALMES, annoncée au premier passage après 7 h (21/12/2026).
 * Avant, elle était simplement perdue : une nuit arrivée à 6 h 30 changeait la séance sans un mot.
 *
 * Tout est RELU au moment d'envoyer : la séance écrite en base aujourd'hui (le coureur a pu la changer
 * entre-temps), et s'il a déjà couru. ⚠️ La marque est retirée AVANT l'envoi, par une écriture qui
 * n'aboutit que si l'état n'a pas bougé : deux passages simultanés n'envoient pas deux fois.
 */
export async function envoyerSeanceEnAttente(
  admin: SupabaseClient,
  opts: { userId: string; ligneId: string; etat: unknown; maintenant?: Date; appUrl?: string; envoyer?: Envoyer },
): Promise<boolean> {
  const etat = (opts.etat ?? {}) as Record<string, unknown> & { at?: string; premium?: unknown; fuseau?: unknown };
  const { seanceEnAttente: attente, seancePrevenue } = marquesDe(etat);
  const maintenant = opts.maintenant ?? new Date();
  const tz = fuseauOuDefaut(etat.fuseau);
  if (!attente || etat.premium !== true || !etat.at || attente.jour !== aujourdhui(tz, maintenant) || heureCalme(maintenant, tz)) return false;

  const [prof, courues, prevues] = await Promise.all([
    admin.from("profiles").select("notif_coach, preferred_language").eq("id", opts.userId).maybeSingle(),
    admin.from("workouts").select("id").eq("user_id", opts.userId).eq("date", attente.jour).limit(1),
    admin.from("notifications").select("title, data").eq("user_id", opts.userId).eq("type", "coach_session").eq("data->>date", attente.jour),
  ]);
  const e = prof.error ?? courues.error ?? prevues.error;
  if (e) {
    await journaliserEchecUneFois(admin, { source: "alertes-coach", userId: opts.userId, message: `Séance changée cette nuit non annoncée, lecture en panne : ${e.code ?? "?"} ${causeStable(e)}` });
    return false;
  }
  const p = prof.data as { notif_coach?: boolean | null; preferred_language?: string | null } | null;
  const lang = langueDe(p?.preferred_language);
  const lignes = (prevues.data ?? []) as { title?: string | null; data?: { sessionType?: string | null } | null }[];
  const change = recalageDeLaNuit(attente.jour, [{ date: attente.jour, title: attente.avant }], lignes.map((l) => ({ date: attente.jour, title: String(l.title ?? "") })), null);
  const part = !!p?.notif_coach && seanceAAnnoncer(change, seancePrevenue, (courues.data ?? []).length > 0);

  const suite: Record<string, unknown> = { ...etat };
  delete suite.seanceEnAttente;
  if (part) suite.seancePrevenue = { jour: attente.jour, apres: change.apres };
  const { data: reserve, error: eMarque } = await admin.from("notifications").update({ data: suite })
    .eq("id", opts.ligneId).eq("data->>at", etat.at).eq("data->seanceEnAttente->>jour", attente.jour).select("id");
  if (eMarque) {
    await journaliserEchecUneFois(admin, { source: "alertes-coach", userId: opts.userId, message: `Séance changée cette nuit non annoncée, marque non écrite : ${eMarque.code ?? "?"} ${causeStable(eMarque)}` });
    return false;
  }
  if (!part || !reserve?.length) return false;
  const titre = nomsNeutres(lignes.map((l) => l.data?.sessionType), lang);
  const textes = TEXTES_ALERTES[lang];
  await (opts.envoyer ?? ENVOI_REEL)(opts.userId, { title: textes.seanceTitre, body: textes.seanceCorps.replace("{titre}", titre), url: adresse(opts.appUrl), tag: "seance-changee" }).catch(rate(admin, opts.userId));
  return true;
}
