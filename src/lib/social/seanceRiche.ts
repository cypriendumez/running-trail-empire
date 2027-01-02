/**
 * LA SÉANCE « FAÇON STRAVA » (07/12/2026) : ce qu'une carte de séance montre en plus des
 * chiffres — titre et description écrits par l'athlète, montre, commune de départ, photos,
 * tracé. Cyprien : « fais comme Strava, en mieux ».
 *
 * Règles, toutes appliquées ICI, côté serveur, avant que rien ne parte vers le navigateur :
 *  - le lecteur a déjà passé le contrôle d'accès à la séance (`accesSeance`, `lireFilAmis`,
 *    ou c'est sa propre séance) : ce module n'ouvre aucune séance de lui-même ;
 *  - les détails qu'un athlète a masqués (`detailsMasques`) sont retirés pour les AUTRES :
 *    « titre » emporte la description, « lieu » la commune, « carte » le tracé ;
 *  - une colonne ou une table pas encore créée (migration 054 appliquée à la main) n'est pas
 *    une panne : la carte s'affiche sans montre, sans lieu, sans photos, rien d'inventé.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { lireReglages, normaliserDetails, type DetailMasquable } from "@/lib/social/confidentialite";
import { lieuDuDepart } from "@/lib/social/lieu";
import { decisionsPhotos, statutPourAuteur } from "@/lib/moderation/photosControle";
import { journaliserEchecUneFois } from "@/lib/journal/echecServeur";

/** `statut` : dit à l'AUTEUR seul, quand sa photo n'est pas (encore) visible des autres. */
export type PhotoSeance = { id: string; statut?: "attente" | "refusee" };
export type PointTrace = { lat: number; lon: number };
export type Enrichi = {
  titreAthlete: string | null;
  description: string | null;
  appareil: string | null;
  /** null = inconnue ; "" = cherchée, aucune commune ; sinon le nom de la commune. */
  lieu: string | null;
  photos: PhotoSeance[];
  /** Les photos ont pu être lues (table créée, pas de panne) : on peut proposer d'en ajouter. */
  photosDispo: boolean;
  /** La colonne `lieu` existe (migration 054) : chercher une commune a un sens. */
  lieuDispo: boolean;
  /** Une lecture a ÉCHOUÉ (pas une migration manquante) : l'écran le dit, jamais « rien ». */
  panne: boolean;
  trace: PointTrace[] | null;
};
export const ENRICHI_VIDE: Enrichi = { titreAthlete: null, description: null, appareil: null, lieu: null, photos: [], photosDispo: false, lieuDispo: false, panne: false, trace: null };

/** Erreurs « la migration n'est pas encore passée » : colonne ou table inconnue. */
const ABSENT = new Set(["42703", "42P01", "PGRST204", "PGRST205"]);
export const estAbsente = (e: { code?: string } | null | undefined): boolean => !!e?.code && ABSENT.has(e.code);

const texte = (v: unknown, max: number): string | null =>
  typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null;

/** Au plus 500 points : au-delà, la précision ne se voit pas sur une carte de fil. */
export function allegerTrace(points: unknown): PointTrace[] {
  const pts = (Array.isArray(points) ? points : [])
    .filter((p): p is number[] => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]))
    .map(([lat, lon]) => ({ lat, lon }));
  return pts.length > 500 ? pts.filter((_, i) => i % Math.ceil(pts.length / 500) === 0) : pts;
}

/**
 * Tout ce que les cartes de `ids` montrent en plus. `auteurs` : l'athlète de chaque séance ;
 * celles du `lecteur` ne sont pas masquées. `avecTrace` : le lecteur est l'athlète ou un abonné
 * accepté ; lui seul reçoit le tracé ET la commune de départ. Préférences illisibles : on masque tout ce qui peut l'être.
 */
export async function enrichirSeances(
  client: SupabaseClient, lecteur: string, auteurs: ReadonlyMap<string, string>, opts: { avecTrace?: boolean } = {},
): Promise<Map<string, Enrichi>> {
  const ids = [...auteurs.keys()];
  const out = new Map<string, Enrichi>(ids.map((id) => [id, { ...ENRICHI_VIDE, photos: [] }]));
  if (!ids.length) return out;
  const autres = [...new Set([...auteurs.values()].filter((a) => a !== lecteur))];

  let lieuDispo = true;
  const lireExtras = async () => {
    const r = await client.from("workouts").select("id, title_custom, description, appareil, lieu").in("id", ids);
    if (!estAbsente(r.error)) return r;
    lieuDispo = false;
    return client.from("workouts").select("id, title_custom, description").in("id", ids);
  };
  const [extras, photos, traces, reglages] = await Promise.all([
    lireExtras(),
    client.from("seance_photos").select("id, workout_id, chemin").in("workout_id", ids).order("created_at", { ascending: true }),
    opts.avecTrace ? client.from("activity_tracks").select("workout_id, points").in("workout_id", ids) : Promise.resolve({ data: [], error: null }),
    autres.length ? lireReglages(client, autres) : Promise.resolve(new Map<string, Record<string, unknown>>()),
  ]);
  // Une vraie panne (pas une migration manquante) se dit à l'écran (`panne`) et se journalise.
  const pannes = [["extras", extras.error], ["photos", photos.error], ["traces", traces.error]]
    .filter(([, e]) => e && !estAbsente(e as { code?: string })) as [string, { code?: string; message?: string }][];
  if (pannes.length) {
    for (const e of out.values()) e.panne = true;
    await journaliserEchecUneFois(null, { source: "seance-riche", userId: lecteur, message: `lecture impossible : ${pannes.map(([q, e]) => `${q} ${e.code ?? ""} ${e.message ?? ""}`).join(" ; ")}`.slice(0, 500) });
  }
  if (!extras.error) for (const e of out.values()) e.lieuDispo = lieuDispo;

  for (const r of (extras.data ?? []) as Record<string, unknown>[]) {
    const e = out.get(String(r.id));
    if (!e) continue;
    e.titreAthlete = texte(r.title_custom, 80);
    e.description = texte(r.description, 1000);
    e.appareil = texte(r.appareil, 60);
    e.lieu = typeof r.lieu === "string" ? r.lieu.trim().slice(0, 80) : null;
  }
  if (!photos.error) for (const e of out.values()) e.photosDispo = true;
  // Une photo n'est montrée aux AUTRES que validée par l'éditeur (02/01/2027, règle Apple 1.2).
  // Décisions illisibles : l'auteur garde ses photos, les autres n'en voient aucune, et ça se dit.
  const lues = (photos.error ? [] : photos.data ?? []) as { id: string; workout_id: string; chemin: string }[];
  const decisions = await decisionsPhotos(client, lues.map((p) => String(p.chemin)));
  if (decisions === null) {
    for (const e of out.values()) e.panne = true;
    await journaliserEchecUneFois(null, { source: "seance-riche", userId: lecteur, message: "lecture impossible : décisions sur les photos" });
  }
  for (const p of lues) {
    const id = String(p.workout_id);
    const sienne = auteurs.get(id) === lecteur;
    const statut = decisions === null ? undefined : statutPourAuteur(decisions, String(p.chemin));
    if (!sienne && (decisions === null || statut)) continue;
    out.get(id)?.photos.push({ id: String(p.id), ...(statut ? { statut } : {}) });
  }
  for (const t of (traces.data ?? []) as { workout_id: string; points: unknown }[]) {
    const e = out.get(String(t.workout_id));
    if (!e) continue;
    const pts = allegerTrace(t.points);
    e.trace = pts.length >= 2 ? pts : null;
  }

  // Les détails masqués par l'AUTEUR, pour tout autre lecteur.
  for (const [id, auteur] of auteurs) {
    if (auteur === lecteur) continue;
    const masques: readonly DetailMasquable[] = reglages === null
      ? ["titre", "carte", "lieu"]
      : normaliserDetails(reglages.get(auteur)?.detailsMasques);
    const e = out.get(id)!;
    if (masques.includes("titre")) { e.titreAthlete = null; e.description = null; }
    if (masques.includes("lieu")) e.lieu = null;
    if (masques.includes("carte")) e.trace = null;
    // La commune de départ suit la règle de la carte (souvent le quartier du domicile) : pour
    // l'athlète et ses abonnés (`avecTrace`), jamais pour un inconnu d'un compte public.
    if (!opts.avecTrace) e.lieu = null;
  }
  return out;
}

/**
 * Cherche la commune de départ des séances du LECTEUR qui n'en ont pas encore (anciennes
 * séances, ou panne à l'import), et l'enregistre. Au plus `max` par affichage : l'API Géo est
 * gratuite, mais on ne la sollicite pas pour un historique entier d'un coup.
 */
export async function completerLieux(
  client: SupabaseClient, moi: string, seances: ReadonlyMap<string, Enrichi>, max = 15, opts: { fetch?: typeof fetch } = {},
): Promise<void> {
  // Colonne absente (migration 054 pas encore passée) : aucune recherche, rien ne pourrait s'écrire.
  const aChercher = [...seances.entries()].filter(([, e]) => e.lieuDispo && e.lieu === null && e.trace?.length).slice(0, max);
  await Promise.all(aChercher.map(async ([id, e]) => {
    const lieu = await lieuDuDepart(e.trace![0].lat, e.trace![0].lon, { fetch: opts.fetch });
    if (lieu === null) return;
    const { error } = await client.from("workouts").update({ lieu }).eq("id", id).eq("user_id", moi);
    if (error) {
      if (!estAbsente(error)) await journaliserEchecUneFois(null, { source: "seance-lieu", userId: moi, message: `commune non écrite : ${error.code ?? ""} ${error.message}` });
      return;
    }
    e.lieu = lieu;
  }));
}

export type PhotoGalerie = { id: string; workoutId: string; statut?: "attente" | "refusee" };

/**
 * La galerie d'un athlète : les photos de ses séances, la plus récente d'abord. À n'appeler
 * QUE si le lecteur voit les activités de cet athlète (même règle que sa liste d'activités) :
 * les séances qu'il a masquées en sont retirées ici. `null` = panne.
 */
export async function galerieDe(admin: SupabaseClient, lecteur: string, athlete: string, limite = 60): Promise<PhotoGalerie[] | null | "absente"> {
  const [photos, masquees] = await Promise.all([
    admin.from("seance_photos").select("id, workout_id, chemin").eq("user_id", athlete).order("created_at", { ascending: false }).limit(limite * 5),
    lecteur === athlete
      ? Promise.resolve({ data: [], error: null })
      : admin.from("activity_posts").select("workout_id").eq("user_id", athlete).eq("visibility", "private"),
  ]);
  // Table pas encore créée : la galerie n'existe pas encore (rien à proposer, rien à dire).
  if (estAbsente(photos.error)) return "absente";
  if (photos.error || masquees.error) return null;
  const caches = new Set(((masquees.data ?? []) as { workout_id: string | null }[]).map((m) => String(m.workout_id)));
  const lues = ((photos.data ?? []) as { id: string; workout_id: string; chemin: string }[]).filter((p) => !caches.has(String(p.workout_id)));
  // Pas validée = vue de son auteur seul. Lue au-delà de `limite` : des photos en attente ne
  // vident pas la galerie des autres.
  const decisions = await decisionsPhotos(admin, lues.map((p) => String(p.chemin)));
  if (decisions === null) return null;
  return lues.map((p) => ({ p, statut: statutPourAuteur(decisions, String(p.chemin)) }))
    .filter(({ statut }) => lecteur === athlete || !statut)
    .slice(0, limite)
    .map(({ p, statut }) => ({ id: String(p.id), workoutId: String(p.workout_id), ...(statut ? { statut } : {}) }));
}

/** L'adresse, dans l'application, d'une photo de séance (servie après contrôle d'accès). */
export const urlPhotoSeance = (id: string): string => `/api/seance/photo?id=${encodeURIComponent(id)}`;
export const MAX_PHOTOS_SEANCE = 10;
