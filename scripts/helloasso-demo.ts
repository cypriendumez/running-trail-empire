/**
 * DÉMO HELLOASSO (30/11/2026) — ce que Pacevo publierait pour l'association du bac à sable.
 *
 * Lit le bac à sable HelloAsso avec les clés de test de `.env.local` (HELLOASSO_SANDBOX_CLIENT_ID,
 * HELLOASSO_SANDBOX_CLIENT_SECRET, HELLOASSO_SANDBOX_ORG), passe par les MÊMES fonctions que la
 * publication réelle (`verifierCles`, `lireEvenements`, `lignesHelloAsso`) et écrit un JSON HORS DÉPÔT.
 * N'écrit RIEN en base. Aucune clé ni aucun jeton dans la sortie.
 *
 *   npx tsx --env-file=.env.local scripts/helloasso-demo.ts [chemin-de-sortie.json]
 *   (défaut : ~/Desktop/Pacevo/preuves/helloasso/helloasso-demo.json)
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { homedir } from "node:os";
import { BASES_HELLOASSO, verifierCles, lireEvenements, lignesHelloAsso } from "../src/lib/races/helloasso";
import { jourFrance } from "../src/lib/races/jourFrance";

async function main() {
  const clientId = process.env.HELLOASSO_SANDBOX_CLIENT_ID;
  const clientSecret = process.env.HELLOASSO_SANDBOX_CLIENT_SECRET;
  const org = process.env.HELLOASSO_SANDBOX_ORG;
  if (!clientId || !clientSecret || !org) { console.error("Variables HELLOASSO_SANDBOX_* absentes (lancer avec --env-file=.env.local)."); process.exit(1); }
  const sortie = process.argv[2] ?? join(homedir(), "Desktop", "Pacevo", "preuves", "helloasso", "helloasso-demo.json");
  const cles = { base: BASES_HELLOASSO.sandbox, clientId, clientSecret };
  const aujourdhui = jourFrance();
  const maintenant = new Date().toISOString();

  const verification = await verifierCles(cles, org);
  if (!verification.ok) { console.error(`Vérification refusée : ${verification.raison}`); process.exit(1); }
  const lecture = await lireEvenements(cles, org, aujourdhui);
  const evenements = lecture.evenements;
  const lignes = evenements.flatMap((e) => lignesHelloAsso(e, org, maintenant));

  const rapport = {
    genere_le: maintenant,
    api: "bac à sable HelloAsso (" + BASES_HELLOASSO.sandbox + ")",
    association: { slug: org, nom: verification.nom, evenements_vus: verification.evenements },
    lecture_complete: lecture.complete,
    evenements: evenements.map((e) => ({
      formSlug: e.formSlug, titre: e.titre, date: e.date, url: e.url, lieu: e.lieu,
      distances_lues: e.distances, tarifs_sans_distance: e.tarifsSansDistance,
      publiable: e.aConfirmer.length === 0, a_confirmer: e.aConfirmer,
    })),
    lignes_races_qui_seraient_creees: lignes,
    note: "Rien n'est écrit en base : ces lignes seraient créées au clic « Activer » de l'admin.",
  };
  const json = JSON.stringify(rapport, null, 2);
  // Garde-fou : le secret ne doit jamais figurer dans la sortie.
  if (json.includes(clientSecret) || json.includes(clientId)) { console.error("ARRÊT : une clé apparaît dans la sortie."); process.exit(1); }
  mkdirSync(dirname(sortie), { recursive: true });
  writeFileSync(sortie, json + "\n");
  console.log(`${evenements.length} événement(s), ${lignes.length} ligne(s) races → ${sortie}`);
}

main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
