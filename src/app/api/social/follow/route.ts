export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { suggestable } from "@/lib/social/feed";
import { athleteAccessible, athletesMasques, bloquesPour, estMasque } from "@/lib/social/visibilite";
import { estUuid } from "@/lib/social/amisLiens";
import { estComptePrive, etatDeStatut, statutNouveauSuivi } from "@/lib/social/confidentialite";
import { journaliserEchec } from "@/lib/journal/echecServeur";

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
  const q = params.get("q")?.trim().slice(0, 80) ?? "";
  const id = params.get("id");
  // ⚠️ `id` est une colonne uuid : un `.eq` sur « n'importe quoi » LÈVE côté PostgREST
  // (400) au lieu de répondre « rien ». On filtre la forme avant de demander.
  if (id !== null && !estUuid(id)) return NextResponse.json({ error: "Identifiant invalide" }, { status: 400 });

  let query = sb.from(TABLE_ATHLETES).select(ATHLETE_COLS).eq("onboarding_completed", true).limit(30);
  if (id) query = query.eq("id", id);
  else if (q) query = query.ilike("full_name", `%${q}%`);
  const [{ data: rows, error: eAthletes }, { data: following, error: eSuivis }, masques, bloques] = await Promise.all([
    query,
    // Toutes MES lignes, en attente comprises : une demande envoyée à un compte privé
    // s'affiche « Demande envoyée », pas « Suivre » (qui la renverrait en double).
    sb.from("follows").select("following_id, status").eq("follower_id", user.id),
    athletesMasques(createAdminClient()),
    // Comptes bloqués (29/11/2026), dans les deux sens : ni suggérés, ni trouvés.
    bloquesPour(createAdminClient(), user.id),
  ]);
  // ⚠️ UNE PANNE N'EST PAS « PERSONNE À SUIVRE » NI « JE NE SUIS PERSONNE » (08/11/2026). La
  // seconde était la pire : chaque bouton affichait « Suivre » pour des gens déjà suivis, et
  // le clic (une BASCULE) retirait le suivi — dont dépend la messagerie.
  if (eAthletes || eSuivis || bloques === null) {
    return NextResponse.json({ error: "Liste momentanément indisponible, réessaie dans un instant." }, { status: 503 });
  }

  const statuts = new Map((following ?? []).map((f) => [String((f as { following_id: string }).following_id), String((f as { status: string }).status)]));
  const followingIds = new Set([...statuts].filter(([, st]) => st === "accepted").map(([k]) => k));
  // ⚠️ UN COMPTE PRIVÉ NE LIVRE QUE SON NOM ET SA PHOTO à qui ne le suit pas (relecture
  // du 29/11/2026) : ni ligue, ni score, ici comme sur sa page. `is_private` ne sort pas.
  const avecEtat = <A extends { id: string; is_private?: boolean | null; league?: unknown; discipline_score?: unknown }>({ is_private, ...a }: A) => {
    const cache = is_private === true && !followingIds.has(a.id);
    return { ...a, ...(cache ? { league: null, discipline_score: null } : {}), following: followingIds.has(a.id), etat: etatDeStatut(statuts.get(a.id)) };
  };
  const visible = ((rows ?? []) as { id: string }[]).filter((a) => !estMasque(masques, a.id) && a.id !== user.id && !bloques.has(a.id));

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
    athletes: (q ? visible : suggestable(visible, user.id, new Set(statuts.keys())))
      .map(avecEtat),
    followingCount: followingIds.size,
  });
}

/**
 * POST { athleteId } → suit / ne suit plus (bascule).
 * Vers un compte PRIVÉ, suivre envoie une DEMANDE (`pending`) ; la bascule l'annule.
 */
export async function POST(req: Request) {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });

  const { athleteId, seulementSuivre } = await req.json().catch(() => ({})) as { athleteId?: string; seulementSuivre?: unknown };
  if (!athleteId) return NextResponse.json({ error: "Athlète manquant" }, { status: 400 });
  // La base porte déjà la contrainte `follows_pas_soi_meme`, mais un 500 SQL est une
  // mauvaise réponse à une erreur prévisible : on répond proprement.
  if (athleteId === user.id) return NextResponse.json({ error: "On ne se suit pas soi-même" }, { status: 400 });
  if (!estUuid(athleteId)) return NextResponse.json({ error: "Identifiant invalide" }, { status: 400 });

  const { data: existing, error: eLecture } = await sb.from("follows")
    .select("follower_id").eq("follower_id", user.id).eq("following_id", athleteId).maybeSingle();
  // Une lecture en échec n'est pas « je ne le suis pas » : insérer donnerait un doublon refusé.
  if (eLecture) return NextResponse.json({ error: "Réessaie dans un instant." }, { status: 503 });

  // « Suivre en retour » de la messagerie (06/12/2026) : un écran périmé (autre onglet, autre
  // appareil) ne doit JAMAIS transformer « suivre » en « ne plus suivre ». Ce mode ne retire rien :
  // déjà suivi (ou demandé), on répond l'état tel qu'il est.
  if (existing && seulementSuivre === true) {
    const { data: ligne, error: eStatut } = await sb.from("follows")
      .select("status").eq("follower_id", user.id).eq("following_id", athleteId).maybeSingle();
    if (eStatut) return NextResponse.json({ error: "Réessaie dans un instant." }, { status: 503 });
    const statut = (ligne as { status?: string } | null)?.status ?? "accepted";
    return NextResponse.json({ following: statut === "accepted", etat: etatDeStatut(statut) });
  }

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
  // doit pas suffire à recevoir ses publications « abonnés ».
  const accessible = await athleteAccessible(createAdminClient(), athleteId, user.id);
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
  if (error) {
    await journaliserEchec(createAdminClient(), { source: "suivi", userId: user.id, message: `Suivi non enregistré (${error.code ?? "?"}) : ${error.message}` });
    return NextResponse.json({ error: "Impossible de suivre cet athlète" }, { status: 500 });
  }
  return NextResponse.json({ following: statut === "accepted", etat: etatDeStatut(statut) });
}
