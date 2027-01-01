/**
 * LA LIAISON DIRECTE À WAHOO, selon sa documentation publique : https://cloud-api.wahooligan.com (relue le 25/12/2026).
 *
 * ⚠️ FERMÉE tant que les trois réglages manquent. Cyprien a écrit à Wahoo le 24/12/2026 qu'il attendrait leur réponse
 * avant d'ouvrir (usage, conservation des résumés, IA) : ne pas poser les clés sur Vercel avant cette réponse.
 *
 * Droits demandés : lire le compte (son identifiant) et les séances, et recevoir les alertes. Rien n'est écrit chez Wahoo.
 * L'accès dure 2 heures. Tout ce qui se teste est ici, sans Next ni Supabase.
 */
import { createHash, timingSafeEqual } from "node:crypto";

export const BASE = "https://api.wahooligan.com";
export const URL_JETON = `${BASE}/oauth/token`;
export const URL_RETRAIT = `${BASE}/v1/permissions`;
export const PORTEE = "user_read workouts_read offline_data";

export const COOKIE_ETAT = "pacevo_oauth_wahoo";
export const CHEMIN_COOKIE = "/api/wahoo/oauth";
export const DUREE_COOKIE_S = 1800;
/** On revient toujours sur cette page, jamais sur une adresse lue dans l'URL. */
export const PAGE_RETOUR = "/dashboard/sync";
const MARGE_MS = 10 * 60_000;

export type Configuration = { clientId: string; clientSecret: string; jetonAlertes: string };

/** Les trois réglages, ou `null` : la liaison n'est alors proposée nulle part. */
export function configurationWahoo(env: Record<string, string | undefined> = process.env): Configuration | null {
  const clientId = (env.WAHOO_CLIENT_ID ?? "").trim();
  const clientSecret = (env.WAHOO_CLIENT_SECRET ?? "").trim();
  const jetonAlertes = (env.WAHOO_WEBHOOK_TOKEN ?? "").trim();
  return clientId && clientSecret && jetonAlertes ? { clientId, clientSecret, jetonAlertes } : null;
}

/** L'adresse de retour à déclarer chez Wahoo (`https://pacevo.fr/api/wahoo/oauth/callback`). */
export const adresseRetour = (origine: string): string => `${origine.replace(/\/+$/, "")}/api/wahoo/oauth/callback`;

export function urlAutorisation(p: { clientId: string; redirectUri: string; etat: string }): string {
  const q = new URLSearchParams({ client_id: p.clientId, redirect_uri: p.redirectUri, response_type: "code", scope: PORTEE, state: p.etat });
  return `${BASE}/oauth/authorize?${q.toString()}`;
}

export const lireCookie = (v: string | undefined | null): string | null => (/^[0-9a-f]{48}$/.test(v ?? "") ? (v as string) : null);

/** Les identifiants de Wahoo sont des entiers. Ils n'entrent dans une adresse qu'après ce contrôle. */
export const idWahoo = (v: unknown): string | null =>
  typeof v === "number" ? (Number.isSafeInteger(v) && v > 0 ? String(v) : null) : typeof v === "string" && /^[1-9][0-9]{0,18}$/.test(v) ? v : null;

export type Jetons = { acces: string; accesExpireLe: string; renouvellement: string };
export type CodeEchec = "refuse" | "indisponible" | "reponse_invalide";
export type ResultatJetons = { ok: true; jetons: Jetons } | { ok: false; code: CodeEchec; status: number };

const jetonValable = (v: unknown): v is string => typeof v === "string" && /^[\x21-\x7e]{8,8192}$/.test(v);
/** Occupé (réessayer peut réussir) ou refusé : c'est le statut qui le dit. */
export const occupe = (statut: number) => statut >= 500 || statut === 429 || statut === 408;

export function lireReponseJetons(corps: unknown, maintenant: number): ResultatJetons {
  const c = (corps ?? {}) as Record<string, unknown>;
  const s = typeof c.expires_in === "number" && Number.isFinite(c.expires_in) && c.expires_in > 0 ? c.expires_in : null;
  if (!jetonValable(c.access_token) || !jetonValable(c.refresh_token) || s == null) return { ok: false, code: "reponse_invalide", status: 502 };
  return { ok: true, jetons: { acces: c.access_token, accesExpireLe: new Date(maintenant + s * 1000).toISOString(), renouvellement: c.refresh_token } };
}

/**
 * Le secret part dans le CORPS, pas dans l'adresse comme dans l'exemple de Wahoo : une adresse finit dans des journaux.
 * `refuse` = Wahoo ne connaît plus cette autorisation (`invalid_grant`). Un autre refus (`invalid_client`…) est une panne
 * de NOTRE réglage : le dire « accès perdu » ferait effacer les séances de tous les coureurs.
 */
async function demanderJetons(conf: Configuration, champs: Record<string, string>, f: typeof fetch, maintenant: number): Promise<ResultatJetons> {
  let res: Response;
  try {
    res = await f(URL_JETON, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
      body: new URLSearchParams({ client_id: conf.clientId, client_secret: conf.clientSecret, ...champs }).toString(),
      cache: "no-store", signal: AbortSignal.timeout(10_000),
    });
  } catch { return { ok: false, code: "indisponible", status: 503 }; }
  const corps = await res.json().catch(() => null) as { error?: unknown } | null;
  if (!res.ok) return { ok: false, code: occupe(res.status) ? "indisponible" : corps?.error === "invalid_grant" ? "refuse" : "reponse_invalide", status: res.status };
  return lireReponseJetons(corps, maintenant);
}
export const echangerCode = (conf: Configuration, p: { code: string; redirectUri: string }, f: typeof fetch = fetch, maintenant = Date.now()) =>
  demanderJetons(conf, { grant_type: "authorization_code", code: p.code, redirect_uri: p.redirectUri }, f, maintenant);
export const renouveler = (conf: Configuration, renouvellement: string, f: typeof fetch = fetch, maintenant = Date.now()) =>
  demanderJetons(conf, { grant_type: "refresh_token", refresh_token: renouvellement }, f, maintenant);
export const aRenouveler = (expireLe: string, maintenant = Date.now()): boolean => !(new Date(expireLe).getTime() - maintenant > MARGE_MS);

export async function appel(acces: string, chemin: string, f: typeof fetch): Promise<{ status: number; corps: unknown }> {
  try {
    const res = await f(`${BASE}${chemin}`, { headers: { Authorization: `Bearer ${acces}`, Accept: "application/json" }, cache: "no-store", signal: AbortSignal.timeout(15_000) });
    if (!res.ok) return { status: res.status, corps: null };
    // Une réponse illisible n'est pas « rien » : 502.
    const corps = await res.json().catch(() => null);
    return corps ? { status: 200, corps } : { status: 502, corps: null };
  } catch { return { status: 503, corps: null }; }
}

/** L'identifiant du compte, et RIEN d'autre : Wahoo joint le nom, le poids et la naissance, qui ne sont ni lus ni gardés. */
export async function lireCompte(acces: string, f: typeof fetch = fetch): Promise<{ id: string | null; status: number }> {
  const r = await appel(acces, "/v1/user", f);
  return { id: idWahoo((r.corps as { id?: unknown } | null)?.id), status: r.status };
}

/** Retire l'accès chez Wahoo. Seule une réussite prouve que c'est fait. */
export async function retirerAcces(acces: string, f: typeof fetch = fetch): Promise<{ etat: "fait" | "aReessayer" | "aLaMain"; status: number }> {
  try {
    const { status, ok } = await f(URL_RETRAIT, { method: "DELETE", headers: { Authorization: `Bearer ${acces}` }, cache: "no-store", signal: AbortSignal.timeout(10_000) });
    return { etat: ok ? "fait" : occupe(status) ? "aReessayer" : "aLaMain", status };
  } catch { return { etat: "aReessayer", status: 503 }; }
}

/** Wahoo ne signe pas ses alertes : il répète un mot convenu dans le corps. Comparé sans que la durée renseigne. */
export function jetonAlerteValide(recu: unknown, attendu: string): boolean {
  if (typeof recu !== "string" || !recu || !attendu) return false;
  const h = (x: string) => createHash("sha256").update(x, "utf8").digest();
  return timingSafeEqual(h(recu), h(attendu));
}
