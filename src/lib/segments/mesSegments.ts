// ─────────────────────────────────────────────────────────────────────────────
//  LES SEGMENTS D'UN COUREUR, CALCULÉS SUR SES SEULES COURSES (25/12/2026).
//
//  ⚠️ CE QUI N'ALLAIT PAS. La page promettait une détection automatique que rien ne lançait :
//  elle avait tourné UNE fois, à la main, le 13/08/2026. Et les segments trouvés ce jour-là
//  étaient montrés à tous les coureurs sous « ton historique », alors qu'ils venaient d'un autre.
//
//  Le calcul se fait à la LECTURE, comme les trophées : rien à déclencher, donc rien à oublier,
//  et une séance supprimée emporte ses passages. Personne ne voit les segments d'un autre : on ne
//  lit que ses propres lignes, avec SA session (la RLS s'applique), jamais la clé de service.
//
//  Ce qui coûte (les temps, qui demandent la trace complète) est gardé dans SA ligne
//  `notifications` de type `mes_segments` : privée, effacée avec le compte, jamais affichée dans
//  le panneau (liste blanche `TYPES_NOTIFIES`). Une course de plus = une seule trace à relire.
// ─────────────────────────────────────────────────────────────────────────────
import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { isRun } from "@/lib/intervals/sport";
import { arrondiPosition } from "@/lib/geo/arrondi";
import { communeDuPoint } from "@/lib/geo/commune";
import { journaliserEchecUneFois, causeStable } from "@/lib/journal/echecServeur";
import { decodePolyline, elevationGain, encodePolyline, type TrackPoint } from "./geo";
import { detecter, modeleDe, passages, preparer, PASSAGES_MIN, type Point, type Trace } from "./moteur";

export const TYPE_MEMOIRE = "mes_segments";
/** Les courses regardées : les cent dernières avec un GPS, sur un an au plus. */
export const COURSES_MAX = 100;
const FENETRE_JOURS = 365;
const LOT_TRACES = 25;
/** À augmenter quand le moteur change : les segments gardés sont alors recalculés. */
const VERSION = 1;

type Garde = {
  id: string; polyline: string; distance: number;
  /** Le numéro affiché, gardé à vie : « Segment 3 » ne devient pas « Segment 2 » quand un autre part. */
  numero: number;
  /** "" : hors de France. Absent : pas encore su (service en panne), redemandé le lendemain de `essai`. */
  commune?: string;
  essai?: string;
  /** Absent : aucune trace n'a donné d'altitude, donc inconnu, jamais « plat ». */
  montee?: number;
};
type Memoire = {
  v: number;
  /** Les courses sur lesquelles le calcul a porté ; identiques = rien à refaire. */
  signature: string;
  segments: Garde[];
  /** Le prochain numéro : jamais réutilisé, « Segment 1 » ne désignera pas un jour une autre rue. */
  suivant: number;
  /** Par segment, puis par trace (`cleDe`) : les secondes, ou null si la trace n'a pas de temps exploitable. */
  temps: Record<string, Record<string, number | null>>;
};

export type PassageVu = { seance: string; date: string; secondes: number };
export type MonSegment = {
  id: string; numero: number; polyline: string; distance_m: number; commune: string | null; montee_m: number | null;
  /** Un par séance (le meilleur), du plus récent au plus ancien. */
  passages: PassageVu[];
};
/** `panne` n'est pas « aucun segment » : l'écran dit l'une ou l'autre. */
export type MesSegments = { etat: "ok"; segments: MonSegment[]; courses: number } | { etat: "panne" };

export type Seance = { id: string; date: string; sport: string | null; distance_km: number | null; duration_seconds: number | null; external_id: string | null };
/** Une séance et sa trace. Une trace remplacée n'a plus le même nombre de points : ses temps sont relus. */
type Course = Seance & { points: number };
const cleDe = (c: Course) => `${c.id}:${c.points}`;

/** Plus vite que 2 min 30 au kilomètre de moyenne (24 km/h) : une voiture ou un vélo oublié en « course ». */
const trajet = (s: Seance) => {
  const km = Number(s.distance_km) || 0, sec = Number(s.duration_seconds) || 0;
  return km > 0 && sec > 0 && sec / km < 150;
};

/**
 * La même course enregistrée par la montre ET le téléphone ne compte qu'une fois, même si leurs
 * distances diffèrent un peu. Deux séances de la même source le même jour sont, elles, deux vraies
 * séances. À appeler sur des séances QUI ONT UNE TRACE : sinon une ligne Polar sans tracé écarterait
 * la course du téléphone, la seule à en avoir un.
 */
export function sansDoublesEnregistrements<T extends Seance>(seances: T[]): T[] {
  const source = (s: T) => (s.external_id ? (/^(polar|garmin|hammerhead|wahoo):/.exec(s.external_id)?.[1] ?? "montre") : "telephone");
  const gardees: T[] = [];
  for (const s of [...seances].sort((a, b) => Number(!!b.external_id) - Number(!!a.external_id))) {
    const km = Number(s.distance_km) || 0;
    const double = gardees.some((g) => g.date === s.date && source(g) !== source(s) && km > 0
      && Math.abs((Number(g.distance_km) || 0) - km) / km <= 0.15);
    if (!double) gardees.push(s);
  }
  return gardees.sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
}

/** L'identifiant de la ligne se déduit du compte : deux visites en même temps écrivent la même ligne. */
export function idMemoire(userId: string): string {
  const h = createHash("sha256").update(`${TYPE_MEMOIRE}:${userId}`).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

class Panne extends Error {}
function lu<T>(r: { data: T | null; error: { code?: string; message?: string } | null }, quoi: string): T | null {
  if (r.error) throw new Panne(`${quoi} : ${r.error.code ?? "?"} ${causeStable(r.error)}`);
  return r.data;
}

const enTrace = (points: unknown): TrackPoint[] => (Array.isArray(points) ? points : []).map((p) => {
  const [lat, lon, t, alt] = p as [number, number, number, number | null];
  return { lat, lon, t, ...(typeof alt === "number" ? { alt } : {}) };
});

/**
 * @param sb   le client de SESSION du coureur
 * @param opts `jour` : aujourd'hui, AAAA-MM-JJ, dans le fuseau du coureur
 */
export async function mesSegments(
  sb: SupabaseClient,
  opts: { userId: string; jour: string; fetch?: typeof fetch },
): Promise<MesSegments> {
  try {
    return await calculer(sb, opts);
  } catch (e) {
    await journaliserEchecUneFois(null, {
      source: "segments", userId: opts.userId,
      message: e instanceof Panne ? e.message : `Calcul des segments en exception : ${causeStable(e)}`,
    });
    return { etat: "panne" };
  }
}

async function calculer(sb: SupabaseClient, { userId, jour, fetch: f }: { userId: string; jour: string; fetch?: typeof fetch }): Promise<MesSegments> {
  const depuis = new Date(Date.parse(`${jour}T00:00:00Z`) - FENETRE_JOURS * 86_400_000).toISOString().slice(0, 10);
  const [rSeances, rMemoire] = await Promise.all([
    sb.from("workouts").select("id, date, sport, distance_km, duration_seconds, external_id").eq("user_id", userId)
      .gte("date", depuis).lte("date", jour).order("date", { ascending: false }).order("id").limit(1000),
    sb.from("notifications").select("data").eq("id", idMemoire(userId)).eq("user_id", userId).maybeSingle(),
  ]);
  const seances = ((lu(rSeances, "Séances illisibles") ?? []) as Seance[]).filter((s) => isRun(s.sport) && !trajet(s));
  const gardee = (lu(rMemoire, "Segments gardés illisibles") as { data?: Memoire } | null)?.data;
  const avant: Memoire = gardee?.v === VERSION ? gardee : { v: VERSION, signature: "", segments: [], suivant: 1, temps: {} };

  // Les courses qui ont un GPS, par paquets : une adresse trop longue est refusée.
  let retenues: Course[] = [];
  for (let i = 0; i < seances.length && retenues.length < COURSES_MAX; i += 100) {
    const lot = seances.slice(i, i + 100);
    const lignes = (lu(await sb.from("activity_tracks").select("workout_id, point_count").eq("user_id", userId).eq("has_gps", true)
      .in("workout_id", lot.map((s) => s.id)), "Traces illisibles") ?? []) as { workout_id: string; point_count: number | null }[];
    const points = new Map(lignes.map((t) => [t.workout_id, t.point_count ?? 0]));
    retenues = sansDoublesEnregistrements([...retenues, ...lot.flatMap((s) => { const n = points.get(s.id); return n === undefined ? [] : [{ ...s, points: n }]; })]);
  }
  retenues = retenues.slice(0, COURSES_MAX);

  const signature = createHash("sha256").update(retenues.map(cleDe).join()).digest("hex").slice(0, 16);
  const inchange = signature === avant.signature;
  const aNommer = (s: Garde) => s.commune === undefined && s.essai !== jour;
  if (inchange && !avant.segments.some(aNommer)) return rendre(avant, retenues);

  const memoire: Memoire = inchange ? { ...avant } : await recalculer(sb, userId, avant, retenues, signature);
  // La commune, à 1 km près comme partout ailleurs. En panne, un seul essai par jour : la page n'attend pas à chaque visite.
  // Une seule demande par endroit : un coureur a souvent dix segments dans la même commune. Et deux essais
  // plutôt qu'un seul : le service met parfois 3 s à répondre, puis 0,1 s à la demande suivante (mesuré le 25/12/2026).
  let echec: string | null = null;
  const demandes = new Map<string, ReturnType<typeof communeDuPoint>>();
  const demander = (lat: number, lon: number) => {
    const cle = `${lat},${lon}`, essai = (delaiMs: number) => communeDuPoint(lat, lon, { fetch: f, delaiMs });
    if (!demandes.has(cle)) demandes.set(cle, essai(1200).then((r) => (r.echec?.passager ? essai(2500) : r)));
    return demandes.get(cle)!;
  };
  memoire.segments = await Promise.all(memoire.segments.map(async (s) => {
    if (!aNommer(s)) return s;
    const [p] = decodePolyline(s.polyline);
    const r = await demander(arrondiPosition(p.lat), arrondiPosition(p.lon));
    if (r.echec) { echec = r.echec.cause; return { ...s, essai: jour }; }
    return { ...s, commune: (r.nom ?? "").slice(0, 80) };
  }));
  if (echec) await journaliserEchecUneFois(null, { source: "segments", userId, message: `Commune des segments : ${causeStable(echec)}` });

  const { error } = await sb.from("notifications").upsert(
    { id: idMemoire(userId), user_id: userId, type: TYPE_MEMOIRE, title: "segments", body: "", read: true, data: memoire },
    { onConflict: "id" },
  );
  // Non gardé : le résultat reste juste, il sera seulement recalculé la prochaine fois.
  if (error) await journaliserEchecUneFois(null, { source: "segments", userId, message: `Segments non gardés : ${error.code ?? "?"} ${causeStable(error)}` });
  return rendre(memoire, retenues);
}

async function recalculer(sb: SupabaseClient, userId: string, avant: Memoire, retenues: Course[], signature: string): Promise<Memoire> {
  // 1. Le dessin de chaque course, bien plus léger que la trace, suffit pour savoir par où le coureur est passé.
  const traces = new Map<string, Trace>();
  const ids = retenues.map((s) => s.id);
  if (ids.length >= PASSAGES_MIN) {
    const lignes = (lu(await sb.from("activity_tracks").select("workout_id, polyline").eq("user_id", userId)
      .in("workout_id", ids), "Tracés illisibles") ?? []) as { workout_id: string; polyline: string | null }[];
    for (const l of lignes) if (l.polyline) traces.set(l.workout_id, preparer(decodePolyline(l.polyline).map((p) => ({ ...p, t: 0 }))));
  }
  const seancesSur = (reperes: Point[], distance: number) =>
    ids.filter((id) => { const t = traces.get(id); return !!t && passages(t, reperes, distance).length > 0; });

  // 2. Anciens et nouveaux concourent ensemble pour les douze places ; un ancien qui reste garde son nom.
  type Actif = { garde: Garde; reperes: Point[]; seances: string[] };
  const connus = avant.segments.map((garde) => ({ garde, reperes: modeleDe(decodePolyline(garde.polyline)).reperes, distance: garde.distance }));
  const { restent, nouveaux } = detecter([...traces.values()], connus);
  const actifs: Actif[] = restent.map((i) => ({ garde: { ...connus[i].garde }, reperes: connus[i].reperes, seances: seancesSur(connus[i].reperes, connus[i].distance) }));
  let suivant = avant.suivant;
  for (const n of nouveaux) {
    const polyline = encodePolyline(n.points);
    actifs.push({
      garde: { id: createHash("sha256").update(polyline).digest("hex").slice(0, 12), polyline, distance: Math.round(n.distance), numero: suivant++ },
      reperes: n.reperes, seances: seancesSur(n.reperes, n.distance),
    });
  }

  // 3. La trace complète, avec ses temps, des seules séances jamais chronométrées.
  const cles = new Map(retenues.map((r) => [r.id, cleDe(r)]));
  const temps: Memoire["temps"] = {};
  const aLire = new Map<string, Actif[]>();
  for (const a of actifs) {
    const dejaLus = avant.temps[a.garde.id] ?? {};
    temps[a.garde.id] = {};
    for (const s of a.seances) {
      const cle = cles.get(s)!;
      if (dejaLus[cle] !== undefined) temps[a.garde.id][cle] = dejaLus[cle];
      else aLire.set(s, [...(aLire.get(s) ?? []), a]);
    }
  }
  const liste = [...aLire.keys()];
  // Les paquets partent ensemble : l'un après l'autre, la première visite attendait quatre allers-retours.
  const lots = await Promise.all(Array.from({ length: Math.ceil(liste.length / LOT_TRACES) }, (_, i) =>
    sb.from("activity_tracks").select("workout_id, points").eq("user_id", userId).in("workout_id", liste.slice(i * LOT_TRACES, (i + 1) * LOT_TRACES))));
  for (const lot of lots) {
    const lignes = (lu(lot, "Temps des traces illisibles") ?? []) as { workout_id: string; points: unknown }[];
    for (const l of lignes) {
      const brut = enTrace(l.points), t = preparer(brut);
      for (const a of aLire.get(l.workout_id) ?? []) {
        // Sous 2 min 10 au kilomètre (le record du monde est à 2 min 11), le temps du GPS est faux.
        const bons = passages(t, a.reperes, a.garde.distance).filter((p) => p.secondes >= (a.garde.distance / 1000) * 130);
        temps[a.garde.id][cles.get(l.workout_id)!] = bons.length ? Math.min(...bons.map((p) => p.secondes)) : null;
        if (bons.length && a.garde.montee === undefined) {
          const d = t.points[bons[0].debut].t, fin = t.points[bons[0].fin].t;
          const portion = brut.filter((p) => p.t >= d && p.t <= fin);
          const montee = portion.length > 1 && portion.every((p) => typeof p.alt === "number") ? elevationGain(portion) : null;
          if (typeof montee === "number") a.garde.montee = Math.round(montee);
        }
      }
    }
  }
  return { v: VERSION, signature, segments: actifs.map((a) => a.garde), suivant, temps };
}

function rendre(m: Memoire, retenues: Course[]): MesSegments {
  const segments = m.segments.map((s): MonSegment => ({
    id: s.id, numero: s.numero, polyline: s.polyline, distance_m: s.distance, commune: s.commune || null, montee_m: s.montee ?? null,
    passages: retenues.flatMap((r) => {
      const secondes = m.temps[s.id]?.[cleDe(r)];
      return typeof secondes === "number" ? [{ seance: r.id, date: r.date, secondes }] : [];
    }),
  })).filter((s) => s.passages.length >= PASSAGES_MIN)
    .sort((a, b) => b.passages.length - a.passages.length || a.id.localeCompare(b.id));
  return { etat: "ok", segments, courses: retenues.length };
}

/** Les segments courus pendant UNE séance, avec sa place parmi les passages du coureur. */
export function segmentsDeSeance(m: MesSegments, seance: string) {
  if (m.etat !== "ok") return [];
  return m.segments.flatMap((s) => {
    const p = s.passages.find((x) => x.seance === seance);
    if (!p) return [];
    const rang = 1 + s.passages.filter((x) => x.secondes < p.secondes).length;
    return [{ id: s.id, numero: s.numero, commune: s.commune, distance_m: s.distance_m, secondes: p.secondes, rang, total: s.passages.length }];
  });
}
