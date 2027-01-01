/**
 * APRÈS UNE SORTIE LUE EN DIRECT (Hammerhead, Wahoo) : a-t-on le droit de la ranger, et faut-il refaire le plan ?
 * Sorti de `hammerhead/synchro` le 25/12/2026 pour servir aussi à Wahoo. La table de la marque porte `a_recaler_depuis`
 * et `recalage_pris_le`.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { accordDuCompte } from "@/lib/auth/accordsComptes";
import { placeSeule } from "@/lib/coach/placeSeule";
import { identifiantsDe } from "@/lib/intervals/identifiants";
import { replanIfFresh } from "@/lib/intervals/syncAndCoach";
import { causeStable, journaliserEchecUneFois } from "@/lib/journal/echecServeur";

export type Marque = { table: string; nom: string; source: string };
const cause = (e: { code?: string | null; message: string }) => `${e.code ?? "?"} ${causeStable(e)}`;
const journal = (admin: SupabaseClient, m: Marque, userId: string, message: string) => journaliserEchecUneFois(admin, { source: m.source, userId, message });

/** Peut-on ranger des données de santé pour ce compte ? Jamais sans l'accord en vigueur, jamais en double d'intervals.icu. */
export async function recevablePour(admin: SupabaseClient, userId: string, m: Marque): Promise<"oui" | "non" | "panne"> {
  const accord = await accordDuCompte(admin, userId);
  if (accord.etat !== "accord") return accord.etat === "panne" ? "panne" : "non";
  const { data, error } = await admin.from("profiles").select("intervals_athlete_id, intervals_api_key").eq("id", userId).maybeSingle();
  if (error) { await journal(admin, m, userId, `Profil illisible, sortie ${m.nom} remise : ${cause(error)}`); return "panne"; }
  return identifiantsDe(data) ? "non" : "oui";
}

/** Un recalage pris depuis plus longtemps que ça est mort avec sa fonction (coupée à 60 s). */
const RECALAGE_MORT_MS = 2 * 60_000;
/**
 * Refait le plan si une sortie l'attend. UN SEUL PASSAGE À LA FOIS par coureur (`recalage_pris_le`) : le compteur envoie
 * souvent plusieurs sorties d'un coup, et deux coachs ensemble doubleraient le calendrier. La marque ne part que si le plan
 * est vraiment refait et qu'aucune autre sortie n'est arrivée depuis.
 */
export async function recalerApres(admin: SupabaseClient, userId: string, m: Marque, o: { replan?: typeof replanIfFresh } = {}): Promise<boolean> {
  const prisLe = new Date().toISOString();
  const { data, error } = await admin.from(m.table).update({ recalage_pris_le: prisLe }).eq("user_id", userId).not("a_recaler_depuis", "is", null)
    .or(`recalage_pris_le.is.null,recalage_pris_le.lt."${new Date(Date.now() - RECALAGE_MORT_MS).toISOString()}"`).select("a_recaler_depuis");
  if (error) { await journal(admin, m, userId, `Plan à revoir illisible : ${cause(error)}`); return false; }
  const depuis = (data as { a_recaler_depuis: string | null }[] | null)?.[0]?.a_recaler_depuis;
  if (!depuis) return false;
  try {
    // Au-delà d'un jour, le passage de nuit a refait le plan avec cette sortie : il n'y a plus rien à revoir.
    const perimee = Date.now() - Date.parse(depuis) > 24 * 3600_000;
    if (!perimee) {
      // Un plan se construit déjà pour ce coureur (une autre marque) : la marque reste, le passage suivant revient.
      const p = await placeSeule(admin, userId, "plan", () => (o.replan ?? replanIfFresh)(admin, { userId, fresh: 1 }));
      if (!p.pris || !p.r.replanned) return false;
    }
    const { error: eMarque } = await admin.from(m.table).update({ a_recaler_depuis: null }).eq("user_id", userId).eq("a_recaler_depuis", depuis);
    if (eMarque) await journal(admin, m, userId, `Plan revu, marque non effacée : ${cause(eMarque)}`);
    return !perimee;
  } finally {
    const { error: eRendu } = await admin.from(m.table).update({ recalage_pris_le: null }).eq("user_id", userId).eq("recalage_pris_le", prisLe);
    if (eRendu) await journal(admin, m, userId, `Recalage non rendu : ${cause(eRendu)}`);
  }
}
