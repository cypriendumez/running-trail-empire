/**
 * LA MESSAGERIE EN LIGNE D'UNE ADRESSE, QUAND ON LA CONNAÎT (23/12/2026).
 *
 * Sur l'écran « Confirme ton adresse e-mail », la seule chose à faire est d'ouvrir sa boîte
 * mail : le gros bouton menait pourtant à la connexion, qui échoue tant que l'adresse n'est
 * pas confirmée. Pour les fournisseurs grand public, on propose donc d'ouvrir la boîte en un
 * clic. Pour tout autre domaine (travail, école, domaine personnel), on ne devine RIEN :
 * `null`, et l'écran n'affiche pas de bouton.
 *
 * Adresses des messageries contrôlées le 23/12/2026 (chacune répond). Module sans dépendance :
 * il part dans le bundle du navigateur (`domaineCourrier.ts`, lui, lit le DNS côté serveur).
 */
export type Messagerie = { nom: string; url: string };

const MESSAGERIES: { nom: string; url: string; domaines: string[] }[] = [
  { nom: "Gmail", url: "https://mail.google.com/", domaines: ["gmail.com", "googlemail.com"] },
  { nom: "Outlook", url: "https://outlook.live.com/mail/", domaines: ["outlook.fr", "outlook.com", "outlook.es", "outlook.de", "outlook.pt", "hotmail.fr", "hotmail.com", "hotmail.es", "hotmail.de", "live.fr", "live.com", "msn.com"] },
  { nom: "Yahoo Mail", url: "https://mail.yahoo.com/", domaines: ["yahoo.fr", "yahoo.com", "yahoo.es", "yahoo.de", "ymail.com"] },
  { nom: "iCloud Mail", url: "https://www.icloud.com/mail", domaines: ["icloud.com", "me.com", "mac.com"] },
  { nom: "Orange", url: "https://messagerie.orange.fr/", domaines: ["orange.fr", "wanadoo.fr"] },
  { nom: "Free", url: "https://webmail.free.fr/", domaines: ["free.fr"] },
  { nom: "SFR", url: "https://webmail.sfr.fr/", domaines: ["sfr.fr", "neuf.fr"] },
  { nom: "La Poste", url: "https://www.laposte.net/accueil", domaines: ["laposte.net"] },
  { nom: "Proton Mail", url: "https://mail.proton.me/", domaines: ["proton.me", "protonmail.com"] },
];

/** La messagerie en ligne de cette adresse, ou `null` si son domaine n'est pas dans la liste. */
export function messagerieDe(email: string): Messagerie | null {
  const domaine = String(email ?? "").trim().toLowerCase().split("@")[1] ?? "";
  const m = MESSAGERIES.find((x) => x.domaines.includes(domaine));
  return m ? { nom: m.nom, url: m.url } : null;
}
