export const dynamic = "force-dynamic";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { SocialHub, SocleIndisponible } from "@/components/social/SocialHub";
import { cheminProfil, estUuid } from "@/lib/social/amisLiens";
import { estComptePrive } from "@/lib/social/confidentialite";
import { jetonInvitation } from "@/lib/social/jetonInvitation";
import { metadataTitre } from "@/lib/i18n/titresPages";
import { journaliserEchec } from "@/lib/journal/echecServeur";

export const generateMetadata = metadataTitre("communaute");

/**
 * « AJOUTER DES AMIS » — l'annuaire social, façon Strava (22/09/2026, refait le 29/11/2026).
 *
 * Plus de fil ici (Cyprien, 29/11/2026) : les publications vivent sur le profil de
 * chaque athlète (/dashboard/athletes/<id>). Cette page charge seulement ce que la
 * colonne « Ton profil » affiche : prénom, photo, abonnés, abonnements, public ou privé.
 *
 * `?suivre=<id>` (anciens liens, scanner) mène désormais au PROFIL de l'athlète.
 */
export default async function CommunautePage({ searchParams }: { searchParams: Promise<{ suivre?: string }> }) {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) redirect("/login");
  const { suivre } = await searchParams;
  if (estUuid(suivre)) redirect(cheminProfil(suivre.toLowerCase()));

  const admin = createAdminClient();
  const [published, { data: moi }, abonnes, abonnements, prive] = await Promise.all([
    sb.from("activity_posts").select("workout_id").eq("user_id", user.id).limit(1),
    sb.from("profiles").select("full_name, avatar_url").eq("id", user.id).maybeSingle(),
    // Comptés avec le client admin : la politique de `follows` ne montre que mes lignes,
    // ce qui suffirait ici, mais les deux sens se comptent de la même façon partout.
    admin.from("follows").select("follower_id", { count: "exact", head: true }).eq("following_id", user.id).eq("status", "accepted"),
    admin.from("follows").select("following_id", { count: "exact", head: true }).eq("follower_id", user.id).eq("status", "accepted"),
    estComptePrive(admin, user.id),
  ]);

  // Lecture en échec : on le dit, avec « Réessayer », et on le journalise (la page restait muette).
  if (published.error) {
    await journaliserEchec(admin, { source: "communaute", userId: user.id, message: `Page amis illisible : ${published.error.message}` });
    return <SocleIndisponible />;
  }

  const profil = moi as { full_name?: string | null; avatar_url?: string | null } | null;
  return (
    <SocialHub
      moi={{
        id: user.id,
        nom: profil?.full_name ?? null,
        avatar: profil?.avatar_url ?? null,
        // Un compte en échec s'affiche « — », jamais 0 : zéro abonné serait une fausse mesure.
        abonnes: abonnes.error ? null : abonnes.count ?? 0,
        abonnements: abonnements.error ? null : abonnements.count ?? 0,
        // Réglage illisible : aucune étiquette plutôt qu'un « public » ou un cadenas inventés.
        prive: prive ?? undefined,
        // Mon jeton d'invitation : mon lien et mon QR code mènent à moi, même si je suis masqué.
        jeton: jetonInvitation(user.id),
      }}
    />
  );
}
