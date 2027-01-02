import type { SupabaseClient } from "@supabase/supabase-js";
import { esc } from "@/lib/notify/gabarit";
import { emailEditeur } from "@/lib/admin/acces";
import { envoyerEmail } from "@/lib/email/envoyer";
import { causeStable, journaliserEchec } from "@/lib/journal/echecServeur";
import { SEAU_PJ, cheminDeUrl, cheminPiece, cheminValide, urlPiece } from "@/lib/messages/piecesJointes";
import { lireReglages, visibiliteDe } from "@/lib/social/confidentialite";
import { tableControleAbsente } from "./photosControle";

/**
 * LA FILE DES PHOTOS À VALIDER, et la décision de l'éditeur (02/01/2027, règle Apple 1.2).
 * Client service role UNIQUEMENT ; serveur seulement (/admin/photos et ses routes).
 *
 * La file se CALCULE à partir des photos elles-mêmes (séances, Club, profils) moins les
 * décisions : aucune photo ne peut en être absente parce qu'une écriture aurait été oubliée.
 * N'y entrent pas les photos que leur auteur ne montre à personne (activités « moi seul »,
 * séance masquée, publication privée) : l'éditeur n'a pas à les regarder, et elles restent
 * invisibles tant qu'aucune décision n'existe.
 */
export type GenrePhoto = "seance" | "club" | "profil";
export type DecisionPhoto = "validee" | "refusee";
export const estDecisionPhoto = (v: unknown): v is DecisionPhoto => v === "validee" || v === "refusee";

export type PhotoAControler = {
  cle: string; genre: GenrePhoto; url: string; date: string | null;
  /** Photo de profil déjà publique (d'avant le contrôle) : la refuser la retire. */
  enLigne: boolean;
  auteur: { id: string; nom: string | null };
};
export type FilePhotos = { ok: true; photos: PhotoAControler[]; total: number } | { ok: false; raison: "absente" | "panne" };

const SEAU_AVATARS = "avatars";
const URL_ROUTE = "/api/admin/photos";
const PAGE = 1000;
/** Par auteur, à l'écran : un compte qui noie la file ne cache pas les photos des autres. */
const PAR_AUTEUR = 12;

type Lu = Record<string, unknown>;
type Reponse = PromiseLike<{ data: unknown; error: { code?: string; message: string } | null }>;
/** Toutes les lignes, page par page (PostgREST coupe à 1 000 sans le dire). */
async function toutes(lire: (de: number, a: number) => Reponse): Promise<{ lignes: Lu[] } | { erreur: { code?: string; message: string } }> {
  const lignes: Lu[] = [];
  for (let p = 0; ; p++) {
    const { data, error } = await lire(p * PAGE, p * PAGE + PAGE - 1);
    if (error) return { erreur: error };
    const lot = (data ?? []) as Lu[];
    lignes.push(...lot);
    if (lot.length < PAGE) return { lignes };
  }
}

/** `auteur` : sa part de la file seulement (et ses lignes seulement sont lues). */
export async function lirePhotosAControler(admin: SupabaseClient, o: { auteur?: string } = {}): Promise<FilePhotos> {
  const limite = 60;
  const de = <Q,>(q: Q, colonne = "user_id"): Q => (o.auteur ? (q as { eq(c: string, v: string): Q }).eq(colonne, o.auteur) : q);
  const [decisions, seances, posts, profils] = await Promise.all([
    toutes((a, b) => de(admin.from("photos_controle").select("cle, user_id, genre, statut, created_at")).order("cle").range(a, b)),
    toutes((a, b) => de(admin.from("seance_photos").select("id, chemin, user_id, workout_id, created_at")).order("id").range(a, b)),
    toutes((a, b) => de(admin.from("activity_posts").select("id, user_id, workout_id, visibility, photo_urls, created_at")).order("id").range(a, b)),
    toutes((a, b) => de(admin.from("profiles").select("id, full_name, avatar_url"), "id").order("id").range(a, b)),
  ]);
  if ("erreur" in decisions) return { ok: false, raison: tableControleAbsente(decisions.erreur) ? "absente" : "panne" };
  if ("erreur" in seances || "erreur" in posts || "erreur" in profils) return { ok: false, raison: "panne" };

  const decidees = new Set(decisions.lignes.filter((d) => d.statut !== "attente").map((d) => String(d.cle)));
  const nomDe = new Map(profils.lignes.map((p) => [String(p.id), typeof p.full_name === "string" && p.full_name.trim() ? p.full_name.trim().slice(0, 80) : null]));
  const vues = new Map<string, PhotoAControler>();
  const ajouter = (genre: GenrePhoto, cle: string, url: string, auteur: string, date: unknown, enLigne = false) => {
    if (decidees.has(cle) || vues.has(cle)) return;
    // ⚠️ Le fichier d'un AUTRE compte (ligne écrite à la main) n'est jamais servi, et aucune
    // décision ne s'y applique : il resterait dans la file pour toujours.
    if (!enLigne && !cle.startsWith(`${auteur}/`)) return;
    vues.set(cle, { cle, genre, url, enLigne, date: typeof date === "string" ? date : null, auteur: { id: auteur, nom: nomDe.get(auteur) ?? null } });
  };

  const auteurs = [...new Set(seances.lignes.map((s) => String(s.user_id)))];
  const reglages = new Map<string, Record<string, unknown>>();
  for (let i = 0; i < auteurs.length; i += 50) {
    const lot = await lireReglages(admin, auteurs.slice(i, i + 50));
    if (lot === null) return { ok: false, raison: "panne" };
    for (const [id, r] of lot) reglages.set(id, r);
  }
  const masquees = new Set(posts.lignes.filter((p) => p.visibility === "private" && p.workout_id).map((p) => String(p.workout_id)));

  for (const d of decisions.lignes) {
    if (d.genre === "profil" && d.statut === "attente" && cheminValide(d.cle)) ajouter("profil", d.cle, urlPiece(d.cle), String(d.user_id), d.created_at);
  }
  for (const p of profils.lignes) {
    if (typeof p.avatar_url === "string" && p.avatar_url) ajouter("profil", p.avatar_url, p.avatar_url, String(p.id), null, true);
  }
  for (const s of seances.lignes) {
    if (!cheminValide(s.chemin) || masquees.has(String(s.workout_id)) || visibiliteDe(reglages.get(String(s.user_id))) === "moi") continue;
    ajouter("seance", s.chemin, urlPiece(s.chemin), String(s.user_id), s.created_at);
  }
  for (const p of posts.lignes) {
    if (p.visibility === "private" || !Array.isArray(p.photo_urls)) continue;
    for (const u of p.photo_urls) {
      const chemin = cheminDeUrl(u);
      if (chemin) ajouter("club", chemin, urlPiece(chemin), String(p.user_id), p.created_at);
    }
  }
  // La plus ancienne d'abord : personne n'attend derrière les nouvelles.
  const photos = [...vues.values()].sort((a, b) => String(a.date ?? "").localeCompare(String(b.date ?? "")));
  const parAuteur = new Map<string, number>();
  const montrees = photos.filter((p) => {
    const n = (parAuteur.get(p.auteur.id) ?? 0) + 1;
    parAuteur.set(p.auteur.id, n);
    return n <= PAR_AUTEUR;
  });
  return { ok: true, photos: montrees.slice(0, limite), total: photos.length };
}

export type ResultatPhoto = { ok: true; /** Photo de profil publiée : son adresse, pour pouvoir la retirer aussitôt. */ enLigne?: string; /** Photo ôtée du profil : pas de retour possible. */ retiree?: true } | { ok: false; status: number; error: string };
const ko = (status: number, error: string): ResultatPhoto => ({ ok: false, status, error });

/** Le chemin d'un fichier du seau public `avatars`, d'après son adresse. */
export const cheminAvatar = (url: unknown): string | null =>
  typeof url === "string" ? url.split("?")[0].match(/\/avatars\/([0-9a-f-]{36}\/[\w-]+\.\w{3,4})$/)?.[1] ?? null : null;

/** Une décision de l'éditeur. La photo est RELUE avant d'agir : une clé inconnue est refusée. */
export async function deciderPhoto(admin: SupabaseClient, o: { editeur: string; cle: string; decision: DecisionPhoto }): Promise<ResultatPhoto> {
  const echec = async (quoi: string, e: unknown): Promise<ResultatPhoto> => {
    await journaliserEchec(admin, { source: "moderation", userId: o.editeur, url: URL_ROUTE, message: `Photo NON ${o.decision === "validee" ? "validée" : "refusée"}, ${quoi} : ${causeStable(e)}` });
    return ko(500, "Décision non enregistrée, réessaie (l'échec est au journal).");
  };
  const ecrire = (cle: string, userId: string, genre: GenrePhoto, statut: DecisionPhoto) =>
    admin.from("photos_controle").upsert({ cle, user_id: userId, genre, statut, decide_at: new Date().toISOString() }, { onConflict: "cle" });

  // 1. Une photo de profil déjà en ligne (d'avant le contrôle).
  if (!cheminValide(o.cle)) {
    const { data, error } = await admin.from("profiles").select("id").eq("avatar_url", o.cle).limit(1);
    if (error) return echec("profil illisible", error);
    const id = (data as { id: string }[] | null)?.[0]?.id;
    if (!id) return ko(404, "Cette photo n'est plus en ligne.");
    // Une image d'ailleurs peut changer après coup, et le fichier d'un autre compte n'est pas le sien.
    const sien = !!cheminAvatar(o.cle)?.startsWith(`${id}/`);
    if (o.decision === "validee" && !sien) return ko(400, "Cette image ne vient pas de Pacevo : elle ne peut qu'être refusée.");
    if (o.decision === "refusee") {
      const { error: eP } = await admin.from("profiles").update({ avatar_url: null }).eq("id", id).eq("avatar_url", o.cle);
      if (eP) return echec("photo de profil non retirée", eP);
      await retirerFichiers(admin, SEAU_AVATARS, [sien ? cheminAvatar(o.cle) : null], o.editeur);
    }
    const { error: eD } = await ecrire(o.cle, id, "profil", o.decision);
    if (eD) return echec("décision", eD);
    return o.decision === "refusee" ? { ok: true, retiree: true } : { ok: true };
  }

  const auteur = o.cle.split("/")[0];
  const [ligne, seance, club] = await Promise.all([
    admin.from("photos_controle").select("genre, statut").eq("cle", o.cle).maybeSingle(),
    admin.from("seance_photos").select("id").eq("chemin", o.cle).limit(1),
    admin.from("activity_posts").select("id").eq("user_id", auteur).contains("photo_urls", [urlPiece(o.cle)]).limit(1),
  ]);
  if (ligne.error || seance.error || club.error) return echec("photo illisible", ligne.error ?? seance.error ?? club.error);
  const connue = ligne.data as { genre: GenrePhoto; statut: string } | null;

  // 2. Une photo de profil déposée : la valider la COPIE dans l'espace public et la pose au profil.
  if (connue?.genre === "profil") {
    // Réponse perdue, même demande : c'est déjà fait, et la carte garde son bouton « Annuler ».
    if (connue.statut === o.decision) return { ok: true };
    if (connue.statut !== "attente") return ko(409, "Cette photo a déjà été jugée ou remplacée.");
    return o.decision === "validee" ? publierPhotoProfil(admin, o, auteur, echec)
      : refuserPhotoProfil(admin, o, auteur, echec);
  }

  // 3. Une photo de séance ou du Club : la décision suffit, les deux portes la lisent.
  const genre: GenrePhoto | null = (seance.data ?? []).length ? "seance" : (club.data ?? []).length ? "club" : null;
  if (!genre) {
    // Photo de profil publiée dont la réponse s'est perdue : la dire « retirée par son auteur »
    // la laisserait en ligne, sans plus aucun bouton pour l'enlever.
    const url = admin.storage.from(SEAU_AVATARS).getPublicUrl(o.cle).data.publicUrl;
    const { data: enLigne, error: eE } = await admin.from("profiles").select("id").eq("id", auteur).eq("avatar_url", url).limit(1);
    if (eE) return echec("profil illisible", eE);
    if (!(enLigne ?? []).length) return ko(404, "Cette photo a été retirée par son auteur.");
    return o.decision === "validee" ? { ok: true, enLigne: url } : deciderPhoto(admin, { ...o, cle: url });
  }
  const { error } = await ecrire(o.cle, auteur, genre, o.decision);
  return error ? echec("décision", error) : { ok: true };
}

/**
 * ANNULER une décision (clic de trop) : la photo redevient « à valider », donc cachée aux autres.
 * ⚠️ La ligne passe EN ATTENTE, elle n'est pas effacée : sans ligne, une photo refusée, retirée de
 * sa séance mais gardée par un message, se rouvrait au destinataire (`photoRetenue`).
 * Une photo de profil publiée ne s'annule pas, elle se RETIRE (`deciderPhoto` sur son adresse).
 */
export async function annulerDecision(admin: SupabaseClient, o: { editeur: string; cle: string }): Promise<ResultatPhoto> {
  if (!cheminValide(o.cle)) return ko(409, "Cette décision ne s'annule pas.");
  const { data, error } = await admin.from("photos_controle").update({ statut: "attente", decide_at: null }).eq("cle", o.cle).select("cle");
  if (error) {
    await journaliserEchec(admin, { source: "moderation", userId: o.editeur, url: URL_ROUTE, message: `Décision NON annulée : ${causeStable(error)}` });
    return ko(500, "Décision non annulée, réessaie (l'échec est au journal).");
  }
  return (data ?? []).length ? { ok: true } : ko(409, "Il n'y a plus rien à annuler ici. Recharge la page.");
}

/** Refuser une photo de profil déposée, y compris quand une validation s'était arrêtée en route. */
async function refuserPhotoProfil(admin: SupabaseClient, o: { editeur: string; cle: string }, auteur: string, echec: (quoi: string, e: unknown) => Promise<ResultatPhoto>): Promise<ResultatPhoto> {
  const url = admin.storage.from(SEAU_AVATARS).getPublicUrl(o.cle).data.publicUrl;
  const { error: eP } = await admin.from("profiles").update({ avatar_url: null }).eq("id", auteur).eq("avatar_url", url);
  if (eP) return echec("photo de profil non retirée", eP);
  await retirerFichiers(admin, SEAU_AVATARS, [o.cle], o.editeur);
  const { error } = await admin.from("photos_controle").upsert({ cle: o.cle, user_id: auteur, genre: "profil", statut: "refusee", decide_at: new Date().toISOString() }, { onConflict: "cle" });
  return error ? echec("décision", error) : { ok: true };
}

async function publierPhotoProfil(admin: SupabaseClient, o: { editeur: string; cle: string }, auteur: string, echec: (quoi: string, e: unknown) => Promise<ResultatPhoto>): Promise<ResultatPhoto> {
  const [{ data: fichier, error: eF }, { data: profil, error: eP }] = await Promise.all([
    admin.storage.from(SEAU_PJ).download(o.cle),
    admin.from("profiles").select("avatar_url").eq("id", auteur).maybeSingle(),
  ]);
  if (eF || !fichier) return echec("fichier illisible", eF);
  if (eP || !profil) return echec("profil illisible", eP);
  // Un nom de fichier NEUF à chaque photo : l'ancienne adresse ne sert jamais la nouvelle image.
  const chemin = o.cle;
  const seau = admin.storage.from(SEAU_AVATARS);
  const { error: eU } = await seau.upload(chemin, fichier, { contentType: fichier.type || "image/jpeg", upsert: true });
  if (eU) return echec("copie", eU);
  const url = seau.getPublicUrl(chemin).data.publicUrl;
  // La décision AVANT la mise en ligne : la photo ne reparaît pas dans la file comme « jamais contrôlée ».
  const { error: eD } = await admin.from("photos_controle").upsert({ cle: url, user_id: auteur, genre: "profil", statut: "validee", decide_at: new Date().toISOString() }, { onConflict: "cle" });
  if (eD) return echec("décision", eD);
  const { error: eM } = await admin.from("profiles").update({ avatar_url: url }).eq("id", auteur);
  if (eM) return echec("profil non mis à jour", eM);
  const { error: eL } = await admin.from("photos_controle").delete().eq("cle", o.cle);
  if (eL) return echec("file non vidée (la photo est en ligne)", eL);
  // Le ménage ne fait pas échouer la décision, mais un fichier resté se voit au journal.
  const ancien = cheminAvatar((profil as { avatar_url?: unknown }).avatar_url);
  await retirerFichiers(admin, SEAU_PJ, [o.cle], o.editeur);
  await retirerFichiers(admin, SEAU_AVATARS, [ancien === chemin ? null : ancien], o.editeur);
  return { ok: true, enLigne: url };
}

async function retirerFichiers(admin: SupabaseClient, seau: string, chemins: (string | null)[], userId: string): Promise<void> {
  const liste = chemins.filter((c): c is string => !!c);
  if (!liste.length) return;
  const { error } = await admin.storage.from(seau).remove(liste);
  if (error) await journaliserEchec(admin, { source: "moderation", userId, url: URL_ROUTE, message: `Fichier non supprimé (${seau}) : ${causeStable(error)}` });
}

export type DepotProfil = { ok: true; chemin: string; /** Une autre attendait déjà : l'éditeur est prévenu. */ attendait: boolean } | { ok: false; quoi: string; cause: unknown; absente: boolean };
/**
 * Une photo de profil déposée par son auteur : dans l'espace PRIVÉ, en attente. Elle remplace
 * celle qui attendait ; la photo en ligne, elle, ne bouge pas avant la validation.
 */
export async function deposerPhotoProfil(admin: SupabaseClient, userId: string, octets: Buffer, contentType: string): Promise<DepotProfil> {
  const ko = (quoi: string, cause: unknown, absente = false): DepotProfil => ({ ok: false, quoi, cause, absente });
  const { data: seau, error: eB } = await admin.storage.getBucket(SEAU_PJ);
  if (eB || !seau) return ko("espace privé introuvable", eB);
  if (seau.public) return ko("l'espace privé est PUBLIC, dépôt refusé", null);
  const { data: avant, error: eA } = await admin.from("photos_controle").select("cle, statut").eq("user_id", userId).eq("genre", "profil").in("statut", ["attente", "refusee"]);
  if (eA) return ko("file illisible", eA, tableControleAbsente(eA));

  const chemin = cheminPiece(userId, crypto.randomUUID(), contentType);
  const { error: eU } = await admin.storage.from(SEAU_PJ).upload(chemin, octets, { contentType, upsert: false });
  if (eU) return ko("fichier non déposé", eU);
  const { error: eI } = await admin.from("photos_controle").insert({ cle: chemin, user_id: userId, genre: "profil", statut: "attente" });
  if (eI) {
    await retirerFichiers(admin, SEAU_PJ, [chemin], userId);
    return ko("file non écrite", eI);
  }
  const anciens = ((avant ?? []) as { cle: string }[]).map((r) => r.cle).filter(cheminValide);
  if (anciens.length) {
    const { error: eS } = await admin.from("photos_controle").delete().in("cle", anciens);
    if (eS) await journaliserEchec(admin, { source: "avatar", userId, url: "/api/profile/upload-avatar", message: `Ancienne photo en attente non retirée : ${causeStable(eS)}` });
    else await retirerFichiers(admin, SEAU_PJ, anciens, userId);
  }
  return { ok: true, chemin, attendait: ((avant ?? []) as { statut: string }[]).some((r) => r.statut === "attente") };
}

/**
 * Prévient l'éditeur qu'une photo attend. UN e-mail par coureur tant que ses photos attendent, pas
 * un par photo (dix photos d'une séance = un e-mail) ; ceux des autres ne dépendent pas de lui.
 * `cles` : les photos qu'il vient d'ajouter. Sans nom ni image. Ne lève jamais.
 */
export async function prevenirPhotoAControler(admin: SupabaseClient, userId: string, cles: readonly string[]): Promise<void> {
  if (!cles.length) return;
  try {
    const file = await lirePhotosAControler(admin, { auteur: userId });
    // Rien de neuf à regarder (photo cachée à tous), ou d'autres attendaient déjà : il le sait.
    if (file.ok && (!file.photos.length || file.photos.some((p) => !p.enLigne && !cles.includes(p.cle)))) return;
    if (!file.ok) await journaliserEchec(admin, { source: "moderation", userId, url: URL_ROUTE, message: `File des photos illisible (${file.raison})` });
    const dest = emailEditeur();
    if (!dest) return;
    const lien = `${process.env.NEXT_PUBLIC_APP_URL || "https://pacevo.fr"}/admin/photos`;
    await envoyerEmail("photo-a-valider", {
      to: [dest],
      subject: "Une photo attend ta validation",
      text: `Un coureur a ajouté une photo. Elle reste cachée aux autres tant que tu ne l'as pas validée.\n\nÀ regarder : ${lien}`,
      html: `<div style="font-family:system-ui,-apple-system,sans-serif;max-width:540px;color:#18181b"><p style="font-size:15px">Un coureur a ajouté une photo. Elle reste cachée aux autres tant que tu ne l'as pas validée.</p><p style="margin-top:20px"><a href="${esc(lien)}" style="background:#059669;color:#fff;text-decoration:none;padding:12px 22px;border-radius:10px;font-weight:600;display:inline-block">Voir les photos →</a></p></div>`,
    }, { userId, url: URL_ROUTE });
  } catch (e) {
    await journaliserEchec(admin, { source: "moderation", userId, url: URL_ROUTE, message: `Éditeur non prévenu d'une photo : ${causeStable(e)}` });
  }
}
