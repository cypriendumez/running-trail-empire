export const dynamic = "force-dynamic";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { estUuid } from "@/lib/social/amisLiens";
import { athletesMasques, estMasque } from "@/lib/social/visibilite";
import { estComptePrive, etatDeStatut, peutVoirProfil } from "@/lib/social/confidentialite";
import { ProfilAthlete } from "@/components/social/ProfilAthlete";
import { PROFIL_I18N } from "@/components/social/profilI18n";
import { getPublicLang } from "@/lib/i18n/serverLang";

export const metadata = { title: "Profil" };

/**
 * LE PROFIL D'UN ATHLÈTE — /dashboard/athletes/<id> (29/11/2026).
 *
 * C'est ici qu'arrivent le QR code et le lien d'invitation (`/amis/<id>` redirige),
 * et chaque carte de l'annuaire.
 *
 * ⚠️ CE QUI SORT D'ICI EST DÉCIDÉ ICI. On lit `athletes_publics` (colonnes publiques
 * seulement, jamais `profiles`), on écarte un athlète masqué ou qui n'a pas fini son
 * inscription, et un compte privé ne livre que son nom et sa photo à qui n'est pas
 * abonné accepté (`peutVoirProfil`). Les publications se chargent ensuite par
 * `/api/social/feed?auteur=`, qui applique la même règle.
 */
export default async function ProfilAthletePage({ params }: { params: Promise<{ id: string }> }) {
  const { id: brut } = await params;
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(`/dashboard/athletes/${brut}`)}`);

  const id = estUuid(brut) ? brut.toLowerCase() : null;
  const L = PROFIL_I18N[await getPublicLang()] ?? PROFIL_I18N.fr;
  const introuvable = (
    <div className="mx-auto flex max-w-md flex-col items-center px-6 py-24 text-center">
      <h1 className="text-xl font-bold text-zinc-900">{L.introuvable}</h1>
      <p className="mt-2 text-sm text-zinc-500">{L.introuvableSous}</p>
      <Link href="/dashboard/communaute" className="mt-6 rounded-full bg-zinc-900 px-5 py-2.5 text-sm font-semibold text-white">{L.retour}</Link>
    </div>
  );
  if (!id) return introuvable;

  const soiMeme = id === user.id;
  const admin = createAdminClient();
  const [{ data: athlete, error: eA }, masques, prive, { data: lien, error: eLien }, abonnes, abonnements, seances] = await Promise.all([
    sb.from("athletes_publics").select("id, full_name, avatar_url, league, onboarding_completed").eq("id", id).maybeSingle(),
    athletesMasques(admin),
    soiMeme ? estComptePrive(admin, user.id) : estComptePrive(admin, id),
    sb.from("follows").select("status").eq("follower_id", user.id).eq("following_id", id).maybeSingle(),
    admin.from("follows").select("follower_id", { count: "exact", head: true }).eq("following_id", id).eq("status", "accepted"),
    admin.from("follows").select("following_id", { count: "exact", head: true }).eq("follower_id", id).eq("status", "accepted"),
    // Sur SON profil seulement : les séances à partager (le compositeur de l'ancien fil).
    soiMeme
      ? sb.from("workouts").select("id, title, type, sport, date, distance_km, duration_seconds, elevation_gain_m")
          .eq("user_id", user.id).order("date", { ascending: false }).limit(12)
      : Promise.resolve({ data: [] }),
  ]);

  // ⚠️ UNE PANNE N'EST PAS « INTROUVABLE » : on le dit, et on propose de réessayer.
  // ⚠️ ET UN LIEN ILLISIBLE N'EST PAS « JE NE LE SUIS PAS » (relecture du 29/11) : le
  // bouton afficherait « Suivre » à un abonné, et le clic (une BASCULE) le désabonnerait.
  // Même chose pour le réglage privé illisible : ni cadenas ni « public » inventés.
  if (eA || eLien || prive === null) {
    return (
      <div className="mx-auto flex max-w-md flex-col items-center px-6 py-24 text-center">
        <p className="text-sm text-zinc-600">{L.indispo}</p>
        <Link href={`/dashboard/athletes/${id}`} className="mt-6 rounded-full bg-zinc-900 px-5 py-2.5 text-sm font-semibold text-white">{L.reessayer}</Link>
      </div>
    );
  }
  const a = athlete as { id: string; full_name: string | null; avatar_url: string | null; league: string | null; onboarding_completed: boolean | null } | null;
  // Un athlète masqué ou inachevé n'existe pas pour les autres — mais on se voit toujours soi-même.
  if (!a || (!soiMeme && (a.onboarding_completed !== true || estMasque(masques, id)))) return introuvable;

  const etat = etatDeStatut((lien as { status?: string } | null)?.status);
  // Les publications de soi-même déjà partagées ne se reproposent pas au compositeur.
  // Séances illisibles, ou publications déjà faites illisibles : on ne propose rien
  // plutôt qu'une séance déjà publiée (la publication échouerait en 409, sans explication).
  const lues = seances as { data: unknown[] | null; error?: unknown };
  let aPartager = lues.error ? [] : lues.data ?? [];
  if (soiMeme && aPartager.length) {
    const { data: deja, error: eDeja } = await sb.from("activity_posts").select("workout_id").eq("user_id", user.id).not("workout_id", "is", null);
    if (eDeja) aPartager = [];
    const pris = new Set((deja ?? []).map((p) => String((p as { workout_id: string }).workout_id)));
    aPartager = aPartager.filter((w) => !pris.has(String((w as { id: string }).id))).slice(0, 8);
  }

  // Un compte privé ne livre à un non-abonné que son NOM et sa PHOTO, comme le promet
  // le réglage : ni ligue, ni compteurs (relecture du 29/11/2026).
  const visible = peutVoirProfil({ soiMeme, prive, etat });
  return (
    <ProfilAthlete
      profil={{
        id, soiMeme, prive, etat, visible,
        nom: a.full_name, avatar: a.avatar_url, ligue: visible ? a.league : null,
        abonnes: !visible || abonnes.error ? null : abonnes.count ?? 0,
        abonnements: !visible || abonnements.error ? null : abonnements.count ?? 0,
      }}
      seances={aPartager as never}
    />
  );
}
