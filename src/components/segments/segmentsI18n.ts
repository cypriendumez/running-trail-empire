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
  /** `{n}` : le numéro du segment ; la commune s'ajoute quand elle est connue. */
  nom: string; videAide: string;
  /** `{n}` sorties du coureur sur ce segment (trois au moins, donc toujours au pluriel). */
  sorties: string; record: string; dernier: string;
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
    nom: "Segment {n}",
    videAide: "Dès que tu as couru la même portion d'un bon kilomètre dans trois sorties différentes, avec un tracé GPS, elle apparaît ici toute seule, avec tes temps. Les 200 premiers et 200 derniers mètres d'une sortie ne servent pas à créer un segment.",
    sorties: "{n} sorties", record: "Meilleur temps", dernier: "Dernier",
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
    nom: "Segment {n}",
    videAide: "Once you have run the same stretch of just over a kilometre on three different runs, with a GPS track, it appears here on its own, with your times. The first and last 200 metres of a run are not used to create a segment.",
    sorties: "{n} runs", record: "Best time", dernier: "Latest",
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
    nom: "Segment {n}",
    videAide: "Sobald du denselben Abschnitt von gut einem Kilometer bei drei verschiedenen Läufen mit GPS-Aufzeichnung gelaufen bist, erscheint er hier von selbst, mit deinen Zeiten. Die ersten und letzten 200 Meter eines Laufs werden nicht für Segmente verwendet.",
    sorties: "{n} Läufe", record: "Bestzeit", dernier: "Zuletzt",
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
    nom: "Segmento {n}",
    videAide: "En cuanto hayas corrido el mismo tramo de algo más de un kilómetro en tres salidas distintas, con trazado GPS, aparece aquí solo, con tus tiempos. Los primeros y los últimos 200 metros de una salida no sirven para crear un segmento.",
    sorties: "{n} salidas", record: "Mejor tiempo", dernier: "Último",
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
    nom: "Segmento {n}",
    videAide: "Assim que tiveres corrido o mesmo troço de pouco mais de um quilómetro em três corridas diferentes, com percurso GPS, ele aparece aqui sozinho, com os teus tempos. Os primeiros e os últimos 200 metros de uma corrida não servem para criar um segmento.",
    sorties: "{n} corridas", record: "Melhor tempo", dernier: "Último",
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

/** « Segment 2 · Lambersart » ; la commune manque hors de France, on ne la remplace pas. */
export const nomSegment = (modele: string, s: { numero: number; commune: string | null }) =>
  `${modele.replace("{n}", String(s.numero))}${s.commune ? ` · ${s.commune}` : ""}`;
