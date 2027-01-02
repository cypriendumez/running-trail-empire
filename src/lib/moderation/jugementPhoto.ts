import type { PhotoAControler } from "./filePhotos";

/**
 * CE QUE DEVIENT UNE CARTE de /admin/photos après un envoi, et le bouton de retour qu'elle offre
 * (02/01/2027). Sans React, pour être prouvé par un test.
 */
export type DecisionEcran = "validee" | "refusee" | "annuler";
export type Jugement = {
  /** `partie` : retirée ou jugée ailleurs entre-temps, il n'y a plus rien à décider. */
  statut: "validee" | "refusee" | "retiree" | "partie";
  /** Adresse publique d'une photo de profil que l'on vient de publier : c'est elle qu'on retire. */
  enLigne: string | null;
};
export type Reponse = { ok: boolean; status: number; enLigne: string | null; /** Dit par le SERVEUR : lui seul sait si la photo était en ligne. */ retiree: boolean };
type Photo = Pick<PhotoAControler, "cle" | "genre">;

export const DIT: Record<Jugement["statut"], string> = {
  validee: "Validée, visible des autres", refusee: "Refusée, cachée aux autres",
  retiree: "Retirée du profil", partie: "Plus rien à décider",
};

/** `undefined` = à décider. Un échec passager (réseau, 500) ne change rien à la carte. */
export function jugementApres(avant: Jugement | undefined, decision: DecisionEcran, r: Reponse): Jugement | undefined {
  if (!r.ok) return r.status === 404 || r.status === 409 ? { statut: "partie", enLigne: null } : avant;
  if (decision === "annuler") return undefined;
  if (r.retiree) return { statut: "retiree", enLigne: null };
  return { statut: decision, enLigne: r.enLigne };
}

/** Annuler, ou retirer une photo de profil publiée (son fichier d'origine n'existe plus). */
export function retourPossible(p: Photo, j: Jugement | undefined): { libelle: "Annuler" | "Retirer"; cle: string; decision: DecisionEcran } | null {
  if (!j || j.statut === "partie" || j.statut === "retiree") return null;
  return p.genre === "profil" && j.statut === "validee"
    ? { libelle: "Retirer", cle: j.enLigne ?? p.cle, decision: "refusee" }
    : { libelle: "Annuler", cle: p.cle, decision: "annuler" };
}
