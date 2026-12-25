/**
 * LA CHARGE D'UNE SORTIE VÉLO REÇUE EN DIRECT (Garmin, Hammerhead), d'après la FC (25/12/2026).
 *
 * Ces marques n'envoient pas de charge : `estimateTSS` comptait 50 points par heure à vélo, sortie tranquille ou très dure.
 * Ici : une heure au seuil vaut 100, et la charge suit le carré de la FC moyenne rapportée au seuil. Le seuil est celui du
 * coach : mesuré, sinon 92 % de la FC max connue. Sans FC ou sans repère mesuré : `null`, et la durée sert, comme avant.
 * Les watts ne servent pas : il faudrait la puissance au seuil du coureur, que Pacevo ne connaît pas.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { seLitEnVitesse } from "@/lib/activities/vitesse";
import { reperesFcDeLAthlete } from "@/lib/coach/fcMaxServeur";

const nombre = (v: unknown): number | null => { const n = Number(v); return v != null && Number.isFinite(n) && n > 0 ? n : null; };

export function chargeVelo(s: { fcMoy: unknown; fcMax?: unknown; secondes: unknown }, r: { max: number | null; seuil: number | null }): number | null {
  const fc = nombre(s.fcMoy), secondes = nombre(s.secondes), pic = nombre(s.fcMax);
  if (fc == null || secondes == null || fc < 60 || fc > 240) return null;
  // Un pic plus haut que la FC max connue la remplace ; seul, il n'en est pas une.
  const max = r.max != null ? Math.max(r.max, pic != null && pic <= 240 ? pic : 0) : null;
  const seuil = r.seuil ?? (max != null ? max * 0.92 : null);
  if (seuil == null) return null;
  // Au-delà de 110 % du seuil en moyenne, c'est le capteur ou le repère qui se trompe.
  return Math.round((secondes / 3600) * 100 * Math.min(fc / seuil, 1.1) ** 2);
}

/** Complète `tss` des lignes vélo qui ont une FC et pas de charge. Repères illisibles (journalisés) : rien n'est écrit. */
export async function completerChargeVelo(admin: SupabaseClient, userId: string, lignes: Record<string, unknown>[]): Promise<void> {
  const velo = lignes.filter((l) => seLitEnVitesse(l.sport as string | null) && l.tss == null && nombre(l.avg_hr) != null);
  if (!velo.length) return;
  const r = await reperesFcDeLAthlete(admin, userId);
  if (!r) return;
  for (const l of velo) { const c = chargeVelo({ fcMoy: l.avg_hr, fcMax: l.max_hr, secondes: l.duration_seconds }, r); if (c != null) l.tss = c; }
}
