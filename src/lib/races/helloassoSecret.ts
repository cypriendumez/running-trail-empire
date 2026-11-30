/**
 * LE SECRET HELLOASSO D'UNE ASSOCIATION, CHIFFRÉ CÔTÉ SERVEUR (30/11/2026).
 *
 * AES-256-GCM (`node:crypto`), clé de 32 octets en base64 dans `HELLOASSO_CLE_CHIFFREMENT` (variable
 * d'environnement, jamais en base ni dans git). Le slug de l'association est lié au chiffré (données
 * authentifiées) : un chiffré recopié sur la ligne d'une autre association ne se déchiffre pas.
 *
 * ⚠️ SERVEUR SEULEMENT. Le secret en clair ne quitte jamais ce module que pour l'appel à HelloAsso :
 * jamais dans une réponse, un journal ou l'écran d'admin (`masquerId` y montre la fin de l'ID, pas le secret).
 * Générer la clé : `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`.
 */
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const VERSION = "v1";

/** La clé de chiffrement, ou `null` si absente ou mal formée (≠ 32 octets) : l'appelant le dit et s'arrête. */
export function cleChiffrement(valeur: string | undefined = process.env.HELLOASSO_CLE_CHIFFREMENT): Buffer | null {
  const v = String(valeur ?? "").trim();
  if (!v) return null;
  const b = Buffer.from(v, "base64");
  return b.length === 32 ? b : null;
}

const b64u = (b: Buffer) => b.toString("base64url");

export function chiffrerSecret(secret: string, org: string, cle: Buffer): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", cle, iv);
  c.setAAD(Buffer.from(`helloasso:${org}`));
  const donnees = Buffer.concat([c.update(secret, "utf8"), c.final()]);
  return [VERSION, b64u(iv), b64u(c.getAuthTag()), b64u(donnees)].join(".");
}

/** Le secret en clair ; lève si le chiffré est vide (révoqué), altéré, d'une autre association ou d'une autre clé. */
export function dechiffrerSecret(chiffre: string, org: string, cle: Buffer): string {
  const [v, iv, tag, donnees] = String(chiffre ?? "").split(".");
  if (v !== VERSION || !iv || !tag || !donnees) throw new Error("secret chiffré illisible (vide ou révoqué)");
  const d = createDecipheriv("aes-256-gcm", cle, Buffer.from(iv, "base64url"));
  d.setAAD(Buffer.from(`helloasso:${org}`));
  d.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([d.update(Buffer.from(donnees, "base64url")), d.final()]).toString("utf8");
}

/** Ce que l'admin voit d'une clé : « …a1b2 » (4 derniers caractères de l'ID, jamais du secret). */
export const masquerId = (clientId: string) => `…${String(clientId ?? "").slice(-4)}`;
