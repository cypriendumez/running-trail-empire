/**
 * LE JETON DU LIEN D'INVITATION (16/12/2026).
 *
 * Défaut relevé : un coureur « masqué » (Paramètres › Confidentialité › Recherche et
 * suggestions : Masqué) partageait son lien ou son QR code, et l'ami tombait sur
 * « Invitation introuvable ». Décision de Cyprien : partager SON lien est un choix explicite,
 * le lien doit mener à lui. Mais l'identifiant seul (`/amis/<uuid>`) ne peut pas suffire :
 * il circule ailleurs (commentaires, abonnés, réactions), et quelqu'un qui l'a récupéré
 * retrouverait un coureur qui a choisi de ne pas être trouvé.
 *
 * D'où un jeton DÉRIVÉ : HMAC(clé du serveur, identifiant), 128 bits en base64url
 * (22 caractères). Seul le serveur sait le calculer ; il ne se devine pas depuis
 * l'identifiant. Rien à stocker : il se recalcule à chaque affichage du lien, sur tous les
 * appareils du coureur. Même clé que l'abonnement de calendrier (`calendrier/jeton.ts`) :
 * SUPABASE_SERVICE_ROLE_KEY, jamais envoyée au navigateur, séparée par une étiquette.
 * Si cette clé change, les liens de coureurs MASQUÉS déjà donnés cessent de mener à eux
 * (ceux des coureurs visibles marchent toujours : l'identifiant leur suffit).
 *
 * ⚠️ MODULE SERVEUR (node:crypto) : jamais importé par un composant « use client ».
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import { estJeton, estUuid } from "./amisLiens";

const ETIQUETTE = "pacevo/amis/invitation/v1";

/**
 * Le jeton d'invitation d'un athlète ; `null` sans clé du serveur ou sans identifiant valide
 * (jamais un jeton calculé sur une valeur par défaut : il serait devinable).
 */
export function jetonInvitation(id: string, maitre = process.env.SUPABASE_SERVICE_ROLE_KEY): string | null {
  if (!maitre || !estUuid(id)) return null;
  const cle = createHmac("sha256", maitre).update(ETIQUETTE).digest();
  return createHmac("sha256", cle).update(id.toLowerCase()).digest().subarray(0, 16).toString("base64url");
}

/** Le jeton reçu est-il celui de CET athlète ? Comparaison à temps constant ; tout le reste : non. */
export function jetonValide(id: unknown, jeton: unknown, maitre = process.env.SUPABASE_SERVICE_ROLE_KEY): boolean {
  if (!estUuid(id) || !estJeton(jeton)) return false;
  const attendu = jetonInvitation(id, maitre);
  if (!attendu) return false;
  const a = Buffer.from(attendu), b = Buffer.from(jeton);
  return a.length === b.length && timingSafeEqual(a, b);
}
