import type { Lang } from "@/lib/i18n/translations";

/** Ce qu'on dit à l'AUTEUR d'une photo que les autres ne voient pas (encore) (02/01/2027). */
export const PHOTOS_CONTROLE_I18N: Record<Lang, { attente: string; refusee: string; aide: string; refusAide: string; envoyee: string }> = {
  fr: {
    attente: "Visible par toi seul",
    refusee: "Refusée",
    aide: "Une photo n'est montrée aux autres coureurs qu'après vérification par Pacevo. D'ici là, eux ne la voient pas.",
    refusAide: "Une photo refusée n'est pas montrée aux autres coureurs. Une question ? Écris-nous à",
    envoyee: "Photo envoyée. Les autres la verront une fois validée.",
  },
  en: {
    attente: "Visible only to you",
    refusee: "Rejected",
    aide: "A photo is shown to other runners only after Pacevo has reviewed it. Until then, they cannot see it.",
    refusAide: "A rejected photo is not shown to other runners. Any question? Write to us at",
    envoyee: "Photo sent. Others will see it once it is approved.",
  },
  de: {
    attente: "Nur für dich sichtbar",
    refusee: "Abgelehnt",
    aide: "Ein Foto wird anderen Läufern erst nach der Prüfung durch Pacevo gezeigt. Bis dahin sehen sie es nicht.",
    refusAide: "Ein abgelehntes Foto wird anderen Läufern nicht gezeigt. Fragen? Schreib uns an",
    envoyee: "Foto gesendet. Andere sehen es, sobald es freigegeben ist.",
  },
  es: {
    attente: "Solo la ves tú",
    refusee: "Rechazada",
    aide: "Una foto solo se muestra a los demás corredores después de que Pacevo la revise. Hasta entonces no la ven.",
    refusAide: "Una foto rechazada no se muestra a los demás corredores. ¿Alguna duda? Escríbenos a",
    envoyee: "Foto enviada. Los demás la verán cuando se apruebe.",
  },
  pt: {
    attente: "Só tu a vês",
    refusee: "Recusada",
    aide: "Uma foto só é mostrada aos outros corredores depois de verificada pela Pacevo. Até lá, eles não a veem.",
    refusAide: "Uma foto recusada não é mostrada aos outros corredores. Alguma dúvida? Escreve-nos para",
    envoyee: "Foto enviada. Os outros vão vê-la depois de aprovada.",
  },
};
