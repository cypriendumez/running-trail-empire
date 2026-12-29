/**
 * L'ACCÈS POLI — la seule porte par laquelle un robot lit une page (01/10/2026).
 * Vit dans la bibliothèque depuis le 03/10/2026 : les tâches SERVEUR (recherche des sites
 * officiels) passent par la même porte que les scripts.
 *
 * Identité déclarée (`UA_PACEVOBOT`, qui renvoie à pacevo.fr/robot), robots.txt relu par
 * origine et RESPECTÉ, liste d'opposition (`SITES_EXCLUS`). Rend `null` — comme une erreur
 * réseau — quand la page ne doit pas être lue : les appelants savent déjà s'en passer.
 * robots.txt illisible (5xx, délai) : on ne lit pas, dans le doute.
 */
import { UA_PACEVOBOT, siteExclu } from "./robot";
import { robotsAutorise } from "./resultatsSite";

const robots = new Map<string, Promise<string | null | "inconnu">>();

function robotsDe(origine: string): Promise<string | null | "inconnu"> {
  if (!robots.has(origine)) {
    robots.set(origine, fetch(`${origine}/robots.txt`, { headers: { "User-Agent": UA_PACEVOBOT }, signal: AbortSignal.timeout(10_000) })
      .then(async (r) => (r.status === 200 ? await r.text() : r.status === 404 || r.status === 410 ? null : "inconnu"))
      .catch(() => "inconnu" as const));
  }
  return robots.get(origine)!;
}

/**
 * Peut-on lire cette page, et sinon POURQUOI : « non » = un refus (opposition, robots.txt qui
 * l'interdit, adresse illisible) ; « inconnu » = robots.txt illisible (5xx, délai) — un incident
 * qui peut passer, que l'appelant classe passager (synchro Chronométrage.com, 14/12/2026).
 */
export async function etatLecture(url: string): Promise<"oui" | "non" | "inconnu"> {
  if (siteExclu(url)) return "non";
  let u: URL; try { u = new URL(url); } catch { return "non"; }
  const rb = await robotsDe(u.origin);
  if (rb === "inconnu") return "inconnu";
  return robotsAutorise(rb, u.pathname + u.search) ? "oui" : "non";
}

/** Cette page peut-elle être lue par PacevoBot ? (opposition, puis robots.txt) */
export async function lectureAutorisee(url: string): Promise<boolean> {
  return (await etatLecture(url)) === "oui";
}

/** La page, ou celle vers laquelle elle renvoie, ne doit pas être lue : on s'arrête avant d'y aller. */
export class RedirectionRefusee extends Error {}

/**
 * L'adresse d'une redirection. ⚠️ Certains serveurs envoient des accents BRUTS (UTF-8) dans
 * l'en-tête `Location`, que `fetch` rend octet par octet : sans ce redécodage, « /résultats »
 * devient « /rÃ©sultats », la page répond 404, et un lien vivant est retiré comme mort.
 */
export function cibleRedirection(location: string, base: string): string {
  const brut = /[\u0080-\u00ff]/.test(location) && !/[^\u0000-\u00ff]/.test(location);
  let l = location;
  if (brut) { try { l = new TextDecoder("utf-8", { fatal: true }).decode(Uint8Array.from(location, (c) => c.charCodeAt(0))); } catch { /* vrai latin-1 : gardé tel quel */ } }
  return new URL(l, base).toString();
}

const REDIRECTIONS_MAX = 8;

/**
 * `fetch` qui suit les redirections UNE À UNE et contrôle CHAQUE adresse avant de l'ouvrir :
 * liste d'opposition, puis robots.txt (29/12/2026). Lève `RedirectionRefusee` sinon. Avec `redirect: "follow"`, le site d'un organisateur qui renvoie
 * vers sa page chez un site opposé le faisait visiter malgré la liste.
 */
export async function fetchSansOpposition(url: string, init: RequestInit = {}): Promise<Response> {
  let cible = url;
  for (let n = 0; n <= REDIRECTIONS_MAX; n++) {
    if (!(await lectureAutorisee(cible))) throw new RedirectionRefusee(`lecture refusée : ${cible}`);
    const r = await fetch(cible, { ...init, redirect: "manual" });
    const vers = r.status >= 300 && r.status < 400 ? r.headers.get("location") : null;
    if (!vers) return r;
    try { await r.body?.cancel(); } catch { /* corps déjà lu */ }
    cible = cibleRedirection(vers, cible);
  }
  throw new Error(`trop de redirections : ${url}`);
}

/** `fetch`, en s'identifiant, seulement si la page peut être lue ; sinon `null`. */
export async function lirePoliment(url: string, init: RequestInit = {}): Promise<Response | null> {
  if (!(await lectureAutorisee(url))) return null;
  const entetes = new Headers(init.headers);
  entetes.set("User-Agent", UA_PACEVOBOT);
  if (init.redirect && init.redirect !== "follow") return fetch(url, { ...init, headers: entetes });
  try { return await fetchSansOpposition(url, { ...init, headers: entetes }); }
  catch (e) { if (e instanceof RedirectionRefusee) return null; throw e; }
}
