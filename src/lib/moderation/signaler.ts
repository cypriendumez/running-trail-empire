import type { SupabaseClient } from "@supabase/supabase-js";
import { estUuid } from "@/lib/social/amisLiens";
import { athleteAccessible } from "@/lib/social/visibilite";
import { journaliserEchec, journaliserEchecUneFois } from "@/lib/journal/echecServeur";
import { emailEditeur } from "@/lib/admin/acces";
import { envoyerEmail } from "@/lib/email/envoyer";
import { esc } from "@/lib/notify/gabarit";
import { EDITEUR } from "@/lib/brand/editeur";
import { accesSeance, type AccesSeance } from "@/lib/social/seances";
import { PRECISIONS_MAX, TYPES_CONTENU_048, estMotif, estTypeContenu, type Motif, type TypeContenu } from "./signalementTypes";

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
 *
 * 17/12/2026 (audit Apple 1.2) : + la séance, la photo de séance et l'avis publié. Ces trois-là,
 * et le commentaire sous une séance, ne se relisent PAS avec la session : la RLS de `workouts`,
 * de `seance_photos` et de `post_comments` ne suit pas les règles du fil (blocage, compte privé,
 * réglage de visibilité), que seul le serveur applique (`accesSeance`). On les relit donc avec
 * le client admin, APRÈS avoir vérifié que le signaleur voit la séance — invisible = introuvable.
 * Tant que la migration 059 n'est pas passée, la base refuse ces trois types : le signalement
 * est rangé sous le PROFIL de l'auteur (type déjà accepté, contenu nommé dans les précisions),
 * et l'absence de la migration est journalisée. Le signaleur n'y perd rien, l'éditeur non plus.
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
  /** Le signaleur voit-il cette séance ? Par défaut `accesSeance` (les règles du fil). */
  acces?: (workoutId: string) => Promise<AccesSeance>;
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

/** La contrainte de 048 refuse le type (migration 059 pas exécutée). */
export function typeRefuseParLaBase(e: { code?: string | null; message?: string | null } | null | undefined): boolean {
  return !!e && e.code === "23514" && /signalements_type_valide/.test(e.message ?? "");
}

/** Le texte libre : sans caractères de contrôle, borné, `null` s'il est vide. */
export function nettoyerPrecisions(v: unknown): string | null {
  if (typeof v !== "string") return null;
  // eslint-disable-next-line no-control-regex
  const t = v.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim()
    // Un « [ » en tête est réservé au repli d'avant 059 (« [photo <id>] ») : le signaleur ne doit
    // pas pouvoir faire viser à l'éditeur un autre contenu que celui qu'il signale.
    .replace(/^\[+/, "(").slice(0, PRECISIONS_MAX);
  return t || null;
}

type Lu = { auteur: string | null } | "introuvable" | "panne";

/** Table pas encore créée (photos de séance avant 054) : rien à signaler, pas une panne. */
const absente = (e: { code?: string | null } | null) => e?.code === "42P01" || e?.code === "PGRST205" || e?.code === "42703";

/** L'auteur du contenu, tel que le signaleur peut le voir. */
async function auteurDe(d: DepsSignalement, type: TypeContenu, id: string): Promise<Lu> {
  const une = async (table: string, colonne: string): Promise<Lu> => {
    const { data, error } = await d.sb.from(table).select(colonne).eq("id", id).maybeSingle();
    if (error) return "panne";
    if (!data) return "introuvable";
    const v = (data as unknown as Record<string, unknown>)[colonne];
    return { auteur: typeof v === "string" && v ? v.toLowerCase() : null };
  };
  const voitSeance = async (workoutId: string): Promise<"oui" | "introuvable" | "panne"> => {
    const a = await (d.acces ?? ((w: string) => accesSeance(d.admin, d.userId, w)))(workoutId);
    return a.ok ? "oui" : a.statut === 404 ? "introuvable" : "panne";
  };
  switch (type) {
    case "post": return une("activity_posts", "user_id");
    case "commentaire": {
      // Sous une SÉANCE, la RLS de `post_comments` ne dit pas qui voit quoi : relu par le
      // serveur, après `accesSeance`. Sous une publication du Club : la session, comme avant.
      const { data: c, error: eC } = await d.admin.from("post_comments").select("user_id, post_id").eq("id", id).maybeSingle();
      if (eC) return "panne";
      if (!c) return "introuvable";
      const { data: p, error: eP } = await d.admin.from("activity_posts").select("workout_id").eq("id", String((c as { post_id: string }).post_id)).maybeSingle();
      if (eP) return "panne";
      const workoutId = (p as { workout_id?: string | null } | null)?.workout_id;
      if (!workoutId) return une("post_comments", "user_id");
      const v = await voitSeance(String(workoutId));
      if (v !== "oui") return v;
      const auteur = (c as { user_id?: unknown }).user_id;
      return { auteur: typeof auteur === "string" && auteur ? auteur.toLowerCase() : null };
    }
    case "seance": {
      const a = await (d.acces ?? ((w: string) => accesSeance(d.admin, d.userId, w)))(id);
      if (!a.ok) return a.statut === 404 ? "introuvable" : "panne";
      return { auteur: a.auteur.toLowerCase() };
    }
    case "photo": {
      const { data, error } = await d.admin.from("seance_photos").select("workout_id, user_id").eq("id", id).maybeSingle();
      if (error) return absente(error) ? "introuvable" : "panne";
      if (!data) return "introuvable";
      const v = await voitSeance(String((data as { workout_id: string }).workout_id));
      if (v !== "oui") return v;
      const auteur = (data as { user_id?: unknown }).user_id;
      return { auteur: typeof auteur === "string" && auteur ? auteur.toLowerCase() : null };
    }
    case "avis": {
      // Un avis PUBLIÉ sur /avis (page publique) : la ligne appartient à son auteur.
      // (Lu ici sans `lib/avis/store` : il importe la liste des grossièretés, et ce module est
      // atteint, par ses types, depuis un écran client — tests/chiffres.test.ts.)
      const { data, error } = await d.admin.from("notifications").select("user_id, data").eq("id", id).eq("type", "avis").maybeSingle();
      if (error) return "panne";
      const avis = (data as { data?: { publie?: unknown; texte?: unknown } | null } | null)?.data;
      if (avis?.publie !== true || typeof avis.texte !== "string" || !avis.texte.trim()) return "introuvable";
      const auteur = (data as { user_id?: unknown }).user_id;
      return { auteur: typeof auteur === "string" && auteur ? auteur.toLowerCase() : null };
    }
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
      const ok = await athleteAccessible(d.admin, id, undefined, { memeSansAccord: true });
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
  const ecrire = (ligne: { type_contenu: TypeContenu; contenu_id: string; precisions: string | null }) => d.sb.from("signalements").upsert(
    { signaleur: d.userId, auteur_id: lu.auteur, motif, ...ligne },
    { onConflict: "signaleur,type_contenu,contenu_id", ignoreDuplicates: true },
  ).select("id");
  let { data, error } = await ecrire({ type_contenu: type, contenu_id: id, precisions });
  // Migration 059 pas encore passée : la base refuse séance, photo et avis. Le signalement
  // n'est pas perdu : il va sous le PROFIL de l'auteur, le contenu nommé dans les précisions.
  if (error && typeRefuseParLaBase(error) && !(TYPES_CONTENU_048 as readonly string[]).includes(type) && lu.auteur) {
    await journaliserEchecUneFois(d.admin, { source: "signalement", userId: d.userId, url: "/api/signalements", message: "Type de signalement refusé par la base : migration 059 à exécuter" });
    const repli = `[${type} ${id}]${precisions ? ` ${precisions}` : ""}`.slice(0, PRECISIONS_MAX);
    ({ data, error } = await ecrire({ type_contenu: "profil", contenu_id: lu.auteur, precisions: repli }));
  }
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
  seance: "une séance", photo: "une photo de séance", avis: "un avis publié",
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
    subject: `Nouveau signalement : ${LIBELLE_TYPE[s.type]}`,
    text: `Un inscrit a signalé ${quoi}.\n\nÀ examiner : ${lien}`,
    html: `<div style="font-family:system-ui,-apple-system,sans-serif;max-width:540px;color:#18181b"><p style="font-size:15px">Un inscrit a signalé <b>${esc(quoi)}</b>.</p><p style="margin-top:20px"><a href="${esc(lien)}" style="background:#dc2626;color:#fff;text-decoration:none;padding:12px 22px;border-radius:10px;font-weight:600;display:inline-block">Examiner le signalement →</a></p></div>`,
  }, { userId, url: "/api/signalements", meta: { signalement: s.id } });
}
