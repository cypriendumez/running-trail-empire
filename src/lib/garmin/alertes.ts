/**
 * CE QUE GARMIN ENVOIE À PACEVO (25/12/2026). Garmin pousse chaque séance sur notre serveur ; en accès
 * « Starter », on ne peut rien redemander ensuite.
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
import { lireParIdentifiant } from "./liaison";
import { identifiantValable, listeAutorisations } from "./oauth";

type Entree = Record<string, unknown>;
const listeDe = (corps: unknown, cle: string): Entree[] => {
  const v = (corps as Record<string, unknown> | null)?.[cle];
  return Array.isArray(v) ? v.filter((x): x is Entree => !!x && typeof x === "object") : [];
};

/** Les entrées regroupées par coureur Garmin. Sans identifiant valable, une entrée n'est à personne : écartée. */
function parCoureur(entrees: Entree[]): Map<string, Entree[]> {
  const m = new Map<string, Entree[]>();
  for (const e of entrees) if (identifiantValable(e.userId)) m.set(e.userId, [...(m.get(e.userId) ?? []), e]);
  return m;
}

export type Bilan = { aRenvoyer: boolean; nouvelles: { userId: string; fresh: number }[] };

export async function traiterAlertes(admin: SupabaseClient, corps: unknown, maintenant = Date.now()): Promise<Bilan> {
  const bilan: Bilan = { aRenvoyer: false, nouvelles: [] };
  const journal = (userId: string | null, message: string) => journaliserEchecUneFois(admin, { source: "garmin-alertes", userId, url: "/api/garmin/alertes", message });

  // 1. Le coureur a retiré l'accès depuis Garmin Connect : on efface ses jetons.
  for (const id of parCoureur(listeDe(corps, "deregistrations")).keys()) {
    const { error } = await admin.from("garmin_liaisons").delete().eq("garmin_user_id", id);
    if (error) { bilan.aRenvoyer = true; await journal(null, `Liaison Garmin retirée par le coureur mais non effacée : ${error.code ?? "?"} ${causeStable(error)}`); }
  }

  // 2. Il a changé ce qu'il partage.
  for (const [id, liste] of parCoureur(listeDe(corps, "userPermissionsChange"))) {
    const autorisations = listeAutorisations(liste[liste.length - 1].permissions);
    if (!autorisations) continue;
    const { error } = await admin.from("garmin_liaisons").update({ autorisations }).eq("garmin_user_id", id);
    if (error) { bilan.aRenvoyer = true; await journal(null, `Autorisations Garmin non enregistrées : ${error.code ?? "?"} ${causeStable(error)}`); }
  }

  // 3. Les séances.
  for (const [id, liste] of parCoureur([...listeDe(corps, "activities"), ...listeDe(corps, "manuallyUpdatedActivities")])) {
    const l = await lireParIdentifiant(admin, id);
    if (l.etat === "illisible" || l.etat === "fermee") { bilan.aRenvoyer = true; await journal(null, `Liaison Garmin illisible à la réception : ${l.etat === "illisible" ? l.cause : "table absente"}`); continue; }
    // Compte Pacevo supprimé ou jamais relié : rien à ranger, et renvoyer n'y changerait rien.
    if (l.etat === "aucune") continue;
    const userId = l.liaison.user_id;

    // Données de santé (FC) : jamais sans l'accord en vigueur.
    const accord = await accordDuCompte(admin, userId);
    if (accord.etat === "panne") { bilan.aRenvoyer = true; continue; }
    if (accord.etat !== "accord") continue;

    // Une seule source par coureur : relié à intervals.icu, ses séances Garmin arrivent déjà par là.
    const { data: profil, error: eProfil } = await admin.from("profiles").select("intervals_athlete_id, intervals_api_key").eq("id", userId).maybeSingle();
    if (eProfil) { bilan.aRenvoyer = true; await journal(userId, `Profil illisible à la réception Garmin : ${eProfil.code ?? "?"} ${causeStable(eProfil)}`); continue; }
    if (identifiantsDe(profil)) continue;

    const lignes = liste.map((a) => ligneActivite(a as ActiviteGarmin, userId)).filter((x): x is Record<string, unknown> => x !== null);
    const illisibles = liste.filter((a) => a.isParent !== true).length - lignes.length;
    if (illisibles > 0) await journal(userId, "Séance Garmin sans identifiant, sans jour ou sans durée : écartée");
    // La même séance deux fois dans un envoi (créée puis corrigée) : la dernière version fait foi.
    const uniques = [...new Map(lignes.map((x) => [String(x.external_id), x])).values()];
    const r = await rangerSeances(admin, { userId, lignes: uniques, prefixe: PREFIXE_GARMIN, source: "garmin-alertes", marque: "Garmin" });
    if (r.error || r.refus > 0) { bilan.aRenvoyer = true; if (r.error) await journal(userId, `Séances Garmin non rangées : ${r.error}`); }
    if (r.fresh > 0) bilan.nouvelles.push({ userId, fresh: r.fresh });
    const { error: eDate } = await admin.from("garmin_liaisons").update({ derniere_reception: new Date(maintenant).toISOString() }).eq("user_id", userId);
    if (eDate) await journal(userId, `Heure de réception Garmin non enregistrée : ${eDate.code ?? "?"} ${causeStable(eDate)}`);
  }
  return bilan;
}
