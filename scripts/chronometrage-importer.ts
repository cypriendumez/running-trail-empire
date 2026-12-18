/**
 * IMPORT DES COURSES DE CHRONOMÉTRAGE.COM (accord écrit du 14/12/2026) — logique dans
 * src/lib/races/chronometrageSynchro.ts, la même que la mise à jour quotidienne.
 *
 * À BLANC par défaut : lit leur liste et les fiches des événements nouveaux, compare au catalogue
 * (lecture seule) et affiche le bilan chiffré, SANS RIEN ÉCRIRE. `--ecrire` écrit (accord de Cyprien).
 *
 *   npx tsx --env-file=.env.local scripts/chronometrage-importer.ts [--ecrire] [--fiches N]
 */
import { createClient } from "@supabase/supabase-js";
import { synchroniserChronometrage } from "../src/lib/races/chronometrageSynchro";
import { seuil } from "./garde-fous";

const ECRIRE = process.argv.includes("--ecrire");
const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
const aujourdhui = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date());

async function main() {
  const b = await synchroniserChronometrage(sb, aujourdhui, new Date().toISOString(),
    { ecrire: ECRIRE, maxFiches: seuil(process.argv, "--fiches", 20), pauseMs: 2000 });
  console.log(`Liste lue : ${b.lues} événement(s), dont ${b.aVenir} à venir ; déjà au catalogue : ${b.dejaPresentes}.`);
  console.log(`Fiches lues : ${b.fichesLues} ; reportées : ${b.reportees}.`);
  for (const l of b.nouvelles) console.log(`  + ${l.date} ${l.name} — ${l.city} (${l.department}), ${l.distance_km} km [${l.type}]${l.latitude == null ? " (sans position)" : ""}  ${l.source_id}`);
  for (const d of b.doublons) console.log(`  = déjà au catalogue : ${d.ligne} → « ${d.deja} »`);
  for (const e of b.enrichies) console.log(`  ↪ lien d'inscription ajouté à « ${e.nom} » (${e.id}) : ${e.lien}`);
  for (const i of b.incompletes) console.log(`  ? incomplète : ${i.slug} — ${i.raison}`);
  for (const t of b.ecartees) console.log(`  - épreuve écartée : ${t}`);
  console.log(`Nouvelles lignes : ${b.nouvelles.length} ; doublons sautés : ${b.doublons.length} ; liens ajoutés : ${b.enrichies.length} ; incomplètes : ${b.incompletes.length}.`);
  console.log(`Mémoire des examens : ${b.memoire ? "lue" : "absente"} ; en attente de relecture (refusés il y a moins de 7 jours) : ${b.enAttente}.`);
  for (const a of b.avertissements) console.log(`  ! ${a}`);
  console.log(`Retraits demandés : ${b.aRetirer} ligne(s), ${b.liensARetirer} lien(s) ; à venir absentes de leur liste : ${b.absentes}.`);
  if (b.erreur) { console.error(`ERREUR${b.passager ? " (passagère)" : ""} : ${b.erreur}`); process.exit(b.passager ? 0 : 1); }
  console.log(ECRIRE ? `Écrit : ${b.ajoutees} ajoutée(s).` : "(à blanc — rien écrit)");
}
main().catch((e) => { console.error(e); process.exit(1); });
