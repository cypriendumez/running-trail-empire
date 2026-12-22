// ─────────────────────────────────────────────────────────────────────────────
//  LES MOTS DE LA VITRINE, dans les cinq langues (16/12/2026).
//
//  `computeTrophies` fabriquait ses intitulés en français en dur (« Plus longue sortie »,
//  « 1 000 km parcourus », « Semaine du 3 novembre 2026 ») et formatait ses dates et ses
//  nombres en `fr-FR` : un coureur allemand voyait les titres de section de sa vitrine
//  dans sa langue, et chaque trophée en dessous en français, virgule décimale comprise.
//  Le calcul ne change pas : seule la phrase qui l'annonce suit la langue.
// ─────────────────────────────────────────────────────────────────────────────
import type { Lang } from "@/lib/i18n/base";

export type TextesTrophees = {
  semi: string; marathon: string;
  /** `{km}` distance réelle, `{date}` jour de la sortie. */
  chronoDetail: string;
  plusLongue: string; plusGrosDeniv: string;
  /** Valeur d'un dénivelé : `{n}` mètres. */
  deniv: string;
  paliersKm: string; paliersDplus: string; totalEnregistre: string;
  serie: string; semaines: string; serieDetail: string;
  meilleureSemaine: string; semaineDu: string;
  courses: string; premiereCourse: string; derniereCourse: string; courseParDefaut: string;
  objectifAtteint: string; objectifVise: string; objectifSansVise: string; objectifParDefaut: string;
};

export const TROPHEES_T: Record<Lang, TextesTrophees> = {
  fr: {
    semi: "Semi-marathon", marathon: "Marathon",
    chronoDetail: "{km} le {date}",
    plusLongue: "Plus longue sortie", plusGrosDeniv: "Plus gros dénivelé",
    deniv: "{n} m D+",
    paliersKm: "{n} km parcourus", paliersDplus: "{n} m de D+", totalEnregistre: "Total en course à pied",
    serie: "Plus longue série", semaines: "{n} semaines", serieDetail: "Sans interruption, jusqu'au {date}",
    meilleureSemaine: "Meilleure semaine", semaineDu: "Semaine du {date}",
    courses: "Courses terminées", premiereCourse: "Première course", derniereCourse: "Dernière : {nom} le {date}", courseParDefaut: "course",
    objectifAtteint: "Objectif atteint", objectifVise: "{nom} · visé {vise} · le {date}", objectifSansVise: "{nom} · le {date}", objectifParDefaut: "objectif",
  },
  en: {
    semi: "Half marathon", marathon: "Marathon",
    chronoDetail: "{km} on {date}",
    plusLongue: "Longest run", plusGrosDeniv: "Biggest climb",
    deniv: "{n} m gain",
    paliersKm: "{n} km covered", paliersDplus: "{n} m climbed", totalEnregistre: "Total when running",
    serie: "Longest streak", semaines: "{n} weeks", serieDetail: "Unbroken, through {date}",
    meilleureSemaine: "Best week", semaineDu: "Week of {date}",
    courses: "Races finished", premiereCourse: "First race", derniereCourse: "Latest: {nom} on {date}", courseParDefaut: "race",
    objectifAtteint: "Goal achieved", objectifVise: "{nom} · target {vise} · on {date}", objectifSansVise: "{nom} · on {date}", objectifParDefaut: "goal",
  },
  de: {
    semi: "Halbmarathon", marathon: "Marathon",
    chronoDetail: "{km} am {date}",
    plusLongue: "Längster Lauf", plusGrosDeniv: "Meiste Höhenmeter",
    deniv: "{n} Hm",
    paliersKm: "{n} km gelaufen", paliersDplus: "{n} Höhenmeter", totalEnregistre: "Insgesamt beim Laufen",
    serie: "Längste Serie", semaines: "{n} Wochen", serieDetail: "Ohne Unterbrechung bis {date}",
    meilleureSemaine: "Beste Woche", semaineDu: "Woche vom {date}",
    courses: "Beendete Wettkämpfe", premiereCourse: "Erster Wettkampf", derniereCourse: "Zuletzt: {nom} am {date}", courseParDefaut: "Wettkampf",
    objectifAtteint: "Ziel erreicht", objectifVise: "{nom} · Ziel {vise} · am {date}", objectifSansVise: "{nom} · am {date}", objectifParDefaut: "Ziel",
  },
  es: {
    semi: "Medio maratón", marathon: "Maratón",
    chronoDetail: "{km} el {date}",
    plusLongue: "Salida más larga", plusGrosDeniv: "Mayor desnivel",
    deniv: "{n} m D+",
    paliersKm: "{n} km recorridos", paliersDplus: "{n} m de desnivel positivo", totalEnregistre: "Total corriendo",
    serie: "Racha más larga", semaines: "{n} semanas", serieDetail: "Sin interrupción, hasta el {date}",
    meilleureSemaine: "Mejor semana", semaineDu: "Semana del {date}",
    courses: "Carreras terminadas", premiereCourse: "Primera carrera", derniereCourse: "Última: {nom} el {date}", courseParDefaut: "carrera",
    objectifAtteint: "Objetivo cumplido", objectifVise: "{nom} · objetivo {vise} · el {date}", objectifSansVise: "{nom} · el {date}", objectifParDefaut: "objetivo",
  },
  pt: {
    semi: "Meia maratona", marathon: "Maratona",
    chronoDetail: "{km} a {date}",
    plusLongue: "Saída mais longa", plusGrosDeniv: "Maior desnível",
    deniv: "{n} m D+",
    paliersKm: "{n} km percorridos", paliersDplus: "{n} m de desnível positivo", totalEnregistre: "Total a correr",
    serie: "Série mais longa", semaines: "{n} semanas", serieDetail: "Sem interrupção, até {date}",
    meilleureSemaine: "Melhor semana", semaineDu: "Semana de {date}",
    courses: "Provas terminadas", premiereCourse: "Primeira prova", derniereCourse: "Última: {nom} a {date}", courseParDefaut: "prova",
    objectifAtteint: "Objetivo alcançado", objectifVise: "{nom} · objetivo {vise} · a {date}", objectifSansVise: "{nom} · a {date}", objectifParDefaut: "objetivo",
  },
};
