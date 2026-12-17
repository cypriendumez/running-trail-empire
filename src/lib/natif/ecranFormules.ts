/**
 * CE QUE LA PAGE DES FORMULES MONTRE DANS L'APPLI DES STORES — décisions pures (17/12/2026),
 * sorties de `app/pricing/page.tsx` pour être jouées par `tests/appstore-ecrans.test.ts`.
 * Un examinateur d'Apple ne doit y voir rien d'incomplet (« … » sans fin) ni de trompeur
 * (« Créer mon compte » à un compte connecté, « 7 jours d'essai offerts » à un essai fini).
 */

/** La réponse de `/api/billing/essai`, `null` tant qu'elle n'est pas arrivée (ou illisible). */
export type EtatEssai = { connecte: boolean; jours: number; vente: boolean; abonnement: "site" | "autre" | null } | null;

/**
 * Sous la carte Gratuit : « Créer mon compte » à un visiteur SANS compte seulement. Un compte
 * connecté sans essai ni abonnement en cours y lit « Ta formule actuelle » ; en essai ou abonné,
 * rien (la formule gratuite n'est pas la sienne). `inconnu` : la réponse n'est pas là.
 */
export function carteGratuite(essai: EtatEssai): "creer" | "actuelle" | "rien" | "inconnu" {
  if (!essai) return "inconnu";
  if (!essai.connecte) return "creer";
  return essai.abonnement === null && essai.jours === 0 ? "actuelle" : "rien";
}

/** La ligne « N jours d'essai offerts à l'inscription » : dans l'appli, à un visiteur sans compte seulement. */
export function ligneEssaiDansLAppli(essai: EtatEssai): boolean {
  return essai !== null && !essai.connecte;
}

export type EtatPrix = "attente" | "pret" | "vide" | "deconnecte";

/**
 * Les prix du store, et ce qu'on en dit. Sans compte, pas de prix (RevenueCat les lit pour un
 * identifiant) : `deconnecte`. Aucun prix rendu, ou pas de réponse en `delaiMs` : `vide` — jamais
 * une attente sans fin.
 */
export async function chargerPrixStore(
  idUtilisateur: () => Promise<string | null>,
  prixDansLAppli: (id: string) => Promise<Record<string, string>>,
  delaiMs: number,
): Promise<{ etat: Exclude<EtatPrix, "attente">; prix: Record<string, string> }> {
  const id = await idUtilisateur().catch(() => null);
  if (!id) return { etat: "deconnecte", prix: {} };
  let minuterie: ReturnType<typeof setTimeout> | undefined;
  const prix = await Promise.race([
    prixDansLAppli(id),
    new Promise<Record<string, string>>((ok) => { minuterie = setTimeout(() => ok({}), delaiMs); }),
  ]).catch(() => ({} as Record<string, string>));
  clearTimeout(minuterie);
  return Object.keys(prix).length ? { etat: "pret", prix } : { etat: "vide", prix: {} };
}
