export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { emailEditeur } from "@/lib/admin/acces";
import { createAdminClient } from "@/lib/supabase/admin";
import { peutEcrire, type Lien } from "@/lib/social/amis";
import { envoyerEmail } from "@/lib/email/envoyer";
import { esc } from "@/lib/notify/gabarit";
import { nettoyerPieces } from "@/lib/messages/piecesJointes";
import { verdictGrossierete } from "@/lib/social/moderation";
import { TYPES_MESSAGES, validerEnvoi, cadenceDepassee, CADENCE_FENETRE_MS, CADENCE_MAX } from "@/lib/messages/conversation";
import { chargerMessages } from "@/lib/messages/charger";
import { bloqueEntre } from "@/lib/social/blocages";
import { journaliserEchec, causeStable } from "@/lib/journal/echecServeur";

/**
 * Un échec qui regarde le coureur porte un `code` (traduit par l'écran dans les 5 langues :
 * `codeEchec` dans lib/messages/conversation). Le texte reste pour les anciens écrans.
 */
const echec = (error: string, code: string, status: number, extra: Record<string, unknown> = {}) =>
  NextResponse.json({ error, code, ...extra }, { status });

const APP_URL = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
// Seules NOS pièces jointes (dépôt privé, /api/messages/piece) sont acceptées : un lien
// quelconque ne peut plus se faire passer pour un fichier joint.
const cleanAtt = nettoyerPieces;

/**
 * Le début d'un message, pour l'objet de l'e-mail au coach.
 *
 * ⚠️ LA MESSAGERIE NE DEMANDE PLUS D'OBJET (30/09/2026, refonte « messages privés »).
 * Sans cet extrait, la boîte Outlook du coach alignait des « 📩 Marie t'a écrit » tous
 * identiques : il fallait ouvrir chaque e-mail pour savoir de quoi il parlait.
 */
function extrait(texte: string, max = 60): string {
  const t = texte.replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  const coupe = t.slice(0, max);
  const espace = coupe.lastIndexOf(" ");
  return `${(espace > max * 0.6 ? coupe.slice(0, espace) : coupe).trimEnd()}…`;
}

// GET = mes messages (les plus récents), pour le rafraîchissement en direct de l'écran.
export async function GET() {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { msgs, erreur } = await chargerMessages(sb, createAdminClient(), user.id);
  // Une lecture ratée n'est pas « aucun message » : l'écran garde ce qu'il a.
  if (erreur) return NextResponse.json({ error: "Lecture momentanément impossible" }, { status: 503 });
  return NextResponse.json({ msgs });
}

// POST = envoyer un message (ou {action:"restore", id} pour restaurer).
export async function POST(req: Request) {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const admin = createAdminClient();
  // ⚠️ UN CORPS ILLISIBLE OU FORGÉ FAISAIT UN 500 (06/12/2026) : `req.json()` levait sur un
  // texte qui n'est pas du JSON, `b.body?.trim()` sur un nombre. 400, et on n'écrit rien.
  const brut = await req.json().catch(() => null) as { action?: unknown; id?: unknown; subject?: unknown } | null;
  if (!brut || typeof brut !== "object") return NextResponse.json({ error: "Requête invalide" }, { status: 400 });

  if (brut.action === "restore") {
    const b = { id: typeof brut.id === "string" ? brut.id : "" };
    if (!b.id) return echec("id requis", "invalide", 400);
    // ⚠️ `maybeSingle` + erreur LUE (16/12/2026) : une panne de lecture répondait « Message
    // introuvable » (404), comme si le message n'existait plus. 503 : réessayable.
    const { data: row, error: eLu } = await admin.from("notifications").select("data").eq("id", b.id).eq("user_id", user.id)
      .in("type", [...TYPES_MESSAGES]).maybeSingle();
    if (eLu) return echec("Restauration momentanément impossible", "panne", 503);
    // ⚠️ « ok: true » ÉTAIT RENVOYÉ MÊME QUAND RIEN N'AVAIT ÉTÉ RESTAURÉ. Le filtre sur
    // `user_id` protège bien — un message d'autrui n'est jamais touché, vérifié — mais
    // la réponse affirmait le contraire de ce qui s'était passé. Un athlète dont la
    // restauration échoue (identifiant périmé, message déjà supprimé) lisait « c'est
    // fait » et cherchait ensuite son message dans une corbeille où il était resté.
    if (!row) return echec("Message introuvable", "introuvable", 404);
    const { error: eMaj } = await admin.from("notifications")
      .update({ data: { ...(row.data as object), deleted: false } })
      .eq("id", b.id).eq("user_id", user.id);
    if (eMaj) {
      await journaliserEchec(admin, { source: "messages", userId: user.id, url: "/api/messages", message: `restauration : ${causeStable(eMaj)}` });
      return echec("Restauration impossible", "panne", 500);
    }
    return NextResponse.json({ ok: true });
  }

  const v = validerEnvoi(brut);
  if (!v.ok) return echec(v.erreur, v.statut === 413 ? "trop_long" : "invalide", v.statut);
  // Plus d'objet dans la messagerie (30/09/2026) : un objet envoyé à la main reste lu comme texte.
  const b = { ...v.envoi, subject: typeof brut.subject === "string" ? brut.subject.slice(0, 120) : "" };
  const atts = cleanAtt(b.attachments);
  if (!b.body.trim() && atts.length === 0) return echec("Message vide", "vide", 400);

  // ⚠️ PAS D'INSULTES DANS LA MESSAGERIE, QUEL QUE SOIT LE DESTINATAIRE (06/12/2026). Le filtre
  // ne couvrait que les messages entre athlètes ; il s'applique désormais aussi au coach, et
  // relit les NOMS des pièces jointes (« connard.pdf » passait).
  const vMsg = verdictGrossierete(`${b.subject}\n${b.body}\n${atts.map((a) => a.name).join("\n")}`);
  if (!vMsg.propre) {
    // Forme gardée telle quelle (tests de la porte de modération, renommage.test.ts) ; `code` et
    // `mot` permettent à l'écran de dire le refus dans la langue du coureur.
    return NextResponse.json({ error: vMsg.mot
      ? `Message refusé : « ${vMsg.mot} » n'a pas sa place ici.`
      : "Message refusé : il contient une grossièreté.", motif: "grossierete", code: "grossierete", mot: vMsg.mot ?? null }, { status: 422 });
  }

  // ── MESSAGE À UN AUTRE ATHLÈTE ─────────────────────────────────────────────
  //
  // ⚠️ LE DROIT D'ÉCRIRE SE VÉRIFIE ICI, PAS DANS LA LISTE DE CONTACTS. Masquer un
  // destinataire à l'écran n'empêche personne d'appeler cette route à la main avec
  // l'identifiant de son choix — et un athlète n'a pas à recevoir un message de
  // quelqu'un qu'il n'a pas choisi.
  const destinataire = b.to;
  if (destinataire) {
    // (Le filtre des grossièretés, exigé par Apple sur tout contenu adressé à un autre
    // — règle 1.2 —, est passé plus haut, pour tous les messages.)
    const { data: liens, error: eLiens } = await admin.from("follows")
      .select("follower_id,following_id,status")
      .or(`follower_id.eq.${user.id},following_id.eq.${user.id}`)
      // Une demande en attente (compte privé) n'est pas un suivi : elle n'ouvre rien.
      .eq("status", "accepted");
    // ⚠️ Une panne n'est pas un refus de droit (08/11/2026) : elle répondait « Vous ne pouvez
    // pas écrire à cet athlète » (403, que personne ne journalise). 503, réessayable.
    if (eLiens) return echec("Envoi momentanément impossible, réessaie dans un instant.", "panne", 503);
    // ⚠️ UN BLOCAGE, DANS UN SENS OU DANS L'AUTRE, INTERDIT L'ENVOI (17/12/2026, audit Apple 1.2).
    // Bloquer retire les abonnements, mais un retrait raté (journalisé) laissait l'écriture
    // ouverte. Même réponse que « pas ami » : le bloqué n'apprend pas qu'il l'est.
    const bloque = await bloqueEntre(admin, user.id, destinataire);
    if (bloque === null) return echec("Envoi momentanément impossible, réessaie dans un instant.", "panne", 503);
    if (bloque || !peutEcrire(user.id, destinataire, (liens ?? []) as Lien[])) {
      // On ne dit pas si la personne existe : répondre « athlète inconnu » d'un côté et
      // « pas ami » de l'autre laisserait deviner qui est inscrit.
      return echec("Vous ne pouvez pas écrire à cet athlète.", "pas_ami", 403);
    }
    // ⚠️ PAS D'INONDATION (06/12/2026) : rien n'empêchait un script d'envoyer mille messages à
    // un ami en une minute. Une lecture en échec ne bloque pas l'envoi (la panne n'est pas un
    // abus), elle se journalise.
    const { data: recents, error: eCadence } = await admin.from("notifications").select("created_at")
      .eq("user_id", user.id).eq("type", "athlete_message_sent")
      .gte("created_at", new Date(Date.now() - CADENCE_FENETRE_MS).toISOString()).limit(CADENCE_MAX);
    if (eCadence) console.error("[messages] cadence illisible :", eCadence.message);
    else if (cadenceDepassee((recents ?? []).map((r) => r.created_at))) {
      return echec("Tu envoies beaucoup de messages d'un coup : patiente une minute.", "cadence", 429);
    }
    // Les deux noms en une lecture. Celui du DESTINATAIRE est recopié dans le message :
    // la conversation doit rester nommée chez l'expéditeur même le jour où ils ne se
    // suivent plus — la liste d'amis, elle, ne le connaîtra plus.
    const { data: noms, error: eNoms } = await admin.from("profiles").select("id, full_name").in("id", [user.id, destinataire]);
    // Sans les noms, « Un athlète » et un destinataire vide seraient FIGÉS dans le message
    // pour toujours : on n'écrit pas un nom inventé, on attend que la base réponde.
    if (eNoms) return echec("Envoi momentanément impossible, réessaie dans un instant.", "panne", 503);
    const nomDe = (id: string) => String(noms?.find((p) => p.id === id)?.full_name ?? "").trim();
    const expediteur = nomDe(user.id) || "Un athlète";
    const contenu = {
      from: "athlete", from_id: user.id, from_name: expediteur, to_id: destinataire, to_name: nomDe(destinataire),
      subject: b.subject, body: b.body,
      attachments: atts, ts: new Date().toISOString(),
    };
    // Deux lignes : celle du destinataire alimente sa boîte de réception, celle de
    // l'expéditeur son dossier « Envoyés ». Une seule ligne obligerait chaque lecture à
    // interroger les deux sens, et le dossier « Envoyés » resterait vide.
    const { data: lignes, error: eEnvoi } = await admin.from("notifications").insert([
      { user_id: destinataire, type: "athlete_message",
        title: `${expediteur} — ${(b.subject?.trim() || "Message").slice(0, 60)}`,
        body: (b.body || `📎 ${atts.length} pièce(s) jointe(s)`).slice(0, 200), data: contenu },
      { user_id: user.id, type: "athlete_message_sent",
        title: (b.subject?.trim() || "Message").slice(0, 80),
        body: (b.body || `📎 ${atts.length} pièce(s) jointe(s)`).slice(0, 200), data: contenu },
    ]).select("id, type");
    // ⚠️ L'ÉCHEC D'ÉCRITURE ÉTAIT MUET CÔTÉ ÉDITEUR, ET BAVARD CÔTÉ COUREUR (16/12/2026) : le
    // message brut de la base partait à l'écran, et rien n'arrivait dans /admin › Bugs.
    if (eEnvoi) {
      await journaliserEchec(admin, { source: "messages", userId: user.id, url: "/api/messages", message: `envoi à un athlète : ${causeStable(eEnvoi)}` });
      return echec("Envoi momentanément impossible, réessaie dans un instant.", "panne", 500);
    }
    // ⚠️ L'IDENTIFIANT DE LA COPIE DE L'EXPÉDITEUR EST RENVOYÉ. Sans lui, l'écran rangeait
    // le message sous un identifiant provisoire : le supprimer aussitôt appelait DELETE
    // sur un identifiant que la base ne connaît pas — refusé, et le message revenait au
    // rechargement.
    const envoye = (lignes ?? []).find((l) => l.type === "athlete_message_sent");
    return NextResponse.json({ ok: true, a: destinataire, id: envoye?.id });
  }

  // ⚠️ LA CADENCE VAUT AUSSI POUR LE COACH (16/12/2026) : chaque message au coach envoie un
  // e-mail. Sans limite, un script (ou un bouton maintenu) remplissait sa boîte et vidait le
  // quota d'e-mails de Pacevo — les liens de connexion des autres coureurs ne partaient plus.
  const { data: recentsCoach, error: eCadenceCoach } = await admin.from("notifications").select("created_at")
    .eq("user_id", user.id).eq("type", "client_message")
    .gte("created_at", new Date(Date.now() - CADENCE_FENETRE_MS).toISOString()).limit(CADENCE_MAX);
  if (eCadenceCoach) console.error("[messages] cadence (coach) illisible :", eCadenceCoach.message);
  else if (cadenceDepassee((recentsCoach ?? []).map((r) => r.created_at))) {
    return echec("Tu envoies beaucoup de messages d'un coup : patiente une minute.", "cadence", 429);
  }

  const { data: ins, error } = await admin.from("notifications").insert({
    user_id: user.id, type: "client_message",
    title: (b.subject?.trim() || "Message").slice(0, 80),
    body: (b.body || (atts.length ? `📎 ${atts.length} pièce(s) jointe(s)` : "")).slice(0, 200),
    data: { from: "client", subject: b.subject, body: b.body, attachments: atts, ts: new Date().toISOString() },
  }).select("id").single();
  if (error) {
    await journaliserEchec(admin, { source: "messages", userId: user.id, url: "/api/messages", message: `envoi au coach : ${causeStable(error)}` });
    return echec("Envoi momentanément impossible, réessaie dans un instant.", "panne", 500);
  }

  // ── CHAQUE MESSAGE AU COACH ARRIVE AUSSI DANS SA BOÎTE MAIL ─────────────────
  //
  // L'écran le promet à l'athlète (« tes messages arrivent aussi directement dans la
  // boîte mail de ton coach ») : cette promesse doit tenir pour TOUS les messages.
  //
  // ⚠️ RELU LE 30/09/2026, TROIS FUITES SILENCIEUSES :
  //  · l'envoi était conditionné à `RESEND_API_KEY` — une clé absente sautait l'e-mail
  //    SANS TRACE, alors que la porte unique (`envoyerEmail`) sait justement journaliser
  //    « clé absente » dans `error_logs`. On la laisse faire : l'éditeur le verra dans
  //    /admin au lieu de croire que personne ne lui écrit ;
  //  · l'adresse de réponse venait du seul profil — un profil illisible, et le coach
  //    recevait un e-mail auquel il ne pouvait pas répondre depuis Outlook. L'adresse de
  //    CONNEXION (`user.email`) fait foi, le profil n'en est qu'une copie ;
  //  · le nom de l'athlète partait dans le HTML sans échappement.
  //
  // Seul cas où rien ne part : aucun destinataire exploitable. `emailEditeur()` l'a déjà
  // signalé — écrire au mauvais ne se rattrape pas, ne pas écrire se voit et se répare.
  //
  // ⚠️ `await` INDISPENSABLE : sur Vercel, ce qui n'est pas attendu avant la réponse est
  // coupé avec la fonction. Et pas de `try/catch` : ni Supabase ni `envoyerEmail` ne
  // lèvent, ils RENDENT leurs erreurs — un `catch` ici n'attraperait rien.
  const COACH_EMAIL = emailEditeur();
  if (COACH_EMAIL) {
    const { data: prof, error: eProf } = await admin.from("profiles").select("full_name, email").eq("id", user.id).single();
    if (eProf) console.error("[messages] profil illisible pour l'e-mail au coach :", eProf.message);
    const emailAthlete = String(user.email || prof?.email || "").trim();
    const name = String(prof?.full_name ?? "").trim() || emailAthlete || "Un client";
    const texte = String(b.body ?? "").trim();
    const objet = String(b.subject ?? "").trim() || extrait(texte) || "pièce jointe";
    const link = `${APP_URL}/admin/messages?client=${user.id}`;
    // Les pièces jointes sont CLIQUABLES : le coach les ouvre depuis Outlook, sans
    // passer par l'application. Seules les adresses web sont reprises en lien.
    // Le lien mène à l'APPLICATION (/api/messages/piece), qui ne sert le fichier qu'au
    // coach connecté : un e-mail transféré ou lu par un tiers n'ouvre rien.
    const liens = atts
      .map((a) => `<a href="${esc(`${APP_URL}${a.url}`)}" style="color:#047857">${esc(a.name)}</a>`).join("<br>");
    const attLine = atts.length ? `<p style="color:#666;font-size:13px">📎 ${atts.length} pièce(s) jointe(s)${liens ? `<br>${liens}` : ""}</p>` : "";
    const repondre = emailAthlete
      ? `<p style="color:#999;font-size:12px;margin-top:18px">Répondre à cet e-mail écrit directement à ${esc(emailAthlete)} — hors de l'application. Le bouton, lui, répond dans la messagerie Pacevo.</p>`
      : `<p style="color:#999;font-size:12px;margin-top:18px">Ce bouton ouvre directement la conversation dans ton espace coach.</p>`;
    await envoyerEmail("messages", {
      to: [COACH_EMAIL], reply_to: emailAthlete || undefined,
      subject: `📩 ${name} t'a écrit : ${objet}`,
      html: `<div style="font-family:system-ui,-apple-system,sans-serif;max-width:540px;color:#18181b"><p style="font-size:15px"><b>${esc(name)}</b> t'a envoyé un message via Pacevo :</p><blockquote style="border-left:3px solid #10b981;margin:14px 0;padding:8px 16px;color:#333;background:#f6fdf9;border-radius:0 8px 8px 0;white-space:pre-wrap">${esc(texte) || "(pièce jointe)"}</blockquote>${attLine}<p style="margin-top:20px"><a href="${link}" style="background:#059669;color:#fff;text-decoration:none;padding:12px 22px;border-radius:10px;font-weight:600;display:inline-block">Répondre à ${esc(name)} →</a></p>${repondre}</div>`,
    }, { userId: user.id, url: "/api/messages" });
  }
  return NextResponse.json({ ok: true, id: ins?.id });
}

// DELETE ?id= → mise à la corbeille (soft-delete).
export async function DELETE(req: Request) {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const id = new URL(req.url).searchParams.get("id");
  // Un message encore provisoire à l'écran (`tmp-…`) n'existe pas en base : 404 net.
  if (!id) return echec("id requis", "invalide", 400);
  const admin = createAdminClient();
  // ⚠️ LES QUATRE TYPES (30/09/2026). Seuls les messages avec le coach étaient acceptés :
  // supprimer un message échangé avec un AMI répondait 404, l'écran l'effaçait quand
  // même, et il revenait au rechargement. Chacun ne supprime que SA copie (filtre
  // `user_id`) — l'autre athlète garde la sienne, comme dans toute messagerie privée.
  const { data: row, error: eLu } = await admin.from("notifications").select("data").eq("id", id).eq("user_id", user.id)
    .in("type", [...TYPES_MESSAGES]).maybeSingle();
  // Une panne de lecture n'est pas « introuvable » (16/12/2026) : 503, réessayable.
  if (eLu) return echec("Suppression momentanément impossible", "panne", 503);
  // ⚠️ LE PENDANT DU DÉFAUT DÉJÀ CORRIGÉ SUR LA RESTAURATION. Là, une restauration qui
  // n'avait rien restauré répondait « c'est fait » ; ici, une suppression qui n'a rien
  // supprimé faisait de même — le message disparaissait de l'écran et revenait au
  // rechargement. Et l'athlète le supprimait peut-être pour de bonnes raisons.
  if (!row) return echec("Message introuvable", "introuvable", 404);
  const { error } = await admin.from("notifications")
    .update({ data: { ...(row.data as object), deleted: true } }).eq("id", id).eq("user_id", user.id);
  if (error) {
    await journaliserEchec(admin, { source: "messages", userId: user.id, url: "/api/messages", message: `suppression : ${causeStable(error)}` });
    return echec("Suppression impossible", "panne", 500);
  }
  return NextResponse.json({ ok: true });
}
