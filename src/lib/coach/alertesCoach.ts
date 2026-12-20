// ─────────────────────────────────────────────────────────────────────────────
//  LES ALERTES DU COACH SUR LE TÉLÉPHONE (Premium et essai, 21/12/2026)
//
//  Deux notifications, envoyées par la porte unique `envoyerPush` :
//   1. « Ta séance du jour a changé » : quand un passage AUTOMATIQUE (nuit arrivée, séance
//      nouvelle) change la séance d'aujourd'hui, et que le coureur n'a pas encore couru.
//   2. « Ton entraînement mérite un coup d'œil » : quand la charge monte trop vite (ratio
//      aigu:chronique > 1,5 ou monotonie > 2,2, le même `loadRisk` que le bandeau du tableau de
//      bord), au plus une fois par semaine.
//
//  ⚠️ MÊME ACCORD QUE L'E-MAIL : `profiles.notif_coach` (interrupteur « Conseils du coach IA »).
//  ⚠️ PAS LA NUIT : rien entre 21 h et 7 h (heure de Paris). Le passage de nuit ne réveille personne.
//  ⚠️ AUCUNE DONNÉE DE SANTÉ DANS LE TEXTE : Apple lit le texte des notifications de l'appli, et la
//     politique de confidentialité promet « ta prochaine séance, et ton prénom », jamais de donnée de
//     santé. On n'écrit donc ni la nuit, ni la VFC, ni le ratio : le tableau de bord explique.
//  ⚠️ JAMAIS DEUX FOIS LA MÊME : l'état du coach garde le jour de la dernière séance annoncée (une par
//     jour au plus) et celui de la dernière alerte de charge ; une notification tentée est notée, qu'un
//     appareil l'ait reçue ou non.
// ─────────────────────────────────────────────────────────────────────────────
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Lang } from "@/lib/i18n/base";
import { loadRisk } from "@/lib/running/fitness";
import { decaleJour, ecartJours } from "@/lib/streak/compute";
import { FUSEAU_DEFAUT } from "@/lib/time/fuseau";
import { journaliserEchecUneFois, causeStable } from "@/lib/journal/echecServeur";
import type { ChargePush } from "@/lib/push/envoyer";
import type { RecalageNuit } from "./planDuMatin";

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

/** L'heure (0-23) à Paris : les fonctions serveur ne tournent pas dans le fuseau des coureurs. */
export function heureDe(maintenant: Date, tz: string = FUSEAU_DEFAUT): number {
  const h = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hourCycle: "h23", timeZone: tz }).format(maintenant));
  return Number.isFinite(h) ? h : 0;
}
export const heureCalme = (maintenant: Date) => { const h = heureDe(maintenant); return h < HEURE_DEBUT || h >= HEURE_FIN; };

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
  };
}

type Envoyer = (userId: string, charge: ChargePush) => Promise<{ envoyes: number; morts: number }>;

/**
 * Décide et envoie les deux alertes ; renvoie les marques à garder dans l'état du coach (celles
 * d'avant, mises à jour). Jamais d'exception, jamais muet : une lecture ratée va au journal et
 * n'envoie rien.
 */
export async function alertesDuCoach(
  admin: SupabaseClient,
  opts: {
    userId: string; jour: string; maintenant?: Date;
    /** La séance du jour avant et après ce passage (`recalageDeLaNuit`), ou null. */
    changeDuJour: RecalageNuit | null;
    /** Le titre de la séance du jour dans chaque langue (le plan est canonique en français). */
    titres?: Partial<Record<Lang, string>>;
    etatAvant: unknown;
    appUrl?: string;
    envoyer?: Envoyer;
  },
): Promise<MarquesAlertes> {
  const avant = marquesDe(opts.etatAvant);
  const marques: MarquesAlertes = { ...avant };
  if (heureCalme(opts.maintenant ?? new Date())) return marques;

  const { data: prof, error: eProf } = await admin.from("profiles").select("notif_coach, preferred_language").eq("id", opts.userId).maybeSingle();
  if (eProf) {
    await journaliserEchecUneFois(admin, { source: "alertes-coach", userId: opts.userId, message: `Profil illisible, alertes du coach remises : ${eProf.code ?? "?"} ${causeStable(eProf)}` });
    return marques;
  }
  const p = prof as { notif_coach?: boolean | null; preferred_language?: string | null } | null;
  if (!p?.notif_coach) return marques;

  // 28 jours : la fenêtre de `loadRisk`, et la séance déjà courue aujourd'hui. Tous sports : un tour de vélo fatigue aussi.
  const { data: seances, error: eSeances } = await admin.from("workouts").select("date, tss, type, duration_seconds")
    .eq("user_id", opts.userId).gte("date", decaleJour(opts.jour, -28)).order("date", { ascending: false }).limit(500);
  if (eSeances) {
    await journaliserEchecUneFois(admin, { source: "alertes-coach", userId: opts.userId, message: `Séances illisibles, alertes du coach remises : ${eSeances.code ?? "?"} ${causeStable(eSeances)}` });
    return marques;
  }
  const liste = (seances ?? []) as { date: string; tss?: number | null; type?: string | null; duration_seconds?: number | null }[];
  const couru = liste.some((s) => String(s.date).slice(0, 10) === opts.jour);
  const lang = langueDe(p.preferred_language);
  const textes = TEXTES_ALERTES[lang];
  const envoyer: Envoyer = opts.envoyer ?? (async (u, c) => (await import("@/lib/push/envoyer")).envoyerPush(u, c));
  const url = `${(opts.appUrl ?? process.env.NEXT_PUBLIC_APP_URL ?? "https://pacevo.fr").replace(/\/+$/, "")}/dashboard`;

  const change = opts.changeDuJour;
  if (change && seanceAAnnoncer(change, avant.seancePrevenue, couru)) {
    const titre = (opts.titres?.[lang] ?? change.apres ?? "").trim();
    // Marquée AVANT l'envoi : une exception après coup ne doit pas la faire renvoyer.
    marques.seancePrevenue = { jour: change.jour, apres: change.apres! };
    await envoyer(opts.userId, { title: textes.seanceTitre, body: textes.seanceCorps.replace("{titre}", titre), url, tag: "seance-changee" }).catch(() => null);
  }

  if (chargeAAlerter(loadRisk(liste, opts.jour), avant.chargeAlerteLe, opts.jour)) {
    marques.chargeAlerteLe = opts.jour;
    await envoyer(opts.userId, { title: textes.chargeTitre, body: textes.chargeCorps, url, tag: "charge" }).catch(() => null);
  }
  return marques;
}
