/**
 * L'ESPACE CONNECTÉ SUR UN TÉLÉPHONE.
 *
 * Mesuré en production sur un écran de 375 px : la barre latérale restait à 232 px DANS
 * LE FLUX. Il ne restait donc que 143 px à toutes les pages du tableau de bord, 95 px
 * une fois les marges retirées — 62 % de l'écran mangés par la navigation. Deuxième
 * version : un tiroir hors-champ ouvert par un bouton ☰. Troisième, depuis le 21/09/2026
 * et à la demande de Cyprien : une BARRE D'ONGLETS en bas d'écran, façon Strava —
 * Accueil · Carte · Enregistrer · Calendrier · Plus.
 *
 * Ce que ce fichier garde n'a pas changé de nature : sur téléphone, la navigation ne
 * vole AUCUNE largeur au contenu, elle est atteignable, nommée, et elle mène PARTOUT.
 */
import { GX } from "../src/components/ghost-runner/ghostI18n";
import { REQUETE_ORDINATEUR, CACHE_SUR_ORDINATEUR, estOrdinateur } from "../src/lib/appareil/ordinateur";
import assert from "node:assert/strict";
import { indicesDates, tailleGraphe } from "../src/lib/indicateurs/dessin";
import { readFileSync } from "node:fs";
import { NAV_GROUPES, ONGLETS_MOBILE, resteMobile, estActive } from "../src/components/layout/navigation";
import { COMPARATEUR_ACTIF } from "../src/lib/shop/comparateurActif";

let passed = 0; const fails: string[] = [];
function test(nom: string, fn: () => void) {
  try { fn(); passed++; console.log(`  OK ${nom}`); }
  catch (e) { fails.push(`${nom} — ${(e as Error).message}`); console.log(`  ✗ ${nom}`); }
}
const codeNu = (f: string) => readFileSync(f, "utf8")
  .replace(/\/\*[\s\S]*?\*\//g, "")
  .split("\n").map((l) => l.replace(/(^|[^:])\/\/.*$/, "$1")).join("\n");

const SIDEBAR = "src/components/layout/Sidebar.tsx";
const BARRE = "src/components/layout/MobileTabBar.tsx";
const LAYOUT = "src/app/dashboard/layout.tsx";

test("sur mobile, la barre latérale ne prend AUCUNE largeur au contenu", () => {
  const src = codeNu(SIDEBAR);
  assert.ok(/"hidden md:flex sticky top-0 h-screen/.test(src),
    "la colonne latérale n'est plus `hidden md:flex` : elle reprend de la largeur au téléphone");
  // ⚠️ LE POINT QUI COMPTE : les largeurs doivent être PRÉFIXÉES. Une largeur nue
  // s'applique aussi au téléphone et rétablit exactement le défaut.
  assert.ok(/collapsed \? "md:w-\[76px\]" : "md:w-\[232px\]"/.test(src),
    "les largeurs de la barre ne sont plus réservées au bureau : elles volent la place sur mobile");
  assert.ok(!/\bcn\([^)]*"w-\[232px\]"/.test(src), "une largeur nue de 232px est revenue");
});

test("la barre d'onglets est montée dans le layout du tableau de bord, et ne vit que sur mobile", () => {
  const layout = codeNu(LAYOUT);
  assert.ok(/<MobileTabBar\b/.test(layout), "le layout ne monte plus la barre d'onglets : plus de navigation sur téléphone");
  const src = codeNu(BARRE);
  const nav = src.slice(src.indexOf("<nav"), src.indexOf(">", src.indexOf("className", src.indexOf("<nav"))) + 1);
  assert.ok(/md:hidden/.test(nav), "la barre d'onglets s'affiche aussi sur bureau, où la colonne est déjà là");
});

test("les cinq onglets, dans l'ordre demandé : Accueil · Carte · Enregistrer · Calendrier · Plus", () => {
  assert.deepEqual([...ONGLETS_MOBILE],
    ["/dashboard", "/dashboard/trail", "/dashboard/ghost-runner", "/dashboard/calendrier"],
    "l'ordre ou le contenu des onglets a changé");
  const src = codeNu(BARRE);
  // « Plus » est un bouton nommé qui annonce son état ; il ferme la marche.
  const i = src.indexOf("setOuvert((v) => !v)");
  assert.ok(i > 0, "le bouton « Plus » a disparu : tout ce qui n'a pas d'onglet devient inatteignable");
  const debut = src.lastIndexOf("<button", i);
  const bouton = src.slice(debut, src.indexOf(">", src.indexOf("className", debut)) + 1);
  assert.ok(/aria-label=\{d\.plus\}/.test(bouton), "le bouton « Plus » n'a pas de nom accessible");
  assert.ok(/aria-expanded=\{ouvert\}/.test(bouton), "l'état ouvert/fermé de « Plus » n'est pas annoncé");
});

test("« Plus » mène à TOUT ce que la colonne du bureau connaît — calculé, jamais recopié", () => {
  // ⚠️ C'est le risque inverse qu'on écarte : une page atteignable sur bureau et
  // introuvable sur téléphone, parce qu'une liste recopiée à la main aurait été oubliée.
  const toutes = NAV_GROUPES.flatMap((g) => g.items.map((d) => d.href));
  const reste = resteMobile().map((d) => d.href);
  for (const href of toutes) {
    const attendu = !(ONGLETS_MOBILE as readonly string[]).includes(href);
    assert.equal(reste.includes(href), attendu, `${href} ${attendu ? "manque dans" : "ne devrait pas être dans"} « Plus »`);
  }
  assert.ok(reste.length >= 8, `« Plus » ne contient que ${reste.length} destination(s)`);
  // Et le composant n'écrit AUCUNE destination du tableau de bord en dur, hormis les
  // entrées de compte qui n'ont jamais été dans la liste (profil, réglages, coach, et depuis le
  // 17/12/2026 « Supprimer mon compte », règle 5.1.1(v) d'Apple).
  const src = codeNu(BARRE);
  const enDur = [...src.matchAll(/href="(\/[^"]*)"/g)].map((m) => m[1])
    .filter((h) => !["/dashboard/profile", "/dashboard/settings", "/admin", "/dashboard/settings?onglet=compte#supprimer-compte"].includes(h));
  assert.deepEqual(enDur, [], `destinations écrites en dur dans la barre : ${enDur.join(", ")}`);
  assert.ok(/resteMobile\(\)/.test(src), "la barre ne calcule plus « Plus » depuis la liste partagée");
});

test("« Plus » est une page entière, du haut de l'écran à la barre d'onglets", () => {
  // Capture de Cyprien, 21/09/2026 : la feuille à 70 % laissait la page du dessous dépasser.
  const src = codeNu(BARRE);
  assert.match(src, /className="fixed inset-x-0 top-0 z-\[60\] overflow-y-auto bg-white md:hidden"/, "« Plus » n'est plus une page entière");
  assert.ok(!/maxHeight: "70vh"/.test(src), "la feuille est revenue à 70 % de l'écran");
});

test("« Plus » range ses rubriques en LISTES, sans trou — et le comparateur n'est plus « Club »", () => {
  // Capture de Cyprien, 21/09/2026 (« range mieux les différentes catégories ») : en tuiles
  // de trois, un groupe de quatre pages laissait deux trous, un groupe de cinq, un trou.
  const src = codeNu(BARRE);
  assert.ok(!/grid-cols-3/.test(src), "les tuiles de trois colonnes sont revenues : un groupe de quatre pages laisse deux trous");
  assert.ok(/divide-y divide-zinc-100/.test(src), "les rubriques ne sont plus des listes séparées par un filet");
  assert.ok(/<ChevronRight /.test(src), "les lignes n'annoncent plus qu'elles mènent quelque part (chevron)");
  // Chaque rubrique porte un titre, et le compte est une rubrique comme les autres.
  assert.ok(/aria-label=\{t\("group\.account"\)\}/.test(src), "le bloc « Compte » n'est plus une rubrique nommée");
  // Le comparateur d'équipement n'a rien de social ; « Mes activités » est du suivi.
  const groupe = (href: string) => NAV_GROUPES.find((g) => g.items.some((it) => it.href === href))?.titleKey;
  // Comparateur de prix éteint (14/12/2026, `lib/shop/comparateurActif`) : son rangement
  // ne se vérifie que quand l'entrée existe ; son absence, dans tests/comparateur-masque.
  if (COMPARATEUR_ACTIF) assert.equal(groupe("/dashboard/shop"), "group.gear", "le comparateur d'équipement est rangé ailleurs que dans « Équipement »");
  assert.equal(groupe("/dashboard/activites"), "group.tracking", "« Mes activités » n'est pas rangé dans « Suivi »");
  assert.equal(groupe("/dashboard/messages"), "group.tracking", "la messagerie n'est pas rangée dans « Suivi »");
  // Les libellés de rubrique existent dans les cinq dictionnaires.
  const dico = readFileSync("src/lib/i18n/translations.ts", "utf8");
  for (const cle of ["group.gear", "group.account", "group.prep"]) {
    assert.equal([...dico.matchAll(new RegExp(`"${cle.replace(".", "\\.")}": "`, "g"))].length, 5, `« ${cle} » manque à une langue`);
  }
});

test("le menu va du PLUS UTILISÉ au MOINS UTILE", () => {
  // Cyprien, 28/09/2026 : « choisis le bon ordre, du plus utilisé au moins utile, mets-toi à
  // la place de l'utilisateur ». Chaque jour d'abord, à chaque sortie ensuite, puis ce qu'on
  // consulte pour préparer, le social, et l'équipement qu'on règle une fois.
  assert.deepEqual(NAV_GROUPES.map((g) => g.titleKey), [null, "group.training", "group.tracking", "group.prep", "group.club", "group.gear"]);
  const ordre = NAV_GROUPES.flatMap((g) => g.items.map((d) => d.href));
  assert.deepEqual(ordre.slice(0, 4), ["/dashboard", "/dashboard/calendrier", "/dashboard/ghost-runner", "/dashboard/activites"],
    "l'accueil, la séance du jour, enregistrer, puis relire ce qu'on a couru");
  // Comparateur éteint : la synchro montre (réglée une fois) ferme alors la marche.
  assert.equal(ordre.at(-1), COMPARATEUR_ACTIF ? "/dashboard/shop" : "/dashboard/sync", "le comparateur (une paire par saison) ferme la marche");
  const groupe = (href: string) => NAV_GROUPES.find((g) => g.items.some((it) => it.href === href))?.titleKey;
  assert.equal(groupe("/dashboard/sync"), "group.gear", "la synchro montre (réglée une fois) est revenue au milieu du suivi quotidien");
  assert.equal(NAV_GROUPES.find((g) => g.titleKey === "group.prep")?.items.at(-1)?.href, "/dashboard/pps", "le PPS (une fois par an) ne ferme plus la rubrique « Préparation »");
});

test("naviguer referme la feuille « Plus »", () => {
  // Sans cela, toucher une tuile laisse la feuille ouverte PAR-DESSUS la page demandée :
  // l'athlète croit que rien ne s'est passé et appuie à nouveau.
  const src = codeNu(BARRE);
  assert.ok(/useEffect\(\(\) => \{ setOuvert\(false\); \}, \[pathname\]\)/.test(src),
    "la feuille ne se referme plus au changement de page");
  assert.ok(/onClick=\{\(\) => setOuvert\(false\)\}/.test(src), "le voile ne referme plus la feuille");
});

test("la barre réserve sa place : le pied de page ne finit pas derrière elle", () => {
  // La barre est `fixed` ; une cale EN FLUX de la même hauteur doit exister sous le
  // contenu, sinon l'avertissement médical et les liens légaux sont recouverts.
  const src = codeNu(BARRE);
  assert.ok(/const HAUTEUR = "4rem"/.test(src), "la hauteur de la barre n'est plus une constante partagée");
  assert.ok(/style=\{\{ height: `calc\(\$\{HAUTEUR\} \+ env\(safe-area-inset-bottom\)\)` \}\}/.test(src),
    "la cale ne réserve plus la hauteur de la barre (ni la zone de sécurité iPhone)");
  assert.ok(/style=\{\{ height: HAUTEUR \}\}/.test(src), "la barre n'a plus la hauteur que la cale réserve");
});

test("sur mobile, l'assistant vit dans « Plus », pas en bulle flottante — et il s'ouvre vraiment", () => {
  // Cyprien, 21/09/2026 : la bulle recouvrait le contenu et l'onglet « Plus ».
  const bulle = codeNu("src/components/support/SupportBubble.tsx");
  // 30/09/2026 : « le bouton en bas à droite cache des données ». 06/12/2026 : même à 40 px, il
  // recouvrait la bande de la Carte : plus AUCUNE bulle flottante, ni téléphone ni ordinateur.
  // Sur ordinateur, l'assistant s'ouvre depuis l'en-tête (bouton bouée, `hidden md:flex`).
  assert.ok(!/fixed bottom-\d+ right-\d+ z-50 [^"`]*(h-10 w-10|h-14 w-14)/.test(bulle), "une bulle flottante est revenue");
  const entete = codeNu("src/components/layout/TopBar.tsx");
  assert.match(entete, /className="hidden h-10 w-10 items-center justify-center rounded-2xl border border-zinc-200 transition-colors hover:bg-zinc-50 md:flex">\s*<LifeBuoy/, "l'assistant a disparu de l'en-tête de l'ordinateur");
  // Le panneau, lui, doit se poser AU-DESSUS de la barre d'onglets (4 rem), pas dessous.
  assert.ok(/fixed bottom-20 right-5 z-50 flex w-\[min\(420px/.test(bulle),
    "le panneau d'aide ne se place plus au-dessus de la barre d'onglets sur mobile");
  // La tuile émet l'événement, le panneau l'écoute : vérifier LES DEUX bouts, sinon une
  // tuile muette (ou un panneau sourd) passerait inaperçu.
  const barre = codeNu(BARRE);
  assert.ok(/window\.dispatchEvent\(new CustomEvent\(EVENEMENT_AIDE\)\)/.test(barre), "la tuile « Assistant » n'émet plus l'événement d'ouverture");
  assert.ok(/window\.addEventListener\(EVENEMENT_AIDE, ouvrir\)/.test(bulle), "le panneau d'aide n'écoute plus l'événement de la tuile");
  // Et la tuile referme la feuille, sinon le panneau s'ouvre DERRIÈRE elle (z-[60] > z-50).
  const i = barre.indexOf("new CustomEvent(EVENEMENT_AIDE)");
  assert.ok(/setOuvert\(false\)/.test(barre.slice(Math.max(0, i - 80), i)), "la tuile « Assistant » n'referme pas la feuille avant d'ouvrir le panneau");
});

test("sur mobile, l'avertissement médical part dans « Plus » — mais la ligne Garmin reste", () => {
  // Le bas de l'écran perdait ~120 px sur téléphone (Cyprien, 21/09/2026). L'avertissement
  // et les liens légaux restent à un geste, sur chaque page, dans la feuille « Plus ».
  const layout = codeNu(LAYOUT);
  const cache = layout.indexOf('<div className="hidden md:block">');
  assert.ok(cache > 0, "l'avertissement médical n'est plus masqué sous md dans le layout");
  assert.ok(/<MedicalDisclaimer/.test(layout.slice(cache, layout.indexOf("</div>", cache))),
    "ce qui est masqué sous md n'est pas l'avertissement médical");
  // Depuis le 22/09/2026, l'avertissement est rendu par le layout SERVEUR et passé en
  // nœud (`avertissement=`) : importé depuis la barre, il aurait embarqué le
  // dictionnaire entier dans le JavaScript de chaque page (voir tests/fluidite.test.ts).
  assert.ok(/\{avertissement\}/.test(codeNu(BARRE)), "la feuille « Plus » n'affiche plus l'avertissement médical : il n'est plus nulle part sur téléphone");
  assert.ok(/avertissement=\{<MedicalDisclaimer lang=\{langue\} \/>\}/.test(layout), "le layout ne passe plus l'avertissement médical à la barre");
  // ⚠️ LA LIGNE GARMIN N'EST PAS UN TEXTE DE CONFORT : c'est l'article 1.1 des conditions
  // de l'API intervals.icu, dont dépend tout le produit. Elle reste sur téléphone —
  // donc HORS du bloc masqué, et sans `hidden` à elle.
  const garmin = layout.indexOf("<AttributionGarmin");
  assert.ok(garmin > 0 && garmin < cache, "l'attribution Garmin est masquée sur téléphone : manquement aux conditions de l'API");
  const balise = layout.slice(garmin, layout.indexOf("/>", garmin));
  assert.ok(!/\bhidden\b/.test(balise), "l'attribution Garmin porte un `hidden`");
  // ⚠️ Cyprien, 30/09/2026 : « ce qu'il y a en bas, on perd trop de place ». Le pied de page
  // vit DANS la zone qui défile (fin du contenu), plus fixé sous l'écran où il mangeait
  // ~100 px en permanence sur ordinateur.
  const debutMain = layout.indexOf("<main"), finMain = layout.indexOf("</main>");
  assert.ok(debutMain > 0 && garmin > debutMain && garmin < finMain, "le pied de page est ressorti de la zone qui défile : il reprend de la place sur chaque écran");
  assert.ok(cache > debutMain && cache < finMain, "l'avertissement médical est de nouveau fixé sous l'écran");
});

test("la séance du jour vient en deuxième, juste sous « Bonjour », sur téléphone ET sur ordinateur", () => {
  // Cyprien, 21/09/2026 : « c'est ce qui est très important sur mon application » (téléphone) ;
  // 07/11/2026 : « avoir la séance juste en dessous de l'onglet Bonjour Cyprien » (ordinateur).
  // Trois variantes rendent la séance (bannière sans coach, carte compacte, carte complète) :
  // chacune porte `order-first`, SANS `lg:order-none`, et la colonne est une pile flex partout.
  const src = codeNu("src/components/dashboard/BentoDashboard.tsx");
  assert.ok(/<div className="flex min-w-0 flex-col">/.test(src),
    "la colonne principale n'est plus une pile flex : `order-first` n'aurait aucun effet");
  const variantes = [...src.matchAll(/className="order-first [^"]*"/g)].map((m) => m[0]);
  assert.equal(variantes.length, 3, `${variantes.length} variante(s) de la séance passent en tête, 3 attendues`);
  for (const v of variantes) assert.ok(!/lg:order-none/.test(v), `la séance redescend sous la série sur ordinateur : ${v.slice(0, 80)}`);
});

test("les modules du tableau de bord vont du plus important au moins important", () => {
  // 07/11/2026 (Cyprien : « du plus important au moins »). Colonne : séance, série, puis
  // « Aujourd'hui » (forme, VFC, vitesse), l'objectif, « Activité », enfin « Charge & forme ».
  // Rail : analyse de la dernière séance, la semaine, la discipline, les records, puis bilan
  // Premium (badges et communauté retirés le 09/11/2026).
  const src = codeNu("src/components/dashboard/BentoDashboard.tsx");
  const ordre = (reperes: string[], ou: string) => {
    const pos = reperes.map((r) => src.indexOf(r));
    pos.forEach((p, i) => assert.ok(p > 0, `${ou} : repère introuvable ${reperes[i]}`));
    for (let i = 1; i < pos.length; i++) assert.ok(pos[i - 1] < pos[i], `${ou} : « ${reperes[i - 1]} » doit précéder « ${reperes[i]} »`);
  };
  ordre(['<ProfileCompletionBanner', '<StreakCard', 't("dash.sec.today")', '<ObjectiveCard', 't("dash.sec.activity")', 't("dash.sec.load")'], "colonne");
  // La bannière de profil est une invitation : DANS la colonne, sous la séance, plus au-dessus de « Bonjour ».
  assert.ok(src.indexOf("<ProfileCompletionBanner") > src.indexOf('className="flex min-w-0 flex-col"'), "la bannière de profil repasse au-dessus de « Bonjour » et repousse la séance");
  const rail = src.slice(src.indexOf("<aside"), src.indexOf("</aside>"));
  const r = (x: string) => rail.indexOf(x);
  // « Cette semaine » a quitté le rail (audit du 09/11/2026) : ses chiffres sont dans « Activité 7 jours ».
  const reperes = ["{analyse && (", 'disc.hasData', "{rl.records}", "<BilanSemaine"];
  const absents = reperes.filter((x) => r(x) < 0);
  assert.deepEqual(absents, [], `rail : repères introuvables ${absents.join(", ")}`);
  for (let i = 1; i < reperes.length; i++) assert.ok(r(reperes[i - 1]) < r(reperes[i]), `rail : « ${reperes[i - 1]} » doit précéder « ${reperes[i]} »`);
});

test("sur téléphone, le calendrier s'ouvre en vue Agenda (verticale), décidé côté serveur", () => {
  // La grille Mois fait 700 px : sur 375 px elle se lit en défilant LATÉRALEMENT
  // (Cyprien, 21/09/2026 : « c'est mieux quand je défile »). L'Agenda défile verticalement.
  const page = codeNu("src/app/dashboard/calendrier/page.tsx");
  assert.match(page, /\/Mobi\|Android\|iPhone\|iPad\/i\.test\(\(await headers\(\)\)\.get\("user-agent"\)/,
    "le téléphone n'est plus détecté côté serveur : le premier rendu serait la grille, puis un clignotement");
  assert.match(page, /vueParDefaut=\{surTelephone \? "agenda" : "month"\}/, "la page n'ouvre plus l'Agenda sur téléphone");
  const vue = codeNu("src/components/training/CalendarView.tsx");
  assert.match(vue, /useState<"month" \| "agenda">\(vueParDefaut\)/, "la vue initiale ignore la valeur transmise par le serveur");
});

test("sur téléphone, la carte (Trail Builder) sort ses commandes de la carte", () => {
  // Cyprien, 21/09/2026 : « ne rend pas sur téléphone ». Mesuré à 375 px : barre de
  // commandes empilée sur 190 px, indice superposé, troisième bouton hors écran. Le
  // 22/09/2026, la réponse est allée plus loin que l'empilement : sur téléphone, les
  // commandes QUITTENT la carte (barre du pouce + feuille de réglages) — voir
  // tests/trace.test.ts, qui tient cette mise en page.
  // 27/11/2026 (« fais comme dans Enregistrer, exactement la même chose ») : plus aucune
  // barre posée en haut de la carte. Les commandes sont la colonne de boutons ronds à
  // droite et le tiroir du bas, comme Enregistrer (tests/carte-construire.test.ts).
  const src = codeNu("src/components/trail/TrailBuilder.tsx");
  assert.ok(!/absolute left-3 right-3 top-3/.test(src), "une barre d'outils est revenue en haut de la carte");
  assert.match(src, /<div className="mb-2\.5 flex flex-col items-end gap-2[^"]*">\s*<BtnCarte/, "la colonne de boutons ronds a disparu");
  assert.match(src, /rounded-t-\[28px\] bg-white px-4 pb-\[max\(1rem,env\(safe-area-inset-bottom\)\)\]/, "le tiroir du bas a disparu");
  // Sur ORDINATEUR (capture du 06/12/2026) : le tiroir ne prend plus toute la largeur de la
  // carte. Une bande basse pleine largeur (chiffres | profil | actions), boutons ronds
  // au-dessus contre le bord droit ; boutons d'action plus petits sur ordinateur seulement (`compact`).
  assert.match(src, /absolute inset-x-0 bottom-0 z-\[500\] flex flex-col md:grid md:grid-cols-\[260px_1fr\]/, "sur ordinateur, la bande basse (chiffres | profil | actions) a disparu");
  // « Colle vraiment, que ça touche » : aucune marge entre la bande et les bords de la carte.
  assert.doesNotMatch(src, /z-\[500\] flex flex-col md:(inset-x|bottom)-\d/, "sur ordinateur, la bande ne touche plus le bas et les côtés de la carte");
  assert.equal((src.match(/<ActionCarte etroit compact |<GrosBouton compact /g) ?? []).length, 4, "les boutons d'action de la Carte ont repris leur taille de téléphone sur ordinateur");
  assert.match(src, /tiroirOuvert \? "hidden" : "md:contents"/, "sur ordinateur, les chiffres et les boutons ne sont plus des cases de la grille");
  assert.match(src, /md:col-span-2 md:col-start-1 md:row-start-1 md:mb-2 md:mr-3 md:justify-self-end/, "sur ordinateur, les boutons ronds ne sont plus contre le bord droit");
  assert.match(src, /md:col-start-2 md:row-start-2 md:flex md:min-w-0 md:items-center/, "sur ordinateur, le profil et les actions ne sont plus sur la même rangée que les chiffres");
  // Textes coupés en ligne (06/12/2026) : « … démarrer vo… » et « Mes parco… ».
  assert.match(src, /<span className="truncate md:whitespace-normal md:text-center md:leading-tight">\{titreCarte\}<\/span>/, "sur ordinateur, la consigne de la bande est de nouveau coupée");
  // Profil sans remplissage sur ordinateur (06/12/2026) : deux profils partageaient l'id du dégradé.
  assert.ok(!/id="elev-grad-lg"|url\(#elev-grad-lg\)/.test(src), "les profils partagent de nouveau un identifiant de dégradé");
  const prof = src.slice(src.indexOf("function ElevationProfile("));
  assert.ok(prof.indexOf("useId()") > 0 && prof.indexOf("useId()") < prof.indexOf("if (n < 2) return null;"), "le dégradé n'a plus son identifiant propre, ou le hook vient après un return");
  // Libellés des actions alignés sur une même ligne, quel que soit le diamètre du rond.
  assert.equal((src.match(/items-start justify-around md:mx-0 md:ml-auto md:flex-none md:items-end md:gap-1/g) ?? []).length, 2, "les libellés des actions ne sont plus alignés sur ordinateur");
  const cmd = codeNu("src/components/carte/commandesCarte.tsx");
  assert.match(cmd, /md:mt-0 md:w-auto md:min-w-20 md:gap-1 md:px-1/, "sur ordinateur, le gros bouton a de nouveau une largeur fixe qui coupe son libellé");
  assert.match(cmd, /\$\{compact \? "md:w-auto md:overflow-visible md:text-\[12px\]" : ""\}/, "sur ordinateur, le libellé du gros bouton est de nouveau tronqué");
  // Le bandeau « calcul en cours » reste EN HAUT, là où rien ne le cache.
  assert.match(src, /\{routeLoading && \(\s*<div className="pointer-events-none absolute left-1\/2 top-\[max\(0\.75rem/, "le bandeau de calcul a changé de place");
  // Et la navigation l'appelle « Carte », comme l'onglet du téléphone.
  const i18n = readFileSync("src/lib/i18n/translations.ts", "utf8");
  assert.equal([...i18n.matchAll(/"nav\.trail": "Trail Builder"/g)].length, 0, "l'onglet s'appelle encore « Trail Builder » dans une langue");
  assert.equal([...i18n.matchAll(/"nav\.trail": "(Carte|Map|Karte|Mapa)"/g)].length, 5, "« Carte » manque à une langue");
  // Idem pour le Ghost Runner : « Enregistrer » dans le menu, comme l'onglet central.
  assert.equal([...i18n.matchAll(/"nav\.ghost": "Ghost Runner"/g)].length, 0, "l'onglet s'appelle encore « Ghost Runner » dans une langue");
  assert.equal([...i18n.matchAll(/"nav\.ghost": "(Enregistrer|Record|Aufzeichnen|Grabar|Gravar)"/g)].length, 5, "« Enregistrer » manque à une langue");
});

test("sur téléphone, les mesures d'une activité récente passent sous le titre", () => {
  // Capture de Cyprien, 21/09/2026 : la date pliée sur trois lignes SOUS les chiffres, le
  // titre invisible. Les mesures prennent leur propre ligne (`order-last w-full`) sous sm.
  const src = codeNu("src/components/dashboard/BentoDashboard.tsx");
  assert.match(src, /className="group flex flex-wrap items-center gap-x-4 gap-y-1 p-3 rounded-2xl[^"]*sm:flex-nowrap"/,
    "la ligne d'activité ne se replie plus sur téléphone : les mesures écrasent le titre");
  assert.match(src, /className="order-last flex w-full gap-3 pl-\[52px\] text-sm text-zinc-600 sm:order-none sm:w-auto sm:flex-shrink-0/,
    "les mesures ne passent plus sur leur propre ligne sous le titre");
});

test("les menus de l'entête passent au-dessus des cartes : chaque carte est isolée", () => {
  // Capture de Cyprien, 21/09/2026 : le menu Profil coupé par les boutons de la carte.
  // Leaflet et MapLibre placent leurs commandes à z-1000 ; l'entête vit à z-30/50.
  const css = readFileSync("src/app/globals.css", "utf8");
  assert.match(css, /\.leaflet-container,\s*\.maplibregl-map\s*\{\s*isolation: isolate;/, "les cartes ne sont plus isolées : leurs commandes repassent par-dessus les menus");
  // Les commandes posées SUR les cartes (z-500 à z-650) restent sous l'entête collant :
  // hors plein écran, les deux sections de carte sont isolées (27/11/2026, la page défile).
  const tb = codeNu("src/components/trail/TrailBuilder.tsx");
  assert.match(tb, /: "relative isolate -mx-3 h-\[calc\(100dvh-12rem\)\]/, "la carte de l'onglet Carte n'est plus isolée : ses commandes repassent par-dessus l'entête");
  const gr = codeNu("src/components/ghost-runner/GhostRunner.tsx");
  assert.match(gr, /: `relative isolate -mx-3 -mt-3 h-\[calc\(100dvh-8\.5rem\)\]/, "la carte d'Enregistrer n'est plus isolée : ses commandes repassent par-dessus l'entête");
});

test("plus d'emoji « personnage » pour les sports : des icônes en trait", () => {
  // Cyprien, 21/09/2026 : « enlève les petits personnages, ça fait trop IA ».
  const pb = codeNu("src/components/parcours/ParcoursBrowser.tsx");
  assert.ok(!/[\u{1F3C3}\u{1F97E}\u{1F6B6}\u{1F6B4}\u{1F6B5}\u{1F30D}]/u.test(pb), "un emoji de sport subsiste dans les filtres de parcours");
  assert.match(pb, /<IconeSport sport=\{t\.key\}/, "les onglets de sport n'utilisent plus l'icône partagée");
  assert.match(pb, /<IconeSport sport=\{p\.sport\}/, "la pastille de sport d'un parcours n'utilise plus l'icône partagée");
  const tb = codeNu("src/components/trail/TrailBuilder.tsx");
  // Le sélecteur d'activité est dans Réglages (le libellé « Temps » n'a plus d'icône : 06/12/2026).
  assert.match(tb, /\(Object\.keys\(ACTIVITIES\) as ActivityKey\[\]\)\.map\(\(k\) => \([\s\S]{0,400}<IconeSport sport=\{k\}/, "le sélecteur d'activité de la carte est revenu aux emoji");
  assert.ok(!/\{act\.emoji\}|\{cfg\.emoji\}/.test(tb), "un emoji d'activité est encore rendu dans la carte");
});

test("l'accueil s'ouvre sur la séance du jour, pas sur une demande d'avis", () => {
  // Cyprien, 23/09/2026, capture iPhone : « quand j'ouvre l'application on voit toute la
  // page verte, et le dessus réduit ». MESURÉ AVANT en 390×844 : zone visible jusqu'à
  // 758 px, carte verte de 478 px commençant à 528 — moins de la moitié à l'écran.
  // Trois gains : la demande d'avis descend (−92), l'entête se compacte (−64),
  // l'explication de la séance se replie (−110). APRÈS : verte 372→653, entière.
  const page = codeNu("src/app/dashboard/page.tsx");
  const iBento = page.indexOf("<BentoDashboard");
  const iAvis = page.indexOf("<InviteAvis");
  assert.ok(iBento > 0 && iAvis > 0, "la demande d'avis ou le tableau de bord a disparu de l'accueil");
  assert.ok(iAvis > iBento, "la demande d'avis est repassée AVANT le contenu : elle repousse la séance du jour hors de l'écran");

  const b = codeNu("src/components/dashboard/BentoDashboard.tsx");
  // L'explication de la séance se replie — la PRESCRIPTION, elle, reste entière.
  assert.match(b, /<details className="group mt-4 border-t border-white\/15 pt-3\.5">/, "l'explication de la séance ne se replie plus : la carte repasse à 478 px");
  assert.match(b, /\{t\("dash\.coach\.pourquoi"\)\}/, "le repli n'est plus nommé : on ne sait pas ce qu'on ouvre");
  // ⚠️ VISER LA BONNE CARTE : `coachKey.subtitle` existe dans DEUX variantes (compacte et
  // complète). Une assertion sur le fichier entier se satisfait de l'autre — mutation
  // passée au vert le 23/09/2026.
  const iVerte = b.indexOf('order-first relative mb-5 overflow-hidden rounded-2xl p-5');
  assert.ok(iVerte > 0, "la carte complète de la séance du jour a disparu");
  const carte = b.slice(iVerte, b.indexOf("</motion.div>", iVerte));
  assert.match(carte, /etapesSeance\(coachKey\.subtitle\)/, "la prescription n'est plus découpée en étapes");
  assert.match(carte, /\{coachKey\.subtitle\}<\/p>/, "la prescription d'un seul tenant a disparu de la carte — c'est elle qu'on vient lire");
  assert.match(carte, /\{e\.texte\}/, "les étapes de la prescription ne s'affichent plus");
  assert.match(carte, /<details className="group mt-4/, "le repli n'est plus dans la carte complète");
  // Le badge ne se coupe pas en deux sur un écran étroit.
  // 06/11/2026 : `badgeCoach` (« Séance du jour », ou « Prochaine séance · 7 nov. » quand ce
  // n'est pas celle du jour) — sur une ligne, et tronqué plutôt que de déborder.
  assert.match(b, /whitespace-nowrap [^"]*truncate[^"]*">\{badgeCoach\}/, "le badge de la séance se coupe de nouveau sur deux lignes");
  const n = [...readFileSync("src/lib/i18n/translations.ts", "utf8").matchAll(/"dash\.coach\.pourquoi":/g)].length;
  assert.equal(n, 5, `« dash.coach.pourquoi » présent ${n} fois, attendu 5`);
});

test("l'objectif de l'entête tient sur une rangée — et reste UN seul lien", () => {
  const b = codeNu("src/components/dashboard/BentoDashboard.tsx");
  const i = b.indexOf('<Link href="/dashboard/calendrier" className="group/obj');
  assert.ok(i > 0, "la rangée objectif n'est plus cliquable en entier sur téléphone");
  const bloc = b.slice(i, i + 3600); // l'anneau SVG occupe à lui seul ~1,5 ko
  // ⚠️ UN LIEN DANS UN LIEN EST DU HTML INVALIDE, et la première version mettait
  // `pointer-events-none` sur la rangée — ce qui éteignait AUSSI le bouton à l'intérieur,
  // donc « Voir mon plan » devenait mort sur ordinateur. Le bouton n'est plus qu'un
  // habillage.
  assert.ok(!/<Link/.test(bloc.slice(60)), "un lien est de nouveau imbriqué dans la rangée objectif : HTML invalide");
  assert.ok(!/pointer-events-none/.test(bloc), "`pointer-events-none` est revenu sur la rangée : il éteint aussi ce qu'elle contient");
  assert.match(bloc, /<span className="mt-2\.5 hidden items-center[^"]*sm:inline-flex/, "le bouton « Voir mon plan » n'est plus un habillage réservé au bureau");
  // Sur téléphone : pas de libellé « Objectif », un chevron à la place du bouton.
  assert.match(bloc, /className="hidden [^"]*sm:block">\{hl\.goal\}/, "le libellé « Objectif » est revenu sur téléphone, où le J‑32 le dit déjà");
  assert.match(bloc, /<ChevronRight className="h-5 w-5 flex-shrink-0 text-zinc-400 sm:hidden"/, "le chevron qui signale que la rangée est cliquable a disparu");
});

test("« Enregistrer » ouvre sur la carte — téléphone et tablette — et les réglages en dessous", () => {
  // Cyprien, 21/09/2026 : « fais comme Strava avec la carte et laisse la personne aller
  // en bas avec tous les réglages qu'il y a déjà ». Puis, le 22/09/2026 devant son
  // ordinateur : « pourquoi il n'y a pas la carte comme sur Strava » — la carte avait été
  // montée en `md:hidden`, décision prise quand la demande portait sur le téléphone, et
  // le bureau restait devant une photo de montagne décorative.
  // ⚠️ 29/11/2026, Cyprien : « on va pas courir avec notre PC ». Sur ORDINATEUR (souris), plus
  // de carte : voir le test suivant. Téléphone et tablette la gardent, quelle que soit la largeur.
  const gr = codeNu("src/components/ghost-runner/GhostRunner.tsx");
  // La branche « pas en plein écran » du className de la section (elle en a deux depuis
  // que la carte peut passer en grand écran).
  // 27/11/2026 : la section porte aussi sa hauteur (même composition partout, Strava).
  const carte = gr.indexOf(': `relative isolate -mx-3 -mt-3 h-[calc(100dvh-8.5rem)]');
  assert.ok(carte > 0, "le bloc carte a disparu de l'écran « Enregistrer »");
  assert.ok(!/relative -mx-[36] -mt-[36] md:hidden/.test(gr), "la carte est redevenue invisible sur bureau");
  assert.ok(/<CarteDirect\s+position=\{positionCarte\}\s+track=\{traceCarte\}/.test(gr.slice(carte, carte + 700)), "la carte ne suit plus la position ni la trace");
  // Elle est pleine largeur : les marges négatives annulent EXACTEMENT la marge du <main>
  // sur téléphone (`p-3` depuis le 29/09/2026 — « on défile trop ») ; `md:p-6` au-delà.
  assert.match(codeNu("src/app/dashboard/layout.tsx"), /<main className="flex-1 p-3 md:p-6">/, "le <main> n'a plus p-3 sur téléphone : les marges -mx-3/-mt-3 de la carte ne s'annulent plus");
  // ⚠️ L'ENTÊTE VERT A ÉTÉ RETIRÉ (23/09/2026). Passé SOUS la carte quand celle-ci a pris
  // la tête de l'écran, il ne disait plus rien qu'elle ne dise déjà : un titre, un
  // sous-titre et trois pastilles décoratives, 200 px entre l'action et les réglages.
  assert.ok(!/className="relative hidden overflow-hidden rounded-3xl/.test(gr), "l'entête vert décoratif est revenu entre la carte et les réglages");
  assert.ok(!/inset-y-0 right-0 w-\[58%\]/.test(gr), "la photo de montagne est revenue au-dessus de la carte");
  assert.ok(!/\{d\["hd\.sub"\]\}/.test(gr), "le sous-titre de l'entête vert est revenu");
  // Un seul interrupteur audio par écran : deux, c'est un doute à chaque clic.
  assert.equal([...gr.matchAll(/setAudioEnabled\(!audioEnabled\)/g)].length, 1, "il y a de nouveau deux boutons audio (entête + carte)");
  // La carte est chargée SANS rendu serveur : Leaflet touche `window` à l'import.
  assert.match(gr, /const CarteDirect = dynamic\(\(\) => import\("\.\/CarteDirect"\)[^;]*\{ ssr: false \}\)/, "CarteDirect n'est plus importée hors rendu serveur (Leaflet plante au SSR)");
  // Les réglages existants sont toujours là, SOUS la carte : le choix allure / fréquence
  // cardiaque et l'envoi vers la montre viennent après le bloc carte dans le rendu.
  const rendu = gr.slice(carte);
  assert.ok(/onClick=\{\(\) => setTargetMode\(m\)\}/.test(rendu), "le choix allure / FC n'est plus sous la carte");
  assert.ok(/onClick=\{sendToWatch\}|sendToWatch\(\)/.test(rendu), "l'envoi vers la montre n'est plus sous la carte");
  // Les commandes de la carte sont DÉFINIES UNE FOIS (`commandesCarte`) et, depuis le
  // 27/11/2026 (« pareil sur ordinateur »), posées à UN seul endroit sur tous les écrans :
  // la colonne de droite, au-dessus du bloc de chiffres, comme Strava.
  assert.equal([...gr.matchAll(/\{commandesCarte\}/g)].length, 1, "les commandes de la carte sont de nouveau posées à deux endroits selon l'écran");
  assert.match(gr, /const commandesCarte = \(/, "les commandes de la carte ne sont plus définies une seule fois");
});

test("sur ORDINATEUR (souris), Enregistrer prépare la séance : ni carte, ni « Démarrer », ni position demandée (29/11/2026)", () => {
  // Cyprien : « ça sert à rien de démarrer une course sur PC […] ce qui est utile, c'est
  // envoyer sur la montre la séance qu'on aimerait faire ». La SOURIS, pas la largeur : une
  // tablette ou un téléphone à l'horizontale gardent la carte.
  assert.equal(REQUETE_ORDINATEUR, "(hover: hover) and (pointer: fine)");
  assert.equal(CACHE_SUR_ORDINATEUR, "[@media(hover:hover)_and_(pointer:fine)]:hidden", "la classe ne reprend plus la même requête que le JavaScript");
  const fen = (ordi: boolean) => ({ matchMedia: (q: string) => ({ matches: q === REQUETE_ORDINATEUR && ordi }) });
  assert.equal(estOrdinateur(fen(true)), true);
  assert.equal(estOrdinateur(fen(false)), false);
  assert.equal(estOrdinateur(undefined), null, "rendu serveur : on ne sait pas, on ne devine pas");
  const gr = codeNu("src/components/ghost-runner/GhostRunner.tsx");
  // La carte : ni rendue ni chargée sur ordinateur en préparation ; cachée en CSS dès le serveur.
  assert.match(gr, /const carteRendue = ordinateur !== true \|\| phase !== "setup";/);
  assert.match(gr, /\{carteRendue && \(\s*<section\s+ref=\{sectionCarte\}/, "la carte est encore rendue sur ordinateur");
  // Relecture du 29/11 : ordinateur à fenêtre étroite → « grand écran » sans carte, page figée.
  assert.match(gr, /usePleinEcran\(plein && carteRendue\);/, "la page se fige en grand écran alors qu'aucune carte n'est affichée");
  assert.match(gr, /if \(ordinateur !== false \|\| typeof window === "undefined" \|\| !window\.matchMedia\?\.\("\(max-width: 767px\)"\)\.matches\) return;\s*pleinAuto\.current = true;\s*setPlein\(true\);/, "un ordinateur à fenêtre étroite passe seul en grand écran");
  assert.match(gr, /md:border-zinc-200 \$\{phase === "setup" \? CACHE_SUR_ORDINATEUR : ""\}`/, "la carte apparaît une fraction de seconde sur ordinateur (pas cachée dès le rendu serveur)");
  // La position n'est demandée que sur téléphone ou tablette.
  assert.match(gr, /if \(ordinateur !== false \|\| positionDemandee\.current\) return;\s*positionDemandee\.current = true;\s*demanderPosition\(\);/, "un ordinateur se voit demander sa position pour une carte qu'il n'affiche pas");
  assert.match(gr, /ordinateur === false \? surveillerPermission\(/);
  // « Démarrer » du récapitulatif : absent sur ordinateur ; « Envoyer à la montre » devient le bouton principal.
  assert.match(gr, /\{ordinateur !== true && \(\s*<button\s+onClick=\{\(\) => \(targetMode === "hr" \? startHrSession\(\) : startSession\(\)\)\}\s+className=\{`[^`]*\$\{CACHE_SUR_ORDINATEUR\}`\}/, "« Démarrer » reste sur ordinateur");
  assert.match(gr, /onClick=\{sendToWatch\}[\s\S]{0,400}className=\{ordinateur\s*\? "[^"]*bg-white[^"]*text-emerald-700/, "sur ordinateur, l'envoi à la montre n'est pas le bouton principal");
  // Cyprien, 29/11 : « Tes séances du coach » ne sert qu'au téléphone (les lancer sans montre). Sur
  // ordinateur, la chaîne du coach les pousse déjà sur la montre : le bloc disparaît (rendu + CSS).
  assert.match(gr, /\{ordinateur !== true && !sensation && coachSessions\.length > 0 && \(\s*<div className=\{`mb-5 rounded-2xl border border-emerald-200 bg-white p-5 \$\{CACHE_SUR_ORDINATEUR\}`\}>/, "« Tes séances du coach » reste affiché sur ordinateur");
  // Cyprien, 29/11 : « Libre » n'a plus d'action sur ordinateur (rien à envoyer, pas de Démarrer) → masqué,
  // dès le rendu serveur (classe) ; et une souris branchée en plein réglage libre ramène à l'objectif.
  assert.match(gr, /\{ordinateur !== true && profilSport\.objectif && \(\s*<div className=\{`mb-4 flex flex-wrap items-center gap-3 \$\{CACHE_SUR_ORDINATEUR\}`\}>\s*<div className="flex gap-1 rounded-2xl bg-zinc-100 p-1">\s*\{\(\[\[false, d\["md\.objectif"\]\], \[true, d\["md\.libre"\]\]\]/, "le choix « Libre » reste proposé sur ordinateur");
  assert.match(gr, /useEffect\(\(\) => \{ if \(ordinateur === true && libre && phase === "setup"\) setLibre\(false\); \}, \[ordinateur, libre, phase\]\);/, "un ordinateur peut rester en mode libre, sans aucune action");
  // Relecture du 29/11 : sans FC max, le message renvoyait vers « le mode libre », absent sur ordinateur.
  assert.equal((gr.match(/\(ordinateur \? d\["hr\.maxInconnueOrdi"\] : d\["hr\.maxInconnue"\]\)/g) ?? []).length, 2, "sur ordinateur, « FC max inconnue » renvoie encore vers le mode libre");
  for (const lg of ["fr", "en", "de", "es", "pt"]) assert.doesNotMatch(GX[lg]["hr.maxInconnueOrdi"], /libre|free|frei|livre/i, `${lg} : le message ordinateur parle du mode libre`);
  // Relecture du 29/11 : sur ordinateur, aucun texte ne renvoie à « Démarrer » (astuce du guide montre),
  // et le capteur cardio Bluetooth, qui ne sert qu'en course, n'est pas proposé.
  assert.match(gr, /\{ordinateur !== true && <p className=\{`mt-2 text-\[11px\] text-zinc-400 \$\{CACHE_SUR_ORDINATEUR\}`\}>\{GUIDE_TIP\[lang\]/, "sur ordinateur, l'astuce du guide renvoie au bouton « Démarrer » absent");
  assert.equal((gr.match(/\{ordinateur === true \? null : hrSensor === "on" \? \(/g) ?? []).length, 2, "le capteur cardio Bluetooth est proposé sur ordinateur");
  assert.equal((gr.match(/<button onClick=\{connectHrSensor\}[^>]*className=\{`\$\{CACHE_SUR_ORDINATEUR\}/g) ?? []).length, 2, "le bouton du capteur apparaît sur ordinateur au rendu serveur");
  // Le seul chemin qui charge une séance (et dit « clique Démarrer ») est ce bloc, absent sur ordinateur.
  assert.equal((gr.match(/applyCoachSession\(s\)/g) ?? []).length, 1, "une séance du coach se charge par un autre chemin, peut-être visible sur ordinateur");
  // Revue de la page (29/11) : un bouton rond allumé se lit « allumé » (vert), plus en noir ;
  // et le titre du bloc ne répète plus « Allure », que dit déjà le bouton du dessous.
  const btn = codeNu("src/components/carte/commandesCarte.tsx");
  assert.match(btn, /\$\{actif \? "bg-white text-emerald-600 ring-2 ring-emerald-500"/, "un bouton allumé n'est plus vert");
  assert.doesNotMatch(btn, /actif \? "bg-zinc-900/, "un bouton allumé repasse au noir");
  assert.match(gr, /\? \(!profilSport\.objectif \? d\[`sport\.\$\{sport\}`\] : libre \? d\["md\.libre"\] : d\["md\.objectif"\]\)/, "le titre du bloc répète de nouveau le mode (« Allure »)");
});

test("sur téléphone, les plans d'entraînement se lisent en lignes compactes et en liste empilée", () => {
  const src = codeNu("src/app/dashboard/plans/PlansView.tsx");
  // 15/12/2026 (« ça fait trop IA ») : la grille de grosses cartes photo devient UNE LISTE,
  // une ligne par plan (distance en chiffres de dossard, nom, description, actions). Sur
  // téléphone, la ligne garde un petit rembourrage et la photo n'apparaît qu'au détail.
  const liste = src.slice(0, src.indexOf("const prog = PROGRAMMES[choisi];"));
  assert.ok(liste.length > 0 && src.includes("const prog = PROGRAMMES[choisi];"), "la vue liste n'est plus repérable");
  assert.match(liste, /<ul className="divide-y divide-zinc-100 overflow-hidden rounded-2xl/, "les plans ne sont plus une liste à lignes");
  assert.match(liste, /<li key=\{cle\} className="group relative flex gap-4 px-4 py-4 [^"]*sm:px-5/, "les lignes de plans ont repris un grand rembourrage sur téléphone");
  assert.doesNotMatch(liste, /<img/, "la liste des plans affiche de nouveau une photo par plan (grosses cartes)");
  assert.doesNotMatch(liste, /grid-cols-3/, "la liste des plans est redevenue une grille de cartes");
  // Le tableau des semaines (5 colonnes, 640 px) ne tient pas en 375 px : une liste empilée le remplace.
  assert.match(src, /<ul className="divide-y divide-zinc-100 border-t border-zinc-200 sm:hidden">/, "la liste empilée des semaines a disparu sur téléphone");
  assert.match(src, /hidden [^"]*sm:block/, "le tableau des semaines s'affiche aussi sur téléphone (5 colonnes en 375 px)");
  assert.match(src, /min-w-\[640px\]/, "le tableau des semaines n'a plus de largeur minimale (colonnes écrasées)");
});

test("les libellés de la barre existent dans les cinq langues", () => {
  const src = readFileSync(BARRE, "utf8");
  for (const cle of ["accueil", "carte", "enregistrer", "calendrier", "plus", "tout", "fermer"]) {
    assert.equal([...src.matchAll(new RegExp(`\\b${cle}: "`, "g"))].length, 5, `« ${cle} » manque à une langue`);
  }
});

test("le service worker ne s'installe pas en développement", () => {
  // ⚠️ Il sert /_next/static/ CACHE D'ABORD : juste en production (URL hachées), faux
  // avec `next dev` où la feuille de style garde la même URL. Cinq fois en deux jours,
  // des classes présentes dans le DOM sans règle CSS — un faux bogue Tailwind.
  const src = codeNu("src/components/pwa/PwaClient.tsx");
  const i = src.indexOf('serviceWorker.register("/sw.js")');
  assert.ok(i > 0, "l'enregistrement du service worker a disparu");
  assert.ok(/process\.env\.NODE_ENV !== "production"/.test(src.slice(Math.max(0, i - 400), i)),
    "le service worker s'enregistre aussi en développement : le cache resservira du CSS périmé");
});

test("« Mes activités » ouvre la LISTE DES SORTIES, et reste allumé sur ses onglets", () => {
  // Cyprien, 23/10/2026 : « je viens de faire une sortie vélo et je ne la vois pas dans mes
  // activités ». Elle était synchronisée depuis 11 h 53 — mais l'entrée « Mes activités »
  // ouvrait la Vitrine (trophées), qui n'affiche aucune sortie.
  const entree = NAV_GROUPES.flatMap((g) => g.items).find((d) => d.tk === "nav.performances");
  assert.equal(entree?.href, "/dashboard/activites", "« Mes activités » n'ouvre plus la liste des sorties");
  // Les onglets frères et la fiche d'une séance gardent l'entrée allumée : sans cela, on
  // ne sait plus où l'on est dès qu'on change d'onglet.
  for (const p of ["/dashboard/activites", "/dashboard/trophees", "/dashboard/segments", "/dashboard/activite", "/dashboard/survol"]) {
    assert.ok(estActive(p, "/dashboard/activites"), `« Mes activités » s'éteint sur ${p}`);
  }
  assert.ok(!estActive("/dashboard/health", "/dashboard/activites"), "« Mes activités » s'allume hors de son sujet");
  // Une seule entrée allumée à la fois, quelle que soit la page.
  for (const p of ["/dashboard/trophees", "/dashboard/activite", "/dashboard/health", "/dashboard/calendrier"]) {
    const allumees = NAV_GROUPES.flatMap((g) => g.items).filter((d) => estActive(p, d.href)).map((d) => d.href);
    assert.equal(allumees.length, 1, `${p} allume ${allumees.length} entrées : ${allumees.join(", ")}`);
  }
});

test("le menu du profil et les notifications se ferment d'un clic n'importe où dans la page", () => {
  // 09/11/2026 — Cyprien : « je suis obligé de cliquer sur le haut blanc de la page ». L'en-tête
  // porte un `backdrop-filter` (flou) : il devient le cadre de ses enfants `fixed`, et le voile
  // `fixed inset-0` qui devait capter le clic ne couvrait plus que l'en-tête.
  const top = codeNu("src/components/layout/TopBar.tsx");
  const entete = top.match(/<header className="([^"]*)"/)?.[1] ?? "";
  if (/backdrop-|transform|filter|will-change/.test(entete)) {
    assert.doesNotMatch(top, /fixed inset-0[^"]*" onClick=/, "un voile `fixed inset-0` dans l'en-tête flouté ne couvre que l'en-tête");
  }
  assert.match(top, /document\.addEventListener\("pointerdown", dehors\)/, "plus d'écouteur de clic hors du menu");
  assert.match(top, /openMenu && menuRef\.current && !menuRef\.current\.contains\(cible\)\) setOpenMenu\(false\)/, "un clic hors du menu du profil ne le ferme plus");
  assert.match(top, /openNotif && notifRef\.current && !notifRef\.current\.contains\(cible\)\) setOpenNotif\(false\)/, "un clic hors des notifications ne les ferme plus");
  assert.match(top, /<div ref=\{menuRef\} className="relative">/, "la zone du menu n'est plus repérée : tout clic, même dedans, le fermerait");
  assert.match(top, /<div ref=\{notifRef\} className="relative">/, "la zone des notifications n'est plus repérée");
  assert.match(top, /e\.key === "Escape"\) \{ setOpenNotif\(false\); setOpenMenu\(false\); \}/, "Échap ne ferme plus les menus");
});

test("aucun mot ne touche le trait d'un anneau : les libellés vivent sous le cercle", () => {
  // 09/11/2026 — captures de Cyprien : « préparation » (anneau de l'objectif) et « Bonne forme »
  // (score de forme) tombaient là où le cercle se resserre et touchaient le trait.
  const bento = codeNu("src/components/dashboard/BentoDashboard.tsx");
  const centres = [...bento.matchAll(/<div className="absolute inset-0 flex[^"]*items-center justify-center[^"]*">([\s\S]*?)\n\s*<\/div>/g)].map((m) => m[1]);
  assert.ok(centres.length >= 3, `${centres.length} centres d'anneau trouvés`);
  for (const c of centres) {
    assert.ok(!c.includes("fl.rate("), "le verdict de forme est revenu dans l'anneau");
  }
  // Puis retiré tout à fait (même jour, Cyprien : « ça fait bizarre ») : le J‑40 suffit.
  assert.doesNotMatch(bento, /\bprep:|hl\.prep/, "le mot « préparation » est revenu autour de l'anneau de l'objectif");
  assert.match(bento, /<span className="text-\[11px\] font-medium leading-none text-zinc-500">\{fl\.rate\(forme\.total\)\}<\/span>/, "le verdict de forme a disparu de sous l'anneau");
});

// 22/12/2026 — les 35 écrans du tableau de bord mesurés à 390, 360 et 320 px (« Affichage agrandi » de l'iPhone).
test("petits écrans : rien ne sort de l'écran (agenda, en-tête, Communauté, Montre, Ligues)", () => {
  // Une course au nom long poussait la ligne de l'Agenda à 524 px sur 390 : `flex-1` seul ne rétrécit pas sous son texte.
  assert.match(codeNu("src/components/training/CalendarView.tsx"), /className="min-w-0 flex-1 space-y-2 border-l border-zinc-100/,
    "la colonne de l'Agenda ne rétrécit plus : un nom de course long sort de l'écran");
  // À 320 px, le champ de recherche gardait sa largeur et poussait la photo de profil dehors.
  const entete = codeNu("src/components/layout/TopBar.tsx");
  assert.match(entete, /ref=\{searchRef\} className="relative min-w-0 flex-1 max-w-md"/, "la recherche de l'en-tête ne rétrécit plus");
  assert.match(entete, /outline-none min-w-0 flex-1"/, "le champ de recherche garde sa largeur par défaut");
  // Les trois onglets de Communauté tenaient à 390 px, pas à 360.
  const amis = codeNu("src/components/social/AjouterAmis.tsx");
  assert.match(amis, /whitespace-nowrap rounded-xl px-1\.5 py-2 text-\[13px\][^`]*sm:px-4/, "les onglets de Communauté ont repris leurs marges d'ordinateur sur téléphone");
  assert.match(amis, /<I className="hidden h-4 w-4 shrink-0 min-\[400px\]:block" \/>\{l\}/, "l'icône des onglets ne s'efface plus sur les petits écrans");
  // Montre : « 23h26 » débordait de sa case à 360 px.
  const cases = codeNu("src/app/dashboard/sync/page.tsx").match(/bg-white px-1\.5 py-4 text-center sm:p-4/g) ?? [];
  assert.equal(cases.length, 3, "les trois chiffres de la page Montre ont repris leurs marges d'ordinateur");
  assert.match(codeNu("src/components/gamification/LeaguesHub.tsx"), /<t\.I className="relative hidden h-4 w-4 shrink-0 min-\[414px\]:block"/,
    "les onglets Ligue / Badges / Défis dépassent à nouveau à 320 px");
  assert.match(codeNu("src/components/gamification/LeaguesHub.tsx"), /flex w-fit max-w-full gap-1 overflow-x-auto rounded-2xl/, "en allemand, les onglets de Ligues sortent de l'écran à 360 px");
  assert.match(codeNu("src/components/gamification/LeaguesHub.tsx"), /grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">\s*\{ACTIONS/, "les façons de gagner des points débordent à 320 px");
  assert.match(codeNu("src/components/avis/AvisForm.tsx"), /mt-2\.5 flex flex-wrap items-center/, "« Excellent » sort de la carte sur la page Avis");
  assert.match(codeNu("src/components/dashboard/StreakCard.tsx"), /aspect-square w-full max-w-5/, "les 14 pastilles de la série sont coupées à 320 px");
});

// 22/12/2026 — le graphique, dessiné sur 640 px puis réduit à 300, affichait ses dates à 5 px sur téléphone.
test("petits écrans : graphique lisible, cible cardiaque et libellé entiers", () => {
  const g = codeNu("src/components/indicateurs/GrapheIndicateur.tsx");
  assert.match(g, /const mesurer = \(\) => \{ if \(el\.clientWidth > 0\) setLargeur\(el\.clientWidth\); \};\s*mesurer\(\);\s*const o = new ResizeObserver\(mesurer\);\s*o\.observe\(el\);/, "le graphique ne suit plus la largeur de l'écran");
  assert.match(g, /<div ref=\{boite\} className="relative">/, "la largeur du graphique n'est plus mesurée");
  assert.match(g, /\[g, n, L, H\]\)/, "les points ne se replacent plus quand la largeur change");
  assert.match(g, /datesVues\.has\(i\) &&/, "les dates ne passent plus par indicesDates");
  assert.match(g, /absolute top-1 whitespace-nowrap[\s\S]{0,200}transform: `translateX\(-\$\{\(xs\[survol\] \/ L\) \* 100\}%\)`/, "l'info-bulle s'écrase de nouveau contre le bord droit");
  assert.deepEqual(tailleGraphe(262), { L: 262, H: 200 }, "sur téléphone, un pixel du dessin vaut un pixel de l'écran");
  assert.deepEqual(tailleGraphe(1000), { L: 640, H: 240 }, "sur ordinateur, le dessin ne change pas");
  // Une date « 15/12 » fait environ 28 px : deux dates voisines gardent au moins 34 px.
  for (const L of [230, 262, 332, 640]) for (const n of [1, 2, 7, 12, 28, 42, 90, 180]) {
    const v = indicesDates(n, L);
    assert.equal(v[v.length - 1], n - 1, `la date du jour manque (n=${n}, L=${L})`);
    for (let k = 1; k < v.length; k++) assert.ok(((v[k] - v[k - 1]) / n) * (L - 54) >= 34, `dates qui se touchent (n=${n}, L=${L})`);
  }
  assert.deepEqual(indicesDates(12, 262), [0, 3, 6, 11], "téléphone : quatre dates lisibles");
  assert.match(g, /min-h-\[200px\]/, "la page saute quand le graphique prend sa hauteur");
  assert.match(g, /\(\(e\.clientX - r\.left\) \/ r\.width\) \* L;/, "le doigt ne désigne plus le bon jour");
  assert.deepEqual(indicesDates(12, 640), [0, 2, 4, 6, 8, 10, 11], "ordinateur : dates d'avant");
  // 25/12/2026 : trois chiffres côte à côte. Mesuré à 320 px (case de 81 px) : « cartographiés », « cartografados »
  // et « 39 000 » tiennent avec ces marges et ces tailles ; en 24 px, « 39 000 » passait sur deux lignes.
  const accueil = codeNu("src/app/(accueil)/page.tsx");
  assert.match(accueil, /bg-white px-1 py-6 text-center sm:px-6/, "« cartographiés » déborde de sa case à 320 px");
  assert.match(accueil, /mt-1 text-\[11px\] leading-snug text-zinc-500 min-\[360px\]:text-xs sm:text-sm">\{s\.nom\}/, "« cartographiés » déborde de sa case à 320 px");
  assert.match(accueil, /whitespace-nowrap text-xl font-semibold tracking-tight min-\[360px\]:text-2xl sm:text-3xl">\{s\.valeur\}/, "« 39 000 » se coupe en deux lignes à 320 px");
  assert.match(codeNu("src/components/dashboard/BentoDashboard.tsx"), /"w-14 text-zinc-500">\{s\.label\}/, "« Profundo » dépasse de sa colonne en espagnol");
  assert.match(codeNu("src/components/ghost-runner/GhostRunner.tsx"), /c\.v\.length > 6 \? "text-\[18px\] max-\[374px\]:text-\[15px\] md:text-\[22px\]" : "text-\[22px\]"/, "« 138–148 bpm » touche le bord de la carte");
  assert.match(codeNu("src/components/carte/commandesCarte.tsx"), /line-clamp-2 w-full text-center text-\[14px\] font-bold/, "« Os meus percursos » est de nouveau coupé sous le gros bouton");
  // Cinq sports sur une ligne : au-delà de 9 lettres, le mot est coupé (« Caminha… », « Senderi… », 22/12/2026).
  const sports = [...codeNu("src/components/ghost-runner/ghostI18n.tsx").matchAll(/"sport\.(?:course|trail|velo|marche|rando)": "([^"]*)"/g)].map((m) => m[1]);
  assert.equal(sports.length, 25, "cinq sports dans cinq langues");
  for (const m of sports) assert.ok(m.length <= 9, `« ${m} » est trop long pour le choix du sport sur téléphone`);
  assert.match(codeNu("src/components/ghost-runner/ChoixSport.tsx"), /max-\[374px\]:text-\[10\.5px\]/, "le choix du sport ne rétrécit plus sur petit écran");
  assert.match(codeNu("src/components/carte/commandesCarte.tsx"), /etroit \? "truncate text-\[11px\] md:text-\[12px\]" : "line-clamp-2 text-\[12px\] leading-tight md:leading-normal"/, "« Fréquence cardiaque » est de nouveau coupé");
});

console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
if (fails.length) { for (const f of fails) console.log("  ✗ " + f); process.exit(1); }
