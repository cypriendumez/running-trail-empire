/** Lire le lot venu du téléphone, écarter les copies d'une même sortie, puis ranger (serveur uniquement). */
import type { SupabaseClient } from "@supabase/supabase-js";
import { joursVoisins } from "@/lib/enregistrer/dejaMontre";
import { rangerSeances } from "@/lib/watch/rangerSeances";
import { APPLE, type Origine } from "./origines";
import { lireSeance, sansJumelles, type DejaRangee, type SeanceSante } from "./seances";

type Ligne = { external_id: unknown; debut?: unknown; duration_seconds?: unknown; distance_km?: unknown };
const rangee = (r: Ligne): DejaRangee => ({
  externalId: String(r.external_id), debut: Date.parse(String(r.debut ?? "")), secondes: Number(r.duration_seconds) || 0,
  km: r.distance_km == null ? null : Number(r.distance_km),
});

export type RangementSante = { fresh: number; refus: number; illisibles: number; echec?: { quoi: string; erreur: { message: string; code?: string }; statut: number | null } };

export async function rangerSante(admin: SupabaseClient, userId: string, bruts: unknown[], maintenant = Date.now(), origine: Origine = APPLE): Promise<RangementSante> {
  const lues = bruts.map((b) => lireSeance(b, userId, maintenant, origine)).filter((s): s is SeanceSante => s !== null);
  const vide = { fresh: 0, refus: 0, illisibles: bruts.length - lues.length };
  if (!lues.length) return vide;
  const jours = joursVoisins([...new Set(lues.map((s) => String(s.ligne.date)))]);
  const [ecrites, reconnues] = await Promise.all([
    admin.from("workouts").select("external_id, debut, duration_seconds, distance_km").eq("user_id", userId).like("external_id", `${origine.prefixe}%`).in("date", jours),
    // ⚠️ Une copie déjà reconnue comme celle d'une AUTRE source (Garmin, téléphone) compte aussi : l'oublier faisait
    // entrer en double la copie suivante de la même course (relecture du 01/01/2027).
    admin.from("seances_jumelles").select("external_id, ligne").eq("user_id", userId).eq("marque", origine.prefixe).in("ligne->>date", jours),
  ]);
  // Sans les séances déjà rangées, on ne sait pas laquelle garder : le passage suivant reprend.
  if (ecrites.error) return { ...vide, echec: { quoi: "Séances rangées illisibles", erreur: ecrites.error, statut: ecrites.status } };
  if (reconnues.error) return { ...vide, echec: { quoi: "Séances jumelles illisibles", erreur: reconnues.error, statut: reconnues.status } };
  const connues = [
    ...((ecrites.data ?? []) as Ligne[]).map(rangee),
    ...((reconnues.data ?? []) as { external_id: string; ligne: Omit<Ligne, "external_id"> }[]).map((j) => rangee({ ...j.ligne, external_id: j.external_id })),
  ];
  const r = await rangerSeances(admin, { userId, lignes: sansJumelles(lues, connues).map((s) => s.ligne), prefixe: origine.prefixe, source: origine.journal, marque: origine.marque, uneParUne: true });
  if (r.error) return { ...vide, echec: { quoi: "Rangement impossible", erreur: { message: r.error }, statut: r.status ?? null } };
  return { ...vide, fresh: r.fresh, refus: r.refus };
}
