import type { Lang } from "@/lib/i18n/translations";

/**
 * LE MESSAGE D'ERREUR D'UNE ROUTE, TEL QU'ON PEUT LE MONTRER AU COUREUR.
 *
 * ⚠️ CONSTAT DU 16/12/2026 : les routes d'API répondent `{ error: "Objectif non enregistré.
 * Réessaie dans un instant." }`, en français, quelle que soit la langue du coureur, et une
 * trentaine d'écrans faisaient `toast.error(j.error || repli)` : un coureur allemand lisait
 * le français du serveur, alors que l'écran avait un repli traduit sous la main. D'autres
 * routes répondent un CODE (`accord_sante_requis`, `Unauthorized`), ou pire le texte brut de
 * Postgres ou du Storage (« duplicate key value violates… », « JWT expired »), qu'aucun
 * coureur ne devrait lire, même en français.
 *
 * Règles :
 *   1. Un CODE connu (`{ code: "distance_invalide" }`) se traduit dans les 5 langues : c'est
 *      ainsi qu'une route garde un message précis pour tout le monde (`messageApi`).
 *   2. Sinon, le texte du serveur ne s'affiche qu'à un francophone, et seulement si c'est une
 *      phrase française écrite à la main : jamais un code, jamais un message technique anglais.
 *   3. Sinon, le repli traduit de l'écran.
 */

export type CodeErreur =
  | "trop_lourd" | "format" | "indisponible" | "enregistrement" | "lecture"
  | "nom_requis" | "heure_invalide" | "distance_invalide" | "date_invalide" | "date_passee" | "date_lointaine" | "temps_invalide";

export const CODES_ERREUR: Record<Lang, Record<CodeErreur, string>> = {
  fr: {
    trop_lourd: "Fichier trop lourd.", format: "Format de fichier non accepté.",
    indisponible: "Envoi de fichiers indisponible pour le moment.", enregistrement: "Enregistrement impossible. Réessaie dans un instant.",
    lecture: "Lecture impossible. Réessaie dans un instant.", nom_requis: "Indique le nom de la course.",
    heure_invalide: "Heure de départ illisible (ex. 9h30).", distance_invalide: "Distance invalide.", date_invalide: "Date invalide.",
    date_passee: "Cette date est déjà passée.", date_lointaine: "Date trop lointaine.", temps_invalide: "Temps visé invalide (hh:mm:ss).",
  },
  en: {
    trop_lourd: "File too large.", format: "File format not accepted.",
    indisponible: "File upload is unavailable right now.", enregistrement: "Couldn't save. Try again in a moment.",
    lecture: "Couldn't load. Try again in a moment.", nom_requis: "Enter the race name.",
    heure_invalide: "Start time not readable (e.g. 9:30).", distance_invalide: "Invalid distance.", date_invalide: "Invalid date.",
    date_passee: "This date has already passed.", date_lointaine: "Date too far ahead.", temps_invalide: "Invalid target time (hh:mm:ss).",
  },
  de: {
    trop_lourd: "Datei zu groß.", format: "Dateiformat nicht akzeptiert.",
    indisponible: "Datei-Upload gerade nicht verfügbar.", enregistrement: "Speichern nicht möglich. Versuch es gleich noch einmal.",
    lecture: "Laden nicht möglich. Versuch es gleich noch einmal.", nom_requis: "Gib den Namen des Wettkampfs ein.",
    heure_invalide: "Startzeit nicht lesbar (z. B. 9:30).", distance_invalide: "Ungültige Distanz.", date_invalide: "Ungültiges Datum.",
    date_passee: "Dieses Datum liegt schon in der Vergangenheit.", date_lointaine: "Datum zu weit in der Zukunft.", temps_invalide: "Ungültige Zielzeit (hh:mm:ss).",
  },
  es: {
    trop_lourd: "Archivo demasiado grande.", format: "Formato de archivo no aceptado.",
    indisponible: "El envío de archivos no está disponible ahora.", enregistrement: "No se pudo guardar. Inténtalo de nuevo en un momento.",
    lecture: "No se pudo cargar. Inténtalo de nuevo en un momento.", nom_requis: "Indica el nombre de la carrera.",
    heure_invalide: "Hora de salida ilegible (ej. 9:30).", distance_invalide: "Distancia no válida.", date_invalide: "Fecha no válida.",
    date_passee: "Esta fecha ya ha pasado.", date_lointaine: "Fecha demasiado lejana.", temps_invalide: "Tiempo objetivo no válido (hh:mm:ss).",
  },
  pt: {
    trop_lourd: "Ficheiro demasiado grande.", format: "Formato de ficheiro não aceite.",
    indisponible: "O envio de ficheiros não está disponível agora.", enregistrement: "Não foi possível guardar. Tenta de novo daqui a pouco.",
    lecture: "Não foi possível carregar. Tenta de novo daqui a pouco.", nom_requis: "Indica o nome da prova.",
    heure_invalide: "Hora de partida ilegível (ex. 9:30).", distance_invalide: "Distância inválida.", date_invalide: "Data inválida.",
    date_passee: "Esta data já passou.", date_lointaine: "Data demasiado distante.", temps_invalide: "Tempo alvo inválido (hh:mm:ss).",
  },
};

/** Le texte brut d'une base, d'un stockage ou d'une bibliothèque : jamais à l'écran. */
const TECHNIQUE = /duplicate key|violates|permission denied|row-level security|\bjwt\b|\bPGRST\d*|\brelation "|\bcolumn "|syntax error|\btimeout\b|timed out|ECONN|ENOTFOUND|fetch failed|\b\w*Error\b|\bundefined\b|\bnull\b|\bstack\b|\bat \S+ \(/i;
/** Une phrase anglaise (sans un mot français) : le texte d'un service tiers, pas le nôtre. */
const ANGLAIS = /\b(the|is|are|not|of|to|failed|invalid|expired|exceeded|denied|already|unable|cannot|could|must|found)\b/i;
const FRANCAIS = /[àâäéèêëîïôöùûüçœ]|\b(le|la|les|de|des|du|un|une|est|pas|ne|et|ta|ton|tes|réessaie)\b/i;

export function erreurServeur(erreur: unknown, lang: Lang | string, repli: string): string {
  if (lang !== "fr") return repli;
  if (typeof erreur !== "string") return repli;
  const t = erreur.trim();
  // Un seul « mot » (lettres accentuées comprises, chiffres, `_ . -`) est un code, pas une
  // phrase : `accord_sante_requis`, `Unauthorized`, `trop_lourd`, `Échec`.
  if (!t || /^[\p{L}\p{N}_.-]+$/u.test(t)) return repli;
  if (TECHNIQUE.test(t)) return repli;
  if (ANGLAIS.test(t) && !FRANCAIS.test(t)) return repli;
  return t;
}

/** Une réponse d'API entière (`{ code?, error? }`) : son code traduit, sinon `erreurServeur`. */
export function messageApi(reponse: unknown, lang: Lang | string, repli: string): string {
  const r = (reponse && typeof reponse === "object" ? reponse : {}) as { code?: unknown; error?: unknown };
  const table = CODES_ERREUR[lang as Lang] ?? CODES_ERREUR.fr;
  if (typeof r.code === "string" && r.code in table) return table[r.code as CodeErreur];
  return erreurServeur(r.error, lang, repli);
}
