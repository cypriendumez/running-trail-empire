// ─────────────────────────────────────────────────────────────────────────────
//  LA COURBE DE L'OBJECTIF (Premium et essai, 21/12/2026)
//  Le chrono prédit sur la course visée, un point par semaine : le coureur voit sa préparation
//  avancer (ou caler), au lieu d'un seul chiffre qui change sans mémoire.
//  RIEN D'INVENTÉ : la courbe commence au premier passage du coach après ce changement, elle
//  ne reconstruit aucun passé ; un nouvel objectif (autre course ou autre distance) la remet à zéro.
//  Stockée à part (`notifications`, type `prediction_objectif`) : une lecture ratée de l'état du
//  coach n'efface pas des mois d'historique.
// ─────────────────────────────────────────────────────────────────────────────

export const TYPE_COURBE_OBJECTIF = "prediction_objectif";
export const SEMAINES_COURBE = 26;

export type PointCourbe = { semaine: string; sec: number };
export type CourbeObjectif = { race: string; distanceKm: number; points: PointCourbe[] };

/** Le lundi de la semaine d'un jour AAAA-MM-JJ (calcul civil, sans fuseau). */
export function lundiDe(jour: string): string {
  const d = new Date(`${jour.slice(0, 10)}T12:00:00Z`);
  const decal = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - decal);
  return d.toISOString().slice(0, 10);
}

function lire(c: unknown): CourbeObjectif | null {
  const x = c as Partial<CourbeObjectif> | null;
  if (!x || typeof x.race !== "string" || typeof x.distanceKm !== "number" || !Array.isArray(x.points)) return null;
  const points = x.points.filter((p): p is PointCourbe => !!p && typeof p.semaine === "string" && typeof p.sec === "number" && p.sec > 0);
  return { race: x.race, distanceKm: x.distanceKm, points };
}

/**
 * La courbe avec le point de cette semaine (remplacé s'il existe déjà). `null` = rien à écrire
 * (même point qu'avant) : le coach repasse plusieurs fois par jour sans réécrire la ligne.
 */
export function avecPointDeLaSemaine(
  avant: unknown,
  o: { race: string; distanceKm: number; jour: string; sec: number },
): CourbeObjectif | null {
  if (!(o.sec > 0) || !(o.distanceKm > 0)) return null;
  const semaine = lundiDe(o.jour);
  const prec = lire(avant);
  const memeObjectif = prec && prec.race === o.race && Math.abs(prec.distanceKm - o.distanceKm) < 0.01;
  const points = memeObjectif ? prec.points.filter((p) => p.semaine !== semaine) : [];
  const dernier = memeObjectif ? prec.points.find((p) => p.semaine === semaine) : undefined;
  if (dernier && dernier.sec === Math.round(o.sec)) return null;
  points.push({ semaine, sec: Math.round(o.sec) });
  points.sort((a, b) => a.semaine.localeCompare(b.semaine));
  return { race: o.race, distanceKm: o.distanceKm, points: points.slice(-SEMAINES_COURBE) };
}

/** Pour l'affichage : la courbe de l'objectif EN COURS seulement (une ancienne course ne se trace pas). */
export function courbePourObjectif(c: unknown, objectif: { race: string; distanceKm: number } | null | undefined): CourbeObjectif | null {
  const x = lire(c);
  if (!x || !objectif || x.race !== objectif.race || Math.abs(x.distanceKm - objectif.distanceKm) >= 0.01 || !x.points.length) return null;
  return x;
}
