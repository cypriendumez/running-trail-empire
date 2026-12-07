/**
 * L'ORGANIGRAMME DE L'ÉQUIPE D'AGENTS — né d'un brouillon qui ne collait pas au dépôt (09/11/2026).
 *
 * Le document de départ affirmait que les agents n°2 à 70 étaient « déjà codés » dans des fichiers
 * (il n'en existe aucun : ils vivent dans le tableau de `ops/CONSTITUTION.md`), déclarait onze
 * directeurs « ACTIFS » sans qu'aucune routine ne les appelle, donnait à chacun sa routine (dont
 * trois quotidiennes, sur un quota déjà saturé) et voulait un registre TypeScript dans l'application.
 * Une hiérarchie recopiée à plusieurs endroits dérive à la première modification. Ce test impose UNE
 * source (`ops/direction/README.md`), la confronte aux numéros et aux noms gelés de la constitution,
 * et vérifie que chaque fiche de direction existe au format des sous-agents du dépôt, nomme chacun de
 * ses agents et garde sa règle d'arrêt (« Rien ne part sans le GO de Cyprien Dumez. »).
 */
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";

let passed = 0; const fails: string[] = [];
function test(nom: string, fn: () => void) {
  try { fn(); passed++; console.log(`  OK ${nom}`); }
  catch (e) { fails.push(`${nom} — ${(e as Error).message}`); console.log(`  ✗ ${nom}`); }
}

const README = readFileSync("ops/direction/README.md", "utf8");
const CONSTITUTION = readFileSync("ops/CONSTITUTION.md", "utf8");
const EN_TETE = "| n° | Agent | Pôle | Rend compte à | Statut réel (09/11/2026) | Où il s'exécute |";
const SENTINELLE = "Rien ne part sans le GO de Cyprien Dumez.";
const STATUTS = ["ACTIF", "VAGUE 2", "EN ATTENTE", "APP", "FUSIONNÉ", "DÉFINI"];
const FUSIONS: Record<number, string> = {
  38: "@ToolBuilder → @Magnet", 43: "@StravaGhost → @Trophy", 54: "@B2BCoachLink → @PacerB2B",
  56: "@PromptOptimizer → @PromptEvolver", 57: "@LocaleLocalization → @Polyglot", 60: "@RefundBot → @Percepteur",
};
const DIRECTEURS: Array<[number, string, string]> = [
  [72, "@Strategos", "A"], [73, "@Chancelier", "B"], [74, "@HeadCoach", "C"], [75, "@Architect", "D"],
  [76, "@Maestro", "E"], [77, "@Mercator", "F"], [78, "@Alliance", "G"], [79, "@Trésorier", "H"],
  [80, "@Oracle", "I"], [81, "@Conductor", "J"],
];

type Ligne = { numero: number | null; agent: string; pole: string; rendCompteA: string; statut: string; ou: string };

/** Le tableau des 84 numéros + @Vigie, tel que le README l'écrit. Une colonne de plus ou de moins = défaut. */
function lireTableau(): Ligne[] {
  const lignes = README.split("\n");
  const debut = lignes.indexOf(EN_TETE);
  assert.ok(debut >= 0, "l'en-tête du tableau des numéros a changé : ce test ne le lit plus");
  const out: Ligne[] = [];
  for (let i = debut + 2; i < lignes.length && lignes[i].startsWith("|"); i++) {
    const c = lignes[i].split("|").slice(1, -1).map((s) => s.trim());
    assert.equal(c.length, 6, `ligne ${i + 1} du tableau : ${c.length} colonnes au lieu de 6`);
    const numero = c[0] === "—" ? null : Number(c[0]);
    assert.ok(numero === null || Number.isInteger(numero), `ligne ${i + 1} : numéro « ${c[0]} » illisible`);
    out.push({ numero, agent: c[1], pole: c[2], rendCompteA: c[3], statut: c[4], ou: c[5] });
  }
  return out;
}
const TABLEAU = lireTableau();
const numerotees = TABLEAU.filter((l) => l.numero !== null);
const parNumero = new Map(numerotees.map((l) => [l.numero as number, l]));
/** « A. Direction et amélioration » → « A » ; les deux lignes de direction générale gardent « Direction ». */
const lettre = (pole: string) => (pole === "Direction" ? "Direction" : pole[0]);
/** « @Trésorier » → « tresorier » : le nom de fichier du sous-agent. */
const slug = (handle: string) => handle.replace("@", "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const nomme = (texte: string, handle: string) => new RegExp(`${handle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![A-Za-z0-9À-ÿ])`).test(texte);

test("91 numéros, de 1 à 91, chacun une fois, et aucun handle en double", () => {
  const nums = numerotees.map((l) => l.numero as number).sort((a, b) => a - b);
  assert.deepEqual(nums, Array.from({ length: 91 }, (_, i) => i + 1), "numérotation incomplète ou en double");
  const handles = TABLEAU.map((l) => l.agent);
  assert.equal(new Set(handles).size, handles.length, "un agent apparaît deux fois");
});

test("les numéros et les noms de 1 à 70 sont ceux de l'index de la constitution (texte gelé)", () => {
  // L'index de la section 8 (« 01 `@Nexus` (V1) · 02 `@Cortex` (V2) · … ») est la liste de référence du
  // fondateur. Les STATUTS y sont figés au 08/11 et vivent désormais dans le README ; les NUMÉROS et les
  // NOMS, eux, ne bougent jamais : le README ne peut pas s'en écarter.
  const index = CONSTITUTION.split("### Index séquentiel complet")[1];
  assert.ok(index, "l'index séquentiel de la constitution a disparu");
  const entrees = [...index.matchAll(/(?:^|· )(\d{2}) `(@[^`]+)` \(([^)]+)\)/gm)];
  assert.equal(entrees.length, 70, `${entrees.length} entrées lues dans l'index au lieu de 70`);
  for (const [, n, handle] of entrees) {
    const ligne = parNumero.get(Number(n));
    assert.ok(ligne, `n°${n} absent du README`);
    assert.equal(ligne.agent, handle.replace("->", " → "), `n°${n} : « ${ligne.agent} » dans le README, « ${handle} » dans la constitution`);
  }
});

test("les six fusions de la constitution, et aucune autre", () => {
  const fusionnees = numerotees.filter((l) => l.statut.startsWith("FUSIONNÉ"));
  assert.deepEqual(fusionnees.map((l) => l.numero).sort(), Object.keys(FUSIONS).map(Number).sort());
  for (const l of fusionnees) {
    assert.equal(l.agent, FUSIONS[l.numero as number], `n°${l.numero}`);
    assert.equal(l.rendCompteA, "(fusion)", `n°${l.numero} : un numéro fusionné ne rend compte à personne`);
    const cible = l.agent.split("→")[1].trim();
    const ligneCible = numerotees.find((x) => x.agent === cible);
    assert.ok(ligneCible, `${cible}, cible de la fusion n°${l.numero}, est absent du tableau`);
    assert.equal(lettre(ligneCible.pole), lettre(l.pole), `n°${l.numero} et ${cible} ne sont pas dans le même pôle`);
  }
});

test("chaque statut commence par l'un des six statuts connus", () => {
  for (const l of TABLEAU) {
    assert.ok(STATUTS.some((s) => l.statut.startsWith(s)), `${l.agent} : statut « ${l.statut} » inconnu`);
  }
});

test("la chaîne de direction : n°1 → Cyprien Dumez, n°71 → @Nexus, n°72 à 81 → @Atlas", () => {
  assert.equal(parNumero.get(1)!.agent, "@Nexus");
  assert.equal(parNumero.get(1)!.rendCompteA, "Cyprien Dumez");
  assert.equal(parNumero.get(71)!.agent, "@Atlas");
  assert.equal(parNumero.get(71)!.rendCompteA, "@Nexus");
  for (let n = 72; n <= 81; n++) assert.equal(parNumero.get(n)!.rendCompteA, "@Atlas", `n°${n} ne rend pas compte à @Atlas`);
});

test("les dix directeurs portent les pôles A à J, dans l'ordre des numéros", () => {
  for (const [n, handle, pole] of DIRECTEURS) {
    const l = parNumero.get(n)!;
    assert.equal(l.agent, handle, `n°${n}`);
    assert.equal(lettre(l.pole), pole, `${handle} : pôle « ${l.pole} » au lieu de ${pole}`);
  }
});

test("tout agent numéroté rend compte au directeur de son pôle, et à lui seul", () => {
  const directeurParPole = new Map(DIRECTEURS.map(([, h, p]) => [p, h]));
  let verifies = 0;
  for (const l of numerotees) {
    const n = l.numero as number;
    if (n === 1 || (n >= 71 && n <= 81) || l.statut.startsWith("FUSIONNÉ")) continue;
    const attendu = directeurParPole.get(lettre(l.pole));
    assert.ok(attendu, `${l.agent} : pôle « ${l.pole} » sans directeur`);
    assert.equal(l.rendCompteA, attendu, `${l.agent} (n°${n}) rend compte à ${l.rendCompteA}, pas à ${attendu}`);
    verifies++;
  }
  assert.equal(verifies, 73, `${verifies} agents vérifiés au lieu de 73 (64 postes moins @Nexus, plus @Cartographe n°82, @Dossard n°83, @Themis n°84 et le studio vidéo n°85 à 91)`);
});

test("@Vigie, hors numérotation, rend compte à @Architect dans le pôle D", () => {
  const sansNumero = TABLEAU.filter((l) => l.numero === null);
  assert.equal(sansNumero.length, 1, "une seule unité hors numérotation : @Vigie");
  assert.equal(sansNumero[0].agent, "@Vigie");
  assert.equal(lettre(sansNumero[0].pole), "D");
  assert.equal(sansNumero[0].rendCompteA, "@Architect");
  assert.ok(sansNumero[0].statut.startsWith("ACTIF"), "@Vigie tourne (GitHub Actions + UptimeRobot)");
});

test("un directeur n'est ACTIF que dans une routine nommée ; sinon il est DÉFINI", () => {
  // ⚠️ Le brouillon d'origine déclarait les onze « ACTIFS » alors qu'aucune routine ne les appelait.
  // Un directeur actif nomme la routine qui l'exécute ; un directeur sans routine est « défini ».
  for (let n = 71; n <= 81; n++) {
    const l = parNumero.get(n)!;
    assert.match(l.statut, /^(DÉFINI|ACTIF \(dans [^)]+\))/, `${l.agent} : « ${l.statut} »`);
  }
});

test("les douze fiches de direction existent au format des sous-agents du dépôt", () => {
  for (const n of [1, 71, 72, 73, 74, 75, 76, 77, 78, 79, 80, 81]) {
    const l = parNumero.get(n)!;
    const chemin = `.claude/agents/${slug(l.agent)}.md`;
    assert.ok(existsSync(chemin), `${l.agent} : fiche ${chemin} absente`);
    const fiche = readFileSync(chemin, "utf8");
    assert.ok(fiche.startsWith("---\n"), `${chemin} : pas de frontmatter`);
    const frontmatter = fiche.split("\n---\n")[0];
    assert.match(frontmatter, new RegExp(`^name: ${slug(l.agent)}$`, "m"), `${chemin} : name ≠ ${slug(l.agent)}`);
    assert.match(frontmatter, /^description: \S/m, `${chemin} : description absente`);
    assert.match(frontmatter, /^tools: Read, Grep, Glob, Bash$/m, `${chemin} : un directeur lit, il n'écrit pas`);
    assert.match(frontmatter, /^model: (opus|sonnet|haiku|inherit)$/m, `${chemin} : modèle inconnu`);
    assert.ok(fiche.includes(SENTINELLE), `${chemin} : la règle d'arrêt « ${SENTINELLE} » a disparu`);
    assert.ok(fiche.includes(`n°${n}`), `${chemin} : la fiche ne porte pas son numéro n°${n}`);
  }
});

test("la fiche de chaque directeur nomme chacun de ses agents, numéros fusionnés compris", () => {
  for (const [n, handle] of DIRECTEURS) {
    const fiche = readFileSync(`.claude/agents/${slug(handle)}.md`, "utf8");
    const encadres = TABLEAU.filter((l) => l.rendCompteA === handle).map((l) => l.agent);
    assert.ok(encadres.length > 0, `${handle} n'encadre personne dans le README`);
    for (const a of encadres) assert.ok(nomme(fiche, a), `${handle} (n°${n}) : sa fiche ne nomme pas ${a}`);
    for (const [numFusion, libelle] of Object.entries(FUSIONS)) {
      const [absorbe, cible] = libelle.split(" → ");
      if (encadres.includes(cible)) {
        assert.ok(nomme(fiche, absorbe), `${handle} : sa fiche ne nomme pas ${absorbe} (n°${numFusion}, absorbé par ${cible})`);
      }
    }
  }
  const atlas = readFileSync(".claude/agents/atlas.md", "utf8");
  for (const [, handle] of DIRECTEURS) assert.ok(nomme(atlas, handle), `@Atlas : sa fiche ne nomme pas ${handle}`);
  assert.ok(nomme(readFileSync(".claude/agents/nexus.md", "utf8"), "@Atlas"), "@Nexus : sa fiche ne nomme pas @Atlas");
});

test("les textes de routines appellent des sous-agents qui existent, et chaque directeur « à brancher » en a un", () => {
  const dossier = "ops/direction/routines";
  const fichiers = readdirSync(dossier).filter((f) => f.endsWith(".md") && f !== "README.md");
  assert.ok(fichiers.length >= 7, `${fichiers.length} texte(s) de routine, 7 attendus au moins`);
  const appeles = new Set<string>();
  for (const f of fichiers) {
    const texte = readFileSync(`${dossier}/${f}`, "utf8");
    // Le nom peut passer à la ligne suivante d'une citation Markdown (« `subagent_type`\n> `mercator` »).
    const noms = [...texte.matchAll(/`subagent_type`\s+(?:>\s+)?`([a-z]+)`/g)].map((m) => m[1]);
    assert.ok(noms.length > 0, `${f} n'appelle aucun sous-agent`);
    for (const nom of noms) {
      assert.ok(existsSync(`.claude/agents/${nom}.md`), `${f} appelle « ${nom} », qui n'existe pas dans .claude/agents/`);
      appeles.add(nom);
    }
  }
  for (let n = 71; n <= 81; n++) {
    const l = parNumero.get(n)!;
    if (/^DÉFINI, (à brancher|branché)/.test(l.statut) || /^ACTIF \(dans/.test(l.statut)) {
      assert.ok(appeles.has(slug(l.agent)), `${l.agent} est « ${l.statut} » mais aucun texte de routine n'appelle « ${slug(l.agent)} »`);
    }
  }
});

test("l'état et la constitution renvoient à l'organigramme du dépôt", () => {
  assert.ok(readFileSync("ops/STATE.md", "utf8").includes("ops/direction/README.md"), "ops/STATE.md ne renvoie pas à ops/direction/README.md");
  assert.ok(CONSTITUTION.includes("15. **Direction (09/11/2026)**"), "la correction en vigueur n°15 a disparu de la constitution");
  assert.ok(CONSTITUTION.includes("ops/direction/README.md"), "la constitution ne renvoie pas à ops/direction/README.md");
});

test("@Cartographe (n°82) : sa fiche, sa méthode et sa routine gardent les règles d'une application VENDUE", () => {
  // Demandé par Cyprien le 28/11/2026 : « chercher les parcours sur tous les sites où on a le droit et qui sont
  // légaux ; n'oublie jamais que je vais commercialiser mon application ». Une exclusion qui disparaît de la
  // fiche, de la méthode ou du texte de la routine laisse entrer une source interdite sans que rien ne rougisse.
  const l = parNumero.get(82)!;
  assert.equal(l.agent, "@Cartographe");
  assert.equal(lettre(l.pole), "I", "@Cartographe est dans le pôle I (données)");
  assert.equal(l.rendCompteA, "@Oracle");
  const fiche = readFileSync(".claude/agents/cartographe.md", "utf8");
  assert.match(fiche.split("\n---\n")[0], /^name: cartographe$/m, "fiche : name ≠ cartographe");
  assert.ok(fiche.includes("n°82") && fiche.includes(SENTINELLE), "fiche : numéro ou règle d'arrêt absents");
  // Chaque règle est ancrée sur sa PHRASE entière, dans chaque fichier où elle est écrite (relecture du
  // 28/11/2026 : un simple mot cherché n'importe où laissait passer « CC BY-NC acceptée » ou « Tu fusionnes »).
  const plat = (t: string) => t.replace(/^> ?/gm, "").replace(/\s+/g, " ");
  const methode = plat(readFileSync("ops/parcours/README.md", "utf8"));
  const routine = plat(readFileSync("ops/direction/routines/cartographe.md", "utf8"));
  const ficheP = plat(fiche);
  const exige = (nom: string, texte: string, phrase: string) => assert.ok(texte.includes(phrase), `${nom} : la règle « ${phrase.slice(0, 90)} » a disparu ou changé`);
  const entre = (texte: string, de: string, a: string) => { const i = texte.indexOf(de), j = texte.indexOf(a, i + de.length); assert.ok(i >= 0 && j > i, `bloc « ${de} » introuvable`); return texte.slice(i, j); };
  const EXCLUS = ["FFRandonnée", "Visorando", "AllTrails", "Strava", "Komoot", "Wikiloc", "OpenRunner", "Cirkwi", "Apidae", "Geotrek", "open-meteo"];
  for (const [nom, bloc] of [
    ["méthode", entre(methode, "**Exclus, quelle que soit la page trouvée**", "**Aucune marque**")],
    ["fiche", entre(ficheP, "**Exclus, toujours**", "**Aucune aspiration de site**")],
    ["routine", entre(routine, "Exclus toujours :", "Aucune aspiration de site")],
  ] as const) for (const x of EXCLUS) assert.ok(bloc.includes(x), `${nom} : « ${x} » n'est plus dans la liste des exclus`);
  // La méthode : la table des licences, le doute, l'aspiration, le plafond, les retraits, ce qu'il ne fait jamais.
  for (const phrase of [
    "| CC BY-SA, CC BY-ND, CC BY-NC (et toute clause « non commercial ») | **refusée** |",
    "| CC BY 4.0 | à faire viser par `@Trésorier` avant tout import",
    "| Aucune licence écrite, « tous droits réservés », CGU qui interdisent l'extraction ou la réutilisation | **refusée** |",
    "| API sans licence de réutilisation (Geotrek compris) | **refusée** tant qu'un accord écrit n'est pas arrivé |",
    "| Jeu republié par un tiers (demande CADA, agrégateur, « miroir ») | **refusée** : seul le producteur fait foi |",
    "piste + visa `@Trésorier`, jamais d'import sans ; même règle d'attente que la CC BY 4.0 |",
    "**Jamais de collecte par aspiration** d'un site",
    "Un fichier `robots.txt` qui refuse s'applique.",
    "Le doute ne profite jamais à l'import",
    "au plus 5 000 parcours ajoutés par passage : passe TOUJOURS `--max-ajouts 5000` à l'import",
    "et AUCUN parcours existant retiré, sauf licence retirée (étape 2) ou doublon prouvé par le tracé.",
  ]) exige("méthode", methode, phrase);
  const jamais = entre(methode, "## 3. Ce que @Cartographe ne fait jamais", "Rien ne part sans le GO de Cyprien Dumez.");
  for (const phrase of [
    "- Fusionner, pousser sur `main`, déployer, écrire dans la base de production",
    "- Envoyer un e-mail ou remplir un formulaire de contact à un producteur",
    "- Contourner un refus : identifiant, CAPTCHA, limite de débit, `robots.txt`",
    "- Inventer : un dénivelé, une commune, une distance, une licence.",
  ]) exige("méthode (section 3)", jamais, phrase);
  // La fiche et la routine : les mêmes règles, dans leurs propres mots.
  for (const phrase of [
    "CC BY 4.0 seulement après visa de @Trésorier). Pas de licence écrite = refus. Le doute = refus.",
    "**Aucune aspiration de site**, aucun contournement (identifiant, CAPTCHA, limite de débit, `robots.txt`).",
    "**Tu ne fusionnes rien, tu ne pousses jamais sur `main`, tu ne déploies jamais, tu n'écris dans aucune base, tu n'envoies aucun e-mail et ne remplis aucun formulaire.** Une PR au plus par passage, Niveau 2.",
  ]) exige("fiche", ficheP, phrase);
  for (const phrase of [
    "(CC BY 4.0 seulement après visa de `@Trésorier`). Pas de licence écrite = refus ; le doute = refus.",
    "Aucune aspiration de site, aucun contournement (identifiant, CAPTCHA, limite de débit, `robots.txt`).",
    "Une pull request au plus, Niveau 2. Tu ne fusionnes rien, tu ne pousses jamais sur `main`, tu ne déploies jamais, tu n'écris dans aucune base, tu n'envoies aucun e-mail.",
  ]) exige("routine", routine, phrase);
  for (const [nom, texte] of [["fiche", ficheP], ["méthode", methode], ["routine", routine]] as const) {
    assert.match(texte, /usage commercial/, `${nom} : la condition d'usage commercial a disparu`);
    assert.match(texte, /IGN RGE ALTI/, `${nom} : la seule source d'altitude permise n'est plus écrite`);
  }
  assert.match(routine, /`subagent_type` `tresorier`/, "routine : le visa légal de @Trésorier n'est plus demandé");
  assert.match(routine, /`subagent_type` `oracle`/, "routine : le visa de @Oracle n'est plus demandé");
  // Visa légal du 28/11/2026 : dépôt PUBLIC, pousser c'est rediffuser ; et seul le producteur fait foi.
  exige("méthode", methode, "**Aucune donnée d'une source sans VISA ACCORDÉ de `@Trésorier` ne quitte la machine.**");
  exige("routine", routine, "RETIRE de la branche les parcours et tracés des sources non visées AVANT tout push");
  exige("méthode", methode, "**Le producteur, et lui seul.** Un jeu n'est recevable que si l'organisation qui le PUBLIE est celle qui le PRODUIT");
  exige("méthode", methode, "un jeu où ces lignes ne se distinguent pas est refusé en entier.");
  // Second visa légal : des PREUVES brutes (le directeur n'a pas le web), rien de commité avant le visa, pas de contrat.
  exige("méthode", methode, "Sans dossier, son visa est BLOQUÉ.");
  exige("routine", routine, "sans dossier de preuves, son visa est BLOQUÉ.");
  exige("méthode", methode, "**Rien n'est commité dans `data/` avant le VISA ACCORDÉ de `@Trésorier`.**");
  exige("méthode", methode, "`git rev-list --count origin/main..HEAD` vaut 1");
  exige("méthode (section 3)", jamais, "- Créer un compte ou une clé d'API, « créer une application », accepter des conditions d'utilisation chez un tiers");
  exige("méthode", methode, "**Un producteur qui ne publie aucune date de mise à jour** : pas d'import");
  // Troisième visa : empreinte du diff visé comparée au commit ; CC BY en attente d'une décision de Cyprien.
  exige("méthode", methode, "(les deux vont dans la PR ; si elles diffèrent, rien ne part)");
  exige("méthode", methode, "piste seulement, jamais importée** |");
  exige("méthode", methode, "Tu peux AJOUTER une règle ou une étape ; tu n'en retires ni n'en assouplis aucune de la section 1");
  exige("méthode", methode, "| Licence Ouverte / Etalab 1.0 ou 2.0 | acceptée (citer le producteur ET la date de mise à jour) |");
  // Garde négative : aucune consigne de fusionner ni de déployer, à l'impératif, dans les trois textes.
  for (const [nom, texte] of [["fiche", ficheP], ["méthode", methode], ["routine", routine]] as const) {
    assert.doesNotMatch(texte, /\b(fusionne|d[ée]ploie|merge)(-la| la PR| les PR)\b/i, `${nom} : une consigne de fusionner ou de déployer`);
    assert.doesNotMatch(texte, /gh pr merge|npm run deploie(?!` \(le push ne déploie pas\))|vercel deploy/i, `${nom} : une commande de fusion ou de déploiement`);
  }
  assert.ok(existsSync("ops/parcours/SOURCES.md") && existsSync("ops/parcours/JOURNAL.md"), "registre ou journal absents : l'agent ne garde plus la mémoire de ses passages");
});

test("@Dossard (n°83) : sa fiche, sa méthode et sa routine gardent les règles d'une application VENDUE", () => {
  // Demandé par Cyprien le 29/11/2026 : un agent hebdomadaire pour le calendrier des courses, « en restant dans
  // la légalité ». Comme pour @Cartographe, chaque règle est ancrée sur sa PHRASE, dans chaque fichier.
  const l = parNumero.get(83)!;
  assert.equal(l.agent, "@Dossard");
  assert.equal(lettre(l.pole), "I", "@Dossard est dans le pôle I (données)");
  assert.equal(l.rendCompteA, "@Oracle");
  const plat = (t: string) => t.replace(/^> ?/gm, "").replace(/\s+/g, " ");
  const fiche = readFileSync(".claude/agents/dossard.md", "utf8");
  assert.match(fiche.split("\n---\n")[0], /^name: dossard$/m, "fiche : name ≠ dossard");
  assert.ok(fiche.includes("n°83") && fiche.includes(SENTINELLE), "fiche : numéro ou règle d'arrêt absents");
  const methode = plat(readFileSync("ops/courses/README.md", "utf8"));
  const routine = plat(readFileSync("ops/direction/routines/dossard.md", "utf8"));
  const ficheP = plat(fiche);
  const exige = (nom: string, texte: string, phrase: string) => assert.ok(texte.includes(phrase), `${nom} : la règle « ${phrase.slice(0, 90)} » a disparu ou changé`);
  for (const [nom, texte] of [["fiche", ficheP], ["méthode", methode], ["routine", routine]] as const) {
    assert.match(texte, /usage commercial/, `${nom} : la condition d'usage commercial a disparu`);
    assert.match(texte, /L342-1/, `${nom} : le droit des bases de données n'est plus écrit`);
    for (const x of ["Klikego", "Njuko", "running.life", "FFA"]) assert.ok(texte.includes(x), `${nom} : « ${x} » n'est plus refusé`);
    assert.match(texte, /finishers\.com/, `${nom} : la règle sur finishers.com a disparu`);
    assert.doesNotMatch(texte, /\b(fusionne|d[ée]ploie|merge)(-la| la PR| les PR)\b/i, `${nom} : une consigne de fusionner ou de déployer`);
    assert.doesNotMatch(texte, /gh pr merge|vercel deploy/i, `${nom} : une commande de fusion ou de déploiement`);
  }
  exige("fiche", ficheP, "**Tu ne fusionnes rien, tu ne pousses jamais sur `main`, tu ne déploies jamais, tu n'écris dans aucune base, tu n'envoies aucun e-mail et ne remplis aucun formulaire.**");
  exige("fiche", ficheP, "Pas de licence écrite = refus. Le doute = refus.");
  exige("routine", routine, "Une pull request au plus, Niveau 2. Tu ne fusionnes rien, tu ne pousses jamais sur `main`, tu ne déploies jamais, tu n'écris dans aucune base, tu n'envoies aucun e-mail.");
  exige("routine", routine, "sans dossier de preuves, son visa est BLOQUÉ.");
  exige("méthode", methode, "Le doute ne profite jamais à l'import");
  exige("méthode", methode, "- Fusionner, pousser sur `main`, déployer, écrire dans la base de production");
  exige("méthode", methode, "**Jamais d'aspiration** d'un site, jamais de contournement");
  assert.match(routine, /`subagent_type` `tresorier`/, "routine : le visa légal de @Trésorier n'est plus demandé");
  assert.match(routine, /`subagent_type` `oracle`/, "routine : le visa de @Oracle n'est plus demandé");
  assert.ok(existsSync("ops/courses/SOURCES.md") && existsSync("ops/courses/JOURNAL.md"), "registre ou journal absents");
});

test("@Themis (n°84) : le juriste en chef lit sans écrire, cite ses textes, et son veto n'est pas levé par @Trésorier", () => {
  // Demandé par Cyprien le 30/11/2026 : « un agent qui s'occupe de toute la légalité […] comme un avocat ou un
  // juge », après que le calendrier a affiché 14 239 courses reprises sans licence et que c'est LUI qui l'a vu.
  const l = parNumero.get(84)!;
  assert.equal(l.agent, "@Themis");
  assert.equal(lettre(l.pole), "H", "@Themis est dans le pôle H (juridique)");
  assert.equal(l.rendCompteA, "@Trésorier");
  assert.match(l.statut, /^DÉFINI/);
  const fiche = readFileSync(".claude/agents/themis.md", "utf8");
  const tete = fiche.split("\n---\n")[0];
  assert.match(tete, /^name: themis$/m, "fiche : name ≠ themis");
  assert.match(tete, /^tools: Read, Grep, Glob, Bash$/m, "fiche : le juriste lit, il n'écrit pas");
  assert.ok(fiche.includes("n°84") && fiche.includes(SENTINELLE), "fiche : numéro ou règle d'arrêt absents");
  const plat = fiche.replace(/\s+/g, " ");
  for (const phrase of [
    "Tu n'inventes aucune règle, aucun article, aucune jurisprudence.",
    "Tu ne retires rien toi-même et tu ne fais rien retirer sans l'accord de Cyprien",
    "quand tu dis ILLÉGAL, @Trésorier ne peut pas passer outre",
    "pas de licence écrite = refus ; une donnée de santé sans base légale = illégal",
    "« NON VÉRIFIÉ À LA SOURCE »",
  ]) assert.ok(plat.includes(phrase), `fiche : la règle « ${phrase.slice(0, 70)} » a disparu ou changé`);
  for (const domaine of ["RGPD", "L342-1", "App Store Review Guidelines", "Google Play", "2017/745", "2024/1689", "L215-1-1", "L612-1"])
    assert.ok(fiche.includes(domaine), `fiche : le domaine « ${domaine} » n'est plus couvert`);
  assert.doesNotMatch(plat, /gh pr merge|vercel deploy|\b(fusionne|d[ée]ploie)(-la| la PR)\b/i, "fiche : une consigne de fusionner ou de déployer");
  assert.ok(nomme(readFileSync(".claude/agents/tresorier.md", "utf8"), "@Themis"), "@Trésorier : sa fiche ne nomme pas @Themis");
});

test("aucune mention @ nue dans les textes des routines : sur GitHub, elle notifie un vrai compte (radar, PR 146)", () => {
  // Correction 17 : un `@Nom` en clair recopié dans une PR notifie l'utilisateur GitHub du même nom.
  assert.ok(CONSTITUTION.includes("17. **Aucune mention `@` nue sur GitHub"), "la correction en vigueur n°17 a disparu de la constitution");
  const dossier = "ops/direction/routines";
  for (const f of readdirSync(dossier).filter((x) => x.endsWith(".md"))) {
    const texte = readFileSync(`${dossier}/${f}`, "utf8");
    const nues = texte.replace(/`[^`\n]*`/g, "").match(/(?<!\w)@(?!cypriendumez\b)[A-Za-zÀ-ÿ<][\wÀ-ÿ>]*/g) ?? [];
    assert.deepEqual(nues, [], `${f} : mention(s) @ hors accents graves`);
    // Une conversion trop large avait coupé `[@Concierge]` en `[`@Concierge`]` : le préfixe du compte-rendu changeait.
    assert.doesNotMatch(texte, /`\[`@/, `${f} : un nom déjà en code a été remis entre accents graves`);
  }
});

test("le studio vidéo (n°85 à 91) : pôle F sous @Mercator, sous-agents hors dépôt, aucune routine", () => {
  // Demandé par Cyprien le 07/12/2026 : ses agents de montage (reels Instagram et TikTok) rejoignent l'équipe
  // Pacevo. Leurs fiches vivent dans ~/.claude/agents/ (pas dans le dépôt public, rushes compris) ; ils
  // travaillent à la demande. Une ligne qui leur prêterait une routine ou un autre chef rougit ici.
  const studio: Array<[number, string, string]> = [
    [85, "@ChefMonteur", "chef-monteur"], [86, "@Etalonneur", "etalonneur"], [87, "@Truquiste", "truquiste"],
    [88, "@MonteurAnalyste", "monteur-analyste"], [89, "@StrategeReels", "stratege-reels"],
    [90, "@ChefOperateur", "chef-operateur"], [91, "@IngenieurSon", "ingenieur-son"],
  ];
  for (const [n, handle, sousAgent] of studio) {
    const l = parNumero.get(n);
    assert.ok(l, `n°${n} absent du README`);
    assert.equal(l.agent, handle, `n°${n}`);
    assert.equal(lettre(l.pole), "F", `${handle} est dans le pôle F (marketing)`);
    assert.equal(l.rendCompteA, "@Mercator", `${handle} rend compte à @Mercator`);
    assert.ok(l.ou.includes(`\`${sousAgent}\``) && l.ou.includes("~/.claude/agents/"), `${handle} : son sous-agent utilisateur « ${sousAgent} » n'est pas nommé`);
    assert.ok(!/routine/i.test(l.ou), `${handle} : le studio n'a aucune routine (à la demande)`);
    assert.ok(!existsSync(`.claude/agents/${sousAgent}.md`), `${sousAgent} : la fiche du studio vit hors dépôt, pas dans .claude/agents/`);
  }
  const mercator = readFileSync(".claude/agents/mercator.md", "utf8");
  assert.ok(mercator.includes("studio vidéo") && mercator.includes("reels-course"), "@Mercator : sa fiche ne dit pas comment viser un reel du studio");
  assert.ok(CONSTITUTION.includes("**Studio vidéo (07/12/2026)**"), "la correction en vigueur du studio vidéo a disparu de la constitution");
});

console.log(`\n${passed} test(s) de l'organigramme passé(s), ${fails.length} échec(s)`);
if (fails.length) { for (const f of fails) console.log(`  KO ${f}`); process.exit(1); }
