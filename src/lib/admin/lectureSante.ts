/**
 * L'ÉDITEUR NE LIT LES DONNÉES DE SANTÉ D'UN COUREUR QUE SI SON ACCORD EST EN VIGUEUR (01/01/2027).
 *
 * La synchro, le coach de nuit et les envois de l'éditeur lisent déjà cet accord (`lib/auth/accordsComptes`).
 * La fiche d'un coureur, le détail de ses séances, l'espace coach et l'accueil de l'admin suivent la même règle : l'accord se lit AVANT la moindre donnée, et sans
 * réponse rien ne se lit. Le coureur garde tout : rien n'est effacé, et l'écran se remplit dès qu'il a répondu.
 */
import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { accordDuCompte } from "@/lib/auth/accordsComptes";
import { causeStable, journaliserEchecUneFois } from "@/lib/journal/echecServeur";

export const LECTURE_SANS_ACCORD = "Rien à afficher : ce coureur n'a pas d'accord en vigueur pour l'usage de ses données.";
export const LECTURE_ILLISIBLE = "Rien à afficher : l'accord de ce coureur est illisible pour le moment. Réessaie dans une minute.";

/** La réponse de refus à rendre telle quelle, ou `null` : l'écran peut lire les données de ce coureur. */
export async function refusLectureSante(admin: SupabaseClient, userId: string, url: string): Promise<NextResponse | null> {
  const accord = await accordDuCompte(admin, userId);
  if (accord.etat === "accord") return null;
  if (accord.etat === "sans_accord") return NextResponse.json({ sansAccord: true, error: LECTURE_SANS_ACCORD }, { status: 409 });
  await journaliserEchecUneFois(admin, { source: "lecture-editeur", userId, url, message: `Accord illisible, rien n'est affiché : ${causeStable({ message: accord.error })}` });
  return NextResponse.json({ inconnu: true, error: LECTURE_ILLISIBLE }, { status: 503, headers: { "Retry-After": "60" } });
}

/** Comptes par lecture : au-delà, la liste des identifiants ne tient plus dans une adresse. */
const PAR_LECTURE = 100;

/** Lit les lignes de ces comptes et d'eux seuls, par tranches. Un compte tient dans une seule tranche : son ordre est gardé. */
export async function lireParComptes<T>(ids: string[], lire: (tranche: string[]) => PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<{ data: T[]; error: { message: string } | null }> {
  const tranches: string[][] = [];
  for (let i = 0; i < ids.length; i += PAR_LECTURE) tranches.push(ids.slice(i, i + PAR_LECTURE));
  const lus = await Promise.all(tranches.map((t) => lire(t)));
  return { data: lus.flatMap((r) => (r.data ?? []) as T[]), error: lus.find((r) => r.error)?.error ?? null };
}

/** Comptages simultanés au plus. */
const COMPTAGES = 10;

/**
 * Le nombre de séances de ces comptes et d'eux seuls, compté par la base : lire les lignes pour les compter s'arrêtait à 1000 au
 * total (plafond de PostgREST). Un comptage en panne laisse son compte absent : inconnu n'est pas zéro. Une réponse
 * `head` n'a pas de corps, donc pas de message : on dit au moins quelle lecture a manqué.
 */
export async function compterSeances(admin: SupabaseClient, ids: string[]): Promise<{ parCompte: Map<string, number>; error: { message: string } | null }> {
  const parCompte = new Map<string, number>();
  let erreur: { message: string } | null = null;
  for (let i = 0; i < ids.length; i += COMPTAGES) {
    const tranche = ids.slice(i, i + COMPTAGES);
    const lus = await Promise.all(tranche.map((id) => admin.from("workouts").select("id", { count: "exact", head: true }).eq("user_id", id)));
    lus.forEach((r, k) => { if (r.error || r.count == null) erreur ??= { message: r.error?.message || "comptage des séances refusé, sans message" }; else parCompte.set(tranche[k], r.count); });
  }
  return { parCompte, error: erreur };
}
