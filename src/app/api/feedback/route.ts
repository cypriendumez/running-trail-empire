export const dynamic = "force-dynamic";
import { NextResponse, after } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { emailEditeur } from "@/lib/admin/acces";
import { createAdminClient } from "@/lib/supabase/admin";
import { coquilleEmail, ech } from "@/lib/newsletter/gabarit";
import { envoyerEmail } from "@/lib/email/envoyer";
import { prevenirUsure } from "@/lib/notify/usureChaussures";
import { kmApres } from "@/lib/dashboard/ressenti";
import { douleursDeclarees } from "@/lib/coach/painZonesI18n";
import { journaliserEchec, causeStable } from "@/lib/journal/echecServeur";
import { autoCoachForUser } from "@/lib/ai/autoCoach";

// POST /api/feedback {workout_id?, date, title, rpe (0-10), pain: string[], note, chaussure_id?}
// → enregistre le ressenti post-séance (lu par le coach, informe la perso IA), rattaché à
//   la SÉANCE (son identifiant) ; ajoute, si une paire est cochée, la distance au Garage.
export async function POST(req: Request) {
  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { workout_id, date, title, rpe, pain, note, chaussure_id } = await req.json() as {
    workout_id?: string; date?: string; title?: string; rpe?: number; pain?: string[]; note?: string; chaussure_id?: string | null;
  };
  if (date == null || rpe == null) return NextResponse.json({ error: "date et rpe requis" }, { status: 400 });

  const admin = createAdminClient();
  // La SÉANCE, relue chez nous et filtrée par propriétaire : sa distance ne vient jamais du
  // navigateur (on n'ajouterait pas 500 km à une paire sur la foi d'une requête).
  let seance: { id: string; distance_km: number | null } | null = null;
  if (typeof workout_id === "string" && workout_id) {
    const { data: w, error: ew } = await admin.from("workouts").select("id, distance_km").eq("id", workout_id).eq("user_id", user.id).maybeSingle();
    // ⚠️ JAMAIS `error.message` À L'ÉCRAN (16/12/2026) : le texte de Postgres part dans error_logs.
    if (ew) {
      await journaliserEchec(admin, { source: "feedback", userId: user.id, url: "/api/feedback", message: `Séance du ressenti illisible : ${causeStable(ew)}` });
      return NextResponse.json({ error: "Ressenti non enregistré. Réessaie dans un instant.", code: "enregistrement" }, { status: 500 });
    }
    seance = (w as { id: string; distance_km: number | null } | null) ?? null;
    // Déjà renseignée (double clic, deux onglets) : on ne l'enregistre pas deux fois — et
    // surtout on n'ajoute pas deux fois ses kilomètres à la paire.
    if (seance) {
      const { data: deja, error: ed } = await admin.from("notifications").select("id").eq("user_id", user.id)
        .eq("type", "session_feedback").eq("data->>workout_id", seance.id).limit(1);
      if (ed) {
        await journaliserEchec(admin, { source: "feedback", userId: user.id, url: "/api/feedback", message: `Ressenti déjà donné ? Lecture impossible : ${causeStable(ed)}` });
        return NextResponse.json({ error: "Ressenti non enregistré. Réessaie dans un instant.", code: "enregistrement" }, { status: 500 });
      }
      if (deja?.length) return NextResponse.json({ ok: true, deja: true });
    }
  }

  const { error } = await admin.from("notifications").insert({
    user_id: user.id,
    type: "session_feedback",
    title: "Ressenti séance",
    body: `RPE ${Math.round(Number(rpe))}/10`,
    data: {
      date: String(date).slice(0, 10),
      title: String(title ?? "").slice(0, 80),
      rpe: Math.max(0, Math.min(10, Math.round(Number(rpe)))),
      pain: Array.isArray(pain) ? pain.slice(0, 4).map((p) => String(p).slice(0, 24)) : [],
      note: String(note ?? "").slice(0, 500),
      ...(seance ? { workout_id: seance.id } : {}),
      ...(seance && typeof chaussure_id === "string" && chaussure_id ? { chaussure_id } : {}),
      ts: new Date().toISOString(),
    },
  });
  if (error) {
    await journaliserEchec(admin, { source: "feedback", userId: user.id, url: "/api/feedback", message: `Ressenti non enregistré : ${causeStable(error)}` });
    return NextResponse.json({ error: "Ressenti non enregistré. Réessaie dans un instant.", code: "enregistrement" }, { status: 500 });
  }

  // ── CHAUSSURES ─────────────────────────────────────────────────────────────
  // ⚠️ `shoes.current_km` n'avait AUCUN écrivain : la jauge d'usure ne pouvait rien dire.
  // La paire cochée reçoit la distance de la séance — la paire DE CET ATHLÈTE, active.
  // Un échec ici ne perd pas le ressenti (déjà enregistré) : on le dit, sans échouer.
  let chaussure: { id: string; km: number } | null = null, chaussureErreur = false;
  const km = Number(seance?.distance_km);
  const paireCochee = typeof chaussure_id === "string" && chaussure_id !== "";
  // ⚠️ UNE PAIRE COCHÉE QUI NE REÇOIT RIEN SE DIT (08/11/2026). Séance introuvable, ou sans
  // distance mesurée : le toast annonçait le succès et la jauge d'usure ne bougeait pas.
  if (paireCochee && !(seance && Number.isFinite(km) && km > 0)) chaussureErreur = true;
  if (seance && paireCochee && Number.isFinite(km) && km > 0) {
    const { data: c, error: ec } = await admin.from("shoes").select("id, current_km").eq("id", chaussure_id).eq("user_id", user.id).eq("is_active", true).maybeSingle();
    if (ec || !c) chaussureErreur = true;
    else {
      const nouveau = kmApres((c as { current_km: number | null }).current_km, km);
      const { error: eu } = await admin.from("shoes").update({ current_km: nouveau }).eq("id", chaussure_id).eq("user_id", user.id);
      if (eu) chaussureErreur = true; else chaussure = { id: chaussure_id, km: nouveau };
    }
    if (chaussureErreur) {
      console.error("[feedback] kilométrage de la paire non mis à jour", chaussure_id);
      await journaliserEchec(admin, { source: "chaussures", userId: user.id, url: "/api/feedback", message: `Kilométrage de la paire non mis à jour : ${ec ? `lecture ${ec.code ?? "?"} ${ec.message}` : !c ? "paire introuvable ou inactive" : "écriture refusée"}` });
    }
    // 80 % puis 100 % de sa durée de vie : un e-mail à chaque seuil, une seule fois. Après la
    // réponse : ni le coureur, ni la replanification sur douleur n'attendent Resend.
    if (chaussure) {
      const usure = { userId: user.id, chaussureId: chaussure.id, url: "/api/feedback" };
      after(() => prevenirUsure(admin, usure));
    }
  }

  // ── ALERTE AU COACH ────────────────────────────────────────────────────────
  // Elle partait en TEXTE BRUT, sans logo ni mise en forme : une ligne de puces au
  // milieu d'une boîte de réception. Or ce message a une fonction précise — il doit se
  // TRIER D'UN COUP D'ŒIL. Un coach ne lit pas ses alertes, il les balaie : ce qui
  // compte, c'est de distinguer en une seconde « séance normale » de « douleur signalée
  // à 9/10 ». D'où un bandeau dont la couleur porte le verdict, avant même le texte.
  //
  // ⚠️ Le seuil est posé ici, une seule fois : RPE ≥ 8 OU une douleur. En dessous, le
  // message reste sobre — un bandeau rouge permanent ne veut plus rien dire.
  const RESEND_API_KEY = process.env.RESEND_API_KEY;
  const COACH_EMAIL = emailEditeur();
  const BASE = process.env.NEXT_PUBLIC_APP_URL || "https://pacevo.fr";
  // Sans destinataire exploitable, on n'envoie PAS plutôt que d'écrire au mauvais.
  if (RESEND_API_KEY && COACH_EMAIL) {
    try {
      const { data: prof } = await admin.from("profiles").select("full_name, email").eq("id", user.id).single();
      const name = (prof?.full_name as string) || (prof?.email as string) || "Un client";
      const r = Math.round(Number(rpe));
      const douleurs = douleursDeclarees(pain);
      const painTxt = douleurs.length ? douleurs.join(", ") : "aucune douleur signalée";
      const alerte = r >= 8 || douleurs.length > 0;
      const dateFr = new Date(String(date).slice(0, 10) + "T00:00:00").toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });

      const teinte = alerte
        ? { fond: "#fef2f2", bord: "#fecaca", texte: "#991b1b", pastille: "#dc2626" }
        : { fond: "#f0fdf4", bord: "#bbf7d0", texte: "#166534", pastille: "#16a34a" };

      const bloc = (etiquette: string, valeur: string, fort = false) => `
        <td style="padding:14px 16px;background:#fafafa;border:1px solid #f4f4f5;border-radius:12px;vertical-align:top">
          <div style="font-size:11px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#a1a1aa">${ech(etiquette)}</div>
          <div style="margin-top:6px;font-size:${fort ? "22px" : "15px"};font-weight:${fort ? "800" : "600"};color:#18181b;line-height:1.35">${ech(valeur)}</div>
        </td>`;

      const corps = `
      <div style="display:inline-block;padding:5px 12px;border-radius:999px;background:${teinte.fond};border:1px solid ${teinte.bord};font-size:12px;font-weight:700;color:${teinte.texte}">
        <span style="display:inline-block;width:7px;height:7px;border-radius:999px;background:${teinte.pastille};margin-right:6px"></span>${alerte ? "À REGARDER" : "RAS"}
      </div>

      <h1 style="margin:14px 0 4px;font-size:22px;line-height:1.3;color:#18181b;font-weight:800">${ech(name)}</h1>
      <p style="margin:0 0 20px;font-size:14px;color:#71717a">${ech(title ? String(title) : "Séance")} · ${ech(dateFr)}</p>

      <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border-collapse:separate;border-spacing:8px 0">
        <tr>${bloc("Ressenti d'effort", `${r}/10`, true)}${bloc("Douleurs", painTxt)}</tr>
      </table>

      ${note ? `<div style="margin-top:16px;padding:14px 16px;border-left:3px solid #e4e4e7;background:#fafafa;border-radius:0 10px 10px 0">
        <div style="font-size:11px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#a1a1aa">Son mot</div>
        <p style="margin:6px 0 0;font-size:15px;line-height:1.65;color:#3f3f46;white-space:pre-line">${ech(String(note))}</p>
      </div>` : ""}

      <div style="margin-top:24px">
        <a href="${ech(BASE)}/admin" style="display:inline-block;background:#18181b;color:#ffffff;text-decoration:none;font-size:14px;font-weight:700;padding:12px 22px;border-radius:999px">Ouvrir l'espace coach</a>
      </div>`;

      const pied = `<p style="margin:0">Tu reçois ce message parce que ${ech(name)} vient d'enregistrer un ressenti dans Pacevo.<br>Réponds à cet e-mail pour lui écrire directement.</p>`;

      await envoyerEmail("ressenti", {
          to: [COACH_EMAIL],
          reply_to: (prof?.email as string) || undefined,
          // ⚠️ OBJET NEUTRE (17/12/2026) : l'objet s'affiche sur l'écran verrouillé, dans les
          // notifications et les listes de messages. Il portait le nom (ou l'ADRESSE) du coureur,
          // son RPE et « douleur » : une donnée de santé nominative lisible sans ouvrir le
          // message. Le détail est dans le corps, et seulement là. Le VERDICT reste en tête (le
          // coach trie ses alertes d'un coup d'œil), mais anonyme : « À regarder » ou « RAS ».
          subject: `${alerte ? "À regarder" : "RAS"} · nouveau ressenti de séance`,
          text: `${name} vient de noter sa séance${title ? ` « ${title}` + " »" : ""} :\n\n• Ressenti d'effort : ${r}/10\n• Douleurs : ${painTxt}\n${note ? `• Note : « ${note} »\n` : ""}\n→ ${BASE}/admin`,
          html: coquilleEmail({ base: BASE, corps, pied }),
        }, { userId: user.id, url: "/api/feedback" });
    } catch { /* e-mail best-effort, le ressenti est déjà enregistré ; l'échec d'envoi est journalisé */ }
  }

  // ── LE PLAN TIENT COMPTE DE LA DOULEUR TOUT DE SUITE ─────────────────────────────
  // ⚠️ Cas réel, 09/11/2026 : séance synchronisée à 22 h 28 (plan recalculé), douleur
  // cochée à 22 h 31 — le plan affiché et envoyé à la montre l'ignorait jusqu'au cron de nuit.
  // Une douleur cochée, ou un « Aucune douleur » (qui en éteint d'anciennes), replanifie
  // maintenant. Même chemin que /api/health/douleur ; le cron rattrape un échec.
  const cochees = Array.isArray(pain) ? pain.map(String) : [];
  if (cochees.some((p) => p.trim())) {
    // Un échec part dans `error_logs` (le ressenti, lui, est déjà enregistré).
    const { data: creds, error: eCreds } = await admin.from("profiles")
      .select("intervals_athlete_id, intervals_api_key").eq("id", user.id).maybeSingle();
    if (eCreds) {
      await journaliserEchec(admin, { source: "feedback", userId: user.id, url: "/api/feedback", message: `Replanification non lancée, identifiants illisibles : ${eCreds.code ?? "?"} ${eCreds.message}` });
    } else {
      await autoCoachForUser(admin, {
        userId: user.id,
        athleteId: (creds?.intervals_athlete_id as string | null) ?? null,
        apiKey: (creds?.intervals_api_key as string | null) ?? null,
        notify: false,
      }).catch((e) => journaliserEchec(admin, { source: "feedback", userId: user.id, url: "/api/feedback", message: `Replanification en échec après un ressenti : ${e instanceof Error ? e.message : String(e)}` }));
    }
  }

  return NextResponse.json({ ok: true, chaussure, chaussureErreur });
}
