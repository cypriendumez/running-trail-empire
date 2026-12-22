export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { controlerCaptcha } from "@/lib/auth/turnstile";
import { dispenseAppli } from "@/lib/auth/antiRobotAppli";
import { autoriserPartage, ipDe, cleParAdresse } from "@/lib/auth/limiteur";
import { idEditeur } from "@/lib/compta/enregistrer";
import { emailEditeur } from "@/lib/admin/acces";
import { envoyerEmail } from "@/lib/email/envoyer";
import { journaliserEchec } from "@/lib/journal/echecServeur";
import { baseHelloAsso, verifierCles, lireDemandeConnexion, TYPE_NOTIF_HELLOASSO, VERSION_AUTORISATION_HELLOASSO } from "@/lib/races/helloasso";
import { cleChiffrement, chiffrerSecret, masquerId } from "@/lib/races/helloassoSecret";
import { TABLE_HELLOASSO, estTableAbsente, MESSAGE_TABLE_ABSENTE } from "@/lib/races/helloassoConnexions";

const APP_URL = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
const CORPS_MAX = 4 * 1024;

/**
 * « VOS INSCRIPTIONS SONT SUR HELLOASSO ? » — une association confie ses clés d'API (30/11/2026).
 *
 * Route PUBLIQUE. Barrières dans cet ordre, AVANT toute écriture : taille du corps, débit par IP
 * (5 / heure), anti-robot Turnstile, validation (`lireDemandeConnexion`), débit par e-mail (10 / jour),
 * puis VÉRIFICATION EN DIRECT des clés chez HelloAsso (jeton + « mes organisations » + liste des
 * événements). Des clés refusées ne laissent AUCUNE trace en base.
 *
 * Le secret est chiffré (AES-256-GCM) avant d'être écrit, et n'apparaît dans AUCUNE réponse ni AUCUN
 * journal. La connexion est enregistrée « en_attente » : rien n'est publié avant le clic « Activer »
 * de Cyprien dans /admin/courses-proposees. Cette route n'écrit JAMAIS dans `races`.
 */
export async function POST(req: Request) {
  const annonce = Number(req.headers.get("content-length") ?? 0);
  if (Number.isFinite(annonce) && annonce > CORPS_MAX) return NextResponse.json({ ok: false, error: "trop_long" }, { status: 413 });
  const brut = await req.text().catch(() => "");
  if (brut.length > CORPS_MAX) return NextResponse.json({ ok: false, error: "trop_long" }, { status: 413 });
  let corps: Record<string, unknown>;
  try { corps = (JSON.parse(brut || "{}") ?? {}) as Record<string, unknown>; } catch { return NextResponse.json({ ok: false, error: "illisible" }, { status: 400 }); }

  const admin = createAdminClient();
  if (!(await autoriserPartage(admin, `helloasso:${ipDe(req)}`, 5, 60 * 60_000))) {
    return NextResponse.json({ ok: false, error: "trop_de_demandes" }, { status: 429 });
  }
  // L'appli des stores n'affiche pas la case : comptée à part, puis ramenée au contrôle normal.
  if (!(await dispenseAppli(req, corps.captcha, admin, "helloasso")))
  if ((await controlerCaptcha(corps.captcha, ipDe(req), "/api/courses/helloasso")) === "refuse") {
    return NextResponse.json({ ok: false, error: "captcha_refuse" }, { status: 400 });
  }
  const lu = lireDemandeConnexion(corps);
  if (!lu.ok) {
    if (lu.refus === "pot_de_miel") return NextResponse.json({ ok: true });
    return NextResponse.json({ ok: false, error: lu.refus }, { status: 400 });
  }
  const d = lu.demande;
  if (!(await autoriserPartage(admin, cleParAdresse("helloasso", d.contactEmail), 10, 24 * 60 * 60_000))) {
    return NextResponse.json({ ok: false, error: "trop_de_demandes" }, { status: 429 });
  }

  // Sans clé de chiffrement, on ne stocke pas un secret : on le dit, on ne fait pas semblant.
  const cle = cleChiffrement();
  if (!cle) {
    await journaliserEchec(admin, { source: "helloasso", url: "/api/courses/helloasso", message: "HELLOASSO_CLE_CHIFFREMENT absente ou invalide : connexion non enregistrée" });
    return NextResponse.json({ ok: false, error: "indisponible" }, { status: 503 });
  }

  // VÉRIFICATION EN DIRECT, avant toute écriture.
  let base: string;
  try { base = baseHelloAsso(); } catch (e) {
    await journaliserEchec(admin, { source: "helloasso", url: "/api/courses/helloasso", message: e instanceof Error ? e.message : "HELLOASSO_API_BASE invalide" });
    return NextResponse.json({ ok: false, error: "indisponible" }, { status: 503 });
  }
  const verdict = await verifierCles({ base, clientId: d.clientId, clientSecret: d.clientSecret }, d.org);
  if (!verdict.ok) {
    return NextResponse.json({ ok: false, error: verdict.raison }, { status: verdict.raison === "indisponible" ? 503 : 400 });
  }

  // Une connexion déjà en attente ou active ne s'écrase pas par un formulaire public.
  // ⚠️ APRÈS la vérification des clés (propriété comprise) : répondu avant, le 409 disait à un anonyme
  // quelles associations sont reliées à Pacevo (relecture du 30/11).
  const { data: deja, error: eDeja } = await admin.from(TABLE_HELLOASSO)
    .select("id, statut").eq("organisation_slug", d.org).maybeSingle();
  if (eDeja) {
    await journaliserEchec(admin, { source: "helloasso", url: "/api/courses/helloasso", message: estTableAbsente(eDeja) ? MESSAGE_TABLE_ABSENTE : `Connexions illisibles : ${eDeja.message}` });
    return NextResponse.json({ ok: false, error: "indisponible" }, { status: 503 });
  }
  if (deja && deja.statut !== "revoquee") return NextResponse.json({ ok: false, error: "deja_connectee" }, { status: 409 });

  const valeurs = {
    organisation_slug: d.org, client_id: d.clientId, client_secret_chiffre: chiffrerSecret(d.clientSecret, d.org, cle),
    contact_email: d.contactEmail, statut: "en_attente", derniere_synchro: null, derniere_erreur: null,
  };
  const { error } = deja
    ? await admin.from("helloasso_connexions").update(valeurs).eq("id", deja.id)
    : await admin.from("helloasso_connexions").insert(valeurs);
  if (error) {
    await journaliserEchec(admin, { source: "helloasso", url: "/api/courses/helloasso", message: `Connexion non enregistrée (${d.org}) : ${estTableAbsente(error) ? MESSAGE_TABLE_ABSENTE : error.message}` });
    return NextResponse.json({ ok: false, error: "indisponible" }, { status: 503 });
  }

  // La trace de l'AUTORISATION (version du texte, date) et l'avis à l'éditeur : une notification, comme les
  // courses proposées. Best-effort lu : les clés sont déjà enregistrées, un échec est journalisé.
  const editeur = await idEditeur();
  const maintenant = new Date().toISOString();
  if (editeur) {
    const { error: eNotif } = await admin.from("notifications").insert({
      user_id: editeur, type: TYPE_NOTIF_HELLOASSO, title: "helloasso_connexion", body: "",
      data: { organisation_slug: d.org, nom: verdict.nom, contact_email: d.contactEmail, client_id_masque: masquerId(d.clientId),
        langue: d.langue, autorisation: { version: VERSION_AUTORISATION_HELLOASSO, acceptee_le: maintenant }, recue_le: maintenant },
    });
    if (eNotif) await journaliserEchec(admin, { source: "helloasso", url: "/api/courses/helloasso", message: `Trace d'autorisation non écrite (${d.org}) : ${eNotif.message}` });
  } else {
    await journaliserEchec(admin, { source: "helloasso", url: "/api/courses/helloasso", message: `Éditeur introuvable (ADMIN_EMAILS) : trace d'autorisation non écrite (${d.org})` });
  }

  const destinataire = emailEditeur();
  if (process.env.RESEND_API_KEY && destinataire) {
    try {
      const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
      await envoyerEmail("helloasso-connexion", {
        to: [destinataire],
        reply_to: d.contactEmail,
        subject: `Association HelloAsso à valider : ${verdict.nom}`,
        html: `<div style="font-family:system-ui,-apple-system,sans-serif;max-width:560px;color:#18181b">`
          + `<p style="font-size:15px"><b>${esc(verdict.nom)}</b> (${esc(d.org)}) a relié ses inscriptions HelloAsso à Pacevo.</p>`
          + `<p style="color:#444">Clés vérifiées en direct : ${verdict.evenements} événement(s) visible(s).</p>`
          + `<p style="color:#71717a;font-size:13px">Rien n'est publié avant ton clic « Activer ».</p>`
          + `<p style="margin-top:18px"><a href="${APP_URL}/admin/courses-proposees" style="background:#059669;color:#fff;text-decoration:none;padding:12px 22px;border-radius:10px;font-weight:600;display:inline-block">Ouvrir les connexions HelloAsso →</a></p>`
          + `</div>`,
      }, { url: "/api/courses/helloasso" });
    } catch { /* best-effort : la connexion est enregistrée, l'échec d'envoi est journalisé par envoyerEmail */ }
  }

  return NextResponse.json({ ok: true, association: verdict.nom });
}
