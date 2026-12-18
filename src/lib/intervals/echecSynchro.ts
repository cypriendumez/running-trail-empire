// ─────────────────────────────────────────────────────────────────────────────
//  CE QUE LE COUREUR LIT QUAND LA SYNCHRONISATION ÉCHOUE — et ce qu'on en garde.
//
//  ⚠️ CONSTATÉ LE 16/12/2026 (crash-tests de la page Sync Montre). La route du navigateur
//  rendait, pour TOUT refus d'intervals.icu, « Intervals.icu fetch failed (HTTP 401) » :
//  en anglais technique, dans les cinq langues, sans dire quoi faire. Un jeton révoqué
//  (le coureur a retiré Pacevo de son compte intervals.icu) n'allait nulle part ailleurs :
//  AutoSync, qui appelle la route toutes les 2 minutes, ne lit pas les erreurs, et rien
//  n'atteignait `error_logs`. Le plan restait figé sans que personne le sache. Et une
//  réponse HTML ou un JSON tronqué faisait lever `res.json()` : une 500 de Next, puis à
//  l'écran « SyntaxError: Unexpected token '<' ».
//
//  Ici, une CAUSE stable (`CodeEchecSynchro`) que la route renvoie et que la page traduit,
//  et la règle qui dit si réessayer a un sens : `estErreurTransitoire(erreur, statut)`,
//  avec le statut HTTP — jamais le texte seul.
//
//  Module PUR : importé par la route ET par la page (bundle client). Rien de serveur ici.
// ─────────────────────────────────────────────────────────────────────────────
import { estErreurTransitoire } from "@/lib/cron/transitoire";

export const CODES_ECHEC_SYNCHRO = [
  /** 401/403 : l'autorisation a été retirée ou la clé refusée. Réessayer ne changera rien. */
  "acces_retire",
  /** 429 : intervals.icu demande d'attendre. */
  "limite",
  /** Aucune réponse d'intervals.icu (coupure, délai dépassé). */
  "injoignable",
  /** intervals.icu a répondu une erreur (5xx, 404…). */
  "en_panne",
  /** Réponse 200 mais illisible : HTML, JSON tronqué, autre chose qu'une liste. */
  "reponse_illisible",
  /** Notre base n'a pas pu être lue (profil, séances déjà importées). */
  "base_illisible",
  /** Compte sans accord santé en vigueur (RGPD art. 9) : rien n'est lu ni écrit. */
  "accord_sante_requis",
  /** Dates demandées illisibles. */
  "periode_invalide",
  /** Session expirée (401 de NOTRE route, pas d'intervals.icu). */
  "session",
  /** Réponse de notre serveur sans code connu (504 de Vercel en HTML, 500…). */
  "serveur",
] as const;
export type CodeEchecSynchro = (typeof CODES_ECHEC_SYNCHRO)[number];

/**
 * Le refus d'intervals.icu, classé par son STATUT HTTP. `passager` dit si le passage
 * suivant peut réussir seul — c'est lui qui décide de journaliser ou non.
 */
export function classerRefusIntervals(statut: number): { code: CodeEchecSynchro; passager: boolean } {
  if (statut === 401 || statut === 403) return { code: "acces_retire", passager: false };
  if (statut === 429) return { code: "limite", passager: true };
  return { code: "en_panne", passager: estErreurTransitoire(`Intervals.icu HTTP ${statut}`, statut) };
}

/**
 * Le corps d'une réponse d'intervals.icu qui doit être une LISTE, ou `null` s'il est
 * illisible (HTML d'une page d'erreur, JSON tronqué, objet). Ne lève jamais.
 */
export async function lireListe<T>(res: { text(): Promise<string> }): Promise<T[] | null> {
  try {
    const brut = await res.text();
    const v: unknown = JSON.parse(brut);
    return Array.isArray(v) ? (v as T[]) : null;
  } catch {
    return null;
  }
}

const JOUR = /^\d{4}-\d{2}-\d{2}$/;
const UN_JOUR_MS = 24 * 3600 * 1000;
/** Au-delà, une seule requête ne tient pas dans le temps d'une fonction : la page découpe par 90 jours. */
export const JOURS_MAX_PAR_APPEL = 400;

/**
 * La période demandée à intervals.icu, ou `null` si elle est illisible.
 *
 * ⚠️ `newest` est un jour LOCAL pour intervals.icu, et le serveur compte en UTC : une sortie
 * courue à 0 h 30 à Paris (23 h 30 UTC la veille) tombait hors de la fenêtre jusqu'à 1 h du
 * matin. Par défaut, on demande donc jusqu'au lendemain UTC (aucune activité n'est datée
 * dans le futur) — même règle que `syncUser`.
 * ⚠️ `days=abc` donnait `new Date(NaN).toISOString()`, qui LÈVE : une 500 de Next.
 */
export function plageSynchro(params: URLSearchParams, maintenant = Date.now()): { oldest: string; newest: string } | null {
  const jour = (ms: number) => new Date(ms).toISOString().slice(0, 10);
  const brutJours = params.get("days");
  const jours = brutJours == null ? 14 : Number(brutJours);
  if (!Number.isInteger(jours) || jours < 1 || jours > JOURS_MAX_PAR_APPEL) return null;
  const oldest = params.get("oldest") ?? jour(maintenant - jours * UN_JOUR_MS);
  const newest = params.get("newest") ?? jour(maintenant + UN_JOUR_MS);
  for (const j of [oldest, newest]) {
    if (!JOUR.test(j) || Number.isNaN(Date.parse(`${j}T00:00:00Z`)) || jour(Date.parse(`${j}T00:00:00Z`)) !== j) return null;
  }
  if (oldest > newest) return null;
  if ((Date.parse(newest) - Date.parse(oldest)) / UN_JOUR_MS > JOURS_MAX_PAR_APPEL) return null;
  return { oldest, newest };
}

/**
 * CÔTÉ PAGE : la cause d'une réponse ratée de `/api/intervals/sync`, à traduire.
 * `corps` est `null` quand la réponse n'était pas du JSON (504 de Vercel en HTML).
 */
export function codeDeReponse(statut: number, corps: unknown): CodeEchecSynchro {
  const code = (corps as { code?: unknown } | null)?.code;
  if (typeof code === "string" && (CODES_ECHEC_SYNCHRO as readonly string[]).includes(code)) return code as CodeEchecSynchro;
  if (statut === 429) return "limite";
  if (statut === 401) return "session";
  if (statut === 403) return "accord_sante_requis";
  // 503 sans code : la route n'a pas pu lire NOTRE base (profil, séances déjà importées).
  if (statut === 503) return "base_illisible";
  return "serveur";
}

/** Ce que le coureur peut FAIRE devant chaque cause : relier de nouveau, attendre, ou se reconnecter. */
export function actionPour(code: CodeEchecSynchro): "relier" | "attendre" | "reconnecter" | "consentir" | "reessayer" {
  switch (code) {
    case "acces_retire": return "relier";
    case "limite": return "attendre";
    case "session": return "reconnecter";
    case "accord_sante_requis": return "consentir";
    default: return "reessayer";
  }
}
