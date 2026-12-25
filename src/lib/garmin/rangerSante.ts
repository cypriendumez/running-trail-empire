/** Range la santé reçue de Garmin. Toute erreur est RENDUE : l'appelant demande alors à Garmin de renvoyer. */
import type { SupabaseClient } from "@supabase/supabase-js";
import { COLONNES_VFC, serieVfc, type LigneVfcBrute } from "@/lib/health/vfc";
import { fusionnerMetriquesGarmin } from "@/lib/intervals/metriquesGarmin";
import { matineeFinie, metriquesDe, nuitDe, remplaceNuit, vfcDe, type NuitConnue, type NuitLue } from "./sante";

type Entree = Record<string, unknown>;
export type EnvoiSante = { sommeils: Entree[]; vfc: Entree[]; resumes: Entree[]; mesures: Entree[]; reposLe?: string | null };
type Erreur = { code?: string | null; message?: string | null } | null;
/** Ce qui attend pour un jour : une nuit reçue trop tôt, une VFC dont la nuit n'est pas encore sûre. */
type Attente = { nuit: Entree | null; vfc: Entree | null };
type Suivi = { date: string; debut: number | null; fin: number | null; finale: boolean; attente: Attente | null };
type EnBase = { date: string; total_sleep_min: number; sleep_score: number | null; source: string | null };
/** Une attente plus vieille ne sert plus à décider d'une journée ; elle s'efface avec le suivi (`purgerNuits`). */
const JOURS_ATTENTE = 2;
export const JOURS_SUIVI = 10;
const jourIl = (maintenant: number, jours: number) => new Date(maintenant - jours * 86_400_000).toISOString().slice(0, 10);
const jourDe = (v: unknown) => String(v).slice(0, 10);
/** La VFC d'un jour, AVEC sa mesure : 58 en rMSSD et 58 en SDNN ne sont pas la même nuit. */
const empreinteVfc = (l: LigneVfcBrute) => { const s = serieVfc([l]); return s.metrique ? `${s.metrique}:${s.lignes[0].hrv_ms}` : ""; };

/**
 * CE QU'ON FAIT D'UN JOUR, sans réseau. Tout ce qui attendait est relu avec ce qui arrive : une nuit reçue trop tôt
 * cède la place à une version complète, ou compte telle quelle une fois la matinée finie.
 */
export function deciderJour(userId: string, o: { sommeils: Entree[]; vfc: Entree[]; suivi: Suivi | null; enBase: EnBase | null }, maintenant: number) {
  const connue: NuitConnue | null = o.enBase ? { debut: o.suivi?.debut == null ? null : Number(o.suivi.debut), fin: o.suivi?.fin == null ? null : Number(o.suivi.fin), finale: o.suivi?.finale === true, minutes: o.enBase.total_sleep_min } : null;
  const attendait = o.suivi?.attente ?? null;
  let retenue: NuitLue | null = null, trop: { brut: Entree; n: NuitLue } | null = null;
  for (const brut of [...(attendait?.nuit ? [attendait.nuit] : []), ...o.sommeils]) {
    const n = nuitDe(brut, userId, maintenant);
    if (!n) continue;
    const rivale: NuitLue | null = trop?.n ?? retenue;
    if (!remplaceNuit(n, rivale ? { debut: rivale.debut, fin: rivale.fin, finale: rivale.finale, minutes: rivale.ligne.total_sleep_min } : connue)) continue;
    if (n.tropTot) trop = { brut, n }; else { retenue = n; trop = null; }
  }
  // Une moyenne de VFC sur trois heures n'est pas celle de la nuit : elle attend une nuit sûre, ou la fin de la matinée.
  const brutVfc = [...(attendait?.vfc ? [attendait.vfc] : []), ...o.vfc].filter((v) => vfcDe(v, userId)).at(-1) ?? null;
  const vfcSure = brutVfc != null && !trop && (retenue != null || connue != null || maintenant >= matineeFinie(brutVfc));
  const attente: Attente | null = trop || (brutVfc && !vfcSure) ? { nuit: trop?.brut ?? null, vfc: vfcSure ? null : brutVfc } : null;
  return { retenue, vfc: vfcSure ? vfcDe(brutVfc, userId) : null, attente, aNoter: retenue != null || attente != null || attendait != null,
    suivi: retenue ? { debut: retenue.debut, fin: retenue.fin, finale: retenue.finale } : { debut: connue?.debut ?? null, fin: connue?.fin ?? null, finale: connue?.finale ?? false } };
}

/** `nuits` : les jours dont le sommeil ou la VFC vient de CHANGER en base. Un renvoi à l'identique n'y est pas. */
export async function rangerSante(admin: SupabaseClient, userId: string, e: EnvoiSante, maintenant: number): Promise<{ nuits: string[]; erreurs: string[] }> {
  const erreurs: string[] = [], nuits = new Set<string>();
  const rate = (quoi: string, err: Erreur) => { erreurs.push(`${quoi} : ${err?.code ?? "?"} ${err?.message ?? ""}`); };

  const sommeils = e.sommeils.filter((x) => nuitDe(x, userId, maintenant)), vfcs = e.vfc.filter((x) => vfcDe(x, userId));
  const recus = [...sommeils, ...vfcs].map((x) => jourDe(x.calendarDate));
  const depuis = [jourIl(maintenant, JOURS_ATTENTE), ...recus].sort()[0];
  const suivi = await admin.from("garmin_nuits").select("date, debut, fin, finale, attente").eq("user_id", userId).gte("date", depuis);
  if (suivi.error) rate("Suivi des nuits illisible", suivi.error);
  else {
    const suivis = new Map(((suivi.data ?? []) as Suivi[]).map((x) => [jourDe(x.date), x]));
    const jours = [...new Set([...recus, ...[...suivis].filter(([, s]) => s.attente).map(([d]) => d)])];
    const [base, vfcBase] = jours.length ? await Promise.all([
      admin.from("sleep_data").select("date, total_sleep_min, sleep_score, source").eq("user_id", userId).in("date", jours),
      admin.from("hrv_data").select(COLONNES_VFC).eq("user_id", userId).in("date", jours),
    ]) : [{ data: [], error: null }, { data: [], error: null }];
    if (base.error || vfcBase.error) rate("Nuits en base illisibles", base.error ?? vfcBase.error);
    else {
      const enBase = new Map(((base.data ?? []) as EnBase[]).filter((x) => x.source === "garmin").map((x) => [jourDe(x.date), x]));
      const vfcConnues = new Map(((vfcBase.data ?? []) as LigneVfcBrute[]).map((x) => [jourDe(x.date), empreinteVfc(x)]));
      const decisions = jours.map((jour) => ({ jour, ...deciderJour(userId, {
        sommeils: sommeils.filter((x) => jourDe(x.calendarDate) === jour), vfc: vfcs.filter((x) => jourDe(x.calendarDate) === jour), suivi: suivis.get(jour) ?? null, enBase: enBase.get(jour) ?? null,
      }, maintenant) }));

      let ecrites = true;
      const lignes = decisions.flatMap((d) => (d.retenue ? [d.retenue.ligne] : [])), lignesVfc = decisions.flatMap((d) => (d.vfc ? [d.vfc] : []));
      if (lignes.length) {
        const { error } = await admin.from("sleep_data").upsert(lignes, { onConflict: "user_id,date" });
        if (error) { ecrites = false; rate("Nuits non enregistrées", error); }
        else for (const l of lignes) { const a = enBase.get(l.date); if (!a || a.total_sleep_min !== l.total_sleep_min || a.sleep_score !== l.sleep_score) nuits.add(l.date); }
      }
      if (lignesVfc.length) {
        const { error } = await admin.from("hrv_data").upsert(lignesVfc, { onConflict: "user_id,date" });
        if (error) { ecrites = false; rate("VFC non enregistrée", error); }
        else for (const l of lignesVfc) if (vfcConnues.get(l.date) !== empreinteVfc(l)) nuits.add(l.date);
      }
      // Le suivi EN DERNIER : la mise de côté ne s'efface qu'une fois la nuit et sa VFC bien rangées.
      const suivies = ecrites ? decisions.filter((d) => d.aNoter).map((d) => ({ user_id: userId, date: d.jour, ...d.suivi, attente: d.attente })) : [];
      if (suivies.length) {
        const { error } = await admin.from("garmin_nuits").upsert(suivies, { onConflict: "user_id,date" });
        if (error) rate("Suivi des nuits non enregistré", error);
      }
    }
  }

  const m = metriquesDe(e.resumes, e.mesures, maintenant, e.reposLe ?? null), neuves = m?.metriques;
  if (neuves) {
    const { data, error } = await admin.from("profiles").select("garmin_metrics").eq("id", userId).maybeSingle();
    if (error || !data) rate("Métriques illisibles", error ?? { message: "profil absent" });
    else {
      const avant = (data as { garmin_metrics?: Entree | null }).garmin_metrics ?? null;
      const fusion = fusionnerMetriquesGarmin(avant, neuves);
      // Un ancien relevé arrivé en retard entre dans la courbe, sans devenir la valeur du moment.
      if (neuves.vo2maxHistory.length) fusion.vo2max = fusion.vo2maxHistory.at(-1)?.v ?? fusion.vo2max;
      const { updatedAt: _a, ...x } = fusion, { updatedAt: _b, ...y } = fusionnerMetriquesGarmin(avant, { ...neuves, restingHR: null, vo2maxHistory: [] });
      void _a; void _b;
      if (JSON.stringify(x) !== JSON.stringify(y)) {
        // Garmin envoie FC de repos et VO2max séparément, parfois au même instant : l'écriture n'aboutit que si
        // personne n'a écrit depuis notre lecture. Sinon, Garmin renvoie et on recommence.
        const lu = typeof avant?.updatedAt === "string" ? avant.updatedAt : null;
        const maj = admin.from("profiles").update({ garmin_metrics: fusion }).eq("id", userId);
        const { data: ecrit, error: eMetriques } = await (lu ? maj.eq("garmin_metrics->>updatedAt", lu) : maj.is("garmin_metrics->>updatedAt", null)).select("id");
        if (eMetriques || !ecrit?.length) rate("Métriques non enregistrées", eMetriques ?? { message: "modifiées entre-temps" });
        else {
          if (neuves.vo2maxHistory.length && fusion.vo2max != null) {
            const { error: eVo2 } = await admin.from("profiles").update({ garmin_vo2max: fusion.vo2max }).eq("id", userId);
            if (eVo2) rate("VO2max non enregistrée", eVo2);
          }
          if (m?.reposLe) {
            const { error: eRepos } = await admin.from("garmin_liaisons").update({ fc_repos_le: m.reposLe }).eq("user_id", userId);
            if (eRepos) rate("Jour de la FC de repos non noté", eRepos);
          }
        }
      }
    }
  }
  return { nuits: [...nuits], erreurs };
}

/** Les coureurs dont une nuit ou une VFC attend. `rangerSante`, appelé sans rien de neuf, la relit et tranche. */
export async function coureursEnAttente(admin: SupabaseClient, maintenant: number): Promise<{ userIds: string[]; erreur: Erreur }> {
  const { data, error } = await admin.from("garmin_nuits").select("user_id").not("attente", "is", null).gte("date", jourIl(maintenant, JOURS_ATTENTE)).limit(200);
  return { userIds: [...new Set(((data ?? []) as { user_id: string }[]).map((l) => l.user_id))], erreur: error };
}

/** Le suivi porte des mesures de santé en attente : effacé au bout de dix jours, même pour un coureur dont plus rien n'arrive. */
export async function purgerNuits(admin: SupabaseClient, maintenant: number): Promise<Erreur> {
  const { error } = await admin.from("garmin_nuits").delete().lt("date", jourIl(maintenant, JOURS_SUIVI));
  return error;
}
