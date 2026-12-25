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
  | "trop_lourd" | "format" | "indisponible" | "enregistrement" | "lecture" | "suppression"
  | "rien_efface" | "en_partie" | "en_partie_resilie" | "note_vide"
  | "nom_requis" | "heure_invalide" | "distance_invalide" | "date_invalide" | "date_passee" | "date_lointaine" | "temps_invalide"
  | "montre_requise" | "introuvable" | "absence_ordre" | "absence_longue" | "absence_chevauche";

export const CODES_ERREUR: Record<Lang, Record<CodeErreur, string>> = {
  fr: {
    absence_ordre: "La fin de l'absence doit tomber après son début.", absence_longue: "Une absence dure 90 jours au plus.", absence_chevauche: "Tu as déjà une absence sur ces dates : modifie tes dates, ou annule d'abord l'autre absence.",
    montre_requise: "Connecte ta montre (intervals.icu) pour voir le détail de cette séance.", introuvable: "Séance introuvable.",
    trop_lourd: "Fichier trop lourd (max {max} Mo).",
    rien_efface: "Suppression impossible pour l'instant : rien n'a été effacé, ton compte est intact. Réessaie dans un instant, ou écris-nous.", en_partie: "Suppression interrompue avant la fin : ton compte existe encore, mais ta photo, tes pièces jointes ou ton inscription à la lettre ont pu être déjà effacées. Réessaie pour terminer, ou écris-nous.", en_partie_resilie: "Suppression interrompue avant la fin : ton compte existe encore, mais ta photo, tes pièces jointes ou ton inscription à la lettre ont pu être déjà effacées. Réessaie pour terminer, ou écris-nous. Ton abonnement est déjà résilié : tu ne seras plus prélevé.", note_vide: "La note est vide.", format: "Format de fichier non accepté.",
    indisponible: "Envoi de fichiers indisponible pour le moment.", enregistrement: "Enregistrement impossible. Réessaie dans un instant.",
    suppression: "Suppression impossible. Réessaie dans un instant.",
    lecture: "Lecture impossible. Réessaie dans un instant.", nom_requis: "Indique le nom de la course.",
    heure_invalide: "Heure de départ illisible (ex. 9h30).", distance_invalide: "Distance invalide.", date_invalide: "Date invalide.",
    date_passee: "Cette date est déjà passée.", date_lointaine: "Date trop lointaine.", temps_invalide: "Temps visé invalide (hh:mm:ss).",
  },
  en: {
    absence_ordre: "The end of the absence must come after its start.", absence_longue: "An absence can last 90 days at most.", absence_chevauche: "You already have an absence on these dates: change your dates, or cancel the other absence first.",
    montre_requise: "Connect your watch (intervals.icu) to see the details of this session.", introuvable: "Session not found.",
    trop_lourd: "File too large (max {max} MB).",
    rien_efface: "Deletion isn't possible right now: nothing has been erased, your account is intact. Try again in a moment, or write to us.", en_partie: "Deletion stopped before the end: your account still exists, but your photo, your attachments or your newsletter subscription may already have been erased. Try again to finish, or write to us.", en_partie_resilie: "Deletion stopped before the end: your account still exists, but your photo, your attachments or your newsletter subscription may already have been erased. Try again to finish, or write to us. Your subscription is already cancelled: you won't be charged again.", note_vide: "The note is empty.", format: "File format not accepted.",
    indisponible: "File upload is unavailable right now.", enregistrement: "Couldn't save. Try again in a moment.",
    suppression: "Couldn't delete. Try again in a moment.",
    lecture: "Couldn't load. Try again in a moment.", nom_requis: "Enter the race name.",
    heure_invalide: "Start time not readable (e.g. 9:30).", distance_invalide: "Invalid distance.", date_invalide: "Invalid date.",
    date_passee: "This date has already passed.", date_lointaine: "Date too far ahead.", temps_invalide: "Invalid target time (hh:mm:ss).",
  },
  de: {
    absence_ordre: "Das Ende der Abwesenheit muss nach ihrem Beginn liegen.", absence_longue: "Eine Abwesenheit dauert höchstens 90 Tage.", absence_chevauche: "Du hast an diesen Tagen schon eine Abwesenheit: Ändere deine Daten oder lösche zuerst die andere Abwesenheit.",
    montre_requise: "Verbinde deine Uhr (intervals.icu), um die Details dieser Einheit zu sehen.", introuvable: "Einheit nicht gefunden.",
    trop_lourd: "Datei zu groß (max. {max} MB).",
    rien_efface: "Löschen gerade nicht möglich: Nichts wurde gelöscht, dein Konto ist unverändert. Versuch es gleich noch einmal oder schreib uns.", en_partie: "Löschen vor dem Ende abgebrochen: Dein Konto besteht noch, aber dein Foto, deine Anhänge oder dein Newsletter-Abo können schon gelöscht sein. Versuch es erneut, um es abzuschließen, oder schreib uns.", en_partie_resilie: "Löschen vor dem Ende abgebrochen: Dein Konto besteht noch, aber dein Foto, deine Anhänge oder dein Newsletter-Abo können schon gelöscht sein. Versuch es erneut, um es abzuschließen, oder schreib uns. Dein Abo ist bereits gekündigt: Es wird nichts mehr abgebucht.", note_vide: "Die Notiz ist leer.", format: "Dateiformat nicht akzeptiert.",
    indisponible: "Datei-Upload gerade nicht verfügbar.", enregistrement: "Speichern nicht möglich. Versuch es gleich noch einmal.",
    suppression: "Löschen nicht möglich. Versuch es gleich noch einmal.",
    lecture: "Laden nicht möglich. Versuch es gleich noch einmal.", nom_requis: "Gib den Namen des Wettkampfs ein.",
    heure_invalide: "Startzeit nicht lesbar (z. B. 9:30).", distance_invalide: "Ungültige Distanz.", date_invalide: "Ungültiges Datum.",
    date_passee: "Dieses Datum liegt schon in der Vergangenheit.", date_lointaine: "Datum zu weit in der Zukunft.", temps_invalide: "Ungültige Zielzeit (hh:mm:ss).",
  },
  es: {
    absence_ordre: "El final de la ausencia debe ser posterior a su inicio.", absence_longue: "Una ausencia dura 90 días como máximo.", absence_chevauche: "Ya tienes una ausencia en esas fechas: cambia tus fechas o anula antes la otra ausencia.",
    montre_requise: "Conecta tu reloj (intervals.icu) para ver el detalle de esta sesión.", introuvable: "Sesión no encontrada.",
    trop_lourd: "Archivo demasiado grande (máx. {max} MB).",
    rien_efface: "No se puede eliminar ahora: no se ha borrado nada, tu cuenta está intacta. Inténtalo de nuevo en un momento o escríbenos.", en_partie: "Eliminación interrumpida antes del final: tu cuenta sigue existiendo, pero tu foto, tus adjuntos o tu suscripción a la newsletter pueden haberse borrado ya. Inténtalo de nuevo para terminar o escríbenos.", en_partie_resilie: "Eliminación interrumpida antes del final: tu cuenta sigue existiendo, pero tu foto, tus adjuntos o tu suscripción a la newsletter pueden haberse borrado ya. Inténtalo de nuevo para terminar o escríbenos. Tu suscripción ya está cancelada: no se te cobrará más.", note_vide: "La nota está vacía.", format: "Formato de archivo no aceptado.",
    indisponible: "El envío de archivos no está disponible ahora.", enregistrement: "No se pudo guardar. Inténtalo de nuevo en un momento.",
    suppression: "No se pudo eliminar. Inténtalo de nuevo en un momento.",
    lecture: "No se pudo cargar. Inténtalo de nuevo en un momento.", nom_requis: "Indica el nombre de la carrera.",
    heure_invalide: "Hora de salida ilegible (ej. 9:30).", distance_invalide: "Distancia no válida.", date_invalide: "Fecha no válida.",
    date_passee: "Esta fecha ya ha pasado.", date_lointaine: "Fecha demasiado lejana.", temps_invalide: "Tiempo objetivo no válido (hh:mm:ss).",
  },
  pt: {
    absence_ordre: "O fim da ausência tem de ser depois do início.", absence_longue: "Uma ausência dura 90 dias no máximo.", absence_chevauche: "Já tens uma ausência nessas datas: muda as tuas datas ou anula primeiro a outra ausência.",
    montre_requise: "Liga o teu relógio (intervals.icu) para ver o detalhe desta sessão.", introuvable: "Sessão não encontrada.",
    trop_lourd: "Ficheiro demasiado grande (máx. {max} MB).",
    rien_efface: "Não é possível apagar agora: nada foi apagado, a tua conta está intacta. Tenta de novo daqui a pouco ou escreve-nos.", en_partie: "Eliminação interrompida antes do fim: a tua conta ainda existe, mas a tua foto, os teus anexos ou a tua subscrição da newsletter podem já ter sido apagados. Tenta de novo para terminar ou escreve-nos.", en_partie_resilie: "Eliminação interrompida antes do fim: a tua conta ainda existe, mas a tua foto, os teus anexos ou a tua subscrição da newsletter podem já ter sido apagados. Tenta de novo para terminar ou escreve-nos. A tua subscrição já está cancelada: não voltarás a ser cobrado.", note_vide: "A nota está vazia.", format: "Formato de ficheiro não aceite.",
    indisponible: "O envio de ficheiros não está disponível agora.", enregistrement: "Não foi possível guardar. Tenta de novo daqui a pouco.",
    suppression: "Não foi possível apagar. Tenta de novo daqui a pouco.",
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
  const r = (reponse && typeof reponse === "object" ? reponse : {}) as { code?: unknown; error?: unknown; max?: unknown };
  const table = CODES_ERREUR[lang as Lang] ?? CODES_ERREUR.fr;
  if (typeof r.code === "string" && r.code in table) {
    const texte = table[r.code as CodeErreur];
    // `{max}` : la limite que la route a appliquée (5 Mo une photo, 10 Mo une pièce jointe).
    // Sans elle, on retire la parenthèse plutôt que d'inventer un chiffre.
    return typeof r.max === "number" && Number.isFinite(r.max)
      ? texte.replace("{max}", String(r.max))
      : texte.replace(/\s*\([^()]*\{max\}[^()]*\)/, "");
  }
  return erreurServeur(r.error, lang, repli);
}
