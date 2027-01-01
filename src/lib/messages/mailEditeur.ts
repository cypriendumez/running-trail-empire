// LE MAIL QUI PRÉVIENT L'ÉDITEUR D'UN MESSAGE DE COUREUR.
//
// ⚠️ OBJET ET APERÇU NEUTRES (01/01/2027), comme le mail de ressenti : ils s'affichent sur l'écran
// verrouillé. L'objet portait le début du message, parfois une douleur, et l'adresse du coureur
// quand son nom manquait. Le prénom reste (il trie les conversations) ; le message est dans le corps.
import { esc } from "@/lib/notify/gabarit";

export function mailMessageCoureur(m: {
  nom: string | null; email: string; sujet: string; texte: string; lien: string;
  pieces: readonly { nom: string; url: string }[];
}): { subject: string; html: string } {
  const nom = String(m.nom ?? "").trim();
  // Une adresse saisie à la place du nom ne part pas dans l'objet.
  const prenom = nom.includes("@") ? "" : nom.split(/\s+/)[0].slice(0, 30);
  const qui = nom || m.email || "Un client";
  const liens = m.pieces.map((p) => `<a href="${esc(p.url)}" style="color:#047857">${esc(p.nom)}</a>`).join("<br>");
  const attLine = m.pieces.length ? `<p style="color:#666;font-size:13px">${m.pieces.length} pièce(s) jointe(s)<br>${liens}</p>` : "";
  const repondre = m.email
    ? `<p style="color:#999;font-size:12px;margin-top:18px">Répondre à cet e-mail écrit directement à ${esc(m.email)} — hors de l'application. Le bouton, lui, répond dans la messagerie Pacevo.</p>`
    : `<p style="color:#999;font-size:12px;margin-top:18px">Ce bouton ouvre directement la conversation dans ton espace coach.</p>`;
  const apercu = `<div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all">Ouvre ce mail pour lire le message.${"&#8199;&#65279;&nbsp;".repeat(60)}</div>`;
  return {
    subject: `${prenom || "Un coureur"} t'a écrit sur Pacevo`,
    html: `${apercu}<div style="font-family:system-ui,-apple-system,sans-serif;max-width:540px;color:#18181b"><p style="font-size:15px"><b>${esc(qui)}</b> t'a envoyé un message via Pacevo :</p>${m.sujet ? `<p style="font-size:15px;font-weight:600;margin:14px 0 0">${esc(m.sujet)}</p>` : ""}<blockquote style="border-left:3px solid #10b981;margin:14px 0;padding:8px 16px;color:#333;background:#f6fdf9;border-radius:0 8px 8px 0;white-space:pre-wrap">${esc(m.texte) || "(pièce jointe)"}</blockquote>${attLine}<p style="margin-top:20px"><a href="${esc(m.lien)}" style="background:#059669;color:#fff;text-decoration:none;padding:12px 22px;border-radius:10px;font-weight:600;display:inline-block">Répondre à ${esc(qui)} →</a></p>${repondre}</div>`,
  };
}
