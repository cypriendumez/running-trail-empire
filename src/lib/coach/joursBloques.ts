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

/**
 * Les sorties qui restent avant un départ, celles des derniers jours déduites : les `k` jours bloqués qui ferment les
 * sept jours du plan sont remplacés par les `k` derniers jours courus. `null` sans départ (trois jours bloqués de suite
 * au moins, en fin de fenêtre). Jamais moins d'une : la dernière séance d'avant le départ reste.
 */
export function sortiesAvantDepart(o: { bloques: readonly string[]; aujourdhui: string; courus: readonly string[]; parSemaine: number }): number | null {
  const libres = new Set([0, 1, 2, 3, 4, 5, 6]);
  for (const d of o.bloques) libres.delete(ecart(d, o.aujourdhui));
  if (!libres.size) return null;
  const k = 6 - Math.max(...libres);
  if (k < 3) return null;
  const faits = new Set(o.courus.filter((d) => { const e = ecart(o.aujourdhui, d); return e >= 1 && e <= k; })).size;
  return Math.max(1, o.parSemaine - faits);
}

export const CHOIX_SANS_OBJECTIF = ["footings", "vitesse"] as const;
export type ChoixSansObjectif = (typeof CHOIX_SANS_OBJECTIF)[number];

/** Le choix enregistré, `null` sans réponse (le coach décide). */
export function choixSansObjectif(reglages: unknown): ChoixSansObjectif | null {
  const v = (reglages as { sansObjectif?: unknown } | null | undefined)?.sansObjectif;
  return CHOIX_SANS_OBJECTIF.find((c) => c === v) ?? null;
}
