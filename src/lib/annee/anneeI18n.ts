import type { Lang } from "@/lib/i18n/base";

export type TextesAnnee = {
  titre: string; voir: string; retour: string; anneeAvant: string; anneeApres: string;
  km: string; sortie: string; sorties: string; heures: string; denivele: string;
  chronos: string; records: string; moisFort: string; depart: string; departDetail: string;
  autre: string; autres: string; vide: string; panne: string; regle: string;
};

/** « Ton année » : le récapitulatif annuel du profil. `{annee}`, `{n}` sont remplis par `fill`. */
export const ANNEE_T: Record<Lang, TextesAnnee> = {
  fr: {
    titre: "Ton année {annee}", voir: "Voir mon année", retour: "Profil", anneeAvant: "Année {annee}", anneeApres: "Année {annee}",
    km: "km courus", sortie: "sortie", sorties: "sorties", heures: "de course", denivele: "m de dénivelé",
    chronos: "Tes meilleurs chronos de l'année", records: "Tes records de l'année", moisFort: "Ton plus gros mois", depart: "Ton départ préféré", departDetail: "{n} sorties",
    autre: "1 séance dans un autre sport, comptée à part.", autres: "{n} séances dans d'autres sports, comptées à part.", vide: "Aucune sortie de course enregistrée en {annee}.", panne: "Tes séances n'ont pas pu être lues. Réessaie dans un moment.",
    regle: "Course à pied seulement. Un chrono compte si la sortie fait cette distance, ou jusqu'à 6 % de plus.",
  },
  en: {
    titre: "Your {annee}", voir: "See my year", retour: "Profile", anneeAvant: "Year {annee}", anneeApres: "Year {annee}",
    km: "km run", sortie: "run", sorties: "runs", heures: "of running", denivele: "m of climbing",
    chronos: "Your best times of the year", records: "Your records of the year", moisFort: "Your biggest month", depart: "Your favourite start", departDetail: "{n} runs",
    autre: "1 session in another sport, counted separately.", autres: "{n} sessions in other sports, counted separately.", vide: "No run recorded in {annee}.", panne: "Your sessions could not be read. Try again in a moment.",
    regle: "Running only. A time counts if the run is that distance, or up to 6% longer.",
  },
  de: {
    titre: "Dein Jahr {annee}", voir: "Mein Jahr ansehen", retour: "Profil", anneeAvant: "Jahr {annee}", anneeApres: "Jahr {annee}",
    km: "km gelaufen", sortie: "Lauf", sorties: "Läufe", heures: "Laufzeit", denivele: "Höhenmeter",
    chronos: "Deine besten Zeiten des Jahres", records: "Deine Rekorde des Jahres", moisFort: "Dein stärkster Monat", depart: "Dein liebster Startort", departDetail: "{n} Läufe",
    autre: "1 Einheit in einer anderen Sportart, getrennt gezählt.", autres: "{n} Einheiten in anderen Sportarten, getrennt gezählt.", vide: "Kein Lauf in {annee} aufgezeichnet.", panne: "Deine Einheiten konnten nicht gelesen werden. Versuch es gleich noch einmal.",
    regle: "Nur Laufen. Eine Zeit zählt, wenn der Lauf genau diese Distanz hat oder bis zu 6 % länger ist.",
  },
  es: {
    titre: "Tu año {annee}", voir: "Ver mi año", retour: "Perfil", anneeAvant: "Año {annee}", anneeApres: "Año {annee}",
    km: "km corridos", sortie: "salida", sorties: "salidas", heures: "corriendo", denivele: "m de desnivel",
    chronos: "Tus mejores marcas del año", records: "Tus récords del año", moisFort: "Tu mes más fuerte", depart: "Tu punto de salida favorito", departDetail: "{n} salidas",
    autre: "1 sesión de otro deporte, contada aparte.", autres: "{n} sesiones de otros deportes, contadas aparte.", vide: "Ninguna salida registrada en {annee}.", panne: "No se han podido leer tus sesiones. Inténtalo de nuevo en un momento.",
    regle: "Solo carrera a pie. Una marca cuenta si la salida tiene esa distancia, o hasta un 6 % más.",
  },
  pt: {
    titre: "O teu ano {annee}", voir: "Ver o meu ano", retour: "Perfil", anneeAvant: "Ano {annee}", anneeApres: "Ano {annee}",
    km: "km corridos", sortie: "saída", sorties: "saídas", heures: "a correr", denivele: "m de desnível",
    chronos: "Os teus melhores tempos do ano", records: "Os teus recordes do ano", moisFort: "O teu mês mais forte", depart: "O teu ponto de partida preferido", departDetail: "{n} saídas",
    autre: "1 treino de outro desporto, contado à parte.", autres: "{n} treinos de outros desportos, contados à parte.", vide: "Nenhuma saída registada em {annee}.", panne: "Não foi possível ler os teus treinos. Tenta de novo daqui a pouco.",
    regle: "Só corrida. Um tempo conta se a saída tiver essa distância, ou até 6 % mais.",
  },
};
