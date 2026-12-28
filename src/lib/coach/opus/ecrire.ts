// Demander la semaine à Claude, la contrôler, la redemander une fois, sinon garder celle de Pacevo.
// `demander` est donné par l'appelant : ce fichier ne connaît ni clé, ni fournisseur, ni prix.
import { inviteDe, MISSION, SCHEMA, type Profil } from "./invite";
import { appliquer, infideles, messageTextes, SCHEMA_TEXTES, textesRefuses, type Champ, type Semaine } from "./correction";
import { casReserve, motRefuse, refuser, type Dossier, type JourOpus, type Reserve } from "./semaine";

export type Reponse = ({ ok: true; texte: string; coupee?: boolean } | { ok: false; raison: string }) & { /** Ce que l'appel a VRAIMENT coûté, en euros, réflexion comprise. */ cout?: number };
/** Plafond de sortie d'un appel, réflexion comprise : une semaine en pèse environ 2 000. Il borne la facture. */
export const JETONS_MAX = 9000;
/** Le même plafond pour une correction de textes. */
export const JETONS_TEXTES = 3000;
export type Demande = { systeme: string; message: string; schema: typeof SCHEMA | typeof SCHEMA_TEXTES; jusquA: number; jetonsMax: number; /** Une petite correction ne demande pas de longue réflexion. */ leger?: boolean };
export type Resultat = { par: "claude"; mot: string; jours: JourOpus[]; appels: number; cout: number; motifs: string[] } | { par: "pacevo"; raison: string; appels: number; cout: number; motifs: string[] };
/** Ce qu'il reste ce mois-ci à cet abonné, et le prix d'un appel au pire selon sa taille. L'appelant tient le compte ; ici, aucun appel ne part s'il peut le dépasser. */
export type Budget = { reste: number; pireAppel: (caracteres: number, jetonsMax: number) => number };
/** En dessous, le second appel n'aurait pas le temps de finir. */
export const TEMPS_MIN = 20_000;

/** Ce qui ne va pas dans une réponse brute, ou la semaine lue. */
export function lire(texte: string, d: Dossier): { mot: string; jours: JourOpus[] } | { motifs: string[] } {
  let r: { mot?: unknown; jours?: unknown };
  try { r = JSON.parse(texte); } catch { return { motifs: ["la réponse n'est pas un JSON lisible"] }; }
  const mot = r && typeof r === "object" ? r.mot : null;
  const motifs = refuser(r?.jours, d);
  if (typeof mot !== "string" || !mot.trim() || mot.length > 900) motifs.push("le mot de la semaine manque ou dépasse 900 caractères"); else if (!motifs.length) motifs.push(...motRefuse(mot, r.jours as JourOpus[], d));
  return motifs.length ? { motifs } : { mot: (mot as string).trim(), jours: r.jours as JourOpus[] };
}

export const messageCorrection = (premiere: string, motifs: string[]) => `\n\n# TA PREMIÈRE VERSION A ÉTÉ REJETÉE\n${premiere}\n\nMotifs :\n- ${motifs.slice(0, 15).map((x) => x.slice(0, 400)).join("\n- ")}\n\nRéécris la semaine entière en corrigeant tous ces points. Garde ce qui était bon, et ne parle au coureur ni de rejet ni de maximum.`;

/** Trois appels au plus, dont deux semaines entières : le reste ne corrige que des textes. Jamais après `jusquA`, jamais au-delà du budget, jamais une exception : le coureur a toujours une semaine. */
export async function semaineParClaude(d: Dossier, p: Profil, demander: (x: Demande) => Promise<Reponse>, o: { jusquA: number; budget: Budget; reserve: Reserve; langue: string; maintenant?: () => number }): Promise<Resultat> {
  const heure = o.maintenant ?? Date.now; let appels = 0, cout = 0, motifs: string[] = [];
  const pacevo = (raison: string): Resultat => ({ par: "pacevo", raison, appels, cout, motifs });
  try {
    // Les contrôles du texte ne savent lire que le français.
    const reserve = o.langue !== "fr" ? "langue" : casReserve(d, o.reserve);
    if (reserve) return pacevo(reserve);
    const invite = inviteDe(d, p); let message = invite, semaines = 0, enCours: { s: Semaine; l: Champ[] } | null = null;
    while (appels < 3 && (enCours || semaines < 2)) {
      if (!(o.jusquA - heure() >= TEMPS_MIN)) return pacevo("délai dépassé");
      const schema: Demande["schema"] = enCours ? SCHEMA_TEXTES : SCHEMA, jetonsMax: number = enCours ? JETONS_TEXTES : JETONS_MAX;
      // Le pire se calcule sur CET appel : le second message est plus long que le premier.
      const pire = o.budget.pireAppel(MISSION.length + message.length + JSON.stringify(schema).length, jetonsMax);
      if (!(o.budget.reste - cout >= pire)) return pacevo("plafond du mois");
      appels++; if (!enCours) semaines++;
      const echec = (raison: string): Reponse => ({ ok: false, raison }); let r: Reponse, minuterie: ReturnType<typeof setTimeout> | undefined;
      // L'heure limite se tient ICI : un appel qui ne répond jamais ne bloque pas la semaine, et il compte au pire prix.
      try { r = (await Promise.race([demander({ systeme: MISSION, message, schema, jusquA: o.jusquA, jetonsMax, leger: !!enCours }), new Promise<Reponse>((f) => { minuterie = setTimeout(() => f(echec("délai dépassé")), Math.min(o.jusquA - heure(), 2 ** 31 - 1)); })])) ?? echec("réponse vide"); } catch { r = echec("appel en échec"); } finally { clearTimeout(minuterie); }
      // Un coût inconnu compte au pire.
      cout += typeof r.cout === "number" && Number.isFinite(r.cout) && r.cout >= 0 ? r.cout : pire;
      // Une panne ne se redemande pas : chaque appel se paie, et Pacevo a déjà une semaine.
      if (!r.ok) return pacevo(r.raison);
      let brut: string = r.texte;
      if (enCours) { const corrigee: Semaine | null = r.coupee ? null : appliquer(enCours.s, enCours.l, r.texte); 
        // Coupée ou illisible : la redemander à l'identique ne ferait pas mieux, on refait la semaine s'il reste un essai.
        if (!corrigee) { message = invite + messageCorrection(JSON.stringify(enCours.s).slice(0, 20000), motifs); enCours = null; continue; }
        const l = infideles(enCours.l, corrigee); if (l.length) { enCours = { s: corrigee, l }; motifs = l.flatMap((x) => x.motifs); const reste = textesRefuses(corrigee, d) ?? []; enCours.l = [...l, ...reste.filter((x) => !l.some((y) => y.ou === x.ou && y.champ === x.champ))]; message = invite + messageTextes(enCours.s, enCours.l); continue; }
        brut = JSON.stringify(corrigee); }
      const lu = !enCours && r.coupee ? { motifs: ["la réponse a été coupée : écris plus court"] } : lire(brut, d);
      if ("jours" in lu) return { par: "claude", mot: lu.mot, jours: lu.jours, appels, cout, motifs };
      motifs = lu.motifs;
      const s: Semaine | null = !enCours && r.coupee ? null : lisible(brut), l: Champ[] | null = s && textesRefuses(s, d);
      enCours = s && l ? { s, l } : null;
      message = invite + (enCours ? messageTextes(enCours.s, enCours.l) : messageCorrection(!r.coupee ? brut.slice(0, 20000) : "(coupée)", motifs));
    }
    return pacevo("deux semaines refusées");
  } catch { return pacevo("dossier illisible"); }
}
/** Une réponse qui a la forme d'une semaine, même refusée. */
function lisible(texte: string): Semaine | null { try { const r = JSON.parse(texte); return r && typeof r.mot === "string" && Array.isArray(r.jours) ? { mot: r.mot.trim(), jours: r.jours } : null; } catch { return null; } }
