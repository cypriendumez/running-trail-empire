// ─────────────────────────────────────────────────────────────────────────────
//  LE NOM D'UNE SÉANCE, TEL QU'IL SORT DE L'APPLICATION (01/01/2027)
//
//  Une notification s'affiche sur un écran verrouillé et passe par Apple ou le navigateur ; l'objet
//  d'un e-mail et sa ligne d'aperçu se lisent dans la liste des messages. Le TITRE du plan, lui, est
//  écrit pour le coureur seul, et certains titres disent quelque chose de sa santé. La politique de
//  confidentialité (§5) promet le contraire.
//
//  ⚠️ LISTE BLANCHE, comme l'agenda (`lib/calendrier/ics`) : le nom se construit à partir du TYPE
//  canonique de la séance, jamais du titre. Un filtre de mots laisserait passer le prochain titre.
//  Un type inconnu donne « Séance ».
// ─────────────────────────────────────────────────────────────────────────────
import type { Lang } from "@/lib/i18n/base";
import { ICS_T } from "@/lib/calendrier/ics";

/** Le repos n'est pas exporté dans l'agenda : son nom n'y est donc pas. */
const REPOS: Record<Lang, string> = { fr: "Repos", en: "Rest", de: "Ruhetag", es: "Descanso", pt: "Descanso" };

export function nomNeutre(type: string | null | undefined, lang: Lang): string {
  const t = String(type ?? "").trim();
  if (/^repos/i.test(t)) return REPOS[lang] ?? REPOS.fr;
  const T = ICS_T[lang] ?? ICS_T.fr;
  return Object.hasOwn(T.types, t) ? T.types[t] : T.seance;
}

/** Les séances d'une journée (matin et soir) ; deux fois le même nom ne se dit qu'une fois. */
export function nomsNeutres(types: readonly (string | null | undefined)[], lang: Lang): string {
  return [...new Set((types.length ? types : [null]).map((t) => nomNeutre(t, lang)))].join(" + ");
}
