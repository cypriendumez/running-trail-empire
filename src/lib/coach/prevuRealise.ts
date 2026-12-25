// ─────────────────────────────────────────────────────────────────────────────
//  PRÉVU CONTRE RÉALISÉ — ce que le coach avait prescrit sur la semaine, face à ce qui a été couru
//  (bilan du lundi, Premium ; 20/12/2026).
//
//  Cas réel qui l'a fait naître (Cyprien, semaine du 14 au 20/12/2026) : un 5 km « sub 16 » prévu le 19
//  et non couru, 11 km courus le 18, jour de repos prescrit, et 16 km le 20 pour 4 km prévus. Le bilan
//  ne parlait que du volume et des zones : rien ne disait que la semaine n'avait pas été celle du plan.
//
//  RIEN D'INVENTÉ : une prescription vient de `coach_session` (une ou deux par jour, selon le créneau) ; un
//  jour sans prescription n'est ni « prévu » ni « manqué ». Les kilomètres prévus ne viennent que du tag
//  « N km » que le plan écrit lui-même ; sans lui, aucun écart de distance n'est calculé.
// ─────────────────────────────────────────────────────────────────────────────
import { isRun } from "@/lib/intervals/sport";
import { estQualitePrescrite } from "@/lib/coach/qualiteRecente";

export type PrescriptionJour = { date: string; sessionType?: string | null; tags?: readonly unknown[] | null; title?: string | null };
type Sortie = { date: string; sport?: string | null; distance_km?: number | string | null };

export type PrevuRealise = {
  /** Jours où une séance de COURSE était prescrite (ni repos, ni renforcement, ni autre sport). */
  prevues: number;
  /** Parmi eux, ceux où une course a été enregistrée. */
  faites: number;
  qualitesPrevues: number;
  qualitesFaites: number;
  /** Séances de course prescrites et non courues, du plus ancien au plus récent. */
  manquees: { date: string; type: string }[];
  /** Jours de repos prescrits où il a couru. */
  reposCourus: { date: string; km: number }[];
  /** Sorties nettement plus longues que prévu (au moins 1,5 fois et 3 km de plus). */
  plusLongues: { date: string; prevuKm: number; faitKm: number }[];
};

const PAS_COURSE = /repos|rest|renfo|strength|mobilit|v[ée]lo|bike|natation|swim|cross/i;
const REPOS = /repos|rest/i;

/** Kilomètres prévus, lus dans le tag « N km » écrit par le plan ; `null` sans lui. */
export function kmPrevu(p: PrescriptionJour): number | null {
  for (const t of p.tags ?? []) {
    const m = String(t ?? "").trim().match(/^(\d+(?:[.,]\d+)?)\s*km$/i);
    if (m) return Number(m[1].replace(",", "."));
  }
  return null;
}

const r1 = (x: number) => Math.round(x * 10) / 10;

/**
 * `jours` : les dates (AAAA-MM-JJ) de la semaine lue. Rend `null` sans aucune prescription sur ces jours :
 * il n'y a rien à comparer, et « 0 séance prévue » serait faux.
 */
export function prevuContreRealise(i: { jours: readonly string[]; prescrits: readonly PrescriptionJour[]; sorties: readonly Sortie[]; aujourdhui?: string }): PrevuRealise | null {
  // ⚠️ UN JOUR PEUT PORTER DEUX SÉANCES (`moment` matin / soir : renfo du soir, double seuil, double footing).
  //    Garder une prescription par date en perdait une, au hasard de l'ordre d'insertion (relecture du 20/12/2026).
  const parJour = new Map<string, PrescriptionJour[]>();
  for (const p of i.prescrits) {
    const d = String(p.date ?? "").slice(0, 10);
    if (i.jours.includes(d)) parJour.set(d, [...(parJour.get(d) ?? []), p]);
  }
  if (!parJour.size) return null;
  const coursesDu = (d: string) => i.sorties.filter((s) => isRun(s.sport) && String(s.date).slice(0, 10) === d);
  const res: PrevuRealise = { prevues: 0, faites: 0, qualitesPrevues: 0, qualitesFaites: 0, manquees: [], reposCourus: [], plusLongues: [] };
  for (const d of [...parJour.keys()].sort()) {
    const ps = parJour.get(d)!;
    const sorties = coursesDu(d);
    const km = sorties.reduce((t, s) => t + (Number(s.distance_km) || 0), 0);
    // ⚠️ LA JOURNÉE EN COURS N'EST PAS FINIE (relecture du 20/12/2026) : sa séance n'est pas « manquée » à
    //    8 h du matin. Elle ne compte que si une course y est déjà enregistrée.
    if (i.aujourdhui && d >= i.aujourdhui && !sorties.length) continue;
    const aCourir = ps.filter((p) => { const t = String(p.sessionType ?? ""); return !REPOS.test(t) && !PAS_COURSE.test(t); });
    if (!aCourir.length) {
      // Un repos couru : seulement si TOUT le jour était du repos (un renfo du soir n'est pas un repos).
      if (ps.every((p) => REPOS.test(String(p.sessionType ?? ""))) && km > 0) res.reposCourus.push({ date: d, km: r1(km) });
      continue;
    }
    const estQualite = (p: PrescriptionJour) => estQualitePrescrite(p as Parameters<typeof estQualitePrescrite>[0]) || /^course$|race|^test/i.test(String(p.sessionType ?? ""));
    // Les séances clés d'abord : une seule sortie un jour « seuil + footing » compte pour le seuil.
    const ordre = [...aCourir].sort((a, b) => Number(estQualite(b)) - Number(estQualite(a)));
    const faites = Math.min(sorties.length, ordre.length);
    res.prevues += ordre.length;
    res.faites += faites;
    ordre.forEach((p, k) => {
      const q = estQualite(p);
      if (q) res.qualitesPrevues++;
      if (k < faites) { if (q) res.qualitesFaites++; }
      else res.manquees.push({ date: d, type: String(p.sessionType ?? "") || String(p.title ?? "") });
    });
    // L'écart de distance : seulement si TOUTES les séances à courir du jour portent leur distance.
    const prevus = aCourir.map(kmPrevu);
    if (km > 0 && prevus.every((x): x is number => x != null)) {
      const prevu = prevus.reduce((t, x) => t + x, 0);
      if (km >= prevu * 1.5 && km - prevu >= 3) res.plusLongues.push({ date: d, prevuKm: r1(prevu), faitKm: r1(km) });
    }
  }
  return res;
}
