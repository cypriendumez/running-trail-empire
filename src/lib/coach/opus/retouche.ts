// Une phrase de trop dans une semaine saine : on l'enlève, sans payer une réécriture complète.
// Aux essais du 27/12/2026, une première version sur deux était refusée pour UNE phrase (« Tu enchaînes douze semaines à 71 km ») alors que les séances étaient bonnes.
// ⚠️ Les contrôles ne changent pas : la semaine retouchée repasse TOUT `refuser` et `motRefuse`. On ne fait qu'enlever, jamais réécrire.
import { motRefuse, phrasesDe, refuser, texteRefuse, type Dossier, type JourOpus } from "./semaine";

/** Au-delà, le texte n'est plus celui de Claude : il réécrit. */
export const RETOUCHES_MAX = 3;
/** Une phrase qui porte une condition, un avis sur l'objectif ou un renvoi au soignant ne disparaît jamais en silence. */
const ESSENTIELLE = /(?<!\p{L})(?:si|s['’]il|s['’]ils|sinon|dès que|tant que|jusqu['’]à ce que|au moindre|quand|lorsque|soignant|médecin|kiné|portée|objectif|ambitieu\p{L}*|réaliste|raisonnable|report\p{L}*|arrête\p{L}*|ralenti\p{L}*|march\p{L}*|repos\p{L}*|raccourci\p{L}*|écourt\p{L}*|coupe|rentre|évite\p{L}*|ne|n['’]\p{L}+)(?!\p{L})/iu;
/** La phrase d'après s'appuie sur elle : l'enlever laisserait un texte bancal. */
const SUITE = /^(?:il|elle|ils|elles|ça|cela|ce|c['’]|cet|cette|ces|celui|celle|ceux|puis|ensuite|enfin|sinon|mais|et|ou|donc|alors|autant|pourtant|en revanche|en plus|c'est pour|d['’]où|là|y|le vrai|la même|le même|les deux|dans ce cas|à ce moment|du coup|pour ça|pour cela|résultat|tu y|tu en|tu l['’]|de quoi)(?!\p{L})/iu;
/** Un titre de secours, pour les séances sans rien de rapide. */
const TITRES: Partial<Record<JourOpus["type"], string>> = { "Endurance": "Footing tranquille", "Récup": "Petit footing très doux", "Sortie longue": "Sortie longue tranquille", "Repos": "Repos" };

/** Enlève d'un texte les phrases que `mauvaise` refuse. `null` : il faut que Claude réécrive. */
function alleger(texte: string, mauvaise: (p: string) => boolean, reste: number): { texte: string; n: number } | null {
  const l = phrasesDe(texte), a = l.map(mauvaise), n = a.filter(Boolean).length;
  if (!n) return { texte, n: 0 };
  if (l.length - n < reste || l.some((p, i) => a[i] && (ESSENTIELLE.test(p) || (l[i + 1] !== undefined && !a[i + 1] && SUITE.test(l[i + 1]))))) return null;
  return { texte: l.filter((_, i) => !a[i]).join(" "), n };
}

/** La semaine sans ses phrases de trop, ou `null` si les séances sont en cause ou si le texte demande une vraie réécriture. */
export function retoucher(mot: string, P: JourOpus[], d: Dossier): { mot: string; jours: JourOpus[]; n: number } | null {
  const muet = P.map((j) => ({ ...j, titre: "Séance", consigne: "", pourquoi: "Séance." })), avec = (i: number, x: Partial<JourOpus>) => muet.map((j, k) => (k === i ? { ...j, ...x } : j));
  // Les séances d'abord : un plan refusé ne se rattrape pas en touchant au texte.
  if (refuser(muet, d).length) return null;
  // Santé, médicament, promesse, compte à rebours faux : Claude réécrit, on ne maquille pas.
  if (texteRefuse(d.aujourdhui, mot, d).length || P.some((j) => texteRefuse(j.date, `${j.titre}. ${j.consigne} ${j.pourquoi}`, d).length)) return null;
  let n = 0; const jours: JourOpus[] = [];
  for (const [i, j] of P.entries()) {
    const c = alleger(j.consigne, (p) => refuser(avec(i, { consigne: p }), d).length > 0, 2), q = alleger(j.pourquoi, (p) => refuser(avec(i, { pourquoi: p }), d).length > 0, 1); if (!c || !q) return null;
    const t = refuser(avec(i, { titre: j.titre }), d).length ? TITRES[j.type] : j.titre; if (!t) return null;
    n += c.n + q.n + (t === j.titre ? 0 : 1); jours.push({ ...j, titre: t, consigne: c.texte, pourquoi: q.texte });
  }
  const m = alleger(mot, (p) => motRefuse(p, P, d).length > 0, 2); if (!m) return null; n += m.n;
  return n && n <= RETOUCHES_MAX && !refuser(jours, d).length && !motRefuse(m.texte, jours, d).length ? { mot: m.texte, jours, n } : null;
}
