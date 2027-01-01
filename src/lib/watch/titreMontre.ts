// ─────────────────────────────────────────────────────────────────────────────
//  LE TITRE D'UNE SÉANCE ENVOYÉE À LA MONTRE (01/01/2027)
//
//  Le nom et la note d'une séance passent par intervals.icu ou Garmin, puis s'affichent au poignet
//  et dans l'historique. Un titre qui parle de santé y est remplacé par le nom de son type.
//
//  ⚠️ Ici ce n'est PAS une liste blanche, contrairement à `lib/notify/nomNeutre` : « 6×1000 m au
//  seuil » est ce que le coureur cherche au poignet, il doit arriver tel quel. Un nouveau titre du
//  coach qui parle de santé doit donc être reconnu par `SANTE` : `tests/noms-montre.test.ts` tient la
//  liste de tous les titres et rougit quand il en arrive un. Un titre libre de l'éditeur, lui, n'est
//  reconnu que par ces mots.
//
//  ⚠️ Les CONSIGNES ne sont pas touchées : « À faire seulement si marcher 30 min ne fait pas mal »
//  protège le coureur pendant la séance (voir `condition`, `buildWorkoutDescription`).
//
//  Module sans import : `lib/watch/intervals` est aussi chargé par le navigateur.
// ─────────────────────────────────────────────────────────────────────────────

const SANTE = /kin[ée]|physio|ost[ée]o|m[ée]dec|m[ée]dic|douleur|douloureu|bless|essai de reprise|rééduc|reeduc|tendini|tendon|entorse|fracture|p[ée]riost|cardiaque|covid|maladie|op[ée]rat|partum|genou|cheville|mollet|grossesse|enceinte/i;

/** Le plan est canonique en français, la montre aussi : mêmes noms que l'agenda (`ICS_T.fr`, égalité testée). */
export const NOMS_MONTRE: Record<string, string> = {
  "Marche/course": "Marche-course", "Sortie longue": "Sortie longue", "Endurance": "Footing", "Récup": "Footing de récupération",
  "VMA": "Séance de VMA", "Seuil": "Séance au seuil", "Spécifique": "Séance à allure spécifique", "Vélo": "Vélo", "Course": "Course",
  "Test": "Test", "Renfo": "Renforcement musculaire",
};

/** `type` : le type canonique, parfois suivi des étiquettes ou du titre (selon l'appelant) — on lit son début. */
export function titreMontre(titre: string, type: string): string {
  if (!SANTE.test(titre)) return titre;
  const connu = Object.keys(NOMS_MONTRE).find((t) => type === t || type.startsWith(`${t} `));
  return connu ? NOMS_MONTRE[connu] : "Séance";
}
