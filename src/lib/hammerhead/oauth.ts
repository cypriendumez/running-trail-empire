/**
 * LA LIAISON DIRECTE À HAMMERHEAD (compteurs Karoo), selon sa documentation publique :
 * https://api.hammerhead.io/v1/docs (relue le 25/12/2026).
 *
 * Seul le droit de LIRE les sorties est demandé (`activity:read`) : Pacevo n'envoie rien au compteur, il ne demande
 * donc pas l'autorisation d'y écrire. L'accès dure environ 14 heures et se renouvelle.
 * Tout ce qui se teste est ici, sans Next ni Supabase.
 */
import { createHmac, timingSafeEqual } from "node:crypto";

const BASE_AUTH = "https://api.hammerhead.io/v1/auth/oauth";
export const URL_JETON = `${BASE_AUTH}/token`;
export const URL_RETRAIT = `${BASE_AUTH}/deauthorize`;
export const BASE_API = "https://api.hammerhead.io/v1/api";
export const PORTEE = "activity:read";

export const COOKIE_ETAT = "pacevo_oauth_hammerhead";
export const CHEMIN_COOKIE = "/api/hammerhead/oauth";
export const DUREE_COOKIE_S = 1800;
/** On revient toujours sur cette page, jamais sur une adresse lue dans l'URL. */
export const PAGE_RETOUR = "/dashboard/sync";
const MARGE_MS = 10 * 60_000;

export type Configuration = { clientId: string; clientSecret: string; secretAlertes: string };

/** Les trois réglages, ou `null` : la liaison n'est alors proposée nulle part. */
export function configurationHammerhead(env: Record<string, string | undefined> = process.env): Configuration | null {
  const clientId = (env.HAMMERHEAD_CLIENT_ID ?? "").trim();
  const clientSecret = (env.HAMMERHEAD_CLIENT_SECRET ?? "").trim();
  const secretAlertes = (env.HAMMERHEAD_WEBHOOK_SECRET ?? "").trim();
  return clientId && clientSecret && secretAlertes ? { clientId, clientSecret, secretAlertes } : null;
}

/** L'adresse de retour à déclarer chez Hammerhead (`https://pacevo.fr/api/hammerhead/oauth/callback`). */
export const adresseRetour = (origine: string): string => `${origine.replace(/\/+$/, "")}/api/hammerhead/oauth/callback`;

export function urlAutorisation(p: { clientId: string; redirectUri: string; etat: string }): string {
  const q = new URLSearchParams({ client_id: p.clientId, redirect_uri: p.redirectUri, response_type: "code", scope: PORTEE, state: p.etat });
  return `${BASE_AUTH}/authorize?${q.toString()}`;
}

export const lireCookie = (v: string | undefined | null): string | null => (/^[0-9a-f]{48}$/.test(v ?? "") ? (v as string) : null);

/** L'identifiant sert à retrouver un compte et n'entre dans une adresse qu'après ce contrôle. */
export const compteValable = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(v);
export const activiteValable = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9_-]+(\.[A-Za-z0-9_-]+){0,3}$/.test(v) && v.length <= 128;

export type Jetons = { acces: string; accesExpireLe: string; renouvellement: string };
export type CodeEchec = "refuse" | "indisponible" | "reponse_invalide";
export type ResultatJetons = { ok: true; jetons: Jetons; compte: string | null } | { ok: false; code: CodeEchec; status: number };

const jetonValable = (v: unknown): v is string => typeof v === "string" && /^[\x21-\x7e]{8,8192}$/.test(v);
/** Occupé (réessayer peut réussir) ou refusé : c'est le statut qui le dit. */
export const occupe = (statut: number) => statut >= 500 || statut === 429 || statut === 408;

export function lireReponseJetons(corps: unknown, maintenant: number): ResultatJetons {
  const c = (corps ?? {}) as Record<string, unknown>;
  const s = typeof c.expires_in === "number" && Number.isFinite(c.expires_in) && c.expires_in > 0 ? c.expires_in : null;
  if (!jetonValable(c.access_token) || !jetonValable(c.refresh_token) || s == null) return { ok: false, code: "reponse_invalide", status: 502 };
  return { ok: true, compte: compteValable(c.user_id) ? c.user_id : null, jetons: { acces: c.access_token, accesExpireLe: new Date(maintenant + s * 1000).toISOString(), renouvellement: c.refresh_token } };
}

const formulaire = (conf: Configuration, champs: Record<string, string>): RequestInit => ({
  method: "POST",
  headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
  body: new URLSearchParams({ client_id: conf.clientId, client_secret: conf.clientSecret, ...champs }).toString(),
  cache: "no-store",
  signal: AbortSignal.timeout(10_000),
});

/** Ni le code, ni le secret, ni un jeton ne finissent dans un journal : seul le statut remonte. */
async function demanderJetons(conf: Configuration, champs: Record<string, string>, f: typeof fetch, maintenant: number): Promise<ResultatJetons> {
  let res: Response;
  try { res = await f(URL_JETON, formulaire(conf, champs)); }
  catch { return { ok: false, code: "indisponible", status: 503 }; }
  if (!res.ok) return { ok: false, code: occupe(res.status) ? "indisponible" : "refuse", status: res.status };
  return lireReponseJetons(await res.json().catch(() => null), maintenant);
}
export const echangerCode = (conf: Configuration, p: { code: string; redirectUri: string }, f: typeof fetch = fetch, maintenant = Date.now()) =>
  demanderJetons(conf, { grant_type: "authorization_code", code: p.code, redirect_uri: p.redirectUri }, f, maintenant);
export const renouveler = (conf: Configuration, renouvellement: string, f: typeof fetch = fetch, maintenant = Date.now()) =>
  demanderJetons(conf, { grant_type: "refresh_token", refresh_token: renouvellement }, f, maintenant);
export const aRenouveler = (expireLe: string, maintenant = Date.now()): boolean => !(new Date(expireLe).getTime() - maintenant > MARGE_MS);

/**
 * Retire l'accès chez Hammerhead. Seul 200 prouve que c'est fait : un refus peut aussi vouloir dire que NOTRE secret
 * n'est plus bon, l'accès du coureur existerait encore.
 */
export async function retirerAcces(conf: Configuration, acces: string, f: typeof fetch = fetch): Promise<{ etat: "fait" | "aReessayer" | "aLaMain"; status: number }> {
  try {
    const { status, ok } = await f(URL_RETRAIT, formulaire(conf, { token: acces }));
    return { etat: ok ? "fait" : occupe(status) ? "aReessayer" : "aLaMain", status };
  } catch { return { etat: "aReessayer", status: 503 }; }
}

/**
 * La signature d'une alerte : HMAC SHA-256 du corps BRUT. La documentation ne dit pas si elle est écrite en hexadécimal
 * ou en base64 : les deux écritures de la MÊME empreinte sont acceptées, rien d'autre.
 */
export function signatureValide(corps: string, recue: string | null, secret: string): boolean {
  if (!recue || !secret) return false;
  const attendue = createHmac("sha256", secret).update(corps, "utf8").digest();
  const v = recue.trim().replace(/^sha256=/i, "");
  const lue = /^[0-9a-f]{64}$/i.test(v) ? Buffer.from(v, "hex") : /^[A-Za-z0-9+/_-]{43}=?$/.test(v) ? Buffer.from(v, "base64") : null;
  return !!lue && lue.length === attendue.length && timingSafeEqual(lue, attendue);
}
