/**
 * LA LIAISON DIRECTE À GARMIN CONNECT, sans intervals.icu (accès ouvert à Pacevo le 24/12/2026).
 *
 * ⚠️ La documentation du programme Garmin est CONFIDENTIELLE : rien n'en est recopié ici. Elle se lit
 * dans le portail développeur de Garmin.
 *
 * OAuth 2 avec PKCE, échange fait par le serveur. L'accès dure un jour, le renouvellement trois mois, et
 * chaque renouvellement REMPLACE le jeton de renouvellement : on garde toujours le dernier reçu.
 *
 * Tout ce qui se teste est ici, sans Next ni Supabase.
 */
import { createHash, randomBytes } from "node:crypto";

const URL_AUTORISATION = "https://connect.garmin.com/oauth2Confirm";
export const URL_JETON = "https://diauth.garmin.com/di-oauth2-service/oauth/token";
export const BASE_COMPTE = "https://apis.garmin.com/partner-gateway/rest/user";

export const COOKIE_ETAT = "pacevo_oauth_garmin";
export const CHEMIN_COOKIE = "/api/garmin/oauth";
export const DUREE_COOKIE_S = 1800;
/** On revient toujours sur cette page, jamais sur une adresse lue dans l'URL. */
export const PAGE_RETOUR = "/dashboard/sync";
/** On renouvelle avant la fin : dix minutes de marge. */
const MARGE_MS = 10 * 60_000;

export type Configuration = { clientId: string; clientSecret: string; cleAlertes: string };

/**
 * Les trois réglages, ou `null` : la liaison n'est alors proposée nulle part. La clé des alertes est exigée
 * aussi : sans elle, un coureur se relierait et aucune séance n'arriverait jamais.
 */
export function configurationGarmin(env: Record<string, string | undefined> = process.env): Configuration | null {
  const clientId = (env.GARMIN_CLIENT_ID ?? "").trim();
  const clientSecret = (env.GARMIN_CLIENT_SECRET ?? "").trim();
  const cleAlertes = (env.GARMIN_ALERTES_CLE ?? "").trim();
  return clientId && clientSecret && cleAlertes.length >= 32 ? { clientId, clientSecret, cleAlertes } : null;
}

/** L'adresse de retour déclarée chez Garmin (`https://pacevo.fr/api/garmin/oauth/callback`). */
export const adresseRetour = (origine: string): string => `${origine.replace(/\/+$/, "")}/api/garmin/oauth/callback`;

/** 48 octets aléatoires en base64url : 64 caractères, tous permis par PKCE. */
export const nouveauVerificateur = (): string => randomBytes(48).toString("base64url");
export const defiDe = (verificateur: string): string => createHash("sha256").update(verificateur).digest("base64url");

export function urlAutorisation(p: { clientId: string; redirectUri: string; etat: string; verificateur: string }): string {
  const q = new URLSearchParams({
    client_id: p.clientId, response_type: "code", state: p.etat, redirect_uri: p.redirectUri,
    code_challenge: defiDe(p.verificateur), code_challenge_method: "S256",
  });
  return `${URL_AUTORISATION}?${q.toString()}`;
}

export const valeurCookie = (etat: string, verificateur: string): string => `${etat}.${verificateur}`;
export function lireCookie(valeur: string | undefined | null): { etat: string; verificateur: string } | null {
  const m = /^([0-9a-f]{48})\.([A-Za-z0-9_-]{64})$/.exec(valeur ?? "");
  return m ? { etat: m[1], verificateur: m[2] } : null;
}

export type Jetons = { acces: string; accesExpireLe: string; renouvellement: string; renouvellementExpireLe: string };
export type CodeEchec = "refuse" | "indisponible" | "reponse_invalide";
export type ResultatJetons = { ok: true; jetons: Jetons } | { ok: false; code: CodeEchec; status: number };

const jetonValable = (v: unknown): v is string => typeof v === "string" && /^[\x21-\x7e]{16,8192}$/.test(v);
const duree = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : null);

export function lireReponseJetons(corps: unknown, maintenant: number): ResultatJetons {
  const c = (corps ?? {}) as Record<string, unknown>;
  const s = duree(c.expires_in), r = duree(c.refresh_token_expires_in);
  if (!jetonValable(c.access_token) || !jetonValable(c.refresh_token) || s == null || r == null) return { ok: false, code: "reponse_invalide", status: 502 };
  return { ok: true, jetons: {
    acces: c.access_token, accesExpireLe: new Date(maintenant + s * 1000).toISOString(),
    renouvellement: c.refresh_token, renouvellementExpireLe: new Date(maintenant + r * 1000).toISOString(),
  } };
}

/** Occupé (réessayer peut réussir) ou refusé : c'est le statut qui le dit. */
export const occupe = (statut: number) => statut >= 500 || statut === 429 || statut === 408;

/** Ni le code, ni le secret, ni un jeton ne finissent dans un journal : seul le statut remonte. */
async function demanderJetons(conf: Configuration, champs: Record<string, string>, f: typeof fetch, maintenant: number): Promise<ResultatJetons> {
  let res: Response;
  try {
    res = await f(URL_JETON, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
      body: new URLSearchParams({ ...champs, client_id: conf.clientId, client_secret: conf.clientSecret }).toString(),
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    return { ok: false, code: "indisponible", status: 503 };
  }
  if (!res.ok) return { ok: false, code: occupe(res.status) ? "indisponible" : "refuse", status: res.status };
  return lireReponseJetons(await res.json().catch(() => null), maintenant);
}

export const echangerCode = (conf: Configuration, p: { code: string; verificateur: string; redirectUri: string }, f: typeof fetch = fetch, maintenant = Date.now()) =>
  demanderJetons(conf, { grant_type: "authorization_code", code: p.code, code_verifier: p.verificateur, redirect_uri: p.redirectUri }, f, maintenant);

export const renouveler = (conf: Configuration, renouvellement: string, f: typeof fetch = fetch, maintenant = Date.now()) =>
  demanderJetons(conf, { grant_type: "refresh_token", refresh_token: renouvellement }, f, maintenant);

export const aRenouveler = (accesExpireLe: string, maintenant = Date.now()): boolean => !(new Date(accesExpireLe).getTime() - maintenant > MARGE_MS);

async function lireCompte(chemin: string, acces: string, f: typeof fetch): Promise<{ status: number; corps: unknown }> {
  try {
    const res = await f(`${BASE_COMPTE}/${chemin}`, { headers: { Authorization: `Bearer ${acces}`, Accept: "application/json" }, cache: "no-store", signal: AbortSignal.timeout(10_000) });
    return { status: res.status, corps: res.ok ? await res.json().catch(() => null) : null };
  } catch {
    return { status: 503, corps: null };
  }
}

export const identifiantValable = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9-]{8,128}$/.test(v);

/** L'identifiant Garmin du coureur : c'est par lui que chaque séance reçue retrouve son compte Pacevo. */
export async function lireIdentifiant(acces: string, f: typeof fetch = fetch): Promise<{ ok: true; id: string } | { ok: false; status: number }> {
  const r = await lireCompte("id", acces, f);
  const id = (r.corps as { userId?: unknown } | null)?.userId;
  return identifiantValable(id) ? { ok: true, id } : { ok: false, status: r.status === 200 ? 502 : r.status };
}

/** Ce que le coureur a accepté de partager. `null` : Garmin n'a pas répondu, on ne suppose rien. */
export async function lireAutorisations(acces: string, f: typeof fetch = fetch): Promise<string[] | null> {
  const r = await lireCompte("permissions", acces, f);
  return listeAutorisations((r.corps as { permissions?: unknown } | null)?.permissions);
}
export const listeAutorisations = (v: unknown): string[] | null =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && /^[A-Z_]{3,40}$/.test(x)) : null;

/**
 * Retire l'accès chez Garmin, obligatoire quand le coureur se déconnecte ou supprime son compte Pacevo.
 * 401 et 404 : l'accès n'existe déjà plus. Tout le reste : pas fait, on garde les jetons.
 */
export async function retirerAcces(acces: string, f: typeof fetch = fetch): Promise<{ etat: "fait" | "aReessayer"; status: number }> {
  try {
    const res = await f(`${BASE_COMPTE}/registration`, { method: "DELETE", headers: { Authorization: `Bearer ${acces}` }, cache: "no-store", signal: AbortSignal.timeout(10_000) });
    return { etat: res.status === 204 || res.status === 200 || res.status === 401 || res.status === 404 ? "fait" : "aReessayer", status: res.status };
  } catch {
    return { etat: "aReessayer", status: 503 };
  }
}
