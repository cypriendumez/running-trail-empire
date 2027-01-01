import { AnciennesGarmin } from "@/components/garmin/AnciennesGarmin";
import { metadataTitre } from "@/lib/i18n/titresPages";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
export const generateMetadata = metadataTitre("anciennesGarmin");

export default async function PageAnciennesGarmin() {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  // Une lecture en panne laisse les kilomètres : l'écran montre toujours l'unité, le coureur la change d'un geste.
  const { data } = user ? await sb.from("notifications").select("data").eq("user_id", user.id).eq("type", "user_settings").limit(1).maybeSingle() : { data: null };
  return <AnciennesGarmin enMiles={(data?.data as { unitSystem?: string } | null)?.unitSystem === "imperial"} />;
}
