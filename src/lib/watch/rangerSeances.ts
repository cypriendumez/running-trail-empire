/**
 * RANGER DANS `workouts` DES SÉANCES LUES EN DIRECT CHEZ UNE MARQUE (sorti de `polar/synchro` le 25/12/2026
 * pour servir aussi à Garmin). Une séance déjà là par une autre source n'est jamais comptée deux fois.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { placeSeule } from "@/lib/coach/placeSeule";
import { ecartMemeSortie, memeDuree } from "@/lib/intervals/workoutRow";
import { causeStable, journaliserEchecUneFois } from "@/lib/journal/echecServeur";

export type Rangement = { fresh: number; refus: number; dejaLa: number; error?: string; status?: number };

type Demande = { userId: string; lignes: Record<string, unknown>[]; prefixe: string; source: string; marque: string;
    /** La marque envoie ses sorties une par une : les jumelles se retiennent en base d'un envoi à l'autre. */ uneParUne?: boolean };

/** Le temps laissé à un autre envoi du même coureur pour finir. Au-delà : refus, donc renvoi ou relecture. */
const ATTENTE_RANGEMENT_MS = 4000;

export async function rangerSeances(admin: SupabaseClient, p: Demande): Promise<Rangement> {
  if (!p.uneParUne || !p.lignes.length) return ranger(admin, p);
  const place = await placeSeule(admin, p.userId, "rangement", () => ranger(admin, p), ATTENTE_RANGEMENT_MS);
  return place.pris ? place.r : { fresh: 0, refus: 0, dejaLa: 0, error: "Un autre envoi du même coureur est en cours", status: 503 };
}

/** Un téléphone écrit sa course en arrivant : une fin à moins de ce délai de l'écriture, c'est la même sortie. */
const FIN_PROCHE_MS = 10 * 60_000;
type Datee = { debut?: unknown; duration_seconds?: unknown; distance_km?: unknown };
/** Deux sorties d'un même coureur se chevauchent-elles ? `null` : l'heure de départ manque à l'une. */
function chevauche(a: Datee, b: Datee): boolean | null {
  const ta = Date.parse(String(a.debut ?? "")), tb = Date.parse(String(b.debut ?? ""));
  if (!Number.isFinite(ta) || !Number.isFinite(tb)) return null;
  return Math.abs(ta - tb) < 1000 * (Number(ta < tb ? a.duration_seconds : b.duration_seconds) || 0);
}

/**
 * Parties ensemble, la même sortie entière ? Au moins la moitié de la plus courte en commun (une pause coupée par un seul
 * appareil raccourcit sa durée : 1 h 35 et 2 h), et la même distance à 15 % près, ou la même durée si une distance manque.
 * ⚠️ Un appareil éteint à mi-course n'a que la moitié des kilomètres : la garder seule perdait l'autre. Mieux vaut deux lignes.
 */
function memeSortieEntiere(a: Datee, b: Datee): boolean {
  const ta = Date.parse(String(a.debut)) / 1000, tb = Date.parse(String(b.debut)) / 1000, la = Number(a.duration_seconds), lb = Number(b.duration_seconds);
  const commun = Math.min(ta + la, tb + lb) - Math.max(ta, tb), ka = Number(a.distance_km), kb = Number(b.distance_km);
  return commun * 2 >= Math.min(la, lb) && (ka > 0 && kb > 0 ? Math.abs(ka - kb) <= 0.15 * Math.max(ka, kb) : memeDuree(la, lb));
}

async function ranger(admin: SupabaseClient, p: Demande): Promise<Rangement> {
  let fresh = 0, refus = 0, dejaLa = 0;
  if (!p.lignes.length) return { fresh, refus, dejaLa };
  const jours = [...new Set(p.lignes.map((l) => String(l.date)))];
  const lu = await admin.from("workouts").select(`id, date, external_id, duration_seconds, sport, distance_km${p.uneParUne ? ", debut, created_at, source" : ""}`).eq("user_id", p.userId).in("date", jours);
  // Sans l'existant, on ne sait pas lesquelles sont nouvelles : on s'arrête, le passage suivant reprend.
  // Le statut est celui de la base : un refus durable (colonne absente) n'est pas pris pour une panne.
  if (lu.error) return { fresh, refus, dejaLa, error: `Séances en base illisibles : ${lu.error.code ?? "?"} ${lu.error.message}`, status: lu.status || 503 };
  // `debut` n'existe qu'avec la migration 064 : Polar, déjà en ligne, ne la demande pas.
  const enBase = (lu.data ?? []) as unknown as { id: string; date: string; external_id: string | null; duration_seconds: number | null; sport: string | null; distance_km: number | string | null; debut?: string | null; created_at?: string; source?: string | null }[];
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
    }
  }
  const recues = new Set(p.lignes.map((l) => String(l.external_id)));
  const absentes = [...reconnues].filter(([id]) => !recues.has(id) && !existantes.has(id)).map(([, r]) => r.ligne);
  const ecrites = p.uneParUne ? enBase.filter((w) => w.external_id?.startsWith(p.prefixe) && !recues.has(w.external_id)) as unknown as Record<string, unknown>[] : [];
  const deja = new Set<Record<string, unknown>>();
  const prises = new Set<string>();
  const ecartDe = (l: Record<string, unknown>, w: (typeof autres)[number]): number | null => {
    const ensemble = chevauche(l, w);
    // Une séance écrite avant que la sortie commence n'est pas elle.
    if (ensemble === false || Date.parse(w.created_at ?? "") < Date.parse(String(l.debut ?? ""))) return null;
    if (ensemble && l.sport === w.sport && memeSortieEntiere(l, w)) return Math.abs(Number(l.duration_seconds) - Number(w.duration_seconds)) - 1e6;
    const ecart = ecartMemeSortie(w, { durees: [l.duration_seconds as number], sport: l.sport as string, km: l.distance_km == null ? null : Number(l.distance_km) });
    if (ecart != null) {
      const fin = Date.parse(String(l.debut ?? "")) + Number(l.duration_seconds) * 1000;
      const sure = w.source === "phone_gps" && Math.abs(Date.parse(w.created_at ?? "") - fin) < FIN_PROCHE_MS;
      return sure ? ecart - 1e6 : ecart;
    }
    // Séance du téléphone corrigée à la main depuis : la jumelle reste la sienne tant qu'aucune autre sortie n'en est plus
    // proche. Corrigée par la MARQUE (autre sport, autre durée), ce n'est plus la même sortie.
    const r = reconnues.get(String(l.external_id));
    return r?.w === w.id && r.ligne.duration_seconds === l.duration_seconds && r.ligne.sport === l.sport ? Number.MAX_SAFE_INTEGER : null;
  };
  const ecrite = (l: Record<string, unknown>) => Number(existantes.has(String(l.external_id)));
  const paires = [...p.lignes, ...absentes, ...ecrites].flatMap((l) => autres.filter((w) => w.date === l.date).map((w) => ({ l, w, ecart: ecartDe(l, w) })))
    .filter((x): x is typeof x & { ecart: number } => x.ecart != null)
    // À égalité, une sortie déjà écrite laisse la place : l'autre entrerait en double.
    .sort((a, b) => a.ecart - b.ecart || ecrite(a.l) - ecrite(b.l));
  for (const { l, w } of paires) if (!deja.has(l) && !prises.has(w.id)) { deja.add(l); prises.add(w.id); }
  // Une sortie toujours reconnue garde sa séance ; les nouvelles en prennent une libre DU MÊME JOUR (rangée sous un autre
  // jour, sa fiche ne serait jamais relue avec ses voisines ; dans le jour, tout est remis dans la balance à chaque envoi).
  const jourDe = new Map(autres.map((w) => [w.id, w.date]));
  const tenue = (l: Record<string, unknown>) => { const w = reconnues.get(String(l.external_id))?.w; return w && deja.has(l) && jourDe.get(w) === l.date ? w : undefined; };
  const occupees = new Set([...p.lignes, ...absentes].map(tenue).filter((w) => w != null));
  const placer = (l: Record<string, unknown>): string | undefined => {
    const w = tenue(l) ?? [...prises].find((x) => !occupees.has(x) && jourDe.get(x) === l.date);
    if (w) occupees.add(w);
    return w;
  };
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
        const { error } = await admin.from("seances_jumelles").upsert({ user_id: p.userId, external_id: cle, marque: p.prefixe, workout_id: placer(ligne), ligne }, { onConflict: "user_id,external_id" });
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
    let error = ePremiere, nouvelle = !idBase;
    // 23505 : un autre passage vient d'écrire la même séance (index unique user_id, external_id).
    if (error?.code === "23505" && !idBase) {
      const { error: eSeconde } = await admin.from("workouts").update(sansRelief).eq("user_id", p.userId).eq("external_id", String(ligne.external_id));
      error = eSeconde; nouvelle = false;
    }
    if (!error && reconnues.has(cle)) {
      const { error: eOubli } = await admin.from("seances_jumelles").delete().eq("user_id", p.userId).eq("external_id", cle);
      error = eOubli;
    }
    if (error) {
      refus++;
      await journaliserEchecUneFois(admin, { source: p.source, userId: p.userId, message: `Séance ${p.marque} refusée par la base : ${error.code ?? "?"} ${causeStable(error)}` });
    } else if (nouvelle) fresh++;
  }
  return { fresh, refus, dejaLa };
}
