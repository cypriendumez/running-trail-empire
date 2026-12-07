/**
 * LA MÉTÉO CÔTÉ SERVEUR, ET SES PANNES JOURNALISÉES (relecture du 28/11/2026).
 *
 * MET Norway est désormais la seule source : un refus (403 si notre User-Agent ne lui convient
 * plus, 429 au-delà de son débit) ferait perdre la météo à TOUS les plans sans un mot. Chaque
 * échec part donc dans `error_logs` (/admin › Bugs), une fois par jour et par cause. Module
 * SERVEUR : il ne doit pas entrer dans le bundle du navigateur (client admin de Supabase).
 */
import { forecastWithElevation, temperatureActuelle, type WeekForecast, type EchecMeteo } from "@/lib/weather/meteo";
import { journaliserEchecUneFois, type EchecServeur } from "@/lib/journal/echecServeur";
import { communeDuPoint } from "@/lib/geo/commune";

/** Qui écrit le journal (remplaçable par les tests, qui n'ont pas de base). */
type Journal = (e: EchecServeur) => Promise<void>;
const journalParDefaut: Journal = (e) => journaliserEchecUneFois(null, e);

async function noter(echec: EchecMeteo | undefined, url: string, userId: string | null | undefined, journal: Journal) {
  if (!echec) return;
  await journal({
    source: "meteo",
    message: `${echec.passager ? "Météo indisponible (passager)" : "Météo REFUSÉE"} — ${echec.cause}`,
    userId: userId ?? null, url, meta: { statut: echec.statut, passager: echec.passager },
  });
}

/** Les prévisions, l'échec éventuel étant journalisé. */
export async function previsionsServeur(lat: number, lon: number, opts: { fuseau?: string; userId?: string | null; url: string; fetch?: typeof fetch; journal?: Journal }): Promise<WeekForecast> {
  const w = await forecastWithElevation(lat, lon, { fuseau: opts.fuseau, fetch: opts.fetch });
  await noter(w.echec, opts.url, opts.userId, opts.journal ?? journalParDefaut);
  return w;
}

/** La commune du point (API Géo de l'État), l'échec éventuel étant journalisé. Pas de commune
 *  (hors de France, en mer) n'est pas une panne : rien n'est journalisé. */
export async function communeServeur(lat: number, lon: number, opts: { userId?: string | null; url: string; fetch?: typeof fetch; journal?: Journal }): Promise<string | null> {
  // ⚠️ UN SEUL DÉLAI DÉPASSÉ EFFAÇAIT LA VILLE (07/12/2026) : l'API Géo répond d'ordinaire en
  // 0,2 s, mais un appel depuis Vercel a dépassé 5 s, et la puce de Cyprien a affiché « 2°C »
  // sans « Lambersart ». Une panne PASSAGÈRE a droit à un second essai ; deux essais de 3 s
  // tiennent dans le temps de la fonction. Un refus (403) n'est pas réessayé.
  let c = await communeDuPoint(lat, lon, { fetch: opts.fetch, delaiMs: 3000 });
  if (c.echec?.passager) c = await communeDuPoint(lat, lon, { fetch: opts.fetch, delaiMs: 3000 });
  if (c.echec) {
    await (opts.journal ?? journalParDefaut)({
      source: "commune",
      message: `${c.echec.passager ? "Commune indisponible (passager)" : "Commune REFUSÉE"} — ${c.echec.cause}`,
      userId: opts.userId ?? null, url: opts.url, meta: { statut: c.echec.statut, passager: c.echec.passager },
    });
  }
  return c.nom;
}

/** La température du moment, l'échec éventuel étant journalisé. */
export async function temperatureServeur(lat: number, lon: number, opts: { userId?: string | null; url: string; fetch?: typeof fetch; journal?: Journal }): Promise<number | null> {
  const t = await temperatureActuelle(lat, lon, { fetch: opts.fetch });
  await noter(t.echec, opts.url, opts.userId, opts.journal ?? journalParDefaut);
  return t.temp;
}
