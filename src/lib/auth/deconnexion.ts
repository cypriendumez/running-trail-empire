import { CLE_CARTE_GARDEE } from "@/lib/carte/carteHorsLigne";
import { CLE_EN_COURS, CLE_ATTENTE, oublierCoursesEnMemoire } from "@/lib/courses/horsLigne";
import { CLE_POSITION_CARTE } from "@/lib/carte/dernierePosition";
import { CLE_GARDE } from "@/lib/pwa/pagesGardees";
import { compteSupprimeAppleSante } from "@/lib/natif/appleSante";
import { effacerParcoursLocaux } from "@/lib/carte/parcoursLocaux";

/**
 * LE SERVEUR D'AUTHENTIFICATION DIT-IL QUE CE COMPTE N'EXISTE PLUS ? (seconde relecture, 17/12/2026)
 * GoTrue répond `user_not_found` avec le statut **403** (et non 404) quand le jeton désigne un compte
 * supprimé : on se fie au code, le statut 404 n'est qu'un filet. Toute autre erreur, ou pas de réponse
 * (hors ligne), = on ne sait pas : `false`, on ne détruit rien sur un doute.
 */
export async function compteDisparuSelonServeur(
  auth: { getUser: () => Promise<{ error: { code?: string; status?: number } | null }> },
): Promise<boolean> {
  try {
    const { error } = await auth.getUser();
    return !!error && (error.code === "user_not_found" || error.status === 404);
  } catch { return false; }
}

/**
 * SE DÉCONNECTER, PROPREMENT — une seule fonction pour la barre latérale, la barre du
 * haut et la barre d'onglets du téléphone.
 *
 * ⚠️ ELLE VIDE CE QUE LE TÉLÉPHONE GARDE : depuis que la page « Enregistrer » est
 * conservée hors ligne par le service worker (elle contient les séances de l'athlète), et
 * que les courses attendent le réseau dans localStorage, une déconnexion sans ménage
 * laisserait les données d'une personne à la suivante sur le même appareil.
 */
export async function deconnexion(options: { compteSupprime?: boolean } = {}): Promise<void> {
  // ⚠️ L'APPLI IPHONE D'ABORD (03/12/2026) : retirer ce téléphone des notifications du compte,
  // AVANT de fermer la session (la route exige d'être connecté). Sinon il recevrait encore les
  // notifications de la personne qui vient de se déconnecter. Hors de l'appli : rien à retirer.
  try { const { oublierAppareil } = await import("@/lib/push/natif"); await oublierAppareil(); } catch { /* best effort */ }
  // Import PARESSEUX : le client Supabase (≈ 220 kB de JS) ne se charge qu'au clic sur
  // « Déconnexion », pas à chaque page où vit un bouton de déconnexion (toutes).
  //
  // ⚠️ COMPTE SUPPRIMÉ = TOUT PART (audit App Store / vie privée, 17/12/2026). Les parcours gardés dans ce
  // navigateur (`trail_routes:<compte>`) RESTENT à une simple déconnexion (ils n'existent parfois que là),
  // mais pas après la suppression du compte. On le sait de deux façons : l'appelant le dit
  // (`compteSupprime`), ou le serveur d'authentification répond que ce compte n'existe plus
  // (`user_not_found`, que GoTrue rend en 403, pas en 404) — c'est ce qui arrive juste après `/api/account/delete`, quel que soit l'écran
  // qui appelle ensuite `deconnexion()`. Sans réponse (hors ligne), on garde : on ne détruit pas sur un doute.
  let idCompte: string | null = null;
  let compteDisparu = options.compteSupprime === true;
  try {
    const { createClient } = await import("@/lib/supabase/client");
    const sb = createClient();
    try { idCompte = (await sb.auth.getSession()).data.session?.user.id ?? null; } catch { /* session illisible */ }
    if (!compteDisparu && idCompte) compteDisparu = await compteDisparuSelonServeur(sb.auth);
    await sb.auth.signOut();
  } catch { /* la session est peut-être déjà morte */ }
  if (compteDisparu && idCompte) compteSupprimeAppleSante(idCompte);
  if (compteDisparu) { try { effacerParcoursLocaux(idCompte); } catch { /* stockage refusé */ } }
  oublierCoursesEnMemoire();
  try { localStorage.removeItem(CLE_EN_COURS); localStorage.removeItem(CLE_ATTENTE); } catch { /* stockage refusé */ }
  // La dernière position où s'est ouverte la Carte (≈ 1 km) : la personne suivante sur cet
  // appareil n'a pas à voir la carte s'ouvrir chez la précédente.
  try { localStorage.removeItem(CLE_POSITION_CARTE); } catch { /* stockage refusé */ }
  // La date de la carte gardée hors ligne : la carte, elle, part avec les caches plus bas.
  try { localStorage.removeItem(CLE_CARTE_GARDEE); } catch { /* stockage refusé */ }
  // ⚠️ ET LE RESTE DE CE QUI EST PERSONNEL (08/11/2026) : brouillons de messages, révisions
  // du cours. Les préférences d'affichage (son, thème) restent. Les parcours `trail_routes:<compte>`
  // AUSSI (sauf compte supprimé, plus haut) : quand la sauvegarde en ligne a échoué, ils ne vivent QUE là (« Enregistré dans
  // CE navigateur seulement ») — les effacer à la déconnexion les détruirait sans retour.
  try {
    const perso = /^(rte:draft:|cours-)/;
    for (const k of Object.keys(localStorage)) if (perso.test(k)) localStorage.removeItem(k);
    sessionStorage.clear();
  } catch { /* stockage refusé */ }
  // ⚠️ LE WORKER D'ABORD (21/12/2026) : s'il est en train de garder l'accueil ou le calendrier, il les
  // réécrirait juste après notre ménage. On lui dit d'arrêter, une seconde au plus, puis on vide tout.
  try {
    localStorage.removeItem(CLE_GARDE);
    const sw = navigator.serviceWorker?.controller;
    if (sw) await new Promise<void>((fini) => {
      const canal = new MessageChannel();
      canal.port1.onmessage = () => fini();
      setTimeout(fini, 1000);
      sw.postMessage({ type: "oublier-pages" }, [canal.port2]);
    });
  } catch { /* pas de worker */ }
  try {
    if (typeof caches !== "undefined") for (const k of await caches.keys()) await caches.delete(k);
  } catch { /* pas de cache */ }
}
