/**
 * CONNEXIONS HELLOASSO — stockage des clés d'une association, activation, révocation, synchronisation
 * (30/11/2026). SERVEUR SEULEMENT (client admin, table `helloasso_connexions`, migration 049).
 *
 * Règles :
 *   - le secret chiffré n'est lu QUE pour appeler HelloAsso (`clesDe`) ; la liste montrée à l'admin
 *     ne le sélectionne même pas ;
 *   - toute écriture lit son `{ error }` ; chaque échec va dans `error_logs` ;
 *   - table absente (migration pas encore exécutée) : erreur claire et journalisée, jamais un faux succès ;
 *   - seules `activerConnexion` (clic de Cyprien) et `synchroniserHelloAsso` (connexions déjà ACTIVES)
 *     écrivent dans `races`.
 *   - « Révoquer » remplace le secret chiffré par '' (colonne NOT NULL) et passe le statut à « revoquee » :
 *     la ligne reste comme trace de la révocation ; une nouvelle demande de l'association la réutilise.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { journaliserEchec, journaliserEchecUneFois } from "@/lib/journal/echecServeur";
import {
  baseHelloAsso, lireEvenements, lignesHelloAsso, motifSourceOrg, ErreurHelloAsso,
  type Cles, type EvenementHelloAsso, type LectureEvenements,
} from "@/lib/races/helloasso";
import { cleChiffrement, dechiffrerSecret, masquerId } from "@/lib/races/helloassoSecret";

export const TABLE_HELLOASSO = "helloasso_connexions";
export const SOURCE_JOURNAL = "helloasso";
export const MESSAGE_TABLE_ABSENTE = "Table helloasso_connexions absente : exécuter supabase/migrations/049_helloasso_connexions.sql dans l'éditeur Supabase.";

export type StatutConnexion = "en_attente" | "active" | "revoquee";
export type ConnexionPublique = {
  id: string; organisation_slug: string; client_id_masque: string; contact_email: string | null;
  statut: StatutConnexion; derniere_synchro: string | null; derniere_erreur: string | null; created_at: string;
};

type ErreurPg = { code?: string | null; message?: string | null } | null | undefined;
/** 42P01 (Postgres) ou PGRST205 (PostgREST, « table absente du cache du schéma »). */
export function estTableAbsente(e: ErreurPg): boolean {
  if (!e) return false;
  return e.code === "42P01" || e.code === "PGRST205" || /helloasso_connexions/.test(String(e.message ?? "")) && /does not exist|schema cache/.test(String(e.message ?? ""));
}
const borne = (s: string) => s.slice(0, 500); // contrainte helloasso_erreur_bornee

export async function listerConnexions(admin: SupabaseClient):
  Promise<{ ok: true; connexions: ConnexionPublique[] } | { ok: false; erreur: string }> {
  // ⚠️ PAS de client_secret_chiffre ici : cette liste part vers l'écran d'admin.
  const { data, error } = await admin.from(TABLE_HELLOASSO)
    .select("id, organisation_slug, client_id, contact_email, statut, derniere_synchro, derniere_erreur, created_at")
    .order("created_at", { ascending: false });
  if (error) {
    const erreur = estTableAbsente(error) ? MESSAGE_TABLE_ABSENTE : `Connexions HelloAsso illisibles : ${error.message}`;
    await journaliserEchecUneFois(admin, { source: SOURCE_JOURNAL, url: "/admin/courses-proposees", message: erreur });
    return { ok: false, erreur };
  }
  return {
    ok: true,
    connexions: (data ?? []).map((r) => ({
      id: String(r.id), organisation_slug: String(r.organisation_slug), client_id_masque: masquerId(String(r.client_id)),
      contact_email: r.contact_email ?? null, statut: r.statut as StatutConnexion,
      derniere_synchro: r.derniere_synchro ?? null, derniere_erreur: r.derniere_erreur ?? null, created_at: String(r.created_at),
    })),
  };
}

type LigneSecrete = { id: string; organisation_slug: string; client_id: string; client_secret_chiffre: string; statut: StatutConnexion; derniere_erreur: string | null };

/** Les clés en clair d'une connexion, pour UN appel à HelloAsso. Lève si la clé de chiffrement manque ou ne convient pas. */
export function clesDe(l: LigneSecrete): Cles {
  const cle = cleChiffrement();
  if (!cle) throw new Error("HELLOASSO_CLE_CHIFFREMENT absente ou invalide (32 octets en base64)");
  return { base: baseHelloAsso(), clientId: l.client_id, clientSecret: dechiffrerSecret(l.client_secret_chiffre, l.organisation_slug, cle) };
}

async function lireLigne(admin: SupabaseClient, id: string): Promise<{ ok: true; l: LigneSecrete } | { ok: false; statut: number; erreur: string }> {
  const { data, error } = await admin.from(TABLE_HELLOASSO)
    .select("id, organisation_slug, client_id, client_secret_chiffre, statut, derniere_erreur").eq("id", id).maybeSingle();
  if (error) {
    const erreur = estTableAbsente(error) ? MESSAGE_TABLE_ABSENTE : `Connexion illisible : ${error.message}`;
    await journaliserEchec(admin, { source: SOURCE_JOURNAL, url: "/api/admin/helloasso", message: erreur });
    return { ok: false, statut: 503, erreur };
  }
  if (!data) return { ok: false, statut: 404, erreur: "Connexion introuvable" };
  return { ok: true, l: data as LigneSecrete };
}

/** Lecture EN DIRECT des événements d'une connexion (écran d'admin). N'écrit rien. */
export async function evenementsDeConnexion(admin: SupabaseClient, id: string, aujourdhui: string, maintenant: string, f: typeof fetch = fetch):
  Promise<{ ok: true; organisation: string; complete: boolean; tronquee: boolean; detailsManquants: string[]; evenements: (EvenementHelloAsso & { courses: number })[] } | { ok: false; statut: number; erreur: string }> {
  const lu = await lireLigne(admin, id);
  if (!lu.ok) return lu;
  if (lu.l.statut === "revoquee") return { ok: false, statut: 409, erreur: "Connexion révoquée : plus aucune clé enregistrée." };
  try {
    const lecture = await lireEvenements(clesDe(lu.l), lu.l.organisation_slug, aujourdhui, f);
    return { ok: true, organisation: lu.l.organisation_slug, complete: lecture.complete, tronquee: lecture.tronquee, detailsManquants: lecture.detailsManquants,
      evenements: lecture.evenements.map((e) => ({ ...e, courses: lignesHelloAsso(e, lu.l.organisation_slug, maintenant).length })) };
  } catch (e) {
    const erreur = e instanceof Error ? e.message : String(e);
    await journaliserEchec(admin, { source: SOURCE_JOURNAL, url: "/api/admin/helloasso", message: `Lecture HelloAsso impossible (${lu.l.organisation_slug}) : ${erreur}` });
    return { ok: false, statut: e instanceof ErreurHelloAsso && e.transitoire ? 503 : 502, erreur };
  }
}

/** Lecture tronquée ou détail manquant : journalisé une fois par jour (rien n'est retiré, voir `appliquerLignes`). */
async function signalerLectureIncomplete(admin: SupabaseClient, org: string, l: LectureEvenements, url: string): Promise<void> {
  if (l.tronquee) await journaliserEchecUneFois(admin, { source: SOURCE_JOURNAL, url, message: `Lecture tronquée (${org}) : plus d'événements que les plafonds, aucun retrait` });
  for (const slug of l.detailsManquants) {
    await journaliserEchecUneFois(admin, { source: SOURCE_JOURNAL, url, message: `Détail d'événement introuvable (${org}/${slug}) : ignoré, aucun retrait` });
  }
}

export type Bilan = { ajoutees: number; misesAJour: number; retirees: number; erreurs: string[]; retraitSuspendu?: boolean };

/**
 * Les SEULS champs qu'une mise à jour réécrit sur une course DÉJÀ publiée : ceux que HelloAsso fait
 * autorité pour dire (nom, date, lieu, coordonnées, lien d'inscription) et la trace de mise à jour.
 * Le type, la distance, l'organisateur, le dénivelé, la description… corrigés à la main dans le
 * catalogue ne sont JAMAIS écrasés par la synchro (relecture du 30/11).
 */
export const CHAMPS_HELLOASSO = ["name", "date", "date_confirmee", "city", "department", "region", "latitude", "longitude",
  "inscription_url", "registration_url", "source_maj_at", "source_date_maj"] as const;
export const champsHelloAsso = (l: Record<string, unknown>) =>
  Object.fromEntries(CHAMPS_HELLOASSO.filter((k) => k in l).map((k) => [k, l[k]]));

/**
 * Aligne les courses `helloasso:<org>:*` sur `lignes` : ajoute les nouvelles, met à jour les présentes,
 * retire celles qui ont disparu (événement passé, supprimé, distance retirée).
 * Une course déjà présente n'est mise à jour que sur `CHAMPS_HELLOASSO`.
 * ⚠️ Garde-fous : une lecture INCOMPLÈTE (tronquée, détail manquant) ne retire RIEN ; une lecture qui ne
 * rend aucun événement alors que ≥ 3 courses à venir existent non plus (une réponse vide de l'API ne vide
 * pas le calendrier) ; c'est journalisé.
 */
export async function appliquerLignes(admin: SupabaseClient, org: string, lignes: Record<string, unknown>[], aujourdhui: string, lectureComplete = true): Promise<Bilan> {
  const bilan: Bilan = { ajoutees: 0, misesAJour: 0, retirees: 0, erreurs: [] };
  const { data: existantes, error: eLu } = await admin.from("races").select("id, source_id, date").like("source_id", motifSourceOrg(org));
  if (eLu) { bilan.erreurs.push(`Catalogue illisible : ${eLu.message}`); return bilan; }
  const parSource = new Map((existantes ?? []).map((r) => [String(r.source_id), r as { id: string; source_id: string; date: string | null }]));
  const voulues = new Set(lignes.map((l) => String(l.source_id)));

  const nouvelles = lignes.filter((l) => !parSource.has(String(l.source_id)));
  if (nouvelles.length) {
    const { error } = await admin.from("races").insert(nouvelles);
    if (error) bilan.erreurs.push(`Ajout refusé : ${error.message}`); else bilan.ajoutees = nouvelles.length;
  }
  for (const l of lignes) {
    const deja = parSource.get(String(l.source_id));
    if (!deja) continue;
    const { error } = await admin.from("races").update(champsHelloAsso(l)).eq("id", deja.id);
    if (error) bilan.erreurs.push(`Mise à jour refusée (${String(l.source_id)}) : ${error.message}`); else bilan.misesAJour++;
  }
  const aRetirer = [...parSource.values()].filter((r) => !voulues.has(r.source_id));
  const aVenir = [...parSource.values()].filter((r) => (r.date ?? "") >= aujourdhui).length;
  if (aRetirer.length && !lectureComplete) {
    bilan.retraitSuspendu = true;
  } else if (aRetirer.length && lignes.length === 0 && aVenir >= 3) {
    bilan.erreurs.push(`Lecture vide pour ${org} alors que ${aVenir} courses sont à venir : rien n'est retiré.`);
  } else if (aRetirer.length) {
    const { error } = await admin.from("races").delete().in("id", aRetirer.map((r) => r.id));
    if (error) bilan.erreurs.push(`Retrait refusé : ${error.message}`); else bilan.retirees = aRetirer.length;
  }
  return bilan;
}

/** « Activer » (clic de Cyprien) : lit en direct, publie les courses, passe la connexion en « active ». */
export async function activerConnexion(admin: SupabaseClient, id: string, aujourdhui: string, maintenant: string, f: typeof fetch = fetch):
  Promise<{ ok: true; bilan: Bilan; aConfirmer: number } | { ok: false; statut: number; erreur: string }> {
  const lu = await lireLigne(admin, id);
  if (!lu.ok) return lu;
  if (lu.l.statut === "revoquee") return { ok: false, statut: 409, erreur: "Connexion révoquée : l'association doit renvoyer ses clés." };
  const org = lu.l.organisation_slug;
  let lecture: LectureEvenements;
  try { lecture = await lireEvenements(clesDe(lu.l), org, aujourdhui, f); }
  catch (e) {
    const erreur = e instanceof Error ? e.message : String(e);
    await journaliserEchec(admin, { source: SOURCE_JOURNAL, url: "/api/admin/helloasso", message: `Activation impossible (${org}) : ${erreur}` });
    return { ok: false, statut: e instanceof ErreurHelloAsso && e.transitoire ? 503 : 502, erreur };
  }
  await signalerLectureIncomplete(admin, org, lecture, "/api/admin/helloasso");
  const evs = lecture.evenements;
  const lignes = evs.flatMap((e) => lignesHelloAsso(e, org, maintenant));
  const bilan = await appliquerLignes(admin, org, lignes, aujourdhui, lecture.complete);
  if (bilan.erreurs.length) {
    await journaliserEchec(admin, { source: SOURCE_JOURNAL, url: "/api/admin/helloasso", message: `Activation partielle (${org}) : ${bilan.erreurs.join(" ; ")}`.slice(0, 1500) });
    return { ok: false, statut: 500, erreur: bilan.erreurs.join(" ; ") };
  }
  const { error } = await admin.from(TABLE_HELLOASSO)
    .update({ statut: "active", derniere_synchro: maintenant, derniere_erreur: null }).eq("id", id);
  if (error) {
    await journaliserEchec(admin, { source: SOURCE_JOURNAL, url: "/api/admin/helloasso", message: `Courses publiées, connexion non marquée active (${org}) : ${error.message}` });
    return { ok: false, statut: 500, erreur: `Courses publiées, mais la connexion n'a pas pu être marquée active : ${error.message}` };
  }
  return { ok: true, bilan, aConfirmer: evs.filter((e) => e.aConfirmer.length).length };
}

/**
 * « Révoquer » : efface le secret chiffré ('' : colonne NOT NULL) ET l'adresse de contact (null), statut
 * « revoquee », retire les courses de cette source. Politique de confidentialité § 12.
 */
export async function revoquerConnexion(admin: SupabaseClient, id: string):
  Promise<{ ok: true; retirees: number } | { ok: false; statut: number; erreur: string }> {
  const lu = await lireLigne(admin, id);
  if (!lu.ok) return lu;
  const org = lu.l.organisation_slug;
  // Le secret d'abord : c'est ce qui compte le plus si la suite échoue.
  const { error } = await admin.from(TABLE_HELLOASSO)
    .update({ client_secret_chiffre: "", contact_email: null, statut: "revoquee" }).eq("id", id);
  if (error) {
    await journaliserEchec(admin, { source: SOURCE_JOURNAL, url: "/api/admin/helloasso", message: `Révocation non enregistrée (${org}) : ${error.message}` });
    return { ok: false, statut: 500, erreur: `Révocation non enregistrée : ${error.message}` };
  }
  const { data: retirees, error: eDel } = await admin.from("races").delete().like("source_id", motifSourceOrg(org)).select("id");
  if (eDel) {
    await journaliserEchec(admin, { source: SOURCE_JOURNAL, url: "/api/admin/helloasso", message: `Clés effacées, courses non retirées (${org}) : ${eDel.message}` });
    return { ok: false, statut: 500, erreur: `Clés effacées, mais les courses n'ont pas pu être retirées : ${eDel.message}` };
  }
  return { ok: true, retirees: (retirees ?? []).length };
}

/**
 * SYNCHRONISATION DES CONNEXIONS ACTIVES (cron). Met à jour dates et lieux, ajoute les nouveaux
 * événements, retire les passés ou supprimés.
 *   - incident passager (délai, 5xx, 429) : journalisé une fois par jour, rien n'est changé, on réessaiera ;
 *   - refus durable (clés retirées dans HelloAsso, 401, 403, 404, secret indéchiffrable) : `derniere_erreur`
 *     est écrite et la connexion n'est PLUS relue tant que Cyprien ne l'a pas réactivée (pas de boucle).
 */
export async function synchroniserHelloAsso(admin: SupabaseClient, aujourdhui: string, maintenant: string, f: typeof fetch = fetch):
  Promise<{ ok: boolean; connexions: number; bilans: Record<string, Bilan | string>; change?: boolean; erreur?: string }> {
  const { data, error } = await admin.from(TABLE_HELLOASSO)
    .select("id, organisation_slug, client_id, client_secret_chiffre, statut, derniere_erreur")
    .eq("statut", "active").is("derniere_erreur", null);
  if (error) {
    const erreur = estTableAbsente(error) ? MESSAGE_TABLE_ABSENTE : `Connexions illisibles : ${error.message}`;
    await journaliserEchecUneFois(admin, { source: SOURCE_JOURNAL, url: "/api/cron/helloasso", message: erreur });
    return { ok: false, connexions: 0, bilans: {}, erreur };
  }
  const bilans: Record<string, Bilan | string> = {};
  let ok = true;
  let change = false;
  for (const l of (data ?? []) as LigneSecrete[]) {
    const org = l.organisation_slug;
    let lecture: LectureEvenements;
    try { lecture = await lireEvenements(clesDe(l), org, aujourdhui, f); }
    catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      if (e instanceof ErreurHelloAsso && e.transitoire) {
        bilans[org] = `passager : ${message}`;
        await journaliserEchecUneFois(admin, { source: SOURCE_JOURNAL, url: "/api/cron/helloasso", message: `Incident passager (${org}) : ${message}` });
        continue;
      }
      ok = false;
      bilans[org] = `refus durable : ${message}`;
      const { error: eMaj } = await admin.from(TABLE_HELLOASSO).update({ derniere_erreur: borne(`refus durable : ${message}`) }).eq("id", l.id);
      await journaliserEchec(admin, { source: SOURCE_JOURNAL, url: "/api/cron/helloasso",
        message: `Refus durable (${org}) : ${message}${eMaj ? ` ; derniere_erreur non écrite : ${eMaj.message}` : ""}` });
      continue;
    }
    // Un détail en 404 ou une lecture tronquée ne met pas la connexion de côté : on publie ce qui a été
    // lu, on ne retire rien, et c'est journalisé une fois par jour.
    await signalerLectureIncomplete(admin, org, lecture, "/api/cron/helloasso");
    const bilan = await appliquerLignes(admin, org, lecture.evenements.flatMap((e) => lignesHelloAsso(e, org, maintenant)), aujourdhui, lecture.complete);
    bilans[org] = bilan;
    if (bilan.ajoutees || bilan.misesAJour || bilan.retirees) change = true;
    if (bilan.erreurs.length) {
      ok = false;
      await journaliserEchec(admin, { source: SOURCE_JOURNAL, url: "/api/cron/helloasso", message: `Synchro partielle (${org}) : ${bilan.erreurs.join(" ; ")}`.slice(0, 1500) });
      continue;
    }
    const { error: eMaj } = await admin.from(TABLE_HELLOASSO).update({ derniere_synchro: maintenant }).eq("id", l.id);
    if (eMaj) {
      ok = false;
      await journaliserEchec(admin, { source: SOURCE_JOURNAL, url: "/api/cron/helloasso", message: `derniere_synchro non écrite (${org}) : ${eMaj.message}` });
    }
  }
  return { ok, connexions: (data ?? []).length, bilans, change };
}
