/**
 * LA LIAISON DIRECTE À POLAR (AccessLink v3), sans intervals.icu — accès ouvert à Pacevo le 24/12/2026.
 *
 * Le protocole, tel que l'écrit la documentation de Polar (https://www.polar.com/accesslink-api/,
 * relue le 24/12/2026) :
 *  1. on envoie le coureur sur `flow.polar.com/oauth2/authorization` avec un `state` ;
 *  2. il revient sur notre adresse de retour avec `?code=…&state=…`, ou `?error=access_denied` ;
 *  3. on échange le code (valable 10 minutes, UNE fois) contre un jeton : `POST polarremote.com/v2/oauth2/token`,
 *     en formulaire, identifié par `Authorization: Basic client:secret`. La réponse donne `x_user_id` ;
 *  4. on ENREGISTRE le coureur (`POST /v3/users`) : sans cela, Polar ne donne aucune donnée ;
 *  5. on lit avec `Authorization: Bearer <jeton>`.
 * Aucun jeton de rafraîchissement. La documentation se contredit sur la durée du jeton (« environ un
 * an » dans la réponse, « n'expire pas » ailleurs) : un 401 se traite donc comme une liaison à refaire.
 * À la déconnexion, `DELETE /v3/users/{id}` : Polar révoque le jeton (exigé par le contrat, §3.3).
 *
 * ⚠️ Polar ne permet PAS d'envoyer une séance vers la montre (aucun point d'entrée dans l'API) : la
 * liaison est en lecture seule, et l'écran le dit.
 *
 * Tout ce qui se teste est ici, sans Next ni Supabase : les routes ne font que l'assembler.
 */
export const URL_AUTORISATION = "https://flow.polar.com/oauth2/authorization";
export const URL_JETON = "https://polarremote.com/v2/oauth2/token";
export const BASE_API = "https://www.polaraccesslink.com/v3";
export const PORTEE = "accesslink.read_all";

export const COOKIE_ETAT = "pacevo_oauth_polar";
export const CHEMIN_COOKIE = "/api/polar/oauth";
/** Le code de Polar vaut 10 minutes ; le coureur peut avoir à se connecter à Polar Flow avant. */
export const DUREE_COOKIE_S = 1800;
/** On revient toujours sur cette page, jamais sur une adresse lue dans l'URL. */
export const PAGE_RETOUR = "/dashboard/sync";

export type Configuration = { clientId: string; clientSecret: string };

/** L'identifiant et le secret du client Polar, ou `null` : sans eux, le bouton n'est proposé nulle part. */
export function configurationPolar(env: Record<string, string | undefined> = process.env): Configuration | null {
  const clientId = (env.POLAR_CLIENT_ID ?? "").trim();
  const clientSecret = (env.POLAR_CLIENT_SECRET ?? "").trim();
  return clientId && clientSecret ? { clientId, clientSecret } : null;
}

/** L'adresse de retour déclarée chez Polar (`https://pacevo.fr/api/polar/oauth/callback`). */
export function adresseRetour(origine: string): string {
  return `${origine.replace(/\/+$/, "")}/api/polar/oauth/callback`;
}

export function urlAutorisation(p: { clientId: string; redirectUri: string; etat: string }): string {
  const q = new URLSearchParams({
    response_type: "code", client_id: p.clientId, redirect_uri: p.redirectUri, scope: PORTEE, state: p.etat,
  });
  return `${URL_AUTORISATION}?${q.toString()}`;
}

/** Le `state` du cookie (48 caractères hexadécimaux), ou `null` s'il est absent ou abîmé. */
export function lireCookie(valeur: string | undefined | null): string | null {
  return /^[0-9a-f]{48}$/.test(valeur ?? "") ? (valeur as string) : null;
}

export type CodeEchec = "refuse" | "indisponible" | "reponse_invalide";
export type ResultatJeton =
  | { ok: true; jeton: string; polarUserId: number }
  | { ok: false; code: CodeEchec; status: number };

/** La réponse de l'échange, vérifiée champ par champ. L'identifiant sert ensuite dans une adresse : un entier positif, rien d'autre. */
export function lireReponseJeton(corps: unknown): ResultatJeton {
  const c = (corps ?? {}) as { token_type?: unknown; access_token?: unknown; x_user_id?: unknown };
  const invalide: ResultatJeton = { ok: false, code: "reponse_invalide", status: 502 };
  if (typeof c.token_type === "string" && c.token_type.toLowerCase() !== "bearer") return invalide;
  const jeton = typeof c.access_token === "string" ? c.access_token.trim() : "";
  if (!/^[A-Za-z0-9._~-]{16,512}$/.test(jeton)) return invalide;
  const id = typeof c.x_user_id === "number" ? c.x_user_id : typeof c.x_user_id === "string" && /^\d{1,15}$/.test(c.x_user_id) ? Number(c.x_user_id) : NaN;
  if (!Number.isSafeInteger(id) || id <= 0) return invalide;
  return { ok: true, jeton, polarUserId: id };
}

/** Occupé (réessayer peut réussir) ou refusé : c'est le statut qui le dit. */
const occupe = (statut: number) => statut >= 500 || statut === 429 || statut === 408;

/**
 * Échange le code contre un jeton. `f` est injectable pour les tests.
 * Ni le code, ni le secret, ni le jeton ne finissent dans un journal : seul le statut remonte.
 * `redirect_uri` est obligatoire ici parce qu'il a été passé à l'autorisation (documentation).
 */
export async function echangerCode(p: Configuration & { code: string; redirectUri: string }, f: typeof fetch = fetch): Promise<ResultatJeton> {
  let res: Response;
  try {
    res = await f(URL_JETON, {
      method: "POST",
      headers: {
        Authorization: `Basic ${Buffer.from(`${p.clientId}:${p.clientSecret}`).toString("base64")}`,
        "Content-Type": "application/x-www-form-urlencoded",
        Accept: "application/json;charset=UTF-8",
      },
      body: new URLSearchParams({ grant_type: "authorization_code", code: p.code, redirect_uri: p.redirectUri }).toString(),
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    return { ok: false, code: "indisponible", status: 503 };
  }
  if (!res.ok) return { ok: false, code: occupe(res.status) ? "indisponible" : "refuse", status: res.status };
  return lireReponseJeton(await res.json().catch(() => null));
}

export type ResultatEnregistrement = { ok: true } | { ok: false; code: "consentement" | "indisponible" | "refuse"; status: number };

/**
 * Enregistre le coureur chez Polar : obligatoire avant toute lecture. `memberId` est NOTRE identifiant
 * du coureur (opaque pour Polar). 403 = il n'a pas accepté les accords obligatoires de Polar Flow.
 *
 * ⚠️ 409 NE PROUVE RIEN SEUL : la documentation l'emploie pour « déjà enregistré » ET pour « member-id
 * déjà pris » (notre identifiant resté attaché à un AUTRE compte Polar). On vérifie donc que CE compte
 * Polar est bien enregistré (`GET /v3/users/{id}` : 200), sinon l'écran dirait « relié » sans qu'aucune
 * séance n'arrive jamais.
 */
export async function enregistrerUtilisateur(p: { jeton: string; memberId: string; polarUserId: number }, f: typeof fetch = fetch): Promise<ResultatEnregistrement> {
  let res: Response;
  try {
    res = await f(`${BASE_API}/users`, {
      method: "POST",
      headers: { Authorization: `Bearer ${p.jeton}`, "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ "member-id": p.memberId }),
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    return { ok: false, code: "indisponible", status: 503 };
  }
  // ⚠️ La documentation annonce 200 ; Polar répond 201 (créé) en vrai, constaté au premier essai le 25/12/2026 :
  // une liaison réussie s'affichait « n'a pas abouti ». 204 reste un refus : aucun coureur dans la réponse.
  if (res.status === 200 || res.status === 201) return { ok: true };
  if (res.status === 403) return { ok: false, code: "consentement", status: 403 };
  if (res.status === 409) {
    let v: Response;
    try {
      v = await f(`${BASE_API}/users/${p.polarUserId}`, {
        headers: { Authorization: `Bearer ${p.jeton}`, Accept: "application/json" },
        cache: "no-store",
        signal: AbortSignal.timeout(10_000),
      });
    } catch {
      return { ok: false, code: "indisponible", status: 503 };
    }
    if (v.status === 200) return { ok: true };
    if (v.status === 403) return { ok: false, code: "consentement", status: 403 };
    return { ok: false, code: occupe(v.status) ? "indisponible" : "refuse", status: v.status === 204 ? 409 : v.status };
  }
  return { ok: false, code: occupe(res.status) ? "indisponible" : "refuse", status: res.status };
}

/**
 * Supprime le coureur chez Polar, ce qui révoque son jeton.
 *  · `fait` : Polar a répondu 204, ou dit que l'accès n'existe déjà plus (401 jeton révoqué, 404) ;
 *  · `aReessayer` : Polar est occupé ou injoignable. On GARDE alors le jeton : l'effacer chez nous
 *    laisserait chez Polar un accès que plus personne ne pourrait révoquer.
 * ⚠️ 403 n'est PAS « fait » : Polar l'emploie pour des accords non acceptés, l'accès peut encore exister.
 * L'appelant lit `status` : il cesse de lire (ligne effacée) mais journalise un retrait à finir à la main.
 */
export async function supprimerUtilisateur(p: { jeton: string; polarUserId: number }, f: typeof fetch = fetch): Promise<{ etat: "fait" | "aReessayer"; status: number }> {
  try {
    const res = await f(`${BASE_API}/users/${p.polarUserId}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${p.jeton}` },
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
    const fait = res.status === 204 || res.status === 200 || res.status === 401 || res.status === 404;
    return { etat: fait ? "fait" : "aReessayer", status: res.status };
  } catch {
    return { etat: "aReessayer", status: 503 };
  }
}
