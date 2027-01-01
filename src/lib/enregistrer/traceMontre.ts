/** Lectures et écritures de `dejaMontre` : ce que le téléphone a déjà en base, et son tracé. */
/**
 * LE TRACÉ DU TÉLÉPHONE ATTEND CELUI DE LA MONTRE (25/12/2026). Une ligne `activity_tracks` valait « tracé importé » : sur une
 * course reprise par la montre, sa FC, son altitude et sa cadence point par point n'arrivaient jamais. Le tracé du téléphone
 * porte donc `du_telephone` (migration 065) : l'import le remplace si la montre en a un, et le garde sinon.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { causeStable, journaliserEchecUneFois } from "@/lib/journal/echecServeur";
import { haversineM } from "./gps";
import { joursVoisins, type LigneTelephone } from "./dejaMontre";

/** La colonne manque (42703 à la lecture, PGRST204 à l'écriture) : sa migration n'est pas passée. Toute autre erreur est une panne, et se dit. */
export const colonneAbsente = (e: { code?: string } | null) => e?.code === "42703" || e?.code === "PGRST204";

/**
 * L'erreur qui empêche de marquer un tracé `du_telephone` (065), ou `null`. ⚠️ `debut` existe dès la 064 (Garmin) : réunir
 * sans pouvoir marquer faisait passer le tracé du téléphone pour celui de la montre, dont la FC point par point n'était alors
 * JAMAIS demandée (relectures du 25/12/2026). Sans marque, on ne réunit donc rien avec le téléphone.
 */
export const refusDeMarque = async (sb: SupabaseClient) => (await sb.from("activity_tracks").select("du_telephone").limit(1)).error;

/**
 * Les courses que seul le téléphone a enregistrées, autour de ces jours. `connu: false` : `debut` pas encore en base, ou
 * lecture en panne. On ne réunit alors rien, et on n'écrit pas `debut`.
 */
export async function lireDuTelephone(sb: SupabaseClient, userId: string, jours: string[]): Promise<{ connu: boolean; lignes: LigneTelephone[] }> {
  const { data, error } = await sb.from("workouts").select("id, sport, duration_seconds, distance_km, debut")
    .eq("user_id", userId).in("date", joursVoisins(jours)).is("external_id", null);
  // `null` : client admin. `sb` est parfois la session du coureur, à qui `error_logs` est fermée.
  if (error && !colonneAbsente(error)) await journaliserEchecUneFois(null, { source: "synchro", userId, message: `Courses du téléphone illisibles, doublon non vérifié : ${error.code ?? "?"} ${causeStable(error)}` });
  const lignes = error ? [] : ((data ?? []) as LigneTelephone[]).filter((w) => w.debut);
  return { connu: !error, lignes: lignes.length && !(await refusDeMarque(sb)) ? lignes : [] };
}

type Faite = { workout_id: string; du_telephone?: boolean };

/** Les tracés déjà en base. Sans la colonne (065 pas passée), tous comptent comme faits, comme avant. */
export async function tracesFaites(sb: SupabaseClient, userId: string): Promise<{ data: Faite[] | null; error: { code?: string; message: string } | null }> {
  const lu = await sb.from("activity_tracks").select("workout_id, du_telephone").eq("user_id", userId);
  if (!lu.error) return { data: lu.data as Faite[], error: null };
  const repli = await sb.from("activity_tracks").select("workout_id").eq("user_id", userId);
  return { data: repli.data as Faite[] | null, error: repli.error };
}

/** La longueur (m) d'un tracé enregistré ([lat, lon, …] par point) ; 0 s'il est vide. */
const longueur = (points: unknown) => (Array.isArray(points) ? points as number[][] : []).reduce((m, p, i, l) => i ? m + haversineM(l[i - 1][0], l[i - 1][1], p[0], p[1]) : 0, 0);
/**
 * Le tracé `a` couvre-t-il le même parcours que `b` (15 % près) ? ⚠️ « A du GPS » ne suffisait pas : une montre qui accroche tard
 * ou perd le signal n'a qu'un bout du parcours, et ce bout effaçait le tracé entier du téléphone (relecture du 25/12/2026).
 */
export const couvre = (a: unknown, b: unknown) => longueur(a) > 0.85 * longueur(b);

/** Écrit le tracé de la montre : à la place de celui du téléphone, sauf si la montre n'a pas de GPS ou n'a qu'un bout du parcours. */
export async function rangerTrace(sb: SupabaseClient, duTelephone: ReadonlySet<string>, ligne: { workout_id: string; points: unknown } & Record<string, unknown>) {
  if (!duTelephone.has(ligne.workout_id)) return sb.from("activity_tracks").insert(ligne);
  // Lecture en panne : rien n'est écrit, le passage suivant réessaie.
  const lu = await sb.from("activity_tracks").select("points").eq("workout_id", ligne.workout_id).maybeSingle();
  if (lu.error) return { error: lu.error };
  return sb.from("activity_tracks").update(couvre(ligne.points, lu.data?.points) ? { ...ligne, du_telephone: false } : { du_telephone: false }).eq("workout_id", ligne.workout_id);
}
