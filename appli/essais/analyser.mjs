// Lit le journal d'un essai et dit si les points GPS sont arrivés PENDANT que l'appli était derrière.
// node analyser.mjs <journal> <temoin|vrai> <début arrière-plan ms> <fin ms> <vitesse m/s>
import { readFileSync } from "node:fs";
const [, , fichier, mode, debutS, finS, vitesseS] = process.argv;
const debut = Number(debutS), fin = Number(finS), vitesse = Number(vitesseS);
const lignes = readFileSync(fichier, "utf8").split("\n").flatMap((l) => {
  const i = l.indexOf("ESSAI {"); if (i < 0) return [];
  try { return [JSON.parse(l.slice(i + 6, l.lastIndexOf("}") + 1))]; } catch { return []; }
});
const MARGE = 15_000; // le temps qu'iOS suspende vraiment l'appli
const de = debut + MARGE, duree = (fin - de) / 1000;
const pts = lignes.filter((l) => l.genre === "point");
const avant = pts.filter((l) => l.recu < debut), fond = pts.filter((l) => l.recu >= de && l.recu < fin);
const bat = lignes.filter((l) => l.genre === "battement" && l.recu >= de && l.recu < fin);
const trou = (heures) => { let m = 0, p = de; for (const h of [...heures, fin]) { m = Math.max(m, h - p); p = h; } return Math.round(m / 100) / 10; };
const retards = fond.map((p) => p.recu - p.heureGps).sort((a, b) => a - b);
const r = {
  mode, lignesLues: lignes.length, erreurs: lignes.filter((l) => l.genre === "erreur").map((l) => l.raison),
  pointsAvant: avant.length, secondesDerriere: Math.round(duree), pointsDerriere: fond.length, trouMaxPointsS: trou(fond.map((p) => p.recu)),
  battementsDerriere: bat.length, trouMaxBattementsS: trou(bat.map((p) => p.recu)),
  retardMedianMs: retards[retards.length >> 1] ?? null, retardMaxMs: retards.at(-1) ?? null,
  metresDerriere: fond.length ? fond.at(-1).metres - fond[0].metres : 0, metresAttendus: Math.round(duree * vitesse),
};
console.log(JSON.stringify(r, null, 2));
const refus = [];
// Témoin : iOS coupe la position une fois derrière (« refus ») : c'est l'effet cherché.
if (lignes.some((l) => l.genre === "erreur" && !(mode === "temoin" && l.raison === "refus" && l.recu > debut))) refus.push("erreur GPS");
if (r.pointsAvant < 5) refus.push("le GPS n'a pas démarré au premier plan : essai non concluant");
if (mode === "temoin") {
  if (r.trouMaxPointsS < duree * 0.8) refus.push("le témoin reçoit encore des points derrière : ce simulateur ne suspend pas l'appli, l'essai « vrai » ne prouve rien");
} else {
  if (r.trouMaxPointsS > 20) refus.push(`trou de ${r.trouMaxPointsS} s dans le suivi (20 s = signal dit perdu)`);
  if (Math.abs(r.metresDerriere - r.metresAttendus) > r.metresAttendus * 0.1) refus.push("distance à plus de 10 % de la distance simulée");
}
console.log(refus.length ? `ÉCHEC (${mode}) : ${refus.join(" ; ")}` : `RÉUSSI (${mode})`);
process.exit(refus.length ? 1 : 0);
