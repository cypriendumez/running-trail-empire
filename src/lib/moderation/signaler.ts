import type { SupabaseClient } from "@supabase/supabase-js";
import { estUuid } from "@/lib/social/amisLiens";
import { athleteAccessible } from "@/lib/social/visibilite";
import { journaliserEchec, journaliserEchecUneFois } from "@/lib/journal/echecServeur";
import { emailEditeur } from "@/lib/admin/acces";
import { envoyerEmail } from "@/lib/email/envoyer";
import { esc } from "@/lib/notify/gabarit";
import { EDITEUR } from "@/lib/brand/editeur";
import { PRECISIONS_MAX, estMotif, estTypeContenu, type Motif, type TypeContenu } from "./signalementTypes";

/**
 * SIGNALER UN CONTENU — la logique de `POST /api/signalements` (30/11/2026, audit des
 * stores B1). La route ne fait que lire la session et appeler `signaler`, ce qui permet de
 * la tester sans serveur.
 *
 * Règles :
 *  · on ne signale que ce qu'on VOIT : le contenu est relu avec la session du signaleur
 *    (RLS appliquée), sauf le message, relu dans SA boîte (sa copie, `user_id` = lui), et
 *    le profil, relu par la même règle que le blocage (`athleteAccessible`) ;
 *  · on ne se signale pas soi-même ;
 *  · un même contenu signalé deux fois par la même personne ne crée qu'une ligne (et un
 *    seul e-mail) ;
 *  · AUCUNE copie du contenu n'est faite : la ligne garde le type, l'identifiant, l'auteur
 *    et le motif. /admin/signalements relit le contenu au moment de le traiter. Ni donnée
 *    de santé, ni texte d'autrui dans la table ou dans l'e-mail ;
 *  · tant que la migration 048 n'est pas passée, la table n'existe pas : la route le DIT
 *    (503, journalisé), elle ne répond jamais un faux « merci ».
 */

export type CodeSignalement = "non_authentifie" | "trop" | "invalide" | "introuvable" | "soi_meme" | "pas_encore" | "panne";
export type ReponseSignalement = { status: number; body: { ok: true; deja: boolean } | { ok: false; code: CodeSignalement; error: string } };

export type DepsSignalement = {
  /** Client de la SESSION du signaleur (RLS appliquée). */
  sb: SupabaseClient;
  /** Client service role : profils publics, journal. */
  admin: SupabaseClient;
  userId: string;
  /** Limite de débit (`autoriserPartage` dans la route). */
  autoriser: (cle: string) => Promise<boolean>;
  /** Prévient l'éditeur d'un NOUVEAU signalement. Ne lève jamais. */
  prevenir: (s: { id: string | null; type: TypeContenu; motif: Motif }) => Promise<void>;
};

/** Au plus 10 signalements par heure et par compte : assez pour un vrai problème, trop peu pour inonder. */
export const SIGNALEMENTS_PAR_HEURE = 10;

const MESSAGES: Record<CodeSignalement, string> = {
  non_authentifie: "Non authentifié",
  trop: "Trop de signalements d'un coup : réessaie dans un moment.",
  invalide: "Demande invalide",
  introuvable: "Contenu introuvable",
  soi_meme: "On ne signale pas son propre contenu",
  pas_encore: `Le signalement n'est pas encore activé. Écris-nous à ${EDITEUR.email} en attendant.`,
  panne: "Signalement momentanément impossible, réessaie dans un instant.",
};
const refus = (status: number, code: CodeSignalement): ReponseSignalement => ({ status, body: { ok: false, code, error: MESSAGES[code] } });

/** La table n'existe pas encore (migration 048 pas exécutée). */
export function tableSignalementsAbsente(e: { code?: string | null; message?: string | null } | null | undefined): boolean {
  if (!e) return false;
  return e.code === "42P01" || e.code === "PGRST205" || (/signalements/.test(e.message ?? "") && /does not exist|schema cache|introuvable/i.test(e.message ?? ""));
}

/** Le texte libre : sans caractères de contrôle, borné, `null` s'il est vide. */
export function nettoyerPrecisions(v: unknown): string | null {
  if (typeof v !== "string") return null;
  // eslint-disable-next-line no-control-regex
  const t = v.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim().slice(0, PRECISIONS_MAX);
  return t || null;
}

type Lu = { auteur: string | null } | "introuvable" | "panne";

/** L'auteur du contenu, tel que le signaleur peut le voir. */
async function auteurDe(d: DepsSignalement, type: TypeContenu, id: string): Promise<Lu> {
  const une = async (table: string, colonne: string): Promise<Lu> => {
    const { data, error } = await d.sb.from(table).select(colonne).eq("id", id).maybeSingle();
    if (error) return "panne";
    if (!data) return "introuvable";
    const v = (data as unknown as Record<string, unknown>)[colonne];
    return { auteur: typeof v === "string" && v ? v.toLowerCase() : null };
  };
  switch (type) {
    case "post": return une("activity_posts", "user_id");
    case "commentaire": return une("post_comments", "user_id");
    case "club": return une("clubs", "created_by");
    case "defi": return une("challenges", "created_by");
    case "message": {
      // SA copie d'un message REÇU d'un autre athlète (les messages du coach ne se signalent pas).
      const { data, error } = await d.sb.from("notifications").select("data").eq("id", id)
        .eq("user_id", d.userId).eq("type", "athlete_message").maybeSingle();
      if (error) return "panne";
      if (!data) return "introuvable";
      const de = (data as { data?: { from_id?: unknown } | null }).data?.from_id;
      return { auteur: estUuid(de) ? de.toLowerCase() : null };
    }
    case "profil": {
      const ok = await athleteAccessible(d.admin, id);
      if (ok === null) return "panne";
      return ok ? { auteur: id } : "introuvable";
    }
  }
}

export async function signaler(d: DepsSignalement, corps: unknown): Promise<ReponseSignalement> {
  if (!(await d.autoriser(`signaler:${d.userId}`))) return refus(429, "trop");

  const b = (corps && typeof corps === "object" ? corps : {}) as { type?: unknown; id?: unknown; motif?: unknown; precisions?: unknown };
  if (!estTypeContenu(b.type) || !estUuid(b.id) || !estMotif(b.motif)) return refus(400, "invalide");
  const type = b.type, motif = b.motif, id = b.id.toLowerCase();
  const precisions = nettoyerPrecisions(b.precisions);

  const lu = await auteurDe(d, type, id);
  if (lu === "panne") {
    await journaliserEchec(d.admin, { source: "signalement", userId: d.userId, url: "/api/signalements", message: `Contenu à signaler illisible (${type})` });
    return refus(503, "panne");
  }
  if (lu === "introuvable") return refus(404, "introuvable");
  if (lu.auteur === d.userId) return refus(400, "soi_meme");

  // Écrit avec la SESSION : la politique de 048 (le signaleur n'insère que pour lui) s'applique.
  const { data, error } = await d.sb.from("signalements").upsert(
    { signaleur: d.userId, type_contenu: type, contenu_id: id, auteur_id: lu.auteur, motif, precisions },
    { onConflict: "signaleur,type_contenu,contenu_id", ignoreDuplicates: true },
  ).select("id");
  if (error) {
    if (tableSignalementsAbsente(error)) {
      await journaliserEchecUneFois(d.admin, { source: "signalement", userId: d.userId, url: "/api/signalements", message: "Table signalements absente : migration 048 à exécuter" });
      return refus(503, "pas_encore");
    }
    await journaliserEchec(d.admin, { source: "signalement", userId: d.userId, url: "/api/signalements", message: `Signalement non enregistré (${error.code ?? "?"}) : ${error.message}` });
    return refus(500, "panne");
  }
  const lignes = (data ?? []) as { id?: string }[];
  // Déjà signalé par cette personne : rien de neuf, pas de second e-mail. On le dit.
  if (!lignes.length) return { status: 200, body: { ok: true, deja: true } };
  await d.prevenir({ id: lignes[0].id ?? null, type, motif });
  return { status: 200, body: { ok: true, deja: false } };
}

const LIBELLE_TYPE: Record<TypeContenu, string> = {
  post: "une publication", commentaire: "un commentaire", message: "un message privé",
  club: "un club", defi: "un défi", profil: "un profil",
};
const LIBELLE_MOTIF: Record<Motif, string> = {
  harcelement: "harcèlement", haine: "propos haineux", sexuel: "contenu sexuel",
  violence: "violence ou menace", spam: "spam ou arnaque", autre: "autre",
};

/**
 * Prévient l'éditeur par e-mail, pour répondre VITE (Apple 1.2 : « timely responses »).
 * L'e-mail ne porte NI le contenu NI les noms : seulement le type, le motif et le lien vers
 * /admin/signalements. Ne lève jamais ; un envoi raté est journalisé par `envoyerEmail`.
 */
export async function prevenirEditeur(admin: SupabaseClient, userId: string, s: { id: string | null; type: TypeContenu; motif: Motif }): Promise<void> {
  const dest = emailEditeur();
  if (!dest) {
    await journaliserEchec(admin, { source: "signalement", userId, url: "/api/signalements", message: "Signalement enregistré mais aucune adresse éditeur : e-mail non envoyé" });
    return;
  }
  const base = process.env.NEXT_PUBLIC_APP_URL || "https://pacevo.fr";
  const lien = `${base}/admin/signalements`;
  const quoi = `${LIBELLE_TYPE[s.type]} (motif : ${LIBELLE_MOTIF[s.motif]})`;
  await envoyerEmail("signalement", {
    to: [dest],
    subject: `🚩 Nouveau signalement : ${LIBELLE_TYPE[s.type]}`,
    text: `Un inscrit a signalé ${quoi}.\n\nÀ examiner : ${lien}`,
    html: `<div style="font-family:system-ui,-apple-system,sans-serif;max-width:540px;color:#18181b"><p style="font-size:15px">Un inscrit a signalé <b>${esc(quoi)}</b>.</p><p style="margin-top:20px"><a href="${esc(lien)}" style="background:#dc2626;color:#fff;text-decoration:none;padding:12px 22px;border-radius:10px;font-weight:600;display:inline-block">Examiner le signalement →</a></p></div>`,
  }, { userId, url: "/api/signalements", meta: { signalement: s.id } });
}
