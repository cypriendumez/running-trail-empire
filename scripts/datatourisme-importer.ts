/**
 * IMPORT DES COURSES LOCALES DATATOURISME (Licence Ouverte 2.0) — voir lib/races/datatourisme.
 *
 * À blanc par défaut ; `--ecrire` insère. Une course déjà au catalogue (même ville, un mot
 * distinctif du nom en commun) n'est JAMAIS réimportée. Idempotent : `source_id` porte
 * l'identifiant DATAtourisme et la distance.
 *
 *   curl -L -o fma.csv <datatourisme-fma.csv sur data.gouv.fr>
 *   npx tsx --env-file=.env.local scripts/datatourisme-importer.ts fma.csv [--ecrire]
 */
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { lireCsv, evenementCourse, lignesDT, attributionDT } from "../src/lib/races/datatourisme";
import { motsDistinctifs } from "../src/lib/races/resultatsSite";
import { texteIllisible } from "../src/lib/races/auditCatalogue";
import { seuil, arreterSiDepasse } from "./garde-fous";

const ECRIRE = process.argv.includes("--ecrire");
/** Sans surveillance : au-delà, la règle de reconnaissance d'une course a sans doute dérapé. */
const MAX_AJOUTS = seuil(process.argv, "--max-ajouts", 300);
const [fichier] = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
const aujourdhui = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date());
const ville = (v: unknown) => String(v ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").replace(/\b(\d+)(e|er|eme)? arrondissement\b/g, "").trim();

async function main() {
  const lignes = lireCsv(readFileSync(fichier, "utf8"));
  const tete = lignes[0];
  const fiches = lignes.slice(1).map((l) => Object.fromEntries(tete.map((c, i) => [c, l[i] ?? ""])));
  const evts = fiches.map((r) => evenementCourse(r, aujourdhui)).filter((e): e is NonNullable<typeof e> => !!e);
  // Les fiches sportives au nom ou à la commune illisibles (U+FFFD) sont refusées par
  // `evenementCourse` : on les COMPTE et on le dit, sinon un fichier mal décodé tarirait l'import en silence.
  const illisibles = fiches.filter((r) => /SportsEvent/.test(r.Categories_de_POI ?? "") && (texteIllisible(r.Nom_du_POI) || texteIllisible(r.Code_postal_et_commune)));
  if (illisibles.length) console.log(`::warning::DATAtourisme : ${illisibles.length} fiche(s) sportive(s) au nom ou à la commune illisible(s), non importée(s) : ${illisibles.slice(0, 5).map((r) => `${r.Nom_du_POI} (${String(r.Code_postal_et_commune ?? "").split("|")[0]})`).join(" ; ")}`);

  const parVille = new Map<string, string[][]>(); const sources = new Set<string>();
  for (let p = 0; ; p++) {
    const { data, error } = await sb.from("races").select("name, city, source_id").order("id").range(p * 1000, p * 1000 + 999);
    if (error) throw new Error(error.message);
    for (const r of data ?? []) {
      const k = ville(r.city); (parVille.get(k) ?? parVille.set(k, []).get(k)!).push(motsDistinctifs(String(r.name)));
      if (r.source_id) sources.add(String(r.source_id));
    }
    if (!data || data.length < 1000) break;
  }
  const deja = (nom: string, commune: string) => {
    const mots = motsDistinctifs(nom);
    return (parVille.get(ville(commune)) ?? []).some((m) => mots.length === 0 || mots.some((x) => m.includes(x)));
  };
  const nouveaux = evts.filter((e) => !deja(e.nom, e.commune));
  const maintenant = new Date().toISOString();
  const aInserer = nouveaux.flatMap((e) => lignesDT(e, maintenant)).filter((l) => !sources.has(String(l.source_id)));
  console.log(JSON.stringify({ manifestations: lignes.length - 1, illisibles: illisibles.length, coursesStrictes: evts.length, dejaAuCatalogue: evts.length - nouveaux.length, nouveauxEvenements: nouveaux.length, lignes: aInserer.length }, null, 1));
  for (const e of nouveaux) console.log(`  ${e.date} ${e.nom} (${e.commune}, ${e.departement.nom}) ${e.kms.join("/")} km — ${e.site.slice(0, 50)}`);
  if (!ECRIRE) { console.log("(à blanc — rien écrit)"); return; }
  arreterSiDepasse([{ quoi: "lignes à insérer", n: aInserer.length, max: MAX_AJOUTS }]);
  if (!aInserer.length) { console.log("rien de nouveau"); return; }
  // ⚠️ PAS D'IMPORT SANS LA MENTION (29/11/2026, verdict @Trésorier) : la Licence Ouverte et les
  // CGU DATAtourisme (art. 65) exigent le créateur de chaque fiche et sa date de mise à jour.
  // Sans les colonnes de la migration 046, la fiche ne pourrait pas les citer : on n'importe rien.
  const sonde = await sb.from("races").select("source_createur, source_date_maj").limit(1);
  if (sonde.error && sonde.error.code !== "42703") throw new Error(`sonde de la migration 046 : ${sonde.error.message}`);
  if (sonde.error) {
    console.log(`::warning::DATAtourisme : import suspendu, la mention de source est impossible (${sonde.error.message}). Exécuter supabase/migrations/046_attribution_source.sql.`);
    return;
  }
  // La sonde a prouvé les colonnes : la mention part DANS l'insertion, jamais une ligne sans elle
  // (relecture du 29/11/2026 : deux écritures laissaient une course publiée sans son créateur).
  const parSource = new Map(nouveaux.flatMap((e) => lignesDT(e, maintenant).map((l) => [String(l.source_id), attributionDT(e)] as const)));
  const lignesCitees = aInserer.map((l) => ({ ...l, ...parSource.get(String(l.source_id)) }));
  if (lignesCitees.some((l) => !l.source_createur)) { console.error("une ligne sans créateur : rien n'est inséré"); process.exit(1); }
  const { error } = await sb.from("races").insert(lignesCitees);
  if (error) { console.error(`insertion : ${error.message}`); process.exit(1); }
  console.log(`insérées : ${lignesCitees.length}`);
}
main().catch((e) => { console.error(e); process.exit(1); });
