/**
 * CHERCHER UN ATHLÈTE PAR SON NOM — sans accents, sans jokers, en plusieurs mots (16/12/2026).
 *
 * Défauts constatés dans « Ajouter des amis » :
 *  · « elodie » ne trouvait pas « Élodie », ni « Lea » « Léa » : `ilike` ignore la casse,
 *    pas les accents (et la base n'a pas `unaccent` : aucun changement de schéma ici).
 *  · « % » ou « _ » tapés dans la barre étaient des JOKERS SQL : « % » listait n'importe
 *    qui, et PostgREST lit aussi « * » comme un joker.
 *  · « dupont jean » ne trouvait pas « Jean Dupont » : la chaîne entière devait figurer
 *    telle quelle dans le nom.
 *
 * La méthode : la base reçoit un motif LARGE où chaque lettre qui peut porter un accent,
 * et chaque caractère qui n'est pas une lettre ou un chiffre simple, devient « _ » (un
 * caractère quelconque, exactement un). Aucun caractère tapé n'arrive donc en joker. Le
 * serveur trie ensuite les candidats ici, mot par mot, accents retirés des deux côtés.
 */

/** Plus long qu'un nom ne l'est jamais ; au-delà, on coupe. */
export const RECHERCHE_MAX = 80;
/** Au plus 5 mots : « jean pierre dupont » suffit, un paragraphe collé non. */
const MOTS_MAX = 5;

/**
 * Les lettres que la décomposition Unicode ne ramène PAS à l'ASCII : ø, ł, đ ne portent pas
 * d'accent combinable, et ß, æ, œ sont des ligatures (relecture du 16/12/2026).
 */
const LETTRES_A_PART: Record<string, string> = { "ø": "o", "ł": "l", "đ": "d", "ħ": "h", "ı": "i", "ß": "ss", "æ": "ae", "œ": "oe", "þ": "th" };

/** Minuscules, accents retirés (é → e, ç → c, ñ → n, ü → u, ø → o, ł → l, ß → ss, æ → ae, œ → oe). */
export const sansAccents = (s: string): string =>
  s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[øłđħıßæœþ]/g, (c) => LETTRES_A_PART[c] ?? c);

/**
 * Les mots d'un nom ou d'une recherche : tout ce qui n'est ni lettre ni chiffre sépare
 * (espaces, tirets, apostrophes, et les « % », « _ », « * » qu'on taperait comme jokers).
 */
const decouper = (s: string): string[] =>
  sansAccents(s).split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/** Les mots cherchés, nettoyés ; `[]` = rien à chercher (on montre alors les suggestions). */
export function motsRecherche(q: unknown): string[] {
  if (typeof q !== "string") return [];
  return decouper(q.slice(0, RECHERCHE_MAX)).slice(0, MOTS_MAX);
}

/**
 * Lettres qui n'ont pas de variante accentuée courante : gardées telles quelles. (« d » et
 * « h » non plus : « đ » et « ħ » existent ; « t » non plus : « þ » s'écrit « th ».)
 */
const SURE = /^[bfgjkmpqrvwx0-9]$/;

/** Les paires qui peuvent venir d'UNE lettre en base (ß, æ, œ, þ) : leur longueur n'est pas sûre. */
const PAIRES_LIGATURES = /ss|ae|oe|th/g;

/** Le motif d'UN mot : « _ » par lettre incertaine, « % » à la place d'une paire ligaturable. */
function motifMot(mot: string): string {
  return mot.split(PAIRES_LIGATURES).map((morceau) => [...morceau].map((c) => (SURE.test(c) ? c : "_")).join("")).join("%");
}

/**
 * Le motif `ilike` envoyé à la base, tiré du mot le plus long (le plus sélectif).
 * Ne contient QUE `%` en bordure, `_` et des lettres ou chiffres simples : rien de ce
 * que l'athlète tape ne peut devenir un joker. `null` = rien à chercher.
 */
export function motifRecherche(mots: string[]): string | null {
  return motifsRecherche(mots)[0] ?? null;
}

/**
 * Un motif PAR MOT (les 3 plus longs), tous exigés par la base : bien plus sélectif qu'un
 * seul mot, et sans imposer l'ordre des mots (« dupont jean » trouve « Jean Dupont »).
 */
export function motifsRecherche(mots: string[]): string[] {
  return [...new Set(mots)].sort((a, b) => b.length - a.length).slice(0, 3).map((m) => `%${motifMot(m)}%`);
}

/**
 * LIRE LA RECHERCHE PAR PAGES (relecture du 16/12/2026) : jusqu'à `voulus` lignes gardées,
 * ou la fin des candidats, au plus `pages` pages de `taille`, dans l'ordre que donne `lire`
 * (stable : par identifiant). `tronque` = la borne a été atteinte alors qu'il restait des
 * candidats ; `null` = une page illisible (une panne n'est pas « personne »).
 */
export async function chercherParPages<T>(
  lire: (de: number, a: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
  garder: (ligne: T) => boolean,
  o: { voulus: number; taille: number; pages: number } = { voulus: 30, taille: 200, pages: 5 },
): Promise<{ trouves: T[]; tronque: boolean } | null> {
  const trouves: T[] = [];
  for (let p = 0; p < o.pages; p++) {
    const { data, error } = await lire(p * o.taille, (p + 1) * o.taille - 1);
    if (error) return null;
    const lignes = data ?? [];
    for (const l of lignes) {
      if (!garder(l)) continue;
      trouves.push(l);
      if (trouves.length >= o.voulus) return { trouves, tronque: false };
    }
    if (lignes.length < o.taille) return { trouves, tronque: false };
  }
  return { trouves, tronque: true };
}

/** Le nom correspond-il ? Chaque mot cherché doit figurer dans le nom, dans n'importe quel ordre. */
export function nomCorrespond(nom: unknown, mots: string[]): boolean {
  if (typeof nom !== "string" || !mots.length) return false;
  const n = decouper(nom).join(" ");
  return mots.every((m) => n.includes(m));
}

/**
 * Deux noms identiques, à la casse, aux accents et à la ponctuation près.
 *
 * ⚠️ NÉ D'UN CONSTAT EN PRODUCTION (16/12/2026) : connecté, Cyprien voyait « Cyprien Dumez —
 * Suivre » dans SES suggestions. Son propre identifiant était bien écarté : c'était un
 * SECOND compte au même nom (inscription par un autre moyen). Pour un débutant, une carte
 * à son propre nom ressemble à un bug, et le suivre ne sert à rien. Les suggestions
 * écartent donc tout homonyme de soi ; la recherche par nom le trouve toujours (un vrai
 * homonyme reste joignable).
 */
export function memeNom(a: unknown, b: unknown): boolean {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const x = decouper(a).join(" ");
  return x !== "" && x === decouper(b).join(" ");
}
