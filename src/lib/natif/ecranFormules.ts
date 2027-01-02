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

/**
 * L'ACCÈS EST-IL VRAIMENT OUVERT ? (01/01/2027). Le store dit « payé », mais c'est le webhook
 * RevenueCat qui ouvre l'accès, quelques secondes plus tard. L'écran annonçait « Ton abonnement est
 * actif » puis rechargeait un tableau de bord encore gratuit. On relit donc le serveur jusqu'à ce
 * qu'il le confirme ; `false` après le dernier essai : l'écran dit alors que l'activation est en
 * cours, il n'affirme rien. Une lecture ratée vaut « pas encore », jamais « oui ».
 */
export const PAUSES_ACCES_MS = [0, 1000, 2000, 3000, 4000, 5000, 5000];
export async function attendreAcces(lire: () => Promise<boolean>, pauses: readonly number[] = PAUSES_ACCES_MS, delaiLectureMs = 5000): Promise<boolean> {
  for (const ms of pauses) {
    if (ms) await new Promise((ok) => setTimeout(ok, ms));
    // Une requête qui ne répond jamais laissait tourner le sablier sans fin.
    let minuterie: ReturnType<typeof setTimeout> | undefined;
    const ouvert = await Promise.race([
      lire().catch(() => false),
      new Promise<boolean>((ok) => { minuterie = setTimeout(() => ok(false), delaiLectureMs); }),
    ]);
    clearTimeout(minuterie);
    if (ouvert) return true;
  }
  return false;
}

/** La réponse de `/api/billing/essai` dit-elle un ABONNEMENT en cours ? L'essai gratuit n'en est pas un. */
export function abonnementOuvert(reponse: unknown): boolean {
  const a = (reponse as { abonnement?: unknown } | null | undefined)?.abonnement;
  return a === "site" || a === "autre";
}

/**
 * L'ACHAT PAYÉ DONT L'ACCÈS N'EST PAS ENCORE OUVERT survit à la fermeture de l'appli. Le message dit
 * « rouvre l'appli » : au retour, le bouton d'achat réapparaissait sans un mot, à quelqu'un qui avait
 * payé. Lié au compte, et oublié après 24 h : le coureur a alors écrit, ou l'accès est ouvert.
 */
export const CLE_ACHAT_EN_ATTENTE = "pacevo_achat_en_attente";
export const ecrireAchatEnAttente = (id: string, maintenant: number): string => JSON.stringify({ id, le: maintenant });
export function achatEnAttente(brut: string | null, id: string | null, maintenant: number): boolean {
  if (!brut || !id) return false;
  try {
    const v = JSON.parse(brut) as { id?: unknown; le?: unknown } | null;
    return v?.id === id && typeof v.le === "number" && maintenant >= v.le && maintenant - v.le < 24 * 3600_000;
  } catch { return false; }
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
