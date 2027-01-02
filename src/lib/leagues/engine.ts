// ─────────────────────────────────────────────────────────────────────────────
//  Moteur de ligues — génération hebdo + score + classement.
//  Score de la semaine = distance + dénivelé + régularité + bonus sortie longue,
//  calculé sur les séances de COURSE de la semaine ISO en cours (lundi → dimanche).
//  Palier = moyenne des 4 semaines complètes précédentes, par seuils (`SEUILS_PALIER`).
//  Idempotent : peut tourner à chaque synchro (upsert par (league_id, user_id)).
// ─────────────────────────────────────────────────────────────────────────────
import type { SupabaseClient } from "@supabase/supabase-js";
import { isRun } from "@/lib/intervals/sport";
import { journaliserEchecUneFois, causeStable } from "@/lib/journal/echecServeur";
import { lireActions, pointsDesActions, type Action } from "@/lib/leagues/actions";
import { jourLocal } from "@/lib/streak/compute";
import { estCompteDemo } from "@/lib/brand/compteDemo";
import { comptesAvecAccord, separerParAccord, MESSAGE_SANS_ACCORD } from "@/lib/auth/accordsComptes";

const TIER_NAMES: Record<string, string> = {
  bronze: "Ligue Bronze", silver: "Ligue Argent", gold: "Ligue Or", platinum: "Ligue Platine", diamond: "Ligue Diamant",
};

// Lundi (début) et dimanche (fin) de la semaine ISO courante → YYYY-MM-DD.
export function weekBounds(now = new Date()): { weekStart: string; weekEnd: string } {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const dayMon0 = (d.getUTCDay() + 6) % 7; // 0 = lundi … 6 = dimanche
  const monday = new Date(d); monday.setUTCDate(d.getUTCDate() - dayMon0);
  const sunday = new Date(monday); sunday.setUTCDate(monday.getUTCDate() + 6);
  const iso = (x: Date) => x.toISOString().slice(0, 10);
  return { weekStart: iso(monday), weekEnd: iso(sunday) };
}

/** Bonus de la plus longue sortie de la semaine : 15 pts dès 20 km, 7 pts dès 10 km. */
export const bonusSortieLongue = (longestKm: number): number => (longestKm >= 20 ? 15 : longestKm >= 10 ? 7 : 0);

// Score hebdo. numeric(5,2) en base → plafonné < 1000.
export function weeklyScore(m: { km: number; elevM: number; sessions: number; longestKm: number }): number {
  const raw = m.km * 1 + m.elevM / 100 + m.sessions * 5 + bonusSortieLongue(m.longestKm);
  return Math.min(999.99, Math.round(raw * 100) / 100);
}

// ── LE PALIER (audit du 07/12/2026) ─────────────────────────────────────────
// ⚠️ PERSONNE N'AVAIT JAMAIS CHANGÉ DE PALIER. Aucun code n'écrivait `profiles.league` : les
// 12 profils étaient tous « bronze », et la route n'était appelée par aucune planification
// (une seule ligue en base, semaine du 08/06/2026, score 0). Choix de Cyprien (07/12/2026) :
// le palier se lit sur des SEUILS de score, pas sur un classement relatif — chacun monte ou
// descend selon son propre entraînement, même seul dans sa ligue.

export type Palier = "bronze" | "silver" | "gold" | "platinum" | "diamond";
export const PALIERS: Palier[] = ["bronze", "silver", "gold", "platinum", "diamond"];

/** Seuil de score hebdomadaire MOYEN pour entrer dans chaque palier. Repères (score de
 *  `weeklyScore`) : 3 sorties pour 20 km ≈ 44 → Argent ; 4 sorties, 40 km dont une de 10 ≈ 71 → Or ;
 *  5 sorties, 60 km dont une de 20 ≈ 106 → Platine ; 6 sorties, 90 km dont une de 20 et 600 m D+ ≈ 141 → Diamant. */
export const SEUILS_PALIER: Record<Palier, number> = { bronze: 0, silver: 25, gold: 50, platinum: 90, diamond: 140 };

/** Nombre de semaines COMPLÈTES (lundi → dimanche) moyennées : la semaine en cours n'y entre
 *  pas, sinon chacun redescendait tous les lundis matin. */
export const SEMAINES_PALIER = 4;

export function palierDuScore(moyenne: number): Palier {
  let p: Palier = "bronze";
  for (const t of PALIERS) if (Number.isFinite(moyenne) && moyenne >= SEUILS_PALIER[t]) p = t;
  return p;
}

type SeanceLigue = { date: string; distance_km?: number | null; elevation_gain_m?: number | null };

/** Le détail du score d'une semaine (lundi `debut`, AAAA-MM-JJ), poste par poste, pour que le
 *  coureur voie D'OÙ viennent ses points. Les séances fournies doivent être de la course à pied —
 *  la ligue est une ligue de course (le vélo y comptait jusqu'au 07/12/2026). */
export type DetailScore = { km: number; dplus: number; jours: number; longueKm: number; bonus: number; total: number };
export function detailDeLaSemaine(seances: readonly SeanceLigue[], debut: string): DetailScore {
  const fin = decaler(debut, 7);
  let km = 0, elevM = 0, longestKm = 0;
  const jours = new Set<string>();
  for (const w of seances) {
    const d = String(w.date).slice(0, 10);
    if (d < debut || d >= fin) continue;
    const k = Number(w.distance_km);
    const e = Number(w.elevation_gain_m);
    if (Number.isFinite(k) && k > 0) { km += k; longestKm = Math.max(longestKm, k); }
    if (Number.isFinite(e) && e > 0) elevM += e;
    jours.add(d);
  }
  return {
    km: Math.round(km * 10) / 10, dplus: Math.round(elevM), jours: jours.size,
    longueKm: Math.round(longestKm * 10) / 10, bonus: bonusSortieLongue(longestKm),
    total: weeklyScore({ km, elevM, sessions: jours.size, longestKm }),
  };
}

/** Le score d'une semaine (voir {@link detailDeLaSemaine}). */
export function scoreDeLaSemaine(seances: readonly SeanceLigue[], debut: string): number {
  return detailDeLaSemaine(seances, debut).total;
}

/** Le score complet d'une semaine : la course, plus les points d'actions plafonnés (`actions.ts`). */
export function scoreTotal(seances: readonly SeanceLigue[], actions: readonly Action[], debut: string): number {
  return Math.min(999.99, Math.round((scoreDeLaSemaine(seances, debut) + pointsDesActions(actions, debut).total) * 100) / 100);
}

/** Le palier d'un coureur : la moyenne de ses {@link SEMAINES_PALIER} dernières semaines complètes.
 *  `semaines` : le score de chacune, de la plus ancienne à la plus récente. */
export function palierDesSeances(seances: readonly SeanceLigue[], now = new Date(), actions: readonly Action[] = []): { palier: Palier; moyenne: number; semaines: number[] } {
  const { weekStart } = weekBounds(now);
  const semaines: number[] = [];
  for (let i = SEMAINES_PALIER; i >= 1; i--) semaines.push(scoreTotal(seances, actions, decaler(weekStart, -7 * i)));
  const total = semaines.reduce((a, b) => a + b, 0);
  const moyenne = Math.round((total / SEMAINES_PALIER) * 10) / 10;
  return { palier: palierDuScore(moyenne), moyenne, semaines };
}

/**
 * CE QU'IL FAUT VISER CETTE SEMAINE (07/12/2026, audit de la page Ligues).
 * Lundi prochain, la moyenne portera sur les 3 dernières semaines complètes ET la semaine en
 * cours : pour atteindre un seuil S, cette semaine doit valoir au moins 4 × S − (somme des 3).
 * `monter` : pour entrer dans le palier suivant (null au Diamant) ; `rester` : pour garder le
 * palier actuel (null en Bronze, on ne descend pas plus bas). Jamais négatif.
 */
export function cibleDeLaSemaine(semaines: readonly number[], palier: Palier): { monter: number | null; rester: number | null } {
  const trois = semaines.slice(-(SEMAINES_PALIER - 1)).reduce((a, b) => a + b, 0);
  const besoin = (seuil: number) => Math.max(0, Math.ceil(SEMAINES_PALIER * seuil - trois));
  const suivant = PALIERS[PALIERS.indexOf(palier) + 1];
  return {
    monter: suivant ? besoin(SEUILS_PALIER[suivant]) : null,
    rester: palier === "bronze" ? null : besoin(SEUILS_PALIER[palier]),
  };
}

function decaler(iso: string, jours: number): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + jours);
  return d.toISOString().slice(0, 10);
}

/**
 * Rang 1 au meilleur score de la ligue ; l'ordre d'entrée ne compte pas.
 *
 * ⚠️ LES EX AEQUO PARTAGENT LEUR RANG (crash test du 16/12/2026) : « 1, 1, 3 », comme un
 * classement sportif. Le rang suivait l'ordre de lecture des profils (leur identifiant) :
 * de deux coureurs à 40 points, l'un était « 1er » et l'autre « 2e » au hasard, et tous les
 * coureurs sans séance de la semaine (score 0) recevaient des places différentes pour un
 * même zéro. Un score non numérique compte pour 0 : il ne doit pas casser le tri.
 */
export function classer<M extends { score: number }>(membres: readonly M[]): (M & { rank: number })[] {
  const val = (m: M) => (Number.isFinite(Number(m.score)) ? Number(m.score) : 0);
  const tries = [...membres].sort((a, b) => val(b) - val(a));
  let rang = 0;
  return tries.map((m, i) => {
    if (i === 0 || val(m) !== val(tries[i - 1])) rang = i + 1;
    return { ...m, rank: rang };
  });
}

/**
 * LA SEMAINE DU CALCUL DE NUIT, AU JOUR DE PARIS (crash test du 16/12/2026).
 * `runLeagueUpdate` prenait la semaine sur l'horloge UTC (`weekBounds()` sans argument) mais
 * rangeait les actions au jour de Paris (`jourLocal()`) : lancé le lundi entre 0 h et 2 h
 * (relance à la main du workflow, file d'attente de GitHub), il réécrivait le classement de la
 * semaine FINIE avec les actions du lundi, et ouvrait la nouvelle semaine un jour en retard.
 * Le cron ne connaît pas le fuseau de chacun : il prend celui de presque tous (`FUSEAU_DEFAUT`),
 * le même que pour les actions. Les dates des séances sont des jours civils.
 */
export function semaineDuCalcul(maintenant: Date = new Date()): { jour: string; repere: Date; weekStart: string; weekEnd: string } {
  const jour = jourLocal(maintenant);
  const repere = new Date(`${jour}T12:00:00Z`);
  return { jour, repere, ...weekBounds(repere) };
}

/**
 * LE CLASSEMENT EN DIRECT (constat du 16/12/2026 sur le compte de Cyprien) : la carte « Ta
 * semaine » affichait 33,7 pts, calculés à l'instant, et le classement « 3 », écrit par le calcul
 * de nuit — deux chiffres pour la même semaine, sans que rien ne dise lequel croire. La page
 * recalcule donc le score de chaque membre de SA ligue avec la même formule (`scoreTotal` : course
 * + actions plafonnées), sur les mêmes lectures. `scores: null` = une lecture a échoué : la page retombe
 * alors sur les scores de la nuit, et le dit.
 *
 * L'accord santé se lit ici aussi, avant les séances : le retrait de la nuit ne vaut que jusqu'à la
 * nuit suivante. `accords` = les membres à montrer, rendu même quand les scores sont en panne
 * (sinon le repli sur la nuit remontrerait les autres) ; `null` si l'accord est illisible, et alors
 * aucune séance n'est lue.
 */
export type ScoresEnDirect = { accords: Set<string> | null; scores: Map<string, number> | null };
export async function scoresEnDirect(
  admin: SupabaseClient, ids: readonly string[], weekStart: string, aujourdhui: string, tz?: string,
): Promise<ScoresEnDirect> {
  const scores = new Map<string, number>();
  if (!ids.length) return { accords: new Set(), scores };
  const lus = await comptesAvecAccord(admin, [...ids]);
  if (!lus.ok) return { accords: null, scores: null };
  const accords = lus.ids;
  const membres = ids.filter((id) => accords.has(id));
  if (!membres.length) return { accords, scores };
  const parAthlete = new Map<string, SeanceLigue[]>();
  for (let page = 0; ; page++) {
    const { data, error } = await admin.from("workouts")
      .select("id, user_id, date, sport, distance_km, elevation_gain_m")
      .in("user_id", membres).gte("date", weekStart)
      .order("id", { ascending: true }).range(page * 1000, page * 1000 + 999);
    if (error) return { accords, scores: null };
    const lignes = (data ?? []) as (SeanceLigue & { user_id: string; sport?: string | null })[];
    for (const w of lignes) if (isRun(w.sport)) parAthlete.set(w.user_id, [...(parAthlete.get(w.user_id) ?? []), w]);
    if (lignes.length < 1000) break;
  }
  const { actions, erreur } = await lireActions(admin, membres, weekStart, aujourdhui, tz);
  if (erreur) return { accords, scores: null };
  for (const id of membres) scores.set(id, scoreTotal(parAthlete.get(id) ?? [], actions.get(id) ?? [], weekStart));
  return { accords, scores };
}

/**
 * Sort ces comptes des ligues de la semaine `weekStart`. Ne plus les calculer ne suffit pas : leur
 * ligne déjà écrite resterait, et la page recalcule en direct le score de chaque membre
 * (`scoresEnDirect`), donc relirait leurs séances. Par paquets : une URL trop longue est refusée.
 */
async function retirerDeLaSemaine(admin: SupabaseClient, ids: readonly string[], weekStart: string): Promise<{ message: string } | null> {
  const { data, error } = await admin.from("leagues").select("id").eq("week_start", weekStart);
  if (error) return error;
  const ligues = ((data ?? []) as { id: string }[]).map((l) => l.id);
  if (!ligues.length) return null;
  for (let i = 0; i < ids.length; i += 50) {
    const { error: e } = await admin.from("league_members").delete().in("league_id", ligues).in("user_id", ids.slice(i, i + 50));
    if (e) return e;
  }
  return null;
}

export async function runLeagueUpdate(admin: SupabaseClient, maintenant: Date = new Date()): Promise<{ ok: boolean; week: string; tiers: number; members: number; error?: string }> {
  const { weekStart, weekEnd, jour: aujourdhui, repere } = semaineDuCalcul(maintenant);

  // 1) Tous les athlètes + leur palier.
  //    Paginé comme les séances : PostgREST tronque à 1000 lignes sans erreur, et les
  //    athlètes au-delà ne seraient ni reclassés ni classés.
  const inscrits: { id: string; league: string | null }[] = [];
  for (let page = 0; ; page++) {
    const { data, error: pErr } = await admin.from("profiles").select("id, league, email")
      .order("id", { ascending: true }).range(page * 1000, page * 1000 + 999);
    if (pErr) {
      await journaliserEchecUneFois(admin, { source: "ligues", message: `profiles: ${causeStable(pErr)}`, url: "/api/cron/leagues" });
      return { ok: false, week: weekStart, tiers: 0, members: 0, error: pErr.message };
    }
    const lignes = (data ?? []) as { id: string; league: string | null; email?: string | null }[];
    // Le compte de démonstration court des séances inventées : hors du classement (23/12/2026).
    inscrits.push(...lignes.filter((l) => !estCompteDemo(l.email)).map(({ id, league }) => ({ id, league })));
    if (lignes.length < 1000) break;
  }
  if (!inscrits.length) return { ok: true, week: weekStart, tiers: 0, members: 0 };

  // 1 bis) L'ACCORD SANTÉ, AVANT TOUTE LECTURE DE SÉANCE (02/01/2027) : même règle que la
  //    synchro et le coach de nuit (`lib/auth/accordsComptes`).
  //    Accord illisible : on s'arrête sans rien écrire, le classement de la veille reste.
  const accords = await comptesAvecAccord(admin, inscrits.map((u) => u.id));
  if (!accords.ok) {
    await journaliserEchecUneFois(admin, { source: "ligues", message: `accords santé ${accords.passager ? "injoignables" : "illisibles"}, classement inchangé : ${causeStable(accords.error)}`, url: "/api/cron/leagues" });
    return { ok: false, week: weekStart, tiers: 0, members: 0, error: `accords : ${accords.error}` };
  }
  const { traites: users, sautes } = separerParAccord(inscrits, accords.ids);
  if (sautes) {
    await journaliserEchecUneFois(admin, { source: "ligues", message: MESSAGE_SANS_ACCORD, url: "/api/cron/leagues", meta: { comptes: sautes } });
    const avec = accords.ids;
    const eRetrait = await retirerDeLaSemaine(admin, inscrits.filter((u) => !avec.has(u.id)).map((u) => u.id), weekStart);
    if (eRetrait) {
      await journaliserEchecUneFois(admin, { source: "ligues", message: `retrait des comptes sans accord: ${causeStable(eRetrait)}`, url: "/api/cron/leagues" });
      return { ok: false, week: weekStart, tiers: 0, members: 0, error: `retrait : ${eRetrait.message}` };
    }
  }
  if (!users.length) return { ok: true, week: weekStart, tiers: 0, members: 0 };

  // 2) Séances de course des 4 semaines complètes + la semaine en cours (tous les athlètes).
  //    Une lecture en échec ne doit pas se lire « personne n'a couru » : tout le monde
  //    retomberait en bronze. On s'arrête et on le dit.
  const debutLecture = decaler(weekStart, -7 * SEMAINES_PALIER);
  // ⚠️ PostgREST plafonne chaque réponse (1000 lignes par défaut) SANS erreur : une seule
  // lecture de toutes les séances, tronquée en silence, ferait redescendre des coureurs.
  // On lit donc par lots d'athlètes, et chaque lot page par page, dans un ordre stable.
  const PAGE = 1000;
  const LOT = 50;
  const wkRows: (SeanceLigue & { user_id: string; sport?: string | null })[] = [];
  for (let i = 0; i < users.length; i += LOT) {
    const ids = users.slice(i, i + LOT).map((u) => u.id);
    for (let page = 0; ; page++) {
      const { data, error: wErr } = await admin
        .from("workouts")
        .select("id, user_id, date, sport, distance_km, elevation_gain_m")
        .in("user_id", ids)
        .gte("date", debutLecture)
        .order("id", { ascending: true })
        .range(page * PAGE, page * PAGE + PAGE - 1);
      if (wErr) {
        // Le journal du workflow est public et n'imprime pas la cause : elle va dans error_logs.
        await journaliserEchecUneFois(admin, { source: "ligues", message: `workouts: ${causeStable(wErr)}`, url: "/api/cron/leagues" });
        return { ok: false, week: weekStart, tiers: 0, members: 0, error: `séances : ${wErr.message}` };
      }
      const lignes = (data ?? []) as unknown as typeof wkRows;
      wkRows.push(...lignes);
      if (lignes.length < PAGE) break;
    }
  }
  const parAthlete = new Map<string, SeanceLigue[]>();
  for (const w of wkRows) {
    if (!isRun(w.sport)) continue;
    parAthlete.set(w.user_id, [...(parAthlete.get(w.user_id) ?? []), w]);
  }

  // 2 ter) Les points d'actions (plan suivi, ressentis, parcours, Club, avis…), par lots.
  //    Une lecture en échec : on s'arrête, comme pour les séances (des points manquants
  //    feraient redescendre des coureurs).
  const actionsPar = new Map<string, Action[]>();
  // Le cron ne connaît pas le fuseau de chacun : il range les actions au jour de Paris
  // (`FUSEAU_DEFAUT`, celui de presque tous les coureurs) — `aujourdhui`, lu plus haut par
  // `semaineDuCalcul`, avec la semaine elle-même.
  for (let i = 0; i < users.length; i += LOT) {
    const { actions, erreur } = await lireActions(admin, users.slice(i, i + LOT).map((u) => u.id), debutLecture, aujourdhui);
    if (erreur) {
      await journaliserEchecUneFois(admin, { source: "ligues", message: `actions: ${erreur.split(":")[0]}`, url: "/api/cron/leagues" });
      return { ok: false, week: weekStart, tiers: 0, members: 0, error: `actions : ${erreur}` };
    }
    for (const [id, l] of actions) actionsPar.set(id, l);
  }

  // 2 bis) Le palier de chacun, réécrit quand il change (montée comme descente).
  const echecs: string[] = [];
  const changes: string[] = [];
  for (const u of users) {
    const { palier } = palierDesSeances(parAthlete.get(u.id) ?? [], repere, actionsPar.get(u.id) ?? []);
    if ((u.league || "bronze") === palier) continue;
    const { error } = await admin.from("profiles").update({ league: palier }).eq("id", u.id);
    if (error) { echecs.push(`palier d'un athlète : ${error.message}`); continue; }
    u.league = palier;
    changes.push(u.id);
  }

  /**
   * 3) Une ligue par palier présent cette semaine (créée si absente).
   *
   * ⚠️ AUCUNE DE CES ÉCRITURES N'ÉTAIT CONTRÔLÉE, ET LA FONCTION RENDAIT `ok: true`.
   * Le pire n'est pas la ligue manquante : quand la création échoue, `leagueIdByTier`
   * reste vide pour ce palier et TOUS ses athlètes sont écartés plus bas par un
   * `if (!lid) continue` — ils disparaissent du classement sans un mot, et le nombre
   * de membres annoncé en fin de fonction ne les compte déjà plus. Un classement
   * amputé ressemble à un classement.
   */
  const tiers = [...new Set(users.map((u) => u.league || "bronze"))];
  const leagueIdByTier: Record<string, string> = {};
  for (const tier of tiers) {
    const { data: existing, error: eLecture } = await admin.from("leagues")
      .select("id").eq("tier", tier).eq("week_start", weekStart).limit(1).maybeSingle();
    if (eLecture) { echecs.push(`palier ${tier} (lecture) : ${eLecture.message}`); continue; }
    if (existing?.id) { leagueIdByTier[tier] = existing.id as string; continue; }
    const { data: created, error: eCreation } = await admin.from("leagues").insert({
      tier, name: TIER_NAMES[tier] ?? "Ligue", week_start: weekStart, week_end: weekEnd, rewards: [], // la montée ne récompense plus le top 3 : elle suit les seuils (SEUILS_PALIER)
    }).select("id").single();
    if (eCreation || !created?.id) { echecs.push(`palier ${tier} (création) : ${eCreation?.message ?? "aucune ligne rendue"}`); continue; }
    leagueIdByTier[tier] = created.id as string;
  }

  // 4) Membres, score et rang (score décroissant) en UNE écriture : un `update` par
  //    membre allongeait la fonction sans borne (Vercel Hobby coupe à 10 s par défaut).
  //    Un rang non écrit laisserait celui de la semaine PRÉCÉDENTE : classement plausible et faux.
  const rows: { league_id: string; user_id: string; score: number; rank: number }[] = [];
  for (const lid of Object.values(leagueIdByTier)) {
    const membres = users
      .filter((u) => leagueIdByTier[u.league || "bronze"] === lid)
      .map((u) => ({ league_id: lid, user_id: u.id, score: scoreTotal(parAthlete.get(u.id) ?? [], actionsPar.get(u.id) ?? [], weekStart) }));
    rows.push(...classer(membres));
  }
  let membresEcrits = true;
  if (rows.length) {
    const { error } = await admin.from("league_members").upsert(rows, { onConflict: "league_id,user_id" });
    if (error) membresEcrits = false;
    // Sans identifiant : la réponse de la route s'imprime dans un journal GitHub public.
    if (error) echecs.push(`scores et rangs des membres : ${error.message}`);
  }

  // 5) Un athlète qui change de palier en cours de semaine quitte la ligue qu'il avait cette
  //    semaine : sinon il y reste avec un score et un rang figés, visible des autres membres.
  // Nouvelle ligue non écrite : on ne retire pas l'ancienne, sinon le coureur n'apparaît
  // plus dans aucun classement jusqu'au passage suivant.
  if (changes.length && membresEcrits) {
    const { data: semaine, error: eSemaine } = await admin.from("leagues").select("id").eq("week_start", weekStart);
    if (eSemaine) echecs.push(`ligues de la semaine : ${eSemaine.message}`);
    const ligues = eSemaine ? [] : ((semaine ?? []) as { id: string }[]).map((l) => l.id);
    for (const id of changes) {
      const garde = leagueIdByTier[users.find((u) => u.id === id)?.league || "bronze"];
      // Nouvelle ligue absente (création en échec, déjà signalée) : on ne retire rien.
      if (!garde) continue;
      const anciennes = ligues.filter((lid) => lid !== garde);
      if (!anciennes.length) continue;
      const { error } = await admin.from("league_members").delete().eq("user_id", id).in("league_id", anciennes);
      if (error) echecs.push(`ancienne ligue d'un athlète : ${error.message}`);
    }
  }

  if (echecs.length) {
    console.error("[ligues] écritures en échec :", echecs);
    await journaliserEchecUneFois(admin, { source: "ligues", message: `writes: ${echecs.join(" ; ")}`, url: "/api/cron/leagues" });
    return { ok: false, week: weekStart, tiers: Object.keys(leagueIdByTier).length, members: rows.length, error: echecs.join(" ; ") };
  }
  return { ok: true, week: weekStart, tiers: tiers.length, members: rows.length };
}
