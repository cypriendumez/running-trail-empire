// ─────────────────────────────────────────────────────────────────────────────
//  SEGMENTS, SURVOL 3D ET ONGLETS « PERFORMANCES », dans les cinq langues (16/12/2026).
//
//  Ces écrans appelaient déjà `useT()` pour une partie de leurs textes, mais gardaient en
//  dur le reste : les onglets « Activités · Vitrine · Segments », le badge « Maître »,
//  « 3 passages · 2 coureurs », les réglages du survol (« Vitesse », « Vue », « Carte »,
//  « Suivi »), ses messages d'erreur et les chiffres du bandeau (« Allure », « Distance »).
//  Un coureur allemand lisait donc la moitié de chaque écran en français.
// ─────────────────────────────────────────────────────────────────────────────
import type { Lang } from "@/lib/i18n/base";

export type TextesSegments = {
  // Onglets « Performances »
  ongletActivites: string; ongletVitrine: string; ongletSegments: string;
  // Liste des segments
  videAide: string; maitre: string; maitreExAequo: string; plat: string;
  /** `{n}` passages. */
  passages: string; coureur: string; coureurs: string;
  record: string; aucunRecord: string; cEstToi: string; plusieursExAequo: string;
  // Segments d'une séance
  segmentsSeance: string;
  // Survol 3D
  indisponible: string; sansCle: string; echecCarte: string; echec3d: string;
  vitesse: string; vue: string; zoom: string;
  angleCarte: string; angleSuivi: string; anglePanorama: string;
  allure: string; allureMoy: string; altitude: string; distance: string;
  recommencer: string;
};

export const SEGMENTS_T: Record<Lang, TextesSegments> = {
  fr: {
    ongletActivites: "Activités", ongletVitrine: "Vitrine", ongletSegments: "Segments",
    videAide: "Les segments se détectent automatiquement dans tes traces : il faut avoir parcouru une même portion plusieurs fois pour qu'elle en devienne un.",
    maitre: "Maître", maitreExAequo: "Maître ex æquo", plat: "plat",
    passages: "{n} passages", coureur: "{n} coureur", coureurs: "{n} coureurs",
    record: "Record", aucunRecord: "aucun", cEstToi: " (c'est toi)", plusieursExAequo: " · plusieurs ex æquo",
    segmentsSeance: "Segments · {n}",
    indisponible: "Survol indisponible",
    sansCle: "Carte indisponible : aucune clé MapTiler configurée.",
    echecCarte: "La carte n'a pas pu se charger.",
    echec3d: "La carte 3D n'a pas réussi à se charger sur cet appareil. Les cartes 2D (Segments, Carte de chaleur) fonctionnent normalement.",
    vitesse: "Vitesse", vue: "Vue", zoom: "Zoom",
    angleCarte: "Carte", angleSuivi: "Suivi", anglePanorama: "Panorama",
    allure: "Allure", allureMoy: "Allure moy.", altitude: "Altitude", distance: "Distance",
    recommencer: "Recommencer",
  },
  en: {
    ongletActivites: "Activities", ongletVitrine: "Trophies", ongletSegments: "Segments",
    videAide: "Segments are detected automatically in your tracks: you need to have covered the same stretch several times for it to become one.",
    maitre: "Master", maitreExAequo: "Joint master", plat: "flat",
    passages: "{n} efforts", coureur: "{n} runner", coureurs: "{n} runners",
    record: "Record", aucunRecord: "none", cEstToi: " (that's you)", plusieursExAequo: " · several tied",
    segmentsSeance: "Segments · {n}",
    indisponible: "Flyover unavailable",
    sansCle: "Map unavailable: no MapTiler key configured.",
    echecCarte: "The map could not load.",
    echec3d: "The 3D map could not load on this device. The 2D maps (Segments, Heatmap) work normally.",
    vitesse: "Speed", vue: "View", zoom: "Zoom",
    angleCarte: "Map", angleSuivi: "Follow", anglePanorama: "Panorama",
    allure: "Pace", allureMoy: "Avg pace", altitude: "Altitude", distance: "Distance",
    recommencer: "Restart",
  },
  de: {
    ongletActivites: "Aktivitäten", ongletVitrine: "Trophäen", ongletSegments: "Segmente",
    videAide: "Segmente werden automatisch in deinen Aufzeichnungen erkannt: Du musst denselben Abschnitt mehrmals gelaufen sein, damit er eines wird.",
    maitre: "Meister", maitreExAequo: "Meister (geteilt)", plat: "flach",
    passages: "{n} Durchgänge", coureur: "{n} Läufer", coureurs: "{n} Läufer",
    record: "Rekord", aucunRecord: "keiner", cEstToi: " (das bist du)", plusieursExAequo: " · mehrere gleichauf",
    segmentsSeance: "Segmente · {n}",
    indisponible: "Überflug nicht verfügbar",
    sansCle: "Karte nicht verfügbar: kein MapTiler-Schlüssel eingerichtet.",
    echecCarte: "Die Karte konnte nicht geladen werden.",
    echec3d: "Die 3D-Karte konnte auf diesem Gerät nicht geladen werden. Die 2D-Karten (Segmente, Heatmap) funktionieren normal.",
    vitesse: "Tempo", vue: "Ansicht", zoom: "Zoom",
    angleCarte: "Karte", angleSuivi: "Folgen", anglePanorama: "Panorama",
    allure: "Pace", allureMoy: "Ø-Pace", altitude: "Höhe", distance: "Distanz",
    recommencer: "Neu starten",
  },
  es: {
    ongletActivites: "Actividades", ongletVitrine: "Vitrina", ongletSegments: "Segmentos",
    videAide: "Los segmentos se detectan automáticamente en tus trazados: tienes que haber recorrido el mismo tramo varias veces para que se convierta en uno.",
    maitre: "Maestro", maitreExAequo: "Maestro empatado", plat: "llano",
    passages: "{n} pasadas", coureur: "{n} corredor", coureurs: "{n} corredores",
    record: "Récord", aucunRecord: "ninguno", cEstToi: " (eres tú)", plusieursExAequo: " · varios empatados",
    segmentsSeance: "Segmentos · {n}",
    indisponible: "Vuelo no disponible",
    sansCle: "Mapa no disponible: no hay clave MapTiler configurada.",
    echecCarte: "No se pudo cargar el mapa.",
    echec3d: "El mapa 3D no se pudo cargar en este dispositivo. Los mapas 2D (Segmentos, Mapa de calor) funcionan con normalidad.",
    vitesse: "Velocidad", vue: "Vista", zoom: "Zoom",
    angleCarte: "Mapa", angleSuivi: "Seguir", anglePanorama: "Panorama",
    allure: "Ritmo", allureMoy: "Ritmo medio", altitude: "Altitud", distance: "Distancia",
    recommencer: "Reiniciar",
  },
  pt: {
    ongletActivites: "Atividades", ongletVitrine: "Vitrine", ongletSegments: "Segmentos",
    videAide: "Os segmentos são detetados automaticamente nos teus percursos: é preciso teres percorrido o mesmo troço várias vezes para que se torne um.",
    maitre: "Mestre", maitreExAequo: "Mestre empatado", plat: "plano",
    passages: "{n} passagens", coureur: "{n} corredor", coureurs: "{n} corredores",
    record: "Recorde", aucunRecord: "nenhum", cEstToi: " (és tu)", plusieursExAequo: " · vários empatados",
    segmentsSeance: "Segmentos · {n}",
    indisponible: "Sobrevoo indisponível",
    sansCle: "Mapa indisponível: nenhuma chave MapTiler configurada.",
    echecCarte: "Não foi possível carregar o mapa.",
    echec3d: "O mapa 3D não carregou neste dispositivo. Os mapas 2D (Segmentos, Mapa de calor) funcionam normalmente.",
    vitesse: "Velocidade", vue: "Vista", zoom: "Zoom",
    angleCarte: "Mapa", angleSuivi: "Seguir", anglePanorama: "Panorama",
    allure: "Ritmo", allureMoy: "Ritmo médio", altitude: "Altitude", distance: "Distância",
    recommencer: "Recomeçar",
  },
};
