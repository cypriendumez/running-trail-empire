export const dynamic = "force-dynamic";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { SettingsView } from "@/components/settings/SettingsView";
import { stripProfileSecrets } from "@/lib/profile/safe";
import { identifiantsDe } from "@/lib/intervals/identifiants";
import { etatAccordIA } from "@/lib/auth/consentement";
import { photoProfilEnCours } from "@/lib/moderation/photosControle";
import { urlPiece } from "@/lib/messages/piecesJointes";
import { metadataTitre } from "@/lib/i18n/titresPages";

export const generateMetadata = metadataTitre("parametres");

export default async function SettingsPage() {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) redirect("/login");
  const [{ data: profile }, { data: settingsRow }, photo] = await Promise.all([
    sb.from("profiles").select("*").eq("id", user.id).single(),
    sb.from("notifications").select("data").eq("user_id", user.id).eq("type", "user_settings").maybeSingle(),
    photoProfilEnCours(sb, user.id),
  ]);
  return (
    <SettingsView
      profile={stripProfileSecrets((profile ?? {}) as Record<string, unknown>)}
      email={user.email ?? ""}
      userId={user.id}
      settings={(settingsRow?.data ?? {}) as Record<string, unknown>}
      // Jugé côté serveur (la clé ne part pas au navigateur) : une clé API collée ne relie
      // plus la montre à partir du 31/12/2026, comme sur la page Sync.
      montreReliee={identifiantsDe(profile as Record<string, unknown> | null) !== null}
      photoEnCours={photo ? { url: urlPiece(photo.chemin), statut: photo.statut } : null}
      etatIA={etatAccordIA(user.app_metadata)}
    />
  );
}
