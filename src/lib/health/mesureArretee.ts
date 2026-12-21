import { ecartJours, FRAICHEUR_JOURS } from "@/lib/coach/recuperation";

/**
 * UNE MESURE QUI N'ARRIVE PLUS SE DIT (21/12/2026). La carte VFC datait bien sa dernière valeur, en
 * petit ; rien ne disait que la montre avait CESSÉ de l'envoyer. Vu en base ce jour-là : trois
 * coureurs sur quatre n'en recevaient plus depuis trois semaines.
 *
 * On n'avertit que si elle arrivait vraiment : au moins {@link MESURES_MIN} mesures dans les deux
 * semaines qui s'achèvent sur la dernière. Qui n'a jamais eu de VFC ne lit rien. Au-delà de
 * {@link JOURS_AVERTIS_MAX} jours, ce n'est plus une panne mais un choix (autre montre) : on se tait.
 */
export const MESURES_MIN = 5;
export const JOURS_AVERTIS_MAX = 60;

/** Le jour de la dernière mesure reçue si elle s'est arrêtée, `null` sinon. */
export function mesureArretee(dates: readonly (string | null | undefined)[], aujourdhui: string): string | null {
  const jours = [...new Set(dates.map((d) => String(d ?? "").slice(0, 10)).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)))].sort();
  const derniere = jours[jours.length - 1];
  if (!derniere) return null;
  const age = ecartJours(aujourdhui, derniere);
  if (age == null || age <= FRAICHEUR_JOURS || age > JOURS_AVERTIS_MAX) return null;
  const recentes = jours.filter((d) => (ecartJours(derniere, d) ?? Infinity) < 14).length;
  return recentes >= MESURES_MIN ? derniere : null;
}

/** Ce que le tableau de bord écrit : quelle mesure s'est arrêtée, et sa dernière date. */
export function mesuresArretees(vfc: readonly (string | null | undefined)[], sommeil: readonly (string | null | undefined)[], aujourdhui: string): { quoi: "vfc" | "sommeil" | "deux"; depuis: string } | null {
  const v = mesureArretee(vfc, aujourdhui), s = mesureArretee(sommeil, aujourdhui);
  if (v && s) return { quoi: "deux", depuis: v > s ? v : s };
  return v ? { quoi: "vfc", depuis: v } : s ? { quoi: "sommeil", depuis: s } : null;
}
