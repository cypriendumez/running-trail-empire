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
import { jourFrance } from "@/lib/races/jourFrance";
import { TYPE_PROPOSITION, lireProposition } from "@/lib/races/proposition";

const APP_URL = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
/** Un formulaire honnête tient largement là-dedans (message ≤ 1 500 caractères). */
const CORPS_MAX = 12 * 1024;

/**
 * « AJOUTER MA COURSE » — un organisateur déclare sa course (30/11/2026).
 *
 * Route PUBLIQUE (pas de compte). Quatre barrières, dans cet ordre, AVANT toute écriture :
 *   1. taille du corps bornée à l'annonce (refus avant de lire) ;
 *   2. limite de débit par adresse IP (5 propositions / heure) et par e-mail de contact (10 / jour) ;
 *   3. anti-robot Cloudflare Turnstile (`controlerCaptcha`) ;
 *   4. validation complète (`lireProposition`) : champ piège, dates, lieu, liens, autorisation cochée.
 *
 * ⚠️ RIEN N'EST PUBLIÉ ICI. La proposition est rangée « en_attente » dans les notifications de l'éditeur ;
 * seule la route admin (`/api/admin/courses-proposees`) la transforme en courses, après relecture.
 */
export async function POST(req: Request) {
  const annonce = Number(req.headers.get("content-length") ?? 0);
  if (Number.isFinite(annonce) && annonce > CORPS_MAX) return NextResponse.json({ ok: false, error: "trop_long" }, { status: 413 });
  const brut = await req.text().catch(() => "");
  if (brut.length > CORPS_MAX) return NextResponse.json({ ok: false, error: "trop_long" }, { status: 413 });
  let corps: Record<string, unknown>;
  try { corps = (JSON.parse(brut || "{}") ?? {}) as Record<string, unknown>; } catch { return NextResponse.json({ ok: false, error: "illisible" }, { status: 400 }); }

  const admin = createAdminClient();
  if (!(await autoriserPartage(admin, `course-proposee:${ipDe(req)}`, 5, 60 * 60_000))) {
    return NextResponse.json({ ok: false, error: "trop_de_demandes" }, { status: 429 });
  }
  // L'appli des stores n'affiche pas la case : comptée à part, puis ramenée au contrôle normal.
  if (!(await dispenseAppli(req, corps.captcha, admin, "proposer")))
  if ((await controlerCaptcha(corps.captcha, ipDe(req), "/api/courses/proposer")) === "refuse") {
    return NextResponse.json({ ok: false, error: "captcha_refuse" }, { status: 400 });
  }

  const maintenant = new Date().toISOString();
  const lu = lireProposition(corps, jourFrance(), maintenant);
  if (!lu.ok) {
    // Le robot qui a rempli le champ piège reçoit un « merci » : lui dire pourquoi l'aiderait à recommencer.
    if (lu.refus === "pot_de_miel") return NextResponse.json({ ok: true });
    return NextResponse.json({ ok: false, error: lu.refus }, { status: 400 });
  }
  const p = lu.proposition;
  if (!(await autoriserPartage(admin, cleParAdresse("course-proposee", p.contactEmail), 10, 24 * 60 * 60_000))) {
    return NextResponse.json({ ok: false, error: "trop_de_demandes" }, { status: 429 });
  }

  // Une notification a besoin d'un propriétaire : l'éditeur (premier compte d'ADMIN_EMAILS).
  const editeur = await idEditeur();
  if (!editeur) {
    await journaliserEchec(admin, { source: "course_proposee", url: "/api/courses/proposer", message: "Éditeur introuvable (ADMIN_EMAILS) : proposition non enregistrée" });
    return NextResponse.json({ ok: false, error: "indisponible" }, { status: 503 });
  }
  const { data: cree, error } = await admin.from("notifications").insert({
    user_id: editeur, type: TYPE_PROPOSITION, title: "course_proposee", body: "", data: p,
  }).select("id").maybeSingle();
  if (error || !cree) {
    // Sans cette ligne, l'organisateur lit « réessayez » et personne ne sait qu'une course a été perdue.
    await journaliserEchec(admin, { source: "course_proposee", url: "/api/courses/proposer", message: `Proposition non enregistrée : ${error?.message ?? "aucune ligne créée"}`, meta: { course: p.nom, date: p.date } });
    return NextResponse.json({ ok: false, error: "indisponible" }, { status: 503 });
  }

  // Prévenir Cyprien. Best-effort : la proposition est DÉJÀ enregistrée ; un échec d'envoi est journalisé
  // par `envoyerEmail` et ne transforme pas un envoi réussi en erreur pour l'organisateur.
  const destinataire = emailEditeur();
  if (process.env.RESEND_API_KEY && destinataire) {
    try {
      const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
      await envoyerEmail("course-proposee", {
        to: [destinataire],
        reply_to: p.contactEmail,
        subject: `Nouvelle course à valider : ${p.nom} (${p.ville}, ${p.date})`,
        html: `<div style="font-family:system-ui,-apple-system,sans-serif;max-width:560px;color:#18181b">`
          + `<p style="font-size:15px"><b>${esc(p.organisateur)}</b> propose une course pour le calendrier de Pacevo :</p>`
          + `<p style="font-size:18px;margin:6px 0"><b>${esc(p.nom)}</b></p>`
          + `<p style="color:#444">${esc(p.date)} · ${esc(p.ville)} (${esc(p.codePostal)}) · ${p.distances.join(" / ")} km · ${p.discipline}</p>`
          + `<p style="color:#444">Site : ${esc(p.siteOfficiel)}</p>`
          + `<p style="color:#71717a;font-size:13px">Rien n'est publié avant ta validation. Vérifie la course sur le site officiel, puis publie-la ou refuse-la.</p>`
          + `<p style="margin-top:18px"><a href="${APP_URL}/admin/courses-proposees" style="background:#059669;color:#fff;text-decoration:none;padding:12px 22px;border-radius:10px;font-weight:600;display:inline-block">Ouvrir les courses proposées →</a></p>`
          + `</div>`,
      }, { url: "/api/courses/proposer" });
    } catch { /* best-effort : la proposition est enregistrée, l'échec d'envoi est journalisé */ }
  }

  return NextResponse.json({ ok: true });
}
