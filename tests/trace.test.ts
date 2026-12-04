/**
 * LES DONNÉES D'UN TRACÉ — distance, dénivelé, durée : est-ce qu'on dit vrai ?
 *
 * Demandé par Cyprien le 22/09/2026 : « vérifie que les données sont bonnes quand une
 * personne crée un tracé ». Trois défauts trouvés en lisant le calcul, chacun tenu ici :
 *
 *  1. le D+ additionnait CHAQUE écart positif du modèle d'altitude, bruit compris ;
 *  2. le profil était échantillonné à 100 points quelle que soit la longueur — sur
 *     40 km, une mesure tous les 400 m efface les bosses ;
 *  3. une lecture d'altitude en échec rendait des ZÉROS, affichés comme un fait
 *     (« D+ 0 m », difficulté facile, durée sans pénalité de montée).
 *
 * Et un quatrième, trouvé dans l'itinéraire : le profil OSRM `foot` était utilisé même
 * à vélo.
 *
 *   npx tsx tests/trace.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { denivele, deniveleMesure, BORD_DE_MER_MAX_M, LISSAGE, distanceKm, haversineKm, echantillonner, altitudesAuxSommets, chargerProfil, profilOsrm, SEUIL_M, POINTS_MAX, PAS_CIBLE_M, URL_ALTI_IGN } from "../src/lib/trail/altitude";

/** Le nombre de points d'une requête à l'IGN (corps JSON « lon »/« lat » séparés par « | »). */
const nbPoints = (init?: RequestInit) => String(JSON.parse(String(init?.body ?? "{}")).lat ?? "").split("|").filter(Boolean).length;
const ign = (z: unknown[]) => new Response(JSON.stringify({ elevations: z }), { status: 200 });

let passed = 0; const fails: string[] = [];
function test(nom: string, fn: () => void | Promise<void>) {
  return Promise.resolve().then(fn).then(() => { passed++; console.log("  OK " + nom); }, (e) => { fails.push(`${nom} — ${(e as Error).message}`); console.log("  ✗ " + nom + "\n      " + (e as Error).message); });
}
const codeNu = (p: string) => readFileSync(p, "utf8").replace(/\/\*[\s\S]*?\*\//g, "")
  .split("\n").map((l) => l.replace(/(^|[^:])\/\/.*$/, "$1")).join("\n");

/** Une ligne droite vers l'est, `n` points espacés de `pasM` mètres, à Paris. */
function ligne(n: number, pasM: number) {
  const degParM = 1 / (111_320 * Math.cos((48.85 * Math.PI) / 180));
  return Array.from({ length: n }, (_, i) => ({ lat: 48.85, lng: 2.35 + i * pasM * degParM }));
}

(async () => {
  console.log("\n=== DONNÉES D'UN TRACÉ ===\n");

  await test("la distance est juste : un degré de latitude fait ~111 km, et un aller-retour compte double", () => {
    assert.ok(Math.abs(haversineKm({ lat: 0, lng: 0 }, { lat: 1, lng: 0 }) - 111.19) < 0.1, "1° de latitude ≠ 111,19 km");
    // Paris → Lyon : 392 km à vol d'oiseau (référence géodésique).
    const d = haversineKm({ lat: 48.8566, lng: 2.3522 }, { lat: 45.7640, lng: 4.8357 });
    assert.ok(Math.abs(d - 392) < 4, `Paris–Lyon calculé à ${d.toFixed(0)} km`);
    // Une ligne de 100 points espacés de 50 m fait 4,95 km (99 segments).
    assert.ok(Math.abs(distanceKm(ligne(100, 50)) - 4.95) < 0.02);
    // Un aller-retour : la distance parcourue, pas la distance à vol d'oiseau.
    const aller = ligne(3, 1000);
    assert.ok(Math.abs(distanceKm([...aller, aller[1], aller[0]]) - 4) < 0.02, "un aller-retour doit compter les deux sens");
    assert.equal(distanceKm([]), 0); assert.equal(distanceKm([{ lat: 1, lng: 1 }]), 0);
  });

  await test("le D+ ignore le bruit du modèle d'altitude, mais jamais une vraie côte", () => {
    // Un plat bruité à ±1 m : l'erreur du RGE ALTI de l'IGN (relief du sol au mètre, 28/11/2026 ;
    // l'ancien modèle d'open-meteo bruitait à ±2 m, d'où l'ancien seuil de 5 m). D+ attendu : 0.
    const bruit = Array.from({ length: 200 }, (_, i) => 100 + ((i * 7919) % 3) - 1);
    const { gain } = denivele(bruit);
    assert.equal(gain, 0, `un plat bruité a produit ${gain} m de D+ — c'est le bruit qu'on mesure`);
    // La somme naïve, elle, aurait inventé des centaines de mètres : on le prouve.
    let naif = 0; for (let i = 1; i < bruit.length; i++) if (bruit[i] > bruit[i - 1]) naif += bruit[i] - bruit[i - 1];
    assert.ok(naif > 50, `la somme naïve ne gonfle que de ${naif} m : l'exemple ne prouve rien`);
    // Une vraie côte de 300 m, montée puis descendue : 300 / 300.
    const cote = [...Array.from({ length: 100 }, (_, i) => 100 + i * 3), ...Array.from({ length: 100 }, (_, i) => 400 - i * 3)];
    const c = denivele(cote);
    assert.ok(Math.abs(c.gain - 297) <= 6, `côte de 300 m mesurée à ${c.gain} m`);
    assert.ok(Math.abs(c.perte - 297) <= 6, `descente de 300 m mesurée à ${c.perte} m`);
    // Deux bosses de 20 m comptent, une ondulation de 2 m non (elle est sous le seuil) ; un talus
    // de 3 m, si : c'est du vrai relief, qu'un coureur monte.
    assert.equal(denivele([0, 20, 0, 20, 0]).gain, 40);
    assert.equal(denivele([0, 2, 0, 2, 0]).gain, 0);
    assert.equal(denivele([0, 3, 0, 3, 0]).gain, 6);
    assert.ok(SEUIL_M >= 3 && SEUIL_M <= 10, "le seuil d'hystérésis a quitté la plage raisonnable");
    assert.deepEqual(denivele([]), { gain: 0, perte: 0 });
    assert.deepEqual(denivele([42]), { gain: 0, perte: 0 });
  });

  await test("l'échantillonnage suit la LONGUEUR du parcours, à pas régulier, même entre deux sommets éloignés", () => {
    // 3 km au pas de 10 m : ~301 points, pas 100 sur toute la trace.
    const court = ligne(600, 5);
    const e = echantillonner(court);
    assert.ok(e.points.length >= 295 && e.points.length <= 305, `${e.points.length} mesures sur 3 km`);
    // Un tracé SIMPLIFIÉ (deux sommets à 2 km l'un de l'autre) : on mesure entre les deux, tous les 10 m.
    const deux = ligne(2, 2000);
    const d = echantillonner(deux);
    assert.ok(d.points.length >= 195, `${d.points.length} mesures sur une ligne droite de 2 km : les bosses entre deux sommets disparaissent`);
    for (let k = 1; k < d.abscisses.length; k++) assert.ok(d.abscisses[k] - d.abscisses[k - 1] <= PAS_CIBLE_M + 0.01, "un pas dépasse le pas cible");
    // 80 km : plafonné à la limite d'une requête de l'IGN.
    const long = ligne(8001, 10);
    assert.equal(echantillonner(long).points.length, POINTS_MAX);
    assert.ok(PAS_CIBLE_M <= 25, "le pas est remonté : les petites bosses disparaissent");
    // Extrémités toujours incluses.
    const x = echantillonner(court);
    assert.deepEqual(x.points[0], court[0]);
    assert.ok(Math.abs(x.points[x.points.length - 1].lng - court[court.length - 1].lng) < 1e-9);
  });

  await test("les altitudes mesurées sont réétalées sur chaque sommet du tracé, par la distance parcourue", () => {
    const pts = ligne(5, 100); // 0, 100, 200, 300, 400 m
    assert.deepEqual(altitudesAuxSommets(pts, [0, 400], [100, 140]).map((z) => Math.round(z * 10) / 10), [100, 110, 120, 130, 140]);
    // Entrées incohérentes : rien plutôt que n'importe quoi.
    assert.deepEqual(altitudesAuxSommets(pts, [0, 400], [100]), []);
    assert.deepEqual(altitudesAuxSommets(pts, [], []), []);
  });

  await test("hors couverture (-99999) : au-delà d'un point sur dix, ou un trou d'un seul tenant, le dénivelé n'est pas connu", () => {
    assert.deepEqual(deniveleMesure([10, 20, null, 30]), null, "un quart des altitudes manque : le D+ serait sous-estimé");
    const d = deniveleMesure([...Array.from({ length: 19 }, (_, i) => i * 2), null]);
    assert.ok(d && d.gain === 36 && d.min === 0 && d.max === 36, JSON.stringify(d));
    // 9 % de trous, mais d'UN SEUL TENANT au milieu d'une côte (une frontière) : la côte disparaîtrait.
    const cote = Array.from({ length: 100 }, (_, i) => (i >= 45 && i < 54 ? null : i * 5));
    assert.equal(deniveleMesure(cote), null, "un bloc de 9 points sans altitude recolle ses bords et saute la côte");
    // Les mêmes 9 % ÉPARPILLÉS (points isolés) : mesuré.
    const epars = Array.from({ length: 100 }, (_, i) => (i % 11 === 5 ? null : i * 5));
    assert.ok(deniveleMesure(epars), "des trous isolés empêchent toute mesure");
  });

  await test("un trou au niveau de la mer (jetée, plage, estuaire) ne bloque pas la mesure ; le même trou en montagne, si", () => {
    // Audit du 28/11/2026 : 26 sentiers du littoral restaient « non remesurés » pour une jetée de 40 m.
    // Un plat côtier à 3 m, puis une montée à 40 m ; 8 points sans altitude sur la jetée, bords à 2 et 3 m.
    const littoral = Array.from({ length: 100 }, (_, i) => (i >= 20 && i < 28 ? null : i < 60 ? (i % 2 ? 2 : 3) : 3 + (i - 60)));
    const m = deniveleMesure(littoral);
    assert.ok(m, "un trou entre deux bords au niveau de la mer empêche toute mesure");
    assert.ok(Math.abs(m.gain - 39) <= 2, `la montée de fin de parcours (de 3 à 42 m) n'est pas comptée : ${m.gain}`);
    // Trou au bout du tracé (le bac de l'estuaire), bord à 4 m : mesuré aussi.
    assert.ok(deniveleMesure([...Array.from({ length: 95 }, () => 4), null, null, null, null, null]), "un trou final au bord de l'eau bloque la mesure");
    // Le même trou de 8 points entre deux bords à 300 m (un col, une frontière) : toujours refusé.
    const col = Array.from({ length: 100 }, (_, i) => (i >= 20 && i < 28 ? null : 300));
    assert.equal(deniveleMesure(col), null, "un trou en altitude est recollé : une côte peut disparaître");
    // Un seul bord au niveau de la mer ne suffit pas (le tracé monte peut-être dans le trou).
    const monte = Array.from({ length: 100 }, (_, i) => (i >= 20 && i < 28 ? null : i < 20 ? 2 : 80));
    assert.equal(deniveleMesure(monte), null, "un trou qui part de la plage et finit à 80 m est recollé");
    assert.ok(BORD_DE_MER_MAX_M <= 15, "« niveau de la mer » au-delà de 15 m : des trous en falaise seraient recollés");
    // Un trou « en mer » de 600 m entre deux plages : il peut cacher une falaise (relecture du 28/11/2026).
    const falaise = [...Array.from({ length: 470 }, () => 2), ...Array.from({ length: 60 }, () => null), ...Array.from({ length: 470 }, () => 3)]; // 6 % de trous
    assert.equal(deniveleMesure(falaise), null, "un trou de 600 m entre deux plages est recollé : une falaise peut disparaître");
  });

  await test("le pont, le fossé, la digue : un pic d'un ou deux points n'est pas une côte (médiane sur ~50 m)", () => {
    // Un plat à 20 m traversé par un pont : le sol au mètre plonge de 8 m sur 2 points (la rivière).
    const pont = Array.from({ length: 100 }, (_, i) => (i === 50 || i === 51 ? 12 : 20));
    assert.equal(deniveleMesure(pont)!.gain, 0, "le fond de la rivière sous le pont compte comme une côte");
    // Une vraie bosse de 8 m sur 100 m (10 points) reste comptée.
    const bosse = Array.from({ length: 100 }, (_, i) => (i >= 45 && i < 55 ? 28 : 20));
    assert.equal(deniveleMesure(bosse)!.gain, 8, "une vraie bosse est effacée par le lissage");
    assert.ok(LISSAGE >= 1 && LISSAGE <= 3, "le lissage dépasse ~70 m : les vraies bosses disparaîtraient");
  });

  await test("un refus passager (502, 504, coupure réseau) est réessayé une fois ; un refus définitif (400), non", async () => {
    for (const statut of [502, 504]) {
      let appels = 0;
      const f = (async (_u: string, init?: RequestInit) => { appels++; return appels === 1 ? new Response("", { status: statut }) : ign(new Array(nbPoints(init)).fill(50)); }) as unknown as typeof fetch;
      assert.ok(await chargerProfil(ligne(10, 100), { fetch: f, pauseMs: 1 }), `un ${statut} fait perdre l'altitude`);
      assert.equal(appels, 2);
    }
    let reseau = 0;
    const coupe = (async (_u: string, init?: RequestInit) => { reseau++; if (reseau === 1) throw new TypeError("Failed to fetch"); return ign(new Array(nbPoints(init)).fill(50)); }) as unknown as typeof fetch;
    assert.ok(await chargerProfil(ligne(10, 100), { fetch: coupe, pauseMs: 1 }), "une coupure réseau fait perdre l'altitude");
    let refus = 0;
    const r400 = (async () => { refus++; return new Response("", { status: 400 }); }) as unknown as typeof fetch;
    assert.equal(await chargerProfil(ligne(10, 100), { fetch: r400, pauseMs: 1 }), null);
    assert.equal(refus, 1, "un refus définitif est réessayé");
  });

  await test("sans relief connu (hors de France), ni durée estimée ni difficulté : ni à l'écran, ni enregistrées", () => {
    const tb = codeNu("src/components/trail/TrailBuilder.tsx");
    assert.match(tb, /const reliefConnu = profil !== null && !altitudeIndispo;/);
    assert.match(tb, /const durationMin: number \| null = [^;]*\(reliefConnu \|\| manualSpeed !== null\)[^;]*: distance > 0 \? null : 0;/, "une durée de plat est estimée sans relief");
    assert.match(tb, /const difficulty: string \| null = !reliefConnu \? null/, "une difficulté « verte » est supposée sans relief");
    assert.match(tb, /durationMin === null \? "—" : formatDuration\(durationMin\)/, "l'écran affiche une durée inventée");
    const api = codeNu("src/app/api/routes/route.ts");
    assert.ok(!/difficulty \|\| "green"/.test(api), "l'enregistrement remet « facile » à un relief inconnu");
    assert.match(api, /duration_min: typeof duration_min === "number" && Number\.isFinite\(duration_min\) \? Math\.round\(duration_min\) : null/);
    const sql = readFileSync("supabase/migrations/043_parcours_relief_inconnu.sql", "utf8");
    for (const c of ["elevation_gain_m", "duration_min", "difficulty"]) assert.match(sql, new RegExp(`alter column ${c} drop not null`), `${c} reste obligatoire : l'enregistrement en ligne échoue`);
  });

  await test("une lecture d'altitude en échec rend `null` — jamais un profil plat inventé", async () => {
    const pts = ligne(10, 100);
    const echecs: ((u: string, init?: RequestInit) => Promise<Response>)[] = [
      async () => new Response("", { status: 500 }),
      async () => new Response(JSON.stringify({}), { status: 200 }),
      async () => ign([1, 2]),                                                                    // longueur ≠
      async (_u, init) => ign(new Array(nbPoints(init)).fill(null)),
      async (_u, init) => ign(new Array(nbPoints(init)).fill(-99999)),                             // hors de France
      async () => { throw new Error("réseau coupé"); },
    ];
    for (const f of echecs) {
      const r = await chargerProfil(pts, { fetch: f as unknown as typeof fetch });
      assert.equal(r, null, "un échec de lecture a produit un profil — donc un D+ inventé");
    }
    // Cas normal : le profil sort, avec le D+ calculé au seuil.
    const ok = await chargerProfil(pts, {
      fetch: (async (u: string, init?: RequestInit) => {
        assert.equal(u, URL_ALTI_IGN, "l'altitude n'est plus lue à l'IGN");
        assert.match(String(init?.body), /"resource":"ign_rge_alti_wld"/, "pas le RGE ALTI (relief du sol)");
        return ign(Array.from({ length: nbPoints(init) }, (_, i) => 100 + i * 10));
      }) as unknown as typeof fetch,
    });
    assert.ok(ok, "un profil valide a été refusé");
    assert.equal(ok!.altitudes.length, pts.length);
    assert.ok(ok!.gain > 0 && ok!.perte === 0, `montée régulière : gain ${ok!.gain}, perte ${ok!.perte}`);
    assert.equal(ok!.min, 100);
  });

  await test("un parcours est lu en UNE requête à l'IGN (5 000 points au plus)", async () => {
    const appels: number[] = [];
    await chargerProfil(ligne(4000, 10), { // 40 km → 4 000 mesures au pas de 10 m
      fetch: (async (_u: string, init?: RequestInit) => { const n = nbPoints(init); appels.push(n); return ign(new Array(n).fill(200)); }) as unknown as typeof fetch,
    });
    assert.equal(appels.length, 1, `${appels.length} requête(s) pour 40 km`);
    assert.ok(appels[0] >= 3900 && appels[0] <= POINTS_MAX, `${appels[0]} points`);
  });

  await test("la Citadelle de Lille : le relief du sol (17 à 22 m) ne fait pas 138 m de D+", () => {
    // Altitudes IGN RGE ALTI relevées le 28/11/2026 au pas de 10 m sur « Autour de la Citadelle »
    // ramenées à un motif : un plat à 17-22 m qui ondule de 1 à 2 m (talus, remparts, ponts).
    const z = Array.from({ length: 540 }, (_, i) => 19 + 2 * Math.sin(i / 9) + 0.5 * Math.sin(i * 1.7));
    const { gain } = denivele(z);
    assert.ok(gain <= 50, `${gain} m de D+ sur un plat de 5 m d'amplitude`);
    // Le modèle de SURFACE (cimes des arbres) de l'ancien service : 15 → 41 m, des centaines de mètres.
    const surface = z.map((v, i) => v + (Math.sin(i / 4) > 0.3 ? 15 : 0));
    assert.ok(denivele(surface).gain > 138, "l'exemple ne reproduit plus l'erreur constatée");
  });

  await test("plus aucun appel au service d'altitude non commercial (open-meteo) dans le traceur", () => {
    assert.ok(!/open-meteo/.test(codeNu("src/lib/trail/altitude.ts")), "le traceur lit encore l'altitude chez open-meteo (offre gratuite = usage non commercial)");
  });

  await test("l'itinéraire suit le bon profil : à pied à pied, à vélo à vélo", () => {
    assert.equal(profilOsrm("course"), "foot");
    assert.equal(profilOsrm("trail"), "foot");
    assert.equal(profilOsrm("marche"), "foot");
    assert.equal(profilOsrm("velo"), "bike");
    assert.equal(profilOsrm("vtt"), "bike");
    // 27/11/2026 : le calcul vit dans lib/trail/itineraire, qui choisit le SERVEUR selon le
    // profil (le serveur de démonstration d'OSRM ignorait le profil et roulait en voiture).
    const src = codeNu("src/components/trail/TrailBuilder.tsx");
    assert.match(src, /calculerTroncon\(depuis, vers, activity, fetch, utile\)/, "l'itinéraire ne dépend plus de l'activité");
    assert.match(codeNu("src/lib/trail/itineraire.ts"), /return profilOsrm\(activite\) === "bike"/, "le serveur ne dépend plus du profil : un parcours vélo suivrait les sentiers piétons");
  });

  await test("le constructeur utilise ce calcul, et dit quand l'altitude manque", () => {
    const src = codeNu("src/components/trail/TrailBuilder.tsx");
    assert.match(src, /chargerProfil\(/, "le constructeur ne passe plus par le chargement de profil vérifié");
    assert.ok(!/new Array\(pts\.length\)\.fill\(0\)/.test(src), "le repli « profil plat » (des zéros présentés comme un fait) est revenu");
    assert.match(src, /altitudeIndispo/, "rien n'indique à l'écran que l'altitude n'a pas pu être lue");
    // Le D+ affiché vient du calcul au seuil, pas d'une somme locale.
    assert.ok(!/if \(d > 0\) gain \+= d; else loss \+= -d;/.test(src), "la somme naïve du dénivelé est revenue dans le composant");
  });

  await test("un parcours enregistré ne porte jamais un D+ de 0 inventé", () => {
    const ui = codeNu("src/components/trail/TrailBuilder.tsx");
    assert.match(ui, /elevation_gain_m: altitudeIndispo \? null : elevGain/, "l'enregistrement en ligne écrit 0 m quand l'altitude est inconnue");
    assert.match(ui, /elevation_gain_m: altitudeIndispo \? null : Math\.round\(elevGain\)/, "le repli local écrit 0 m quand l'altitude est inconnue");
    const api = codeNu("src/app/api/routes/route.ts");
    assert.ok(!/elevation_gain_m: Math\.round\(elevation_gain_m\),/.test(api), "`Math.round(null)` vaut 0 : la route écrirait un parcours plat");
    assert.match(api, /Number\.isFinite\(elevation_gain_m\) \? Math\.round\(elevation_gain_m\) : null/);
  });

  await test("la carte tient dans un téléphone : plein écran, commandes à portée du pouce, attribution visible", () => {
    const ui = codeNu("src/components/trail/TrailBuilder.tsx");
    // Plein écran : la boîte de 68 % de hauteur avec les marges de la page a disparu.
    assert.ok(!/h-\[68vh\] min-h-\[460px\]/.test(ui), "la carte est revenue dans sa boîte de 68 % de hauteur");
    // 27/11/2026 (« comme Enregistrer ») : en grand d'office sur téléphone, toute la largeur
    // et la hauteur de la fenêtre sinon ; commandes en colonne et dans le tiroir du bas.
    assert.match(ui, /-mx-3 h-\[calc\(100dvh-12rem\)\]/, "la carte ne prend plus la largeur et la hauteur de l'écran");
    assert.match(ui, /"fixed inset-0 z-\[2000\] overflow-hidden bg-white"/, "la carte ne passe plus en grand");
    assert.ok(!/absolute left-3 right-3 top-3/.test(ui), "une barre d'outils flotte de nouveau en haut de la carte");
    assert.match(ui, /setFeuille\("reglages"\)/, "les réglages ne s'ouvrent plus en feuille");
    // ⚠️ Le fond de la barre doit être une classe qui EXISTE : `bg-white/97` ne produit
    // aucun CSS (hors échelle Tailwind) et la barre s'affichait transparente.
    // Le contrôle porte sur le CODE (commentaires retirés) : la phrase qui raconte le
    // piège cite la classe fautive, et doit pouvoir continuer à le faire.
    const classes = [...ui.matchAll(/className="([^"]*)"/g)].map((m) => m[1]).join(" ");
    const horsEchelle = [...classes.matchAll(/bg-white\/(\d+)/g)].map((m) => Number(m[1])).filter((n) => n % 5 !== 0);
    assert.deepEqual(horsEchelle, [], `opacité(s) hors échelle Tailwind : ${horsEchelle.join(", ")} — ces classes ne produisent AUCUN CSS`);
    // L'attribution des cartes est obligatoire : elle remonte au-dessus de la barre.
    const css = readFileSync("src/app/globals.css", "utf8");
    assert.match(css, /\.leaflet-bottom \{ bottom: 64px; \}/, "l'attribution OpenStreetMap repasse sous la barre du pouce");
    assert.match(css, /\.leaflet-control-zoom \{ display: none; \}/, "les boutons +/− de Leaflet reviennent gêner le pouce");
    // La vue relief : même traitement, et MapLibre préchargé pendant qu'on construit.
    assert.match(codeNu("src/components/trail/Relief3D.tsx"), /-mx-3 overflow-hidden border-y/, "la vue relief est revenue dans son hublot");
    assert.match(codeNu("src/components/trail/TrailModes.tsx"), /void import\("\.\/Relief3D"\)/, "MapLibre n'est plus préchargé : 1 Mo à télécharger au clic sur « Vue relief »");
  });

  console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
  if (fails.length) process.exit(1);
})();
