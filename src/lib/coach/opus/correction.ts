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
    // Un souvenir dans la consigne, l'invitation dans le « pourquoi » : aucun des deux n'est refusé seul, on redemande les deux.
    for (const [i, j] of s.jours.entries()) if (!l.some((x) => x.ou === j.date)) { const motifs = refuser(muet.map((x, k) => (k === i ? { ...x, titre: j.titre, consigne: j.consigne, pourquoi: j.pourquoi } : x)), d); if (motifs.length) for (const c of ["consigne", "pourquoi"] as const) l.push({ ou: j.date, champ: c, texte: String(j[c]), motifs: [...motifs, "consigne et pourquoi se lisent ensemble"] }); }
    return l.length ? l : null;
  } catch { return null; }
}

export const SCHEMA_TEXTES = { type: "object", additionalProperties: false, required: ["textes"], properties: { textes: { type: "array", items: { type: "object", additionalProperties: false, required: ["ou", "champ", "texte"], properties: { ou: { type: "string" }, champ: { type: "string", enum: ["mot", ...TEXTES] }, texte: { type: "string" } } } } } } as const;

export const messageTextes = (s: Semaine, l: Champ[]) => `\n\n# TA SEMAINE\n${JSON.stringify(s)}\n\n# IL RESTE ${l.length} TEXTE(S) À RÉÉCRIRE\nTes séances sont bonnes et ne changent plus. Seuls ces textes sont refusés :\n${l.map((x) => `- ou « ${x.ou} », champ « ${x.champ} » : ${x.motifs.slice(0, 6).join(" ; ").slice(0, 600)}`).join("\n")}\n\nRends chacun d'eux en entier, avec le même « ou » et le même « champ », et rien d'autre. Garde l'idée, la prudence, le ton et la longueur. Recopie mot pour mot les phrases qui ne sont pas en cause, et n'ajoute ni fait, ni chiffre, ni comparaison. Un chiffre plus grand que la séance se dit sans chiffre (« ta longue sortie de dimanche »), ou avec « tu as couru » ou « tu courais » dans la même phrase. Une limite de prudence garde son chiffre exact : jamais plus floue, jamais plus haute (« pas plus de 1 h 30 », sans « au maximum »). Ne parle au coureur ni de refus ni de limite.`;

/** La semaine avec ses textes corrigés. Seuls les textes DEMANDÉS changent : jamais une séance, une date ou un autre texte. */
export function appliquer(s: Semaine, l: Champ[], reponse: string): Semaine | null {
  let r: { textes?: unknown }; try { r = JSON.parse(reponse); } catch { return null; }
  if (!r || !Array.isArray(r.textes)) return null;
  const lu = (x: Champ) => (r.textes as { ou?: unknown; champ?: unknown; texte?: unknown }[]).find((y) => y && y.ou === x.ou && y.champ === x.champ && typeof y.texte === "string" && y.texte.trim())?.texte as string | undefined;
  if (l.some((x) => lu(x) === undefined)) return null;
  return { mot: l.filter((x) => x.champ === "mot").map(lu)[0] ?? s.mot, jours: s.jours.map((j) => ({ ...j, ...Object.fromEntries(l.filter((x) => x.ou === j.date).map((x) => [x.champ, lu(x)!])) })) };
}

const LIMITE = /(?<!\p{L})(?:si|dès que|tant que|sous|au-dessus|en dessous|dépass\p{L}*|pas plus|au plus|au max\p{L}*|moins de|limite\p{L}*)(?!\p{L})/iu, COMPARE = /(?<!\p{L})(?:plus|moins|aussi|autant|double|moitié|fois)(?!\p{L})[^.!?]{0,60}(?:habitude|d['’]ordinaire|semaine (?:dernière|passée))|(?:proche|loin|au-dessus|en dessous) d[eu][^.!?]{0,20}(?:tien|habitude)/iu;
/** Une correction se compare aussi à l'original : une limite qui disparaît ou un fait qui apparaît se redemande. Le 27/12/2026, un texte juste refusé à tort était devenu faux en se corrigeant. */
export function infideles(avant: Champ[], apres: Semaine): Champ[] {
  return avant.flatMap((x) => { const t = x.champ === "mot" ? apres.mot : String(apres.jours.find((j) => j.date === x.ou)?.[x.champ] ?? ""), chiffres = (y: string): string[] => y.match(/\d+(?:[.,]\d+)?/g) ?? [], motifs: string[] = [];
    // Un chiffre refusé parce qu'il demande trop a le droit de partir.
    const enCause = new Set(x.motifs.filter((y) => /demande|invitation|donne/.test(y)).flatMap(chiffres)), perdues = x.texte.split(/(?<=[.!?])\s+/).filter((p) => LIMITE.test(p)).flatMap(chiffres).filter((n) => !enCause.has(n) && !chiffres(t).includes(n));
    if (perdues.length) motifs.push(`la limite chiffrée a disparu (${[...new Set(perdues)].join(", ")}) : remets-la telle quelle`);
    if (COMPARE.test(t) && !COMPARE.test(x.texte)) motifs.push("n'ajoute aucune comparaison avec son habitude ou sa semaine passée");
    // L'original reste la référence du tour suivant.
    return motifs.length ? [{ ...x, motifs: [...x.motifs, ...motifs] }] : []; });
}
