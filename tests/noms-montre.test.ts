// Ce qui s'affiche sur la montre et dans l'objet du mail à l'éditeur ne dit rien de la santé du coureur.
// Lancer : npx tsx tests/noms-montre.test.ts
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { PLAN_T } from "../src/lib/ai/planI18n";
import { ICS_T } from "../src/lib/calendrier/ics";
import { GARDES_T } from "../src/lib/coach/gardesSemaineI18n";
import { TITRE_KINE } from "../src/lib/coach/consignesPlan";
import { seanceGarminDe } from "../src/lib/garmin/seance";
import { mailMessageCoureur } from "../src/lib/messages/mailEditeur";
import { buildWorkoutDescription } from "../src/lib/watch/intervals";
import { NOMS_MONTRE, titreMontre } from "../src/lib/watch/titreMontre";

let ok = 0, ko = 0;
const test = (nom: string, f: () => void) => { try { f(); ok++; console.log(`  ✓ ${nom}`); } catch (e) { ko++; console.log(`  ✗ ${nom}\n      ${(e as Error).message}`); } };

const P = PLAN_T.fr, G = GARDES_T.fr;
const CAS = [
  { titre: TITRE_KINE, type: "Récup", detail: P.recupDetail(5, 5, 20), neutre: "Footing de récupération" },
  { titre: G.essaiTitre(1, 4), type: "Marche/course", detail: `${P.mcAlternance(6, 2, 2)} ${G.essaiCondition}`, neutre: "Marche-course" },
];
// Le coach ajoute les étiquettes au type, l'éditeur y ajoute le titre : les deux formes passent.
const montre = (c: (typeof CAS)[number], type = c.type) => buildWorkoutDescription(c.titre, c.detail, type, null, 14, 10, 5, "Garmin", null, null);

test("intervals.icu : ni le nom ni la note ne portent le titre de santé, les étapes ne changent pas", () => {
  for (const c of CAS) for (const type of [c.type, `${c.type} Z1 30 min`, `${c.type} ${c.titre}`]) {
    const b = montre(c, type);
    assert.ok(b, `${c.titre} : la séance ne part plus`);
    assert.ok(b.name.includes(c.neutre), b.name);
    assert.ok(!`${b.name}\n${b.description}`.includes(c.titre), b.description);
    assert.ok(b.description.includes(c.neutre), "la note ne dit plus quelle séance c'est");
    const temoin = buildWorkoutDescription(c.neutre, c.detail, c.type, null, 14, 10, 5, "Garmin", null, null)!;
    assert.equal(b.description.split("\n\n").pop(), temoin.description.split("\n\n").pop(), "les étapes ont changé");
  }
});

test("Garmin en direct : même nom neutre", () => {
  for (const c of CAS) {
    const s = seanceGarminDe({ title: c.titre, detail: c.detail, type: c.type }, { objectif: null, vma: 14, warmMin: 10, coolMin: 5, ciblesFc: null });
    assert.ok(s, c.titre);
    assert.ok(s.workoutName.includes(c.neutre), s.workoutName);
    assert.ok(!JSON.stringify(s).includes(c.titre));
  }
});

test("la condition de sécurité de l'essai arrive toujours au poignet", () => {
  assert.match(montre(CAS[1])!.description, /^À faire seulement si marcher 30 min[^.]*\. Arrête-toi dès que la douleur dépasse 2 sur 10\./);
});

test("un titre libre de l'éditeur qui parle de santé est remplacé ; type inconnu : « Séance »", () => {
  for (const t of ["Footing après ta blessure", "Reprise mollet douloureux", "Protocole physio", "Footing, avis du médecin", "Sortie spéciale grossesse", "Footing, tendon", "Footing genou", "Retour de cheville", "Après ton entorse", "Footing post-partum", "Retour de covid", "Footing post-opératoire", "Périostite : footing"]) assert.equal(titreMontre(t, "Endurance"), "Footing", t);
  assert.equal(titreMontre("Footing kiné", "Inconnu"), "Séance");
  assert.equal(titreMontre("Footing kiné", "Courses"), "Séance", "un type qui commence comme un autre");
});

test("tous les autres titres du coach arrivent tels quels : le coureur cherche sa séance au poignet", () => {
  const sources: [string, Record<string, unknown>][] = [["PLAN_T", P as unknown as Record<string, unknown>], ["GARDES_T", G as unknown as Record<string, unknown>]];
  const remplaces: string[] = [], vus: string[] = [];
  for (const [nom, t] of sources) for (const [k, v] of Object.entries(t)) {
    if (!/titre/i.test(k)) continue;
    const titre = typeof v === "function" ? String((v as (...a: unknown[]) => unknown)(1, 4)) : String(v);
    vus.push(`${nom}.${k}`);
    if (titreMontre(titre, "Seuil") !== titre) remplaces.push(`${nom}.${k}`);
  }
  assert.deepEqual(remplaces, ["GARDES_T.essaiTitre"]);
  // ⚠️ Un titre ajouté au coach fait rougir ce compte : s'il parle de santé, l'ajouter à `SANTE` (et ci-dessus), puis corriger le nombre.
  assert.equal(vus.length, 30, `titres du coach : ${vus.join(", ")}`);
  for (const t of ["6×1000 m au seuil", "12×400 m (allégée)", "Footing (reprise)"]) assert.equal(titreMontre(t, "Seuil"), t);
  const b = buildWorkoutDescription(P.enduranceTitre as string, P.recupDetail(5, 5, 20), "Endurance", null, 14, 10, 5, "Garmin", null, null)!;
  assert.ok(b.name.includes(P.enduranceTitre as string), b.name);
});

test("mêmes noms que l'agenda", () => assert.deepEqual(NOMS_MONTRE, ICS_T.fr.types));

test("mail à l'éditeur : objet et aperçu sans message, sans sujet, sans adresse ; tout est dans le corps", () => {
  const m = { nom: "Lea Martin", email: "lea@exemple.test", sujet: "Mon genou", texte: "J'ai mal au genou <b>", lien: "https://x.test/a?b=1", pieces: [{ nom: "irm.pdf", url: "https://x.test/p" }] };
  const r = mailMessageCoureur(m);
  assert.equal(r.subject, "Lea t'a écrit sur Pacevo");
  const [apercu, corps] = [r.html.slice(0, r.html.indexOf("</div>")), r.html.slice(r.html.indexOf("</div>"))];
  assert.match(apercu, /^<div style="display:none/);
  assert.ok((apercu.match(/&#8199;/g) ?? []).length >= 60, "sans remplissage, la messagerie lit la suite");
  assert.doesNotMatch(apercu, /genou|Lea|lea@|irm/);
  for (const x of ["Lea Martin", "Mon genou", "J'ai mal au genou &lt;b&gt;", "irm.pdf", "lea@exemple.test"]) assert.ok(corps.includes(x), x);
  for (const nom of [null, "", "lea@exemple.test"]) assert.equal(mailMessageCoureur({ ...m, nom }).subject, "Un coureur t'a écrit sur Pacevo");
});

test("la route envoie ce mail-là, et rien d'autre en objet", () => {
  const src = readFileSync("src/app/api/messages/route.ts", "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
  assert.match(src, /const \{ subject, html \} = mailMessageCoureur\(\{/);
  assert.match(src, /envoyerEmail\("messages", \{\s*to: \[COACH_EMAIL\], reply_to: emailAthlete \|\| undefined, subject, html,\s*\}/);
});

console.log(`\nnoms-montre : ${ok} réussi(s), ${ko} échec(s)`);
if (ko) process.exit(1);
