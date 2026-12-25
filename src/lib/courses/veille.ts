/**
 * LA VEILLE PENDANT UNE COURSE — partage de position et détection de choc.
 *
 * ⚠️ CE QUE CE MODULE NE FAIT PAS, ET QU'AUCUNE APPLICATION WEB NE PEUT FAIRE.
 * Le navigateur ne lit l'accéléromètre que pendant que la page est AU PREMIER PLAN,
 * écran allumé : iOS gèle le JavaScript au verrouillage. Cette veille ne couvre donc
 * qu'une séance enregistrée avec l'écran allumé (le verrou d'écran est déjà posé par
 * l'écran « Enregistrer »), et l'interface le dit mot pour mot. La détection d'incident
 * d'une montre (Garmin, Apple) reste la référence — elle, tourne dans le matériel.
 *
 * Ce qui EST vrai ici : un choc violent suivi d'une immobilité anormale déclenche un
 * compte à rebours ; sans réponse, l'athlète est amené à prévenir son contact d'un geste,
 * avec sa position et le lien de suivi. Pacevo n'appelle personne à sa place.
 */

/** Une mesure : l'intensité de l'accélération (en g, gravité comprise) et l'instant (ms). */
export type Mesure = { g: number; t: number };

/**
 * Seuils — choisis FRANCS, pas sensibles. Une fausse alerte qui réveille un proche coûte
 * plus cher, en confiance, qu'un choc manqué : le téléphone reste dans la poche et
 * l'athlète peut toujours appeler lui-même.
 *  · une foulée de course culmine vers 1,5–2,5 g ; un vrai impact dépasse 3 g ;
 *  · au repos, le module vaut 1 g (la gravité) : « immobile » = écart < 0,35 g ;
 *  · 8 s d'immobilité après le choc, et 25 s de fenêtre au-delà desquelles on oublie
 *    (on s'est relevé et on est reparti).
 */
export const CHOC_G = 3.2;
export const IMMOBILE_G = 0.35;
export const IMMOBILE_MS = 8000;
export const FENETRE_MS = 25000;

export type EtatVeille =
  | { phase: "calme" }
  | { phase: "choc"; depuis: number; g: number }
  | { phase: "alerte"; depuis: number; g: number };

/**
 * Fait avancer l'état avec une mesure. Pure : même entrée, même sortie, aucun effet.
 * Seule l'interface peut sortir de `alerte` (l'athlète répond, ou le délai expire).
 */
export function avancer(etat: EtatVeille, m: Mesure): EtatVeille {
  if (etat.phase === "alerte") return etat;
  const immobile = Math.abs(m.g - 1) <= IMMOBILE_G;
  if (etat.phase === "calme") {
    return m.g >= CHOC_G ? { phase: "choc", depuis: m.t, g: m.g } : etat;
  }
  // phase « choc »
  if (m.g >= CHOC_G) return { phase: "choc", depuis: m.t, g: Math.max(etat.g, m.g) }; // on tombe encore
  if (!immobile) return { phase: "calme" };                                            // on bouge : tout va bien
  if (m.t - etat.depuis >= IMMOBILE_MS) return { phase: "alerte", depuis: etat.depuis, g: etat.g };
  if (m.t - etat.depuis > FENETRE_MS) return { phase: "calme" };
  return etat;
}

/** Rejoue une séquence entière — utilisé par les tests. */
export function analyser(mesures: Mesure[]): EtatVeille {
  return mesures.reduce<EtatVeille>(avancer, { phase: "calme" });
}

/** L'intensité d'un événement `devicemotion`, en g (1 au repos). */
export function intensite(acc: { x?: number | null; y?: number | null; z?: number | null } | null | undefined): number {
  const x = Number(acc?.x ?? 0), y = Number(acc?.y ?? 0), z = Number(acc?.z ?? 0);
  const n = Math.sqrt(x * x + y * y + z * z) / 9.80665;
  return Number.isFinite(n) ? n : 1;
}

/** Le lien de suivi en direct d'une session — même forme que le partage de la Carte. */
export function lienSuivi(origine: string, id: string): string {
  return `${origine.replace(/\/+$/, "")}/suivre/${id}`;
}

/** L'alphabet des identifiants de partage : 36 signes ; 252 = 7 × 36 (voir `idPartage`). */
export const ALPHABET_PARTAGE = "abcdefghijklmnopqrstuvwxyz0123456789";
/** 22 signes sur 36 ≈ 113 bits : impossible à deviner, même en essayant des millions de liens. */
export const LONGUEUR_PARTAGE = 22;

/**
 * Un identifiant de session de partage : aléatoire, sans information sur l'athlète.
 * ⚠️ Il figure dans un lien qui ouvre la position en direct SANS compte : c'est le SEUL secret.
 *
 * Audit App Store / vie privée du 17/12/2026 : 9 signes (≈ 46 bits) tirés par `Uint32 % 36`
 * (léger biais), et `Math.random` en repli. Désormais : 22 signes, tirés d'octets de
 * `crypto.getRandomValues` en REJETANT ceux ≥ 252 (sans quoi les 4 premiers signes sortiraient
 * plus souvent), et AUCUN repli : sans générateur sûr, pas de lien (`null`), l'écran le dit.
 * Les anciens liens à 9 signes restent lisibles par la page /suivre/<id> (elle écoute le canal
 * qu'on lui donne) ; ils ne valaient de toute façon que le temps d'un partage.
 */
export function idPartage(rnd: Crypto | null = typeof crypto !== "undefined" ? crypto : null): string | null {
  if (!rnd?.getRandomValues) return null;
  let id = "";
  for (let tour = 0; tour < 16 && id.length < LONGUEUR_PARTAGE; tour++) {
    const octets = new Uint8Array(32);
    rnd.getRandomValues(octets);
    for (const o of octets) {
      if (o >= 252) continue;
      id += ALPHABET_PARTAGE[o % 36];
      if (id.length === LONGUEUR_PARTAGE) break;
    }
  }
  return id.length === LONGUEUR_PARTAGE ? id : null;
}

/** Rayon autour du départ jamais renvoyé au spectateur qui demande le tracé (≈ le domicile). */
export const RAYON_DEPART_MASQUE_M = 200;

const distM = (a: { lat: number; lng: number }, b: { lat: number; lng: number }): number => {
  const R = 6371000, rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
};

/**
 * CE QUE LE SPECTATEUR REÇOIT QUAND IL DEMANDE LE TRACÉ (événement `req`, audit du 17/12/2026).
 *
 * Avant : le parcours PRÉVU en entier (y compris là où le coureur n'est pas encore passé) et, en
 * tête, son point de départ — souvent la porte de chez lui. Désormais : seulement les points
 * RÉELLEMENT parcourus depuis le début du partage, en [lng, lat], sans ceux qui sont à moins de
 * `RAYON_DEPART_MASQUE_M` du premier point. La position EN DIRECT (événement `pos`), elle, part
 * telle quelle : c'est l'objet même du partage.
 */
export function traceADiffuser(parcourus: readonly { lat: number; lng: number }[], rayonM = RAYON_DEPART_MASQUE_M): [number, number][] {
  const valides = parcourus.filter((p) => Number.isFinite(p?.lat) && Number.isFinite(p?.lng));
  if (!valides.length) return [];
  const depart = valides[0];
  return valides.filter((p) => distM(depart, p) >= rayonM).map((p) => [p.lng, p.lat] as [number, number]);
}

/**
 * Le message envoyé au proche — lu par quelqu'un qui ne connaît pas Pacevo, peut-être
 * en pleine nuit : qui, quoi, où, et quoi faire. Pas de jargon, pas de marque en avant.
 */
export function messageAlerte(
  prenom: string | null,
  lien: string | null,
  pos: { lat: number; lng: number } | null,
  textes: { alerte: string; position: string; suivi: string; secours: string },
): string {
  const qui = (prenom || "").trim();
  return [
    textes.alerte.replace("{nom}", qui || "—"),
    pos ? `${textes.position} https://www.google.com/maps?q=${pos.lat.toFixed(5)},${pos.lng.toFixed(5)}` : null,
    lien ? `${textes.suivi} ${lien}` : null,
    textes.secours,
  ].filter(Boolean).join("\n");
}

/** Le message « je pars courir », envoyé au départ : position de départ + lien de suivi. */
export function messageDepart(
  prenom: string | null,
  lien: string,
  textes: { depart: string; suivi: string },
): string {
  const qui = (prenom || "").trim();
  return [textes.depart.replace("{nom}", qui || "—"), `${textes.suivi} ${lien}`].join("\n");
}

/** Le lien `sms:` prêt à ouvrir l'application de messages, corps pré-rempli. */
export function lienSms(tel: string, corps: string): string {
  const num = tel.replace(/[^0-9+]/g, "");
  // `&body=` sur Android, `?body=` sur iOS : `?` puis `&` fonctionne des deux côtés
  // quand il n'y a qu'un paramètre — c'est la forme retenue par la plupart des apps.
  return `sms:${num}?&body=${encodeURIComponent(corps.slice(0, 600))}`;
}
