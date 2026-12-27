// Demander la semaine à Claude, la contrôler, la redemander une fois, sinon garder celle de Pacevo.
// `demander` est donné par l'appelant : ce fichier ne connaît ni clé, ni fournisseur, ni prix.
import { inviteDe, MISSION, SCHEMA, type Profil } from "./invite";
import { retoucher } from "./retouche";
import { casReserve, motRefuse, refuser, type Dossier, type JourOpus, type Reserve } from "./semaine";

export type Reponse = ({ ok: true; texte: string; coupee?: boolean } | { ok: false; raison: string }) & { /** Ce que l'appel a VRAIMENT coûté, en euros, réflexion comprise. */ cout?: number };
/** Plafond de sortie d'un appel, réflexion comprise : une semaine en pèse environ 2 000. Il borne la facture. */
export const JETONS_MAX = 9000;
export type Demande = { systeme: string; message: string; schema: typeof SCHEMA; jusquA: number; jetonsMax: number };
export type Resultat = { par: "claude"; mot: string; jours: JourOpus[]; appels: number; cout: number; motifs: string[]; /** Phrases enlevées par Pacevo. */ retouches: number } | { par: "pacevo"; raison: string; appels: number; cout: number; motifs: string[] };
/** Ce qu'il reste ce mois-ci à cet abonné, et le prix d'un appel au pire. L'appelant tient le compte ; ici, aucun appel ne part s'il peut le dépasser. */
export type Budget = { reste: number; pireAppel: number };
/** En dessous, le second appel n'aurait pas le temps de finir. */
export const TEMPS_MIN = 20_000;

/** Des jours mal formés font échouer la retouche, pas la lecture. */
const essayer = <T,>(f: () => T): T | null => { try { return f(); } catch { return null; } };
/** Ce qui ne va pas dans une réponse brute, ou la semaine lue. */
export function lire(texte: string, d: Dossier): { mot: string; jours: JourOpus[]; retouches?: number; /** Ce qui était refusé, et qu'une phrase enlevée a réglé. */ ecartes?: string[] } | { motifs: string[] } {
  let r: { mot?: unknown; jours?: unknown };
  try { r = JSON.parse(texte); } catch { return { motifs: ["la réponse n'est pas un JSON lisible"] }; }
  const mot = r && typeof r === "object" ? r.mot : null;
  const motifs = refuser(r?.jours, d);
  if (typeof mot !== "string" || !mot.trim() || mot.length > 900) motifs.push("le mot de la semaine manque ou dépasse 900 caractères"); else if (!motifs.length) motifs.push(...motRefuse(mot, r.jours as JourOpus[], d));
  // Des séances saines et une phrase de trop : elle s'enlève, sans nouvel appel.
  const net = motifs.length && typeof mot === "string" && mot.trim() && mot.length <= 900 && Array.isArray(r?.jours) ? essayer(() => retoucher(mot.trim(), r.jours as JourOpus[], d)) : null;
  if (net) return { mot: net.mot, jours: net.jours, retouches: net.n, ecartes: motifs };
  return motifs.length ? { motifs } : { mot: (mot as string).trim(), jours: r.jours as JourOpus[] };
}

export const messageCorrection = (premiere: string, motifs: string[]) => `\n\n# TA PREMIÈRE VERSION A ÉTÉ REJETÉE\n${premiere}\n\nMotifs :\n- ${motifs.join("\n- ")}\n\nRéécris la semaine entière en corrigeant tous ces points. Garde ce qui était bon, et ne parle au coureur ni de rejet ni de maximum.`;

/** Deux appels au plus, jamais après `jusquA`, jamais au-delà du budget, jamais une exception : le coureur a toujours une semaine. */
export async function semaineParClaude(d: Dossier, p: Profil, demander: (x: Demande) => Promise<Reponse>, o: { jusquA: number; budget: Budget; reserve: Reserve; langue: string; maintenant?: () => number }): Promise<Resultat> {
  const heure = o.maintenant ?? Date.now; let appels = 0, cout = 0, motifs: string[] = [];
  const pacevo = (raison: string): Resultat => ({ par: "pacevo", raison, appels, cout, motifs });
  try {
    // Les contrôles du texte ne savent lire que le français.
    const reserve = o.langue !== "fr" ? "langue" : casReserve(d, o.reserve);
    if (reserve) return pacevo(reserve);
    const invite = inviteDe(d, p); let message = invite;
    while (appels < 2) {
      if (o.jusquA - heure() < TEMPS_MIN) return pacevo("délai dépassé");
      if (!(o.budget.reste - cout >= o.budget.pireAppel)) return pacevo("plafond du mois");
      appels++;
      const echec = (raison: string): Reponse => ({ ok: false, raison }); let r: Reponse, minuterie: ReturnType<typeof setTimeout> | undefined;
      // L'heure limite se tient ICI : un appel qui ne répond jamais ne bloque pas la semaine, et il compte au pire prix.
      try { r = (await Promise.race([demander({ systeme: MISSION, message, schema: SCHEMA, jusquA: o.jusquA, jetonsMax: JETONS_MAX }), new Promise<Reponse>((f) => { minuterie = setTimeout(() => f(echec("délai dépassé")), o.jusquA - heure()); })])) ?? echec("réponse vide"); } catch { r = echec("appel en échec"); } finally { clearTimeout(minuterie); }
      // Un coût inconnu compte au pire.
      cout += typeof r.cout === "number" && Number.isFinite(r.cout) && r.cout >= 0 ? r.cout : o.budget.pireAppel;
      // Une panne ne se redemande pas ici : le client a déjà réessayé, et chaque appel se paie.
      if (!r.ok) return pacevo(r.raison);
      const lu = r.coupee ? { motifs: ["la réponse a été coupée : écris plus court"] } : lire(r.texte, d);
      if ("jours" in lu) return { par: "claude", mot: lu.mot, jours: lu.jours, appels, cout, motifs: lu.ecartes ?? motifs, retouches: lu.retouches ?? 0 };
      motifs = lu.motifs; message = invite + messageCorrection(r.coupee ? "(coupée)" : r.texte.slice(0, 20000), motifs);
    }
    return pacevo("deux semaines refusées");
  } catch { return pacevo("dossier illisible"); }
}
