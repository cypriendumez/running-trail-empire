// ─────────────────────────────────────────────────────────────────────────────
//  DEUX SIGNAUX DE RÉCUPÉRATION QUE LE COACH NE VOYAIT PAS
//
//  Mesuré sur les 55 nuits réelles du compte de l'éditeur, ces deux règles ajoutent
//  3 déclenchements que l'ancien code laissait passer — et à chaque fois il disait
//  « fonce » :
//
//  1. DETTE DE SOMMEIL. L'ancienne règle ne regardait QUE la nuit dernière. Un athlète
//     qui dort 3 h 23, puis 5 h 13, puis 6 h 51 finit sa 3ᵉ nuit « correcte » : aucun
//     signal, alors qu'il lui manque 4,4 h de sommeil. (Cas réels : 14/06 et 03/08.)
//
//  2. CHUTE AIGUË DE VFC. L'ancienne règle comparait la moyenne de 7 jours aux 7 jours
//     précédents. Une seule mauvaise matinée ne déplace presque pas une moyenne de 7 j :
//     le 17/06, VFC à 76 contre une base à 103 (−27 %) et la tendance hebdomadaire était
//     … EN HAUSSE. Le coach donnait donc le feu vert le matin le plus dégradé du mois.
//
//  Aucune de ces fonctions n'invente : quand la donnée manque ou est trop maigre pour
//  conclure, elles renvoient `null` et l'appelant n'affiche rien.
// ─────────────────────────────────────────────────────────────────────────────

/** Une nuit telle que la montre la fournit. `total_sleep_min` peut manquer. */
export type Nuit = { date: string; total_sleep_min: number | null };
/** Une mesure de variabilité cardiaque. `hrv_ms` peut manquer. */
export type MesureVfc = { date: string; hrv_ms: number | null };

/** Nombre de nuits sur lesquelles la dette se cumule. */
export const NUITS_DETTE = 3;
/** Dette à partir de laquelle la tolérance à l'intensité est atteinte : 2 h 30 cumulées. */
export const DETTE_MIN = 150;
/** Sous ce nombre de nuits mesurées, on ne connaît pas l'habitude de l'athlète. */
export const NUITS_HABITUDE_MIN = 7;
/** Chute d'un matin, en % sous sa propre base, qui vaut un avertissement. */
export const CHUTE_VFC_PCT = 20;
/** Sous ce nombre de mesures, la « base » n'en est pas une. */
export const BASE_VFC_MIN = 5;
/** Au-delà, la mesure est trop vieille pour décrire l'état d'AUJOURD'HUI. */
export const FRAICHEUR_JOURS = 2;

const NOMBRE = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** Écart en jours entre deux dates CIVILES (aucun fuseau : on compare des calendriers). */
export function ecartJours(a: string, b: string): number | null {
  const ta = Date.parse(a.slice(0, 10) + "T12:00:00Z");
  const tb = Date.parse(b.slice(0, 10) + "T12:00:00Z");
  if (!Number.isFinite(ta) || !Number.isFinite(tb)) return null;
  return Math.round((ta - tb) / 86400000);
}

/**
 * Durée de sommeil HABITUELLE de l'athlète : la médiane de ses nuits mesurées.
 * Surtout pas une norme de 8 h — celui qui vit à 6 h 30 serait en « dette » chaque jour,
 * et un signal qui s'allume tous les jours ne signale plus rien.
 */
export function dureeHabituelle(nuits: readonly Nuit[]): number | null {
  const d = nuits.map((n) => NOMBRE(n.total_sleep_min)).filter((x): x is number => x != null && x > 0).sort((a, b) => a - b);
  if (d.length < NUITS_HABITUDE_MIN) return null;
  const m = Math.floor(d.length / 2);
  return d.length % 2 ? d[m] : (d[m - 1] + d[m]) / 2;
}

export type Dette = { manqueMin: number; nuits: number; habituelMin: number };

/**
 * Dette accumulée sur les {@link NUITS_DETTE} nuits qui précèdent `jourRef` (incluse).
 * Exige les 3 nuits : deux nuits mesurées et un trou ne disent pas si la 3ᵉ fut courte.
 */
export function detteSommeil(nuits: readonly Nuit[], jourRef: string, habituelMin?: number | null): Dette | null {
  const habituel = NOMBRE(habituelMin ?? dureeHabituelle(nuits));
  if (habituel == null || habituel <= 0) return null;
  const fenetre: number[] = [];
  for (const n of nuits) {
    const ecart = n.date ? ecartJours(jourRef, n.date) : null;
    if (ecart == null || ecart < 0 || ecart >= NUITS_DETTE) continue;
    const min = NOMBRE(n.total_sleep_min);
    if (min == null) continue;
    fenetre.push(min);
  }
  if (fenetre.length < NUITS_DETTE) return null;
  const manque = fenetre.reduce((s, x) => s + (habituel - x), 0);
  if (manque < DETTE_MIN) return null;
  return { manqueMin: Math.round(manque), nuits: fenetre.length, habituelMin: Math.round(habituel) };
}

export type ChuteVfc = { valeur: number; base: number; chutePct: number; date: string };

/**
 * Chute d'UN matin sous sa propre base (moyenne des 7 jours qui le précèdent).
 * Complète la tendance hebdomadaire sans la remplacer : l'une voit la fatigue qui
 * s'installe, l'autre le matin où le corps dit non.
 */
export function chuteVfc(serie: readonly MesureVfc[], jourRef: string): ChuteVfc | null {
  const pts = serie
    .map((h) => ({ date: String(h.date ?? "").slice(0, 10), ms: NOMBRE(h.hrv_ms) }))
    .filter((h): h is { date: string; ms: number } => h.ms != null && h.ms > 0 && h.date.length === 10);
  if (!pts.length) return null;
  // La plus récente, à condition qu'elle décrive encore aujourd'hui.
  let dernier = pts[0];
  for (const p of pts) if (p.date > dernier.date) dernier = p;
  const age = ecartJours(jourRef, dernier.date);
  if (age == null || age < 0 || age > FRAICHEUR_JOURS) return null;
  const base = pts.filter((p) => { const e = ecartJours(dernier.date, p.date); return e != null && e >= 1 && e <= 7; }).map((p) => p.ms);
  if (base.length < BASE_VFC_MIN) return null;
  const moyenne = base.reduce((a, b) => a + b, 0) / base.length;
  if (!(moyenne > 0)) return null;
  const chute = (1 - dernier.ms / moyenne) * 100;
  if (chute < CHUTE_VFC_PCT) return null;
  return { valeur: Math.round(dernier.ms), base: Math.round(moyenne), chutePct: Math.round(chute), date: dernier.date };
}

// ─────────────────────────────────────────────────────────────────────────────
//  LA RÈGLE DU SOMMEIL ET DE LA VFC (21/12/2026, spécification du directeur scientifique)
//
//   · UNE mauvaise nuit change AUJOURD'HUI, rien d'autre (sauf nuit très courte : 2 h 30 sous son
//     habitude font déjà une dette, qui compte trois jours) ;
//   · PLUSIEURS nuits (dette, ou deux mauvaises sur trois) retirent de l'intensité à la SEMAINE,
//     APRÈS les plafonds du plan : une séance de moins, ou la dernière raccourcie d'un tiers ;
//   · la VFC se lit en TENDANCE, sur assez de mesures ; trop peu de mesures ne décide de rien.
//
//  Cas réel qui l'a fait écrire : une montre portée une nuit sur deux. Trois mesures contre quatre
//  donnaient « VFC sous sa base », la semaine perdait ses séances de qualité et une sortie longue
//  SIX JOURS plus tard passait de 11 à 9 km, le matin d'une bonne nuit et d'une VFC normale.
//
//  6 h, score 60, 2 nuits sur 3, 14 h et 20 h sont des CONVENTIONS de Pacevo, pas des seuils publiés.
// ─────────────────────────────────────────────────────────────────────────────

/** Une nuit telle que la montre la fournit, score compris. */
export type NuitNotee = Nuit & { sleep_score?: number | null };

/** Score sous 60, ou moins de 6 h. Une valeur absente ne prouve rien. */
export function nuitDegradee(n: { sleep_score?: number | null; total_sleep_min?: number | null } | null | undefined): boolean {
  if (!n) return false;
  const score = NOMBRE(n.sleep_score), min = NOMBRE(n.total_sleep_min);
  return (score != null && score < 60) || (min != null && min < 360);
}

/** Le jour où finissent les trois nuits à juger : aujourd'hui, ou hier si la nuit n'est pas encore arrivée. */
export function jourDesNuits(nuits: readonly NuitNotee[], aujourdhui: string): string {
  if (nuits.some((n) => ecartJours(aujourdhui, String(n.date ?? "")) === 0)) return aujourdhui;
  const d = new Date(`${aujourdhui}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

/** Au moins deux nuits dégradées sur les trois qui finissent à `jourRef`. */
export function nuitsRepetees(nuits: readonly NuitNotee[], jourRef: string): boolean {
  const vues = new Set<number>();
  for (const n of nuits) {
    const e = ecartJours(jourRef, String(n.date ?? ""));
    if (e != null && e >= 0 && e < NUITS_DETTE && nuitDegradee(n)) vues.add(e);
  }
  return vues.size >= 2;
}

/** Mesures exigées sur les 7 derniers jours, puis sur les 21 qui les précèdent. */
export const VFC_RECENTES_MIN = 4;
export const VFC_REFERENCE_MIN = 7;
/** La zone normale, en % autour de la référence (la même que `ZONE_NORMALE_VFC`, lib/health/vfc). */
export const VFC_ZONE_PCT = 6;

export type TendanceVfc = { sens: "baisse" | "hausse" | "stable" | null; recentes: number; reference: number };

/**
 * La tendance : moyenne des jours 0 à 6 contre celle des jours 7 à 27. `sens` null = pas assez de
 * mesures, donc ni malus ni bonus.
 *
 * Une matinée normale ne lève pas une baisse (elle ne prouve rien seule). Les DEUX dernières mesures
 * revenues dans la zone, en trois jours au plus, la lèvent, sauf si le sommeil reste mauvais.
 */
export function tendanceVfc(serie: readonly MesureVfc[], jourRef: string, sommeilMauvais: boolean): TendanceVfc {
  const pts = serie.map((h) => ({ e: ecartJours(jourRef, String(h.date ?? "")), ms: NOMBRE(h.hrv_ms) }))
    .filter((p): p is { e: number; ms: number } => p.e != null && p.e >= 0 && p.e < 28 && p.ms != null && p.ms > 0)
    .sort((a, b) => a.e - b.e);
  const recentes = pts.filter((p) => p.e < 7), ref = pts.filter((p) => p.e >= 7);
  const rend = (sens: TendanceVfc["sens"]) => ({ sens, recentes: recentes.length, reference: ref.length });
  if (recentes.length < VFC_RECENTES_MIN || ref.length < VFC_REFERENCE_MIN) return rend(null);
  const moy = (l: { ms: number }[]) => l.reduce((s, p) => s + p.ms, 0) / l.length;
  const base = moy(ref), pct = (moy(recentes) / base - 1) * 100;
  if (pct > VFC_ZONE_PCT) return rend("hausse");
  if (pct >= -VFC_ZONE_PCT) return rend("stable");
  const revenue = !sommeilMauvais && recentes.slice(0, 2).every((p) => p.e <= 3 && p.ms >= base * (1 - VFC_ZONE_PCT / 100));
  return rend(revenue ? "stable" : "baisse");
}

/**
 * JUSQU'À QUELLE HEURE UNE NUIT ARRIVÉE TARD CHANGE LA JOURNÉE (heure du coureur). Beaucoup de montres
 * n'envoient la nuit qu'à la première ouverture de leur application, à 10 h, 14 h ou le soir.
 *  · avant 14 h : la séance se recale, dans les deux sens ;
 *  · de 14 h à 20 h : seulement si elle devient plus facile (on ne durcit pas une journée entamée) ;
 *  · après 20 h : aujourd'hui ne bouge plus ; la nuit compte dans les trois dernières, demain.
 */
export function porteeNuitTardive(heure: number): "libre" | "plus_facile" | "demain" {
  return heure < 14 ? "libre" : heure < 20 ? "plus_facile" : "demain";
}

/** Le coût d'une séance, pour dire si une autre est plus facile. Type inconnu : comme un footing. */
export function duretePrevue(s: { type?: string | null; title?: string | null }): number {
  const t = String(s.type ?? "");
  // Le test VMA (« 6 min à fond ») comptait comme un footing : la nuit courte reçue après 14 h le laissait en place (29/12/2026).
  if (/^Test$/i.test(t)) return 4;
  if (/VMA|Seuil|Spécifique|Sortie longue|Course/i.test(t)) return /\(allégée\)\s*$/.test(String(s.title ?? "")) ? 3 : 4;
  if (/Repos|Renfo/i.test(t)) return 0;
  return /Récup/i.test(t) ? 1 : 2;
}
