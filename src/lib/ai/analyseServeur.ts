// ─────────────────────────────────────────────────────────────────────────────
//  L'ANALYSE LANCÉE PAR LE SERVEUR (Premium et essai, 21/12/2026)
//
//  « L'analyse de chaque séance » ne partait que l'appli ouverte (AutoSync) ou à l'ouverture de la
//  séance. Elle part maintenant dès que la séance arrive : alerte d'intervals.icu, ou balayage.
//
//  Même fonction que la route (`analyserSeance`) : mêmes accords, même plafond du jour, même mémoire.
//  ⚠️ PAS DEUX FOIS LA MÊME : une séance que ce passage vient d'insérer part tout de suite ; sinon
//  (RATTRAPAGE d'un échec ou d'un onglet fermé) on attend dix minutes, le temps qu'une analyse
//  lancée par le navigateur se termine. Et le rattrapage s'arrête deux heures après l'arrivée de la
//  séance : une analyse qui échoue toujours ne mange pas le plafond du coureur ; il lui reste
//  l'ouverture de la séance.
// ─────────────────────────────────────────────────────────────────────────────
import type { SupabaseClient } from "@supabase/supabase-js";
import { COLONNES_ACCES, type ProfilAcces } from "@/lib/billing/access";
import { aAnalyserDOffice, analyseAutoPermise } from "@/lib/ai/analyseAuto";
import { analyserSeance, TYPE_ANALYSE } from "@/lib/ai/analyserSeance";
import { causeStable, journaliserEchec, journaliserEchecUneFois } from "@/lib/journal/echecServeur";

export const RATTRAPAGE_MAX_MS = 2 * 3600_000;
export const RATTRAPAGE_MIN_MS = 10 * 60_000;
/** Jamais une vieille séance : un premier import de six semaines n'est pas « une séance qui arrive ». */
export const JOURS_SEANCE_RECENTE = 3;
/** En dessous, on ne commence pas : intervals.icu puis le modèle ne tiendraient pas avant la coupure. */
export const RESTE_MIN_MS = 20_000;
/** Essais ratés par séance avant d'abandonner. */
export const ESSAIS_MAX = 2;

type Seance = { id: string; sport: string | null; date: string; created_at: string };

/** Les séances à analyser maintenant, parmi celles arrivées depuis moins de deux heures. */
export function seancesAAnalyser(seances: readonly Seance[], dejaFaites: ReadonlySet<string>, o: { nouvelles: boolean; maintenant: number }): string[] {
  return aAnalyserDOffice(seances.filter((s) => {
    const age = o.maintenant - Date.parse(s.created_at);
    return !dejaFaites.has(s.id) && age <= RATTRAPAGE_MAX_MS && (o.nouvelles || age >= RATTRAPAGE_MIN_MS)
      && o.maintenant - Date.parse(`${String(s.date).slice(0, 10)}T00:00:00Z`) <= (JOURS_SEANCE_RECENTE + 1) * 86400_000;
  }));
}

/** Ne lève jamais. Rend le nombre d'analyses écrites. */
export async function analyserSeancesArrivees(
  admin: SupabaseClient,
  opts: { userId: string; nouvelles: boolean; jusquA: number; maintenant?: number; analyser?: typeof analyserSeance },
): Promise<number> {
  const maintenant = opts.maintenant ?? Date.now();
  const manque = () => opts.jusquA - (opts.maintenant ?? Date.now()) < RESTE_MIN_MS;
  const panne = async (quoi: string, e: unknown) => {
    await journaliserEchecUneFois(admin, { source: "analyse-serveur", userId: opts.userId, message: `${quoi} : ${causeStable(e)}` });
    return 0;
  };
  if (manque()) return 0;
  try {
    const { data: lues, error } = await admin.from("workouts").select("id, sport, date, created_at").eq("user_id", opts.userId)
      .gte("created_at", new Date(maintenant - RATTRAPAGE_MAX_MS).toISOString()).order("date", { ascending: false }).limit(50);
    if (error) return await panne("Séances arrivées illisibles, analyse remise", error);
    const seances = (lues ?? []) as Seance[];
    // Presque toujours : rien n'est arrivé. Une seule lecture, et on s'arrête.
    if (!seancesAAnalyser(seances, new Set(), { nouvelles: opts.nouvelles, maintenant }).length) return 0;

    const [faites, profil, compte] = await Promise.all([
      admin.from("notifications").select("data").eq("user_id", opts.userId).eq("type", TYPE_ANALYSE).in("data->>workout_id", seances.map((s) => s.id)),
      admin.from("profiles").select(COLONNES_ACCES).eq("id", opts.userId).maybeSingle(),
      admin.auth.admin.getUserById(opts.userId),
    ]);
    const e = faites.error ?? profil.error ?? compte.error;
    if (e) return await panne("Accès ou accords illisibles, analyse remise", e);
    const appMetadata = compte.data?.user?.app_metadata;
    if (!analyseAutoPermise(profil.data as ProfilAcces | null, appMetadata)) return 0;

    const deja = new Set(((faites.data ?? []) as { data?: { workout_id?: string } | null }[]).map((l) => String(l.data?.workout_id ?? "")));
    let ecrites = 0;
    const aFaire = seancesAAnalyser(seances, deja, { nouvelles: opts.nouvelles, maintenant });
    if (!aFaire.length) return 0;
    // Chaque essai raté coûte un appel IA de SA journée : deux par séance, comptés dans le journal, puis on
    // s'arrête (le coureur garde l'analyse à la main). Journal illisible : on ne dépense rien à l'aveugle.
    const rate = (id: string) => `Analyse d'office ratée, séance ${id}`;
    const { data: rates, error: eRates } = await admin.from("error_logs").select("message").eq("source", "analyse-serveur").eq("user_id", opts.userId)
      .gte("created_at", new Date(maintenant - RATTRAPAGE_MAX_MS).toISOString()).limit(50);
    if (eRates) return await panne("Essais ratés illisibles, analyse remise", eRates);
    const essais = (id: string) => ((rates ?? []) as { message?: string | null }[]).filter((l) => String(l.message ?? "").startsWith(rate(id))).length;
    for (const workoutId of aFaire) {
      if (essais(workoutId) >= ESSAIS_MAX) continue;
      if (manque()) break;
      const r = await (opts.analyser ?? analyserSeance)({
        supabase: admin as unknown as Parameters<typeof analyserSeance>[0]["supabase"],
        user: { id: opts.userId, app_metadata: appMetadata }, workoutId, jusquA: opts.jusquA,
        repliLangue: async () => "fr",
      });
      if (r.ok) ecrites++;
      else await journaliserEchec(admin, { source: "analyse-serveur", userId: opts.userId, message: `${rate(workoutId)} : HTTP ${r.status}` });
    }
    return ecrites;
  } catch (e) {
    return await panne("Analyse d'office en exception", e);
  }
}
