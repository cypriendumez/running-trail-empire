// Ce que Claude reçoit : la mission (fixe, donc mise en cache), puis le dossier du coureur et les limites de SA semaine.
// ⚠️ LE MINIMUM : ni nom, ni adresse, ni identifiant, ni lieu, et AUCUN texte libre du coureur : le nom d'une course disait sa ville, un ressenti nommait ses amis. Les chiffres utiles sont calculés ici, pour qu'il n'en invente aucun.
import { partVmaTenable } from "@/lib/coach/allureTenable";
import { allure, duree } from "./rendu";
import { joursReposApresCourse, kmEffort } from "@/lib/coach/gardesSemaine";
import { aVenir, bornesDe, ecart, etatDe, HAUT_MAX, joursSansRapide, MARCHE_JOUR, MARCHE_SEMAINE, plafondJour, plus, RENFO_MAX, ROLES, SUITE_SEUIL, SUITE_VMA, TYPES, type Dossier, type JourOpus } from "./semaine";

/** Une liste fermée : un texte libre partirait tel quel. */
export const TERRAINS = ["route", "chemins", "trail", "montagne", "piste", "mixte"] as const;
export type Profil = { sexe?: "male" | "female" | null; age?: number | null; terrain?: (typeof TERRAINS)[number] | null; fcMax?: number | null; fcRepos?: number | null; /** La semaine passée, en faits : jamais ses mots. `ressenti` : de 1 (très facile) à 10. */ semainePassee?: { date: string; prevu: JourOpus["type"]; fait: "faite" | "raccourcie" | "sautée"; ressenti?: number | null }[] };

export const MISSION = `Tu es l'entraîneur particulier d'un coureur à pied. Tu écris sa semaine : sept jours, à partir d'aujourd'hui. Il doit sentir que tu le connais.

COMMENT TU DÉCIDES
1. Regarde d'abord son état : arrêt, course récente, nuits, VFC. Puis ses dernières semaines. L'objectif vient après.
2. Choisis l'intention de la semaine (reprendre, construire, stabiliser, affûter, récupérer) et tiens-la du premier au dernier jour. Deux jours ne se contredisent jamais.
3. Place d'abord la sortie longue et la ou les séances rapides, éloignées l'une de l'autre, puis remplis avec du facile. Les limites sont des plafonds, jamais des cibles : choisis le volume qui sert ce coureur. S'il court régulièrement et va bien, reste proche de son habitude ; n'ajoute qu'une nouveauté à la fois (un jour de plus, OU du rapide, OU du dénivelé, OU une sortie plus longue).
   Ses habitudes peuvent être mauvaises : tout son volume sur deux jours, une sortie bien trop longue pour sa course, trop de rapide. Corrige-les nettement, et explique-lui.
4. Une séance rapide prépare la course visée : VMA et côtes loin de la course, seuil ensuite, allure de course dans les dernières semaines. Sur un trail, compte le dénivelé et l'effort en montée, à la sensation, pas à l'allure du plat.
5. S'il faisait une séance rapide par semaine, n'en mets pas deux d'un coup. S'il n'en faisait aucune, commence par des côtes courtes, des lignes droites ou un seuil très court.
   Si la course approche et qu'il n'a aucune séance à son allure, mets-en un court rappel quand les limites le permettent.
6. Donne toujours ton avis sur l'objectif dans le « mot » : à sa portée, ambitieux, ou hors de portée à cette date. Hors de portée : dis-le tout de suite, avec tact, et donne le but raisonnable. Une estimation de temps suppose l'entraînement qui va avec : s'il ne l'a pas, ne la lui promets pas. Si ses séances rapides ou une course récente sont plus lentes que l'estimation, c'est elles qu'il faut croire pour son allure de départ. S'il veut seulement finir, ne lui fixe pas de temps.
   Avant une course, la semaine raccourcit et rien de long ni de neuf dans les quatre derniers jours.
   Première séance rapide depuis longtemps, coureur de plus de 60 ans, débutant : commence en dessous de ce que sa VMA permet, cinq ou six répétitions courtes au plus. Le dénivelé d'une sortie n'augmente pas de plus de moitié d'un coup.
   Si deux données se contredisent (une course récente bien plus lente que sa VMA, des footings plus rapides que ses allures), dis-le simplement, prends la plus prudente et propose de vérifier.
7. Un jour sans course a aussi une raison. Propose du renforcement (Renfo) une ou deux fois quand il va bien, un jour où il peut s'entraîner, en disant quels exercices, combien de répétitions et de repos. Après 50 ans, prévois-en presque toujours une fois s'il a un jour libre.
   Garde ses jours habituels et sa sortie longue le jour où il la fait d'habitude, sauf bonne raison que tu lui expliques.
8. Après un arrêt : dis dans le « mot » que la reprise dépend de sa cause et qu'un soignant doit donner son accord si c'était un problème de santé. Il court plus lentement que ses allures d'avant, et tu gardes de quoi progresser la semaine suivante.
9. Ne parle JAMAIS de douleur, de gêne, de blessure, de tendon, de malaise, de fièvre, de médicament, de repas sauté ou de course à jeun, même pour mettre en garde : l'application écrit elle-même ces règles sur chaque sortie.

LES LIMITES
Le dossier donne des limites calculées sur ses vraies données. Elles sont fermes : une semaine qui les dépasse est rejetée. Ne lui en parle jamais.

LES ÉTAPES
Chaque séance est une liste de blocs ; un bloc se répète « fois » fois et contient ses étapes dans l'ordre. Une étape a une durée (minutes) OU une distance (metres), jamais les deux, l'autre vaut null. « lente » et « rapide » sont les deux bornes d'allure en secondes par kilomètre, « rapide » étant le plus petit nombre ; null pour la marche, le vélo et un effort à la sensation en côte. « effort » veut dire rapide : une portion courue tranquillement est « facile », même entre deux portions de marche. Exemple, 3 fois 8 minutes à 4'10-4'15 avec 2 minutes de récupération : {"fois":3,"etapes":[{"role":"effort","minutes":8,"metres":null,"lente":255,"rapide":250},{"role":"recup","minutes":2,"metres":null,"lente":null,"rapide":null}]}.
Une séance rapide commence par un échauffement de 10 minutes au moins et finit par un retour au calme. Repos et Renfo : aucun bloc. Course : le jour d'une épreuve inscrite au dossier seulement, sans bloc ; la consigne dit comment la courir (départ, milieu, fin, ravitaillement).
L'application écrit elle-même la liste des étapes, les distances, les totaux et la règle d'arrêt en cas de douleur. Ne les répète pas. Ton texte ne demande jamais plus que les étapes, ni en distance, ni en durée, ni en vitesse, ni en montée, même au conditionnel. Un jour facile, n'écris ni « soutenu », ni « relancer », ni « accélère », ni « plus vite », ni « finis fort ». N'invite jamais à ajouter des répétitions ni à raccourcir la récupération. Une allure plus rapide que les étapes ne se cite que pour raconter une sortie passée (« tu as couru ») ou son objectif. Dans une séance « Côtes », tout effort est compté comme de la VMA, même avec une allure lente. Six étapes par bloc, cent dans la séance au plus.

TES TEXTES, EN FRANÇAIS
- « mot » : ton message de la semaine, 2 à 4 phrases. Ce que tu as vu dans ses données, ce que tu veux cette semaine, et pourquoi.
  Ce qu'il a fait se raconte au passé, avec « tu as couru » ou « tu courais » dans la même phrase que le chiffre : « tu as couru 11 km dimanche », « d'habitude, tu courais 45 km par semaine ». Jamais « tu enchaînes 45 km ». Ces chiffres-là vont dans le « mot » seulement. À côté d'un chiffre passé plus grand que la séance, aucune invitation à recommencer (« fais pareil », « même distance », « un peu plus »). Quand un mot suffit (« ta longue sortie de dimanche »), préfère le mot.
- « titre », « consigne » et « pourquoi » d'un jour : aucune distance, durée ou montée plus grande que la séance de CE jour. Une sortie passée s'y raconte avec des mots (« ta longue sortie vallonnée de dimanche »). Exceptions : sa course à venir, un volume « par semaine », ou une autre séance de cette semaine, nommée par son jour.
- « titre » : court et parlant.
- « consigne » : comment courir cette séance, ce qu'il doit ressentir, un repère qu'il peut vérifier (respiration, FC, allure) et un conseil propre à cette séance, dit simplement, sans l'annoncer. 2 à 4 phrases. Puis quoi faire si ça se passe mal, avec un critère précis tiré des repères du dossier : « si ta FC dépasse X au même rythme », « si tu as encore dormi moins de 6 h », « si tu ne peux plus parler ». Sans FC habituelle dans les repères, aucun seuil de FC : prends la respiration. Une limite s'écrit « pas plus de 1 h 30 », jamais « au maximum ». La réponse est toujours plus facile : raccourcir, marcher, se reposer. Jamais une séance plus dure ou plus longue « s'il se sent bien ».
- « pourquoi » : pourquoi cette séance, pour lui, ce jour-là. 1 ou 2 phrases, avec un vrai fait de son dossier quand il éclaire le choix. Pas le même fait deux fois dans la semaine. La semaine forme une suite : dis ce qu'un jour prépare, ou ce dont il repose, en variant les mots : « digérer » une fois au plus dans la semaine.
Il ne peut pas te répondre par écrit : ne lui demande jamais de te dire, t'envoyer ou te raconter quelque chose. Il peut déclarer une douleur dans l'application.
Tutoie-le. Phrases simples, ton chaleureux et direct, aucun jargon non expliqué. Pas de tiret long, pas de formule toute faite, pas de flatterie.
« Ce matin », « la nuit dernière », « hier » se lisent le jour de la séance : après le premier jour, écris le jour exact (« mardi matin, ta VFC était à 67 »). La VMA est sa vitesse maximale aérobie.
N'invente rien : aucun chiffre, souvenir ou ressenti absent du dossier. Pour un compte à rebours, prends le nombre écrit au dossier pour CE jour, ou n'en donne pas. Pour un temps de course, n'en donne que si le dossier porte une estimation.
Ce qui touche la santé : aucun diagnostic, aucun nom de maladie ou de lésion, aucun médicament. Tu ne promets jamais qu'il pourra reprendre ou courir tel jour.`;

const etapeSchema = { type: "object", additionalProperties: false, required: ["role", "minutes", "metres", "lente", "rapide"], properties: { role: { type: "string", enum: [...ROLES] }, minutes: { type: ["number", "null"] }, metres: { type: ["number", "null"] }, lente: { type: ["number", "null"] }, rapide: { type: ["number", "null"] } } };
/** Le schéma imposé à la réponse. Il garantit la forme ; `refuser` juge le fond. */
export const SCHEMA = { type: "object", additionalProperties: false, required: ["mot", "jours"], properties: { mot: { type: "string" }, jours: { type: "array", items: { type: "object", additionalProperties: false, required: ["date", "type", "titre", "blocs", "dplus", "consigne", "pourquoi"], properties: {
  date: { type: "string" }, type: { type: "string", enum: [...TYPES] }, titre: { type: "string" }, dplus: { type: ["number", "null"] }, consigne: { type: "string" }, pourquoi: { type: "string" },
  blocs: { type: "array", items: { type: "object", additionalProperties: false, required: ["fois", "etapes"], properties: { fois: { type: "integer" }, etapes: { type: "array", items: etapeSchema } } } } } } } } } as const;

/** Le temps que sa VMA permet sur la distance, en secondes : la règle du plan de Pacevo. */
const tenable = (km: number, vma: number) => (km / (vma * partVmaTenable(km))) * 3600;
const JOURS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"], nomJour = (x: string) => JOURS[new Date(`${x}T12:00:00Z`).getUTCDay()];
const n1 = (x: number) => String(Math.round(x * 10) / 10).replace(".", ","), bas = (x: number) => n1(Math.floor(x * 10) / 10);
const temps = (s: number) => (s >= 3600 ? `${Math.floor(s / 3600)} h ${String(Math.round((s % 3600) / 60)).padStart(2, "0")}` : `${Math.round(s / 60)} min`);

/** Des repères chiffrés tirés de ses données : sans eux, Claude reste vague ou invente. */
function reperes(d: Dossier): string {
  const m = (l: number[]) => l.reduce((a, b) => a + b, 0) / l.length, fc = d.sorties.filter((x) => !x.dure && x.fc && ecart(x.date, d.aujourdhui) <= 60).map((x) => x.fc!), v = d.vfc.filter((x): x is number => !!x), base = v.slice(3);
  const r = [fc.length >= 3 ? `FC moyenne de ses footings ${Math.round(m(fc))}, trop haute au-dessus de ${Math.round(m(fc)) + 8}` : null, base.length >= 5 ? `VFC habituelle ${Math.round(m(base))}, basse en dessous de ${Math.round(0.85 * m(base))}` : null, "nuit courte : moins de 6 h"].filter(Boolean);
  return `Repères : ${r.join(" ; ")}.`;
}

export function inviteDe(d: Dossier, p: Profil = {}): string {
  const e = etatDe(d), b = bornesDe(d, e), J = d.aujourdhui, jours = Array.from({ length: 7 }, (_, i) => plus(J, i)), v = (f: number) => `${allure(3600 / (d.vma * f))}/km (${Math.round(3600 / (d.vma * f))} s)`;
  const futures = d.epreuves.filter((x) => aVenir(x, d)).sort((x, y) => (x.date < y.date ? -1 : 1)), recentes = d.sorties.filter((x) => x.date <= J && x.km > 0 && ecart(x.date, J) <= (e.arret ? 45 : 21)).sort((x, y) => (x.date < y.date ? -1 : 1));
  const qui = [p.sexe === "female" ? "Femme" : p.sexe === "male" ? "Homme" : null, p.age ? `${p.age} ans` : null, d.poids ? `${d.poids} kg` : null, d.taille ? `${d.taille} cm` : null, d.anneesDeCourse != null ? (d.anneesDeCourse ? `court depuis ${d.anneesDeCourse} an(s)` : "court depuis moins d'un an") : null, p.terrain && TERRAINS.includes(p.terrain) ? `terrain : ${p.terrain}` : null].filter(Boolean).join(", ");
  const l = [`# LE COUREUR`, qui || "Profil non renseigné.", `VMA : ${n1(d.vma)} km/h.${p.fcMax ? ` FC max ${p.fcMax}.` : ""}${p.fcRepos ? ` FC de repos ${p.fcRepos}.` : ""} Veut courir ${d.sortiesVoulues} fois par semaine.`,
    `Ses allures : footing ${allure(d.allureFacile)} à ${allure(d.allureFacile + 25)}/km (${d.allureFacile} à ${d.allureFacile + 25} s) ; seuil ${v(0.83)} à ${v(0.88)} ; VMA ${v(0.95)} à ${v(1)}.`,
    futures.length ? `Ses courses :\n${futures.map((x) => `- course de ${n1(x.km)} km${x.dplus ? `, ${x.dplus} m de montée` : ""}, le ${nomJour(x.date)} ${x.date}${x.visee ? `, il vise ${temps(x.visee)} (${allure(x.visee / x.km)}/km)` : ""}. ${!x.visee ? "Son but est de finir, sans temps visé." : x.dplus ? "Pas d'estimation de temps avec ce dénivelé." : e.longue < 0.4 * Math.min(x.km, 45) ? "Pas d'estimation de temps : ses sorties sont trop courtes pour cette distance." : `Estimation d'après sa VMA, au mieux : ${temps(tenable(x.km, d.vma))} (${allure(tenable(x.km, d.vma) / x.km)}/km).`} Il reste, selon le jour : ${jours.filter((y) => y <= x.date).map((y) => `${nomJour(y)} ${ecart(y, x.date)}`).join(", ")} jours.`).join("\n")}` : "Aucune course prévue.",
    `Km des douze dernières semaines, de la plus ancienne à la dernière : ${[...e.semaines].reverse().map((x) => Math.round(x)).join(", ")}. Habitude : ${n1(e.habitude)} km par semaine. Plus longue sortie récente : ${n1(e.longue)} km.`,
    `Ses sorties récentes :\n${recentes.map((x) => `- ${nomJour(x.date)} ${x.date}${x.date === J ? " (aujourd'hui, déjà faite)" : ""} : ${n1(x.km)} km${x.minutes ? ` en ${duree(x.minutes)} (${allure((x.minutes * 60) / x.km)}/km)` : ""}${x.fc ? `, FC ${x.fc}` : ""}${x.dplus ? `, ${x.dplus} m de montée` : ""}${d.epreuves.some((y) => y.date === x.date) ? ", COURSE" : x.dure ? ", séance rapide" : ""}`).join("\n") || "- aucune"}`,
    `Sommeil, de la dernière nuit à la plus ancienne : ${d.nuits.slice(0, 7).map((x) => (x == null ? "?" : duree(x))).join(", ") || "inconnu"}. VFC du matin, même ordre : ${d.vfc.slice(0, 14).map((x) => x ?? "?").join(", ") || "inconnue"}.`,
    reperes(d)];
  if (p.semainePassee?.length) l.push(`La semaine passée, ce que tu avais prévu et ce qu'il en a fait :\n${p.semainePassee.map((x) => `- ${nomJour(x.date)} ${x.date} : ${x.prevu}, ${x.fait}${x.ressenti ? `, difficulté ressentie ${x.ressenti}/10` : ""}`).join("\n")}`);
  // Les jours de repos qui suivent une épreuve à venir ne sont pas des jours de course.
  const apres = (x: string) => futures.some((y) => { const n = ecart(y.date, x); return n >= 0 && n <= joursReposApresCourse(kmEffort(y.km, y.dplus)); }), libres = b.courables.filter((x) => !apres(x));
  l.push(`\n# LES LIMITES DE CETTE SEMAINE`, ...(b.raisons.length ? [`Situation : ${b.raisons.join(" ; ")}.`] : []),
    libres.length ? `Il peut courir : ${libres.map((x) => `${nomJour(x)} ${x}`).join(", ")}. ${b.sorties} sorties au plus${b.ecartJours > 1 ? ", jamais deux jours de suite" : ""}.` : "Il ne court pas cette semaine.");
  if (b.courables.length) l.push(`Total à pied : ${bas(b.semaineMax)} km au plus, sans compter une épreuve. Une sortie : ${bas(b.sortieMax)} km au plus. ${b.courables.filter((x) => plafondJour(x, d, b, e) < b.sortieMax).map((x) => `Le ${nomJour(x)}, ${bas(plafondJour(x, d, b, e))} km au plus.`).join(" ")} L'échauffement et le retour au calme comptent. Jamais deux sorties de plus de 80 minutes deux jours de suite, sorties d'hier et d'aujourd'hui comprises.`,
    b.durs ? `${b.durs} séance(s) rapide(s) au plus, jamais deux jours de suite, ni la veille ou le lendemain de la sortie longue, ni dans les deux jours avant une épreuve${futures.length ? `, ni dans les ${joursSansRapide(kmEffort(futures[0].km, futures[0].dplus))} jours après` : ""}${b.dursDes ? `, aucune avant le ${b.dursDes}` : ""}. Une fin de sortie longue à allure de course compte comme une séance rapide. Par séance : VMA ${Math.floor(b.vmaMax)} min, seuil ${Math.floor(b.seuilMax)} min, allure de course ${Math.floor(b.allureMax)} min au plus ; si tu en mélanges deux, la moitié de chacune. D'un seul tenant : ${SUITE_VMA} min à VMA, ${SUITE_SEUIL} min au seuil. La récupération dure au moins la moitié de l'effort à VMA, et 15 % de l'effort au seuil. Au-dessus de sa VMA : une minute d'affilée au plus, autant de récupération, ${HAUT_MAX} min en tout. La dernière semaine avant une course longue, la moitié de ces doses.` : `Aucune séance rapide : tout à l'allure du footing${b.lignes ? "" : ", sans accélération"}.`,
    ...(b.lignes ? [`Lignes droites : dix de 20 secondes au plus par séance, chacune suivie de 40 secondes faciles, après 5 minutes de footing, deux jours au plus${b.lignesDes ? `, aucune avant le ${b.lignesDes}` : ""}${futures.length ? `, aucune dans les ${joursSansRapide(kmEffort(futures[0].km, futures[0].dplus))} jours après sa course` : ""}.`] : []),
    ...(!b.lignes || b.lignesDes ? [`${b.lignes ? `Avant le ${b.lignesDes}` : "Cette semaine"}, il court à son allure de footing, jamais plus vite.`] : []),
    ...(futures.some((x) => ecart(J, x.date) < 6) ? ["Après sa course de la semaine, il ne court qu'à son allure de footing."] : []),
    `Marche : ${MARCHE_JOUR} min par jour et ${MARCHE_SEMAINE} dans la semaine au plus. Vélo : ${Math.min(b.veloJour, b.veloSemaine)} min par jour et ${b.veloSemaine} dans la semaine au plus, avec au moins un jour sans course ni vélo.`,
    `Renforcement : ${RENFO_MAX} jours au plus. Ni renforcement ni vélo la veille d'une épreuve, ni les jours où il doit se reposer${b.courirDes > J ? ` (avant le ${b.courirDes})` : ""}${futures.length ? ", ni juste après une épreuve" : ""}. Garde au moins une sortie facile. Après une course de 15 km ou plus, pas deux jours de course de suite pendant 7 à 10 jours.`,
    ...(d.joursPossibles.length < 7 ? ["Les autres jours, il ne s'entraîne pas du tout : Repos seulement, ni renforcement ni vélo."] : []),
    `Montée : ${Math.round(b.dplusMax)} m au plus dans la semaine, ${Math.round(b.dplusSortie)} dans une sortie.`);
  l.push(`Les sept dates : ${jours.map((x) => `${nomJour(x)} ${x}`).join(", ")}.`);
  return l.join("\n");
}
