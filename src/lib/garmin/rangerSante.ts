/** Range la santé reçue de Garmin. Toute erreur est RENDUE : l'appelant demande alors à Garmin de renvoyer. */
import type { SupabaseClient } from "@supabase/supabase-js";
import { nuitDegradee } from "@/lib/coach/recuperation";
import { fusionnerMetriquesGarmin } from "@/lib/intervals/metriquesGarmin";
import { metriquesDe, nuitDe, remplaceNuit, vfcDe, type NuitConnue, type NuitLue } from "./sante";

type Entree = Record<string, unknown>;
export type EnvoiSante = { sommeils: Entree[]; vfc: Entree[]; resumes: Entree[]; mesures: Entree[]; reposLe?: string | null };
type Erreur = { code?: string | null; message?: string | null } | null;
type Attente = { nuit: Entree; vfc: Entree | null };
type Suivi = { date: string; debut: number | null; finale: boolean; attente: Attente | null };
const JOURS_SUIVI = 10;

/** `nuit` : une mesure de la nuit est entrée. `corrigees` : jours dont la nuit est passée de bonne à mauvaise, ou l'inverse. */
export async function rangerSante(admin: SupabaseClient, userId: string, e: EnvoiSante, maintenant: number): Promise<{ nuit: boolean; corrigees: string[]; erreurs: string[] }> {
  const erreurs: string[] = [], corrigees: string[] = [];
  let nuit = false;
  const rate = (quoi: string, err: Erreur) => { erreurs.push(`${quoi} : ${err?.code ?? "?"} ${err?.message ?? ""}`); };

  const lues = e.sommeils.map((brut) => ({ brut, n: nuitDe(brut, userId, maintenant) })).filter((x): x is { brut: Entree; n: NuitLue } => x.n !== null);
  const vfc = e.vfc.map((brut) => ({ brut, l: vfcDe(brut, userId) })).filter((x): x is { brut: Entree; l: NonNullable<ReturnType<typeof vfcDe>> } => x.l !== null);
  const dates = [...new Set([...lues.map((x) => x.n.ligne.date), ...vfc.map((x) => x.l.date)])];
  if (dates.length) {
    const [base, suivi] = await Promise.all([
      admin.from("sleep_data").select("date, total_sleep_min, sleep_score, source").eq("user_id", userId).in("date", dates),
      admin.from("garmin_nuits").select("date, debut, finale, attente").eq("user_id", userId).in("date", dates),
    ]);
    if (base.error || suivi.error) rate("Nuits en base illisibles", base.error ?? suivi.error);
    else {
      const enBase = new Map(((base.data ?? []) as { date: string; total_sleep_min: number; sleep_score: number | null; source: string | null }[]).filter((x) => x.source === "garmin").map((x) => [String(x.date).slice(0, 10), x]));
      const suivis = new Map(((suivi.data ?? []) as Suivi[]).map((x) => [String(x.date).slice(0, 10), x]));
      const retenues = new Map<string, NuitLue>(), attentes = new Map<string, Attente>();
      for (const { brut, n } of lues) {
        const jour = n.ligne.date, deja = enBase.get(jour), s = suivis.get(jour), r = retenues.get(jour);
        const connue: NuitConnue | null = r ? { debut: r.debut, finale: r.finale, minutes: r.ligne.total_sleep_min }
          : deja ? { debut: s?.debut == null ? null : Number(s.debut), finale: s?.finale === true, minutes: deja.total_sleep_min } : null;
        if (n.tropTot) { if (!connue) attentes.set(jour, { nuit: brut, vfc: null }); continue; }
        if (remplaceNuit(n, connue)) { retenues.set(jour, n); attentes.delete(jour); }
      }
      // La VFC d'une nuit mise de côté attend avec elle : une moyenne sur trois heures n'est pas celle de la nuit.
      const vfcAEcrire = new Map<string, (typeof vfc)[number]["l"]>();
      for (const [jour, a] of attentes) a.vfc = suivis.get(jour)?.attente?.vfc ?? null;
      for (const { brut, l } of vfc) {
        const enAttente = attentes.get(l.date) ?? (retenues.has(l.date) ? null : suivis.get(l.date)?.attente ?? null);
        if (enAttente) attentes.set(l.date, { ...enAttente, vfc: brut }); else vfcAEcrire.set(l.date, l);
      }
      // Une nuit définitive arrive seule après une provisoire mise de côté : la VFC gardée avec elle s'écrit.
      for (const jour of retenues.keys()) {
        const gardee = suivis.get(jour)?.attente?.vfc, l = gardee && !vfcAEcrire.has(jour) ? vfcDe(gardee, userId) : null;
        if (l) vfcAEcrire.set(jour, l);
      }

      let ecrites = true;
      if (retenues.size) {
        const { error } = await admin.from("sleep_data").upsert([...retenues.values()].map((n) => n.ligne), { onConflict: "user_id,date" });
        if (error) { ecrites = false; rate("Nuits non enregistrées", error); }
        else { nuit = true; for (const [jour, n] of retenues) { const d = enBase.get(jour); if (d && nuitDegradee(d) !== nuitDegradee(n.ligne)) corrigees.push(jour); } }
      }
      if (vfcAEcrire.size) {
        const { error } = await admin.from("hrv_data").upsert([...vfcAEcrire.values()], { onConflict: "user_id,date" });
        if (error) { ecrites = false; rate("VFC non enregistrée", error); } else nuit = true;
      }
      // Le suivi EN DERNIER : la mise de côté ne s'efface qu'une fois la nuit et sa VFC bien rangées.
      const lignes = ecrites ? [...[...retenues].map(([date, n]) => ({ user_id: userId, date, debut: n.debut, finale: n.finale, attente: null as Attente | null })),
        ...[...attentes].map(([date, attente]) => ({ user_id: userId, date, debut: null, finale: false, attente }))] : [];
      if (lignes.length) {
        const { error } = await admin.from("garmin_nuits").upsert(lignes, { onConflict: "user_id,date" });
        if (error) rate("Suivi des nuits non enregistré", error);
        else {
          const { error: eVieux } = await admin.from("garmin_nuits").delete().eq("user_id", userId).lt("date", new Date(maintenant - JOURS_SUIVI * 86_400_000).toISOString().slice(0, 10));
          if (eVieux) rate("Vieux suivi des nuits non effacé", eVieux);
        }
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
  return { nuit, corrigees, erreurs };
}

/** Les nuits mises de côté, relues : `nuitDe` les accepte dès que le délai est passé. */
export async function nuitsEnAttente(admin: SupabaseClient, maintenant: number): Promise<{ parCoureur: Map<string, { sommeils: Entree[]; vfc: Entree[] }>; erreur: Erreur }> {
  const parCoureur = new Map<string, { sommeils: Entree[]; vfc: Entree[] }>();
  const { data, error } = await admin.from("garmin_nuits").select("user_id, attente").not("attente", "is", null).gte("date", new Date(maintenant - 2 * 86_400_000).toISOString().slice(0, 10)).limit(200);
  for (const l of (data ?? []) as { user_id: string; attente: Attente }[]) {
    if (nuitDe(l.attente.nuit, l.user_id, maintenant)?.tropTot) continue;
    const c = parCoureur.get(l.user_id) ?? { sommeils: [], vfc: [] };
    c.sommeils.push(l.attente.nuit); if (l.attente.vfc) c.vfc.push(l.attente.vfc);
    parCoureur.set(l.user_id, c);
  }
  return { parCoureur, erreur: error };
}
