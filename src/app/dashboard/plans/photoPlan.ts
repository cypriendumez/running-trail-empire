/**
 * LA PHOTO DE LA PAGE D'UN PLAN : ses attributs et son préchargement (16/12/2026).
 * Module sans React ni interface : `PlansView` l'importe, et `tests/plans-photos.test.ts`
 * peut exécuter le préchargement avec un faux `window.Image`.
 */
import { PHOTOS_PROGRAMMES, photoUnsplash, type ClePhotoProgramme } from "@/lib/brand/photosProgrammes";
import type { CleProgramme } from "@/lib/plans/catalogue";

/**
 * LES PHOTOS DE LA PAGE D'ACCUEIL, REPRISES ICI (Cyprien, 28/09/2026 : « améliore le
 * design, tu peux remettre ces images »). Mêmes photos auditées — aucun visage
 * identifiable, aucune marque lisible —, lues dans la MÊME liste que l'accueil.
 * Les clés de l'accueil sont historiques : « km10 » y est la carte 5 km, « endurance » la 10 km.
 */
export const PHOTO: Record<CleProgramme, ClePhotoProgramme> = {
  km5: "km10", km10: "endurance", semi: "semi", marathon: "marathon", trail: "trail",
  debutant: "beginner", vitesse: "speed", blessure: "injury", poids: "weightloss",
};
/** Largeurs servies à la photo du plan choisi (320 px Retina au plus à côté du titre, pleine largeur sur téléphone). */
const LARGEURS_PHOTO = [480, 640, 960];
/** La place réelle de la photo : 320 px à côté du titre (≥ 1024), 240 px (≥ 640), pleine largeur sur téléphone. */
export const TAILLES_PHOTO = "(min-width: 1024px) 320px, (min-width: 640px) 240px, 100vw";

/**
 * Les attributs de la photo d'un plan, UNE seule source pour la balise ET le préchargement : si
 * les deux divergeaient (une largeur, un `sizes`), le navigateur préchargerait un fichier que la
 * page ne demande jamais, et le préchargement ne servirait à rien sans que rien ne le signale.
 */
export function attributsPhoto(cle: CleProgramme) {
  const photo = PHOTOS_PROGRAMMES[PHOTO[cle]];
  return {
    src: photoUnsplash(photo, 640, 3 / 4),
    srcSet: LARGEURS_PHOTO.map((w) => `${photoUnsplash(photo, w, 3 / 4)} ${w}w`).join(", "),
    sizes: TAILLES_PHOTO,
  };
}

/**
 * PRÉCHARGER LA PHOTO DÈS L'INTENTION (16/12/2026). La page d'un plan n'est pas une route : c'est
 * un état de `PlansView`, donc ni `priority` ni le prefetch de `<Link>` ne peuvent rien demander
 * avant le clic. Mesuré sur pacevo.fr : à froid, le relais `/img/unsplash` répondait en 0,6 à 1 s
 * après le clic. Au survol de la souris, au focus du clavier ou à l'appui sur la ligne, on demande
 * la MÊME image (même `srcset`, même `sizes` : le navigateur choisit le même fichier) et on la
 * décode : au clic, elle sort du cache.
 *
 * ⚠️ UNE SEULE DEMANDE PAR PLAN : `acquises` contient le plan dès la première demande (en cours ou
 * réussie), et chaque survol suivant ne fait RIEN. Sans cette garde, passer la souris sur la liste
 * relançait une requête à chaque passage. Un ÉCHEC (404, réseau) libère le plan, mais au plus
 * `ESSAIS_MAX` fois par visite : une photo absente ne déclenche pas une requête par survol.
 *
 * ⚠️ RIEN QUAND LE COUREUR ÉCONOMISE SES DONNÉES (« Économiseur de données », `saveData`) ou
 * sur une connexion 2G : un préchargement y coûte plus qu'il ne rapporte. Et la priorité reste
 * `auto` : ce n'est qu'une intention, elle ne doit pas passer devant ce que la page affiche. Seule
 * la balise de la photo affichée demande `high`.
 */
export const ESSAIS_MAX = 2;

/** Vrai si le navigateur dit que le coureur économise ses données ou est en 2G (API absente = non). */
export function connexionEconome(): boolean {
  if (typeof navigator === "undefined") return false;
  const c = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  return c?.saveData === true || c?.effectiveType === "2g" || c?.effectiveType === "slow-2g";
}

const acquises = new Set<CleProgramme>();
const essais = new Map<CleProgramme, number>();
export function prechargerPhoto(cle: CleProgramme) {
  if (typeof window === "undefined" || acquises.has(cle) || connexionEconome()) return;
  const n = essais.get(cle) ?? 0;
  if (n >= ESSAIS_MAX) return;
  essais.set(cle, n + 1);
  acquises.add(cle);
  const { src, srcSet, sizes } = attributsPhoto(cle);
  const img = new window.Image();
  img.fetchPriority = "auto";
  // `sizes` et `srcset` AVANT `src` : sinon le navigateur part sur `src` (640 px) puis change d'avis.
  img.sizes = sizes;
  img.srcset = srcSet;
  img.src = src;
  // Un échec ici n'est pas une panne : la balise de la page redemandera l'image et l'affichera ou non.
  img.decode().catch(() => acquises.delete(cle));
}

/** Pour les tests seulement : oublie ce qui a été demandé pendant la « visite ». */
export function oublierPrechargements() { acquises.clear(); essais.clear(); }

/**
 * LE VRAI FLOU SOUS LA PHOTO. La miniature de 16 × 12 px, simplement agrandie, donnait une mosaïque
 * de pavés. On l'enveloppe, comme le `blurDataURL` de next/image, dans un SVG qui lui applique un
 * flou gaussien (puis rétablit l'opacité des bords, que le flou rendait transparents). Tout reste
 * en `data:` : aucune requête, et la CSP (`img-src data:`) l'accepte.
 */
export function flouSvg(miniature: string): string {
  const svg = "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 320 240'>"
    + "<filter id='b' color-interpolation-filters='sRGB'><feGaussianBlur stdDeviation='20'/>"
    + "<feColorMatrix values='1 0 0 0 0 0 1 0 0 0 0 0 1 0 0 0 0 0 100 -1' result='s'/>"
    + "<feFlood x='0' y='0' width='100%' height='100%'/><feComposite operator='out' in='s'/>"
    + "<feComposite in2='SourceGraphic'/><feGaussianBlur stdDeviation='20'/></filter>"
    + `<image width='100%' height='100%' x='0' y='0' preserveAspectRatio='xMidYMid slice' style='filter: url(#b);' href='${miniature}'/></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
