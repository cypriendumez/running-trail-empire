// Demander la semaine à Claude, la contrôler, la redemander une fois, sinon garder celle de Pacevo.
// `demander` est donné par l'appelant : ce fichier ne connaît ni clé, ni fournisseur, ni prix.
import { inviteDe, MISSION, SCHEMA, type Profil } from "./invite";
import { casReserve, refuser, texteRefuse, type Dossier, type JourOpus } from "./semaine";

export type Reponse = { ok: true; texte: string; coupee?: boolean } | { ok: false; raison: string };
/** Plafond de sortie d'un appel, réflexion comprise : une semaine en pèse environ 2 000. Il borne la facture. */
export const JETONS_MAX = 9000;
export type Demande = { systeme: string; message: string; schema: typeof SCHEMA; jusquA: number; jetonsMax: number };
export type Resultat = { par: "claude"; mot: string; jours: JourOpus[]; appels: number; motifs: string[] } | { par: "pacevo"; raison: string; appels: number; motifs: string[] };

/** Ce qui ne va pas dans une réponse brute, ou la semaine lue. */
export function lire(texte: string, d: Dossier): { mot: string; jours: JourOpus[] } | { motifs: string[] } {
  let r: { mot?: unknown; jours?: unknown };
  try { r = JSON.parse(texte); } catch { return { motifs: ["la réponse n'est pas un JSON lisible"] }; }
  const mot = r && typeof r === "object" ? r.mot : null;
  const motifs = [...(typeof mot !== "string" || !mot.trim() || mot.length > 900 ? ["le mot de la semaine manque ou dépasse 900 caractères"] : texteRefuse(d.aujourdhui, mot, d)), ...refuser(r?.jours, d)];
  return motifs.length ? { motifs } : { mot: (mot as string).trim(), jours: r.jours as JourOpus[] };
}

export const messageCorrection = (premiere: string, motifs: string[]) => `\n\n# TA PREMIÈRE VERSION A ÉTÉ REJETÉE\n${premiere}\n\nMotifs :\n- ${motifs.join("\n- ")}\n\nRéécris la semaine entière en corrigeant tous ces points. Garde ce qui était bon, et ne parle au coureur ni de rejet ni de maximum.`;

/** Deux appels au plus, jamais après `jusquA`, jamais une exception : le coureur a toujours une semaine. */
export async function semaineParClaude(d: Dossier, p: Profil, demander: (x: Demande) => Promise<Reponse>, o: { jusquA: number; maintenant?: () => number; reserve?: Parameters<typeof casReserve>[1]; langue?: string }): Promise<Resultat> {
  const heure = o.maintenant ?? Date.now; let appels = 0, motifs: string[] = [];
  // Les contrôles du texte ne savent lire que le français.
  const reserve = (o.langue ?? "fr") !== "fr" ? "langue" : casReserve(d, o.reserve);
  if (reserve) return { par: "pacevo", raison: reserve, appels, motifs };
  const invite = inviteDe(d, p); let message = invite;
  while (appels < 2) {
    if (heure() >= o.jusquA) return { par: "pacevo", raison: "délai dépassé", appels, motifs };
    appels++;
    let r: Reponse; try { r = await demander({ systeme: MISSION, message, schema: SCHEMA, jusquA: o.jusquA, jetonsMax: JETONS_MAX }); } catch { r = { ok: false, raison: "appel en échec" }; }
    // Une panne ne se redemande pas ici : le client a déjà réessayé, et chaque appel se paie.
    if (!r.ok) return { par: "pacevo", raison: r.raison, appels, motifs };
    const lu = r.coupee ? { motifs: ["la réponse a été coupée : écris plus court"] } : lire(r.texte, d);
    if ("jours" in lu) return { par: "claude", mot: lu.mot, jours: lu.jours, appels, motifs };
    motifs = lu.motifs; message = invite + messageCorrection(r.coupee ? "(coupée)" : r.texte.slice(0, 20000), motifs);
  }
  return { par: "pacevo", raison: "deux semaines refusées", appels, motifs };
}
