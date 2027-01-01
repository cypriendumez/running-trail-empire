/**
 * LES SÉANCES DÉJÀ FAITES, RANGÉES PAR SEMAINE (24/12/2026). Le calendrier ne montrait que le plan : une fois
 * la journée passée, la séance courue n'y apparaissait nulle part. Module pur, partagé par le serveur et l'écran.
 */
import { decaleJour, ecartJours } from "@/lib/streak/compute";

export type SeanceFaite = { date: string; title: string | null; sport: string | null; distanceKm: number | null; secondes: number | null };
export type SemaineFaite = { debut: string; seances: SeanceFaite[]; secondes: number | null };

/** Nombre de semaines passées montrées sous le calendrier (la semaine en cours comprise). */
export const SEMAINES_FAITES = 8;

/** Le premier jour de la semaine d'un jour civil (lundi, ou dimanche selon le réglage). */
export function debutDeSemaine(jour: string, weekStart: "mon" | "sun" = "mon"): string {
  const js = new Date(`${jour}T12:00:00Z`).getUTCDay(); // 0 = dimanche
  return decaleJour(jour, -(weekStart === "sun" ? js : (js + 6) % 7));
}

/** Le premier jour à lire en base pour remplir ces semaines. */
export const premierJourFaites = (aujourdhui: string, weekStart: "mon" | "sun" = "mon") =>
  decaleJour(debutDeSemaine(aujourdhui, weekStart), -7 * (SEMAINES_FAITES - 1));

/**
 * Les semaines qui comptent au moins une séance, la plus récente d'abord ; dans une semaine, du plus récent
 * au plus ancien. Une séance datée après aujourd'hui (horloge de montre fausse) ou avant la fenêtre est écartée.
 * Le temps d'une semaine vaut `null` si aucune de ses séances ne porte de durée : jamais « 0 min ».
 */
export function semainesFaites(seances: readonly SeanceFaite[], aujourdhui: string, weekStart: "mon" | "sun" = "mon"): SemaineFaite[] {
  const premier = premierJourFaites(aujourdhui, weekStart);
  const par = new Map<string, SeanceFaite[]>();
  for (const s of seances) {
    const jour = String(s.date ?? "").slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(jour) || ecartJours(jour, aujourdhui) < 0 || jour < premier) continue;
    const debut = debutDeSemaine(jour, weekStart);
    par.set(debut, [...(par.get(debut) ?? []), { ...s, date: jour }]);
  }
  return [...par.entries()].sort((a, b) => b[0].localeCompare(a[0])).map(([debut, liste]) => {
    const durees = liste.filter((s) => (s.secondes ?? 0) > 0);
    return {
      debut,
      seances: [...liste].sort((a, b) => b.date.localeCompare(a.date)),
      secondes: durees.length ? durees.reduce((a, s) => a + (s.secondes ?? 0), 0) : null,
    };
  });
}

/** L'adresse de la fiche d'une séance (même forme que « Mes activités »). */
export const lienSeanceFaite = (s: SeanceFaite) =>
  `/dashboard/activite?date=${s.date}&dist=${s.distanceKm ?? ""}&title=${encodeURIComponent(s.title ?? "")}`;

/** « 45 min », « 1 h 05 » : une durée courte, sans secondes. */
export function dureeFaite(secondes: number): string {
  const min = Math.max(1, Math.round(secondes / 60));
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, "0")}`;
}
