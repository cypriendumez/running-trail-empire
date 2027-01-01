import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";

/**
 * LES LIENS SENSIBLES VALENT UNE HEURE, ET C'EST PACEVO QUI LE FAIT RESPECTER.
 *
 * Trois e-mails disent « ce lien expire dans une heure » : mot de passe oublié, premier mot de
 * passe, retrait de la double authentification. Le 25/12/2026, la durée des liens est passée de
 * 1 h à 24 h dans Supabase, pour laisser le temps de confirmer une inscription. Ce réglage est
 * UNIQUE : ces trois liens duraient donc 24 h sans que l'e-mail le dise (constaté le 01/01/2027).
 *
 * ⚠️ POURQUOI CHIFFRER, et pas seulement dater. Avec le jeton en clair dans l'adresse, il suffisait
 * de le présenter directement à Supabase (`/auth/v1/verify`, clé publique) pour sauter le contrôle
 * de date. Le jeton et son heure de départ sont donc scellés ensemble (AES-256-GCM) : hors de notre
 * serveur, le lien ne contient rien d'utilisable.
 *
 * La clé est dérivée de la clé d'administration Supabase, que ces routes exigent déjà : aucune
 * variable à ajouter. La changer périme les liens en cours, rien d'autre.
 *
 * ⚠️ SERVEUR UNIQUEMENT (clé d'administration, `node:crypto`) : jamais importé par un composant client.
 */
export const DUREE_LIEN_SENSIBLE_MS = 60 * 60 * 1000;

function cle(): Buffer {
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!secret) throw new Error("SUPABASE_SERVICE_ROLE_KEY absente : lien impossible à sceller");
  return Buffer.from(hkdfSync("sha256", secret, "", "pacevo-lien-email-v1", 32));
}

/** Le jeton et son heure de départ, chiffrés, prêts à entrer dans une adresse. */
export function scellerJeton(jeton: string, maintenant = Date.now()): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", cle(), iv);
  const corps = Buffer.concat([c.update(JSON.stringify({ j: jeton, t: maintenant }), "utf8"), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), corps]).toString("base64url");
}

export type JetonDuLien = { jeton: string; refus: null } | { jeton: null; refus: "expire" | "illisible" | "non_scelle" };

/** `expire` = le nôtre, mais de plus d'une heure. `illisible` = coupé, modifié, ou d'une autre clé. */
export function ouvrirJeton(scelle: string, maintenant = Date.now()): JetonDuLien {
  const secret = cle(); // hors du `try` : une clé absente est une panne, pas un lien illisible
  try {
    const brut = Buffer.from(scelle, "base64url");
    const d = createDecipheriv("aes-256-gcm", secret, brut.subarray(0, 12), { authTagLength: 16 });
    d.setAuthTag(brut.subarray(12, 28));
    const { j, t } = JSON.parse(Buffer.concat([d.update(brut.subarray(28)), d.final()]).toString("utf8")) as { j: string; t: number };
    if (maintenant - t > DUREE_LIEN_SENSIBLE_MS) return { jeton: null, refus: "expire" };
    return { jeton: j, refus: null };
  } catch {
    return { jeton: null, refus: "illisible" };
  }
}

/**
 * Le jeton à vérifier pour ce lien. Un lien `recovery` n'est accepté que SCELLÉ : un lien en clair
 * date d'avant ce contrôle, et rien ne dit son âge. Les autres (inscription) restent en clair, avec
 * la durée réglée dans Supabase. `null` : l'adresse ne porte aucun jeton.
 */
export function jetonDuLien(params: URLSearchParams, maintenant = Date.now()): JetonDuLien | null {
  const clair = params.get("token_hash");
  if (params.get("type") !== "recovery") return clair ? { jeton: clair, refus: null } : null;
  const scelle = params.get("scelle");
  if (scelle) return ouvrirJeton(scelle, maintenant);
  return clair ? { jeton: null, refus: "non_scelle" } : null;
}
