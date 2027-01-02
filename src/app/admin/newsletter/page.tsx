export const dynamic = "force-dynamic";
import { gardeAdmin } from "@/lib/admin/acces";
import { createAdminClient } from "@/lib/supabase/admin";
import { NewsletterComposer } from "@/components/admin/NewsletterComposer";

export const metadata = { title: "Newsletter — Admin" };

export default async function AdminNewsletterPage() {
  // Un layout ne protège pas ses pages : Next les rend en parallèle. Chaque page vérifie elle-même, avant toute lecture.
  if (!(await gardeAdmin())) return null;
  const admin = createAdminClient();
  // Destinataires = UNIQUEMENT les abonnés à la newsletter (opt-in).
  const { count: subs } = await admin
    .from("newsletter_subscribers")
    .select("id", { count: "exact", head: true })
    .eq("unsubscribed", false);
  return <NewsletterComposer subscriberCount={subs ?? 0} />;
}
