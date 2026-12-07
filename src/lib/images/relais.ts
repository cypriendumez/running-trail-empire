/**
 * LES IMAGES D'ILLUSTRATION SERVIES DEPUIS PACEVO (03/12/2026).
 *
 * Défaut d'origine (relecture de @Trésorier) : les photos Unsplash et Pexels et les icônes des sites
 * de l'Actualité (DuckDuckGo) étaient chargées par le NAVIGATEUR du coureur, directement chez ces
 * services : chacun recevait son adresse IP, et DuckDuckGo est établi aux États-Unis. La politique
 * de confidentialité ne pouvait pas le dire honnêtement sans contrat avec eux.
 *
 * Maintenant la page demande `/img/<fournisseur>/<chemin>` à Pacevo ; notre serveur va chercher
 * l'image avec SON identité (`UA_PACEVOBOT`), jamais celle du coureur, et le CDN la garde un an.
 * Licences lues le 03/12/2026 (https://unsplash.com/license, https://www.pexels.com/license/) :
 * elles permettent de télécharger, copier et servir les photos, y compris commercialement, mais pas
 * de les compiler pour reproduire un service semblable ou concurrent.
 *
 * ⚠️ CE QUE LE RELAIS ACCEPTE VRAIMENT. Toute photo Unsplash ou Pexels de la bonne forme, pas
 * seulement celles que nos pages affichent : un tiers pourrait en faire passer d'autres par nous.
 * Bornes : deux hôtes fixes, un chemin et des réglages sur liste blanche, 6 Mo au plus, et le CDN
 * garde chaque photo un an (une même adresse n'est demandée qu'une fois). Ce n'est donc PAS un relais
 * ouvert vers n'importe quelle adresse ; une liste blanche des identifiants (photos dispersées dans
 * une dizaine de fichiers) fermerait le reste.
 *
 * Les icônes des sites de l'Actualité (DuckDuckGo) ne passent plus par ici (03/12/2026, 3e relecture de
 * @Trésorier) : DuckDuckGo ne publie aucune condition d'utilisation pour ce service, donc rien n'autorise
 * à resservir ses icônes. Le fil affiche l'initiale du site (`Favicon` dans CommunityFeed).
 */
import { UA_PACEVOBOT } from "@/lib/races/robot";

export const FOURNISSEURS = {
  unsplash: { base: "https://images.unsplash.com/", chemin: /^photo-\d{9,14}-[0-9a-z]{6,16}$/, cache: 31536000 },
  pexels: { base: "https://images.pexels.com/", chemin: /^photos\/(\d{3,10})\/pexels-photo-\1\.jpe?g$/, cache: 31536000 },
} as const;
export type Fournisseur = keyof typeof FOURNISSEURS;

/** Les seuls réglages de recadrage qu'imgix (Unsplash) et Pexels reçoivent de nos pages. */
const PARAMETRES = new Set(["w", "h", "fit", "q", "crop", "auto", "cs", "dpr"]);
const VALEUR = /^[a-z0-9,._-]{1,24}$/i;
/** Au-delà, ce n'est plus une photo d'illustration (garde-fou contre un abus du relais). */
export const POIDS_MAX = 6 * 1024 * 1024;

/** L'adresse d'origine, ou `null` si la demande sort de la liste blanche (→ 404). */
export function adresseOrigine(fournisseur: string, chemin: string, recherche: URLSearchParams): string | null {
  const f = (FOURNISSEURS as Record<string, (typeof FOURNISSEURS)[Fournisseur]>)[fournisseur];
  if (!f || !f.chemin.test(chemin)) return null;
  const garde = new URLSearchParams();
  for (const [k, v] of recherche) {
    if (!PARAMETRES.has(k) || !VALEUR.test(v) || garde.has(k)) return null;
    garde.set(k, v);
  }
  const q = garde.toString();
  return f.base + chemin + (q ? `?${q}` : "");
}

/**
 * L'adresse que NOS pages utilisent : `https://images.unsplash.com/photo-…?w=…` → `/img/unsplash/photo-…?w=…`.
 * Une adresse qui n'est pas d'un des deux services repart telle quelle.
 */
export function viaPacevo(url: string): string {
  for (const [nom, f] of Object.entries(FOURNISSEURS)) {
    if (url.startsWith(f.base)) return `/img/${nom}/${url.slice(f.base.length)}`;
  }
  return url;
}

export type ReponseRelais = { statut: number; corps: ArrayBuffer | null; type: string | null; cache: string; echec?: string };

const SANS_CACHE = "no-store";
const ABSENTE = "public, max-age=3600, s-maxage=3600";

/** Va chercher l'image ; ne rend jamais autre chose qu'une image, et dit pourquoi elle échoue. */
export async function relaierImage(
  fournisseur: string, chemin: string, recherche: URLSearchParams,
  opts: { fetch?: typeof fetch; delaiMs?: number } = {},
): Promise<ReponseRelais> {
  const cible = adresseOrigine(fournisseur, chemin, recherche);
  if (!cible) return { statut: 404, corps: null, type: null, cache: SANS_CACHE };
  const f = opts.fetch ?? fetch;
  let r: Response;
  try {
    r = await f(cible, {
      headers: { "User-Agent": UA_PACEVOBOT, Accept: "image/avif,image/webp,image/*" },
      signal: AbortSignal.timeout(opts.delaiMs ?? 8000),
      redirect: "follow",
    });
  } catch (e) {
    return { statut: 502, corps: null, type: null, cache: SANS_CACHE, echec: `${fournisseur} injoignable : ${(e as Error).name}` };
  }
  // L'image n'existe pas (ou plus) chez eux : 404 sans bruit — la page affiche son repli. Gardé une
  // heure, pas un an : un 404 passager se rattrape.
  if (r.status === 404 || r.status === 410) return { statut: 404, corps: null, type: null, cache: ABSENTE };
  if (!r.ok) return { statut: 502, corps: null, type: null, cache: SANS_CACHE, echec: `${fournisseur} a répondu ${r.status}` };
  const type = (r.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
  if (!type.startsWith("image/") || type === "image/svg+xml") {
    // Un SVG peut porter du script : on ne sert que des images matricielles.
    return { statut: 502, corps: null, type: null, cache: SANS_CACHE, echec: `${fournisseur} : réponse non image (${type || "sans type"})` };
  }
  const corps = await r.arrayBuffer().catch(() => null);
  if (!corps || corps.byteLength === 0) return { statut: 502, corps: null, type: null, cache: SANS_CACHE, echec: `${fournisseur} : image vide ou coupée` };
  if (corps.byteLength > POIDS_MAX) return { statut: 502, corps: null, type: null, cache: SANS_CACHE, echec: `${fournisseur} : image de ${corps.byteLength} octets, au-delà de la limite` };
  const duree = FOURNISSEURS[fournisseur as Fournisseur].cache;
  return { statut: 200, corps, type, cache: `public, max-age=${duree}, s-maxage=${duree}, immutable` };
}
