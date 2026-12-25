/**
 * LA LISTE DES MONTRES ET SERVICES (25/12/2026) : ce que chaque ligne a le droit d'annoncer.
 *
 * Une ligne dit ce qui arrive VRAIMENT par cette marque : `CHAMPS_LIAISON` (lib/watch/liaison) pour ce qui
 * passe par intervals.icu, la liaison directe pour Polar et Garmin. Pur : aucun réseau, testable seul.
 * « Reliée » ne s'affiche que si le serveur l'a dit ; une lecture en panne n'est ni « reliée » ni « à relier ».
 */
import { CHAMPS_LIAISON } from "./liaison";

export type LigneId = "garmin" | "coros" | "suunto" | "polar" | "apple" | "wahoo" | "amazfit" | "huawei" | "hammerhead" | "intervals";
export type Apport = "seances" | "sante" | "plan";
/** `direct` : la marque et Pacevo, sans intermédiaire. */
export type Voie = "direct" | "intervals" | "companion";
export type Ligne = { id: LigneId; nom: string; logo?: string; voie: Voie; apports: Apport[] };

/** Ce que Pacevo ne sait pas encore relier. Aucune date, aucun « bientôt » : rien n'est promis. */
export const pasEncore = (hammerheadDirect = false): string[] => [...(hammerheadDirect ? [] : ["Hammerhead"]), "Zwift", "Rouvy"];

const LOGOS: Partial<Record<LigneId, string>> = {
  garmin: "/brands/garmin.svg", coros: "/brands/coros.png", suunto: "/brands/suunto.svg", wahoo: "/brands/wahoo.svg",
};

function parIntervals(id: keyof typeof CHAMPS_LIAISON): Ligne {
  const c = CHAMPS_LIAISON[id];
  const apports: Apport[] = ["seances"];
  if (c.sante) apports.push("sante");
  if (c.envoi) apports.push("plan");
  return { id, nom: c.nom, logo: LOGOS[id], voie: "intervals", apports };
}

/**
 * `polarDirect` : la liaison directe est proposée ici (serveur configuré, pas de liaison intervals.icu,
 * pas dans l'appli des stores). Sinon Polar passe par intervals.icu, comme les autres. `garminDirect` : de même.
 */
export function lignesMontres({ polarDirect, garminDirect = false, hammerheadDirect = false }: { polarDirect: boolean; garminDirect?: boolean; hammerheadDirect?: boolean }): Ligne[] {
  return [
    garminDirect ? { id: "garmin", nom: "Garmin", logo: LOGOS.garmin, voie: "direct", apports: ["seances", "sante", "plan"] } : parIntervals("garmin"),
    parIntervals("coros"),
    parIntervals("suunto"),
    // En direct, Polar ne donne que les séances : ni sommeil ni VFC (portée « exercises »).
    polarDirect ? { id: "polar", nom: "Polar", voie: "direct", apports: ["seances"] } : parIntervals("polar"),
    // Sans logo : la charte d'Apple interdit son symbole sur un site (audit du 30/11/2026).
    { id: "apple", nom: "Apple Watch", voie: "companion", apports: ["seances", "sante", "plan"] },
    parIntervals("wahoo"),
    parIntervals("amazfit"),
    parIntervals("huawei"),
    // Compteur de vélo : aucune autre voie que la liaison directe. Sans logo : licence non vérifiée.
    ...(hammerheadDirect ? [{ id: "hammerhead", nom: "Hammerhead", voie: "direct", apports: ["seances"] } satisfies Ligne] : []),
  ];
}

export const LIGNE_INTERVALS: Ligne = { id: "intervals", nom: "Intervals.icu", voie: "intervals", apports: ["seances", "sante", "plan"] };

export type EtatLigne = "reliee" | "aRelier" | "illisible";
