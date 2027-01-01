// ─────────────────────────────────────────────────────────────────────────────
//  PLAFOND D'APPELS IA PAR ATHLÈTE ET PAR JOUR.
//
//  POURQUOI CE MODULE EXISTE. Tant que la clé Gemini est sur le palier gratuit, la
//  contrainte est un plafond de 20 requêtes/jour PARTAGÉ par toute l'application :
//  le produit tombe en panne pour tout le monde dès les premiers clients. En passant
//  la clé en payant, ce plafond disparaît — et le risque CHANGE DE NATURE. Il ne
//  s'agit plus d'une panne bruyante mais d'une facture silencieuse : une clé payante
//  sans plafond par athlète est un chèque en blanc, qu'une boucle, un script ou un
//  simple usage intensif suffit à vider.
//
//  CHIFFRES MESURÉS SUR LE COMPTE DE PRODUCTION (pas estimés).
//
//  ⚠️ REMESURÉ LE 07/09/2026, ET LE CHIFFRE AVAIT DÉRIVÉ. Le contexte pesait 18 336
//  caractères ; il en pèse 20 124 (≈ 5 031 jetons), soit +9,8 %, parce que quatre blocs
//  ont été ajoutés à l'invite du coach — terrain de la course, relecture de l'exécution,
//  pente de progression, nutrition du jour de course. Un commentaire qui annonce un
//  chiffre « mesuré » vieillit mal : celui-ci sous-estimait le coût réel.
//  Un appel coach coûte donc ≈ 0,30 centime d'euro (au lieu de 0,29), sortie comprise. C'est une
//  MOYENNE : un échange du cours avec tout l'historique et la réponse la plus longue
//  (≈ 7 500 jetons d'entrée, 1 784 de sortie) en coûte ≈ 0,58 (estimé le 25/12/2026).
//
//  L'analyse de séance (`/api/ai/analyse-seance`), elle, a été mesurée à 0,128 centime :
//  412 jetons d'entrée, 211 de réponse, 298 de raisonnement. Deux fois moins chère que
//  l'appel coach, et mémorisée à vie par séance — une séance passée n'est jamais
//  repayée. La SORTIE représente 91 % de son coût, ce qui est la raison pour laquelle
//  l'écart Premium porte sur le contexte donné et non sur la longueur du texte produit.
//
//  Ce qui donne, par athlète (l'appel coach, avant la TVA due sur l'achat) :
//
//      4 appels/jour  → 0,36 €/mois   (usage courant)
//     20 appels/jour  → 1,80 €/mois   (le plafond de Premium, atteint CHAQUE jour)
//
//  ⚠️ LE COACH IA AVANCÉ (Premium, `lib/ai/relectureServeur`) N'EST PAS DANS CE PLAFOND.
//  Il ne répond à aucune question : il relit les séances clés quand le plan change.
//  Mesuré le 28/09/2026 sur le compte de Cyprien : 9 664 jetons d'entrée, 498 de sortie
//  (raisonnement compris) ≈ 0,38 c€ la relecture. Bornée à APPELS_MAX_JOUR (3) par jour et
//  par athlète, et réutilisée tant que les séances ne changent pas : ≈ 0,11 €/mois en usage
//  normal (une relecture par jour), 0,34 € au pire. La décompter des crédits de l'athlète
//  lui ferait payer une fonction qu'il n'a pas demandée.
//
//  D'où le plafond ci-dessous : large pour un usage réel (un athlète en fait trois
//  ou quatre), mais qui borne le pire cas à une fraction supportable du prix.
//
//  ⚠️ LE COMPTEUR N'EST PLUS DANS `notifications` (25/12/2026). Le coureur a le droit d'effacer
//  et de modifier SES lignes de cette table : il pouvait remettre son compteur à zéro. Et le
//  « lire, puis écrire » laissait passer ensemble des appels simultanés. Il vit maintenant dans
//  `rate_limits` (migration 037, déjà en production), que seule la clé de service atteint, et
//  `rate_limit_hit` compte et décide en UNE opération.
// ─────────────────────────────────────────────────────────────────────────────
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Acces } from "@/lib/billing/access";

/**
 * Appels IA autorisés par jour, selon l'accès.
 *
 * CHIFFRÉ LE 25/12/2026 SUR LE CAS LE PLUS DUR, avec la formule unique (12,99 €/mois ou
 * 99,90 €/an) : abonnement à l'ANNÉE, coach ET aide saturés chaque jour, commission du store
 * et TVA retenues, cotisations et impôt payés, TVA de 20 % non récupérable sur l'IA. Trente
 * appels au coach et vingt questions d'aide y vendaient à perte (−4,90 €/mois). Vingt et cinq
 * ne perdent plus rien (2 centimes de reste, avant les mails), À CONDITION d'être inscrit au Small
 * Business Program d'Apple (15 %) : sans lui, la commission est de 26 % dans l'Union et ce cas repasse
 * sous zéro. Prix de l'IA en dollars, au cours de la BCE du 24/12/2026 (1 $ = 0,935 €).
 *
 * ⚠️ CE QUE CE CALCUL NE PROMET PAS : il compte les échanges à leur coût MOYEN. Vingt échanges de
 * longueur MAXIMALE chaque jour feraient perdre ≈ 2,13 €/mois sur l'année achetée en boutique et
 * ≈ 0,28 €/mois sur l'année du site ; dix par jour laissent encore un bénéfice partout, à la même
 * condition des 15 %. `tests/plafond-support.test.ts` fige ces chiffres.
 *
 * ⚠️ C'est le tarif ANNUEL qui contraint : les mois offerts diminuent le revenu, pas l'IA.
 * L'usage courant tourne autour de quatre appels par jour : le plafond ne borne que la boucle,
 * le script et l'abus, ce qui rend une clé payante dangereuse sans lui.
 */
/**
 * PLAFOND SÉPARÉ POUR LA BULLE D'AIDE.
 *
 * ⚠️ ELLE N'AVAIT AUCUN PLAFOND, ET AUCUN VERROU. `/api/ai/support` n'exigeait que
 * d'être connecté : un compte à 0 € obtenait donc une réponse écrite par le modèle, et
 * RIEN ne bornait le nombre d'appels — alors que c'est exactement ce que ce module
 * existe pour empêcher. Coût ESTIMÉ, entrée comprise
 * (≈ 15 000 jetons de notice, 0,30 $ le million) : ≈ 0,5 centime l'appel, 0,65 avec 1 200 jetons de
 * sortie. Les 0,28 centime notés ici jusqu'au 25/12/2026 ne comptaient que la sortie.
 *
 * DEUX DÉCISIONS, ET ELLES NE VONT PAS DE SOI :
 *
 * 1. LE GRATUIT EN GARDE. Le fermer entièrement serait cohérent avec `PLAFOND_JOUR`,
 *    mais l'assistant explique le produit à quelqu'un qui hésite à le payer : c'est du
 *    service client, et c'est ce qui convertit. Cinq questions par jour laissent de quoi
 *    comprendre l'application, et bornent la boucle.
 *
 * 2. C'EST UN COMPTEUR À PART, pas une ponction sur `PLAFOND_JOUR`. Un client payant
 *    qui demande où changer sa langue ne doit pas y perdre un appel au coach : il aurait
 *    payé une question d'interface au prix d'une séance analysée. Chaque compteur a sa clé.
 *
 * Rappel : une réponse trouvée dans la base de connaissances (32 % des questions) ne
 * passe par aucun modèle et ne doit RIEN consommer. Seul l'appel au modèle est compté.
 */
export const PLAFOND_SUPPORT_JOUR: Record<Acces, number> = {
  gratuit: 5,
  // 5 pour tous (25/12/2026), au lieu de 20 : chaque question renvoie au modèle toute la notice de
  // l'application (≈ 60 000 caractères). À 10 par jour, un abonné annuel des stores qui sature tout
  // coûtait plus qu'il ne rapporte. Au-delà, la base d'aide continue de répondre, sans modèle.
  essai: 5,
  starter: 5,
  premium: 5,
};

/** Quel compteur du jour : le coach et l'analyse, ou la bulle d'aide. */
export type Compteur = "ia" | "support";
const PLAFONDS: Record<Compteur, Record<Acces, number>> = {
  ia: null as unknown as Record<Acces, number>,      // rempli juste après (PLAFOND_JOUR)
  support: null as unknown as Record<Acces, number>,
};

export const PLAFOND_JOUR: Record<Acces, number> = {
  // Le palier gratuit permanent n'a AUCUN crédit, et c'est tout le modèle : il reçoit
  // gratuitement tout ce qui ne coûte rien (le plan, la synchro, les courses) et rien
  // de ce qui coûte. C'est ce qui protège la marge sans fermer la porte à personne.
  gratuit: 0,
  // L'essai montre les FONCTIONS Premium (on ne choisit pas une formule qu'on n'a pas vue),
  // avec la moitié de son VOLUME d'IA (Cyprien, 30/10/2026) : sept jours suffisent à juger.
  essai: 10,
  starter: 10,   // plus vendu ; un compte qui le porterait garde son plafond
  premium: 20,
};

PLAFONDS.ia = PLAFOND_JOUR;
PLAFONDS.support = PLAFOND_SUPPORT_JOUR;

/**
 * `accorde` dit si CET appel a le droit de partir. Le déduire d'une comparaison chez
 * l'appelant est exactement ce qu'on écrit de travers une fois sur deux (la première version
 * de ce module laissait passer le 26ᵉ appel) : on rend donc la décision explicite.
 */
export type EtatQuota = {
  plafond: number; accorde: boolean;
  /**
   * Le compteur n'a pas répondu, et pourquoi. Ce n'est pas « plafond atteint » : on refuse
   * parce qu'on ne sait pas, et il faut pouvoir le DIRE — les deux situations ne se résolvent
   * pas du même geste (attendre demain / réessayer dans un instant).
   */
  indisponible?: string;
};

/** La journée du compteur : 24 heures alignées sur minuit UTC (1 h ou 2 h du matin à Paris). */
export const FENETRE_JOUR_MS = 86_400_000;

/**
 * Compte UN appel sous cette clé et dit s'il passe. `admin` = client de SERVICE : la fonction
 * refuse tout autre rôle.
 *
 * ⚠️ PAS DE REPLI SUR LA MÉMOIRE, contrairement à `autoriserPartage` (lib/auth/limiteur) : là-bas,
 * bloquer une connexion légitime serait pire ; ici, une mémoire par instance rouvrirait le plafond
 * sur une clé payante. Un garde-fou de dépense se ferme quand il ne sait pas : un refus d'une
 * minute se rattrape, une boucle facturée, non.
 */
export async function compterAppelDuJour(admin: SupabaseClient, cle: string, max: number): Promise<EtatQuota> {
  if (max <= 0) return { plafond: max, accorde: false };
  try {
    const { data, error } = await admin.rpc("rate_limit_hit", { p_cle: cle, p_fenetre_ms: FENETRE_JOUR_MS, p_max: max });
    if (error) return { plafond: max, accorde: false, indisponible: `${error.code ?? "?"} ${error.message}` };
    if (typeof data !== "boolean") return { plafond: max, accorde: false, indisponible: "réponse inattendue du compteur" };
    return { plafond: max, accorde: data };
  } catch (e) {
    return { plafond: max, accorde: false, indisponible: e instanceof Error ? e.message : String(e) };
  }
}

/**
 * Consomme un appel et dit s'il est accordé.
 *
 * ⚠️ ON COMPTE AVANT L'APPEL, pas après. Compter après le succès paraît plus juste pour
 * l'athlète, mais dix requêtes parties en même temps passeraient toutes. Un appel qui échoue
 * coûte donc un crédit : c'est le prix d'un plafond qui tient vraiment.
 *
 * La formule est dans la clé : la base compte aussi les refus, et un coureur en essai qui a
 * insisté après son plafond, puis s'abonne le même jour, resterait sinon bloqué jusqu'au lendemain.
 * Le jour où il change de formule, il peut donc cumuler les deux plafonds (10 + 20), une fois.
 */
export function consommerAppelIA(
  admin: SupabaseClient,
  userId: string,
  etat: Acces,
  compteur: Compteur = "ia",
): Promise<EtatQuota> {
  return compterAppelDuJour(admin, `ia:${compteur}:${etat}:${userId}`, PLAFONDS[compteur][etat]);
}
