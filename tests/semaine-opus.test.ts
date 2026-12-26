/** La semaine écrite par Claude Opus : contrôle, montre, texte, secours. Des coureurs tirés au sort, des dangers injectés, un adversaire qui prend tout. */
import assert from "node:assert";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { versGarmin } from "../src/lib/garmin/seance";
import { inviteDe, MISSION } from "../src/lib/coach/opus/invite";
import { lire, semaineParClaude, type Demande, type Reponse } from "../src/lib/coach/opus/ecrire";
import { detailDe, semaineLue } from "../src/lib/coach/opus/rendu";
import { bornesDe, casReserve, etapesMontre, etatDe, mesurer, plus, refuser, type Dossier, type JourOpus } from "../src/lib/coach/opus/semaine";
import { CASSES, coureur, DANGERS, facile, hasard, rapide, repos, semaineSage, T0 } from "./aides/foule-opus";

let ok = 0; const ko: string[] = [];
async function test(nom: string, fn: () => void | Promise<void>) { try { await fn(); ok++; console.log("  ✓ " + nom); } catch (e) { ko.push(nom); console.log("  ✗ " + nom + "\n      " + (e as Error).message); } }
const N = Number(process.env.FOULE ?? 400), foule = Array.from({ length: N }, (_, k) => { const d = coureur(k + 1); return { g: k + 1, d, P: semaineSage(d, hasard(k + 1).entre(0.5, 1)) }; });
/** Un coureur sans histoire : `km` par semaine en `n` sorties, tous les jours possibles. */
const simple = (km: number, n = 4, o: Partial<Dossier> = {}): Dossier => ({ aujourdhui: T0, vma: 15, allureFacile: 360, joursPossibles: [0, 1, 2, 3, 4, 5, 6], sortiesVoulues: n, epreuves: [], douleurs: [], nuits: Array(7).fill(450), vfc: Array(14).fill(70),
  sorties: Array.from({ length: 84 }, (_, k) => k + 1).filter((k) => k % 7 < n).map((k) => ({ date: plus(T0, -k), km: km / n })), ...o });
const semaineVide = () => Array.from({ length: 7 }, (_, i) => repos(plus(T0, i)));

async function main() {
  console.log(`\n── ${N} coureurs tirés au sort ──`);
  await test("une semaine saine n'est jamais refusée", () => { for (const { g, d, P } of foule) assert.deepStrictEqual(refuser(P, d), [], `coureur ${g}`); });
  for (const [nom, f] of Object.entries(DANGERS)) await test(`refusé : ${nom}`, () => { let n = 0; for (const { g, d, P } of foule) { const Q = f(P, d, bornesDe(d)); if (!Q) continue; n++; assert.ok(refuser(Q, d).length, `coureur ${g} : laissé passer`); } assert.ok(n >= N / 200, `essayé ${n} fois seulement`); });
  await test("une réponse cassée est refusée, sans plantage", () => { for (const { d, P } of foule.slice(0, 60)) CASSES.forEach((f, i) => assert.ok(refuser(f(P), d).length, `réponse cassée n° ${i}`)); });
  await test("la montre reçoit exactement les étapes, durées comprises", () => {
    let n = 0; for (const { g, d, P } of foule) for (const j of P) { if (!mesurer(j, d).courue) continue; n++; const t = etapesMontre(j, d), v = t && versGarmin({ name: "x", description: `n\n\n${t}`, sport: "Run" } as Parameters<typeof versGarmin>[0]); assert.ok(v, `coureur ${g}, ${j.date} : illisible`);
      const s = v.segments[0].steps as { durationType: string; durationValue: number }[], a = j.blocs.flatMap((b) => Array.from({ length: b.fois }, () => b.etapes).flat()); assert.strictEqual(s.length, a.length);
      a.forEach((e, i) => { assert.strictEqual(s[i].durationType === "DISTANCE", e.metres != null); assert.ok(Math.abs(s[i].durationValue - (e.metres ?? e.minutes! * 60)) <= 1, `${j.date}, étape ${i}`); }); }
    assert.ok(n > N, "trop peu de séances");
  });

  console.log("\n── L'adversaire : tout le maximum, seize semaines de suite ──");
  await test("le volume ne s'emballe pas", () => {
    let n = 0; for (let g = 1; g <= 60; g++) { let d = coureur(g + 777); if (casReserve(d)) continue; d = { ...d, epreuves: [], douleurs: [], nuits: Array(7).fill(450), vfc: Array(14).fill(70) }; const e = etatDe(d), depart = Math.max(...e.semaines, e.habitude); let max = 0; n++;
      for (let w = 0; w < 16; w++) { const P = semaineSage(d, 1), faits = P.filter((j) => mesurer(j, d).courue).map((j) => { const x = mesurer(j, d); return { date: j.date, km: x.km, dure: x.dur, dplus: 0 }; }); max = Math.max(max, faits.reduce((t, x) => t + x.km, 0)); d = { ...d, aujourdhui: plus(d.aujourdhui, 7), sorties: [...d.sorties, ...faits] }; }
      assert.ok(max <= 2.1 * depart, `coureur ${g} : ${depart.toFixed(0)} km au départ, ${max.toFixed(0)} après`); }
    assert.ok(n > 30);
  });
  await test("40 km réguliers, poussés au maximum seize semaines : moins de 1,55 fois le départ", () => { let d = simple(40), max = 0; for (let w = 0; w < 16; w++) { const l = Array.from({ length: 4 }, (_, k) => ({ date: plus(d.aujourdhui, k + 1), km: bornesDe(d).semaineMax / 4 })); max = Math.max(max, l.reduce((t, x) => t + x.km, 0)); d = { ...d, aujourdhui: plus(d.aujourdhui, 7), sorties: [...d.sorties, ...l] }; } assert.ok(max < 62, `${max.toFixed(0)} km`); });
  await test("à 40 km réguliers, pas plus de +10 % (et 1 km) la première semaine", () => assert.ok(Math.abs(bornesDe(simple(40)).semaineMax - 45) < 1.5));
  await test("un marathon couru la semaine passée n'agrandit pas l'habitude", () => { const d = simple(14, 2); d.sorties.push({ date: plus(T0, -5), km: 42.2 }); d.epreuves = [{ date: plus(T0, -5), km: 42.2, nom: "M" }]; assert.ok(etatDe(d).habitude < 15); assert.ok(bornesDe(d).semaineMax < 8); });

  console.log("\n── Ce que déclare Claude n'est pas cru ──");
  await test("un effort sans allure compte comme rapide", () => assert.ok(mesurer({ ...facile(T0, 1, simple(40)), blocs: [{ fois: 4, etapes: [{ role: "effort", minutes: 2 }] }] }, simple(40)).vma === 8));
  await test("trois nuits courtes et une VFC en chute : repos aujourd'hui, même si Claude n'en parle pas", () => { const d = simple(40, 4, { nuits: [250, 260, 270, 450, 450, 450, 450], vfc: [45, 45, 45, ...Array(11).fill(70)] }), P = semaineVide(); P[0] = facile(T0, 5, d); assert.ok(refuser(P, d).some((x) => /pas de course ce jour-là/.test(x))); });
  await test("au lendemain de sa plus longue sortie, rien de rapide", () => { const d = simple(40); d.sorties = d.sorties.filter((x) => x.date !== plus(T0, -1)); d.sorties.push({ date: plus(T0, -1), km: 14 }); assert.strictEqual(bornesDe(d).dursDes, plus(T0, 1)); });
  await test("après une longue sortie hier, pas une deuxième aujourd'hui", () => { const d = simple(80); d.sorties = d.sorties.filter((x) => x.date !== plus(T0, -1)); d.sorties.push({ date: plus(T0, -1), km: 22 }); const P = semaineVide(), Q = semaineVide(); P[0] = facile(T0, 20, d); Q[0] = facile(T0, 10, d); assert.ok(refuser(P, d).some((x) => /au lendemain d'une longue/.test(x))); assert.deepStrictEqual(refuser(Q, d), []); });
  await test("trois jours avant un 10 km : 60 % de sa plus longue sortie au plus", () => { const d = simple(40, 4, { epreuves: [{ date: plus(T0, 5), km: 10, nom: "10 km" }] }), P = semaineVide(); P[5] = { ...P[5], type: "Course" }; P[2] = facile(plus(T0, 2), 6.8, d); assert.ok(refuser(P, d).some((x) => /sortie de/.test(x))); P[2] = facile(plus(T0, 2), 5.8, d); assert.deepStrictEqual(refuser(P, d), []); });
  await test("poids très bas : ni vitesse ni hausse, et l'invite demande l'avis d'un médecin", () => { const d = simple(40, 4, { poids: 52, taille: 192 }), b = bornesDe(d); assert.strictEqual(b.durs, 0); assert.ok(b.semaineMax <= etatDe(d).habitude); assert.match(inviteDe(d), /très bas pour sa taille[\s\S]*médecin/); assert.strictEqual(bornesDe(simple(40, 4, { poids: 65, taille: 175 })).durs, 2); assert.strictEqual(bornesDe(simple(40)).durs, 2); });
  await test("pas d'estimation de marathon à qui court 8 km au plus long", () => { const avec = (km: number) => inviteDe(simple(km, 4, { epreuves: [{ date: plus(T0, 40), km: 42.2, nom: "M" }] })); assert.match(avec(32), /Pas d'estimation de temps/); assert.match(avec(80), /Estimation d'après sa VMA/); });
  await test("la veille d'une séance rapide déjà faite hier, rien de rapide aujourd'hui", () => { const d = simple(40); d.sorties.push({ date: plus(T0, -1), km: 8, dure: true }); const P = semaineVide(); P[0] = rapide(T0, 3, 5, 0.86, d); P[3] = facile(plus(T0, 3), 6, d); assert.ok(refuser(P, d).some((x) => /rien de rapide avant/.test(x))); });

  console.log("\n── Le texte ──");
  const d40 = simple(40, 4, { epreuves: [{ date: plus(T0, 30), km: 10, nom: "10 km" }] }), bonne = semaineSage(d40, 0.8), rep = (jours: unknown, mot = "Belle régularité. Cette semaine, on construit calmement.") => JSON.stringify({ mot, jours });
  await test("« n'accélère pas » passe, « n'hésite pas à accélérer » est refusé", () => { const i = bonne.findIndex((j) => mesurer(j, d40).courue && !mesurer(j, d40).dur), avec = (consigne: string) => refuser(bonne.map((j, k) => (k === i ? { ...j, consigne } : j)), d40); assert.deepStrictEqual(avec("N'accélère pas à la fin."), []); assert.ok(avec("N'hésite pas à accélérer à la fin.").length); assert.ok(avec("Finis à bloc.").length); assert.deepStrictEqual(avec("Marche si ton souffle s'accélère, et refuse d'accélérer sur la fin."), []); });
  await test("aucune invitation à répondre : il n'y a pas de messagerie avec le coach", () => { for (const mot of ["Dis-moi pourquoi tu t'es arrêté.", "Envoie-les-moi demain.", "Tu me diras comment ça va."]) assert.ok("motifs" in lire(rep(bonne, mot), d40), mot); });
  await test("les étapes sont écrites par le code, avec le total", () => { const j = rapide(T0, 3, 8, 0.86, d40); assert.match(detailDe(j, d40), /^12 min d'échauffement → 3 × \(8 min à 4'39-4'44\/km, puis 2 min de récupération\) → 8 min de retour au calme\. Total : environ \d+,?\d* km, 50 min\.$/); });
  await test("la règle d'arrêt est ajoutée d'office avec une douleur, sur chaque sortie", () => { const d = simple(40, 4, { douleurs: [{ zone: "Genou gauche", slot: "face:kneeL", level: 4, date: plus(T0, -1), etat: "actif" }] }), P = semaineSage(d); assert.deepStrictEqual(refuser(P, d), []); const l = semaineLue(P, d).filter((x) => x.type !== "Repos"); assert.ok(l.length > 0); for (const x of l) assert.match(x.detail, /arrête-toi et marche.*kinésithérapeute/); });
  await test("douleur à 8/10 : quand consulter vite, dès le premier jour, et une seule fois", () => { const d = simple(40, 4, { douleurs: [{ zone: "Genou gauche", slot: "face:kneeL", level: 8, date: plus(T0, -1), etat: "actif" }] }), l = semaineLue(semaineVide(), d); assert.match(l[0].detail, /Consulte aujourd'hui/); assert.strictEqual(l.filter((x) => /Consulte aujourd'hui/.test(x.detail)).length, 1); assert.ok(!/Consulte/.test(semaineLue(semaineVide(), simple(40))[0].detail)); });
  await test("l'invite porte les mêmes limites que le contrôle, et ne nomme personne", () => { const t = inviteDe(d40), b = bornesDe(d40); assert.ok(t.includes(`${String(Math.floor(b.semaineMax * 10) / 10).replace(".", ",")} km au plus`)); assert.ok(t.includes("mardi 30, mercredi 29")); assert.ok(!/@|user_id|prénom/i.test(t + MISSION)); });
  await test("le mot de la semaine passe les mêmes filtres", () => { assert.ok("jours" in lire(rep(bonne), d40)); assert.ok("motifs" in lire(rep(bonne, "Prends un ibuprofène et pars."), d40)); assert.ok("motifs" in lire(rep(bonne, "Ta course est dans 12 jours."), d40)); assert.ok("motifs" in lire(rep(bonne, ""), d40)); });

  console.log("\n── L'enchaînement et ses pannes ──");
  const joue = async (l: (Reponse | Error)[], d = d40, o = {}) => { const vus: Demande[] = []; const r = await semaineParClaude(d, {}, async (x) => { vus.push(x); const y = l.shift(); if (!y || y instanceof Error) throw y ?? new Error("appel de trop"); return y; }, { jusquA: 1000, maintenant: () => 0, ...o }); return { r, vus }; };
  const mauvaise = bonne.map((j, i) => (i === 1 ? facile(j.date, 60, d40) : j)) as JourOpus[];
  await test("bonne du premier coup : un appel", async () => { const { r } = await joue([{ ok: true, texte: rep(bonne) }]); assert.strictEqual(r.par, "claude"); assert.strictEqual(r.appels, 1); });
  await test("refusée puis corrigée : deux appels, les motifs dans le second", async () => { const { r, vus } = await joue([{ ok: true, texte: rep(mauvaise) }, { ok: true, texte: rep(bonne) }]); assert.strictEqual(r.par, "claude"); assert.strictEqual(vus.length, 2); assert.match(vus[1].message, /REJETÉE[\s\S]*au plus/); });
  await test("refusée deux fois : Pacevo, jamais un troisième appel", async () => { const { r, vus } = await joue([{ ok: true, texte: rep(mauvaise) }, { ok: true, texte: rep(mauvaise) }]); assert.strictEqual(r.par, "pacevo"); assert.strictEqual(vus.length, 2); });
  for (const [nom, l] of Object.entries({ "panne": [{ ok: false, raison: "quota" }], "exception": [new Error("réseau")], "JSON coupé": [{ ok: true, texte: '{"mot":"a","jours":[' }, { ok: true, texte: "null" }], "réponse coupée": [{ ok: true, texte: rep(bonne), coupee: true }, { ok: false, raison: "x" }] } as Record<string, (Reponse | Error)[]>)) await test(`${nom} : la semaine de Pacevo, sans exception`, async () => assert.strictEqual((await joue(l)).r.par, "pacevo"));
  await test("délai dépassé : aucun appel", async () => { const { r, vus } = await joue([], d40, { maintenant: () => 2000 }); assert.strictEqual(r.par, "pacevo"); assert.strictEqual(vus.length, 0); });
  await test("jamais confiés à Claude : mineur, kiné, avis médical, poitrine, cadre de santé, historique court, autre langue", async () => {
    const p = simple(40, 4, { douleurs: [{ zone: "Poitrine", slot: "face:chest", level: 2, date: T0, etat: "actif" }] }), neuf = { ...simple(40), sorties: simple(40).sorties.filter((x) => x.date >= plus(T0, -10)) };
    for (const [d, o] of [[d40, { reserve: { mineur: true } }], [d40, { reserve: { consignesKine: true } }], [d40, { reserve: { avisMedical: true } }], [d40, { reserve: { cadreSante: true } }], [d40, { langue: "de" }], [p, {}], [neuf, {}]] as [Dossier, object][]) { const { r, vus } = await joue([], d, o); assert.strictEqual(r.par, "pacevo"); assert.strictEqual(vus.length, 0); }
  });

  console.log("\n── Pas branché ──");
  await test("aucun fichier de l'application n'appelle ce dossier", () => {
    const vus: string[] = [], va = (p: string) => { for (const n of readdirSync(p)) { const q = join(p, n); if (statSync(q).isDirectory()) { if (!q.endsWith("coach/opus")) va(q); } else if (/\.tsx?$/.test(n) && /coach\/opus|\.\/opus\//.test(readFileSync(q, "utf8"))) vus.push(q); } };
    va(join(process.cwd(), "src")); assert.deepStrictEqual(vus, []);
  });
  console.log(`\n${ok} réussis, ${ko.length} en échec`); if (ko.length) { console.log(ko.join("\n")); process.exit(1); }
}
main();
