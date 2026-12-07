/**
 * L'EN-TÊTE D'AUTHENTIFICATION intervals.icu — UNE SEULE FAÇON DE LE CONSTRUIRE (12/10/2026).
 *
 * Deux façons d'ouvrir le compte d'un athlète coexistent désormais :
 *  · la CLÉ API qu'il colle lui-même (Paramètres › Developer Settings) → `Basic API_KEY:<clé>` ;
 *  · l'AUTORISATION OAuth (application « Pacevo », n° 1331, approuvée par intervals.icu le
 *    12/10/2026) → `Bearer <jeton>`.
 *
 * ⚠️ AUCUNE MIGRATION, À DESSEIN. Le jeton OAuth est rangé dans la MÊME colonne que la clé,
 * `profiles.intervals_api_key`, précédé de `oauth:`. Trois raisons :
 *  · cette colonne est déjà retirée de tout profil envoyé au navigateur (`stripProfileSecrets`) :
 *    un jeton n'a pas à apprendre à se cacher ;
 *  · `identifiantsDe` reste la seule porte d'entrée, sans troisième chemin ;
 *  · une nouvelle colonne aurait été une migration de plus à lancer à la main — et, tant
 *    qu'elle manque, PostgREST rejette l'écriture entière.
 * Une clé intervals.icu ne contient jamais « : » : le préfixe ne peut pas être ambigu.
 *
 * Avant ce module, l'en-tête `Basic` était recopié à la main dans SEIZE fichiers. Un jeton
 * OAuth envoyé en `Basic` répond 401 et ressemble à une panne d'intervals.icu : chaque appel
 * passe donc par `enteteIntervals` (vérifié par `tests/intervals-oauth.test.ts`).
 */
import { aujourdhui, FUSEAU_DEFAUT } from "@/lib/time/fuseau";

export const PREFIXE_OAUTH = "oauth:";

/** Ce secret est-il un jeton OAuth (et non une clé API collée par l'athlète) ? */
export function estJetonOAuth(secret: unknown): boolean {
  return typeof secret === "string" && secret.trim().startsWith(PREFIXE_OAUTH);
}

/** Le secret à ranger dans `profiles.intervals_api_key` pour un jeton OAuth. */
export function secretOAuth(jeton: string): string {
  return PREFIXE_OAUTH + jeton.trim();
}

/** Le jeton seul, sans son préfixe (pour la révocation). */
export function jetonDe(secret: string): string {
  const s = secret.trim();
  return s.startsWith(PREFIXE_OAUTH) ? s.slice(PREFIXE_OAUTH.length) : s;
}

/**
 * La valeur de l'en-tête `Authorization` pour ce secret.
 * On rogne les espaces ici aussi : deux routes lisent encore la colonne sans passer par
 * `identifiantsDe`, et une clé collée arrive souvent avec un retour à la ligne.
 */
export function enteteIntervals(secret: string): string {
  const s = secret.trim();
  if (s.startsWith(PREFIXE_OAUTH)) return "Bearer " + s.slice(PREFIXE_OAUTH.length);
  return "Basic " + Buffer.from(`API_KEY:${s}`).toString("base64");
}

/**
 * FIN DES CLÉS API COLLÉES : le 31/12/2026, jour d'entrée en vigueur des conditions d'API
 * d'intervals.icu (clauses 3.1 et 8.2 : une application multi-athlètes « must use OAuth […]
 * rather than collecting or sharing personal API keys »). Décision de Cyprien du 02/12/2026 :
 * à partir de ce jour (heure de Paris), une clé collée n'est plus envoyée à intervals.icu ;
 * seul un jeton OAuth (« Autoriser Pacevo ») l'est encore.
 */
export const DATE_FIN_CLES_API = "2026-12-31";

/** Ce secret est-il une clé API collée, refusée à la date `jour` (AAAA-MM-JJ, heure de Paris) ? */
export function cleApiCoupee(secret: unknown, jour: string): boolean {
  if (typeof secret !== "string" || !secret.trim()) return false;
  return !estJetonOAuth(secret) && jour >= DATE_FIN_CLES_API;
}

let jourFige: string | null = null;

/**
 * Le jour (Paris) auquel juger une clé API collée. TOUJOURS le vrai jour en production ;
 * un test qui manipule une clé de démonstration (« Basic ») sans parler de la coupure se
 * place AVANT le 31/12/2026 par `_figerJourCoupure`, sinon il rougirait seul le 31/12
 * (règle des tests à date figée).
 */
export function jourCoupure(): string {
  return jourFige ?? aujourdhui(FUSEAU_DEFAUT);
}

/** Pour les tests seulement : fige le jour de `jourCoupure` (`null` pour revenir au vrai jour). */
export function _figerJourCoupure(jour: string | null): void {
  jourFige = jour;
}
