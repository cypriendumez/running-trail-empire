// Des séances saines et un texte refusé : on ne redemande QUE ce texte.
// Aux essais du 27/12/2026, une première version sur deux était refusée pour une phrase, et réécrire la semaine entière coûtait presque autant que la première fois.
// ⚠️ Rien n'est effacé ni réécrit par Pacevo : une phrase enlevée avait emporté l'allègement de la semaine. La semaine corrigée repasse TOUS les contrôles.
import { motRefuse, refuser, type Dossier, type JourOpus } from "./semaine";

export type Champ = { ou: string; champ: "mot" | "titre" | "consigne" | "pourquoi"; texte: string; motifs: string[] };
export type Semaine = { mot: string; jours: JourOpus[] };
const TEXTES = ["titre", "consigne", "pourquoi"] as const, NEUTRE = { titre: "Séance", consigne: "", pourquoi: "Séance." };

/** Les textes à réécrire, ou `null` s'il faut refaire la semaine : séances en cause, réponse mal formée, ou refus qu'aucun texte n'explique seul. */
export function textesRefuses(s: Semaine, d: Dossier): Champ[] | null {
  try {
    const muet = s.jours.map((j) => ({ ...j, ...NEUTRE })); if (refuser(muet, d).length || typeof s.mot !== "string" || !s.mot.trim()) return null;
    const l: Champ[] = [];
    for (const [i, j] of s.jours.entries()) for (const c of TEXTES) { const motifs = refuser(muet.map((x, k) => (k === i ? { ...x, [c]: j[c] } : x)), d); if (motifs.length) l.push({ ou: j.date, champ: c, texte: String(j[c]), motifs }); }
    const m = s.mot.length > 900 ? ["900 caractères au plus"] : motRefuse(s.mot, s.jours, d); if (m.length) l.push({ ou: "mot", champ: "mot", texte: s.mot, motifs: m });
    return l.length ? l : null;
  } catch { return null; }
}

export const SCHEMA_TEXTES = { type: "object", additionalProperties: false, required: ["textes"], properties: { textes: { type: "array", items: { type: "object", additionalProperties: false, required: ["ou", "champ", "texte"], properties: { ou: { type: "string" }, champ: { type: "string", enum: ["mot", ...TEXTES] }, texte: { type: "string" } } } } } } as const;

export const messageTextes = (s: Semaine, l: Champ[]) => `\n\n# TA SEMAINE\n${JSON.stringify(s)}\n\n# IL RESTE ${l.length} TEXTE(S) À RÉÉCRIRE\nTes séances sont bonnes et ne changent plus. Seuls ces textes sont refusés :\n${l.map((x) => `- ou « ${x.ou} », champ « ${x.champ} » : ${x.motifs.slice(0, 6).join(" ; ").slice(0, 600)}`).join("\n")}\n\nRends chacun d'eux en entier, avec le même « ou » et le même « champ », et rien d'autre. Garde l'idée, la prudence, le ton et la longueur ; ne change que ce qui est refusé. Un chiffre plus grand que la séance se dit sans chiffre (« ta longue sortie de dimanche »), ou avec « tu as couru » ou « tu courais » dans la même phrase. Une limite de prudence garde son chiffre exact : jamais plus floue, jamais plus haute. Ne parle au coureur ni de refus ni de limite.`;

/** La semaine avec ses textes corrigés. Seuls les textes DEMANDÉS changent : jamais une séance, une date ou un autre texte. */
export function appliquer(s: Semaine, l: Champ[], reponse: string): Semaine | null {
  let r: { textes?: unknown }; try { r = JSON.parse(reponse); } catch { return null; }
  if (!r || !Array.isArray(r.textes)) return null;
  const lu = (x: Champ) => (r.textes as { ou?: unknown; champ?: unknown; texte?: unknown }[]).find((y) => y && y.ou === x.ou && y.champ === x.champ && typeof y.texte === "string" && y.texte.trim())?.texte as string | undefined;
  if (l.some((x) => lu(x) === undefined)) return null;
  return { mot: l.filter((x) => x.champ === "mot").map(lu)[0] ?? s.mot, jours: s.jours.map((j) => ({ ...j, ...Object.fromEntries(l.filter((x) => x.ou === j.date).map((x) => [x.champ, lu(x)!])) })) };
}
