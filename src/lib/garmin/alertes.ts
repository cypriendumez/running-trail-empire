/**
 * CE QUE GARMIN ENVOIE À PACEVO (25/12/2026). Garmin pousse chaque séance et chaque nuit sur notre serveur ; en accès
 * « Starter », on ne peut rien redemander ensuite.
 *
 * Tout échec d'écriture fait renvoyer, même durable : c'est voulu. Acquitter effacerait la donnée pour toujours ;
 * le journal, lui, dit la cause dès le premier refus.
 *
 * ⚠️ ON ÉCRIT D'ABORD, ON ACQUITTE ENSUITE. Garmin renvoie ce qui n'a pas reçu 200, et rien d'autre : une
 * séance acquittée puis perdue (base en panne) le serait pour toujours. L'écriture est courte et se rejoue sans
 * doublon (identifiant d'origine) ; seule la replanification attend après la réponse.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { accordDuCompte } from "@/lib/auth/accordsComptes";
import { identifiantsDe } from "@/lib/intervals/identifiants";
import { PREFIXE_GARMIN } from "@/lib/intervals/workoutRow";
import { causeStable, journaliserEchecUneFois } from "@/lib/journal/echecServeur";
import { rangerSeances } from "@/lib/watch/rangerSeances";
import { ligneActivite, type ActiviteGarmin } from "./activites";
import { lireParIdentifiant, type LiaisonGarmin } from "./liaison";
import { rangerSante } from "./rangerSante";
import { identifiantValable, listeAutorisations } from "./oauth";

type Entree = Record<string, unknown>;
const listeDe = (corps: unknown, cle: string): Entree[] => {
  const v = (corps as Record<string, unknown> | null)?.[cle];
  return Array.isArray(v) ? v.filter((x): x is Entree => !!x && typeof x === "object") : [];
};
const DONNEES = ["activities", "manuallyUpdatedActivities", "sleeps", "hrv", "dailies", "userMetrics"];

/** Les entrées regroupées par coureur Garmin. Sans identifiant valable, une entrée n'est à personne : écartée. */
function parCoureur(entrees: Entree[]): Map<string, Entree[]> {
  const m = new Map<string, Entree[]>();
  for (const e of entrees) if (identifiantValable(e.userId)) m.set(e.userId, [...(m.get(e.userId) ?? []), e]);
  return m;
}

/** `nouvelles` : les coureurs dont le plan est à revoir (la marque est en base, `marquerARecaler`). */
export type Bilan = { aRenvoyer: boolean; nouvelles: string[] };

/** Peut-on ranger des données de santé pour ce compte ? Jamais sans l'accord en vigueur, jamais en double d'intervals.icu. */
export async function recevable(admin: SupabaseClient, userId: string, journal: (userId: string | null, message: string) => Promise<unknown>): Promise<"oui" | "non" | "panne"> {
  const accord = await accordDuCompte(admin, userId);
  if (accord.etat === "panne") return "panne";
  if (accord.etat !== "accord") return "non";
  const { data: profil, error } = await admin.from("profiles").select("intervals_athlete_id, intervals_api_key").eq("id", userId).maybeSingle();
  if (error) { await journal(userId, `Profil illisible à la réception Garmin : ${error.code ?? "?"} ${causeStable(error)}`); return "panne"; }
  return identifiantsDe(profil) ? "non" : "oui";
}

/**
 * LE PLAN EST À REVOIR, ÉCRIT EN BASE avant de refaire quoi que ce soit : un second envoi pendant le calcul, une coupure
 * ou le garde des 10 minutes ne font plus oublier la séance ou la nuit (`recalerApresGarmin` efface la marque une fois fait).
 */
export async function marquerARecaler(admin: SupabaseClient, userId: string, quoi: { seance: boolean; nuits: string[] }, maintenant: number, plus: Record<string, unknown> = {}): Promise<{ code?: string | null; message: string } | null> {
  const nuit = [...quoi.nuits].sort().at(-1);
  const champs = { ...plus, ...(quoi.seance || nuit ? { a_recaler_depuis: new Date(maintenant).toISOString() } : {}), ...(quoi.seance ? { a_recaler_seance: true } : {}) };
  if (!Object.keys(champs).length) return null;
  if (nuit) {
    // « La plus récente » se décide EN BASE : la marque lue au début de l'envoi a pu être effacée depuis par un recalage.
    const { data, error } = await admin.from("garmin_liaisons").update({ ...champs, a_recaler_nuit: nuit }).eq("user_id", userId)
      .or(`a_recaler_nuit.is.null,a_recaler_nuit.lte.${nuit}`).select("user_id");
    if (error || data?.length) return error;
  }
  const { error } = await admin.from("garmin_liaisons").update(champs).eq("user_id", userId);
  return error;
}

export async function traiterAlertes(admin: SupabaseClient, corps: unknown, maintenant = Date.now()): Promise<Bilan> {
  const bilan: Bilan = { aRenvoyer: false, nouvelles: [] };
  const journal = (userId: string | null, message: string) => journaliserEchecUneFois(admin, { source: "garmin-alertes", userId, url: "/api/garmin/alertes", message });

  // 0. Garmin réglé en « ping » n'envoie qu'une adresse à relire, pas la donnée : acquittée, elle serait perdue en silence.
  if (DONNEES.some((c) => listeDe(corps, c).some((e) => e.callbackURL != null))) {
    bilan.aRenvoyer = true;
    await journal(null, "Garmin envoie une adresse à relire au lieu de la donnée : passer les alertes en mode « push » dans son portail");
    return bilan;
  }

  // 1. Le coureur a retiré l'accès depuis Garmin Connect : on efface ses jetons.
  for (const id of parCoureur(listeDe(corps, "deregistrations")).keys()) {
    const { error } = await admin.from("garmin_liaisons").delete().eq("garmin_user_id", id);
    if (error) { bilan.aRenvoyer = true; await journal(null, `Liaison Garmin retirée par le coureur mais non effacée : ${error.code ?? "?"} ${causeStable(error)}`); }
  }

  // 2. Il a changé ce qu'il partage.
  for (const [id, liste] of parCoureur(listeDe(corps, "userPermissionsChange"))) {
    const autorisations = listeAutorisations(liste[liste.length - 1].permissions);
    if (!autorisations) continue;
    const { error } = await admin.from("garmin_liaisons").update({ autorisations, envoi_refuse_le: null }).eq("garmin_user_id", id);
    if (error) { bilan.aRenvoyer = true; await journal(null, `Autorisations Garmin non enregistrées : ${error.code ?? "?"} ${causeStable(error)}`); }
  }

  /** La liaison à qui ranger, ou `null` : personne, pas d'accord, déjà servi par intervals.icu, ou panne (à renvoyer). */
  const compteDe = async (id: string): Promise<LiaisonGarmin | null> => {
    const l = await lireParIdentifiant(admin, id);
    if (l.etat === "illisible" || l.etat === "fermee") { bilan.aRenvoyer = true; await journal(null, `Liaison Garmin illisible à la réception : ${l.etat === "illisible" ? l.cause : "table absente"}`); return null; }
    // Compte Pacevo supprimé ou jamais relié : rien à ranger, et renvoyer n'y changerait rien.
    if (l.etat === "aucune") return null;
    const r = await recevable(admin, l.liaison.user_id, journal);
    if (r === "panne") bilan.aRenvoyer = true;
    return r === "oui" ? l.liaison : null;
  };

  // 3. Les séances, et la santé : le sommeil, la VFC, la FC de repos, la VO2max.
  const seances = parCoureur([...listeDe(corps, "activities"), ...listeDe(corps, "manuallyUpdatedActivities")]);
  const sommeils = parCoureur(listeDe(corps, "sleeps")), vfc = parCoureur(listeDe(corps, "hrv"));
  const resumes = parCoureur(listeDe(corps, "dailies")), mesures = parCoureur(listeDe(corps, "userMetrics"));
  for (const id of new Set([seances, sommeils, vfc, resumes, mesures].flatMap((m) => [...m.keys()]))) {
    const liaison = await compteDe(id);
    if (!liaison) continue;
    const userId = liaison.user_id;

    let fresh = 0;
    const liste = seances.get(id) ?? [];
    if (liste.length) {
      const lignes = liste.map((a) => ligneActivite(a as ActiviteGarmin, userId)).filter((x): x is Record<string, unknown> => x !== null);
      const illisibles = liste.filter((a) => a.isParent !== true).length - lignes.length;
      if (illisibles > 0) await journal(userId, "Séance Garmin sans identifiant, sans jour ou sans durée : écartée");
      // La même séance deux fois dans un envoi (créée puis corrigée) : la dernière version fait foi.
      const uniques = [...new Map(lignes.map((x) => [String(x.external_id), x])).values()];
      const r = await rangerSeances(admin, { userId, lignes: uniques, prefixe: PREFIXE_GARMIN, source: "garmin-alertes", marque: "Garmin", uneParUne: true });
      if (r.error || r.refus > 0) { bilan.aRenvoyer = true; if (r.error) await journal(userId, `Séances Garmin non rangées : ${r.error}`); }
      fresh = r.fresh;
    }
    const s = await rangerSante(admin, userId, { sommeils: sommeils.get(id) ?? [], vfc: vfc.get(id) ?? [], resumes: resumes.get(id) ?? [], mesures: mesures.get(id) ?? [] }, maintenant);
    for (const e of s.erreurs) { bilan.aRenvoyer = true; await journal(userId, `Santé Garmin, ${causeStable(e)}`); }

    const eMarque = await marquerARecaler(admin, userId, { seance: fresh > 0, nuits: s.nuits }, maintenant, { derniere_reception: new Date(maintenant).toISOString() });
    if (eMarque) await journal(userId, `Réception Garmin non notée, plan revu au passage de nuit : ${eMarque.code ?? "?"} ${causeStable(eMarque)}`);
    else if (fresh > 0 || s.nuits.length) bilan.nouvelles.push(userId);
  }
  return bilan;
}
