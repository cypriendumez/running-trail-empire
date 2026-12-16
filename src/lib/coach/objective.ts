import type { SupabaseClient } from "@supabase/supabase-js";
import { autoCoachForUser } from "@/lib/ai/autoCoach";
import { identifiantsDe } from "@/lib/intervals/identifiants";
import { causeStable, journaliserEchecUneFois } from "@/lib/journal/echecServeur";
import { aujourdhui, FUSEAU_DEFAUT } from "@/lib/time/fuseau";

// ─────────────────────────────────────────────────────────────────────────────
//  OBJECTIF DE COURSE — source unique `race_objective` (lue par tous les générateurs
//  de séances + le nom de séance montre). Centralisé ici pour que TOUTE écriture
//  (carte Objectif du dashboard ET « M'entraîner pour cette course ») reste cohérente
//  et déclenche la même re-synchronisation des séances auto.
// ─────────────────────────────────────────────────────────────────────────────

export type ObjectiveInput = {
  /** Heure de départ « HH:MM », saisie par l'athlète. `null` s'il ne l'a pas donnée. */
  heureDepart?: string | null; race: string; distanceKm: number; raceDate: string; targetSeconds: number;
  /** `false` : défi personnel, pas une course officielle (`lib/coach/prochaineCourse`). */
  officielle?: boolean };
/** Une course passée, gardée quand un nouvel objectif la remplace. */
export type CoursePrecedente = { race: string; raceDate: string; distanceKm: number; officielle: boolean;
  /** Le temps visé, gardé pour le trophée « Objectif atteint » (07/12/2026) ; absent avant cette date. */
  targetSeconds?: number };
export type ObjectiveData = ObjectiveInput & { targetTime: string; targetPace: string; ts: string; precedente?: CoursePrecedente | null;
  /** Jour (AAAA-MM-JJ) où la préparation de CET objectif a commencé : l'anneau
   *  « préparation » du tableau de bord part de là (`avancementObjectif`). */
  depuis?: string };

/**
 * LE JOUR OÙ LA PRÉPARATION A COMMENCÉ.
 *
 * L'anneau « 56 % PRÉPARATION » supposait 16 semaines de préparation faute de date
 * (Cyprien, 30/10/2026 : sub 16 fixé le jour même, déjà « à 56 % »). Corriger le chrono ou
 * le nom d'un objectif ne remet pas sa préparation à zéro : la date de départ ne change
 * qu'avec la course elle-même (sa date). Un objectif enregistré avant ce champ part de sa
 * date d'enregistrement.
 */
export function debutPreparation(
  ancien: { raceDate?: unknown; depuis?: unknown; ts?: unknown } | null | undefined,
  raceDate: string,
  aujourdhui: string,
): string {
  if (!ancien || String(ancien.raceDate ?? "") !== raceDate) return aujourdhui;
  const connu = String(ancien.depuis ?? ancien.ts ?? "").slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(connu) && connu <= aujourdhui ? connu : aujourdhui;
}

/**
 * LA COURSE QU'UN NOUVEL OBJECTIF REMPLACE N'EST PAS OUBLIÉE.
 *
 * `race_objective` est une ligne unique, écrasée à chaque enregistrement. Cas réel (Cyprien,
 * 30/10/2026) : cinq jours après le marathon de Lille, il fixe son prochain objectif, un sub
 * 16 min sur 5 km. Sans cette mémoire, la récupération d'après-marathon (`lib/coach/
 * apresCourse`) disparaissait avec la ligne — le coach remettait de l'intensité à J+6 — et
 * l'e-mail « tes résultats sont en ligne », attendu entre J+2 et J+10, ne partait jamais.
 *
 * L'ancien objectif devient la course précédente s'il est PASSÉ ; s'il est encore à venir
 * (on corrige simplement son objectif), la course précédente qu'il portait est conservée.
 * Ses lecteurs ont leur propre fenêtre (4 semaines au plus) : une vieille course s'ignore seule.
 */
export function coursePrecedente(
  ancien: { race?: unknown; raceDate?: unknown; distanceKm?: unknown; officielle?: unknown; targetSeconds?: unknown; precedente?: CoursePrecedente | null } | null | undefined,
  aujourdhui: string,
): CoursePrecedente | null {
  if (!ancien) return null;
  const date = String(ancien.raceDate ?? "").slice(0, 10);
  const km = Number(ancien.distanceKm);
  if (/^\d{4}-\d{2}-\d{2}$/.test(date) && date < aujourdhui && String(ancien.race ?? "").trim() && km > 0) {
    const vise = Number(ancien.targetSeconds);
    return { race: String(ancien.race).trim(), raceDate: date, distanceKm: km, officielle: ancien.officielle !== false,
      ...(Number.isFinite(vise) && vise > 0 ? { targetSeconds: vise } : {}) };
  }
  return ancien.precedente ?? null;
}

export const fmtObjectiveTime = (s: number) => {
  const h = Math.floor(Math.round(s) / 3600), m = Math.floor((Math.round(s) % 3600) / 60), sec = (Math.round(s) % 60);
  return h ? `${h}h${String(m).padStart(2, "0")}${sec ? `'${String(sec).padStart(2, "0")}` : ""}` : `${m}'${String(sec).padStart(2, "0")}`;
};
export const fmtObjectivePace = (secPerKm: number) => `${Math.floor(Math.round(secPerKm) / 60)}'${String((Math.round(secPerKm) % 60)).padStart(2, "0")}/km`;

// Temps cible prédit depuis la VMA quand l'utilisateur n'en fixe pas (ex. « M'entraîner
// pour cette course »). % de VMA soutenable selon la distance (repères physiologiques
// classiques, alignés sur le Ghost Runner). Renvoie des secondes.
export function predictTargetSeconds(distanceKm: number, vmaKmh: number): number {
  const pct = distanceKm <= 1.5 ? 1.0 : distanceKm <= 3 ? 0.97 : distanceKm <= 6 ? 0.93
    : distanceKm <= 12 ? 0.90 : distanceKm <= 25 ? 0.85 : distanceKm <= 45 ? 0.80 : 0.74;
  const speedKmh = Math.max(4, vmaKmh * pct);
  return Math.round((distanceKm / speedKmh) * 3600);
}

// Enregistre / met à jour l'objectif de course ET re-synchronise les séances :
//   1) upsert de la notification `race_objective` (un seul objectif actif par client),
//   2) lecture des identifiants de montre, AVANT toute écriture destructive,
//   3) déblocage du coach auto (`auto_coach_state`),
//   4) reconstruction immédiate par `autoCoachForUser`, montre ou non : c'est LUI qui
//      remplace les séances à venir (jour 0 gelé si une séance y est déjà enregistrée,
//      plan précédent remis si le nouveau est refusé) et re-pousse la montre.
/** Ce que `setRaceObjective` appelle pour reconstruire le plan : injectable pour les tests. */
export type DependancesObjectif = { autoCoach: typeof autoCoachForUser };
/**
 * L'objectif enregistré, et ce qu'est devenu le plan : `true` reconstruit, `false` NON
 * reconstruit (panne, renoncement du coach : l'écran le dit au lieu d'annoncer un succès),
 * `null` aucune reconstruction prévue (compte en consultation). Non stocké.
 */
export type ObjectifPose = ObjectiveData & { planReconstruit: boolean | null };
export async function setRaceObjective(
  admin: SupabaseClient, userId: string, input: ObjectiveInput,
  deps: DependancesObjectif = { autoCoach: autoCoachForUser },
): Promise<ObjectifPose> {
  const today = aujourdhui(FUSEAU_DEFAUT);
  const data: ObjectiveData = {
    race: input.race, distanceKm: input.distanceKm, raceDate: input.raceDate, targetSeconds: input.targetSeconds,
    targetTime: fmtObjectiveTime(input.targetSeconds),
    targetPace: fmtObjectivePace(input.targetSeconds / input.distanceKm),
    // Heure de départ : SAISIE PAR L'ATHLÈTE, jamais importée. Les deux agrégateurs qui
    // alimentent le catalogue ne la publient pas (vérifié à la source) ; elle vit donc
    // ici, dans le JSON de l'objectif, et reste absente tant qu'il ne l'a pas donnée.
    heureDepart: input.heureDepart ?? null,
    // Écrit dans les deux cas : un champ explicite se lit sans deviner. Les objectifs
    // enregistrés avant l'option n'en ont pas, et restent officiels (`estOfficielle`).
    officielle: input.officielle !== false,
    ts: new Date().toISOString(),
  };

  /**
   * ⚠️ L'ÉCHEC DE CETTE LECTURE EST PIRE QUE LA PERTE DE L'OBJECTIF.
   *
   * Son erreur n'était pas lue. En échec, `existing` reste indéfini — ce que la suite
   * interprétait comme « cet athlète n'a pas encore d'objectif » — et on INSÉRAIT une
   * seconde ligne `race_objective`. Or tout le reste de l'application lit cet objectif
   * par `maybeSingle()`, qui ÉCHOUE dès qu'il y a deux lignes : l'objectif ne devenait
   * pas seulement faux, il devenait définitivement illisible, et le seul moyen d'en
   * sortir aurait été une intervention en base.
   *
   * Depuis le 06/12/2026, chaque lecture unique de l'objectif prend la ligne la plus récente
   * (`order created_at desc, limit 1`) : un doublon déjà en base ne casse plus rien, et
   * l'écriture met à jour cette même ligne (tests/lectures-uniques.test.ts).
   */
  const { data: existing, error: eLecture } = await admin.from("notifications")
    .select("id, data").eq("user_id", userId).eq("type", "race_objective").order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (eLecture) throw new Error(`objectif illisible : ${eLecture.message}`);
  data.precedente = coursePrecedente(existing?.data as Parameters<typeof coursePrecedente>[0], today);
  data.depuis = debutPreparation(existing?.data as Parameters<typeof debutPreparation>[0], input.raceDate, today);

  const row = { title: "Objectif de course", body: `${data.race} · ${data.targetTime}`, read: true, data };
  // Et l'écriture elle-même : sans ce contrôle, la fonction rendait l'objectif à
  // l'appelant, qui l'affichait comme enregistré, alors que rien n'avait été écrit.
  // C'est exactement la plainte « le coach ignore ma course » — sauf qu'ici elle
  // aurait été fondée.
  const { error: eEcriture } = existing?.id
    ? await admin.from("notifications").update(row).eq("id", existing.id)
    : await admin.from("notifications").insert({ user_id: userId, type: "race_objective", ...row });
  if (eEcriture) throw new Error(`objectif non enregistré : ${eEcriture.message}`);

  /**
   * ⚠️ PLUS AUCUNE PURGE DES SÉANCES ICI (relectures du 16/12/2026).
   *
   * On effaçait les séances `coach-auto` à venir (date >= aujourd'hui) AVANT de savoir si le
   * plan serait reconstruit. Or `autoCoachForUser` peut renoncer — profil, VMA, aptitude ou
   * contexte illisibles : « plan laissé en place » —, et la lecture des identifiants ci-dessous
   * peut échouer : le coureur se retrouvait avec un calendrier VIDE. Elle effaçait aussi la
   * prescription du jour déjà courue, que `autoCoachForUser` garde (jour 0 gelé), et rendait
   * inopérante sa remise du plan précédent quand le nouveau est refusé (il n'y avait plus rien
   * à remettre). La purge appartient désormais au seul `autoCoachForUser` (`date >= from`) ;
   * le test VMA purge lui aussi ce qu'il remplace (`prescrireTestVma`).
   */
  let planReconstruit: boolean | null = false;
  try {
    // Les identifiants D'ABORD : sans eux, on ne touche à rien.
    const { data: creds, error: eCreds } = await admin.from("profiles").select("intervals_athlete_id, intervals_api_key").eq("id", userId).maybeSingle();
    // ⚠️ VOLONTAIREMENT « AU MIEUX », MAIS PLUS MUET. Un client Supabase RETOURNE ses erreurs
    // au lieu de les lever. Si `auto_coach_state` n'est pas purgé, le coach reste bloqué
    // (`syncAndCoach` espace ses passages sur son horodatage) : on continue, mais on écrit.
    const { error: eEtat } = await admin.from("notifications")
      .delete().eq("user_id", userId).eq("type", "auto_coach_state");
    if (eEtat) await journaliserEchecUneFois(admin, { source: "objectif", userId, message: `Coach auto non débloqué : ${eEtat.code ?? "?"} ${causeStable(eEtat.message)}` });
    // Lecture en panne : on ne reconstruit PAS, et le plan en place reste. Sans savoir si une
    // montre est reliée, un plan bâti « sans montre » laisserait au poignet d'un abonné les
    // séances de l'ancien objectif. Le filet de nuit (cron de 3 h 30) reconstruira ; pour un
    // coureur relié, une séance nouvelle synchronisée aussi. Pour un coureur SANS montre,
    // seul le cron de nuit repasse : aucune synchro de jour ne reconstruit son plan.
    if (eCreds) {
      await journaliserEchecUneFois(admin, { source: "objectif", userId, message: `Identifiants de montre illisibles, plan non reconstruit : ${eCreds.code ?? "?"} ${causeStable(eCreds.message)}` });
    } else {
      // ⚠️ LE PLAN SE RECONSTRUIT AUSSI SANS MONTRE (15/12/2026). La régénération n'avait lieu
      // que si intervals.icu était relié : un coureur sans montre qui pressait « Démarrer ce
      // plan » gardait le plan de l'ancien objectif jusqu'au filet de nuit. Or le plan glissant
      // ne dépend pas de la montre : `autoCoachForUser` le construit pour tout le monde
      // (gratuit : sur l'objectif seul) et n'envoie au poignet que si une montre est reliée ET
      // la formule le permet. Même appel que le cron de nuit : identifiants au sens de
      // `identifiantsDe` (une clé collée ne relie plus la montre après le 31/12/2026), sinon `null`.
      const ids = identifiantsDe(creds ?? null);
      const r = await deps.autoCoach(admin, { userId, athleteId: ids?.athleteId ?? null, apiKey: ids?.apiKey ?? null });
      // Un compte en consultation (`essai_expire`) ne reçoit plus de plan : c'est voulu, pas un échec.
      planReconstruit = r.processed ? true : r.reason === "essai_expire" ? null : false;
      if (!r.processed && r.reason !== "essai_expire") {
        await journaliserEchecUneFois(admin, { source: "objectif", userId, message: `Plan non reconstruit après l'objectif : ${causeStable(r.reason ?? r.emailSkipped ?? "motif inconnu")}` });
      }
    }
  } catch (e) {
    // L'objectif reste enregistré quoi qu'il arrive ; l'exception, elle, atteint le journal.
    await journaliserEchecUneFois(admin, { source: "objectif", userId, message: `Reconstruction du plan interrompue : ${causeStable(e)}` });
  }

  return { ...data, planReconstruit };
}
