/**
 * LA MONTRE EST-ELLE RELIÉE À intervals.icu ? Ce que l'API en DIT, rien de plus (23/12/2026).
 *
 * Demande de Cyprien : « c'est un peu compliqué de connecter sa montre […] il faut vraiment rendre
 * ça très très simple ». Après l'autorisation, la carte « Relie ta montre » restait affichée, avec
 * ses étapes, jusqu'à la première séance reçue : celui dont la montre était DÉJÀ reliée lisait une
 * consigne déjà faite, et celui qui venait de la relier ne savait pas si c'était réussi.
 *
 * intervals.icu publie deux lectures (documentation de l'API, https://intervals.icu/api/v1/docs,
 * relue le 23/12/2026) :
 *  · `GET /athlete/{id}` : les cases de chaque carte (`coros_sync_activities`,
 *    `coros_download_wellness`, `coros_upload_workouts`…), que Pacevo lit déjà ;
 *  · `GET /athlete/{id}/connections` : `coros_connected`, `polar_connected`… créée par
 *    intervals.icu pour l'accueil des nouveaux inscrits (forum, sujet 609, 24/07/2026).
 *
 * ⚠️ SEUL UN BOOLÉEN COMPTE. Champ absent, `null`, lecture refusée (la portée exigée par
 * `/connections` n'est écrite nulle part) : l'état est INCONNU, et l'écran garde son texte
 * d'attente. Jamais « pas reliée » par défaut : ce serait faux pour tous le jour où un champ
 * change de nom.
 *
 * ⚠️ « RELIÉE » EXIGE QUE L'API LE DISE : `*_connected === true`. Les cases de la carte ne sont
 * que des réglages : rien n'écrit qu'elles sont décochées sur un compte jamais relié. Sans la
 * lecture des connexions, aucun verdict (relecture du 23/12/2026 : une case cochée suffisait à
 * afficher « intervals.icu indique que ta COROS est bien reliée »).
 *
 * L'Apple Watch n'a aucune carte chez intervals.icu (app iPhone tierce) : toujours inconnu.
 * Pacevo LIT ces champs, il ne les règle pas : cocher à la place du coureur n'est écrit nulle
 * part dans les conditions d'intervals.icu.
 */
import type { MarqueId } from "@/app/onboarding/marquesMontre";

/** `accordEnvoi` : l'accord qui porte l'envoi des séances n'est pas donné (Garmin « training ») ; `envoi` : la case est décochée. */
export type ManqueLiaison = "connexion" | "activites" | "sante" | "envoi" | "accordEnvoi";

export type Liaison = {
  etat: "reliee" | "pasEncore" | "inconnu";
  /** Le nom de la marque que l'API dit reliée (ou de celle demandée) ; `null` si inconnue. */
  nom: string | null;
  /** Ce que l'API dit décoché ou non relié. Vide quand l'API n'a rien dit de tel : ce n'est PAS « tout est là ». */
  manque: ManqueLiaison[];
  /**
   * Présent (`true`) seulement quand l'API DIT que les séances partent vers la montre : case d'envoi à `true` et,
   * pour Garmin, accord « training » à `true`. Absent : décoché, inconnu ou sans objet (Polar). L'écran n'annonce
   * l'envoi que sur ce `true` : l'absence de « envoi » dans `manque` ne prouve rien (relecture du 23/12/2026 :
   * « l'envoi est activé » s'affichait sur un champ absent, sur une Garmin sans accord « training », et sur une
   * Polar trouvée sous « autre marque »).
   */
  envoi?: true;
};

type Champs = { nom: string; connectee: string; activites: string; sante: string | null; envoi: string | null; /** L'accord séparé qui porte l'envoi, s'il existe (Garmin). */ accordEnvoi?: string };

/** Les champs de chaque marque, tels que la documentation de l'API les nomme. */
export const CHAMPS_LIAISON: Record<"garmin" | "coros" | "suunto" | "polar" | "wahoo" | "amazfit" | "huawei", Champs> = {
  // Garmin a deux accords : « health » porte les activités et la santé, « training » l'envoi des séances.
  garmin: { nom: "Garmin", connectee: "garmin_health_connected", activites: "icu_garmin_sync_activities", sante: "icu_garmin_download_wellness", envoi: "icu_garmin_upload_workouts", accordEnvoi: "garmin_training_connected" },
  coros: { nom: "COROS", connectee: "coros_connected", activites: "coros_sync_activities", sante: "coros_download_wellness", envoi: "coros_upload_workouts" },
  suunto: { nom: "Suunto", connectee: "suunto_connected", activites: "suunto_sync_activities", sante: "suunto_download_wellness", envoi: "suunto_upload_workouts" },
  // Polar : aucun champ d'envoi, son API refuse les séances planifiées.
  polar: { nom: "Polar", connectee: "polar_connected", activites: "polar_sync_activities", sante: "polar_download_wellness", envoi: null },
  // Wahoo : aucun champ de santé.
  wahoo: { nom: "Wahoo", connectee: "wahoo_connected", activites: "wahoo_sync_activities", sante: null, envoi: "wahoo_upload_workouts" },
  amazfit: { nom: "Amazfit", connectee: "zepp_connected", activites: "zepp_sync_activities", sante: "zepp_download_wellness", envoi: "zepp_upload_workouts" },
  huawei: { nom: "Huawei", connectee: "huawei_connected", activites: "huawei_sync_activities", sante: "huawei_download_wellness", envoi: "huawei_upload_workouts" },
};

const INCONNU: Liaison = { etat: "inconnu", nom: null, manque: [] };

/** Un booléen, ou `null` : tout le reste (absent, texte, nombre) ne dit rien. */
const bool = (o: Record<string, unknown> | null | undefined, cle: string | null): boolean | null => {
  const v = o && cle ? o[cle] : undefined;
  return typeof v === "boolean" ? v : null;
};

function liaisonMarque(c: Champs, athlete: Record<string, unknown> | null | undefined, connexions: Record<string, unknown> | null | undefined): Liaison {
  const connectee = bool(connexions, c.connectee);
  // Non reliée, dit par l'API : les cases d'une carte non reliée ne valent rien, même restées cochées.
  if (connectee === false) return { etat: "pasEncore", nom: c.nom, manque: ["connexion"] };
  // L'API n'a pas dit « reliée » : les cases seules ne prouvent rien, dans un sens comme dans l'autre.
  if (connectee !== true) return { ...INCONNU, nom: c.nom };
  const activites = bool(athlete, c.activites);
  if (activites === false) return { etat: "pasEncore", nom: c.nom, manque: ["activites"] };
  if (activites !== true) return { ...INCONNU, nom: c.nom };
  const manque: ManqueLiaison[] = [];
  if (bool(athlete, c.sante) === false) manque.push("sante");
  const caseEnvoi = bool(athlete, c.envoi);
  // Sans accord séparé, la carte reliée porte l'envoi ; avec (Garmin « training »), il faut que l'API le dise donné.
  const accord = c.accordEnvoi ? bool(connexions, c.accordEnvoi) : true;
  if (accord === false) manque.push("accordEnvoi");
  else if (caseEnvoi === false) manque.push("envoi");
  return { etat: "reliee", nom: c.nom, manque, ...(caseEnvoi === true && accord === true ? { envoi: true as const } : {}) };
}

/**
 * L'état de la liaison pour la marque choisie. Pure : testable sans réseau.
 * `connexions` vaut `null` quand `/connections` n'a pas répondu : aucun verdict, quelles que soient
 * les cases de `athlete`.
 */
export function liaisonDe(marque: MarqueId | null, athlete: Record<string, unknown> | null | undefined, connexions: Record<string, unknown> | null | undefined): Liaison {
  if (!marque || marque === "apple" || marque === "aucune") return INCONNU;
  if (marque !== "autre") return liaisonMarque(CHAMPS_LIAISON[marque], athlete, connexions);
  // « Autre marque » : on ne sait pas laquelle. La première que l'API dit reliée répond ; sinon, rien à dire.
  for (const c of Object.values(CHAMPS_LIAISON)) {
    const l = liaisonMarque(c, athlete, connexions);
    if (l.etat === "reliee") return l;
  }
  return INCONNU;
}

/**
 * L'adresse de la page Connexions d'intervals.icu. `?services=` la réduit à la carte d'une marque :
 * paramètre prévu « quand on invite l'utilisateur à se relier » (auteur d'intervals.icu, forum,
 * sujet 609, 30/07/2026, exemple `services=polar,garmin`). Seules les deux valeurs de cet exemple
 * sont ÉCRITES : les autres marques gardent la page entière tant qu'un essai réel ne les a pas
 * confirmées (une valeur inconnue pourrait n'afficher aucune carte).
 */
const SERVICES_ECRITS: Partial<Record<MarqueId, string>> = { garmin: "garmin", polar: "polar" };
export const PAGE_CONNEXIONS = "https://intervals.icu/settings/connections";
export function adresseConnexions(marque: MarqueId | null): string {
  const s = marque ? SERVICES_ECRITS[marque] : undefined;
  return s ? `${PAGE_CONNEXIONS}?services=${s}` : PAGE_CONNEXIONS;
}
