import type { SupabaseClient } from "@supabase/supabase-js";
import { cheminProfil } from "@/lib/social/amisLiens";
import { urlPhotoSeance } from "@/lib/social/seanceRiche";
import { tableSignalementsAbsente } from "./signaler";
import type { Motif, TypeContenu } from "./signalementTypes";
import { tableSignalementsIaAbsente } from "./signalementIa";
import type { FonctionIa, MotifIa } from "./signalementIaTypes";

/**
 * LA FILE DES SIGNALEMENTS pour /admin/signalements (30/11/2026). Client service role
 * UNIQUEMENT (la RLS ne montre à chacun que les siens).
 *
 * La table ne garde aucune copie du contenu : on le RELIT ici, au moment de traiter. Un
 * contenu supprimé depuis s'affiche « supprimé », une lecture en panne « illisible » —
 * jamais l'un pour l'autre.
 */
export type SignalementVu = {
  id: string; type: TypeContenu; contenuId: string; motif: Motif; precisions: string | null;
  statut: "nouveau" | "traite"; createdAt: string; traiteAt: string | null;
  signaleur: { id: string; nom: string | null };
  auteur: { id: string; nom: string | null } | null;
  /** Le texte du contenu, relu maintenant. `null` + `etatContenu` disent pourquoi il manque. */
  apercu: string | null;
  etatContenu: "present" | "supprime" | "illisible";
  /** Où le voir dans l'application (profil de l'auteur), si on le sait. */
  lien: string | null;
};

export type FileSignalements = { ok: true; lignes: SignalementVu[] } | { ok: false; raison: "absente" | "panne" };

type Ligne = {
  id: string; signaleur: string; type_contenu: TypeContenu; contenu_id: string; auteur_id: string | null;
  motif: Motif; precisions: string | null; statut: "nouveau" | "traite"; created_at: string; traite_at: string | null;
};

const coupe = (s: unknown, n = 600) => (typeof s === "string" && s.trim() ? s.trim().slice(0, n) : null);

/** Relit les contenus d'un type : `Map<id, texte>`, ou `null` si la lecture échoue. */
async function contenus(admin: SupabaseClient, type: TypeContenu, ids: string[]): Promise<Map<string, string | null> | null> {
  const out = new Map<string, string | null>();
  if (!ids.length) return out;
  const lire = async (table: string, colonnes: string, texte: (r: Record<string, unknown>) => string | null) => {
    const { data, error } = await admin.from(table).select(colonnes).in("id", ids);
    if (error) return null;
    for (const r of (data ?? []) as unknown as Record<string, unknown>[]) out.set(String(r.id), texte(r));
    return out;
  };
  switch (type) {
    case "post": return lire("activity_posts", "id, body", (r) => coupe(r.body));
    case "commentaire": return lire("post_comments", "id, body", (r) => coupe(r.body));
    case "message": return lire("notifications", "id, data", (r) => coupe((r.data as { body?: unknown } | null)?.body));
    case "club": return lire("clubs", "id, name, description", (r) => [coupe(r.name, 80), coupe(r.description)].filter(Boolean).join(" — ") || null);
    case "defi": return lire("challenges", "id, name, description", (r) => [coupe(r.name, 80), coupe(r.description)].filter(Boolean).join(" — ") || null);
    case "seance": return lire("workouts", "id, title, title_custom, description", (r) => [coupe(r.title_custom ?? r.title, 80), coupe(r.description)].filter(Boolean).join(" — ") || null);
    // La photo s'ouvre par sa route, qui la sert à l'éditeur (`/api/seance/photo`).
    case "photo": return lire("seance_photos", "id, workout_id", (r) => `photo : ${urlPhotoSeance(String(r.id))}`);
    // Sans `lib/avis/store` (liste des grossièretés) : ce module est atteint depuis un écran client.
    case "avis": return lire("notifications", "id, data", (r) => { const a = r.data as { note?: unknown; texte?: unknown; publie?: unknown } | null; const t = coupe(a?.texte); return t ? `${typeof a?.note === "number" ? a.note : "?"}/5 — ${t}${a?.publie === true ? "" : " (dépublié)"}` : null; });
    case "profil": return lire("profiles", "id, full_name, avatar_url", (r) => [coupe(r.full_name, 80), typeof r.avatar_url === "string" && r.avatar_url ? `photo : ${r.avatar_url}` : null].filter(Boolean).join(" · ") || null);
  }
}

export async function lireSignalements(admin: SupabaseClient, limite = 200): Promise<FileSignalements> {
  const { data, error } = await admin.from("signalements")
    .select("id, signaleur, type_contenu, contenu_id, auteur_id, motif, precisions, statut, created_at, traite_at")
    .order("created_at", { ascending: false }).limit(limite);
  if (error) return { ok: false, raison: tableSignalementsAbsente(error) ? "absente" : "panne" };
  const lignes = (data ?? []) as Ligne[];
  if (!lignes.length) return { ok: true, lignes: [] };

  const types = [...new Set(lignes.map((l) => l.type_contenu))];
  const personnes = [...new Set(lignes.flatMap((l) => [l.signaleur, l.auteur_id]).filter((x): x is string => !!x))];
  const [lus, { data: profils, error: eProfils }] = await Promise.all([
    Promise.all(types.map(async (t) => [t, await contenus(admin, t, lignes.filter((l) => l.type_contenu === t).map((l) => l.contenu_id))] as const)),
    admin.from("profiles").select("id, full_name").in("id", personnes),
  ]);
  const parType = new Map(lus);
  // Des noms illisibles ne cachent pas la file : on affiche l'identifiant à la place.
  const nomDe = new Map(eProfils ? [] : (profils ?? []).map((p) => [String((p as { id: string }).id), coupe((p as { full_name?: unknown }).full_name, 80)]));

  return {
    ok: true,
    lignes: lignes.map((l) => {
      const lu = parType.get(l.type_contenu) ?? null;
      const etatContenu: SignalementVu["etatContenu"] = lu === null ? "illisible" : lu.has(l.contenu_id) ? "present" : "supprime";
      return {
        id: l.id, type: l.type_contenu, contenuId: l.contenu_id, motif: l.motif, precisions: l.precisions,
        statut: l.statut, createdAt: l.created_at, traiteAt: l.traite_at,
        signaleur: { id: l.signaleur, nom: nomDe.get(l.signaleur) ?? null },
        auteur: l.auteur_id ? { id: l.auteur_id, nom: nomDe.get(l.auteur_id) ?? null } : null,
        apercu: lu?.get(l.contenu_id) ?? null,
        etatContenu,
        lien: l.type_contenu === "seance" ? `/dashboard/activites?seance=${encodeURIComponent(l.contenu_id)}`
          : l.type_contenu === "avis" ? "/avis"
          : l.auteur_id && l.type_contenu !== "message" ? cheminProfil(l.auteur_id) : null,
      };
    }),
  };
}

// ─── Les réponses de l'IA signalées (03/12/2026, Google Play : contenu généré par l'IA) ──────
// Ici la ligne GARDE le texte signalé (rien d'autre ne le conserve) : on l'affiche tel quel.
export type SignalementIaVu = {
  id: string; fonction: FonctionIa; motif: MotifIa; extrait: string; precisions: string | null;
  statut: "nouveau" | "traite"; createdAt: string; traiteAt: string | null;
  signaleur: { id: string; nom: string | null };
};
export type FileSignalementsIa = { ok: true; lignes: SignalementIaVu[] } | { ok: false; raison: "absente" | "panne" };

type LigneIa = {
  id: string; signaleur: string; fonction: FonctionIa; motif: MotifIa; extrait: string; precisions: string | null;
  statut: "nouveau" | "traite"; created_at: string; traite_at: string | null;
};

export async function lireSignalementsIa(admin: SupabaseClient, limite = 200): Promise<FileSignalementsIa> {
  const { data, error } = await admin.from("signalements_ia")
    .select("id, signaleur, fonction, motif, extrait, precisions, statut, created_at, traite_at")
    .order("created_at", { ascending: false }).limit(limite);
  if (error) return { ok: false, raison: tableSignalementsIaAbsente(error) ? "absente" : "panne" };
  const lignes = (data ?? []) as LigneIa[];
  if (!lignes.length) return { ok: true, lignes: [] };
  const { data: profils, error: eProfils } = await admin.from("profiles").select("id, full_name").in("id", [...new Set(lignes.map((l) => l.signaleur))]);
  // Des noms illisibles ne cachent pas la file : on affiche l'identifiant à la place.
  const nomDe = new Map(eProfils ? [] : (profils ?? []).map((p) => [String((p as { id: string }).id), coupe((p as { full_name?: unknown }).full_name, 80)]));
  return {
    ok: true,
    lignes: lignes.map((l) => ({
      id: l.id, fonction: l.fonction, motif: l.motif, extrait: l.extrait, precisions: l.precisions,
      statut: l.statut, createdAt: l.created_at, traiteAt: l.traite_at,
      signaleur: { id: l.signaleur, nom: nomDe.get(l.signaleur) ?? null },
    })),
  };
}
