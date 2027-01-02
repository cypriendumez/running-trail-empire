/**
 * LES TEXTES RÉDIGÉS PAR IA SONT EN PAUSE (décidé avec Cyprien le 02/01/2027).
 *
 * L'analyse rédigée d'une séance, le bilan de la semaine, les conseils, le chat du coach, l'assistant et la
 * recherche d'une heure de départ changent de fournisseur. En attendant, aucune donnée d'un coureur ne part chez
 * l'ancien. Le plan, la montre, les analyses calculées et les analyses de séance déjà écrites ne changent pas.
 * Un bilan de la semaine, un avis ou une séance du jour déjà rédigés restent en base mais ne sont pas montrés dans l'application : ils
 * ne valent que quelques jours.
 *
 * UN SEUL INTERRUPTEUR, lu par les portes de `lib/ai/accordIA` et par l'assistant. L'accord de chacun reste
 * enregistré tel quel ; il peut toujours être retiré, mais aucun nouvel oui n'est pris pendant la pause.
 * Pour rouvrir : passer `pause` à `false`, en même temps que le nouveau fournisseur et son texte d'accord.
 *
 * Module sans dépendance : il est aussi lu par le navigateur.
 */
let pause = true;

export const textesIAEnPause = (): boolean => pause;

/** Réservé aux tests : rejouer l'état ouvert. */
export function _fixerPauseIA(valeur: boolean): void { pause = valeur; }
