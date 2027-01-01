import { type EmailOtpType } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { emailEditeur } from "@/lib/admin/acces";
import { createAdminClient } from "@/lib/supabase/admin";
import { emailNouvelInscrit } from "@/lib/notify/nouvelInscrit";
import { envoyerEmail } from "@/lib/email/envoyer";
import { cheminSur } from "@/lib/social/amisLiens";
import { journaliserEchecUneFois } from "@/lib/journal/echecServeur";
import { estErreurTransitoire } from "@/lib/cron/transitoire";
import { jetonDuLien, scellerJeton } from "@/lib/auth/lienScelle";

/**
 * Confirmation d'email (et autres OTP par lien) — flux `token_hash` recommandé
 * pour @supabase/ssr : fonctionne même si le lien est ouvert sur un autre
 * appareil/navigateur que celui de l'inscription (contrairement au PKCE/code).
 *
 * Le template d'email Supabase « Confirm signup » doit pointer vers :
 *   {{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email&next=/onboarding
 */
export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const type = searchParams.get("type") as EmailOtpType | null;
  // ⚠️ FILTRÉ PAR `cheminSur` (relecture du 08/11/2026) : `${origin}${next}` avec `next=@site-tiers.fr`
  // donnait `https://pacevo.fr@site-tiers.fr`, c'est-à-dire une redirection vers un autre site
  // depuis un lien qui porte notre adresse. Seul un chemin SUR le site passe.
  const next = cheminSur(searchParams.get("next"));
  // Les deux seuls types qui ouvrent un compte : ce sont eux qui passent par le questionnaire.
  const inscription = type === "signup" || type === "email";

  // Mot de passe et double authentification : le jeton arrive chiffré et daté, une heure au plus.
  const lu = jetonDuLien(searchParams);
  if (lu?.refus) {
    // La cause seulement, jamais le lien ; une ligne par heure et par cause au plus (route publique).
    await journaliserEchecUneFois(null, {
      source: "lien-email", url: "/auth/confirm", message: `lien refusé (autre demande) : ${lu.refus}`,
    }, 60 * 60 * 1000);
  }
  const token_hash = lu?.jeton;

  if (token_hash && type) {
    const supabase = await createClient();
    const { error } = await supabase.auth.verifyOtp({ type, token_hash });
    if (!error) {
      // ⚠️ SEULE UNE CONFIRMATION D'INSCRIPTION PASSE PAR L'ONBOARDING ET L'ALERTE.
      // Une RÉCUPÉRATION de mot de passe (`type=recovery`) doit filer droit sur
      // `next` (= /reset-password) : y intercaler /onboarding empêcherait quelqu'un
      // dont l'onboarding n'est pas fini de changer son mot de passe, et l'alerte
      // « nouvel inscrit » sonnerait pour un compte qui existe déjà.
      if (type === "signup" || type === "email") {
        const { data: { user } } = await supabase.auth.getUser();
        if (user) {
          // ── PRÉVENIR L'ÉDITEUR ────────────────────────────────────────────
          // ⚠️ ICI, ET PAS À LA SOUMISSION DU FORMULAIRE. À la saisie, une faute de
          // frappe, une adresse jetable ou un robot déclencheraient l'alerte. À la
          // confirmation, l'adresse est PROUVÉE : quelqu'un a reçu le message et a
          // cliqué. Et le lien étant à usage unique, `verifyOtp` échoue au second clic —
          // on ne peut donc pas prévenir deux fois pour le même compte.
          //
          // Best effort : un e-mail qui ne part pas ne doit pas empêcher quelqu'un
          // d'entrer dans l'application qu'il vient de confirmer.
          void alerterInscription(supabase, user.id, origin);

          // ── INSCRIPTION CONTESTÉE : celui qui clique choisit le mot de passe ─────
          // L'adresse a été réinscrite avant d'être confirmée (ou un lien redemandé sans
          // connaître le mot de passe) : la route d'inscription a rendu le mot de passe
          // ALÉATOIRE pour que personne — un éventuel intrus compris — ne le connaisse.
          // Le titulaire de la boîte, qui vient de cliquer, choisit le sien. Sans ce
          // passage, il entrerait sans mot de passe connu ; « oublié » resterait possible.
          if (user.app_metadata?.mdp_a_choisir) {
            const lien = await lienChoixMotDePasse(user.id, String(user.email ?? ""), origin);
            if (lien) return NextResponse.redirect(lien);
          }

          // Nouveaux comptes → onboarding tant qu'il n'est pas terminé
          const { data: profile } = await supabase
            .from("profiles")
            .select("onboarding_completed")
            .eq("id", user.id)
            .single();
          if (!profile?.onboarding_completed) {
            // `?confirme=…` : le questionnaire dit que l'adresse est confirmée. Le lien du mail
            // s'ouvre dans le navigateur, même pour un compte créé dans l'appli : à celui-là
            // (`appli=1`, posé par la route qui envoie le mail), il dit aussi qu'on peut y revenir
            // (17/12/2026). À qui s'est inscrit sur le site, il ne parle plus d'une appli (23/12/2026).
            return NextResponse.redirect(`${origin}/onboarding?confirme=${searchParams.get("appli") === "1" ? "appli" : "1"}`);
          }
        }
      }
      return NextResponse.redirect(`${origin}${next}`);
    }

    // ── LE LIEN NE MARCHE PLUS : DÉJÀ UTILISÉ, OU TROP ANCIEN (23/12/2026) ─────────
    // Le cas le plus courant n'est pas une panne : un SECOND clic sur un lien qui a marché.
    // L'écran de connexion répondait pourtant « lien invalide ou expiré, demande un nouvel
    // e-mail », quatre secondes, à quelqu'un dont le compte était actif. Si ce navigateur porte
    // déjà une session, c'est presque toujours la sienne : la porte du tableau de bord la mène au
    // questionnaire s'il n'est pas fini. (Reste connu : sur un ordinateur partagé, la session peut
    // être celle d'un autre compte. On n'y donne aucun accès nouveau, et le jeton ne dit pas à qui il est.)
    if (inscription) {
      const { data: { user: dejaLa } } = await supabase.auth.getUser();
      if (dejaLa) return NextResponse.redirect(`${origin}/dashboard`);
    }
    // Un refus sans trace est un échec muet : on ne saurait jamais qu'une messagerie ouvre les
    // liens avant leur destinataire. Le CODE de l'erreur seulement, jamais le jeton ; une ligne
    // par heure et par cause au plus (la route est publique).
    // Passager ou refus : un service qui ne répond pas n'est pas un lien périmé. Le dire « expiré »
    // ferait redemander un mail à quelqu'un qui n'a qu'à cliquer de nouveau.
    const passager = estErreurTransitoire(error, error.status);
    await journaliserEchecUneFois(null, {
      source: "lien-email", url: "/auth/confirm",
      message: `${passager ? "lien non vérifié, panne passagère" : "lien refusé"} (${inscription ? "inscription" : "autre demande"}) : ${error.code ?? error.status ?? "sans code"}`,
    }, 60 * 60 * 1000);
    if (passager) return NextResponse.redirect(`${origin}/login?error=passager`);
  }
  // `confirm` : l'écran de connexion propose de se connecter (et de recevoir un nouveau lien si
  // l'adresse n'est pas confirmée). `lien` : mot de passe, double authentification — refaire la demande.
  return NextResponse.redirect(`${origin}/login?error=${inscription ? "confirm" : "lien"}`);
}


/**
 * Lien `recovery` (le même mécanisme que « mot de passe oublié ») vers `/reset-password`,
 * pour choisir le mot de passe d'un compte contesté. Efface la marque une fois le lien prêt.
 * `null` si quelque chose échoue : la personne continue, « mot de passe oublié » reste là.
 */
async function lienChoixMotDePasse(id: string, email: string, origin: string): Promise<string | null> {
  try {
    const admin = createAdminClient();
    const { data, error } = await admin.auth.admin.generateLink({ type: "recovery", email } as Parameters<typeof admin.auth.admin.generateLink>[0]);
    const jeton = (data as { properties?: { hashed_token?: string } } | null)?.properties?.hashed_token;
    if (error || !jeton) return null;
    await admin.auth.admin.updateUserById(id, { app_metadata: { mdp_a_choisir: null } });
    return `${origin}/auth/confirm?scelle=${scellerJeton(jeton)}&type=recovery&next=${encodeURIComponent("/reset-password?apres=inscription")}`;
  } catch {
    return null;
  }
}

/**
 * Envoie l'alerte « nouvel inscrit » à l'éditeur. Ne lève jamais.
 *
 * ⚠️ DEUX VERROUS, PARCE QUE LE PREMIER NE SUFFISAIT PAS. Le commentaire d'origine
 * affirmait qu'on « ne peut pas prévenir deux fois pour le même compte, le lien étant à
 * usage unique ». C'est faux : chaque lien REGÉNÉRÉ est un nouveau jeton. Un renvoi de
 * confirmation suivi de deux clics, ou une connexion par lien (`type=email`), refaisait
 * sonner l'alerte — Cyprien a reçu plusieurs fois « nouvel inscrit : Cyprien Dumez »
 * pour son propre compte, créé des mois plus tôt (23/09/2026).
 *
 *  1. LE COMPTE DOIT ÊTRE NEUF. Au-delà de `FENETRE_INSCRIPTION_MS`, ce n'est pas une
 *     inscription, c'est une connexion — quel que soit le type de lien.
 *  2. ON N'ALERTE QU'UNE FOIS. La trace est écrite dans `notifications`, et relue avant
 *     tout envoi.
 *
 * ⚠️ `premier` se calcule en comptant les profils : sur un site qu'on vient de publier,
 * savoir que c'est LE PREMIER change la nature de l'information. Le compte lui-même est
 * déjà créé par le déclencheur `handle_new_user`, donc il est inclus — on compare donc
 * à 1, pas à 0.
 */
/** Au-delà de ce délai après la création du compte, ce n'est plus une inscription. */
const FENETRE_INSCRIPTION_MS = 24 * 60 * 60 * 1000;
async function alerterInscription(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
  origin: string,
): Promise<void> {
  try {
    const CLE = process.env.RESEND_API_KEY;
    const FROM = process.env.RESEND_FROM;
    const DEST = emailEditeur();
    // Pas de destinataire exploitable → on n'envoie PAS (voir emailEditeur).
    if (!CLE || !FROM || !DEST) return;

    const admin = createAdminClient();
    const [{ data: profil }, { count }, { data: dejaDit }] = await Promise.all([
      admin.from("profiles").select("full_name, email, created_at").eq("id", userId).maybeSingle(),
      admin.from("profiles").select("id", { count: "exact", head: true }),
      admin.from("notifications").select("id").eq("user_id", userId).eq("type", "alerte_inscription").limit(1).maybeSingle(),
    ]);

    // VERROU 1 — le compte doit être neuf. Une connexion des mois plus tard n'est pas
    // une inscription, quel que soit le type de lien qui a servi à la faire.
    const creeA = Date.parse(String(profil?.created_at ?? ""));
    if (Number.isFinite(creeA) && Date.now() - creeA > FENETRE_INSCRIPTION_MS) return;
    // VERROU 2 — une seule alerte par compte, pour toujours.
    if (dejaDit) return;

    const email = String(profil?.email ?? "");
    const nom = String(profil?.full_name ?? "").trim() || email.split("@")[0] || "Un coureur";
    const { objet, html, texte } = emailNouvelInscrit({
      nom, email, base: origin, premier: (count ?? 0) <= 1,
    });

    // ⚠️ LA TRACE S'ÉCRIT AVANT L'ENVOI. Écrite après, un envoi lent puis rejoué
    // laisserait passer un doublon ; et une alerte manquée vaut mieux qu'une alerte
    // répétée, qui use la confiance dans toutes les autres.
    const { error: erreurTrace } = await admin.from("notifications").insert({
      user_id: userId, type: "alerte_inscription", title: "Alerte nouvel inscrit envoyée", body: email,
    });
    if (erreurTrace) console.error("[inscription] trace non écrite :", erreurTrace.message);

    await envoyerEmail("inscription", { from: FROM, to: [DEST], subject: objet, text: texte, html },
      { delaiMs: 8000, url: "/auth/confirm", meta: { inscrit: email } });
  } catch { /* l'inscription vaut, l'alerte est un bonus ; l'échec d'envoi est déjà journalisé */ }
}
