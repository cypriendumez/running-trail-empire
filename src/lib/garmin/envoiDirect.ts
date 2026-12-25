/**
 * LES ENVOIS HORS DU COACH vers un compte Garmin relié en direct (25/12/2026) : le défi que le coureur s'envoie,
 * et les séances que l'éditeur attribue, publie ou renvoie depuis /admin. Rien ne part sans l'accord d'envoi.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { ciblesFcPour } from "@/lib/coach/ciblesFcServeur";
import { etapeCardio, type PlageFc } from "@/lib/coach/fcCible";
import { getEffectiveVma } from "@/lib/ai/coachContext";
import { pilotageSensation } from "@/lib/health/effortMaximal";
import { causeStable, journaliserEchecUneFois } from "@/lib/journal/echecServeur";
import { createAdminClient } from "@/lib/supabase/admin";
import { lireLiaison } from "./liaison";
import { configurationGarmin } from "./oauth";
import { envoyerPlanGarmin, type Portee, type SeanceVoulue } from "./plan";
import { ECHELLE_FC, seanceGarminDe, testVmaGarmin, versGarmin, type SeanceGarmin } from "./seance";

/** La montre d'un coureur sans intervals.icu. `illisible` n'est jamais « pas reliée ». `aRelier` : Garmin refuse nos envois, seul le coureur peut y remédier. */
export async function montreGarmin(userId: string): Promise<{ etat: "nonReliee" | "illisible" | "sansAccord" | "aRelier" | "prete"; derniere?: string | null }> {
  if (!configurationGarmin()) return { etat: "nonReliee" };
  const l = await lireLiaison(createAdminClient(), userId);
  if (l.etat === "illisible") {
    await journaliserEchecUneFois(null, { source: "garmin-plan", userId, message: `Liaison Garmin illisible : ${causeStable(l.cause)}` });
    return { etat: "illisible" };
  }
  if (l.etat !== "reliee") return { etat: "nonReliee" };
  const { envoi_accepte_le, envoi_refuse_le, acces_perdu_le } = l.liaison;
  return { etat: acces_perdu_le ? "aRelier" : !envoi_accepte_le ? "sansAccord" : envoi_refuse_le ? "aRelier" : "prete", derniere: l.liaison.derniere_reception };
}

export type Defi = { nom: string } & (
  | { type: "pace"; distanceKm: number; targetSeconds: number }
  | { type: "hr"; durationMin: number; hrZone: number; fenetre: PlageFc | null });

const ZONES = ["", "Récup", "Endurance", "Tempo", "Seuil", "VO2max"];
const allure = (sec: number) => { const s = Math.round(sec); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };
/** Le nom tient en 32 octets sur la montre : au-delà il serait coupé au milieu d'un mot, parfois d'une lettre. */
function nomCourt(nom: string): string {
  let n = "";
  for (const c of nom.trim()) { if (Buffer.byteLength(n + c) > 32) break; n += c; }
  return n.trim() || "Pacevo";
}

export function seanceDefi(d: Defi): { seance: SeanceGarmin | null; cible: "allure" | "bpm" | "aucune" } {
  if (d.type === "pace") {
    const sec = d.targetSeconds / d.distanceKm;
    const etape = `- ${Math.round(d.distanceKm * 1000) / 1000}km ${allure(Math.max(120, sec - 5))}-${allure(sec + 5)} pace Allure objectif`;
    return { cible: "allure", seance: versGarmin({ name: nomCourt(d.nom), sport: "Run", description: `${d.nom}\n\n${etape}` }) };
  }
  const { etape, enBattements } = etapeCardio(d.durationMin, d.hrZone, d.fenetre, ECHELLE_FC);
  return { cible: enBattements ? "bpm" : "aucune", seance: versGarmin({ name: nomCourt(d.nom), sport: "Run", description: `${d.nom}\n\n${etape} ${ZONES[d.hrZone] ?? ""}` }) };
}

/** Pose le défi à sa date, à côté de la séance du coach. `ok: false` : rien de neuf au poignet. */
export async function envoyerDefiGarmin(userId: string, date: string, d: Defi): Promise<{ ok: boolean; cible: "allure" | "bpm" | "aucune" }> {
  const { seance, cible } = seanceDefi(d);
  if (!seance) return { ok: false, cible };
  const r = await envoyerPlanGarmin(createAdminClient(), userId, [{ date, creneau: "defi", seance }], date, { portee: { jours: [] } });
  return { ok: !!r && r.envoyees > 0 && r.echecs.length === 0, cible };
}

export type SeanceEditeur = { date: string; title: string; detail: string; type: string; moment?: "matin" | "soir" | null; /** Le test VMA posé par le coach (`sessionType` « Test »). */ test?: boolean };

/** Le test VMA a ses propres étapes : lu comme une séance ordinaire, il ne donnait rien et quittait la montre. */
export const seanceEditeur = (s: SeanceEditeur, o: Parameters<typeof seanceGarminDe>[1]): SeanceGarmin | null => (s.test ? testVmaGarmin(s.title) : seanceGarminDe(s, o));

/**
 * Les séances de l'éditeur. `portee` dit ce que le calendrier vient de perdre : un jour devenu repos quitte aussi la montre.
 * `null` : pas de Garmin relié en direct. Sinon, le nombre de séances en place au poignet.
 */
export async function envoyerSeancesEditeur(admin: SupabaseClient, userId: string, prof: Record<string, unknown> | null, seances: SeanceEditeur[], depuis: string, portee: Portee): Promise<number | null> {
  if (!configurationGarmin()) return null;
  const l = await lireLiaison(admin, userId);
  if (l.etat === "illisible") { await journaliserEchecUneFois(admin, { source: "garmin-plan", userId, message: `Liaison Garmin illisible, séance de l'éditeur non envoyée : ${causeStable(l.cause)}` }); return null; }
  if (l.etat !== "reliee") return null;
  // À la sensation (grossesse) : rien sur la montre. Profil illisible : on ne sait pas, donc rien non plus.
  if (!prof || pilotageSensation(prof.health_conditions)) return 0;
  const { data: obj, error: eObj } = await admin.from("notifications").select("data").eq("user_id", userId).eq("type", "race_objective").order("created_at", { ascending: false }).limit(1).maybeSingle();
  // Le nom de la course n'est qu'un détail de la consigne : illisible, la séance part sans lui.
  if (eObj) console.warn("[garmin/envoi] objectif illisible :", eObj.message);
  const o = {
    objectif: (obj?.data as { race?: string } | undefined)?.race || null, vma: await getEffectiveVma(admin, userId),
    warmMin: (prof.warmup_min as number | null | undefined) ?? null, coolMin: (prof.cooldown_min as number | null | undefined) ?? null, ciblesFc: await ciblesFcPour(admin, userId),
  };
  const illisibles: string[] = [];
  const voulues: SeanceVoulue[] = seances.flatMap((s) => {
    const seance = seanceEditeur(s, { ...o, siIllisible: () => illisibles.push(s.title) });
    return seance ? [{ date: s.date, creneau: s.moment ?? null, seance }] : [];
  });
  if (illisibles.length) await journaliserEchecUneFois(admin, { source: "garmin-plan", userId, message: `Séance de l'éditeur non envoyée à Garmin, étapes illisibles : ${causeStable(illisibles[0])}` });
  return (await envoyerPlanGarmin(admin, userId, voulues, depuis, { portee }))?.envoyees ?? 0;
}
