/**
 * LES CIBLES DE FC D'UN ATHLÈTE, LUES EN BASE — pour les envois vers la montre qui ne passent
 * pas par le coach (séance attribuée, plan publié, re-push depuis l'admin).
 *
 * ⚠️ LES MÊMES RÈGLES QUE LE COACH (`buildAthleteContext`) : mêmes références (FC max réellement
 * atteinte en 6 mois, déclarée ou réglée sur la montre, FC de repos déclarée sinon celle de la montre, seuil mesuré), mêmes
 * footings (LA même lecture, `lireFootingsFc` + `fcDesFootings`), même calcul (`ciblesFcAthlete`). Sinon
 * une séance re-poussée depuis l'admin partirait avec d'autres battements que celle du coach.
 * Serveur uniquement : client service role.
 */
import { referencesAthlete, ciblesFcAthlete, premierJourFootingsFc, estTypeDur, fcMaxSaison, airFroid, PIC_FC_JOURS, FENETRE_SAISON_JOURS, DEMI_FENETRE_AN_DERNIER_JOURS, type CiblesFc, type ReferencesFc } from "@/lib/coach/fcCible";
import { isRun } from "@/lib/intervals/sport";
import { previsionsServeur } from "@/lib/weather/meteoServeur";
import { repereDuJourCoureur } from "@/lib/time/fuseau";
import { journaliserEchecUneFois, causeStable } from "@/lib/journal/echecServeur";

type Lecteur = { from: (t: string) => any }; // eslint-disable-line @typescript-eslint/no-explicit-any

const num = (v: unknown): number | null => { const n = Number(v); return v != null && v !== "" && Number.isFinite(n) && n > 0 ? n : null; };

const jour = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** Les colonnes d'une séance dont on a besoin pour les footings. */
export const COLONNES_FOOTINGS_FC = "date,type,sport,duration_seconds,avg_hr";
/**
 * LA lecture des footings qui calent les cibles de FC, pour le coach ET la montre : toutes les
 * séances de la fenêtre (`premierJourFootingsFc`, 60 jours), les plus récentes d'abord.
 * ⚠️ Le coach les prenait dans ses 60 DERNIÈRES SÉANCES tous sports : chez un coureur qui fait
 * aussi du vélo (62 sorties récentes), il n'en voyait plus aucun et retenait des cibles théoriques
 * (136-146 bpm) quand la montre, sur 60 jours, calait 119-129 sur ses vrais footings (@HeadCoach,
 * 17/11/2026). L'appelant lit `error` : une panne n'est pas « aucun footing ».
 */
export function lireFootingsFc(sb: Lecteur, userId: string, maintenant = repereDuJourCoureur()) {
  return sb.from("workouts").select(COLONNES_FOOTINGS_FC).eq("user_id", userId)
    .gte("date", premierJourFootingsFc(maintenant)).order("date", { ascending: false }).limit(200);
}
/**
 * La FC moyenne des footings retenus : course, au moins 20 minutes, type non dur (`estTypeDur`),
 * dans la fenêtre. Le filtre de date est rejoué ici, pour un appelant qui passe d'autres séances.
 */
export function fcDesFootings(
  seances: readonly { date?: string | null; type?: string | null; sport?: string | null; duration_seconds?: unknown; avg_hr?: unknown }[],
  maintenant = repereDuJourCoureur(),
): number[] {
  const debut = premierJourFootingsFc(maintenant);
  return seances
    .filter((w) => String(w.date ?? "").slice(0, 10) >= debut && isRun(w.sport ?? null) && !estTypeDur(w.type) && (num(w.duration_seconds) ?? 0) >= 20 * 60)
    .map((w) => num(w.avg_hr)).filter((v): v is number => v != null);
}

/**
 * Les deux pics de la FC max de saison (`fcMaxSaison`) : 6 dernières semaines, et les mêmes
 * semaines l'an dernier (± 3 semaines autour de la date d'il y a un an). `null` si une lecture
 * échoue — on garde alors la référence, jamais un pic à moitié lu.
 */
export async function picsSaison(sb: Lecteur, userId: string, maintenant = repereDuJourCoureur()): Promise<{ recent: number | null; anDernier: number | null } | null> {
  try {
    const pic = (depuis: string, jusque?: string) => {
      let q = sb.from("workouts").select("max_hr").eq("user_id", userId).not("max_hr", "is", null).gte("date", depuis);
      if (jusque) q = q.lte("date", jusque);
      return q.order("max_hr", { ascending: false }).limit(1).maybeSingle();
    };
    const ilYaUnAn = maintenant - 365 * 86400000;
    const [recent, anDernier] = await Promise.all([
      pic(jour(maintenant - FENETRE_SAISON_JOURS * 86400000)),
      pic(jour(ilYaUnAn - DEMI_FENETRE_AN_DERNIER_JOURS * 86400000), jour(ilYaUnAn + DEMI_FENETRE_AN_DERNIER_JOURS * 86400000)),
    ]);
    if (recent.error || anDernier.error) {
      await journaliserEchecUneFois(null, { source: "cibles-fc", userId, message: `Pics de saison illisibles : ${causeStable(recent.error ?? anDernier.error)}` });
      return null;
    }
    return { recent: num((recent.data as { max_hr?: unknown } | null)?.max_hr), anDernier: num((anDernier.data as { max_hr?: unknown } | null)?.max_hr) };
  } catch {
    return null;
  }
}

/** Les références, avec la FC max ramenée à celle de la SAISON quand on sait l'estimer. */
export function avecSaison(refs: ReferencesFc, pics: { recent: number | null; anDernier: number | null } | null, froid = false): ReferencesFc {
  if (refs.source !== "mesures" || !pics) return refs;
  const saison = fcMaxSaison(refs.max, pics.recent, pics.anDernier, froid);
  return saison != null && saison !== refs.max ? { ...refs, max: saison } : refs;
}

/** La position enregistrée, ou `null`. ⚠️ Les longitudes de l'ouest sont NÉGATIVES : lues par `num` (> 0), Nantes ou Bordeaux perdaient l'hiver (23/12/2026). */
export function positionDe(profil: unknown): { lat: number; lon: number } | null {
  const p = (profil ?? null) as Record<string, unknown> | null;
  const lire = (v: unknown, borne: number) => { const n = Number(v); return v != null && v !== "" && Number.isFinite(n) && Math.abs(n) <= borne ? n : null; };
  const lat = lire(p?.last_lat, 90), lon = lire(p?.last_lon, 180);
  return lat != null && lon != null ? { lat, lon } : null;
}

/**
 * Ce que `avecSaison` demande, pour la montre ET pour Enregistrer : les pics de FC, et l'air froid chez lui
 * (prévisions à sa dernière position). `delaiMeteoMs` : une page n'attend pas une météo en panne ; sans
 * réponse, pas de baisse, comme au coach sans prévisions.
 */
export async function lireSaison(sb: Lecteur, userId: string, profil: unknown,
  o: { maintenant?: number; url: string; delaiMeteoMs?: number }): Promise<{ pics: Awaited<ReturnType<typeof picsSaison>>; froid: boolean }> {
  const ici = positionDe(profil);
  const meteo = async () => {
    if (!ici) return false;
    const lue = previsionsServeur(ici.lat, ici.lon, { userId, url: o.url }).then((w) => airFroid(w.days));
    if (!o.delaiMeteoMs) return lue;
    let minuteur: ReturnType<typeof setTimeout> | undefined;
    const trop = new Promise<boolean>((r) => { minuteur = setTimeout(() => r(false), o.delaiMeteoMs); });
    return Promise.race([lue.catch(() => false), trop]).finally(() => clearTimeout(minuteur));
  };
  const [pics, froid] = await Promise.all([picsSaison(sb, userId, o.maintenant ?? repereDuJourCoureur()), meteo()]);
  return { pics, froid };
}

export async function ciblesFcPour(sb: Lecteur, userId: string, maintenant = repereDuJourCoureur()): Promise<CiblesFc | null> {
  try {
    const [profil, base, fcMax, footings] = await Promise.all([
      sb.from("profiles").select("*").eq("id", userId).maybeSingle(),
      sb.from("performance_baselines").select("*").eq("user_id", userId).order("tested_at", { ascending: false }).limit(1).maybeSingle(),
      sb.from("workouts").select("max_hr").eq("user_id", userId).not("max_hr", "is", null)
        .gte("date", new Date(maintenant - PIC_FC_JOURS * 86400000).toISOString().slice(0, 10))
        .order("max_hr", { ascending: false }).limit(1).maybeSingle(),
      // LA lecture des footings, la même que le coach (`lireFootingsFc`).
      lireFootingsFc(sb, userId, maintenant),
    ]);
    // Supabase RETOURNE son erreur : une lecture ratée ne doit pas fabriquer des cibles.
    // ⚠️ Mais elle ne se tait plus (17/12/2026) : `null` envoie la séance SANS cible de FC à la
    // montre, exactement comme pour un coureur sans référence — personne ne voyait la différence.
    const panne = profil.error ?? base.error ?? fcMax.error ?? footings.error;
    if (panne) {
      await journaliserEchecUneFois(null, { source: "cibles-fc", userId, message: `Cibles de FC non calculées, lecture en panne : ${panne.code ?? "?"} ${causeStable(panne)}` });
      return null;
    }
    const fcs = fcDesFootings((footings.data ?? []) as Parameters<typeof fcDesFootings>[0], maintenant);
    // La FC max de la SAISON (lib/coach/fcCible, `fcMaxSaison`) : en hiver, des zones calées sur le pic de l'été sont trop hautes.
    const refs0 = referencesAthlete(profil.data, base.data, (fcMax.data as { max_hr?: unknown } | null)?.max_hr);
    const saison = await lireSaison(sb, userId, profil.data, { maintenant, url: "ciblesFc" });
    const refs = avecSaison(refs0, saison.pics, saison.froid);
    return ciblesFcAthlete(refs, fcs);
  } catch (e) {
    await journaliserEchecUneFois(null, { source: "cibles-fc", userId, message: `Cibles de FC non calculées (exception) : ${causeStable(e)}` });
    return null;
  }
}
