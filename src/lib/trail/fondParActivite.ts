import type { IdFond } from "@/lib/courses/fondsCarte";

/**
 * LE FOND DE CARTE PAR DÉFAUT, SELON L'ACTIVITÉ (Cyprien, 30/11/2026).
 *
 * « Pour la montagne, pour le trail, mets plutôt l'IGN. » Comparé le 30/11 sur Chamonix
 * (Brévent, z14) : le Plan IGN montre relief ombré, courbes de niveau, sentiers, cotes et
 * lieux-dits ; le plan Pacevo (OpenFreeMap) n'y montre presque rien. En ville, le plan
 * Pacevo reste plus lisible.
 *
 * ⚠️ L'IGN NE COUVRE QUE LA FRANCE. Hors de France, `fondsDisponibles` ne le propose pas et
 * l'écran retombe sur le premier fond disponible (le plan Pacevo) : jamais une carte vide.
 * ⚠️ C'EST UN DÉFAUT, PAS UNE CONTRAINTE : un fond choisi à la main n'est plus jamais
 * remplacé quand on change d'activité.
 */
export const ACTIVITES_MONTAGNE = ["trail", "marche", "vtt"] as const;

export function fondParDefaut(activite: string): IdFond {
  return (ACTIVITES_MONTAGNE as readonly string[]).includes(activite) ? "ign-plan" : "plan";
}
