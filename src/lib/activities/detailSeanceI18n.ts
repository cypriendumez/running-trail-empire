// ─────────────────────────────────────────────────────────────────────────────
//  LE DÉTAIL D'UNE SÉANCE (bloc intervals.icu), dans les cinq langues (17/12/2026).
//
//  Constaté sur pacevo.fr, compte réglé en anglais : toute la moitié haute de
//  /dashboard/activite restait en français écrit en dur (« Retour au tableau de bord »,
//  « Mardi 15 décembre 2026 », « Charge & intensité », « Temps par zone de fréquence
//  cardiaque », le tableau des tours…), sous une interface anglaise. Le composant
//  (`components/admin/SessionDetail`) venait de l'espace coach, en français seul, et
//  avait été réutilisé tel quel pour le coureur.
//
//  Table importable par le navigateur : elle ne tire que le TYPE `Lang`, pas le
//  dictionnaire `T` (voir `lib/i18n/base`).
// ─────────────────────────────────────────────────────────────────────────────
import type { Lang } from "@/lib/i18n/base";

export type TextesDetailSeance = {
  retourClient: string; retourAdmin: string; seance: string; chargement: string; echec: string;
  // Chiffres clés de l'en-tête
  distance: string; duree: string; allure: string; vitesse: string; charge: string; fcMoy: string; dPlus: string;
  // Titres des panneaux
  sChargeIntensite: string; sCardio: string; sAllureVitesse: string; sPuissance: string; sCadenceFoulee: string;
  sForme: string; sDenivele: string; sTemps: string; sConditions: string;
  // Cases des panneaux
  chargeTss: string; intensite: string; trimp: string; chargeFc: string; polarisation: string; teAerobie: string;
  fcMoyenne: string; fcMax: string; fcRepos: string; lthr: string; decrochage: string;
  allureMoy: string; allureGap: string; vitesseMoy: string; vitesseMax: string;
  puissanceMoy: string; puissanceMax: string; puissanceNp: string;
  cadence: string; foulee: string; ctl: string; atl: string;
  deniveleMoins: string; altitudeMoy: string; altitudeMax: string;
  tempsMouvement: string; tempsTotal: string; toursMontre: string;
  calories: string; temperature: string; poids: string; appareil: string; telephoneGps: string;
  // Zones FC (Z1 à Z5 ; au-delà, le numéro seul)
  titreZones: string; zones: [string, string, string, string, string];
  // Courbes
  titreCourbes: string; axeDistance: string; courbeFc: string; courbeAltitude: string;
  // Tableau des tours
  titreTours: string; colTemps: string; colGap: string; colPuissance: string; colZone: string;
  // Pied de page
  sourceIntervals: string; sourcePacevo: string; metriques: string; points: string; tours: string;
};

export const DETAIL_SEANCE: Record<Lang, TextesDetailSeance> = {
  fr: {
    retourClient: "Retour au tableau de bord", retourAdmin: "Retour aux clients", seance: "Séance",
    chargement: "Chargement des données intervals.icu…", echec: "Impossible de charger la séance. Réessaie dans un instant.",
    distance: "Distance", duree: "Durée", allure: "Allure", vitesse: "Vitesse", charge: "Charge", fcMoy: "FC moy", dPlus: "D+",
    sChargeIntensite: "Charge & intensité", sCardio: "Cardio", sAllureVitesse: "Allure & vitesse", sPuissance: "Puissance",
    sCadenceFoulee: "Cadence & foulée", sForme: "Forme & fatigue", sDenivele: "Dénivelé & altitude", sTemps: "Temps", sConditions: "Conditions",
    chargeTss: "Charge (TSS)", intensite: "Intensité", trimp: "TRIMP", chargeFc: "Charge FC", polarisation: "Indice de polarisation", teAerobie: "TE aérobie",
    fcMoyenne: "FC moyenne", fcMax: "FC max", fcRepos: "FC repos", lthr: "FC au seuil (LTHR)", decrochage: "Décrochage cardiaque",
    allureMoy: "Allure moy", allureGap: "Allure ajustée (GAP)", vitesseMoy: "Vitesse moy", vitesseMax: "Vitesse max",
    puissanceMoy: "Puissance moy", puissanceMax: "Puissance max", puissanceNp: "Puissance normalisée",
    cadence: "Cadence", foulee: "Foulée", ctl: "Forme (CTL)", atl: "Fatigue (ATL)",
    deniveleMoins: "Dénivelé −", altitudeMoy: "Altitude moy", altitudeMax: "Altitude max",
    tempsMouvement: "Temps en mouvement", tempsTotal: "Temps total", toursMontre: "Tours (montre)",
    calories: "Calories", temperature: "Température", poids: "Poids", appareil: "Appareil", telephoneGps: "Téléphone (GPS)",
    titreZones: "Temps par zone de fréquence cardiaque", zones: ["Récup", "Endurance", "Tempo", "Seuil", "VO2max"],
    titreCourbes: "Courbes de la séance", axeDistance: "axe = distance (km)", courbeFc: "Fréquence cardiaque", courbeAltitude: "Altitude",
    titreTours: "Tours / intervalles", colTemps: "Temps", colGap: "GAP", colPuissance: "Puiss.", colZone: "Zone",
    sourceIntervals: "Données intervals.icu", sourcePacevo: "Séance enregistrée dans Pacevo", metriques: "{n} métriques", points: "{n} points de mesure", tours: "{n} tours",
  },
  en: {
    retourClient: "Back to dashboard", retourAdmin: "Back to clients", seance: "Session",
    chargement: "Loading intervals.icu data…", echec: "Couldn't load the session. Try again in a moment.",
    distance: "Distance", duree: "Duration", allure: "Pace", vitesse: "Speed", charge: "Load", fcMoy: "Avg HR", dPlus: "Elev. gain",
    sChargeIntensite: "Load & intensity", sCardio: "Heart", sAllureVitesse: "Pace & speed", sPuissance: "Power",
    sCadenceFoulee: "Cadence & stride", sForme: "Fitness & fatigue", sDenivele: "Elevation", sTemps: "Time", sConditions: "Conditions",
    chargeTss: "Load (TSS)", intensite: "Intensity", trimp: "TRIMP", chargeFc: "HR load", polarisation: "Polarisation index", teAerobie: "Aerobic TE",
    fcMoyenne: "Avg HR", fcMax: "Max HR", fcRepos: "Resting HR", lthr: "Threshold HR (LTHR)", decrochage: "Cardiac decoupling",
    allureMoy: "Avg pace", allureGap: "Grade-adjusted pace (GAP)", vitesseMoy: "Avg speed", vitesseMax: "Max speed",
    puissanceMoy: "Avg power", puissanceMax: "Max power", puissanceNp: "Normalised power",
    cadence: "Cadence", foulee: "Stride", ctl: "Fitness (CTL)", atl: "Fatigue (ATL)",
    deniveleMoins: "Elev. loss", altitudeMoy: "Avg altitude", altitudeMax: "Max altitude",
    tempsMouvement: "Moving time", tempsTotal: "Elapsed time", toursMontre: "Laps (watch)",
    calories: "Calories", temperature: "Temperature", poids: "Weight", appareil: "Device", telephoneGps: "Phone (GPS)",
    titreZones: "Time in heart rate zones", zones: ["Recovery", "Endurance", "Tempo", "Threshold", "VO2max"],
    titreCourbes: "Session charts", axeDistance: "axis = distance (km)", courbeFc: "Heart rate", courbeAltitude: "Altitude",
    titreTours: "Laps / intervals", colTemps: "Time", colGap: "GAP", colPuissance: "Power", colZone: "Zone",
    sourceIntervals: "intervals.icu data", sourcePacevo: "Session recorded in Pacevo", metriques: "{n} metrics", points: "{n} data points", tours: "{n} laps",
  },
  de: {
    retourClient: "Zurück zum Dashboard", retourAdmin: "Zurück zu den Kunden", seance: "Einheit",
    chargement: "intervals.icu-Daten werden geladen…", echec: "Die Einheit konnte nicht geladen werden. Versuch es gleich noch einmal.",
    distance: "Distanz", duree: "Dauer", allure: "Pace", vitesse: "Geschwindigkeit", charge: "Belastung", fcMoy: "Ø-Puls", dPlus: "Höhenmeter +",
    sChargeIntensite: "Belastung & Intensität", sCardio: "Herz", sAllureVitesse: "Pace & Geschwindigkeit", sPuissance: "Leistung",
    sCadenceFoulee: "Kadenz & Schritt", sForme: "Form & Ermüdung", sDenivele: "Höhenmeter & Höhe", sTemps: "Zeit", sConditions: "Bedingungen",
    chargeTss: "Belastung (TSS)", intensite: "Intensität", trimp: "TRIMP", chargeFc: "Puls-Belastung", polarisation: "Polarisationsindex", teAerobie: "Aerober TE",
    fcMoyenne: "Ø-Puls", fcMax: "Max. Puls", fcRepos: "Ruhepuls", lthr: "Schwellenpuls (LTHR)", decrochage: "Kardiale Entkopplung",
    allureMoy: "Ø-Pace", allureGap: "Steigungsbereinigte Pace (GAP)", vitesseMoy: "Ø-Geschwindigkeit", vitesseMax: "Max. Geschwindigkeit",
    puissanceMoy: "Ø-Leistung", puissanceMax: "Max. Leistung", puissanceNp: "Normalisierte Leistung",
    cadence: "Kadenz", foulee: "Schrittlänge", ctl: "Form (CTL)", atl: "Ermüdung (ATL)",
    deniveleMoins: "Höhenmeter −", altitudeMoy: "Ø-Höhe", altitudeMax: "Max. Höhe",
    tempsMouvement: "Bewegungszeit", tempsTotal: "Gesamtzeit", toursMontre: "Runden (Uhr)",
    calories: "Kalorien", temperature: "Temperatur", poids: "Gewicht", appareil: "Gerät", telephoneGps: "Smartphone (GPS)",
    titreZones: "Zeit in den Herzfrequenzzonen", zones: ["Erholung", "Grundlage", "Tempo", "Schwelle", "VO2max"],
    titreCourbes: "Verlauf der Einheit", axeDistance: "Achse = Distanz (km)", courbeFc: "Herzfrequenz", courbeAltitude: "Höhe",
    titreTours: "Runden / Intervalle", colTemps: "Zeit", colGap: "GAP", colPuissance: "Leist.", colZone: "Zone",
    sourceIntervals: "Daten von intervals.icu", sourcePacevo: "In Pacevo aufgezeichnete Einheit", metriques: "{n} Messwerte", points: "{n} Messpunkte", tours: "{n} Runden",
  },
  es: {
    retourClient: "Volver al panel", retourAdmin: "Volver a los clientes", seance: "Sesión",
    chargement: "Cargando los datos de intervals.icu…", echec: "No se pudo cargar la sesión. Inténtalo de nuevo en un momento.",
    distance: "Distancia", duree: "Duración", allure: "Ritmo", vitesse: "Velocidad", charge: "Carga", fcMoy: "FC media", dPlus: "Desnivel +",
    sChargeIntensite: "Carga e intensidad", sCardio: "Cardio", sAllureVitesse: "Ritmo y velocidad", sPuissance: "Potencia",
    sCadenceFoulee: "Cadencia y zancada", sForme: "Forma y fatiga", sDenivele: "Desnivel y altitud", sTemps: "Tiempo", sConditions: "Condiciones",
    chargeTss: "Carga (TSS)", intensite: "Intensidad", trimp: "TRIMP", chargeFc: "Carga FC", polarisation: "Índice de polarización", teAerobie: "TE aeróbico",
    fcMoyenne: "FC media", fcMax: "FC máx.", fcRepos: "FC en reposo", lthr: "FC de umbral (LTHR)", decrochage: "Desacople cardiaco",
    allureMoy: "Ritmo medio", allureGap: "Ritmo ajustado (GAP)", vitesseMoy: "Velocidad media", vitesseMax: "Velocidad máx.",
    puissanceMoy: "Potencia media", puissanceMax: "Potencia máx.", puissanceNp: "Potencia normalizada",
    cadence: "Cadencia", foulee: "Zancada", ctl: "Forma (CTL)", atl: "Fatiga (ATL)",
    deniveleMoins: "Desnivel −", altitudeMoy: "Altitud media", altitudeMax: "Altitud máx.",
    tempsMouvement: "Tiempo en movimiento", tempsTotal: "Tiempo total", toursMontre: "Vueltas (reloj)",
    calories: "Calorías", temperature: "Temperatura", poids: "Peso", appareil: "Dispositivo", telephoneGps: "Teléfono (GPS)",
    titreZones: "Tiempo por zona de frecuencia cardiaca", zones: ["Recuperación", "Resistencia", "Tempo", "Umbral", "VO2máx"],
    titreCourbes: "Gráficas de la sesión", axeDistance: "eje = distancia (km)", courbeFc: "Frecuencia cardiaca", courbeAltitude: "Altitud",
    titreTours: "Vueltas / intervalos", colTemps: "Tiempo", colGap: "GAP", colPuissance: "Pot.", colZone: "Zona",
    sourceIntervals: "Datos de intervals.icu", sourcePacevo: "Sesión registrada en Pacevo", metriques: "{n} métricas", points: "{n} puntos de medida", tours: "{n} vueltas",
  },
  pt: {
    retourClient: "Voltar ao painel", retourAdmin: "Voltar aos clientes", seance: "Sessão",
    chargement: "A carregar os dados do intervals.icu…", echec: "Não foi possível carregar a sessão. Tenta de novo daqui a pouco.",
    distance: "Distância", duree: "Duração", allure: "Ritmo", vitesse: "Velocidade", charge: "Carga", fcMoy: "FC média", dPlus: "Desnível +",
    sChargeIntensite: "Carga e intensidade", sCardio: "Cardio", sAllureVitesse: "Ritmo e velocidade", sPuissance: "Potência",
    sCadenceFoulee: "Cadência e passada", sForme: "Forma e fadiga", sDenivele: "Desnível e altitude", sTemps: "Tempo", sConditions: "Condições",
    chargeTss: "Carga (TSS)", intensite: "Intensidade", trimp: "TRIMP", chargeFc: "Carga FC", polarisation: "Índice de polarização", teAerobie: "TE aeróbico",
    fcMoyenne: "FC média", fcMax: "FC máx.", fcRepos: "FC em repouso", lthr: "FC de limiar (LTHR)", decrochage: "Desacoplamento cardíaco",
    allureMoy: "Ritmo médio", allureGap: "Ritmo ajustado (GAP)", vitesseMoy: "Velocidade média", vitesseMax: "Velocidade máx.",
    puissanceMoy: "Potência média", puissanceMax: "Potência máx.", puissanceNp: "Potência normalizada",
    cadence: "Cadência", foulee: "Passada", ctl: "Forma (CTL)", atl: "Fadiga (ATL)",
    deniveleMoins: "Desnível −", altitudeMoy: "Altitude média", altitudeMax: "Altitude máx.",
    tempsMouvement: "Tempo em movimento", tempsTotal: "Tempo total", toursMontre: "Voltas (relógio)",
    calories: "Calorias", temperature: "Temperatura", poids: "Peso", appareil: "Dispositivo", telephoneGps: "Telemóvel (GPS)",
    titreZones: "Tempo por zona de frequência cardíaca", zones: ["Recuperação", "Resistência", "Tempo", "Limiar", "VO2máx"],
    titreCourbes: "Gráficos da sessão", axeDistance: "eixo = distância (km)", courbeFc: "Frequência cardíaca", courbeAltitude: "Altitude",
    titreTours: "Voltas / intervalos", colTemps: "Tempo", colGap: "GAP", colPuissance: "Pot.", colZone: "Zona",
    sourceIntervals: "Dados do intervals.icu", sourcePacevo: "Sessão registada no Pacevo", metriques: "{n} métricas", points: "{n} pontos de medição", tours: "{n} voltas",
  },
};

/**
 * L'unité de la cadence, telle que la lit un coureur de cette langue.
 *
 * ⚠️ « ppm » (pas par minute) est français, espagnol (pasos) et portugais (passos). Un
 * anglophone lit « spm » (steps per minute) : la page de séance affichait « Avg cadence
 * 175 ppm » sous une interface anglaise (17/12/2026). L'allemand garde « spm », l'unité
 * des montres vendues outre-Rhin (« Schritte/min » ne tient pas dans une case).
 */
export const UNITE_CADENCE: Record<Lang, string> = { fr: "ppm", en: "spm", de: "spm", es: "ppm", pt: "ppm" };

export const uniteCadence = (lang: Lang | string): string => UNITE_CADENCE[lang as Lang] ?? UNITE_CADENCE.fr;
