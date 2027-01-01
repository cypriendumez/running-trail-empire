/**
 * L'USURE D'UNE PAIRE : deux e-mails, à 80 % puis à 100 % de sa durée de vie, et jamais plus.
 *
 * Demandé par Cyprien le 27/12/2026. Les règles, dans l'ordre où elles s'appliquent :
 *   1. CONSENTEMENT : rien ne part si `profiles.notif_coach` est faux (faux par défaut),
 *      la même règle que les autres e-mails au coureur.
 *   2. RIEN D'INVENTÉ : sans kilométrage ou sans durée de vie au Garage, aucun message. Le texte
 *      cite les deux chiffres du Garage et ne parle ni de blessure ni de danger.
 *   3. DEUX MESSAGES PAR PAIRE, AU PLUS. Une paire qui passe d'un coup au-delà de 100 % ne reçoit
 *      que le second. Corriger le compteur à la baisse ne relance rien.
 *   4. L'envoi est réservé AVANT de partir, sous un identifiant déduit de la paire et du seuil :
 *      deux onglets simultanés visent la même ligne, la base refuse la seconde. La réservation
 *      n'est retirée que si Resend a clairement REFUSÉ ; sans réponse, le message est peut-être
 *      parti, et mieux vaut un e-mail perdu qu'un e-mail en double.
 *   5. L'ADRESSE VIENT DU COMPTE (Auth), pas de `profiles.email`, que le coureur peut réécrire
 *      depuis son navigateur : le nom de la paire est libre, on n'écrit donc qu'à une adresse vérifiée.
 */
import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Lang } from "@/lib/i18n/translations";
import { coquille, bouton, esc } from "@/lib/notify/gabarit";
import { envoyerEmail } from "@/lib/email/envoyer";
import { causeStable, journaliserEchec } from "@/lib/journal/echecServeur";

export const TYPE_USURE = "usure_chaussures_envoye";
export type Seuil = 80 | 100;

/** Au-delà de 1,5 fois la durée de vie, le chiffre est plus sûrement une faute de frappe (« 6500 »
 *  pour « 650 ») : se taire, sinon les deux messages de la paire seraient brûlés pour rien. */
const DEMESURE = 1.5;

/** L'identifiant de la ligne se déduit de la paire et du seuil : la clé primaire refuse un doublon. */
export function idReservation(chaussureId: string, seuil: Seuil): string {
  const h = createHash("sha256").update(`${TYPE_USURE}:${chaussureId}:${seuil}`).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

/** Le nom de la paire, saisi librement : une ligne, 60 caractères, et rien qu'une messagerie rendrait cliquable. */
export function nomPropre(marque: unknown, modele: unknown): string {
  return `${marque ?? ""} ${modele ?? ""}`.replace(/[\p{C}\s]+/gu, " ").replace(/:\/\/|@/g, " ")
    .replace(/\.(?=\p{L})/gu, " ").replace(/ +/g, " ").trim().slice(0, 60).trim();
}

/** Le message à envoyer maintenant pour cette paire, ou `null`. */
export function seuilAEnvoyer(km: unknown, maxKm: unknown, dejaEnvoyes: readonly number[]): Seuil | null {
  const k = Number(km), m = Number(maxKm);
  if (!Number.isFinite(k) || !Number.isFinite(m) || k <= 0 || m <= 0 || k > m * DEMESURE) return null;
  if (dejaEnvoyes.includes(100)) return null;
  if (k >= m) return 100;
  return k * 100 >= m * 80 && !dejaEnvoyes.includes(80) ? 80 : null;
}

type Dict = {
  sujet80: (n: string, km: string) => string; titre80: (n: string) => string;
  corps80: (km: string, max: string, reste: string) => string; conseil80: string;
  sujet100: (n: string, max: string) => string; titre100: (n: string) => string;
  corps100: (km: string, max: string) => string; conseil100: string; suite100: string;
  cta: string; footer: string; manage: string;
};

const T: Record<Lang, Dict> = {
  fr: {
    sujet80: (n, km) => `Tes ${n} ont ${km} km`,
    titre80: (n) => `Pense à la relève de tes ${n}`,
    corps80: (km, max, reste) => `Elles ont ${km} km au compteur, pour une durée de vie de ${max} km dans ton Garage. Il leur reste environ ${reste} km.`,
    conseil80: "C'est le moment de choisir la paire suivante. L'idéal est de la porter d'abord sur quelques sorties courtes, en alternance avec celle-ci, plutôt que de changer d'un coup.",
    sujet100: (n, max) => `Tes ${n} ont atteint ${max} km`,
    titre100: (n) => `Tes ${n} ont fait leur temps`,
    corps100: (km, max) => `Elles ont ${km} km au compteur, pour une durée de vie de ${max} km dans ton Garage.`,
    conseil100: "Ce chiffre est un repère. Regarde aussi la semelle : si elle est lisse ou tassée, garde cette paire pour marcher et cours avec une autre.",
    suite100: "Quand tu en changes, retire-la de ton Garage et ajoute la nouvelle. C'est notre dernier message au sujet de cette paire.",
    cta: "Ouvrir mon Garage",
    footer: "Tu reçois cet e-mail parce que les notifications du coach sont activées.", manage: "Gérer mes notifications",
  },
  en: {
    sujet80: (n, km) => `Your ${n} have done ${km} km`,
    titre80: (n) => `Time to think about replacing your ${n}`,
    corps80: (km, max, reste) => `They have ${km} km on them, out of the ${max} km lifespan set in your Garage. That leaves about ${reste} km.`,
    conseil80: "Now is a good time to choose the next pair. Ideally, wear it on a few short runs first, alternating with this one, rather than switching all at once.",
    sujet100: (n, max) => `Your ${n} have reached ${max} km`,
    titre100: (n) => `Your ${n} have had a good run`,
    corps100: (km, max) => `They have ${km} km on them, for a lifespan of ${max} km set in your Garage.`,
    conseil100: "That figure is a guide. Check the sole too: if it is smooth or packed down, keep this pair for walking and run in another.",
    suite100: "When you change, remove this pair from your Garage and add the new one. This is our last message about these shoes.",
    cta: "Open my Garage",
    footer: "You receive this email because coach notifications are on.", manage: "Manage my notifications",
  },
  de: {
    sujet80: (n, km) => `Mit deinen ${n} bist du ${km} km gelaufen`,
    titre80: (n) => `Denk an Ersatz für deine ${n}`,
    corps80: (km, max, reste) => `Sie haben ${km} km hinter sich, bei einer Lebensdauer von ${max} km in deiner Garage. Es bleiben etwa ${reste} km.`,
    conseil80: "Jetzt ist ein guter Zeitpunkt, das nächste Paar auszusuchen. Trag es am besten zuerst bei ein paar kurzen Läufen, im Wechsel mit diesem, statt auf einmal umzusteigen.",
    sujet100: (n, max) => `Deine ${n} haben ${max} km erreicht`,
    titre100: (n) => `Deine ${n} haben ausgedient`,
    corps100: (km, max) => `Sie haben ${km} km hinter sich, bei einer Lebensdauer von ${max} km in deiner Garage.`,
    conseil100: "Diese Zahl ist ein Richtwert. Schau dir auch die Sohle an: Ist sie glatt oder durchgetreten, nimm dieses Paar zum Gehen und lauf mit einem anderen.",
    suite100: "Wenn du wechselst, entferne es aus deiner Garage und füge das neue hinzu. Das ist unsere letzte Nachricht zu diesem Paar.",
    cta: "Meine Garage öffnen",
    footer: "Du erhältst diese E-Mail, weil die Coach-Benachrichtigungen aktiviert sind.", manage: "Benachrichtigungen verwalten",
  },
  es: {
    sujet80: (n, km) => `Tus ${n} llevan ${km} km`,
    titre80: (n) => `Ve pensando en el relevo de tus ${n}`,
    corps80: (km, max, reste) => `Llevan ${km} km, para una vida útil de ${max} km en tu Garaje. Les quedan unos ${reste} km.`,
    conseil80: "Es buen momento para elegir el siguiente par. Lo ideal es usarlo primero en algunas salidas cortas, alternándolo con este, en lugar de cambiar de golpe.",
    sujet100: (n, max) => `Tus ${n} han llegado a ${max} km`,
    titre100: (n) => `Tus ${n} ya han cumplido`,
    corps100: (km, max) => `Llevan ${km} km, para una vida útil de ${max} km en tu Garaje.`,
    conseil100: "Esa cifra es una referencia. Mira también la suela: si está lisa o aplastada, guarda este par para caminar y corre con otro.",
    suite100: "Cuando cambies, quítalo de tu Garaje y añade el nuevo. Este es nuestro último mensaje sobre este par.",
    cta: "Abrir mi Garaje",
    footer: "Recibes este correo porque las notificaciones del coach están activadas.", manage: "Gestionar mis notificaciones",
  },
  pt: {
    sujet80: (n, km) => `Os teus ${n} já têm ${km} km`,
    titre80: (n) => `Pensa em substituir os teus ${n}`,
    corps80: (km, max, reste) => `Têm ${km} km, para uma vida útil de ${max} km na tua Garagem. Restam cerca de ${reste} km.`,
    conseil80: "É boa altura para escolher o próximo par. O ideal é usá-lo primeiro em algumas saídas curtas, alternando com este, em vez de mudar de uma só vez.",
    sujet100: (n, max) => `Os teus ${n} chegaram aos ${max} km`,
    titre100: (n) => `Os teus ${n} já cumpriram`,
    corps100: (km, max) => `Têm ${km} km, para uma vida útil de ${max} km na tua Garagem.`,
    conseil100: "Este número é uma referência. Olha também para a sola: se estiver lisa ou achatada, guarda este par para caminhar e corre com outro.",
    suite100: "Quando mudares, retira-o da tua Garagem e adiciona o novo. Esta é a nossa última mensagem sobre este par.",
    cta: "Abrir a minha Garagem",
    footer: "Recebes este email porque as notificações do coach estão ativadas.", manage: "Gerir as minhas notificações",
  },
};

export function construireEmailUsure(i: { lang: Lang; nom: string; km: number; maxKm: number; seuil: Seuil; appUrl: string }) {
  const t = T[i.lang] ?? T.fr;
  // Arrondi vers le bas : 799,6 km sur 800 ne doit pas s'écrire « 800 km, il reste 0 km ».
  const km = Math.floor(i.km), pct = Math.floor((i.km / i.maxKm) * 100);
  const fin = i.seuil === 100;
  const sujet = fin ? t.sujet100(i.nom, String(i.maxKm)) : t.sujet80(i.nom, String(km));
  const titre = fin ? t.titre100(i.nom) : t.titre80(i.nom);
  const corps = fin ? t.corps100(String(km), String(i.maxKm)) : t.corps80(String(km), String(i.maxKm), String(i.maxKm - km));
  const suite = fin ? [t.conseil100, t.suite100] : [t.conseil80];
  const lien = `${i.appUrl}/dashboard/profile?onglet=garage`;
  const large = Math.min(100, pct), teinte = fin ? "#dc2626" : "#f97316";
  const p = (x: string) => `<p style="margin:14px 0 0;font-size:15px;line-height:1.65;color:#475569">${esc(x)}</p>`;
  const barre = `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin:20px 0 6px"><tr>
        <td width="${large}%" height="10" bgcolor="${teinte}" style="height:10px;line-height:10px;font-size:0;background:${teinte};border-radius:5px">&nbsp;</td>
        ${large < 100 ? `<td height="10" bgcolor="#e2e8f0" style="height:10px;line-height:10px;font-size:0;background:#e2e8f0;border-radius:5px">&nbsp;</td>` : ""}
      </tr></table>
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%"><tr>
        <td style="font-size:13px;font-weight:700;color:#0f172a">${km} km</td>
        <td align="right" style="font-size:13px;color:#64748b">${pct}&nbsp;%</td>
      </tr></table>`;
  const contenu = `<h1 style="margin:0;font-size:22px;line-height:1.3;color:#0f172a;font-weight:800">${esc(titre)}</h1>
      ${barre}
      ${p(corps)}
      ${suite.map(p).join("\n      ")}
      ${bouton(lien, t.cta)}`;
  return {
    subject: sujet,
    text: [titre, corps, ...suite, `${t.cta} : ${lien}`, t.footer].join("\n\n"),
    html: coquille({ lang: i.lang, sujet, apercu: corps, contenu, appUrl: i.appUrl, piedTexte: t.footer, piedLien: t.manage }),
  };
}

/**
 * Prévient le coureur si sa paire vient de franchir un seuil. À appeler après toute écriture de
 * `shoes.current_km`. Ne lève jamais : un e-mail raté n'annule ni un ressenti ni une saisie.
 */
export async function prevenirUsure(admin: SupabaseClient, o: { userId: string; chaussureId: string; url: string }): Promise<{ sent: boolean; skipped?: string }> {
  const panne = async (motif: string) => {
    await journaliserEchec(admin, { source: "usure-chaussures", userId: o.userId, url: o.url, message: `E-mail d'usure : ${motif}` });
    return { sent: false, skipped: motif };
  };
  try {
    const { data: prof, error: ep } = await admin.from("profiles").select("preferred_language, notif_coach").eq("id", o.userId).maybeSingle();
    if (ep) return await panne(`profil illisible : ${causeStable(ep)}`);
    const p = prof as { preferred_language?: string | null; notif_coach?: boolean | null } | null;
    if (!p?.notif_coach) return { sent: false, skipped: "notifications du coach désactivées" };

    // La paire de CE coureur, relue en base : aucun chiffre ne vient du navigateur.
    const { data: paire, error: ec } = await admin.from("shoes").select("brand, model, current_km, max_km")
      .eq("id", o.chaussureId).eq("user_id", o.userId).eq("is_active", true).maybeSingle();
    if (ec) return await panne(`paire illisible : ${causeStable(ec)}`);
    const c = paire as { brand: string | null; model: string | null; current_km: number | null; max_km: number | null } | null;
    if (!c) return { sent: false, skipped: "paire introuvable ou retirée" };

    const { data: envois, error: ee } = await admin.from("notifications").select("data")
      .eq("user_id", o.userId).eq("type", TYPE_USURE).eq("data->>chaussure_id", o.chaussureId);
    if (ee) return await panne(`envois illisibles : ${causeStable(ee)}`);
    const deja = ((envois ?? []) as { data: { seuil?: number } | null }[]).map((e) => Number(e.data?.seuil));
    const seuil = seuilAEnvoyer(c.current_km, c.max_km, deja);
    if (!seuil) return { sent: false, skipped: "aucun seuil à annoncer" };

    const { data: compte, error: ea } = await admin.auth.admin.getUserById(o.userId);
    if (ea) return await panne(`compte illisible : ${causeStable(ea)}`);
    const adresse = compte?.user?.email;
    if (!adresse) return { sent: false, skipped: "aucune adresse e-mail au compte" };

    const nom = nomPropre(c.brand, c.model);
    if (!nom) return { sent: false, skipped: "paire sans nom" };
    const id = idReservation(o.chaussureId, seuil);
    const { error: er } = await admin.from("notifications").insert({
      id, user_id: o.userId, type: TYPE_USURE, title: `Usure ${seuil} %`, body: nom, read: true,
      data: { chaussure_id: o.chaussureId, seuil, km: Number(c.current_km), ts: new Date().toISOString() },
    });
    if (er?.code === "23505") return { sent: false, skipped: "déjà annoncé par une demande simultanée" };
    if (er) return await panne(`envoi non réservé : ${causeStable(er)}`);

    const lang = (["fr", "en", "de", "es", "pt"] as const).find((l) => l === p.preferred_language) ?? "fr";
    const appUrl = (process.env.NEXT_PUBLIC_APP_URL || "https://pacevo.fr").replace(/\/+$/, "");
    const mail = construireEmailUsure({ lang, nom, km: Number(c.current_km), maxKm: Number(c.max_km), seuil, appUrl });
    const r = await envoyerEmail("usure-chaussures", { to: [adresse], ...mail }, { userId: o.userId, url: o.url });
    if (r.ok) return { sent: true };
    // L'échec est déjà journalisé par `envoyerEmail`. Un statut = Resend a répondu non : on rend sa
    // chance à la séance suivante. Sans statut (délai dépassé), l'e-mail est peut-être parti.
    if (r.statut == null && process.env.RESEND_API_KEY) return { sent: false, skipped: "envoi sans réponse, non retenté" };
    const { error: ed } = await admin.from("notifications").delete().eq("id", id).eq("user_id", o.userId);
    if (ed) return await panne(`réservation non retirée, ce message ne sera pas retenté : ${causeStable(ed)}`);
    return { sent: false, skipped: "envoi refusé" };
  } catch (e) {
    return await panne(causeStable(e));
  }
}
