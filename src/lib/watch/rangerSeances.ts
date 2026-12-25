/**
 * RANGER DANS `workouts` DES SÉANCES LUES EN DIRECT CHEZ UNE MARQUE (sorti de `polar/synchro` le 25/12/2026
 * pour servir aussi à Garmin). Une séance déjà là par une autre source n'est jamais comptée deux fois.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { ecartMemeSortie } from "@/lib/intervals/workoutRow";
import { causeStable, journaliserEchecUneFois } from "@/lib/journal/echecServeur";

export type Rangement = { fresh: number; refus: number; dejaLa: number; error?: string; status?: number };

export async function rangerSeances(
  admin: SupabaseClient,
  p: { userId: string; lignes: Record<string, unknown>[]; prefixe: string; source: string; marque: string;
    /** La marque envoie ses sorties une par une : les jumelles se retiennent en base d'un envoi à l'autre. */ uneParUne?: boolean },
): Promise<Rangement> {
  let fresh = 0, refus = 0, dejaLa = 0;
  if (!p.lignes.length) return { fresh, refus, dejaLa };
  const jours = [...new Set(p.lignes.map((l) => String(l.date)))];
  const lu = await admin.from("workouts").select("id, date, external_id, duration_seconds, sport, distance_km").eq("user_id", p.userId).in("date", jours);
  // Sans l'existant, on ne sait pas lesquelles sont nouvelles : on s'arrête, le passage suivant reprend.
  // Le statut est celui de la base : un refus durable (colonne absente) n'est pas pris pour une panne.
  if (lu.error) return { fresh, refus, dejaLa, error: `Séances en base illisibles : ${lu.error.code ?? "?"} ${lu.error.message}`, status: lu.status || 503 };
  const enBase = (lu.data ?? []) as { id: string; date: string; external_id: string | null; duration_seconds: number | null; sport: string | null; distance_km: number | string | null }[];
  const existantes = new Map(enBase.filter((w) => w.external_id).map((w) => [String(w.external_id), String(w.id)]));
  // ⚠️ La même sortie est peut-être DÉJÀ là par une autre source (activité reprise par intervals.icu,
  // course enregistrée au téléphone) : même jour, même SPORT, durée et distance proches
  // (`ecartMemeSortie`). La réécrire la compterait deux fois.
  const autres = enBase.filter((w) => !w.external_id?.startsWith(p.prefixe));
  // Migration 054 (montre) peut-être pas passée : PostgREST rejetterait la ligne ENTIÈRE.
  const aAppareil = !(await admin.from("workouts").select("appareil").limit(1)).error;
  // La plus PROCHE d'abord : deux courses le même jour (30 et 32 min) dont une seule déjà en base, et
  // « la première qui convient » écartait la mauvaise et doublait l'autre.
  // Les séances déjà écrites participent aussi : sinon la course du téléphone jumelle de A « prenait »
  // une autre course B du même jour, qui n'était alors jamais enregistrée.
  // Une par une (`uneParUne`), une sortie arrive sans ses voisines du jour : on remet TOUT le jour dans la balance,
  // celles déjà écrites et celles déjà reconnues ailleurs, gardées avec leur ligne. Le retour reçu avant l'aller
  // avait pris la séance du téléphone : quand l'aller, plus proche, arrive, le retour est rendu et écrit.
  const reconnues = new Map<string, { w: string; ligne: Record<string, unknown> }>();
  if (p.uneParUne && autres.length) {
    const { data, error, status } = await admin.from("seances_jumelles").select("external_id, workout_id, ligne").eq("user_id", p.userId).eq("marque", p.prefixe).in("workout_id", autres.map((w) => w.id));
    if (error) return { fresh, refus, dejaLa, error: `Séances jumelles illisibles : ${error.code ?? "?"} ${error.message}`, status: status || 503 };
    for (const r of (data ?? []) as { external_id: string; workout_id: string; ligne: Record<string, unknown> }[]) reconnues.set(r.external_id, { w: r.workout_id, ligne: r.ligne });
    // Rendue et écrite, mais pas oubliée (panne entre les deux) : elle tiendrait la place pour toujours.
    const ecritesDepuis = [...reconnues.keys()].filter((id) => existantes.has(id));
    if (ecritesDepuis.length) {
      const { error: e, status: st } = await admin.from("seances_jumelles").delete().eq("user_id", p.userId).in("external_id", ecritesDepuis);
      if (e) return { fresh, refus, dejaLa, error: `Séances jumelles non rendues : ${e.code ?? "?"} ${e.message}`, status: st || 503 };
      for (const id of ecritesDepuis) reconnues.delete(id);
    }
  }
  const recues = new Set(p.lignes.map((l) => String(l.external_id)));
  const absentes = [...reconnues].filter(([id]) => !recues.has(id) && !existantes.has(id)).map(([, r]) => r.ligne);
  const ecrites = p.uneParUne ? enBase.filter((w) => w.external_id?.startsWith(p.prefixe) && !recues.has(w.external_id)) as unknown as Record<string, unknown>[] : [];
  const deja = new Set<Record<string, unknown>>();
  const prises = new Set<string>();
  const paires = [...p.lignes, ...absentes, ...ecrites].flatMap((l) => autres
    .filter((w) => w.date === l.date)
    .map((w) => ({ l, w, ecart: ecartMemeSortie(w, { durees: [l.duration_seconds as number], sport: l.sport as string, km: l.distance_km == null ? null : Number(l.distance_km) })
      // Séance corrigée à la main depuis : la jumelle reste la sienne tant qu'aucune autre sortie n'en est plus proche.
      ?? (reconnues.get(String(l.external_id))?.w === w.id ? Number.MAX_SAFE_INTEGER : null) })))
    .filter((x): x is typeof x & { ecart: number } => x.ecart != null)
    .sort((a, b) => a.ecart - b.ecart || Number(existantes.has(String(a.l.external_id))) - Number(existantes.has(String(b.l.external_id))) || Number(reconnues.has(String(b.l.external_id))) - Number(reconnues.has(String(a.l.external_id))));
  for (const { l, w } of paires) if (!deja.has(l) && !prises.has(w.id)) { deja.add(l); prises.add(w.id); }
  // Les places encore tenues par une sortie toujours reconnue ne bougent pas ; les nouvelles prennent les autres.
  const tenues = new Set([...p.lignes, ...absentes].filter((l) => deja.has(l)).map((l) => reconnues.get(String(l.external_id))?.w));
  const libres = [...prises].filter((w) => !tenues.has(w));
  // Les sorties rendues d'abord : écrites PUIS oubliées comme jumelles, pour qu'une panne entre les deux se rejoue.
  const aEcrire = [...absentes.filter((l) => !deja.has(l)), ...p.lignes].sort((a, b) => Number(deja.has(a)) - Number(deja.has(b)));
  for (const ligne of aEcrire) {
    if (!aAppareil) delete ligne.appareil;
    const cle = String(ligne.external_id);
    const idBase = existantes.get(cle);
    if (!idBase && deja.has(ligne)) {
      if (p.uneParUne) {
        // Non retenue, la prochaine sortie ressemblante serait perdue : c'est un refus, donc elle sera renvoyée ou relue.
        // 23505 : un envoi simultané vient de prendre la même séance ; rejouée, la sortie retrouvera tout le jour.
        const { error } = await admin.from("seances_jumelles").upsert({ user_id: p.userId, external_id: cle, marque: p.prefixe, workout_id: reconnues.get(cle)?.w ?? libres.shift(), ligne }, { onConflict: "user_id,external_id" });
        if (error) {
          refus++;
          if (error.code !== "23505") await journaliserEchecUneFois(admin, { source: p.source, userId: p.userId, message: `Séance ${p.marque} jumelle non retenue : ${error.code ?? "?"} ${causeStable(error)}` });
          continue;
        }
      }
      dejaLa++; continue;
    }
    // À la mise à jour, le dénivelé n'est pas réécrit : on n'efface pas une valeur posée depuis.
    const { elevation_gain_m: _g, elevation_loss_m: _p, ...sansRelief } = ligne;
    void _g; void _p;
    const { error: ePremiere } = idBase
      ? await admin.from("workouts").update(sansRelief).eq("id", idBase)
      : await admin.from("workouts").insert(ligne);
    let error = ePremiere;
    // 23505 : un autre passage vient d'écrire la même séance (index unique user_id, external_id).
    if (error?.code === "23505" && !idBase) {
      const { error: eSeconde } = await admin.from("workouts").update(sansRelief).eq("user_id", p.userId).eq("external_id", String(ligne.external_id));
      error = eSeconde;
      if (!error && !reconnues.has(cle)) continue;
    }
    if (!error && reconnues.has(cle)) {
      const { error: eOubli } = await admin.from("seances_jumelles").delete().eq("user_id", p.userId).eq("external_id", cle);
      error = eOubli;
    }
    if (error) {
      refus++;
      await journaliserEchecUneFois(admin, { source: p.source, userId: p.userId, message: `Séance ${p.marque} refusée par la base : ${error.code ?? "?"} ${causeStable(error)}` });
    } else if (!idBase) fresh++;
  }
  return { fresh, refus, dejaLa };
}
