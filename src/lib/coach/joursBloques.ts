/**
 * DEUX CHOIX DU COUREUR QUE LE COACH NE DEMANDAIT PAS (21/12/2026, Cyprien : « pourquoi le 25 pour la VMA,
 * j'ai jamais dit que je voulais faire ça ») :
 *
 *  1. UN JOUR BLOQUÉ (« pas de course le 25 décembre »). Les disponibilités du profil se règlent par jour de la
 *     SEMAINE : dire « pas ce vendredi-là » obligeait à retirer tous les vendredis. Une ligne `notifications` par
 *     jour (`jour_bloque`, `data.date`), posée depuis le calendrier.
 *  2. SANS OBJECTIF, « footings seulement » ou « garder un peu de vitesse » : préférence `sansObjectif` de
 *     `user_settings`, réglée au profil. Sans réponse, le coach décide comme avant.
 *
 * Le plan fait sept jours CONSÉCUTIFS : chaque jour de la semaine y tombe une seule fois. Un jour bloqué de la
 * fenêtre se retire donc des jours disponibles ({@link joursLibres}), et toutes les règles qui lisent déjà
 * `availability.days` (sortie longue, qualité, footings, protocole de course, ajustements, consignes) le respectent.
 */
export const TYPE_JOUR_BLOQUE = "jour_bloque";
/** Jusqu'où l'on peut bloquer un jour (un an). */
export const JOURS_BLOCABLES = 366;

const JOUR = /^\d{4}-\d{2}-\d{2}$/;
const ecart = (a: string, b: string) => Math.round((Date.parse(`${a}T12:00:00Z`) - Date.parse(`${b}T12:00:00Z`)) / 86_400_000);
/** Un vrai jour du calendrier : « 2026-02-31 » se lirait le 3 mars. */
const vraiJour = (d: string) => {
  const t = Date.parse(`${d}T12:00:00Z`);
  return JOUR.test(d) && Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === d;
};

/** La date demandée, si elle peut être bloquée ; sinon le code d'erreur à montrer. */
export function jourBlocable(date: unknown, aujourdhui: string): { date: string } | { code: "date_invalide" | "date_passee" | "date_lointaine" } {
  const d = String(date ?? "");
  if (!vraiJour(d)) return { code: "date_invalide" };
  const e = ecart(d, aujourdhui);
  return e < 0 ? { code: "date_passee" } : e > JOURS_BLOCABLES ? { code: "date_lointaine" } : { date: d };
}

/** Les dates bloquées lues dans les lignes `jour_bloque`, sans doublon, dans l'ordre. */
export function datesBloquees(lignes: readonly { data?: unknown }[] | null | undefined): string[] {
  const dates = (lignes ?? []).map((l) => String((l.data as { date?: unknown } | null)?.date ?? "").slice(0, 10)).filter(vraiJour);
  return [...new Set(dates)].sort();
}

/** Les jours de la semaine (0 = dimanche) où l'on peut courir dans les sept jours qui partent d'`aujourdhui`. */
export function joursLibres(joursDispo: readonly number[], bloques: readonly string[], aujourdhui: string): number[] {
  const retires = new Set(bloques.filter((d) => { const e = ecart(d, aujourdhui); return e >= 0 && e <= 6; })
    .map((d) => new Date(`${d}T12:00:00Z`).getUTCDay()));
  return joursDispo.filter((d) => !retires.has(d));
}

/**
 * La part du volume qui tient dans les jours restants. Tant qu'il reste assez de jours pour toutes ses sorties, rien
 * ne change : la séance passe à un autre jour. Sinon les sorties sans place sont ENLEVÉES avec leurs kilomètres,
 * au lieu d'être rajoutées aux autres (huit jours de fêtes ne doivent pas faire deux sorties énormes).
 */
export function partDesJoursLibres(sortiesParSemaine: number, joursDispo: number, libres: number): number {
  const habituelles = Math.min(sortiesParSemaine, joursDispo);
  return libres >= joursDispo || habituelles <= 0 || libres >= habituelles ? 1 : libres / habituelles;
}

/** Jours bloqués d'affilée à partir desquels c'est un départ, le même seuil que `ABSENCE_MIN_JOURS` (lib/coach/joursDeCourse) : en
 *  dessous, les séances se déplacent dans la semaine, le footing avant la séance dure. Choix de Pacevo. */
export const DEPART_MIN_JOURS = 5;

/**
 * LE PROCHAIN DÉPART dans les deux semaines : la première suite d'au moins `DEPART_MIN_JOURS` jours bloqués qui commence après
 * aujourd'hui. Les jours où il ne court jamais ne la coupent pas et ne comptent pas. `null` sans départ, ou s'il est déjà parti.
 * `declares` : les jours d'une absence déclarée. Le départ est alors le SIEN : un jour bloqué à part, collé devant (le 25, puis un voyage
 * dès le 26), reste un jour bloqué dont la séance passe à un autre jour. Pris dans le départ, sa séance était perdue.
 */
export function departAVenir(bloques: readonly string[], aujourdhui: string, joursDispo: readonly number[], declares: readonly string[] = []): { du: string; au: string } | null {
  const absents = new Set(declares.map((d) => ecart(d, aujourdhui)));
  const rangs = new Set(bloques.map((d) => ecart(d, aujourdhui)));
  const jamais = (n: number) => !joursDispo.includes(new Date(Date.parse(`${aujourdhui}T12:00:00Z`) + n * 86_400_000).getUTCDay());
  const jour = (n: number) => new Date(Date.parse(`${aujourdhui}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
  for (let n = 0; n <= 13; n++) {
    if (!rangs.has(n)) continue;
    const suite: number[] = [];
    for (let k = n; rangs.has(k) || (joursDispo.length > 0 && jamais(k) && k < n + JOURS_BLOCABLES); k++) if (rangs.has(k)) suite.push(k);
    // Seulement quand l'absence fait un départ à elle seule, et que les jours bloqués devant n'en font pas déjà un.
    const colle = suite.find((k) => absents.has(k)) ?? n, apres = suite.filter((k) => k >= colle).length;
    const debut = apres >= DEPART_MIN_JOURS && suite.length - apres < DEPART_MIN_JOURS ? colle : n, fin = suite[suite.length - 1];
    if (debut > 0 && debut <= 13 && suite.length >= DEPART_MIN_JOURS) return { du: jour(debut), au: jour(fin) };
    n = fin;
  }
  return null;
}

export const CHOIX_SANS_OBJECTIF = ["footings", "vitesse"] as const;
export type ChoixSansObjectif = (typeof CHOIX_SANS_OBJECTIF)[number];

/** Le choix enregistré, `null` sans réponse (le coach décide). */
export function choixSansObjectif(reglages: unknown): ChoixSansObjectif | null {
  const v = (reglages as { sansObjectif?: unknown } | null | undefined)?.sansObjectif;
  return CHOIX_SANS_OBJECTIF.find((c) => c === v) ?? null;
}
