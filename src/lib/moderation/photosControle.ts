import type { SupabaseClient } from "@supabase/supabase-js";
import { urlPiece } from "@/lib/messages/piecesJointes";

/**
 * UNE PHOTO N'EST VISIBLE DES AUTRES QU'APRÈS VALIDATION (02/01/2027, règle Apple 1.2).
 *
 * La SEULE règle, lue par tout ce qui montre ou sert une photo à quelqu'un d'autre que son
 * auteur : pas de décision enregistrée = pas visible. La table `photos_controle` (migration
 * 068) ne garde que les décisions, donc un oubli d'écriture cache une photo, il ne la montre
 * jamais. Module léger : atteint depuis des écrans du coureur.
 */
export type StatutPhoto = "attente" | "validee" | "refusee";
const STATUTS: readonly string[] = ["attente", "validee", "refusee"];
/** Une adresse de requête trop longue est refusée : on demande par paquets. */
const PAQUET = 50;

/** La migration 068 n'est pas passée : aucune décision n'existe, donc rien n'est validé. */
export const tableControleAbsente = (e: { code?: string } | null | undefined): boolean =>
  e?.code === "42P01" || e?.code === "PGRST205";

/**
 * Les décisions connues parmi `cles`. Une clé absente du résultat est en attente.
 * `null` = base illisible : l'appelant ne montre rien aux autres.
 */
export async function decisionsPhotos(client: SupabaseClient, cles: readonly string[]): Promise<Map<string, StatutPhoto> | null> {
  const out = new Map<string, StatutPhoto>();
  const uniques = [...new Set(cles)];
  for (let i = 0; i < uniques.length; i += PAQUET) {
    const { data, error } = await client.from("photos_controle").select("cle, statut").in("cle", uniques.slice(i, i + PAQUET));
    if (tableControleAbsente(error)) return new Map();
    if (error) return null;
    for (const r of (data ?? []) as { cle: string; statut: string }[]) {
      if (STATUTS.includes(r.statut)) out.set(String(r.cle), r.statut as StatutPhoto);
    }
  }
  return out;
}

/** Cette photo est-elle visible d'un autre que son auteur ? `null` = on ne sait pas (refuser). */
export async function photoValidee(client: SupabaseClient, cle: string): Promise<boolean | null> {
  const d = await decisionsPhotos(client, [cle]);
  return d === null ? null : d.get(cle) === "validee";
}

/**
 * Ce fichier est-il une photo de séance, du Club ou de profil PAS validée ? `null` = illisible.
 * ⚠️ Pour la porte des messages : chacun peut écrire dans sa propre boîte (politique de 001) ou
 * envoyer l'adresse d'une photo lue dans une publication. L'avoir « reçue » ne la valide pas.
 * Une image envoyée seulement par message n'est pas concernée.
 */
export async function photoRetenue(admin: SupabaseClient, chemin: string): Promise<boolean | null> {
  const auteur = chemin.split("/")[0];
  const [ligne, seance, club] = await Promise.all([
    admin.from("photos_controle").select("statut").eq("cle", chemin).maybeSingle(),
    admin.from("seance_photos").select("id").eq("chemin", chemin).limit(1),
    admin.from("activity_posts").select("id").eq("user_id", auteur).contains("photo_urls", [urlPiece(chemin)]).limit(1),
  ]);
  if ((ligne.error && !tableControleAbsente(ligne.error)) || seance.error || club.error) return null;
  const statut = (ligne.data as { statut?: string } | null)?.statut;
  if (statut) return statut !== "validee";
  return (seance.data ?? []).length > 0 || (club.data ?? []).length > 0;
}

/** Ce qu'on dit à l'AUTEUR de sa photo : rien quand elle est validée. */
export const statutPourAuteur = (d: ReadonlyMap<string, StatutPhoto>, cle: string): "attente" | "refusee" | undefined => {
  const s = d.get(cle) ?? "attente";
  return s === "validee" ? undefined : s;
};

export type PhotoProfilEnCours = { chemin: string; statut: "attente" | "refusee" };
/** La photo de profil que ce coureur a déposée et qui n'est pas en ligne. `undefined` = illisible. */
export async function photoProfilEnCours(client: SupabaseClient, userId: string): Promise<PhotoProfilEnCours | null | undefined> {
  const { data, error } = await client.from("photos_controle").select("cle, statut")
    .eq("user_id", userId).eq("genre", "profil").in("statut", ["attente", "refusee"])
    .order("created_at", { ascending: false }).limit(5);
  if (tableControleAbsente(error)) return null;
  if (error) return undefined;
  // Une adresse publique retirée (`http…`) n'est plus un fichier qu'on puisse montrer.
  const r = ((data ?? []) as { cle: string; statut: "attente" | "refusee" }[]).find((x) => !x.cle.startsWith("http"));
  return r ? { chemin: r.cle, statut: r.statut } : null;
}
