export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { autoriserPartage } from "@/lib/auth/limiteur";
import { desactiverDeuxFacteurs } from "@/lib/auth/deuxFacteurs";
import { emailDeuxFacteursDesactivee } from "@/lib/auth/emailConfirmation";
import { envoyerEmail } from "@/lib/email/envoyer";
import { normLang } from "@/lib/i18n/base";
import { sansAdresse } from "@/lib/journal/sansAdresse";

/**
 * DÉSACTIVER LA DOUBLE AUTHENTIFICATION DEPUIS LES RÉGLAGES, et prévenir le titulaire par e-mail.
 * Décision : `lib/auth/deuxFacteurs` (`desactiverDeuxFacteurs`).
 *
 * ⚠️ AVEC LA SESSION DE LA PERSONNE, JAMAIS LA CLÉ DE SERVICE : c'est GoTrue qui exige une session
 * `aal2` (le code donné) pour retirer un facteur vérifié. L'API d'administration s'en passerait.
 */
export async function POST(req: Request) {
  const { lang } = (await req.json().catch(() => ({}))) as { lang?: string };
  // Une langue inconnue (« constructor »…) viderait l'e-mail : le retrait se ferait sans avis.
  const langue = normLang(lang);
  const supabase = await createClient();
  const r = await desactiverDeuxFacteurs({
    session: async () => {
      const { data, error } = await supabase.auth.getUser();
      return { user: data.user, erreur: error };
    },
    retirerFacteur: async (id) => (await supabase.auth.mfa.unenroll({ factorId: id })).error,
    autoriserAvis: (cle) => autoriserPartage(createAdminClient(), cle, 5, 60 * 60_000),
    prevenir: async (email, userId) => {
      const FROM = process.env.RESEND_FROM;
      const BASE = process.env.NEXT_PUBLIC_APP_URL;
      if (!process.env.RESEND_API_KEY || !FROM || !BASE) {
        await journaliser(userId, "Avis de désactivation 2FA non envoyé : variables d'envoi manquantes");
        return;
      }
      const { objet, html, texte } = emailDeuxFacteursDesactivee(langue, BASE);
      // Un refus de Resend est journalisé par la porte unique `envoyerEmail` ; il n'annule pas la désactivation, déjà faite.
      await envoyerEmail("2fa", { from: FROM, to: [email], subject: objet, text: texte, html }, { url: "/api/auth/2fa/desactiver", userId, meta: { lang: langue } });
    },
    journaliser,
  });
  return NextResponse.json(r.body, { status: r.status });
}

async function journaliser(userId: string | null, message: string): Promise<void> {
  try {
    const { error } = await createAdminClient().from("error_logs").insert({ user_id: userId, source: "2fa", message: sansAdresse(message).slice(0, 2000), url: "/api/auth/2fa/desactiver" });
    if (error) console.error("[2fa] journal non écrit :", error.message);
  } catch (e) {
    console.error("[2fa] journal non écrit :", e instanceof Error ? e.message : String(e));
  }
}
