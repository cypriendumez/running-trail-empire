// Limite de débit d'intervals.icu : respecter les 429 et leur `Retry-After`.
//
// ⚠️ Conditions d'API en vigueur le 31/12/2026, annexe 1 points 3 et 4 : « Respect current
// rate-limit headers, HTTP 429 responses and Retry-After instructions » ; « Back off on
// errors […] prevent […] unnecessary bulk polling ». Jusqu'ici, un 429 était seulement classé
// « passager » : le cron passait aussitôt au coureur suivant, et le navigateur relançait deux
// minutes plus tard quoi que dise intervals.icu.
//
// La pause vit dans la MÉMOIRE de l'instance serveur : elle protège une exécution du cron (qui
// enchaîne les coureurs) et les appels qu'une instance chaude reçoit ensuite. Elle n'est pas
// partagée entre instances : chacune apprend la limite à son premier 429.

import { DATE_FIN_CLES_API, jourCoupure } from "./auth";

/** Attente par défaut quand un 429 n'indique pas de délai. */
export const PAUSE_PAR_DEFAUT_S = 60;
/** Plafond : un en-tête aberrant ne doit pas couper la synchronisation pour la journée. */
export const PAUSE_MAX_S = 3600;

/**
 * Le délai demandé par `Retry-After`, en secondes, borné à [1, PAUSE_MAX_S].
 * L'en-tête vaut soit un nombre de secondes, soit une date HTTP. Absent ou illisible : `null`.
 */
export function delaiRetryAfter(valeur: string | null | undefined, maintenant = Date.now()): number | null {
  if (valeur == null) return null;
  const v = valeur.trim();
  if (!v) return null;
  let s: number;
  if (/^\d+$/.test(v)) s = Number(v);
  else {
    const t = Date.parse(v);
    if (Number.isNaN(t)) return null;
    s = Math.ceil((t - maintenant) / 1000);
  }
  return Math.min(PAUSE_MAX_S, Math.max(1, s));
}

let pauseJusqua = 0;

/**
 * À appeler sur chaque réponse d'intervals.icu : un 429 met en pause les appels suivants de
 * cette instance pendant le délai demandé (60 s s'il n'en donne pas). Rend ce délai, ou `null`.
 */
export function noterReponse(res: { status: number; headers: { get(nom: string): string | null } }, maintenant = Date.now()): number | null {
  if (res.status !== 429) return null;
  const s = delaiRetryAfter(res.headers.get("retry-after"), maintenant) ?? PAUSE_PAR_DEFAUT_S;
  pauseJusqua = Math.max(pauseJusqua, maintenant + s * 1000);
  return s;
}

/** Secondes d'attente restantes avant de rappeler intervals.icu, `0` si on peut appeler. */
export function pauseRestante(maintenant = Date.now()): number {
  return pauseJusqua > maintenant ? Math.ceil((pauseJusqua - maintenant) / 1000) : 0;
}

/** Pour les tests seulement. */
export function _reinitialiserPause(): void {
  pauseJusqua = 0;
}

/**
 * `fetch` vers l'API d'intervals.icu qui respecte la limite de débit : pendant une pause,
 * rend aussitôt un 429 (avec `Retry-After`) sans appeler intervals.icu ; sinon appelle, puis
 * note la réponse. Les appelants lisent déjà `res.ok` / `res.status` : un 429 reste un échec
 * passager pour eux (`estErreurTransitoire`). À utiliser pour TOUT appel à l'API (relecture
 * du 02/12/2026 : traces GPS, envoi à la montre et détail d'activité l'ignoraient).
 */
export async function fetchIntervals(url: string, init?: RequestInit, jour: string = jourCoupure()): Promise<Response> {
  // À partir du 31/12/2026, une clé API collée (en-tête « Basic ») n'est PLUS envoyée à
  // intervals.icu, quel que soit le chemin qui la porte (cron, coach, routes de santé…) :
  // c'est la garantie, `identifiantsDe` ne couvrant que les appelants qui passent par lui.
  // Rendu comme un accès retiré (401) : les appelants le lisent déjà ainsi.
  if (enteteCleCoupee(init?.headers, jour)) {
    return new Response(JSON.stringify({ error: "Clé API refusée depuis le 31/12/2026 : autorise Pacevo sur intervals.icu" }), {
      status: 401, headers: { "Content-Type": "application/json" },
    });
  }
  const attente = pauseRestante();
  if (attente > 0) {
    return new Response(JSON.stringify({ error: "Pause demandée par intervals.icu (429)" }), {
      status: 429, headers: { "Content-Type": "application/json", "Retry-After": String(attente) },
    });
  }
  const res = await fetch(url, init);
  noterReponse(res);
  return res;
}

/** L'en-tête d'accès est-il celui d'une clé API collée (« Basic »), refusée à la date `jour` ? */
export function enteteCleCoupee(headers: HeadersInit | undefined, jour: string): boolean {
  if (jour < DATE_FIN_CLES_API || !headers) return false;
  const h = new Headers(headers);
  return /^Basic\s/i.test(h.get("authorization") ?? "");
}

/**
 * Cette exception est-elle une ABSENCE DE RÉPONSE d'intervals.icu (coupure, délai dépassé,
 * connexion refusée) ? Seule celle-là est passagère. Une erreur de programmation (TypeError
 * sur une réponse mal formée, propriété absente…) ne l'est pas : elle doit se journaliser,
 * sinon l'envoi raterait à chaque passe sans que personne le voie (relecture du 02/12/2026).
 */
export function estCoupureReseau(e: unknown): boolean {
  const err = e as { name?: unknown; message?: unknown; code?: unknown; cause?: { code?: unknown; name?: unknown } } | null;
  if (!err || typeof err !== "object") return false;
  const nom = String(err.name ?? "");
  if (nom === "AbortError" || nom === "TimeoutError") return true;
  const code = String(err.code ?? err.cause?.code ?? "");
  if (/^(ECONNRESET|ECONNREFUSED|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|EPIPE|UND_ERR_[A-Z_]+)$/.test(code)) return true;
  const message = String(err.message ?? "");
  // `fetch` signale une coupure par un TypeError dont le MESSAGE dit le réseau ; un TypeError
  // ordinaire (« Cannot read properties of null ») reste une erreur de programmation.
  return /fetch failed|failed to fetch|network ?error|load failed|operation was aborted|timed out|socket hang up/i.test(message);
}
