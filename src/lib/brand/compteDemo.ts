/**
 * LE COMPTE DE DÉMONSTRATION (examinateur d'Apple) — son adresse, lue par `scripts/compte-demo.ts` et par
 * les ligues. Ses séances sont INVENTÉES : il n'occupe jamais une place dans un classement de vrais coureurs.
 */
export const EMAIL_DEMO = "demo@pacevo.fr";
export const estCompteDemo = (email: unknown): boolean => typeof email === "string" && email.trim().toLowerCase() === EMAIL_DEMO;
