export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { estJetonOAuth, jetonDe } from "@/lib/intervals/auth";
import { revoquer } from "@/lib/intervals/oauth";
import { supprimerUtilisateur } from "@/lib/polar/oauth";
import { lireLiaison } from "@/lib/polar/synchro";
import { configurationGarmin } from "@/lib/garmin/oauth";
import { lireLiaison as lireLiaisonGarmin } from "@/lib/garmin/liaison";
import { rendreAccesGarmin } from "@/lib/garmin/retrait";
import { configurationHammerhead } from "@/lib/hammerhead/oauth";
import { lireLiaison as lireLiaisonHammerhead } from "@/lib/hammerhead/synchro";
import { rendreAccesHammerhead } from "@/lib/hammerhead/retrait";
import { configurationWahoo } from "@/lib/wahoo/oauth";
import { lireLiaison as lireLiaisonWahoo } from "@/lib/wahoo/synchro";
import { rendreAccesWahoo } from "@/lib/wahoo/retrait";
import { stripe, stripeConfigured } from "@/lib/stripe/client";
import { SEAU_PJ } from "@/lib/messages/piecesJointes";
import { journaliserEchec } from "@/lib/journal/echecServeur";
import { supprimerClientRevenueCat, NOM_CLE_REVENUECAT } from "@/lib/natif/revenuecatServeur";
import { pseudonymeCompte, selVisites } from "@/lib/visites/empreinte";

/**
 * Ce que voit l'athlète quand une étape échoue. Les étapes ne se défont pas (il n'y a pas
 * de transaction entre le stockage, Stripe et la base) : on ne promet donc pas que « rien
 * n'est perdu » dès que la première suppression a eu lieu (relecture du 08/11/2026). Chaque
 * étape se rejoue sans dommage : réessayer termine le travail.
 */
const RIEN_EFFACE = "Suppression impossible pour l'instant : rien n'a été effacé, ton compte est intact. Réessaie dans un instant, ou écris-nous.";
const EN_PARTIE = "Suppression interrompue avant la fin : ton compte existe encore, mais ta photo, tes pièces jointes ou ton inscription à la lettre ont pu être déjà effacées. Réessaie pour terminer, ou écris-nous.";
/** Le profil et tout ce qui en dépend sont partis ; seul l'identifiant de connexion reste. */
const DONNEES_EFFACEES = "Tes données sont effacées, mais la fermeture de ton identifiant de connexion a échoué. L'incident est enregistré et sera terminé à la main ; tu peux aussi nous écrire.";

// POST /api/account/delete — supprime le compte de l'utilisateur connecté (irréversible).
export async function POST() {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });

  const admin = createAdminClient();

  /**
   * ⚠️ L'ORDRE ET LES CONTRÔLES SONT ICI UNE OBLIGATION LÉGALE, PAS UNE PRÉCAUTION.
   *
   * Ces deux suppressions étaient « best-effort », dans un `try` qui ne pouvait RIEN
   * rattraper : un client Supabase RETOURNE ses erreurs, il ne les lève pas. Le compte
   * d'authentification était ensuite supprimé quoi qu'il arrive, et la route répondait
   * « ok ».
   *
   * Ce que ça donne quand la ligne `profiles` ne part pas : le nom, l'âge, le poids,
   * les pathologies déclarées, les notes de santé, les zones de blessure ET la clé
   * d'API intervals.icu restent en base — c'est cette ligne qui les emporte, 35 tables
   * cascadant depuis `profiles(id)` (pas `weight_logs`, qui dépend d'`auth.users` : effacée à part,
   * plus bas). L'athlète, lui, ne peut plus se connecter pour
   * réessayer : ses données sont non seulement conservées, mais devenues orphelines,
   * rattachées à personne, impossibles à réclamer. On lui a répondu que son compte
   * était supprimé.
   *
   * Un déclencheur existe déjà dans le schéma : `team_challenges.created_by` référence
   * `profiles(id)` SANS clause de suppression (migration 001, ligne 330). Un athlète
   * ayant créé un défi collectif verrait la suppression de son profil refusée par la
   * contrainte. Cette table n'a aucun écrivain à ce jour — le chemin n'est donc pas
   * atteignable aujourd'hui — mais la suppression peut échouer pour bien d'autres
   * raisons, et le résultat serait identique.
   *
   * On supprime donc les données D'ABORD, on VÉRIFIE, et on ne retire le compte que si
   * elles sont réellement parties. Un échec laisse l'athlète connecté, capable de
   * recommencer.
   */
  // Le jeton intervals.icu est lu AVANT l'effacement (la ligne `profiles` l'emporte), et rendu
  // APRÈS : sans cela, Pacevo restait autorisé chez intervals.icu (audit du 24/10/2026).
  //
  // ⚠️ ET TOUT CE QUE `profiles` N'EMPORTE PAS (audit du 08/11/2026). La cascade efface les
  // tables liées, pas : l'avatar (seau PUBLIC, toujours servi par son adresse), les pièces
  // jointes (seau privé), l'inscription à la lettre (clé : l'e-mail, la lettre partait encore
  // chaque lundi), les lignes du journal d'erreurs, ni l'abonnement Stripe (la carte restait
  // débitée). Chaque étape est lue ; une seule en échec arrête tout AVANT le profil.
  let entame = false;
  let resilie = false;
  const echec = async (etape: string, cause: string) => {
    await journaliserEchec(admin, { source: "compte", userId: user.id, url: "/api/account/delete", message: `Suppression de compte arrêtée (${etape}) : ${cause}` });
    const message = entame ? EN_PARTIE + (resilie ? " Ton abonnement est déjà résilié : tu ne seras plus prélevé." : "") : RIEN_EFFACE;
    // Le code porte le même sens dans les 5 langues (lib/i18n/erreurServeur, CODES_ERREUR).
    return NextResponse.json({ error: message, code: entame ? (resilie ? "en_partie_resilie" : "en_partie") : "rien_efface" }, { status: 500 });
  };
  const { data: montre, error: eMontre } = await admin.from("profiles").select("intervals_api_key").eq("id", user.id).maybeSingle();
  if (eMontre) return echec("lecture du profil", `${eMontre.code ?? "?"} ${eMontre.message}`);
  // La liaison Polar aussi est lue AVANT l'effacement (sa ligne part avec le profil) : le coureur doit
  // être supprimé chez Polar, sinon l'accès de Pacevo y survivrait au compte (contrat AccessLink, §3.3).
  const polar = await lireLiaison(admin, user.id);
  if (polar.etat === "illisible") return echec("lecture de la liaison Polar", polar.cause);
  // ⚠️ POLAR D'ABORD, AVANT TOUT EFFACEMENT. Retirer l'accès exige le jeton, et le jeton part avec le
  // profil : tenté après, un Polar injoignable laissait un accès que plus personne ne pouvait retirer.
  // Polar occupé ou injoignable (5xx, 429, 408, réseau) : on s'arrête sans rien effacer, le coureur
  // réessaie. Tout autre refus (403, 400, 410…) ne changera pas en réessayant : il ne doit PAS bloquer
  // le droit à l'effacement. On continue, le jeton sera effacé, et c'est écrit pour finir à la main.
  if (polar.etat === "reliee") {
    const r = await supprimerUtilisateur({ jeton: polar.liaison.jeton, polarUserId: polar.liaison.polar_user_id });
    const passager = r.status >= 500 || r.status === 429 || r.status === 408;
    if (r.etat !== "fait" && passager) return echec("retrait de l'accès Polar", `HTTP ${r.status}`);
    if (r.etat !== "fait") await journaliserEchec(admin, { source: "compte", userId: null, url: "/api/account/delete", message: `Utilisateur Polar ${polar.liaison.polar_user_id} : Polar répond ${r.status} au retrait, à la suppression du compte ; désinscription à vérifier dans l'outil AccessLink` });
  }

  // Garmin : même règle que Polar. Occupé, on s'arrête sans rien effacer ; refus durable, on continue et on l'écrit.
  let garminAVerifier = false;
  const garmin = await lireLiaisonGarmin(admin, user.id);
  if (garmin.etat === "illisible") return echec("lecture de la liaison Garmin", garmin.cause);
  if (garmin.etat === "reliee") {
    const r = await rendreAccesGarmin(admin, configurationGarmin(), garmin.liaison);
    if (r.etat === "aReessayer") return echec("retrait de l'accès Garmin", `HTTP ${r.status}`);
    if (r.etat === "aLaMain") await journaliserEchec(admin, { source: "compte", userId: null, url: "/api/account/delete", message: `Compte Garmin ${garmin.liaison.garmin_user_id} : Garmin répond ${r.status} au retrait, accès à retirer à la main` });
    else if (r.reste) await journaliserEchec(admin, { source: "compte", userId: null, url: "/api/account/delete", message: `Compte Garmin ${garmin.liaison.garmin_user_id} : des séances ont pu rester dans son calendrier Garmin à la suppression du compte` });
    // Dit au coureur : lui seul peut encore effacer ces séances ou cet accès, dans Garmin Connect.
    garminAVerifier = r.etat === "aLaMain" || r.reste === true;
  }

  // Hammerhead : même règle.
  let hammerheadAVerifier = false;
  const hammerhead = await lireLiaisonHammerhead(admin, user.id);
  if (hammerhead.etat === "illisible") return echec("lecture de la liaison Hammerhead", hammerhead.cause);
  if (hammerhead.etat === "reliee") {
    const r = await rendreAccesHammerhead(admin, configurationHammerhead(), hammerhead.liaison);
    if (r.etat === "aReessayer") return echec("retrait de l'accès Hammerhead", `HTTP ${r.status}`);
    if (r.etat === "aLaMain") await journaliserEchec(admin, { source: "compte", userId: null, url: "/api/account/delete", message: `Compte Hammerhead ${hammerhead.liaison.hammerhead_user_id} : Hammerhead répond ${r.status} au retrait, accès à retirer à la main` });
    hammerheadAVerifier = r.etat === "aLaMain";
  }

  // Wahoo : même règle. Ses séances partent avec le compte.
  let wahooAVerifier = false;
  const wahoo = await lireLiaisonWahoo(admin, user.id);
  if (wahoo.etat === "illisible") return echec("lecture de la liaison Wahoo", wahoo.cause);
  if (wahoo.etat === "reliee") {
    const r = await rendreAccesWahoo(admin, configurationWahoo(), wahoo.liaison);
    if (r.etat === "aReessayer") return echec("retrait de l'accès Wahoo", `HTTP ${r.status}`);
    if (r.etat === "aLaMain") await journaliserEchec(admin, { source: "compte", userId: null, url: "/api/account/delete", message: `Compte Wahoo ${wahoo.liaison.wahoo_user_id} : Wahoo répond ${r.status} au retrait, accès à retirer à la main` });
    wahooAVerifier = r.etat === "aLaMain";
  }

  // 1. Les fichiers : avatar public et pièces jointes, rangés sous `<compte>/`, retirés par
  //    lots jusqu'au dernier (`list` n'en rend que 1 000 à la fois).
  for (const seau of ["avatars", SEAU_PJ]) {
    for (let tour = 0; tour < 50; tour++) {
      const { data: fichiers, error: eListe } = await admin.storage.from(seau).list(user.id, { limit: 1000 });
      if (eListe) return echec(`fichiers ${seau}`, eListe.message);
      const chemins = (fichiers ?? []).map((f) => `${user.id}/${f.name}`);
      if (!chemins.length) break;
      entame = true;
      const { error: eRetrait } = await admin.storage.from(seau).remove(chemins);
      if (eRetrait) return echec(`fichiers ${seau}`, eRetrait.message);
    }
  }

  // 2. La lettre (par compte ET par adresse : une inscription du pied de page n'a pas de compte)
  //    et le journal d'erreurs rattaché au compte.
  entame = true;
  const { error: eLettreCompte } = await admin.from("newsletter_subscribers").delete().eq("user_id", user.id);
  if (eLettreCompte) return echec("lettre", `${eLettreCompte.code ?? "?"} ${eLettreCompte.message}`);
  if (user.email) {
    const { error: eLettreAdresse } = await admin.from("newsletter_subscribers").delete().eq("email", user.email.toLowerCase());
    if (eLettreAdresse) return echec("lettre", `${eLettreAdresse.code ?? "?"} ${eLettreAdresse.message}`);
  }
  // ⚠️ `weight_logs` DÉPEND D'`auth.users`, PAS DE `profiles` (migration 018, gardien des données de
  // santé, 06/12/2026) : elle ne cascadait qu'à la toute dernière étape (`deleteUser`). Si celle-ci
  // échouait, la route disait « tes données sont effacées » en gardant les pesées et leur note libre
  // (« maladie, règles… »). Elles partent ici, comme le reste, avant le profil.
  const { error: ePesees } = await admin.from("weight_logs").delete().eq("user_id", user.id);
  if (ePesees) return echec("pesées", `${ePesees.code ?? "?"} ${ePesees.message}`);
  const { error: eJournal } = await admin.from("error_logs").delete().eq("user_id", user.id);
  if (eJournal) return echec("journal", `${eJournal.code ?? "?"} ${eJournal.message}`);
  // Les visites gardent le pseudonyme STABLE du compte (`pseudonymeCompte`), qui les relierait encore
  // à lui : il est effacé, les visites restent comptées sans lui (page /suppression-compte, § 4).
  const pseudonyme = pseudonymeCompte({ sel: selVisites(), userId: user.id });
  if (pseudonyme) {
    const { error: eVisites } = await admin.from("visites").update({ compte: null }).eq("compte", pseudonyme);
    if (eVisites) return echec("visites", `${eVisites.code ?? "?"} ${eVisites.message}`);
  }

  // Les segments d'août 2026 : le tracé d'un lieu où ce coureur court. Le profil ne les emporte
  // pas (`created_by` passe à null), ils resteraient sans propriétaire.
  const { error: eSegments } = await admin.from("segments").delete().eq("created_by", user.id);
  if (eSegments) return echec("segments", `${eSegments.code ?? "?"} ${eSegments.message}`);

  // ⚠️ PAS DE SUPPRESSION ANTICIPÉE DES NOTIFICATIONS (relecture du 08/11/2026). Cette table
  // porte l'objectif de course, la course planifiée et l'état d'abonnement : effacée avant une
  // étape qui échoue, elle laissait un compte vivant sans objectif. `notifications.user_id`
  // cascade depuis `profiles(id)` (vérifié en production le 08/11/2026) : le profil l'emporte.
  //
  // 3. L'abonnement, en DERNIER avant le profil : une étape précédente en échec ne doit pas
  //    arrêter l'abonnement d'un compte qui reste en place ; après le profil, plus personne
  //    ne saurait lequel arrêter.
  const { data: facturation, error: eFacturation } = await admin.from("profiles").select("stripe_subscription_id").eq("id", user.id).maybeSingle();
  if (eFacturation) return echec("lecture de l'abonnement", `${eFacturation.code ?? "?"} ${eFacturation.message}`);
  const abonnement = (facturation as { stripe_subscription_id?: string | null } | null)?.stripe_subscription_id;
  if (abonnement && !stripeConfigured) {
    // Sans clé Stripe sur ce serveur, l'abonnement ne peut pas être arrêté d'ici. La suppression
    // continue (c'est un droit), mais la résiliation à faire à la main est écrite, avec l'id
    // que le profil emporte (relecture du 08/11/2026).
    await journaliserEchec(admin, { source: "compte", userId: user.id, url: "/api/account/delete", message: `Abonnement ${abonnement} à résilier à la main : Stripe non configuré sur ce serveur` });
  }
  if (abonnement && stripeConfigured) {
    try {
      await stripe.subscriptions.cancel(abonnement, { cancellation_details: { comment: "Suppression du compte" } });
      resilie = true;
    } catch (e) {
      // Déjà résilié chez Stripe : rien à arrêter, on continue.
      if ((e as { code?: string }).code !== "resource_missing") return echec("résiliation Stripe", e instanceof Error ? e.message : String(e));
    }
  }

  const { error: eProfil } = await admin.from("profiles").delete().eq("id", user.id);
  if (eProfil) {
    return echec("profil", eProfil.message);
  }
  // Les compteurs du jour (plafond d'IA, commentaires, contacts) portent l'identifiant du compte dans leur
  // clé, et `rate_limits` ne dépend d'aucune table. APRÈS le profil : avant, une suppression interrompue
  // remettrait le plafond d'IA à zéro. Un échec ne bloque plus rien : il s'écrit.
  const { error: eCompteurs } = await admin.from("rate_limits").delete().like("cle", `%:${user.id}`);
  if (eCompteurs) await journaliserEchec(admin, { source: "compte", userId: null, url: "/api/account/delete", message: `Compteurs du jour non effacés à la suppression du compte : ${eCompteurs.code ?? "?"} ${eCompteurs.message}` });
  // Au mieux : `revoquer` ne lève jamais, et un refus d'intervals.icu ne retient pas la suppression.
  const jeton = montre?.intervals_api_key;
  if (estJetonOAuth(jeton) && !(await revoquer(jetonDe(String(jeton))))) {
    // Pacevo reste autorisé chez intervals.icu pour un compte effacé : écrit, pour finir à la main.
    await journaliserEchec(admin, { source: "compte", userId: user.id, url: "/api/account/delete", message: "Autorisation intervals.icu non révoquée à la suppression du compte" });
  }

  // ⚠️ LE CLIENT REVENUECAT AUSSI (audit App Store, 17/12/2026) : l'appli iPhone l'a créé sous
  // l'identifiant du compte (`lib/natif/achat.ts`). APRÈS le profil (les données de Pacevo d'abord),
  // et sans jamais retenir la suppression. Clé absente, refus ou panne : une ligne PAR COMPTE, pour
  // finir à la main dans le tableau de bord RevenueCat (seconde relecture, 17/12/2026).
  // ⚠️ L'IDENTIFIANT VA DANS LE MESSAGE, PAS DANS `user_id` : aucune migration du dépôt ne montre
  // comment `error_logs` a été créée, donc rien ne prouve que `user_id` ne cascade pas depuis
  // `auth.users` — la ligne partirait avec le compte, deux lignes plus bas (et cette route efface
  // déjà les lignes `user_id = compte`, plus haut). C'est l'identifiant de compte (une suite
  // aléatoire, ni nom ni adresse) : le seul que RevenueCat connaît (`app_user_id`). Le pseudonyme
  // des visites, lui, ne permettrait pas de retrouver la fiche.
  const rc = await supprimerClientRevenueCat(user.id);
  if (!rc.ok) {
    const cause = rc.raison === "cle_absente" ? `${NOM_CLE_REVENUECAT} absente sur ce serveur`
      : rc.raison === "refus" ? `HTTP ${rc.statut}` : `réseau : ${rc.cause}`;
    await journaliserEchec(admin, { source: "compte", userId: null, url: "/api/account/delete", message: `Client RevenueCat ${user.id} non supprimé à la suppression du compte (${cause}) : à effacer à la main dans RevenueCat` });
  }

  // Seconde passe sur les visites (3e verdict de @Trésorier) : une page vue PENDANT la suppression a pu
  // réinscrire le pseudonyme après la première. Les données sont déjà parties : un échec n'arrête plus
  // rien, il est écrit (sans l'identifiant du compte) pour être fini à la main. Jouée dans les DEUX issues.
  const secondePasseVisites = async () => {
    if (!pseudonyme) return;
    const { error: eVisites2 } = await admin.from("visites").update({ compte: null }).eq("compte", pseudonyme);
    if (eVisites2) await journaliserEchec(admin, { source: "compte", url: "/api/account/delete", message: `Pseudonyme des visites non effacé après la suppression : ${eVisites2.code ?? "?"} ${eVisites2.message}` });
  };

  const { error } = await admin.auth.admin.deleteUser(user.id);
  // Les données sont parties, l'identifiant de connexion reste : à finir à la main, et DIT
  // comme tel. L'écran déconnecte l'athlète : rester sur un compte sans profil n'a plus de sens.
  if (error) {
    await journaliserEchec(admin, { source: "compte", userId: user.id, url: "/api/account/delete", message: `Suppression de compte arrêtée (compte de connexion, données déjà effacées) : ${error.message}` });
    await secondePasseVisites();
    return NextResponse.json({ error: DONNEES_EFFACEES, donneesEffacees: true, garminAVerifier, hammerheadAVerifier, wahooAVerifier }, { status: 500 });
  }
  await secondePasseVisites();
  return NextResponse.json({ ok: true, garminAVerifier, hammerheadAVerifier, wahooAVerifier });
}
