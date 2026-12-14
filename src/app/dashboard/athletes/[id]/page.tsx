export const dynamic = "force-dynamic";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { estUuid } from "@/lib/social/amisLiens";
import { athletesMasques, estMasque } from "@/lib/social/visibilite";
import { blocageAvec } from "@/lib/social/blocages";
import { appliquerDetailsMasques, COLONNES_ACTIVITE_PUBLIQUE, estComptePrive, etatDeStatut, lireReglages, normaliserDetails, peutVoirActivites, peutVoirProfil, visibiliteDe } from "@/lib/social/confidentialite";
import { ProfilAthlete } from "@/components/social/ProfilAthlete";
import { PROFIL_I18N } from "@/components/social/profilI18n";
import { getPublicLang } from "@/lib/i18n/serverLang";
import { estAbsente, galerieDe, urlPhotoSeance, type PhotoGalerie } from "@/lib/social/seanceRiche";
import { metadataTitre } from "@/lib/i18n/titresPages";

export const generateMetadata = metadataTitre("profil");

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
 * `/api/social/feed?auteur=`, qui applique la même règle. Depuis le 29/11/2026, le
 * profil montre les ACTIVITÉS de l'athlète, comme Strava (`peutVoirActivites`).
 */
export default async function ProfilAthletePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ apercu?: string }> }) {
  const { id: brut } = await params;
  const { apercu } = await searchParams;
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

  // « Voir mon profil comme un inconnu » (29/11/2026, mieux que Strava) : sur SON profil,
  // `?apercu=1` applique toutes les règles comme pour un inscrit qui ne nous suit pas.
  const vraiMoi = id === user.id;
  const enApercu = vraiMoi && apercu === "1";
  const soiMeme = vraiMoi && !enApercu;
  const admin = createAdminClient();
  const [{ data: athlete, error: eA }, masques, prive, { data: lien, error: eLien }, abonnes, abonnements, reglage, blocage] = await Promise.all([
    sb.from("athletes_publics").select("id, full_name, avatar_url, league, onboarding_completed").eq("id", id).maybeSingle(),
    athletesMasques(admin),
    estComptePrive(admin, id),
    sb.from("follows").select("status").eq("follower_id", user.id).eq("following_id", id).maybeSingle(),
    admin.from("follows").select("follower_id", { count: "exact", head: true }).eq("following_id", id).eq("status", "accepted"),
    admin.from("follows").select("following_id", { count: "exact", head: true }).eq("follower_id", id).eq("status", "accepted"),
    lireReglages(admin, [id, user.id]),
    vraiMoi ? Promise.resolve({ jeLaiBloque: false, ilMaBloque: false }) : blocageAvec(admin, user.id, id),
  ]);

  // ⚠️ UNE PANNE N'EST PAS « INTROUVABLE » : on le dit, et on propose de réessayer.
  // ⚠️ ET UN LIEN ILLISIBLE N'EST PAS « JE NE LE SUIS PAS » (relecture du 29/11) : le
  // bouton afficherait « Suivre » à un abonné, et le clic (une BASCULE) le désabonnerait.
  // Même chose pour le réglage privé illisible : ni cadenas ni « public » inventés.
  if (eA || eLien || prive === null || reglage === null || blocage === null) {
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

  // Comptes bloqués : bloqué PAR lui → il n'existe pas pour moi ; bloqué PAR moi → je le
  // vois seulement pour pouvoir le débloquer.
  if (blocage.ilMaBloque) return introuvable;
  const jeLaiBloque = blocage.jeLaiBloque;
  const etat = enApercu ? "aucun" : etatDeStatut((lien as { status?: string } | null)?.status);
  // Un compte privé ne livre à un non-abonné que son NOM et sa PHOTO, comme le promet
  // le réglage : ni ligue, ni compteurs (relecture du 29/11/2026).
  const visible = peutVoirProfil({ soiMeme, prive, etat });

  // ── LES ACTIVITÉS, COMME SUR STRAVA (29/11/2026) ──────────────────────────────
  // Lues SEULEMENT si la règle l'autorise (compte privé, réglage « qui voit mes
  // activités »), avec les colonnes publiques énumérées : jamais FC, tracé, notes.
  // Réglage illisible (`null`) : rien ne sort, et l'écran le dit.
  const visibilite = visibiliteDe(reglage.get(id));
  const voitActivites = !jeLaiBloque && peutVoirActivites({ soiMeme, prive, etat, reglage: visibilite });
  // Détails masqués : retirés ICI, avant de quitter le serveur — sauf pour soi-même.
  const details = soiMeme ? [] : normaliserDetails(reglage.get(id)?.detailsMasques);
  let activites: unknown[] | null = [];
  let nbActivites: number | null = null;
  let galerie: PhotoGalerie[] | null | "absente" = "absente";
  if (voitActivites) {
    const lecteur = soiMeme ? sb : admin;
    // `title_custom` : le nom choisi par l'athlète (retiré plus bas s'il a masqué son titre).
    // La colonne a été créée à la main : absente, on relit sans elle (sinon TOUT profil
    // s'afficherait « indisponible », relecture du 07/12/2026).
    const lireListe = async () => {
      const r = await lecteur.from("workouts").select(`${COLONNES_ACTIVITE_PUBLIQUE}, title_custom`).eq("user_id", id)
        .order("date", { ascending: false }).limit(30);
      if (!estAbsente(r.error)) return r;
      return lecteur.from("workouts").select(COLONNES_ACTIVITE_PUBLIQUE).eq("user_id", id)
        .order("date", { ascending: false }).limit(30);
    };
    const [liste, total, photos] = await Promise.all([
      lireListe(),
      lecteur.from("workouts").select("id", { count: "exact", head: true }).eq("user_id", id),
      // La galerie : même règle que les activités, séances masquées retirées (`galerieDe`).
      galerieDe(admin, enApercu ? "" : user.id, id),
    ]);
    galerie = photos;
    // Une panne n'est pas « aucune activité » : `null` = indisponible à l'écran.
    activites = liste.error ? null : (liste.data ?? []).map((w) => appliquerDetailsMasques(w as { title?: string | null; title_custom?: string | null; duration_seconds?: number | null; elevation_gain_m?: number | null }, details));
    nbActivites = total.error ? null : total.count ?? 0;
  }

  return (
    <ProfilAthlete
      profil={{
        id, soiMeme, prive, etat, visible: visible && !jeLaiBloque,
        // Compte bloqué par moi : rien d'autre que le nom et la photo, comme un compte privé.
        nom: a.full_name, avatar: a.avatar_url, ligue: visible && !jeLaiBloque ? a.league : null,
        abonnes: !visible || jeLaiBloque || abonnes.error ? null : abonnes.count ?? 0,
        abonnements: !visible || jeLaiBloque || abonnements.error ? null : abonnements.count ?? 0,
        // Pourquoi on ne voit pas les activités : pour le dire en une phrase.
        activitesCachees: voitActivites ? null : jeLaiBloque ? "bloque" : !visible ? "prive" : visibilite === "abonnes" ? "abonnes" : "moi",
        bloque: jeLaiBloque,
        apercu: enApercu,
        nbActivites,
      }}
      activites={activites as never}
      galerie={galerie === "absente" ? undefined : galerie?.map((p) => ({ ...p, url: urlPhotoSeance(p.id) })) ?? null}
    />
  );
}
