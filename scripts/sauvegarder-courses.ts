/**
 * SAUVEGARDE COMPLÈTE DE LA TABLE `races` avant toute écriture massive (29/09/2026).
 * Écrit un JSON horodaté HORS du dépôt ; relisible pour revenir en arrière.
 *
 *   npx tsx --env-file=.env.local scripts/sauvegarder-courses.ts [dossier]
 */
import { writeFileSync, mkdirSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

const dossier = process.argv[2] ?? `${process.env.HOME}/Desktop/Pacevo/cache-finishers`;
const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });

(async () => {
  // Le compte exact AVANT la lecture : la sauvegarde doit avoir TOUTES les lignes.
  const { count, error: eCompte } = await sb.from("races").select("id", { count: "exact", head: true });
  if (eCompte || count == null) throw new Error(`compte de la table illisible : ${eCompte?.message ?? "aucun compte"}`);
  const rows: unknown[] = [];
  for (let p = 0; ; p++) {
    const { data, error } = await sb.from("races").select("*").order("id").range(p * 1000, p * 1000 + 999);
    if (error) throw new Error(error.message);
    rows.push(...(data ?? [])); if (!data || data.length < 1000) break;
  }
  // Une lecture tronquée donnerait une « sauvegarde » qui ne sauve rien — et l'écriture
  // qui suit s'en croirait couverte. ⚠️ LE PLANCHER ÉTAIT « 5 000 LIGNES » EN DUR : depuis
  // le 30/11/2026 (migration 047, finishers et jogging-plus mis de côté), le catalogue
  // compte une centaine de lignes, et ce plancher aurait fait rougir le mardi et sauter
  // toutes les étapes suivantes, l'import DATAtourisme compris. On compare donc la
  // lecture au compte exact pris juste avant (un ajout entre les deux est toléré).
  if (rows.length < count) throw new Error(`lecture anormalement courte (${rows.length} lignes sur ${count}) — sauvegarde refusée`);
  mkdirSync(dossier, { recursive: true });
  const f = `${dossier}/races-sauvegarde-${new Date().toISOString().slice(0, 16).replace(/:/g, "h")}.json`;
  writeFileSync(f, JSON.stringify(rows));
  console.log(`${rows.length} lignes → ${f}`);
})().catch((e) => { console.error(e); process.exit(1); });
