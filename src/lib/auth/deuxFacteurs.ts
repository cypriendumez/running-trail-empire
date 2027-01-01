import { aUnSecondFacteur } from "@/lib/auth/mfa";
import { sessionDeLienRecente } from "@/lib/auth/sessionLien";
import { aal2Exige, facteurRetire, lectureSessionEnPanne, sessionCoupee } from "@/lib/auth/mfaNavigateur";

/**
 * DOUBLE AUTHENTIFICATION — « J'AI PERDU MON TÉLÉPHONE » (08/11/2026).
 *
 * Choix de Cyprien : la récupération passe par un LIEN E-MAIL. Deux temps, deux routes :
 * 1. `demanderRetrait` (`/api/auth/2fa/perdu`) — depuis l'écran du code, une session ouverte avec
 *    le mot de passe (`aal1`) demande un lien. Il part à l'adresse DU COMPTE, jamais ailleurs : qui
 *    a volé le mot de passe sans la boîte mail ne reçoit rien.
 * 2. `retirerDeuxFacteurs` (`/api/auth/2fa/retirer`) — le lien cliqué (session née d'un lien
 *    e-mail il y a moins d'une heure, `lib/auth/sessionLien`) retire les facteurs, puis un AVIS
 *    part à la même adresse : si ce n'était pas le titulaire, il le sait aussitôt.
 *
 * ⚠️ CE QUE CELA VEUT DIRE, ET CYPRIEN L'A CHOISI EN CONNAISSANCE DE CAUSE : la double
 * authentification protège d'un mot de passe volé ou réutilisé (le cas courant), pas d'une boîte
 * mail compromise — qui permet déjà « mot de passe oublié ».
 *
 * Logique séparée des routes pour être testée par son comportement (`tests/deux-facteurs.test.ts`).
 */

export type Reponse = { status: number; body: Record<string, unknown> };
type Utilisateur = { id: string; email?: string | null; factors?: { id?: string; status?: string; factor_type?: string }[] | null };

export async function demanderRetrait(d: {
  utilisateur: () => Promise<Utilisateur | null>;
  autoriser: (cle: string) => Promise<boolean>;
  envoyerLien: (email: string) => Promise<boolean>;
}): Promise<Reponse> {
  const user = await d.utilisateur();
  if (!user) return { status: 401, body: { ok: false, error: "non_connecte" } };
  if (!aUnSecondFacteur(user)) return { status: 400, body: { ok: false, error: "sans_deux_facteurs" } };
  if (!user.email) return { status: 400, body: { ok: false, error: "sans_adresse" } };
  if (!(await d.autoriser(`2fa-perdu:${user.id}`))) return { status: 429, body: { ok: false, error: "trop_de_liens" } };
  return (await d.envoyerLien(user.email))
    ? { status: 200, body: { ok: true } }
    : { status: 502, body: { ok: false, error: "envoi_impossible" } };
}

export async function retirerDeuxFacteurs(d: {
  utilisateur: () => Promise<Utilisateur | null>;
  jetonAcces: () => Promise<string | undefined>;
  autoriser: (cle: string) => Promise<boolean>;
  listerFacteurs: (userId: string) => Promise<{ ids: string[] } | { erreur: string }>;
  supprimerFacteur: (userId: string, id: string) => Promise<string | null>;
  /** Déconnecte toutes les AUTRES sessions du compte ; rend l'erreur, ou `null`. */
  revoquerAutresSessions: () => Promise<string | null>;
  prevenir: (email: string) => Promise<void>;
  journaliser: (userId: string, message: string) => Promise<void>;
}): Promise<Reponse> {
  const user = await d.utilisateur();
  if (!user) return { status: 401, body: { ok: false, error: "non_connecte" } };
  // ⚠️ LA PREUVE : un lien reçu par e-mail, cliqué il y a moins d'une heure. Une session ouverte
  // avec le seul mot de passe ne retire RIEN — sinon la double authentification ne servirait à rien.
  if (!sessionDeLienRecente(await d.jetonAcces())) return { status: 403, body: { ok: false, error: "lien_requis" } };
  if (!(await d.autoriser(`2fa-retrait:${user.id}`))) return { status: 429, body: { ok: false, error: "trop_de_requetes" } };

  const liste = await d.listerFacteurs(user.id);
  if ("erreur" in liste) {
    await d.journaliser(user.id, `Retrait 2FA : facteurs illisibles — ${liste.erreur}`);
    return { status: 503, body: { ok: false, error: "indisponible" } };
  }
  for (const id of liste.ids) {
    const erreur = await d.supprimerFacteur(user.id, id);
    if (erreur) {
      await d.journaliser(user.id, `Retrait 2FA : facteur ${id} non supprimé — ${erreur}`);
      return { status: 500, body: { ok: false, error: "echec" } };
    }
  }
  // ⚠️ LES AUTRES SESSIONS TOMBENT (relecture du 08/11/2026) : une session ouverte avec un mot de
  // passe volé, laissée en attente sur l'écran du code, deviendrait PLEINEMENT valide dès que la
  // double authentification disparaît. Seule celle du titulaire, qui vient de cliquer, reste.
  // Un échec n'annule pas le retrait (déjà fait), mais se lit au journal.
  if (liste.ids.length) {
    const erreur = await d.revoquerAutresSessions();
    if (erreur) await d.journaliser(user.id, `Retrait 2FA : autres sessions non déconnectées — ${erreur}`);
  }
  if (user.email && liste.ids.length) await d.prevenir(user.email);
  return { status: 200, body: { ok: true, retires: liste.ids.length } };
}

/**
 * L'AVIS D'ACTIVATION (relecture du 08/11/2026) : quelqu'un qui connaît le mot de passe d'un compte
 * SANS double authentification pourrait l'activer avec SON téléphone et enfermer le titulaire
 * dehors. Le lien « téléphone perdu » l'en sortirait, mais encore faut-il qu'il le sache : un
 * e-mail part donc à l'adresse du compte quand l'activation passe par l'ÉCRAN DE PACEVO (la carte
 * des réglages l'appelle juste après le premier code ; la session est alors `aal2`).
 *
 * ⚠️ LIMITE, À DIRE (relecture du 08/11/2026) : qui appelle GoTrue directement (`mfa.enroll` puis
 * `verify`, avec la clé publique) active sans passer par ici, et AUCUN avis ne part. Le recours reste
 * « J'ai perdu mon téléphone ». Pour fermer ce trou, il faudrait détecter un facteur nouveau côté
 * serveur (à la connexion suivante, ou par un déclencheur sur `auth.mfa_factors`).
 */
export async function avertirActivation(d: {
  utilisateur: () => Promise<Utilisateur | null>;
  autoriser: (cle: string) => Promise<boolean>;
  prevenir: (email: string) => Promise<boolean>;
}): Promise<Reponse> {
  const user = await d.utilisateur();
  if (!user) return { status: 401, body: { ok: false, error: "non_connecte" } };
  // Rien d'activé : pas d'avis (sinon la route servirait à envoyer des e-mails trompeurs).
  if (!aUnSecondFacteur(user)) return { status: 400, body: { ok: false, error: "sans_deux_facteurs" } };
  if (!user.email) return { status: 400, body: { ok: false, error: "sans_adresse" } };
  if (!(await d.autoriser(`2fa-activee:${user.id}`))) return { status: 429, body: { ok: false, error: "trop_de_requetes" } };
  return (await d.prevenir(user.email))
    ? { status: 200, body: { ok: true } }
    : { status: 502, body: { ok: false, error: "envoi_impossible" } };
}

/**
 * DÉSACTIVER DEPUIS LES RÉGLAGES, ET LE DIRE AU TITULAIRE (01/01/2027).
 *
 * Le défaut : la carte des réglages appelait GoTrue depuis le navigateur et personne n'était
 * prévenu. Le retrait passe désormais par le serveur : l'avis part avec lui, et ne dépend plus d'un
 * second appel du navigateur (onglet fermé, réseau coupé).
 *
 * La limite porte sur l'AVIS (une boucle activer / désactiver viderait le quota d'e-mails de tous),
 * jamais sur le retrait : le titulaire a alors déjà reçu plusieurs avis dans l'heure.
 *
 * ⚠️ LIMITE, À DIRE : qui possède déjà une session `aal2` et appelle GoTrue directement retire le
 * facteur sans passer par ici, et AUCUN avis ne part (même trou que `avertirActivation`).
 */
export async function desactiverDeuxFacteurs(d: {
  /** `user: null` SANS erreur = la garde du second facteur attend encore le code (`lib/supabase/server`). */
  session: () => Promise<{ user: Utilisateur | null; erreur: unknown }>;
  /** Par GoTrue, avec la session de la personne : il refuse tout ce qui n'est pas `aal2`. Rend l'erreur, ou `null`. */
  retirerFacteur: (id: string) => Promise<unknown>;
  autoriserAvis: (cle: string) => Promise<boolean>;
  prevenir: (email: string, userId: string) => Promise<void>;
  journaliser: (userId: string | null, message: string) => Promise<void>;
}): Promise<Reponse> {
  const { user, erreur: eSession } = await d.session();
  // Une panne n'est pas une session absente : un 401 renverrait la personne à la connexion.
  if (lectureSessionEnPanne(eSession)) {
    await d.journaliser(null, `Désactivation 2FA : session illisible — ${decrire(eSession)}`);
    return { status: 503, body: { ok: false, error: "indisponible" } };
  }
  if (eSession) return { status: 401, body: { ok: false, error: "non_connecte" } };
  if (!user) return { status: 403, body: { ok: false, error: "code_requis" } };

  let retires = 0;
  let refus: Reponse | null = null;
  for (const f of user.factors ?? []) {
    if (f.status !== "verified" || !f.id) continue;
    const erreur = await d.retirerFacteur(f.id);
    if (!erreur) { retires++; continue; }
    if (facteurRetire(erreur)) continue; // déjà retiré ailleurs : rien à faire
    if (sessionCoupee(erreur)) refus = { status: 401, body: { ok: false, error: "non_connecte" } };
    else if (aal2Exige(erreur)) refus = { status: 403, body: { ok: false, error: "code_requis" } };
    else {
      // ⚠️ RÉPONSE PERDUE ≠ RETRAIT REFUSÉ (relecture du 01/01/2027) : GoTrue a pu supprimer le
      // facteur avant la coupure. On relit ; sinon la protection tomberait sans avis, et un second
      // essai ne trouverait plus rien à annoncer.
      const relu = await d.session();
      const tombe = !!relu.user && !(relu.user.factors ?? []).some((g) => g.id === f.id);
      if (tombe) { retires++; continue; }
      await d.journaliser(user.id, `Désactivation 2FA : ${relu.user ? "facteur non retiré" : "état du facteur inconnu"} — ${decrire(erreur)}`);
      refus = { status: 502, body: { ok: false, error: "echec" } };
    }
    break;
  }
  // Dès qu'UN facteur est tombé, le titulaire est prévenu, même si la suite a échoué. ⚠️ Deux
  // facteurs vérifiés (deux onglets des réglages ouverts avant l'activation) : si le second résiste,
  // l'e-mail dit « désactivée » alors qu'il en reste un. Rare, et du bon côté : l'écran relit l'état.
  if (retires) await avertirDesactivation(user, d);
  return refus ?? { status: 200, body: { ok: true, retires } };
}

/** Ne lève jamais : le facteur est déjà retiré, et un avis manqué doit se lire au journal. */
async function avertirDesactivation(user: Utilisateur, d: Pick<Parameters<typeof desactiverDeuxFacteurs>[0], "autoriserAvis" | "prevenir" | "journaliser">): Promise<void> {
  const nonEnvoye = (cause: string) => d.journaliser(user.id, `Avis de désactivation 2FA non envoyé : ${cause}`);
  try {
    if (!user.email) return await nonEnvoye("compte sans adresse");
    if (!(await d.autoriserAvis(`2fa-desactivee:${user.id}`))) return await nonEnvoye("trop d'avis dans l'heure");
    await d.prevenir(user.email, user.id);
  } catch (e) {
    await nonEnvoye(decrire(e));
  }
}

/** L'erreur de GoTrue pour le journal : classe, statut, code et texte. */
function decrire(e: unknown): string {
  const x = e as { name?: string; status?: number; code?: string; message?: string };
  return [x.name, x.status, x.code, x.message].filter((v) => v !== undefined && v !== "").join(" ") || String(e);
}
