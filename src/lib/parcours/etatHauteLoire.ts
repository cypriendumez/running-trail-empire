import { createAdminClient } from "@/lib/supabase/admin";
import { journaliserEchecUneFois } from "@/lib/journal/echecServeur";
import fs from "fs";
import path from "path";
import { gunzipSync } from "zlib";
import { estFicheHL, type EtatLu, type FicheHL } from "@/lib/parcours/hauteLoire";

/**
 * L'ÉTAT DES FICHES DE LA HAUTE-LOIRE, LU PAR /api/parcours (accord du Département du 07/12/2026, condition 3).
 *
 * La relecture hebdomadaire (/api/cron/parcours-haute-loire) écrit `parcours_etat_source` ; la liste des parcours
 * la lit ici, gardée 15 minutes en mémoire. Table illisible (pas encore créée, base injoignable) : `null`, la liste
 * s'affiche sans masque comme avant, et la panne est journalisée une fois par jour — jamais un catalogue vide.
 */
const DUREE_MS = 15 * 60_000;
const REESSAI_MS = 60_000;
let MEMO: { jusqua: number; etats: Map<string, EtatLu> | null } | null = null;

export async function etatsHauteLoire(maintenant = Date.now()): Promise<Map<string, EtatLu> | null> {
  if (MEMO && MEMO.jusqua > maintenant) return MEMO.etats;
  let admin: ReturnType<typeof createAdminClient>;
  let lu: { data: unknown[] | null; error: { message: string; code?: string } | null; status: number };
  try {
    admin = createAdminClient();
    lu = await admin.from("parcours_etat_source").select("cle_source, masque, nom, proprietaire");
  } catch (e) {
    // Client impossible à créer (variables absentes) ou réseau coupé : la liste reste affichée, sans masque.
    console.error("[parcours] état de la Haute-Loire illisible :", e);
    MEMO = { jusqua: maintenant + REESSAI_MS, etats: MEMO?.etats ?? null };
    return MEMO.etats;
  }
  const { data, error, status } = lu;
  if (error) {
    await journaliserEchecUneFois(admin, { source: "parcours-haute-loire", url: "/api/parcours", message: `état des fiches illisible : ${error.message}`.slice(0, 300), meta: { statut: status, code: error.code } });
    MEMO = { jusqua: maintenant + REESSAI_MS, etats: MEMO?.etats ?? null };
    return MEMO.etats;
  }
  const etats = new Map<string, EtatLu>();
  for (const r of (data ?? []) as { cle_source: string; masque: boolean; nom: string | null; proprietaire: string | null }[]) {
    etats.set(r.cle_source, { masque: r.masque === true, nom: r.nom, proprietaire: r.proprietaire });
  }
  MEMO = { jusqua: maintenant + DUREE_MS, etats };
  return etats;
}

/** Après une relecture écrite : la prochaine liste relit la table (sur cette instance). */
export function oublierEtatsHauteLoire() { MEMO = null; }

/**
 * Les fiches de la Haute-Loire du catalogue DÉPLOYÉ (le .min.json.gz, seul présent en production). Illisible : lève
 * (la relecture s'arrête sans rien écrire).
 */
export function fichesHauteLoireDuCatalogue(dossier = path.join(process.cwd(), "data")): FicheHL[] {
  const brut = JSON.parse(gunzipSync(fs.readFileSync(path.join(dossier, "parcours_certifies.min.json.gz"))).toString("utf-8")) as Record<string, unknown>[];
  return brut.filter(estFicheHL).map((p) => ({
    osm_id: Number(p.osm_id), cle_source: String(p.cle_source), nom: String(p.nom ?? ""), distance_km: Number(p.distance_km),
    licence: String(p.licence), proprietaire: p.proprietaire as string | undefined, maj_source: p.maj_source as string | undefined,
    empreinte_source: p.empreinte_source as string | undefined,
  }));
}
