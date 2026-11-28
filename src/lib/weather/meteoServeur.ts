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

/** La température du moment, l'échec éventuel étant journalisé. */
export async function temperatureServeur(lat: number, lon: number, opts: { userId?: string | null; url: string; fetch?: typeof fetch; journal?: Journal }): Promise<number | null> {
  const t = await temperatureActuelle(lat, lon, { fetch: opts.fetch });
  await noter(t.echec, opts.url, opts.userId, opts.journal ?? journalParDefaut);
  return t.temp;
}
