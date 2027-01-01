/**
 * LES JOURNAUX DE GITHUB ACTIONS SONT PUBLICS : AUCUN COUREUR N'Y PARAÎT (25/12/2026).
 *
 * Trois tâches affichaient la réponse entière de leur route : `heure-depart` le nom des courses objectif (texte libre),
 * `resultats-course` et `plan-semaine` l'identifiant de chaque coureur. `sync-coach` et `coach-nuit` avaient déjà été
 * corrigées, une par une : la règle vaut ici pour toutes, celles d'aujourd'hui et la prochaine.
 *
 *   npx tsx tests/journaux-publics.test.ts
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";

process.exitCode = 1; // remis à 0 par le résumé
let passed = 0; const fails: string[] = [];
function test(nom: string, fn: () => void) {
  try { fn(); passed++; console.log("  ✓ " + nom); }
  catch (e) { fails.push(nom); console.log("  ✗ " + nom + "\n      " + (e as Error).message); }
}
const DOSSIER = ".github/workflows/";
const sansCommentaires = (s: string) => s.split("\n").filter((l) => !/^\s*#/.test(l)).join("\n");
/** Une étape par morceau : un flux peut appeler deux routes. */
const etapes = readdirSync(DOSSIER).filter((f) => /\.ya?ml$/.test(f)).flatMap((f) =>
  sansCommentaires(readFileSync(DOSSIER + f, "utf8")).split(/\n(?=\s*- (?:name|uses|run|if):)/).map((texte) => ({ f, texte })))
  .map((e) => ({ ...e, route: e.texte.match(/pacevo\.fr\/api\/((?:cron|newsletter)\/[a-z-]+)/)?.[1] })).filter((e) => e.route);

/** Réponse entière affichée : permis pour ces routes seulement, qui ne parlent que du catalogue public ou de la lettre. */
const SANS_COUREUR = new Set(["cron/chronometrage", "cron/helloasso", "cron/nextrun", "cron/parcours-haute-loire", "cron/races-liens",
  "cron/races-maintenance", "cron/races-types", "cron/sasdepart", "cron/sites-officiels", "cron/tickrace", "newsletter/weekly"]);
/** Les seules lignes qui ont le droit de toucher à une réponse : la capturer, la découper, la tester sans rien afficher, ou n'en tirer que des comptes. */
const CHAMPS = "objectifs|aChercher|cherchees|trouvees|restants|verdicts|dansLaFenetre|envoyes|athletes|skippedGlobal|deja|echecs|shard|shards|users|total_activities|replanned|refus|error|ok|week|tiers|members";
const PIECE = `\\\\\\(\\.(?:${CHAMPS})(?: // (?:0|\\{\\}|"[^"]*"))?\\)`;
const FILTRE = new RegExp(`jq -r '(?:"(?:[^"\\\\]|${PIECE})*"|\\.error // "[^"]*")'`);
const PERMISES = [
  /^(?:http|reponse)=\$\(curl /, /^-o reponse\.json -w '%\{http_code\}' \\$/, /^(corps|code)=\$\(printf '%s' "\$reponse" \| (sed '\$d'|tail -n1)\)$/,
  /^if (printf '%s' "\$\{corps\}" \| )?grep -qi?E? '[^']+'( reponse\.json)?; then$/,
  new RegExp(`^(printf '%s' "\\$\\{?corps\\}?" \\| )?${FILTRE.source}( reponse\\.json)?( 2>/dev/null)?( \\|\\| (true|echo "[^"$]*"))?( \\\\)?$`),
  new RegExp(`^python3 -c 'import json;d=json\\.load\\(open\\("reponse\\.json"\\)\\);print\\("[^"]*" % \\((d\\.get\\("(?:${CHAMPS})"\\)(, )?)+\\)\\)' \\|\\| true$`),
];
const interdites = (t: string) => t.split("\n").map((l) => l.trim())
  .filter((l) => /\b(curl|corps|reponse|jq|tee|cat)\b/.test(l) && !PERMISES.some((r) => r.test(l)));

test("précondition : les étapes qui appellent une route sont bien lues", () => {
  assert.ok(etapes.length >= 15, `${etapes.length} étapes seulement`);
  for (const r of ["cron/heure-depart", "cron/resultats-course", "cron/plan-semaine", "cron/sync-all", "cron/auto-coach"])
    assert.ok(etapes.some((e) => e.route === r), `${r} introuvable`);
});
test("une tâche qui touche aux coureurs n'affiche que des comptes, jamais sa réponse", () => {
  for (const e of etapes) if (!SANS_COUREUR.has(e.route!))
    assert.deepEqual(interdites(e.texte), [], `${e.f} (${e.route}) : ligne qui peut publier un coureur`);
});
test("la règle refuse les détours connus", () => {
  for (const l of [`echo "$corps"`, `printf '%s' "$corps" | jq .`, `printf '%s' "$corps" | jq -r '.athletes, .resultats'`, `printf '%s' "$corps" | jq -c '.[]'`,
    `printf '%s' "$corps" | jq -r '"\\(.resultats)"'`, "cat reponse.json", `rep=$(curl -sS "$u")`, `curl -sS "https://pacevo.fr/api/cron/x"`, `curl -sS "$u" | tee r.txt`,
    `echo "::error::refus ($\{corps})."`, `printf '%s' "$corps" | jq -r '"\\(.athletes)"' && echo "$corps"`]) assert.equal(interdites(l).length, 1, `accepté : ${l}`);
});
test("une panne reste visible : journal privé, et un compte à l'écran", () => {
  const envoi = readFileSync("src/lib/notify/resultatsCourse.ts", "utf8");
  assert.doesNotMatch(envoi, /skipped: `(profil|objectif|envois|catalogue) illisible/, "une lecture en panne redevient muette");
  assert.match(envoi, /const panne = async[^}]*journaliserEchecUneFois\(admin/);
  for (const r of ["heure-depart", "resultats-course"])
    assert.match(readFileSync(`src/app/api/cron/${r}/route.ts`, "utf8"), /if \(error\) \{\n\s*await journaliserEchecUneFois\(/, `${r} : objectifs illisibles sans trace`);
  assert.match(readFileSync("src/app/api/cron/resultats-course/route.ts", "utf8"), /if \(e\.echec\) echecs\+\+;/);
});
test("les trois routes ne renvoient ni course ni identifiant de coureur", () => {
  for (const r of ["heure-depart", "resultats-course", "plan-semaine"]) {
    const c = readFileSync(`src/app/api/cron/${r}/route.ts`, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
    const fin = c.slice(c.lastIndexOf("return NextResponse.json("));
    assert.match(fin, /ok: true/); assert.doesNotMatch(fin, /resultats|details|userId|user_id|race\b/, `${r} renvoie une ligne par coureur`);
    assert.doesNotMatch(c, /(push|noter)\([^)]*(o\.race|v\.heure|user_id|p\.id)/, `${r} garde une donnée de coureur dans son bilan`);
  }
});
test("le résumé affiché marche : une vraie réponse donne des comptes, une réponse illisible n'arrête pas la tâche", () => {
  const jq = ["/usr/bin/jq", "/opt/homebrew/bin/jq", "/usr/local/bin/jq"].find(existsSync);
  if (!jq) { console.log("      (jq absent de cette machine : filtres non essayés)"); return; }
  const cas: [string, object, RegExp][] = [
    ["cron/heure-depart", { objectifs: 4, aChercher: 1, cherchees: 1, trouvees: 1, restants: 0, verdicts: { "heure trouvée": 1 }, details: [{ race: "SECRET" }] }, /^4 objectif.*"heure trouvée":1/],
    ["cron/resultats-course", { objectifs: 4, dansLaFenetre: 1, envoyes: 1, resultats: [{ userId: "SECRET" }] }, /^4 objectif/],
    ["cron/plan-semaine", { athletes: 5, envoyes: 4, resultats: [{ userId: "SECRET" }] }, /^5 coureur\(s\) · 4 envoy/],
  ];
  for (const [route, reponse, attendu] of cas) {
    const l = etapes.find((e) => e.route === route)!.texte.split("\n").find((x) => /jq -r/.test(x))!;
    const filtre = l.match(/jq -r '([^']+)'/)![1];
    const sortie = execFileSync(jq, ["-r", filtre], { input: JSON.stringify(reponse), encoding: "utf8" });
    assert.match(sortie, attendu, route); assert.doesNotMatch(sortie, /SECRET/, route);
    assert.match(l, /\|\| echo "\(résumé indisponible\)"/, `${route} : une page d'erreur arrêterait la tâche`);
  }
});

console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
if (fails.length) process.exit(1);
process.exitCode = 0;
