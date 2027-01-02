export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { suggestable } from "@/lib/social/feed";
import { athletesSansAccord, athleteAccessible, athletesMasques, bloquesPour, dansAnnuaire } from "@/lib/social/visibilite";
import { estUuid } from "@/lib/social/amisLiens";
import { jetonValide } from "@/lib/social/jetonInvitation";
import { estComptePrive, etatDeStatut, statutNouveauSuivi } from "@/lib/social/confidentialite";
import { journaliserEchec } from "@/lib/journal/echecServeur";
import { chercherParPages, memeNom, motifsRecherche, motsRecherche, nomCorrespond } from "@/lib/social/rechercheNom";

/**
 * Colonnes publiques d'un athlète — ÉNUMÉRÉES, jamais `select("*")` suivi d'un
 * filtrage. Une colonne sensible ajoutée demain au profil (clé intervals.icu,
 * e-mail, identifiants Stripe) ne peut pas se retrouver exposée par simple oubli :
 * il faudrait l'ajouter ici à la main.
 */
const ATHLETE_COLS = "id, full_name, avatar_url, league, discipline_score, is_private";

/**
 * On lit `athletes_publics` (migration 022) et NON `profiles`.
 *
 * Défaut réel : `profiles` n'expose que `profiles_select_own` (auth.uid() = id).
 * Cette route lisait donc uniquement la ligne de l'utilisateur lui-même, que
 * `suggestable` écarte ensuite — la liste d'athlètes était VIDE pour tout le monde
 * et la recherche ne trouvait jamais personne. Indétectable tant qu'il n'y a qu'un
 * seul inscrit : une liste vide ressemble à « personne à suggérer ».
 *
 * La vue n'expose que les colonnes publiques ; ouvrir la RLS de `profiles` aurait
 * exposé la clé intervals.icu, l'e-mail et les identifiants Stripe, la RLS
 * travaillant par LIGNE et non par colonne.
 */
const TABLE_ATHLETES = "athletes_publics";

/**
 * GET ?q=… → recherche d'athlètes ; sans `q`, suggestions à suivre ;
 * GET ?id=… → UN athlète (le lien d'un QR code scanné), avec l'état du bouton.
 */
export async function GET(req: Request) {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });

  const params = new URL(req.url).searchParams;
  // ⚠️ RECHERCHE SANS JOKER NI ACCENT (16/12/2026) : « % » tapé listait tout le monde, et
  // « elodie » ne trouvait pas « Élodie ». Voir `lib/social/rechercheNom`.
  const mots = motsRecherche(params.get("q"));
  const motifs = motifsRecherche(mots);
  const motif = motifs[0] ?? null;
  const q = motif !== null;
  // Une recherche sans lettre ni chiffre (« % », « *** ») ne trouve personne : ce n'est
  // pas une demande de suggestions.
  if (!motif && (params.get("q") ?? "").trim() !== "") return NextResponse.json({ athletes: [] });
  const id = params.get("id");
  // ⚠️ `id` est une colonne uuid : un `.eq` sur « n'importe quoi » LÈVE côté PostgREST
  // (400) au lieu de répondre « rien ». On filtre la forme avant de demander.
  if (id !== null && !estUuid(id)) return NextResponse.json({ error: "Identifiant invalide" }, { status: 400 });

  // Hors recherche : un athlète (lien scanné) ou 30 suggestions. La recherche se lit plus bas,
  // par pages, une fois connus les masqués et les bloqués.
  let query = sb.from(TABLE_ATHLETES).select(ATHLETE_COLS).eq("onboarding_completed", true).limit(id ? 1 : 30);
  if (id) query = query.eq("id", id.toLowerCase());
  const [{ data: rowsHors, error: eHors }, { data: following, error: eSuivis }, masques, bloques, { data: moi }] = await Promise.all([
    q && !id ? Promise.resolve({ data: [] as unknown[], error: null }) : query,
    // Toutes MES lignes, en attente comprises : une demande envoyée à un compte privé
    // s'affiche « Demande envoyée », pas « Suivre » (qui la renverrait en double).
    sb.from("follows").select("following_id, status").eq("follower_id", user.id),
    // L'accord santé se lit plus bas, pour les seuls athlètes trouvés.
    athletesMasques(createAdminClient(), []),
    // Comptes bloqués (29/11/2026), dans les deux sens : ni suggérés, ni trouvés.
    bloquesPour(createAdminClient(), user.id),
    // Mon nom, pour écarter mes homonymes des SUGGESTIONS (un second compte à mon nom).
    // Illisible : aucun homonyme écarté, rien d'autre ne change (simple filtre de confort).
    sb.from(TABLE_ATHLETES).select("full_name").eq("id", user.id).maybeSingle(),
  ]);
  // ⚠️ UNE PANNE N'EST PAS « PERSONNE À SUIVRE » NI « JE NE SUIS PERSONNE » (08/11/2026). La
  // seconde était la pire : chaque bouton affichait « Suivre » pour des gens déjà suivis, et
  // le clic (une BASCULE) retirait le suivi — dont dépend la messagerie.
  // `athletesMasques` en panne masque TOUT LE MONDE (« * ») : afficher alors « aucun
  // athlète » ferait passer une panne pour un annuaire vide.
  if (eHors || eSuivis || bloques === null || masques.has("*")) {
    return NextResponse.json({ error: "Liste momentanément indisponible, réessaie dans un instant." }, { status: 503 });
  }
  // Masqué = absent de l'annuaire, même avec son lien (16/12/2026) : le lien ouvre son profil,
  // la recherche ne le trouve jamais.
  const garde = dansAnnuaire(masques, bloques, user.id);

  // ⚠️ LA RECHERCHE SE LIT PAR PAGES (relecture du 16/12/2026). Le motif est large (lettres
  // accentuables en « _ ») : avec une seule lecture de 200 lignes sans ordre, le vrai
  // « Élodie » pouvait être coupé AVANT le tri mot par mot, en silence. On lit par pages de
  // 200, dans un ordre stable (id), jusqu'à 30 correspondances ou la fin, au plus 5 pages ;
  // au-delà, la réponse le dit (`tronque`) et l'écran demande de préciser.
  let tronque = false;
  let rows: unknown[] | null = rowsHors;
  if (q && !id) {
    const resultat = await chercherParPages(
      (de, a) => {
        let page = sb.from(TABLE_ATHLETES).select(ATHLETE_COLS).eq("onboarding_completed", true);
        for (const m of motifs) page = page.ilike("full_name", m);
        return page.order("id").range(de, a);
      },
      (a: { id: string; full_name?: string | null }) => garde(a) && nomCorrespond(a.full_name, mots),
    );
    if (!resultat) return NextResponse.json({ error: "Liste momentanément indisponible, réessaie dans un instant." }, { status: 503 });
    rows = resultat.trouves;
    tronque = resultat.tronque;
  }

  const statuts = new Map((following ?? []).map((f) => [String((f as { following_id: string }).following_id), String((f as { status: string }).status)]));
  const followingIds = new Set([...statuts].filter(([, st]) => st === "accepted").map(([k]) => k));
  // ⚠️ UN COMPTE PRIVÉ NE LIVRE QUE SON NOM ET SA PHOTO à qui ne le suit pas (relecture
  // du 29/11/2026) : ni ligue, ni score, ici comme sur sa page. `is_private` ne sort pas.
  const avecEtat = <A extends { id: string; is_private?: boolean | null; league?: unknown; discipline_score?: unknown }>({ is_private, ...a }: A) => {
    const cache = is_private === true && !followingIds.has(a.id);
    return { ...a, ...(cache ? { league: null, discipline_score: null } : {}), following: followingIds.has(a.id), etat: etatDeStatut(statuts.get(a.id)) };
  };
  const trouves = ((rows ?? []) as { id: string; full_name?: string | null }[])
    .filter(garde)
    .slice(0, 30);
  const sansAccord = await athletesSansAccord(createAdminClient(), trouves.map((a) => a.id));
  if (sansAccord === null) return NextResponse.json({ error: "Liste momentanément indisponible, réessaie dans un instant." }, { status: 503 });
  const visible = trouves.filter((a) => !sansAccord.has(a.id));

  if (id) {
    const a = visible[0];
    if (!a) return NextResponse.json({ error: "Athlète introuvable" }, { status: 404 });
    return NextResponse.json({ athlete: avecEtat(a), followingCount: followingIds.size });
  }

  return NextResponse.json({
    // En recherche on montre TOUT le monde (avec l'état du bouton), alors qu'en
    // suggestion on écarte les athlètes déjà suivis : proposer de suivre quelqu'un
    // qu'on suit déjà donne l'impression que le bouton est cassé.
    // Une demande en attente n'est pas reproposée en suggestion non plus.
    athletes: (q ? visible : suggestable(visible, user.id, new Set(statuts.keys()))
      .filter((a) => !memeNom(a.full_name, (moi as { full_name?: string | null } | null)?.full_name)))
      .map(avecEtat),
    followingCount: followingIds.size,
    ...(tronque ? { tronque: true } : {}),
  });
}

/**
 * POST { athleteId, action? } → suit ou ne suit plus.
 * Vers un compte PRIVÉ, suivre envoie une DEMANDE (`pending`) ; « retirer » l'annule.
 *
 * ⚠️ `action: "suivre" | "retirer"` (16/12/2026) : la BASCULE seule transformait un
 * double clic, ou un clic sur un écran périmé (autre onglet, autre appareil), en
 * l'inverse de ce que l'athlète voulait : « Suivre » sur quelqu'un qu'on suivait déjà
 * le RETIRAIT, et coupait la messagerie avec lui. Une action dite ne s'inverse jamais :
 * « suivre » un athlète déjà suivi répond son état, « retirer » un athlète non suivi
 * répond « aucun ». Sans `action`, l'ancienne bascule reste (anciens écrans en cache).
 */
export async function POST(req: Request) {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });

  const corps = await req.json().catch(() => ({})) as { athleteId?: unknown; seulementSuivre?: unknown; action?: unknown; jeton?: unknown };
  if (corps.action !== undefined && corps.action !== "suivre" && corps.action !== "retirer") {
    return NextResponse.json({ error: "Action invalide" }, { status: 400 });
  }
  const action = corps.action as "suivre" | "retirer" | undefined;
  const seulementSuivre = corps.seulementSuivre === true || action === "suivre";
  if (!corps.athleteId) return NextResponse.json({ error: "Athlète manquant" }, { status: 400 });
  if (!estUuid(corps.athleteId)) return NextResponse.json({ error: "Identifiant invalide" }, { status: 400 });
  // Un lien collé en majuscules reste le même athlète (la base compare des uuid en minuscules).
  const athleteId = corps.athleteId.toLowerCase();
  // La base porte déjà la contrainte `follows_pas_soi_meme`, mais un 500 SQL est une
  // mauvaise réponse à une erreur prévisible : on répond proprement.
  if (athleteId === user.id) return NextResponse.json({ error: "On ne se suit pas soi-même" }, { status: 400 });

  const { data: existing, error: eLecture } = await sb.from("follows")
    .select("follower_id, status").eq("follower_id", user.id).eq("following_id", athleteId).maybeSingle();
  // Une lecture en échec n'est pas « je ne le suis pas » : insérer donnerait un doublon refusé.
  if (eLecture) return NextResponse.json({ error: "Réessaie dans un instant." }, { status: 503 });

  // « Suivre en retour » de la messagerie (06/12/2026), et `action: "suivre"` : un écran
  // périmé ne doit JAMAIS transformer « suivre » en « ne plus suivre ». Ce mode ne retire
  // rien : déjà suivi (ou demandé), on répond l'état tel qu'il est.
  if (existing && seulementSuivre) {
    const statut = (existing as { status?: string } | null)?.status ?? "accepted";
    return NextResponse.json({ following: statut === "accepted", etat: etatDeStatut(statut) });
  }
  // `action: "retirer"` sur un athlète qu'on ne suit (déjà) plus : rien à faire, et surtout
  // pas un nouveau suivi.
  if (!existing && action === "retirer") return NextResponse.json({ following: false, etat: "aucun" });

  if (existing) {
    /**
     * ⚠️ L'ASYMÉTRIE ÉTAIT LE DÉFAUT : suivre vérifiait son erreur, ne plus suivre non.
     *
     * Ce n'est pas cosmétique. Le suivi MUTUEL est ce qui ouvre la messagerie entre
     * athlètes (`peutEcrire`). Un retrait qui échoue en silence répond « following:
     * false », le bouton bascule, et le lien reste : l'autre athlète peut toujours
     * écrire à quelqu'un qui croit l'avoir coupé. Une décision de confidentialité ne
     * peut pas s'annoncer réussie sans l'être.
     */
    const { error } = await sb.from("follows").delete()
      .eq("follower_id", user.id).eq("following_id", athleteId);
    if (error) {
      await journaliserEchec(createAdminClient(), { source: "suivi", userId: user.id, message: `Désabonnement non enregistré (${error.code ?? "?"}) : ${error.message}` });
      return NextResponse.json({ error: "Impossible de ne plus suivre cet athlète" }, { status: 500 });
    }
    return NextResponse.json({ following: false, etat: "aucun" });
  }
  // On ne s'abonne pas à un athlète masqué, inachevé ou inexistant : son identifiant ne
  // doit pas suffire à recevoir ses publications « abonnés ». Exception (16/12/2026) : le
  // LIEN qu'un athlète masqué a partagé (jeton vérifié) permet de le suivre, ou de lui
  // envoyer la demande s'il est privé. Ses publications restent fermées (fil, profil).
  const parLien = jetonValide(athleteId, corps.jeton);
  const accessible = await athleteAccessible(createAdminClient(), athleteId, user.id, { parLien });
  if (accessible === null) return NextResponse.json({ error: "Réessaie dans un instant." }, { status: 503 });
  if (!accessible) return NextResponse.json({ error: "Athlète introuvable" }, { status: 404 });
  // ⚠️ LE STATUT SE DÉCIDE ICI, JAMAIS CHEZ LE CLIENT : un compte privé reçoit une
  // demande. Une lecture du réglage en échec compte comme « privé » (jamais exposer).
  const prive = await estComptePrive(createAdminClient(), athleteId);
  // Réglage illisible : ni « suivi » d'office (exposerait un privé), ni « demande » muette.
  if (prive === null) return NextResponse.json({ error: "Réessaie dans un instant." }, { status: 503 });
  const statut = statutNouveauSuivi(prive);
  const { error } = await sb.from("follows")
    .insert({ follower_id: user.id, following_id: athleteId, status: statut });
  // Deux clics simultanés : le second insert bute sur la clé primaire (23505). Le suivi
  // EXISTE, c'est un succès — on relit son statut plutôt que d'annoncer un échec.
  if (error?.code === "23505") {
    const { data: ligne, error: eRelue } = await sb.from("follows")
      .select("status").eq("follower_id", user.id).eq("following_id", athleteId).maybeSingle();
    if (!eRelue && ligne) {
      const st = (ligne as { status?: string }).status;
      return NextResponse.json({ following: st === "accepted", etat: etatDeStatut(st) });
    }
  }
  if (error) {
    await journaliserEchec(createAdminClient(), { source: "suivi", userId: user.id, message: `Suivi non enregistré (${error.code ?? "?"}) : ${error.message}` });
    return NextResponse.json({ error: "Impossible de suivre cet athlète" }, { status: 500 });
  }
  return NextResponse.json({ following: statut === "accepted", etat: etatDeStatut(statut) });
}
