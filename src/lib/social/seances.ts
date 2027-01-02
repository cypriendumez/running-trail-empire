// ─────────────────────────────────────────────────────────────────────────────
//  LES SÉANCES, COMME SUR STRAVA (07/12/2026, demande de Cyprien)
//
//  Constaté en base le 07/12/2026 : 0 publication, 0 bravo, 0 commentaire, 0 abonnement.
//  Il fallait publier chaque séance à la main, et le fil avait été retiré le 29/11.
//  Choix de Cyprien : chaque séance est PARTAGÉE D'OFFICE avec les abonnés acceptés
//  (réglage « Mes activités visibles par » : « moi » coupe tout), on peut en masquer une,
//  et les amis aiment, commentent et mentionnent (@Prénom) sous la séance.
//
//  ⚠️ AUCUNE TABLE NOUVELLE. Une séance n'a de ligne `activity_posts` qu'à la première
//  interaction (ou si on la masque) : les compteurs de likes et de commentaires sont tenus
//  par les déclencheurs de la migration 019 (`trg_kudos_compteur`, `trg_comments_compteur`).
//  ⚠️ Ce qui sort vers un AUTRE athlète : les colonnes publiques de la séance (jamais la FC,
//  les notes ni le ressenti), détails masqués retirés côté serveur. Le tracé et la commune
//  de départ ne partent qu'à l'athlète et à ses abonnés acceptés (`enrichirSeances`).
// ─────────────────────────────────────────────────────────────────────────────
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  appliquerDetailsMasques, COLONNES_ACTIVITE_PUBLIQUE, estComptePrive, etatDeStatut,
  lireReglages, normaliserDetails, peutVoirActivites, visibiliteDe, type EtatSuivi, type VisibiliteActivites,
} from "@/lib/social/confidentialite";
import { athletesMasques, estMasque } from "@/lib/social/visibilite";
import { bloqueEntre, bloquesPour } from "@/lib/social/blocages";
import { journaliserEchec } from "@/lib/journal/echecServeur";
import { normLang, type Lang } from "@/lib/i18n/base";

export type Visibilite = "public" | "followers" | "private";

/**
 * Une ligne `activity_posts` SANS texte ni photo : le social d'une séance partagée d'office,
 * pas une publication. Le fil du Club, les profils et `/api/social/interact` l'ignorent.
 */
export const estLigneDeSeance = (p: { body?: unknown; photo_urls?: unknown }): boolean =>
  String(p.body ?? "").trim() === "" && !(Array.isArray(p.photo_urls) && p.photo_urls.length > 0);

/** La visibilité de la ligne `activity_posts` créée pour une séance, d'après le réglage. */
export const visibilitePostDe = (r: VisibiliteActivites): Visibilite =>
  r === "tous" ? "public" : r === "abonnes" ? "followers" : "private";

/**
 * Un athlète voit-il la séance d'un autre ? La règle des activités du profil
 * (`peutVoirActivites`), plus : un blocage, un athlète masqué ou inscrit à moitié, et la
 * séance masquée par son auteur (ligne `activity_posts` en « private »).
 */
export function peutVoirSeance(o: {
  soiMeme: boolean; prive: boolean; etat: EtatSuivi; reglage: VisibiliteActivites;
  bloque: boolean; athleteVisible: boolean; seanceMasquee: boolean;
}): boolean {
  if (o.soiMeme) return true;
  if (o.bloque || !o.athleteVisible || o.seanceMasquee) return false;
  return peutVoirActivites(o);
}

// ── @MENTIONS ────────────────────────────────────────────────────────────────
/**
 * Les personnes mentionnées dans un texte, parmi `reseau` (les gens liés à l'auteur). Le nom
 * se lit APRÈS « @ », sans tenir compte des majuscules ni des accents, et le plus long
 * l'emporte (« @Marie Claire » n'est pas « @Marie »). Personne d'autre ne peut être
 * mentionné : un nom inventé ne notifie personne.
 */
export function extraireMentions(texte: string, reseau: readonly { id: string; nom: string }[]): string[] {
  const plat = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const t = plat(texte);
  const candidats = reseau
    .map((p) => ({ id: p.id, nom: plat(p.nom.trim()) }))
    .filter((p) => p.nom.length >= 2)
    .sort((a, b) => b.nom.length - a.nom.length);
  const trouves: string[] = [];
  const pris: [number, number][] = [];
  for (let i = t.indexOf("@"); i !== -1; i = t.indexOf("@", i + 1)) {
    if (pris.some(([a, b]) => i >= a && i < b)) continue;
    // « courriel@marie.fr » n'est pas une mention : l'@ ouvre un mot.
    if (i > 0 && /[\p{L}\p{N}]/u.test(t[i - 1])) continue;
    for (const c of candidats) {
      const fin = i + 1 + c.nom.length;
      if (t.slice(i + 1, fin) !== c.nom) continue;
      // Le nom s'arrête là : « @Paul » ne mentionne pas « Paula ».
      if (fin < t.length && /[\p{L}\p{N}]/u.test(t[fin])) continue;
      pris.push([i, fin]);
      if (!trouves.includes(c.id)) trouves.push(c.id);
      break;
    }
  }
  return trouves;
}

// ── LECTURES ─────────────────────────────────────────────────────────────────
export type Aimeur = { id: string; nom: string; avatar: string | null };
export type SocialSeance = {
  postId: string | null; kudos: number; commentaires: number; aime: boolean;
  /** Les trois derniers à avoir aimé (avatars et « Aimé par … »), ni moi ni un bloqué. */
  aimeurs: Aimeur[];
  /** Combien d'AUTRES l'ont aimée, bloqués exclus : ce que dit « Aimé par A et n autres ». */
  nbAimeurs: number;
  masquee: boolean;
};
export const SOCIAL_VIDE: SocialSeance = { postId: null, kudos: 0, commentaires: 0, aime: false, aimeurs: [], nbAimeurs: 0, masquee: false };

/** Nom et avatar d'athlètes, en une lecture (colonnes publiques seulement). */
export async function fichesDe(admin: SupabaseClient, ids: readonly string[]): Promise<Map<string, Aimeur> | null> {
  if (!ids.length) return new Map();
  const { data, error } = await admin.from("athletes_publics").select("id, full_name, avatar_url").in("id", [...new Set(ids)]);
  if (error) return null;
  return new Map((data ?? []).map((p) => {
    const r = p as { id: string; full_name: string | null; avatar_url: string | null };
    return [String(r.id), { id: String(r.id), nom: r.full_name?.trim() || "Athlète", avatar: r.avatar_url ?? null }];
  }));
}

/**
 * Le social de chaque séance (likes, commentaires, aimée par moi, aimeurs visibles) ;
 * `null` si une lecture échoue (jamais « 0 like » pour une panne).
 */
export async function socialDesSeances(admin: SupabaseClient, moi: string, workoutIds: readonly string[]): Promise<Map<string, SocialSeance> | null> {
  const out = new Map<string, SocialSeance>();
  if (!workoutIds.length) return out;
  const { data: posts, error } = await admin.from("activity_posts")
    .select("id, workout_id, visibility, kudos_count, comments_count").in("workout_id", [...workoutIds]);
  if (error) return null;
  const parPost = new Map<string, string>();
  for (const p of (posts ?? []) as { id: string; workout_id: string; visibility: string; kudos_count: number | null; comments_count: number | null }[]) {
    parPost.set(String(p.id), String(p.workout_id));
    out.set(String(p.workout_id), {
      postId: String(p.id), kudos: Math.max(0, p.kudos_count ?? 0), commentaires: Math.max(0, p.comments_count ?? 0),
      aime: false, aimeurs: [], nbAimeurs: 0, masquee: p.visibility === "private",
    });
  }
  if (!parPost.size) return out;
  const [{ data: kudos, error: eK }, bloques] = await Promise.all([
    admin.from("post_kudos").select("post_id, user_id, created_at").in("post_id", [...parPost.keys()]).order("created_at", { ascending: false }),
    bloquesPour(admin, moi),
  ]);
  if (eK || bloques === null) return null;
  const parSeance = new Map<string, string[]>();
  for (const k of (kudos ?? []) as { post_id: string; user_id: string }[]) {
    const w = parPost.get(String(k.post_id));
    if (!w) continue;
    if (String(k.user_id) === moi) out.get(w)!.aime = true;
    // Un athlète bloqué (dans un sens ou l'autre) ne s'affiche pas parmi les aimeurs.
    else if (!bloques.has(String(k.user_id))) parSeance.set(w, [...(parSeance.get(w) ?? []), String(k.user_id)]);
  }
  const fiches = await fichesDe(admin, [...parSeance.values()].flat());
  if (fiches === null) return null;
  for (const [w, ids] of parSeance) {
    out.get(w)!.aimeurs = ids.slice(0, 3).map((id) => fiches.get(id)).filter((f): f is Aimeur => !!f);
    out.get(w)!.nbAimeurs = ids.length;
  }
  return out;
}

export type SeanceAmi = {
  workout: { id: string; title: string | null; type: string | null; sport: string | null; date: string; distance_km: number | null; duration_seconds: number | null; elevation_gain_m: number | null; sans_allure?: true };
  auteur: Aimeur;
  social: SocialSeance;
};

/**
 * Le fil « Amis » : les séances des athlètes que je suis (suivi ACCEPTÉ), de la plus récente
 * à la plus ancienne, filtrées par `peutVoirSeance`. `null` = panne (on le dit à l'écran).
 * `reste` : il y a des séances au-delà de cette page.
 */
export async function lireFilAmis(admin: SupabaseClient, moi: string, page: number, parPage: number): Promise<{ seances: SeanceAmi[]; reste: boolean; suivis: number } | null> {
  const { data: suivis, error } = await admin.from("follows").select("following_id").eq("follower_id", moi).eq("status", "accepted");
  if (error) return null;
  const ids = [...new Set((suivis ?? []).map((f) => String((f as { following_id: string }).following_id)))].filter((id) => id !== moi);
  if (!ids.length) return { seances: [], reste: false, suivis: 0 };

  const [bloques, masques, reglages, fiches, { data: inscrits, error: eI }] = await Promise.all([
    bloquesPour(admin, moi), athletesMasques(admin, ids), lireReglages(admin, ids), fichesDe(admin, ids),
    admin.from("athletes_publics").select("id, onboarding_completed").in("id", ids),
  ]);
  // Masqués ou accords illisibles (`*`) : une panne, pas un fil vide.
  if (bloques === null || reglages === null || fiches === null || eI || masques.has("*")) return null;
  const finis = new Set((inscrits ?? []).filter((r) => (r as { onboarding_completed?: boolean | null }).onboarding_completed === true).map((r) => String((r as { id: string }).id)));
  // Suivi accepté : un compte privé me montre ses séances, sauf « moi seul ».
  const visibles = ids.filter((id) => peutVoirSeance({
    soiMeme: false, prive: false, etat: "suivi", reglage: visibiliteDe(reglages.get(id)),
    bloque: bloques.has(id), athleteVisible: finis.has(id) && !estMasque(masques, id), seanceMasquee: false,
  }));
  if (!visibles.length) return { seances: [], reste: false, suivis: ids.length };

  // ⚠️ Les séances masquées sont écartées AVANT la page (relecture du 07/12/2026) : retirées
  // après lecture, la page suivante, qui repart de p × taille, réaffichait des séances.
  const { data: masqueesL, error: eM } = await admin.from("activity_posts").select("workout_id")
    .in("user_id", visibles).eq("visibility", "private");
  if (eM) return null;
  const masquees = (masqueesL ?? []).map((r) => String((r as { workout_id: string | null }).workout_id ?? "")).filter((id) => /^[\w-]{1,64}$/.test(id)); // rien qui casse la liste « (a,b) »
  const debut = page * parPage;
  let requete = admin.from("workouts")
    .select(`user_id, ${COLONNES_ACTIVITE_PUBLIQUE}`).in("user_id", visibles);
  if (masquees.length) requete = requete.not("id", "in", `(${masquees.join(",")})`);
  // Une ligne de plus que la page : elle dit s'il en reste.
  const { data: lignes, error: eW } = await requete.order("date", { ascending: false }).order("id").range(debut, debut + parPage);
  if (eW) return null;
  const brutes = (lignes ?? []) as unknown as (SeanceAmi["workout"] & { user_id: string })[];
  const social = await socialDesSeances(admin, moi, brutes.map((w) => String(w.id)));
  if (social === null) return null;
  const gardees = brutes.filter((w) => !social.get(String(w.id))?.masquee);
  return {
    seances: gardees.slice(0, parPage).map((w) => {
      const masquesDe = normaliserDetails(reglages.get(String(w.user_id))?.detailsMasques);
      const { user_id, ...seance } = w;
      return {
        workout: appliquerDetailsMasques({ ...seance, id: String(seance.id) }, masquesDe),
        auteur: fiches.get(String(user_id)) ?? { id: String(user_id), nom: "Athlète", avatar: null },
        social: social.get(String(w.id)) ?? SOCIAL_VIDE,
      };
    }),
    reste: brutes.length > parPage,
    suivis: ids.length,
  };
}

/**
 * Une seule séance, ouverte depuis une notification (« Léa a aimé ta séance »). Mêmes règles
 * que le fil : `accesSeance` d'abord, colonnes publiques seulement, détails masqués par
 * l'auteur retirés. `"introuvable"` = invisible ou inexistante (on ne dit pas laquelle) ;
 * `null` = panne.
 */
export async function lireSeanceVisible(admin: SupabaseClient, lecteur: string, workoutId: string): Promise<(SeanceAmi & { mien: boolean; suit: boolean }) | "introuvable" | null> {
  const acces = await accesSeance(admin, lecteur, workoutId);
  if (!acces.ok) return acces.statut === 404 ? "introuvable" : null;
  const [{ data: w, error: eW }, reglages, fiches, social] = await Promise.all([
    admin.from("workouts").select(COLONNES_ACTIVITE_PUBLIQUE).eq("id", workoutId).maybeSingle(),
    lireReglages(admin, [acces.auteur]), fichesDe(admin, [acces.auteur]), socialDesSeances(admin, lecteur, [workoutId]),
  ]);
  if (eW || reglages === null || fiches === null || social === null) return null;
  if (!w) return "introuvable";
  const seance = { ...(w as unknown as SeanceAmi["workout"]), id: String((w as { id: string }).id) };
  return {
    // Ma propre séance : rien à me cacher. Celle d'un autre : ses détails masqués restent au serveur.
    workout: acces.soiMeme ? seance : appliquerDetailsMasques(seance, normaliserDetails(reglages.get(acces.auteur)?.detailsMasques)),
    auteur: fiches.get(acces.auteur) ?? { id: acces.auteur, nom: "Athlète", avatar: null },
    social: social.get(workoutId) ?? SOCIAL_VIDE,
    mien: acces.soiMeme,
    // Le lecteur suit l'auteur (suivi accepté) : il voit la carte (choix de Cyprien, 07/12/2026).
    suit: acces.suit,
  };
}

// ── ACCÈS À UNE SÉANCE ───────────────────────────────────────────────────────
export type AccesSeance =
  | { ok: true; auteur: string; soiMeme: boolean; suit: boolean; estSuivi: boolean; prive: boolean; reglage: VisibiliteActivites; post: { id: string; visibility: Visibilite; vide: boolean } | null }
  | { ok: false; statut: 404 | 503 };

/** Le lecteur peut-il voir (donc aimer, commenter) la séance `workoutId` ? Toute panne = 503. */
export async function accesSeance(admin: SupabaseClient, lecteur: string, workoutId: string): Promise<AccesSeance> {
  const [{ data: w, error: eW }, { data: p, error: eP }] = await Promise.all([
    admin.from("workouts").select("id, user_id").eq("id", workoutId).maybeSingle(),
    admin.from("activity_posts").select("id, visibility, body, photo_urls").eq("workout_id", workoutId).maybeSingle(),
  ]);
  if (eW || eP) return { ok: false, statut: 503 };
  if (!w) return { ok: false, statut: 404 };
  const auteur = String((w as { user_id: string }).user_id);
  const post = p ? {
    id: String((p as { id: string }).id), visibility: (p as { visibility: Visibilite }).visibility,
    // Ligne « vide » = le social de la séance ; sinon c'est une publication écrite du Club,
    // dont la visibilité choisie par l'auteur s'applique EN PLUS du réglage.
    vide: estLigneDeSeance(p as { body?: unknown; photo_urls?: unknown }),
  } : null;
  if (auteur === lecteur) return { ok: true, auteur, soiMeme: true, suit: false, estSuivi: false, prive: false, reglage: "tous", post };

  const [{ data: aller, error: eA }, { data: retour, error: eR }, prive, reglages, bloque, { data: fiche, error: eF }, masques] = await Promise.all([
    admin.from("follows").select("status").eq("follower_id", lecteur).eq("following_id", auteur).maybeSingle(),
    admin.from("follows").select("status").eq("follower_id", auteur).eq("following_id", lecteur).maybeSingle(),
    estComptePrive(admin, auteur),
    lireReglages(admin, [auteur]),
    bloqueEntre(admin, auteur, lecteur),
    admin.from("athletes_publics").select("onboarding_completed").eq("id", auteur).maybeSingle(),
    athletesMasques(admin, [auteur]),
  ]);
  if (eA || eR || eF || prive === null || reglages === null || bloque === null || masques.has("*")) return { ok: false, statut: 503 };
  const etat = etatDeStatut((aller as { status?: string } | null)?.status);
  const reglage = visibiliteDe(reglages.get(auteur));
  const voit = peutVoirSeance({
    soiMeme: false, prive, etat, reglage, bloque,
    athleteVisible: (fiche as { onboarding_completed?: boolean | null } | null)?.onboarding_completed === true && !estMasque(masques, auteur),
    seanceMasquee: post?.visibility === "private",
  });
  // Publication écrite « abonnés » : comme dans le Club (`canSee`), il faut suivre l'auteur
  // (relecture du 07/12/2026 : sinon un non-abonné lisait et aimait par cette route).
  const reserveeAuxAbonnes = !!post && !post.vide && post.visibility === "followers" && etat !== "suivi";
  // Invisible = introuvable : un refus distinct trahirait l'existence de la séance.
  if (!voit || reserveeAuxAbonnes) return { ok: false, statut: 404 };
  return {
    ok: true, auteur, soiMeme: false, prive, reglage, post,
    suit: etat === "suivi", estSuivi: (retour as { status?: string } | null)?.status === "accepted",
  };
}

/**
 * La ligne `activity_posts` d'une séance, créée à la première interaction. Deux likes
 * simultanés : l'index unique `activity_posts_workout_unique` refuse le second insert, on
 * relit alors la ligne créée par l'autre. `null` = panne.
 */
export async function assurerPost(admin: SupabaseClient, workoutId: string, auteur: string, visibility: Visibilite): Promise<string | null> {
  const lire = async () => {
    const { data, error } = await admin.from("activity_posts").select("id").eq("workout_id", workoutId).maybeSingle();
    return error ? null : data ? String((data as { id: string }).id) : "";
  };
  const deja = await lire();
  if (deja === null) return null;
  if (deja) return deja;
  const { data, error } = await admin.from("activity_posts")
    .insert({ user_id: auteur, workout_id: workoutId, visibility, body: null, photo_urls: [] }).select("id").single();
  if (!error && data) return String((data as { id: string }).id);
  const relu = await lire();
  return relu || null;
}

// ── NOTIFICATIONS ────────────────────────────────────────────────────────────
export type GenreSocial = "aime" | "commente" | "mentionne";
const TITRES: Record<Lang, Record<GenreSocial, (nom: string) => string>> = {
  fr: { aime: (n) => `${n} a aimé ta séance`, commente: (n) => `${n} a commenté ta séance`, mentionne: (n) => `${n} t'a mentionné` },
  en: { aime: (n) => `${n} liked your session`, commente: (n) => `${n} commented on your session`, mentionne: (n) => `${n} mentioned you` },
  de: { aime: (n) => `${n} gefällt deine Einheit`, commente: (n) => `${n} hat deine Einheit kommentiert`, mentionne: (n) => `${n} hat dich erwähnt` },
  es: { aime: (n) => `A ${n} le gustó tu sesión`, commente: (n) => `${n} comentó tu sesión`, mentionne: (n) => `${n} te mencionó` },
  pt: { aime: (n) => `${n} gostou do teu treino`, commente: (n) => `${n} comentou o teu treino`, mentionne: (n) => `${n} mencionou-te` },
};
export const titreSocial = (lang: Lang, genre: GenreSocial, nom: string): string => TITRES[lang][genre](nom);

/**
 * Prévient `destinataires` (jamais l'auteur de l'action), dans la langue de chacun. Un échec
 * n'annule pas le like ou le commentaire, déjà enregistré : il est journalisé.
 */
export async function notifierSocial(admin: SupabaseClient, o: {
  destinataires: readonly string[]; de: string; genre: GenreSocial; workoutId: string; extrait?: string | null;
}): Promise<void> {
  const cibles = [...new Set(o.destinataires)].filter((id) => id !== o.de);
  if (!cibles.length) return;
  const [fiches, { data: langues, error: eL }] = await Promise.all([
    fichesDe(admin, [o.de]),
    admin.from("profiles").select("id, preferred_language").in("id", cibles),
  ]);
  const nom = fiches?.get(o.de)?.nom ?? "Athlète";
  const langDe = new Map((langues ?? []).map((r) => [String((r as { id: string }).id), normLang((r as { preferred_language?: string | null }).preferred_language)]));
  const { error } = await admin.from("notifications").insert(cibles.map((id) => ({
    user_id: id, type: "social",
    title: titreSocial(eL ? "fr" : langDe.get(id) ?? "fr", o.genre, nom),
    body: o.extrait ? o.extrait.slice(0, 140) : null,
    data: { genre: o.genre, de: o.de, workout_id: o.workoutId },
  })));
  if (error) await journaliserEchec(admin, { source: "social", message: `notification ${o.genre}: ${error.message}`, url: "/api/social/seance" });
}
