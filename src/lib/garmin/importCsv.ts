/**
 * RANGER LES COURSES DU FICHIER GARMIN (26/12/2026) sans jamais en compter une deux fois : une course déjà là par la montre,
 * Intervals.icu, un GPX ou le téléphone garde sa ligne, plus riche que celle du fichier. Une seule chose se corrige : la distance
 * d'une ligne que CE fichier avait écrite, quand le coureur le redépose dans la bonne unité (km ou miles).
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { placeSeule } from "@/lib/coach/placeSeule";
import { joursVoisins } from "@/lib/enregistrer/dejaMontre";
import { colonneAbsente } from "@/lib/enregistrer/traceMontre";
import { causeStable, journaliserEchecUneFois } from "@/lib/journal/echecServeur";
import { fuseauDuCoureur } from "@/lib/time/fuseauCoureur";
import { ligneCsv, type CourseCsv } from "./csv";
import { departLocal, memeCourse, type Repere } from "./csvEnBase";

export type ImportCsv = { ajoutees: number; corrigees: number; dejaLa: number; refus: number; erreur?: true };
type EnBase = { id: string; date: string; external_id: string | null; duration_seconds: number | null; debut?: string | null; sport: string | null; distance_km: number | string | null };
const PAGE = 1000, LOT = 100, RIEN: ImportCsv = { ajoutees: 0, corrigees: 0, dejaLa: 0, refus: 0 };

export async function importerCsv(admin: SupabaseClient, userId: string, courses: readonly CourseCsv[]): Promise<ImportCsv> {
  if (!courses.length) return RIEN;
  // La même place que les séances envoyées par Garmin et Hammerhead : deux clics ne doublent rien.
  const place = await placeSeule(admin, userId, "rangement", () => importer(admin, userId, courses), 4000);
  return place.pris ? place.r : { ...RIEN, erreur: true };
}

async function importer(admin: SupabaseClient, userId: string, courses: readonly CourseCsv[]): Promise<ImportCsv> {
  const journal = (message: string) => journaliserEchecUneFois(admin, { source: "garmin-csv", userId, url: "/api/garmin/anciennes", message });
  const fuseau = await fuseauDuCoureur(admin, userId);
  const jours = joursVoisins(courses.map((c) => c.jour)).sort(), enBase: EnBase[] = [];
  // `debut` n'existe qu'après la 064 ou la 065 : sans elle, on compare sans l'heure.
  const aDebut = !colonneAbsente((await admin.from("workouts").select("debut").limit(1)).error);
  for (let de = 0; ; de += PAGE) {
    const { data, error } = await admin.from("workouts").select(`id, date, external_id, duration_seconds, sport, distance_km${aDebut ? ", debut" : ""}`)
      .eq("user_id", userId).gte("date", jours[0]).lte("date", jours.at(-1)!).order("id").range(de, de + PAGE - 1);
    // Sans l'existant, ajouter pourrait tout doubler : on s'arrête.
    if (error) { await journal(`Séances en base illisibles : ${error.code ?? "?"} ${causeStable(error)}`); return { ...RIEN, erreur: true }; }
    enBase.push(...((data ?? []) as unknown as EnBase[]));
    if ((data ?? []).length < PAGE) break;
  }
  const lignes = courses.map((c) => ligneCsv(c, userId));
  const parId = new Map(enBase.filter((w) => w.external_id).map((w) => [w.external_id as string, w]));
  const connues = new Set<Record<string, unknown>>(), prises = new Set<string>(), aCorriger: { id: string; l: Record<string, unknown> }[] = [];
  for (const l of lignes) {
    const w = parId.get(String(l.external_id));
    if (!w) continue;
    connues.add(l); prises.add(w.id);
    if (Math.abs(Number(w.distance_km) - Number(l.distance_km)) > 0.02 * Number(l.distance_km)) aCorriger.push({ id: w.id, l });
  }
  // Un jour d'écart est possible entre un départ local et une date rangée à l'heure de Paris : l'heure tranche ensuite.
  const parJour = new Map<string, EnBase[]>();
  for (const w of enBase) if (!prises.has(w.id)) for (const jour of departLocal(w, fuseau) == null ? [w.date] : joursVoisins([w.date])) parJour.set(jour, [...(parJour.get(jour) ?? []), w]);
  // La plus proche d'abord : deux courses le même jour ne se croisent pas.
  const paires = lignes.filter((l) => !connues.has(l)).flatMap((l) => (parJour.get(String(l.date)) ?? []).map((w) => ({ l, w, ecart: memeCourse(l as Repere, w, fuseau) })))
    .filter((p): p is typeof p & { ecart: number } => p.ecart != null).sort((a, b) => a.ecart - b.ecart);
  for (const { l, w } of paires) if (!connues.has(l) && !prises.has(w.id)) { connues.add(l); prises.add(w.id); }

  let ajoutees = 0, corrigees = 0, dejaLa = connues.size - aCorriger.length, refus = 0;
  for (const { id, l } of aCorriger) {
    // `external_id` relu : une ligne reprise entre-temps par la montre ne se corrige plus.
    const { data, error } = await admin.from("workouts").update({ distance_km: l.distance_km, avg_pace_min_km: l.avg_pace_min_km }).eq("id", id).eq("user_id", userId).eq("external_id", l.external_id).select("id");
    if (error) { refus++; await journal(`Distance du fichier non corrigée : ${error.code ?? "?"} ${causeStable(error)}`); } else if (data?.length) corrigees++; else dejaLa++;
  }
  const nouvelles = lignes.filter((l) => !connues.has(l));
  // Migration 054 (montre) peut-être pas passée : PostgREST rejetterait la ligne ENTIÈRE.
  if (nouvelles.length && (await admin.from("workouts").select("appareil").limit(1)).error) for (const l of nouvelles) delete l.appareil;
  for (let i = 0; i < nouvelles.length; i += LOT) {
    const lot = nouvelles.slice(i, i + LOT);
    const { error } = await admin.from("workouts").insert(lot);
    if (!error) { ajoutees += lot.length; continue; }
    // Une seule ligne refusée fait tomber tout le lot : on reprend une par une.
    for (const l of lot) {
      const { error: e } = await admin.from("workouts").insert(l);
      if (!e) ajoutees++;
      else if (e.code === "23505") dejaLa++;
      else { refus++; await journal(`Course du fichier refusée par la base : ${e.code ?? "?"} ${causeStable(e)}`); }
    }
  }
  return { ajoutees, corrigees, dejaLa, refus };
}
