export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { athletesSansAccord, athletesMasques, bloquesPour, estMasque } from "@/lib/social/visibilite";
import { etatDeStatut } from "@/lib/social/confidentialite";
import { normaliserEmails } from "@/lib/social/amisLiens";
import { autoriserPartage } from "@/lib/auth/limiteur";

/**
 * ⚠️ BORNE PAR HEURE, PAS SEULEMENT PAR REQUÊTE (crash test du 16/12/2026). Cent adresses par
 * appel ne protégeaient de rien : un compte pouvait rappeler la route en boucle et apprendre,
 * cent par cent, quelles adresses ont un compte Pacevo (et le nom qui va avec). Un vrai carnet
 * se compare en un ou deux appels ; dix par heure laissent réessayer sans ouvrir d'annuaire.
 */
const APPARIEMENTS_PAR_HEURE = 10;

/**
 * POST { emails: string[] } → les athlètes Pacevo qui portent l'une de ces adresses.
 *
 * C'est l'appariement de contacts façon Strava : le téléphone donne les adresses de ses
 * contacts (sélecteur de contacts du navigateur, choisi par l'athlète), on répond QUI est
 * déjà inscrit — et rien d'autre.
 *
 * ⚠️ LA RÉPONSE NE CONTIENT JAMAIS D'ADRESSE. Ni celle qui a apparié, ni les autres :
 * on rend l'identifiant public, le nom et l'avatar, comme la recherche. Renvoyer
 * « telle adresse a un compte » ferait de cette route un annuaire ; la liste est bornée
 * (`CONTACTS_MAX`) pour la même raison, et un athlète masqué (Paramètres) ou non
 * inscrit jusqu'au bout n'apparaît pas — même si son adresse est dans le carnet.
 */
export async function POST(req: Request) {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });

  const corps = await req.json().catch(() => ({})) as { emails?: unknown };
  const emails = normaliserEmails(corps.emails);
  if (emails.length === 0) return NextResponse.json({ athletes: [], soumis: 0 });

  const admin = createAdminClient();
  // Compteur partagé entre instances (repli mémoire si la base ne répond pas). Seul un appel qui
  // compare vraiment des adresses compte : une liste vide est déjà sortie plus haut.
  if (!(await autoriserPartage(admin, `contacts:${user.id}`, APPARIEMENTS_PAR_HEURE, 3_600_000))) {
    return NextResponse.json({ error: "Trop de recherches de contacts d'affilée. Réessaie dans une heure.", motif: "debit" }, { status: 429 });
  }
  const [{ data: profils, error }, { data: following, error: eSuivis }, masques, bloques] = await Promise.all([
    // `profiles` (pas la vue) : l'adresse n'est pas une colonne publique — c'est
    // précisément pour ça qu'on la lit ICI, avec le client admin, et qu'on ne la rend pas.
    admin.from("profiles").select("id, full_name, avatar_url, onboarding_completed").in("email", emails),
    // Toutes mes lignes, demandes comprises : « Demande envoyée », pas « Suivre ».
    sb.from("follows").select("following_id, status").eq("follower_id", user.id),
    athletesMasques(admin, []),
    bloquesPour(admin, user.id),
  ]);
  // ⚠️ Une panne des abonnements n'est pas « je ne suis personne » (29/11/2026) : le bouton
  // afficherait « Suivre » à un abonné, et le clic (une bascule) le désabonnerait.
  // `athletesMasques` en panne masque tout le monde : « aucun contact sur Pacevo » serait faux.
  if (error || eSuivis || bloques === null || masques.has("*")) return NextResponse.json({ error: "Lecture impossible" }, { status: 503 });

  const statuts = new Map((following ?? []).map((f) => [String((f as { following_id: string }).following_id), String((f as { status: string }).status)]));
  const trouves = ((profils ?? []) as { id: string; full_name?: string | null; avatar_url?: string | null; onboarding_completed?: boolean | null }[])
    .filter((p) => p.id !== user.id && p.onboarding_completed === true && !estMasque(masques, p.id) && !bloques.has(p.id));
  const sansAccord = await athletesSansAccord(admin, trouves.map((p) => p.id));
  if (sansAccord === null) return NextResponse.json({ error: "Lecture impossible" }, { status: 503 });
  const athletes = trouves.filter((p) => !sansAccord.has(p.id))
    .map((p) => ({ id: p.id, full_name: p.full_name ?? null, avatar_url: p.avatar_url ?? null, following: statuts.get(p.id) === "accepted", etat: etatDeStatut(statuts.get(p.id)) }));

  return NextResponse.json({ athletes, soumis: emails.length });
}
