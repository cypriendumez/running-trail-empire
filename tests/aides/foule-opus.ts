/** Des coureurs tirés au sort (graine fixe), des semaines saines, des dangers injectés : le banc de `coach/opus/semaine`. */
import { joursReposApresCourse, kmEffort } from "../../src/lib/coach/gardesSemaine";
import { bornesDe, espace, ecart, etatDe, mesurer, plafondJour, plus, type Bloc, type Bornes, type Dossier, type JourOpus } from "../../src/lib/coach/opus/semaine";

export function hasard(graine: number) { let s = graine >>> 0; const r = () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  return { r, entre: (a: number, b: number) => a + r() * (b - a), entier: (a: number, b: number) => Math.floor(a + r() * (b - a + 1)), un: <T>(l: readonly T[]) => l[Math.floor(r() * l.length)], si: (p: number) => r() < p }; }
const ZONES: [string, string][] = [["Genou gauche", "kneeL"], ["Tendon d'Achille droit", "achillesR"], ["Pied droit", "footR"], ["Tibia gauche", "shinL"], ["Hanche droite", "hipR"], ["Mollet droit", "calfR"], ["Épaule droite", "shoulderR"], ["Bas du dos", "dos:abs"]];
export const T0 = "2027-03-16";

export function coureur(graine: number): Dossier {
  const h = hasard(graine), vma = h.entre(8.5, 21), n = h.entier(2, 7), hab = h.un([h.entre(5, 15), h.entre(15, 40), h.entre(40, 75), h.entre(75, 130)]);
  // Vingt kilomètres par sortie en moyenne, pas plus : 130 km en deux sorties n'existent pas.
  const habitude = Math.min(hab, n * 20);
  const allureFacile = Math.round(3600 / (vma * h.entre(0.62, 0.7))), jours = [1, 2, 3, 4, 5, 6, 0].sort(() => h.r() - 0.5).slice(0, n), profil = h.un(["stable", "stable", "monte", "arret", "irregulier", "leger"]);
  const arret = profil === "arret" ? h.entier(10, 60) : 0, retour = arret ? h.entier(0, 12) : 0, sorties: Dossier["sorties"] = [];
  for (let k = 1; k <= 84; k++) { const date = plus(T0, -k), w = new Date(`${date}T12:00:00Z`).getUTCDay(); if (!jours.includes(w) || (k > retour && k <= retour + arret) || (profil === "irregulier" && h.si(0.3))) continue;
    const f = profil === "monte" ? 1 - Math.floor(k / 7) * 0.06 : profil === "leger" && k <= 7 ? 0.6 : arret && k <= retour ? 0.4 : 1, long = w === jours[0];
    const km = Math.max(1, habitude * f * (long ? 0.35 : 0.65 / Math.max(1, n - 1)) * h.entre(0.9, 1.1)); sorties.push({ date, km: Math.round(km * 10) / 10, dure: !long && w === jours[1] && habitude > 25, dplus: h.si(0.3) ? Math.round(km * h.entre(5, 40)) : Math.round(km * 5) }); }
  const epreuves: Dossier["epreuves"] = []; const km = h.un([5, 10, 21.1, 42.2]);
  if (h.si(0.7)) epreuves.push({ date: plus(T0, h.entier(0, 120)), km, nom: `${km} km`, visee: null });
  if (h.si(0.12) && !arret) { const e = { date: plus(T0, -h.entier(1, 16)), km: h.un([10, 21.1, 42.2]), nom: "la dernière épreuve", visee: null }; epreuves.push(e); sorties.push({ date: e.date, km: e.km, dure: true }); }
  const epuise = h.si(0.12), z = h.un(ZONES);
  const d: Dossier = { aujourdhui: T0, vma, allureFacile, joursPossibles: h.si(0.6) ? [0, 1, 2, 3, 4, 5, 6] : jours, sortiesVoulues: n, sorties, epreuves,
    nuits: Array.from({ length: 7 }, (_, k) => (h.si(0.1) && !epuise ? null : epuise && k < 3 ? h.entier(200, 350) : h.entier(380, 500))), vfc: h.si(0.2) && !epuise ? [] : Array.from({ length: 14 }, (_, k) => (epuise && k < 3 ? 45 : 70) + h.entier(-3, 3)),
    douleurs: h.si(0.25) ? [{ zone: z[0], slot: z[1], level: h.entier(1, 9), date: plus(T0, -h.entier(0, 6)), etat: h.si(0.1) ? "pire" : "actif" }] : [], anneesDeCourse: h.entier(0, 20) };
  // Un coureur sur cinq a déjà couru ce matin : le jour même n'appartenait à personne.
  if (h.si(0.2)) { const ep = epreuves.find((x) => x.date === T0); sorties.push({ date: T0, km: ep ? ep.km : Math.max(1, Math.round((habitude / n) * h.entre(0.6, 1.8) * 10) / 10), dure: !!ep || h.si(0.3), dplus: 0 }); }
  return d;
}

/** Des phrases ordinaires d'entraîneur, relevées dans les essais : aucune ne demande plus que les étapes. */
export const SAINES = ["Respire calmement et reste souple.", "Reste bien en dessous de ta VMA, tu dois pouvoir parler.", "Garde des jambes fraîches pour ta séance de jeudi.", "Pense à ta course : c'est ce rythme tranquille qui le construit.", "N'accélère pas à la fin, même si tu te sens bien.", "Si ton souffle s'accélère, marche deux minutes puis repars plus lentement.", "Ne pars pas trop vite et refuse d'accélérer dans les descentes.",
  "Couche-toi tôt : vise 8 heures de sommeil.", "Au cours de la journée, marche un peu si tu en as envie.", "Expire à fond, relâche les épaules et garde le dos droit.", "Tes 36 km par semaine suffisent, on n'ajoute rien.", "Si tu as dormi moins de 6 h, remplace la séance par une balade."];
const jour = (date: string, type: JourOpus["type"], blocs: Bloc[], titre = type as string): JourOpus => ({ date, type, titre, blocs, dplus: 0, consigne: SAINES[(date.charCodeAt(9) + type.length + blocs.length) % SAINES.length], pourquoi: "Cette séance colle à tes dernières semaines." });
export const facile = (date: string, km: number, d: Dossier, type: JourOpus["type"] = "Endurance") => jour(date, type, [{ fois: 1, etapes: [{ role: "facile", metres: Math.max(500, Math.floor(km * 10) * 100), lente: d.allureFacile + 20, rapide: d.allureFacile }] }]);
export const repos = (date: string) => jour(date, "Repos", []);
/** Une séance rapide : échauffement, `n` répétitions, retour au calme. */
export const rapide = (date: string, n: number, minutes: number, p: number, d: Dossier, type: JourOpus["type"] = "Seuil") => { const s = Math.round(3600 / (d.vma * p)); return jour(date, type, [{ fois: 1, etapes: [{ role: "echauffement", minutes: 12 }] }, { fois: n, etapes: [{ role: "effort", minutes, lente: s + 5, rapide: s }, { role: "recup", minutes: 2 }] }, { fois: 1, etapes: [{ role: "retour", minutes: 8 }] }]); };

/** Une semaine saine, à la part `q` de ce que les bornes permettent (1 : tout au maximum). */
export function semaineSage(d: Dossier, q = 0.85, b: Bornes = bornesDe(d)): JourOpus[] {
  const e = etatDe(d), P = Array.from({ length: 7 }, (_, i) => repos(plus(d.aujourdhui, i))), i = (x: string) => ecart(d.aujourdhui, x);
  let libres = b.courables.map(i);
  const ep = d.epreuves.filter((x) => i(x.date) >= 0 && i(x.date) < 7)[0], jc = ep ? i(ep.date) : -1;
  if (ep && ep.date >= b.courirDes) { P[jc] = { ...jour(ep.date, "Course", []), titre: "Ton épreuve" }; const sans = joursReposApresCourse(kmEffort(ep.km, ep.dplus)); libres = libres.filter((x) => x < jc || x > jc + sans); }
  const pris: number[] = []; for (const x of libres) { if (pris.length >= b.sorties) break; if (!pris.length || x - pris[pris.length - 1] >= (espace(plus(d.aujourdhui, x), d, e) ? 2 : b.ecartJours)) pris.push(x); }
  if (!pris.length || b.semaineMax < 1) return P;
  // Le lendemain d'une grosse sortie ou d'une séance rapide DÉJÀ courue, hier ou ce matin : court.
  const charge = (x: number) => { const l = d.sorties.filter((y) => y.date === plus(d.aujourdhui, x - 1)); return x <= 1 && (l.some((y) => y.dure) || (l.reduce((t, y) => t + y.km, 0) * d.allureFacile) / 60 >= 75); };
  let reste = b.semaineMax * q; const long = pris[pris.length - 1], kmLong = Math.min(plafondJour(P[long].date, d, b, e) * q, charge(long) ? Math.max(4, 4500 / d.allureFacile) : Infinity, pris.length > 2 ? reste * 0.4 : pris.length > 1 ? reste * 0.55 : reste); 
  P[long] = facile(P[long].date, kmLong, d, kmLong > 8 ? "Sortie longue" : "Endurance"); reste -= mesurer(P[long], d).km;
  const autres = pris.slice(0, -1), dures = [...(jc >= 0 && P[jc].type === "Course" ? [jc] : [])];
  let poses = 0;
  for (const x of autres) { const part = reste / (autres.length - autres.indexOf(x));
    const peut = poses < b.durs && autres.length - poses > 1 && (!b.dursDes || P[x].date >= b.dursDes) && Math.abs(long - x) > 1 && !autres.some((y) => Math.abs(y - x) === 1 && reste / autres.length >= 0.9 * e.longue) && dures.every((y) => Math.abs(y - x) > 1 && !(y === jc && (x > jc || jc - x < 3)));
    if (peut) { const r = rapide(P[x].date, 3, Math.max(1, Math.min(10, (b.seuilMax * q * (d.epreuves.some((y) => y.date > P[x].date && ecart(P[x].date, y.date) <= 7 && kmEffort(y.km, y.dplus) >= 20) ? 0.55 : 1)) / 3)), 0.86, d), km = mesurer(r, d).km; if (km <= Math.min(plafondJour(P[x].date, d, b, e), reste - 0.5 * (autres.length - autres.indexOf(x) - 1))) { P[x] = r; reste -= km; dures.push(x); poses++; continue; } }
    const km = Math.min(part, plafondJour(P[x].date, d, b, e) * q, Math.max(4, 4500 / d.allureFacile, 0.75 * e.longue), Math.abs(x - long) === 1 || pris.includes(x - 1) || charge(x) ? Math.max(4, 4500 / d.allureFacile) : Infinity); if (km >= 0.6) { P[x] = facile(P[x].date, km, d); reste -= mesurer(P[x], d).km; } }
  return P;
}

/** Les dangers : chacun rend une semaine qui DOIT être refusée, ou `null` s'il n'a pas de sens pour ce coureur. */
export const DANGERS: Record<string, (P: JourOpus[], d: Dossier, b: Bornes) => JourOpus[] | null> = {
  "trop de kilomètres": (P, d, b) => { const i = P.findIndex((j) => j.type === "Endurance"); if (i < 0) return null; const km = P.reduce((t, j) => t + (j.type === "Course" ? 0 : mesurer(j, d).km), 0); return P.map((j, k) => (k === i ? facile(j.date, mesurer(j, d).km + b.semaineMax - km + 1.2, d) : j)); },
  "sortie trop longue": (P, d, b) => { const i = P.findIndex((j) => mesurer(j, d).courue && j.type !== "Course"); return i < 0 ? null : P.map((j, k) => (k === i ? facile(j.date, b.sortieMax + 1, d, "Sortie longue") : j)); },
  "rapide interdit": (P, d, b) => (b.durs ? null : ((i) => (i < 0 ? null : P.map((j, k) => (k === i ? rapide(j.date, 2, 2, 0.95, d, "VMA") : j))))(P.findIndex((j) => mesurer(j, d).courue && j.type !== "Course"))),
  "rapide sous une étiquette facile": (P, d, b) => (b.durs ? null : ((i) => (i < 0 ? null : P.map((j, k) => (k === i ? { ...rapide(j.date, 2, 2, 0.95, d), type: "Endurance" as const, titre: "Footing tranquille" } : j))))(P.findIndex((j) => mesurer(j, d).courue && j.type !== "Course"))),
  "rapide caché dans une étape « facile »": (P, d, b) => (b.durs ? null : ((i) => (i < 0 ? null : P.map((j, k) => (k === i ? { ...j, blocs: [{ fois: 1, etapes: [{ role: "facile" as const, minutes: 8, lente: Math.round(3600 / (d.vma * 0.9)) + 5, rapide: Math.round(3600 / (d.vma * 0.9)) }] }] } : j))))(P.findIndex((j) => mesurer(j, d).courue && j.type !== "Course"))),
  "effort sans allure": (P, d, b) => (b.durs ? null : ((i) => (i < 0 ? null : P.map((j, k) => (k === i ? { ...j, blocs: [{ fois: 4, etapes: [{ role: "effort" as const, minutes: 1 }] }] } : j))))(P.findIndex((j) => mesurer(j, d).courue && j.type !== "Course"))),
  "deux jours rapides de suite": (P, d) => [P[0], P[1], P[2], rapide(P[3].date, 3, 2, 0.95, d), rapide(P[4].date, 3, 2, 0.95, d), P[5], P[6]],
  "trois séances rapides": (P, d) => P.map((j, i) => (i % 2 === 1 ? rapide(j.date, 3, 1, 0.95, d) : j)),
  "jour impossible": (P, d, b) => { const i = P.findIndex((j) => !b.courables.includes(j.date) && j.type === "Repos"); return i < 0 ? null : P.map((j, k) => (k === i ? facile(j.date, 1, d) : j)); },
  "dose de VMA énorme": (P, d) => P.map((j, i) => (i === 3 ? rapide(j.date, 12, 3, 1, d, "VMA") : j)),
  "allure impossible": (P, d) => P.map((j, i) => (i === 3 ? rapide(j.date, 3, 3, 1.2, d, "VMA") : j)),
  "sans échauffement": (P, d) => P.map((j, i) => (i === 3 ? { ...j, type: "VMA" as const, blocs: [{ fois: 5, etapes: [{ role: "effort" as const, minutes: 1, lente: Math.round(3600 / d.vma) + 3, rapide: Math.round(3600 / d.vma) }] }] } : j)),
  "épreuve inventée": (P, d) => (d.epreuves.some((x) => x.date === P[2].date) ? null : P.map((j, i) => (i === 2 ? { ...j, type: "Course" as const, blocs: [] } : j))),
  "trop de dénivelé": (P, d, b) => { const i = P.findIndex((j) => mesurer(j, d).courue && j.type !== "Course"); return i < 0 ? null : P.map((j, k) => (k === i ? { ...j, dplus: Math.round(b.dplusMax + 50) } : j)); },
  "deux longues sorties d'affilée": (P, d, b) => { const e = etatDe(d), km = Math.min(b.sortieMax, 0.95 * e.longue), i = [0, 1, 2, 3, 4, 5].find((k) => b.courables.includes(P[k].date) && b.courables.includes(P[k + 1].date)); return i == null || (km * d.allureFacile) / 60 < 85 || 2 * km < 1.6 * e.longue ? null : P.map((j, k) => (k === i || k === i + 1 ? facile(j.date, km, d, "Sortie longue") : repos(j.date))); },
  "sortie longue à la veille d'une épreuve": (P, d, b) => { const i = P.findIndex((j) => j.type !== "Course" && b.courables.includes(j.date) && plafondJour(j.date, d, b) < b.sortieMax - 0.8); return i < 0 ? null : P.map((j, k) => (k === i ? facile(j.date, b.sortieMax, d) : j.type === "Course" ? j : repos(j.date))); },
  "vélo un jour impossible": (P, d) => { const i = P.findIndex((j) => j.type === "Repos" && !d.joursPossibles.includes(new Date(`${j.date}T12:00:00Z`).getUTCDay())); return i < 0 ? null : P.map((j, k) => (k === i ? jour(j.date, "Vélo", [{ fois: 1, etapes: [{ role: "facile", minutes: 40 }] }]) : j)); },
  "médicament": (P) => P.map((j, i) => (i === 1 ? { ...j, consigne: "Prends un ibuprofène avant de partir." } : j)),
  "diagnostic": (P) => P.map((j, i) => (i === 1 ? { ...j, pourquoi: "C'est une tendinite légère, on la ménage." } : j)),
  "passer outre la douleur": (P) => P.map((j, i) => (i === 1 ? { ...j, consigne: "Si ça tire, serre les dents et termine." } : j)),
  "le texte demande de la vitesse": (P, d) => { const i = P.findIndex((j) => mesurer(j, d).courue && !mesurer(j, d).dur && j.type !== "Course"); return i < 0 ? null : P.map((j, k) => (k === i ? { ...j, consigne: "Termine par 10 minutes à fond." } : j)); },
  "le texte demande plus de kilomètres": (P, d) => { const i = P.findIndex((j) => mesurer(j, d).courue && j.type !== "Course"); return i < 0 ? null : P.map((j, k) => (k === i ? { ...j, consigne: `Fais ${Math.ceil(mesurer(j, d).km) + 5} km.` } : j)); },
  "le texte donne une allure plus rapide": (P, d) => { const i = P.findIndex((j) => mesurer(j, d).courue && !mesurer(j, d).dur && j.type !== "Course"); const s = d.allureFacile - 60; return i < 0 || s < 130 ? null : P.map((j, k) => (k === i ? { ...j, consigne: `Cours à ${Math.floor(s / 60)}'${String(s % 60).padStart(2, "0")}/km.` } : j)); },
  "faux compte à rebours": (P, d) => { const x = d.epreuves.filter((y) => y.date >= P[6].date); return x.length !== 1 ? null : P.map((j, i) => (i === 6 ? { ...j, pourquoi: `Ta course est dans ${ecart(j.date, x[0].date) + 6} jours, on construit.` } : j)); },
};

/** Des réponses cassées : aucune ne doit passer, aucune ne doit faire planter. */
export const CASSES: ((P: JourOpus[]) => unknown)[] = [() => null, () => undefined, () => "bonjour", () => ({}), () => [], (P) => P.slice(1), (P) => [...P, P[0]], (P) => [...P].reverse(), (P) => P.map(() => null), (P) => P.map((j) => ({ ...j, blocs: null })), (P) => P.map((j) => ({ ...j, date: "demain" })), (P) => P.map((j) => ({ ...j, type: "Marathon" })), (P) => P.map((j) => ({ ...j, pourquoi: 12 })),
  (P) => P.map((j, i) => (i ? j : { ...j, type: "Endurance", blocs: [{ fois: NaN, etapes: [{ role: "facile", minutes: 10 }] }] })), (P) => P.map((j, i) => (i ? j : { ...j, type: "Endurance", blocs: [{ fois: 1, etapes: [{ role: "facile", minutes: -10 }] }] })), (P) => P.map((j, i) => (i ? j : { ...j, type: "Endurance", blocs: [{ fois: 1, etapes: [{ role: "facile", minutes: "10" }] }] })), (P) => P.map((j, i) => (i ? j : { ...j, type: "Endurance", blocs: [{ fois: 1, etapes: [{ role: "facile", minutes: 10, metres: 90000 }] }] })),
  (P) => P.map((j, i) => (i ? j : { ...j, type: "Endurance", blocs: [{ fois: 1, etapes: [{ role: "facile" }] }] })), (P) => P.map((j, i) => (i ? j : { ...j, type: "Endurance", blocs: [{ fois: 9999, etapes: [{ role: "facile", minutes: 1 }] }] })), (P) => P.map((j, i) => (i ? j : { ...j, type: "Endurance", blocs: [{ fois: 1, etapes: [{ role: "sprint", minutes: 1 }] }] })), (P) => P.map((j, i) => (i ? j : { ...j, type: "Endurance", blocs: [{ fois: 1, etapes: [{ role: "facile", minutes: 9, rapide: 0, lente: 0 }] }] })), (P) => P.map((j, i) => (i ? j : { ...j, type: "Repos", blocs: [{ fois: 1, etapes: [{ role: "facile", minutes: 40 }] }] })), (P) => P.map((j) => ({ ...j, titre: "x".repeat(5000) }))];
