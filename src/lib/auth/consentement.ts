/**
 * LE CONSENTEMENT AUX DONNÉES DE SANTÉ — ENREGISTRÉ, PLUS SEULEMENT COCHÉ.
 *
 * ⚠️ CONSTATÉ LE 11/10/2026 : la case « …et le traitement de mes données de santé pour le
 * coaching » n'existait que dans le formulaire d'inscription, en `required` HTML. Rien ne
 * la gardait en mémoire, et « Continuer avec Google » sur la page de CONNEXION créait un
 * compte neuf sans jamais la montrer. Or Pacevo traite des données de santé (fréquence
 * cardiaque, sommeil, douleurs) : le RGPD (art. 9) exige un accord EXPLICITE, et de pouvoir
 * prouver qu'il a été donné.
 *
 * L'accord vit désormais dans `app_metadata` du compte (écrit par le serveur seul, la
 * personne ne peut ni le forger ni l'effacer) : la date, le chemin, la version du texte.
 * Tout compte sans accord passe par `/consentement` avant le tableau de bord ou
 * l'onboarding — y compris les comptes créés AVANT cette date : un accord qu'on n'a pas
 * enregistré, on ne le fabrique pas, on le redemande.
 *
 * ⚠️ DEUX ACCORDS, DEUX CASES (audit RGPD du 30/11/2026, point B2) : jusque-là, UNE case
 * valait acceptation des CGU, de la politique ET du traitement des données de santé, avec
 * une liste incomplète (ni antécédents cardiaques, ni grossesse, ni poids, ni GPS, ni
 * l'envoi à Google). Or le RGPD veut un consentement santé DISTINCT des conditions
 * générales (art. 7(2)), explicite (art. 9(2)(a)) et éclairé (art. 4(11)). Depuis la
 * version 2026-11-30 : une case pour les CGU et la politique, une autre pour la santé, qui
 * dit ce qui est traité, où ça part et comment retirer l'accord. Les deux sont exigées
 * (sans données de santé, il n'y a pas de coaching), mais cochées séparément.
 *
 * ⚠️ UN ACCORD PLUS ANCIEN QUE `VERSION_CONSENTEMENT_EXIGEE` NE VAUT PLUS : il a été donné
 * sur l'ancienne case unique. Ces comptes repassent par `/consentement`, et les tâches de
 * nuit les sautent tant qu'ils n'ont pas répondu (voir `lib/auth/accordsComptes`).
 *
 * Module PUR (importable par les pages) : l'écriture passe par l'API d'administration.
 */
// 2026-12-23 : à l'inscription, la case santé tient en une phrase et son texte complet se déplie
// dessous, mot pour mot (`CasesAccord`). Forme seule : `VERSION_CONSENTEMENT_EXIGEE` ne bouge pas.
export const VERSION_CONSENTEMENT = "2026-12-23";

/**
 * La plus ancienne version d'accord encore valable. Un changement de PURE FORME du texte
 * peut faire monter `VERSION_CONSENTEMENT` sans toucher à celle-ci ; un changement de fond
 * (nouvelle donnée, nouveau destinataire) la fait monter aussi, et tout le monde repasse.
 */
export const VERSION_CONSENTEMENT_EXIGEE = "2026-11-30";

/** Par où l'accord a été donné : les cases du formulaire, les cases avant Google, l'écran dédié. */
export type ViaConsentement = "inscription" | "google" | "ecran";

/**
 * Vrai si ce compte a un accord enregistré ET d'une version encore valable (les deux cases,
 * pas l'ancienne case unique). Un accord sans version, ou d'une version antérieure, est
 * redemandé : on ne le complète pas de nous-mêmes.
 */
export function aConsenti(appMetadata: Record<string, unknown> | null | undefined): boolean {
  const le = appMetadata?.consentement_sante_le;
  const version = appMetadata?.consentement_version;
  return typeof le === "string" && le.length > 0
    && typeof version === "string" && /^\d{4}-\d{2}-\d{2}$/.test(version)
    && version >= VERSION_CONSENTEMENT_EXIGEE;
}

/**
 * Les champs `app_metadata` qui enregistrent les DEUX accords donnés maintenant : les CGU et
 * la politique (`consentement_cgu_le`), les données de santé (`consentement_sante_le`).
 * Chaque chemin exige les deux cases (`deuxAccords`) avant d'appeler ceci.
 */
export function champsConsentement(via: ViaConsentement, maintenant = new Date()) {
  const le = maintenant.toISOString();
  return { consentement_cgu_le: le, consentement_sante_le: le, consentement_sante_via: via, consentement_version: VERSION_CONSENTEMENT };
}

/** Les mêmes champs, effacés (`null` supprime la clé côté GoTrue). L'accord IA part avec eux. */
export const CONSENTEMENT_EFFACE = { consentement_cgu_le: null, consentement_sante_le: null, consentement_sante_via: null, consentement_version: null, consentement_ia_le: null, consentement_ia_refus_le: null };

/**
 * L'ACCORD POUR LES TEXTES RÉDIGÉS PAR IA — UN TROISIÈME ACCORD, FACULTATIF (06/12/2026).
 *
 * ⚠️ CONSTATÉ PAR LE JURISTE ET LE GARDIEN DES DONNÉES DE SANTÉ (06/12/2026) : l'envoi à Google
 * (Gemini) était rangé dans l'accord santé OBLIGATOIRE, alors que le plan se calcule sans IA
 * (`buildWeekPlan` est déterministe) : un accord qu'on ne peut pas refuser sans perdre le
 * service n'est pas « libre » (RGPD art. 7(4)). Et la politique disait « données
 * d'entraînement » quand l'invite emporte tout le dossier du coach : antécédents, douleurs,
 * note santé, bilan du matin, VFC, sommeil (art. 13 ; Apple 5.1.2(i)).
 *
 * Désormais Gemini n'est appelé avec les données d'un coureur QUE s'il a dit oui ici, en
 * plus de l'accord santé. Sans ce oui, le plan, la montre et les analyses calculées restent ;
 * seuls les textes rédigés par IA disparaissent. Le non est enregistré lui aussi
 * (`consentement_ia_refus_le`), pour ne pas reposer la question à chaque visite, et chacun
 * peut changer d'avis dans Paramètres › Compte, aussi simplement qu'il a dit oui (art. 7(3)).
 */
export function aAccordIA(appMetadata: Record<string, unknown> | null | undefined): boolean {
  if (recoitGarminDirect(appMetadata) || recoitWahooDirect(appMetadata)) return false;
  const le = appMetadata?.consentement_ia_le;
  return aConsenti(appMetadata) && typeof le === "string" && le.length > 0;
}

/**
 * ⚠️ SÉANCES REÇUES EN DIRECT DE GARMIN : RIEN DE CE COMPTE NE PART CHEZ GEMINI (25/12/2026). Les conditions
 * de Garmin encadrent l'usage de ses données par une IA ; tant que Cyprien n'a pas tranché, c'est non. Le
 * marqueur est posé par le serveur AVANT d'enregistrer la liaison, et reste après le retrait : les séances
 * déjà reçues sont toujours là.
 */
export const champsGarminDirect = (maintenant = new Date()) => ({ garmin_direct_le: maintenant.toISOString() });
export const GARMIN_DIRECT_EFFACE = { garmin_direct_le: null };
export function recoitGarminDirect(appMetadata: Record<string, unknown> | null | undefined): boolean {
  return !!appMetadata?.garmin_direct_le;
}

/**
 * WAHOO EN DIRECT : même règle (25/12/2026). Son contrat interdit de transmettre ses données à un tiers ; la question
 * lui est posée. Contrairement à Garmin, le marqueur part avec les séances quand le coureur retire l'accès.
 */
export const champsWahooDirect = (maintenant = new Date()) => ({ wahoo_direct_le: maintenant.toISOString() });
export const WAHOO_DIRECT_EFFACE = { wahoo_direct_le: null };
export function recoitWahooDirect(appMetadata: Record<string, unknown> | null | undefined): boolean {
  return !!appMetadata?.wahoo_direct_le;
}

/** Oui, non, ou jamais répondu (on lui pose alors la question une fois). */
/** `garmin`, `wahoo` : compte relié en direct, un oui n'ouvrirait rien ; l'écran l'explique au lieu de proposer un bouton. */
export type EtatAccordIA = "oui" | "non" | "inconnu" | "garmin" | "wahoo";

export function etatAccordIA(appMetadata: Record<string, unknown> | null | undefined): EtatAccordIA {
  if (aAccordIA(appMetadata)) return "oui";
  // Garmin en direct : un oui n'ouvrirait rien, la question n'est donc pas posée.
  if (recoitGarminDirect(appMetadata)) return "garmin";
  if (recoitWahooDirect(appMetadata)) return "wahoo";
  const refus = appMetadata?.consentement_ia_refus_le;
  return typeof refus === "string" && refus.length > 0 ? "non" : "inconnu";
}

/** Les champs `app_metadata` d'une réponse : l'un daté, l'autre effacé. */
export function champsAccordIA(accord: boolean, maintenant = new Date()) {
  const le = maintenant.toISOString();
  return accord
    ? { consentement_ia_le: le, consentement_ia_refus_le: null }
    : { consentement_ia_le: null, consentement_ia_refus_le: le };
}

/**
 * Les deux cases, telles qu'un corps de requête les transmet. Vrai seulement si CHACUNE est
 * cochée (`true` strict) : la route d'inscription et `/api/auth/consentement` le vérifient
 * côté serveur, le HTML ne suffit pas (un appel direct passerait sans case).
 */
export function deuxAccords(corps: { accordCgu?: unknown; accordSante?: unknown } | null | undefined): boolean {
  return corps?.accordCgu === true && corps?.accordSante === true;
}

/**
 * Cookie posé par l'INSCRIPTION juste avant de partir chez Google, une fois les DEUX cases
 * cochées : au retour (`/auth/callback`), l'accord est enregistré sans le redemander. Absent
 * (Google lancé depuis la CONNEXION), le nouveau compte passe par `/consentement`. Sa valeur
 * est la version du texte : un cookie posé par l'ancienne page (case unique) ne compte pas.
 */
export const COOKIE_ACCORD = "pacevo_accord";
