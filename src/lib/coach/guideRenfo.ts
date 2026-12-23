/**
 * LE GUIDE D'EXERCICES DU CALENDRIER NE S'AFFICHE PAS SOUS UN RENFORCEMENT SANS SAUT (23/12/2026, @HeadCoach).
 *
 * Sous chaque jour de renforcement, le calendrier montrait un guide général (`RenfoGuide`) : « Squat jump 3 × 10 »,
 * « Fente sautée », « Box jumps », mountain climbers. Une coureuse enceinte lisait « Aucun saut dans cette séance »
 * puis, juste dessous, « saut explosif » ; une personne en attente de l'avis d'un médecin lisait « Rien d'explosif »
 * au-dessus des mêmes exercices. Le texte du plan dit ce qui est prescrit : quand il exclut les sauts, le guide
 * général se tait.
 *
 * La règle se lit sur le texte CANONIQUE FRANÇAIS de la séance (celui que la montre analyse aussi), avant sa
 * traduction pour l'affichage : renforcement sans saut (`PLAN_T.fr.renfoSansSaut`), renforcement de récupération
 * après une course (`renfoRecup`), renforcement doux en attendant l'avis d'un médecin, et la phrase que les consignes
 * du kiné ajoutent à un renforcement quand l'intensité est interdite (« Consigne de ton kiné : aucun saut ni
 * bondissement. », lib/coach/consignesPlan). Cette dernière s'écrit en MINUSCULES au milieu d'une phrase : la
 * comparaison ignore donc la casse (3e relecture du 23/12/2026 : le guide restait affiché sous cette consigne).
 * `tests/sante-questionnaire.test.ts` vérifie que chacun de ces textes porte une de ces marques, et pas les autres.
 */
export const MARQUES_SANS_SAUT_FR = ["SANS SAUT", "Aucun saut", "Rien d'explosif"] as const;

export function guideRenfoAffiche(detailFr: string | null | undefined): boolean {
  const d = (detailFr ?? "").toLowerCase();
  return !MARQUES_SANS_SAUT_FR.some((m) => d.includes(m.toLowerCase()));
}
