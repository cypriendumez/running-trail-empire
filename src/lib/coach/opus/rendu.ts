// La semaine de Claude, telle que le coureur la lit : les étapes sont écrites PAR LE CODE, donc jamais différentes de celles de la montre.
import { AVEC_PLAGE, etatDe, mesurer, plageFacile, type Dossier, type Etape, type JourOpus } from "./semaine";

const deux = (n: number) => String(n).padStart(2, "0");
export const allure = (s: number) => `${Math.floor(Math.round(s) / 60)}'${deux(Math.round(s) % 60)}`;
const nombre = (x: number) => String(Math.round(x * 10) / 10).replace(".", ",");
export const duree = (min: number) => { const m = Math.round(min); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${deux(m % 60)}`; };
const quantite = (e: Etape) => { if (e.metres != null) return e.metres < 1000 ? `${Math.round(e.metres)} m` : `${String(Math.round(e.metres / 10) / 100).replace(".", ",")} km`; const s = Math.round((e.minutes ?? 0) * 60); return s < 60 ? `${s} s` : s % 60 ? `${Math.floor(s / 60)} min ${deux(s % 60)}` : `${s / 60} min`; };
const NOM: Record<Etape["role"], string> = { echauffement: "d'échauffement", facile: "de footing", effort: "", recup: "de récupération", retour: "de retour au calme", marche: "de marche" };

function etape(e: Etape, velo: boolean, d: Dossier): string {
  const sans = e.rapide == null && e.lente == null && AVEC_PLAGE.includes(e.role) ? plageFacile(d) : null, r = sans?.[0] ?? e.rapide ?? e.lente, l = sans?.[1] ?? e.lente ?? e.rapide;
  const a = velo || r == null || l == null || e.role === "marche" ? "" : r === l ? ` à ${allure(r)}/km` : e.role === "effort" ? ` à ${allure(r)}-${allure(l)}/km` : ` entre ${allure(r)} et ${allure(l)}/km`;
  return `${quantite(e)}${velo ? (e.role === "effort" ? " d'effort" : e.role === "facile" ? " de vélo souple" : ` ${NOM[e.role]}`) : NOM[e.role] ? ` ${NOM[e.role]}` : a ? "" : " d'effort"}${a}`;
}

/** Ce qu'il y a à faire, étape par étape, puis le total. */
export function detailDe(j: JourOpus, d: Dossier): string {
  if (!j.blocs.length) return "";
  const velo = j.type === "Vélo", m = mesurer(j, d);
  const t = j.blocs.map((b) => { const s = b.etapes.map((e) => etape(e, velo, d)).join(", puis "); return b.fois > 1 ? `${b.fois} × (${s})` : s; }).join(" → ");
  return `${t}. Total : ${velo || !m.courue ? "" : `environ ${nombre(m.km)} km, `}${duree(m.minutes)}${j.dplus ? `, ${Math.round(j.dplus)} m de montée` : ""}.`;
}

/** La règle d'arrêt : écrite par Pacevo sur CHAQUE séance, renforcement et épreuve compris. Claude n'a pas le droit d'en parler. */
export function regleArret(j: JourOpus, d: Dossier): string {
  if (!mesurer(j, d).minutes && j.type !== "Course" && j.type !== "Renfo") return "";
  return `Si une douleur apparaît, arrête-toi. Si elle est encore là le lendemain, ne cours pas et demande l'avis d'un médecin ou d'un kinésithérapeute. Malaise, vertige, nausée, palpitations, essoufflement anormal ou poitrine serrée : arrête tout et appelle le 15 ou le 112. Avec de la fièvre, repose-toi.${etatDe(d).fatigue ? " Si tu te réveilles encore épuisé ce jour-là, repose-toi : la séance ne se rattrape pas." : ""}`;
}

export type JourLu = { date: string; type: JourOpus["type"]; titre: string; detail: string; pourquoi: string };
export const semaineLue = (P: JourOpus[], d: Dossier): JourLu[] => P.map((j) => ({ date: j.date, type: j.type, titre: j.titre, detail: [detailDe(j, d), j.consigne.trim(), regleArret(j, d)].filter(Boolean).join(" "), pourquoi: j.pourquoi.trim() }));
