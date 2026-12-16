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
 * appareils du coureur.
 *
 * LA CLÉ (16/12/2026) : `INVITATION_HMAC_SECRET`, clé dédiée, si elle est définie ; sinon
 * SUPABASE_SERVICE_ROLE_KEY (l'ancienne clé, jamais envoyée au navigateur, séparée par une
 * étiquette). Aucune valeur par défaut codée en dur : sans l'une ni l'autre, pas de jeton.
 * Le jeton se FABRIQUE avec la clé dédiée dès qu'elle existe, mais la VÉRIFICATION accepte
 * aussi celui de l'ancienne clé : les liens déjà partagés (QR codes imprimés, messages)
 * continuent de mener à leur coureur le jour où la clé dédiée est ajoutée sur Vercel.
 * Si l'ancienne clé change, les liens qu'elle signait cessent de valoir (ceux des coureurs
 * visibles marchent toujours : l'identifiant leur suffit).
 *
 * ⚠️ MODULE SERVEUR (node:crypto) : jamais importé par un composant « use client ».
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import { estJeton, estUuid } from "./amisLiens";

const ETIQUETTE = "pacevo/amis/invitation/v1";

/** La clé dédiée, puis l'ancienne : lues à CHAQUE appel (une variable vide compte comme absente). */
const cleDediee = () => process.env.INVITATION_HMAC_SECRET || undefined;
const cleAncienne = () => process.env.SUPABASE_SERVICE_ROLE_KEY || undefined;

/**
 * Le jeton d'invitation d'un athlète ; `null` sans clé du serveur ou sans identifiant valide
 * (jamais un jeton calculé sur une valeur par défaut : il serait devinable).
 * Fabriqué avec la clé dédiée si elle existe, sinon avec l'ancienne (même jeton qu'avant).
 */
export function jetonInvitation(id: string, maitre: string | undefined = cleDediee() ?? cleAncienne()): string | null {
  if (!maitre || !estUuid(id)) return null;
  const cle = createHmac("sha256", maitre).update(ETIQUETTE).digest();
  return createHmac("sha256", cle).update(id.toLowerCase()).digest().subarray(0, 16).toString("base64url");
}

/** Comparaison à temps constant d'un jeton reçu à celui d'UNE clé ; sans clé : non. */
function egalA(id: string, jeton: string, maitre: string | undefined): boolean {
  const attendu = jetonInvitation(id, maitre);
  if (!attendu) return false;
  const a = Buffer.from(attendu), b = Buffer.from(jeton);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Le jeton reçu est-il celui de CET athlète ? Celui de la clé dédiée OU celui de l'ancienne
 * clé (liens déjà partagés), chacun comparé à temps constant, et les DEUX toujours calculés
 * (pas de court-circuit qui dirait par sa durée laquelle a répondu). Tout le reste : non.
 */
export function jetonValide(id: unknown, jeton: unknown, maitres: string | readonly (string | undefined)[] = [cleDediee(), cleAncienne()]): boolean {
  if (!estUuid(id) || !estJeton(jeton)) return false;
  const cles = typeof maitres === "string" ? [maitres] : maitres;
  let ok = false;
  for (const m of cles) ok = egalA(id, jeton, m) || ok;
  return ok;
}
