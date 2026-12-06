import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { MessageThread } from "@/components/messages/MessageThread";
import { chargerMessages } from "@/lib/messages/charger";
import { metadataTitre } from "@/lib/i18n/titresPages";

export const dynamic = "force-dynamic";
export const generateMetadata = metadataTitre("messagerie");

export default async function MessagesPage() {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) redirect("/login");

  // Les messages les PLUS RÉCENTS, rangés par conversation, puis marqués lus (la pastille du
  // menu s'éteint) — tout est dans `chargerMessages`, partagé avec le rafraîchissement en
  // direct (`GET /api/messages`) pour que les deux rangent les messages de la même façon.
  // ⚠️ Ne pas revenir à une lecture `ascending` + `limit` : elle gardait les 200 PLUS ANCIENS.
  const { msgs, erreur } = await chargerMessages(sb, createAdminClient(), user.id);

  return (
    // Hauteur de la fenêtre moins l'entête (4 rem), les marges de <main> et, sur téléphone,
    // la barre d'onglets : la page défile désormais d'un bloc (27/11/2026), `h-full` ne
    // mesurait plus rien et le fil perdait sa hauteur. Le titre « Messages » est dans la
    // liste des conversations (06/12/2026, comme Instagram) : sur téléphone, une conversation
    // ouverte prend tout l'écran.
    <div className="flex h-[var(--hauteur-messages)] flex-col md:h-[calc(100dvh-7rem)]"
      style={{ "--hauteur-messages": "calc(100dvh - 7.5rem - env(safe-area-inset-bottom))" } as React.CSSProperties}>
      <div className="min-h-0 flex-1">
        <MessageThread initial={msgs} lectureEnEchec={!!erreur} />
      </div>
    </div>
  );
}
