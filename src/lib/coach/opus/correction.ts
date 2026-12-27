// Des séances saines et un texte refusé : on ne redemande QUE ce texte.
// Aux essais du 27/12/2026, une première version sur deux était refusée pour une phrase, et réécrire la semaine entière coûtait presque autant que la première fois.
// ⚠️ Rien n'est effacé ni réécrit par Pacevo : une phrase enlevée avait emporté l'allègement de la semaine. La semaine corrigée repasse TOUS les contrôles.
import { motRefuse, refuser, type Dossier, type JourOpus } from "./semaine";

export type Champ = { ou: string; champ: "mot" | "titre" | "consigne" | "pourquoi"; texte: string; motifs: string[]; /** Ses phrases de prudence qui ne sont pas en cause : elles se recopient mot pour mot. */ garder: string[] };
export type Semaine = { mot: string; jours: JourOpus[] };
/** Une phrase qui pose une limite ou dit quoi faire si ça se passe mal. Large exprès : une phrase gardée pour rien ne coûte rien. */
const PRUDENCE = /(?<!\p{L})(?:si|dès que|tant que|sous|au-dessus|en dessous|au-delà|dépass\p{L}*|pas plus|jamais|au plus|max\p{L}*|moins de|limite\p{L}*|davantage|arrête\p{L}*|marche|raccourci\p{L}*|repose-toi|évite\p{L}*|accord|soignant|médecin|rest(?:e|er) (?:à|sous|entre)|ne [^.!?]{1,40} pas)(?!\p{L})/iu;
const decoupe = (t: string) => t.split(/(?<=[.!?])\s+/).map((x) => x.trim()).filter(Boolean), nu = (t: string) => t.toLowerCase().replace(/[’]/g, "'").replace(/[^\p{L}\p{N}']+/gu, " ").trim();
const TEXTES = ["titre", "consigne", "pourquoi"] as const, NEUTRE = { titre: "Séance", consigne: "", pourquoi: "Séance." };

/** Les textes à réécrire, ou `null` s'il faut refaire la semaine : séances en cause, réponse mal formée, ou refus qu'aucun texte n'explique seul. */
export function textesRefuses(s: Semaine, d: Dossier): Champ[] | null {
  try {
    const muet = s.jours.map((j) => ({ ...j, ...NEUTRE })); if (refuser(muet, d).length || typeof s.mot !== "string" || !s.mot.trim()) return null;
    const l: Champ[] = [], seule = (i: number, c: (typeof TEXTES)[number], p: string) => refuser(muet.map((x, k) => (k === i ? { ...x, [c]: p } : x)), d).length > 0;
    // L'accord du soignant manque au « mot » entier, pas à chacune de ses phrases.
    const prudence = (t: string, fautive: (p: string) => boolean) => decoupe(t).filter((p) => PRUDENCE.test(p) && !fautive(p)), motSeul = (p: string) => motRefuse(p, s.jours, d).some((x) => !/accord d'un soignant/.test(x));
    for (const [i, j] of s.jours.entries()) for (const c of TEXTES) { const motifs = refuser(muet.map((x, k) => (k === i ? { ...x, [c]: j[c] } : x)), d); if (motifs.length) l.push({ ou: j.date, champ: c, texte: String(j[c]), motifs, garder: c === "titre" ? [] : prudence(j[c], (p) => seule(i, c, p)) }); }
    const m = s.mot.length > 900 ? ["900 caractères au plus"] : motRefuse(s.mot, s.jours, d); if (m.length) l.push({ ou: "mot", champ: "mot", texte: s.mot, motifs: m, garder: prudence(s.mot, motSeul) });
    // Un souvenir dans la consigne, l'invitation dans le « pourquoi » : aucun des deux n'est refusé seul, on redemande les deux.
    for (const [i, j] of s.jours.entries()) if (!l.some((x) => x.ou === j.date)) { const motifs = refuser(muet.map((x, k) => (k === i ? { ...x, titre: j.titre, consigne: j.consigne, pourquoi: j.pourquoi } : x)), d); if (motifs.length) for (const c of ["consigne", "pourquoi"] as const) l.push({ ou: j.date, champ: c, texte: String(j[c]), motifs: [...motifs, "consigne et pourquoi se lisent ensemble"], garder: prudence(j[c], (p) => seule(i, c, p)) }); }
    return l.length ? l : null;
  } catch { return null; }
}

export const SCHEMA_TEXTES = { type: "object", additionalProperties: false, required: ["textes"], properties: { textes: { type: "array", items: { type: "object", additionalProperties: false, required: ["ou", "champ", "texte"], properties: { ou: { type: "string" }, champ: { type: "string", enum: ["mot", ...TEXTES] }, texte: { type: "string" } } } } } } as const;

export const messageTextes = (s: Semaine, l: Champ[]) => `\n\n# TA SEMAINE\n${JSON.stringify(s)}\n\n# IL RESTE ${l.length} TEXTE(S) À RÉÉCRIRE\nTes séances sont bonnes et ne changent plus. Seuls ces textes sont refusés :\n${l.map((x) => `- ou « ${x.ou} », champ « ${x.champ} » : ${x.motifs.slice(0, 6).join(" ; ").slice(0, 600)}${x.garder.length ? `\n  À recopier mot pour mot : ${x.garder.map((y) => `« ${y} »`).join(" ")}` : ""}`).join("\n")}\n\nRends chacun d'eux en entier, avec le même « ou » et le même « champ », et rien d'autre. Garde l'idée, la prudence, le ton et la longueur. Recopie mot pour mot les phrases qui ne sont pas en cause, et n'ajoute ni fait, ni chiffre, ni comparaison. Un chiffre plus grand que la séance se dit sans chiffre (« ta longue sortie de dimanche »). Une limite de prudence garde son chiffre exact : jamais plus floue, jamais plus haute (« pas plus de 1 h 30 », sans « au maximum »). Ne parle au coureur ni de refus ni de limite.`;

/** La semaine avec ses textes corrigés. Seuls les textes DEMANDÉS changent : jamais une séance, une date ou un autre texte. */
export function appliquer(s: Semaine, l: Champ[], reponse: string): Semaine | null {
  let r: { textes?: unknown }; try { r = JSON.parse(reponse); } catch { return null; }
  if (!r || !Array.isArray(r.textes)) return null;
  const lu = (x: Champ) => (r.textes as { ou?: unknown; champ?: unknown; texte?: unknown }[]).find((y) => y && y.ou === x.ou && y.champ === x.champ && typeof y.texte === "string" && y.texte.trim())?.texte as string | undefined;
  if (l.some((x) => lu(x) === undefined)) return null;
  return { mot: l.filter((x) => x.champ === "mot").map(lu)[0] ?? s.mot, jours: s.jours.map((j) => ({ ...j, ...Object.fromEntries(l.filter((x) => x.ou === j.date).map((x) => [x.champ, lu(x)!])) })) };
}

const COMPARE = /(?<!\p{L})(?:plus|moins|aussi|autant|double|moitié|fois)(?!\p{L})(?! vite)[^.!?]{0,60}(?:habitude|d['’]ordinaire|semaine (?:dernière|passée))|(?:proche|loin|au-dessus|en dessous) d[eu][^.!?]{0,20}(?:tien|habitude)/iu;
/** Une correction se compare aussi à l'original. Une phrase de prudence qui n'était pas en cause revient mot pour mot : comparer ses seuls chiffres laissait « Si ta FC dépasse 145, marche » devenir « continue ainsi ». Un fait qui apparaît se redemande aussi. */
export function infideles(avant: Champ[], apres: Semaine): Champ[] {
  return avant.flatMap((x) => { const t = x.champ === "mot" ? apres.mot : String(apres.jours.find((j) => j.date === x.ou)?.[x.champ] ?? ""), motifs: string[] = [], rendu = ` ${nu(t)} `, perdues = x.garder.filter((p) => !rendu.includes(` ${nu(p)} `));
    if (perdues.length) motifs.push(`tu as changé ou perdu une phrase de prudence, remets-la telle quelle : ${perdues.map((p) => `« ${p} »`).join(" ")}`);
    // La phrase en cause portait elle-même une limite : la nouvelle version en garde une.
    else if (decoupe(x.texte).filter((p) => PRUDENCE.test(p)).length > x.garder.length && !decoupe(t).some((p) => PRUDENCE.test(p) && !x.garder.some((y) => nu(y) === nu(p)))) motifs.push("la phrase refusée portait une limite de prudence : garde une limite, plus basse ou égale");
    if (COMPARE.test(t) && !COMPARE.test(x.texte)) motifs.push("n'ajoute aucune comparaison avec son habitude ou sa semaine passée");
    // L'original reste la référence du tour suivant.
    return motifs.length ? [{ ...x, motifs: [...motifs, ...x.motifs] }] : []; });
}
