// Textes de la liste des montres et services (5 langues). Tutoiement, phrases courtes.
import type { Lang } from "@/lib/i18n/base";

type Cles =
  | "montres" | "services" | "pasEncore" | "pasEncoreAide" | "seances" | "sante" | "plan"
  | "relier" | "reliee" | "illisible" | "gerer" | "fermer" | "direct" | "parIntervals" | "parCompanion" | "intervalsLui"
  | "arrive" | "seancesD" | "santeD" | "planD" | "sansPlan" | "sansSante" | "aRelierTitre";

export const LISTE_I18N: Record<Lang, Record<Cles, string>> = {
  fr: {
    montres: "Montres et compteurs", services: "Services", pasEncore: "Pas encore disponibles",
    pasEncoreAide: "Pacevo ne sait pas encore les relier.",
    seances: "Séances", sante: "santé", plan: "plan",
    relier: "Relier", reliee: "Reliée", illisible: "État inconnu", gerer: "Voir la liaison {nom}", fermer: "Fermer",
    intervalsLui: "Un service gratuit qui rassemble les données de ta montre. Il faut y avoir un compte.",
    direct: "En direct, sans autre compte.", parIntervals: "Passe par Intervals.icu, un service gratuit.",
    parCompanion: "Passe par l'app iPhone Intervals.icu Companion.",
    arrive: "Ce que Pacevo reçoit", seancesD: "Tes sorties, après chaque séance", santeD: "Sommeil, VFC et fréquence cardiaque de repos",
    planD: "Tes séances prévues s'affichent au poignet", sansPlan: "Tes séances prévues restent dans Pacevo", sansSante: "Pas de sommeil ni de VFC",
    aRelierTitre: "Relier {nom}",
  },
  en: {
    montres: "Watches and bike computers", services: "Services", pasEncore: "Not available yet",
    pasEncoreAide: "Pacevo can't link these yet.",
    seances: "Workouts", sante: "health", plan: "plan",
    relier: "Link", reliee: "Linked", illisible: "Status unknown", gerer: "See the {nom} link", fermer: "Close",
    intervalsLui: "A free service that gathers your watch data. You need an account there.",
    direct: "Direct, no other account needed.", parIntervals: "Goes through Intervals.icu, a free service.",
    parCompanion: "Goes through the Intervals.icu Companion iPhone app.",
    arrive: "What Pacevo receives", seancesD: "Your runs, after each workout", santeD: "Sleep, HRV and resting heart rate",
    planD: "Your planned workouts show on your wrist", sansPlan: "Your planned workouts stay in Pacevo", sansSante: "No sleep or HRV",
    aRelierTitre: "Link {nom}",
  },
  de: {
    montres: "Uhren und Radcomputer", services: "Dienste", pasEncore: "Noch nicht verfügbar",
    pasEncoreAide: "Pacevo kann sie noch nicht verbinden.",
    seances: "Einheiten", sante: "Gesundheit", plan: "Plan",
    relier: "Verbinden", reliee: "Verbunden", illisible: "Status unbekannt", gerer: "Verbindung mit {nom} ansehen", fermer: "Schließen",
    intervalsLui: "Ein kostenloser Dienst, der die Daten deiner Uhr sammelt. Du brauchst dort ein Konto.",
    direct: "Direkt, ohne weiteres Konto.", parIntervals: "Läuft über Intervals.icu, einen kostenlosen Dienst.",
    parCompanion: "Läuft über die iPhone-App Intervals.icu Companion.",
    arrive: "Was Pacevo erhält", seancesD: "Deine Läufe, nach jeder Einheit", santeD: "Schlaf, HRV und Ruhepuls",
    planD: "Deine geplanten Einheiten erscheinen am Handgelenk", sansPlan: "Deine geplanten Einheiten bleiben in Pacevo", sansSante: "Weder Schlaf noch HRV",
    aRelierTitre: "{nom} verbinden",
  },
  es: {
    montres: "Relojes y ciclocomputadores", services: "Servicios", pasEncore: "Aún no disponibles",
    pasEncoreAide: "Pacevo todavía no puede vincularlos.",
    seances: "Sesiones", sante: "salud", plan: "plan",
    relier: "Vincular", reliee: "Vinculado", illisible: "Estado desconocido", gerer: "Ver la conexión con {nom}", fermer: "Cerrar",
    intervalsLui: "Un servicio gratuito que reúne los datos de tu reloj. Necesitas una cuenta allí.",
    direct: "Directo, sin otra cuenta.", parIntervals: "Pasa por Intervals.icu, un servicio gratuito.",
    parCompanion: "Pasa por la app de iPhone Intervals.icu Companion.",
    arrive: "Lo que recibe Pacevo", seancesD: "Tus salidas, después de cada sesión", santeD: "Sueño, VFC y frecuencia cardíaca en reposo",
    planD: "Tus sesiones previstas aparecen en la muñeca", sansPlan: "Tus sesiones previstas se quedan en Pacevo", sansSante: "Sin sueño ni VFC",
    aRelierTitre: "Vincular {nom}",
  },
  pt: {
    montres: "Relógios e ciclocomputadores", services: "Serviços", pasEncore: "Ainda não disponíveis",
    pasEncoreAide: "O Pacevo ainda não consegue ligá-los.",
    seances: "Treinos", sante: "saúde", plan: "plano",
    relier: "Ligar", reliee: "Ligado", illisible: "Estado desconhecido", gerer: "Ver a ligação {nom}", fermer: "Fechar",
    intervalsLui: "Um serviço gratuito que reúne os dados do teu relógio. Precisas de ter lá uma conta.",
    direct: "Direto, sem outra conta.", parIntervals: "Passa pelo Intervals.icu, um serviço gratuito.",
    parCompanion: "Passa pela app de iPhone Intervals.icu Companion.",
    arrive: "O que o Pacevo recebe", seancesD: "As tuas saídas, depois de cada treino", santeD: "Sono, VFC e frequência cardíaca em repouso",
    planD: "Os teus treinos previstos aparecem no pulso", sansPlan: "Os teus treinos previstos ficam no Pacevo", sansSante: "Sem sono nem VFC",
    aRelierTitre: "Ligar {nom}",
  },
};
