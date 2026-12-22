export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { createClient as clientSupabase } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { estErreurTransitoire } from "@/lib/cron/transitoire";
import { dispenseConnexion } from "@/lib/auth/antiRobotAppli";

/**
 * SE CONNECTER DEPUIS L'APPLI, SANS LA CASE CLOUDFLARE (22/12/2026).
 *
 * Sur le site, le navigateur parle directement à GoTrue, qui exige un jeton Cloudflare. L'appli n'en
 * a pas : la connexion passe donc par ici. GoTrue dispense de CAPTCHA un appel fait avec la clé
 * d'administration (`verifyCaptcha` → `requireAdminCredentials`), mais vérifie toujours le mot de
 * passe. La session est ensuite posée dans les cookies de la personne, comme d'ordinaire ; un compte
 * à double authentification doit encore donner son code (`/verification-2fa`).
 *
 * ⚠️ TROIS PLAFONDS : par IP, tous réseaux réunis (10 minutes, puis 24 h), et PAR ADRESSE E-MAIL, contre
 * un robot qui essaierait des mots de passe sur un compte en changeant d'IP. Un plafond atteint ne
 * bloque personne : `captcha_refuse`, l'appli montre la case, et la connexion repasse par GoTrue.
 */
/** Les refus ordinaires d'une connexion : la personne s'est trompée, rien à noter. */
const REFUS_ORDINAIRES = new Set(["invalid_credentials", "email_not_confirmed"]);

export async function POST(req: Request) {
  const admin = createAdminClient();
  const { email, password, captcha } = ((await req.json().catch(() => null)) ?? {}) as { email?: unknown; password?: unknown; captcha?: unknown };
  const adresse = typeof email === "string" ? email.trim().toLowerCase() : "";
  const mdp = typeof password === "string" ? password : "";
  if (!adresse || !mdp || adresse.length > 320 || mdp.length > 1024) {
    return NextResponse.json({ ok: false, error: "identifiants_manquants" }, { status: 400 });
  }
  if (!(await dispenseConnexion(req, captcha, admin, adresse))) {
    return NextResponse.json({ ok: false, error: "captcha_refuse" }, { status: 400 });
  }

  // Un client JETABLE : la session du coureur ne doit jamais rester dans un client d'administration.
  const noter = async (message: string, userId: string | null) => {
    const { error: j } = await admin.from("error_logs").insert({ user_id: userId, source: "connexion-appli", message: message.slice(0, 2000), url: "/api/auth/connexion-appli", meta: {} });
    if (j) console.error("[connexion-appli] journal non écrit :", j.message);
  };
  const jetable = clientSupabase(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { data, error } = await jetable.auth.signInWithPassword({ email: adresse, password: mdp });
  if (error || !data.session) {
    const code = (error as { code?: string } | null)?.code;
    // `captcha_failed` compris : GoTrue ne nous dispenserait plus, et la case reviendrait pour tous.
    if (!REFUS_ORDINAIRES.has(code ?? "") && !estErreurTransitoire(error, error?.status)) {
      await noter(`Connexion de l'appli refusée par Supabase : ${code ?? error?.status ?? "sans session"}`, null);
    }
    return NextResponse.json({ ok: false, error: code ?? "echec", message: error?.message ?? "" }, { status: error?.status && error.status >= 400 ? error.status : 502 });
  }

  const supabase = await createClient();
  const { error: e } = await supabase.auth.setSession({ access_token: data.session.access_token, refresh_token: data.session.refresh_token });
  if (e) {
    await noter(`Session non posée : ${e.message}`, data.user?.id ?? null);
    return NextResponse.json({ ok: false, error: "session", message: "" }, { status: 502 });
  }
  return NextResponse.json({ ok: true });
}
