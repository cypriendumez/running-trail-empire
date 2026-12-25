/**
 * LECTURE DES SÉANCES POLAR D'UN COUREUR ET RANGEMENT DANS `workouts` (24/12/2026).
 *
 * `GET /v3/exercises` rend les séances envoyées à Polar Flow dans les 30 derniers jours ET après
 * l'enregistrement du coureur chez Pacevo (documentation) : il n'y a PAS d'historique à importer.
 *
 * Limites de Polar, communes à toute l'application : 500 + 20 par coureur en 15 minutes, 5 000 + 100
 * par coureur en 24 heures. Les passages sont
 * donc espacés ; un passage trop rapproché ne touche pas Polar et le dit (`espace`).
 *
 * Supabase RETOURNE ses erreurs : chacune est lue. Un refus d'écriture est compté et journalisé,
 * jamais pris pour « rien à faire ».
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { BASE_API } from "./oauth";
import { ligneSeance, PREFIXE_ID, type ExercicePolar } from "./exercices";
import { sansVides, tempsCommun } from "@/lib/enregistrer/dejaMontre";
import { lireDuTelephone } from "@/lib/enregistrer/traceMontre";
import { ecartMemeSortie } from "@/lib/intervals/workoutRow";
import { journaliserEchecUneFois, causeStable } from "@/lib/journal/echecServeur";

/** Passage automatique (navigateur) : au plus un toutes les 15 minutes. Bouton : une minute. */
export const ESPACE_AUTO_MS = 15 * 60_000;
export const ESPACE_MANUEL_MS = 60_000;

export type Liaison = { user_id: string; polar_user_id: number; jeton: string; reliee_le: string | null; derniere_synchro: string | null };

/** La table n'est pas encore créée (migration 061 à la main) : ce n'est pas une panne, la fonction n'est pas ouverte. */
export const tableAbsente = (e: { code?: string | null } | null | undefined) => e?.code === "42P01" || e?.code === "PGRST205";

export type LectureLiaison = { etat: "reliee"; liaison: Liaison } | { etat: "aucune" } | { etat: "fermee" } | { etat: "illisible"; cause: string };

export async function lireLiaison(admin: SupabaseClient, userId: string): Promise<LectureLiaison> {
  const { data, error } = await admin.from("polar_liaisons")
    .select("user_id, polar_user_id, jeton, reliee_le, derniere_synchro").eq("user_id", userId).maybeSingle();
  if (error) return tableAbsente(error) ? { etat: "fermee" } : { etat: "illisible", cause: `${error.code ?? "?"} ${error.message}` };
  return data ? { etat: "reliee", liaison: data as Liaison } : { etat: "aucune" };
}

export type RapportPolar = {
  /** Séances RÉELLEMENT nouvelles (les mises à jour ne comptent pas). */
  fresh: number;
  recues: number;
  /** Séances reçues mais impossibles à ranger (sans durée, sans jour) ou refusées par la base. */
  ecartees: number;
  refus: number;
  /** Séances déjà en base par une AUTRE source (intervals.icu, téléphone) : non réécrites, non comptées deux fois. */
  dejaLa: number;
  /** Passage trop rapproché du précédent : Polar n'a pas été appelé. */
  espace?: true;
  error?: string;
  /** Statut HTTP de Polar quand c'est lui qui a refusé : 401 = liaison à refaire, 429/5xx = passager. */
  status?: number | null;
};

export async function synchroniserPolar(
  admin: SupabaseClient,
  liaison: Liaison,
  opts: { espaceMs: number; maintenant?: number; f?: typeof fetch },
): Promise<RapportPolar> {
  const vide = { fresh: 0, recues: 0, ecartees: 0, refus: 0, dejaLa: 0 };
  const maintenant = opts.maintenant ?? Date.now();
  const dernier = liaison.derniere_synchro ? new Date(liaison.derniere_synchro).getTime() : NaN;
  if (Number.isFinite(dernier) && maintenant - dernier < opts.espaceMs) return { ...vide, espace: true };

  let res: Response;
  try {
    res = await (opts.f ?? fetch)(`${BASE_API}/exercises`, {
      headers: { Authorization: `Bearer ${liaison.jeton}`, Accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
  } catch (e) {
    return { ...vide, error: `Polar injoignable : ${causeStable(e)}`, status: null };
  }
  if (!res.ok) return { ...vide, error: `Polar ${res.status}`, status: res.status };
  // 204 : Polar n'a rien à donner. Ce n'est pas une réponse illisible.
  const corps: unknown = res.status === 204 ? [] : await res.json().catch(() => null);
  // Une réponse illisible n'est pas « aucune séance » : 502, passager.
  if (!Array.isArray(corps)) return { ...vide, error: "Réponse de Polar illisible (exercices)", status: 502 };

  const lignes = (corps as ExercicePolar[]).map((ex) => ligneSeance(ex, liaison.user_id));
  const bonnes = lignes.filter((l): l is Record<string, unknown> => l !== null);
  let ecartees = lignes.length - bonnes.length, fresh = 0, refus = 0, dejaLa = 0;

  if (bonnes.length) {
    const jours = [...new Set(bonnes.map((l) => String(l.date)))];
    const lu = await admin.from("workouts").select("id, date, external_id, duration_seconds, sport, distance_km").eq("user_id", liaison.user_id).in("date", jours);
    // Sans l'existant, on ne sait pas lesquelles sont nouvelles : on s'arrête, le passage suivant reprend.
    // Le statut est celui de la base : un refus durable (colonne absente) n'est pas pris pour une panne.
    if (lu.error) return { ...vide, recues: lignes.length, error: `Séances en base illisibles : ${lu.error.code ?? "?"} ${lu.error.message}`, status: lu.status || 503 };
    const enBase = (lu.data ?? []) as { id: string; date: string; external_id: string | null; duration_seconds: number | null; sport: string | null; distance_km: number | string | null }[];
    const existantes = new Map(enBase.filter((w) => w.external_id).map((w) => [String(w.external_id), String(w.id)]));
    // ⚠️ La même sortie est peut-être DÉJÀ là par une autre source (activité reprise par intervals.icu,
    // course enregistrée au téléphone) : même jour, même SPORT, durée et distance proches
    // (`ecartMemeSortie`). La réécrire la compterait deux fois.
    const autres = enBase.filter((w) => !w.external_id?.startsWith(PREFIXE_ID));
    // Migration 054 (montre) peut-être pas passée : PostgREST rejetterait la ligne ENTIÈRE.
    const aAppareil = !(await admin.from("workouts").select("appareil").limit(1)).error;
    // L'heure de départ (065) tranche quand elle est connue des deux côtés : la même course, même coupée autrement, ou une autre,
    // même semblable (aller et retour). Sinon, durée et distance, comme avant.
    const telephone = await lireDuTelephone(admin, liaison.user_id, jours);
    const departs = new Map(telephone.lignes.map((t) => [t.id, t]));
    const ecartDe = (l: Record<string, unknown>, w: (typeof enBase)[number]) => {
      const t = departs.get(w.id), commun = t ? tempsCommun(t, l) : null;
      if (commun != null) return commun > 0 ? 0 : null;
      return ecartMemeSortie(w, { durees: [l.duration_seconds as number], sport: l.sport as string, km: l.distance_km as number | null });
    };
    // La plus PROCHE d'abord : deux courses le même jour (30 et 32 min) dont une seule déjà en base, et
    // « la première qui convient » écartait la mauvaise et doublait l'autre.
    // Les séances déjà écrites participent aussi : sinon la course du téléphone jumelle de A « prenait »
    // une autre course B du même jour, qui n'était alors jamais enregistrée.
    const deja = new Set<Record<string, unknown>>();
    const prises = new Set<string>();
    const paires = bonnes.flatMap((l) => autres
      .filter((w) => w.date === l.date)
      .map((w) => ({ l, w, ecart: ecartDe(l, w) })))
      .filter((p): p is typeof p & { ecart: number } => p.ecart != null)
      .sort((a, b) => a.ecart - b.ecart || Number(existantes.has(String(a.l.external_id))) - Number(existantes.has(String(b.l.external_id))));
    for (const { l, w } of paires) if (!deja.has(l) && !prises.has(w.id)) { deja.add(l); prises.add(w.id); }
    for (const ligne of bonnes) {
      if (!aAppareil) delete ligne.appareil;
      if (!telephone.connu || !ligne.debut) delete ligne.debut;
      const idBase = existantes.get(String(ligne.external_id));
      if (!idBase && deja.has(ligne)) { dejaLa++; continue; }
      // À la mise à jour, le dénivelé n'est pas réécrit : on n'efface pas une valeur posée depuis.
      const { elevation_gain_m: _g, elevation_loss_m: _p, ...sansRelief } = ligne;
      void _g; void _p;
      const { error: ePremiere } = idBase
        ? await admin.from("workouts").update(sansVides(sansRelief)).eq("id", idBase)
        : await admin.from("workouts").insert(ligne);
      let error = ePremiere;
      // 23505 : un autre passage vient d'écrire la même séance (index unique user_id, external_id).
      if (error?.code === "23505" && !idBase) {
        const { error: eSeconde } = await admin.from("workouts").update(sansVides(sansRelief)).eq("user_id", liaison.user_id).eq("external_id", String(ligne.external_id));
        error = eSeconde;
        if (!error) continue;
      }
      if (error) {
        refus++; ecartees++;
        await journaliserEchecUneFois(admin, { source: "polar-sync", userId: liaison.user_id, message: `Séance Polar refusée par la base : ${error.code ?? "?"} ${causeStable(error)}` });
      } else if (!idBase) fresh++;
    }
  }

  const { error: eDate } = await admin.from("polar_liaisons").update({ derniere_synchro: new Date(maintenant).toISOString() }).eq("user_id", liaison.user_id);
  if (eDate) await journaliserEchecUneFois(admin, { source: "polar-sync", userId: liaison.user_id, message: `Heure du dernier passage Polar non enregistrée : ${eDate.code ?? "?"} ${causeStable(eDate)}` });
  return { fresh, recues: lignes.length, ecartees, refus, dejaLa };
}
