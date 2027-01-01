/**
 * LES CLASSEMENTS DES ANNÉES PASSÉES, RÉUNIS AVANT ÉCRITURE (29/12/2026).
 *
 * Deux règles nées de la demande de l’éditeur de Le-Sportif.com :
 *   - aucun lien vers un site interdit de lien ne revient en base, même s'il dort dans les
 *     fichiers repris chaque semaine ;
 *   - un site qu'on ne LIT plus (liste d'opposition) ne fait pas PERDRE les liens déjà connus.
 */
import { fusionEditions, type EditionResultats } from "./editionsResultats";
import { sansLienInterdit } from "./lienPropre";
import { siteExclu } from "./robot";

export function reunirEditions(deA: EditionResultats[], deB: EditionResultats[], enBase: unknown): EditionResultats[] {
  const permises = (l: EditionResultats[]) => l.filter((e) => sansLienInterdit(e.url));
  const gardees = (Array.isArray(enBase) ? enBase as EditionResultats[] : [])
    .filter((e) => typeof e?.url === "string" && Number.isInteger(e.annee) && siteExclu(e.url));
  return fusionEditions(permises(deA), permises(deB), permises(gardees));
}
