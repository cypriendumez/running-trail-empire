/**
 * LES COURSES DE TOP CHRONO, RELEVÉES À LA MAIN LE 06/12/2026 (accord du même jour, lib/races/topchrono).
 *
 * Source : les pages /evenements/ de topchrono.run (catégorie « inscription » de leur WordPress,
 * 114 pages dont 8 à venir) et, quand la page se contredit, le règlement PDF de l'organisateur,
 * qui fait foi. Chaque valeur ci-dessous a sa provenance en commentaire ; ce qui manque reste `null`.
 *
 * Écartés, et pourquoi :
 *   - 4H VTT de L'Étang-Salé (12/12/2026) et Colorado Cyclo Challenge (14/03/2027) : vélo, pas course à pied ;
 *   - Relai Trail Le Vieux Saint-Paul (13/12/2026) : déjà au catalogue (Sas Depart, même date, même boucle de 3,7 km) ;
 *   - marches (5 km nocturne de Saint-Louis) et courses d'enfants : pas des épreuves à préparer ;
 *   - les 106 éditions passées : leur page décrit une course déjà courue, rien n'annonce la suivante.
 */
export type CourseTopChrono = {
  /** Identifiant de la page https://www.topchrono.run/evenements/<page>/ */
  page: string;
  nom: string;
  date: string;          // AAAA-MM-JJ
  ville: string;         // commune (code officiel géographique de l'IGN)
  km: number;
  dPlus: number | null;
  type: "road_5k" | "road_10k" | "semi" | "marathon" | "trail_s" | "trail_m" | "trail_l" | "trail_xl" | "ultra";
  heure: string | null;  // HH:MM
  edition: number | null;
  organisateur: string | null;
};

/** Centre de chaque commune, géocodage de l'IGN (Géoplateforme, Licence Ouverte), relevé le 06/12/2026. */
export const COMMUNES: Record<string, { lat: number; lon: number }> = {
  "Sainte-Marie":   { lat: -20.931374, lon: 55.540429 }, // INSEE 97418
  "Saint-Louis":    { lat: -21.249177, lon: 55.423795 }, // INSEE 97414
  "L'Étang-Salé":   { lat: -21.255054, lon: 55.362398 }, // INSEE 97404
  "Le Tampon":      { lat: -21.243523, lon: 55.542606 }, // INSEE 97422 (Plaine des Cafres)
  "Saint-Paul":     { lat: -21.032001, lon: 55.283043 }, // INSEE 97415
};

export const COURSES_TOPCHRONO: CourseTopChrono[] = [
  {
    // Page : « Format principal 16 km », plus bas « 15 km ». Règlement art. 2 : « environ 16,00 KMS » → 16.
    // Règlement art. 8 : départ 18 h 30. Page : « 1re édition », organisateur Omni Trail 974.
    page: "trail-urbain-de-sainte-marie-2026", nom: "Trail Urbain de Sainte-Marie", date: "2026-12-12",
    ville: "Sainte-Marie", km: 16, dPlus: null, type: "trail_s", heure: "18:30", edition: 1, organisateur: "Team Omnitrail 974",
  },
  {
    // Règlement : « tracé d'environ 10 km », départ 20 h 00 (la marche de 5 km part à 19 h 30, écartée).
    // Page : route, 4e édition, Team La Rivière.
    page: "foulees-nocturnes-de-saint-louis-2026", nom: "Foulées Nocturnes de Saint-Louis", date: "2026-12-12",
    ville: "Saint-Louis", km: 10, dPlus: null, type: "road_10k", heure: "20:00", edition: 4, organisateur: "Team La Rivière",
  },
  {
    // Raid en 3 étapes, une ligne par étape (chaque jour est une course à préparer).
    // Règlement 2026, « seul valable » : 13 km / 25 km / 22 km (la page dit pareil ; le programme
    // « corrigé » dit 14 / 24 / 22, écarté). Départs 18 h 00, 9 h 00, 9 h 00. Organisateur : « CASL » (tel quel sur la page et au règlement).
    page: "le-raid-des-dalons-2026", nom: "Raid des Dalons – étape 1 (Forêt de L'Étang-Salé)", date: "2026-12-18",
    ville: "L'Étang-Salé", km: 13, dPlus: null, type: "trail_s", heure: "18:00", edition: null, organisateur: "CASL",
  },
  {
    page: "le-raid-des-dalons-2026", nom: "Raid des Dalons – étape 2 (Plaine des Cafres)", date: "2026-12-19",
    ville: "Le Tampon", km: 25, dPlus: null, type: "trail_s", heure: "09:00", edition: null, organisateur: "CASL",
  },
  {
    page: "le-raid-des-dalons-2026", nom: "Raid des Dalons – étape 3 (Les Makes)", date: "2026-12-20",
    ville: "Saint-Louis", km: 22, dPlus: null, type: "trail_s", heure: "09:00", edition: null, organisateur: "CASL",
  },
  {
    // Règlement : « tracé de moins de 10 km », départ 6 h 30 au terrain du Verval (La Rivière, commune de
    // Saint-Louis). Page : « Format principal 10 km », catégorie Trail. Distance retenue : 10 km, annoncée, pas mesurée.
    page: "les-foulees-du-verval-2026", nom: "Les Foulées du Verval", date: "2026-12-19",
    ville: "Saint-Louis", km: 10, dPlus: null, type: "trail_s", heure: "06:30", edition: null, organisateur: "Team La Rivière",
  },
  {
    // Backyard : comme les autres backyards du catalogue, la distance est celle d'UNE boucle.
    // Règlement art. 2 : « boucle de 6 kms pour 165 m de D+ », 1er départ le 24/04/2027 à 7 h.
    // Page : 5e édition, Ouest Trail Réunion, stade de Villèle (Saint-Paul).
    page: "la-boucle-infernale-2027", nom: "La Boucle Infernale (backyard, boucle de 6 km)", date: "2027-04-24",
    ville: "Saint-Paul", km: 6, dPlus: 165, type: "trail_s", heure: "07:00", edition: 5, organisateur: "Ouest Trail Réunion",
  },
];

/** La ligne `races` d'une course, sans rien d'inventé : ce qui n'est pas relevé reste vide. */
export function ligneRace(c: CourseTopChrono, releve: string, maintenant: string) {
  const g = COMMUNES[c.ville];
  if (!g) throw new Error(`commune sans coordonnées : ${c.ville}`);
  const lien = `https://www.topchrono.run/evenements/${c.page}/`;
  return {
    name: c.nom, type: c.type, region: "la-reunion", department: "La Réunion", city: c.ville,
    date: c.date, date_confirmee: true, distance_km: c.km, elevation_gain_m: c.dPlus,
    latitude: g.lat, longitude: g.lon, edition: c.edition, organization: c.organisateur, heure_depart: c.heure,
    registration_url: lien, inscription_url: lien,
    source_id: `topchrono:${c.page}:${c.km}`, source_createur: "Top Chrono", source_date_maj: releve, source_maj_at: maintenant,
  };
}
