/**
 * LE FILTRE DES CONSEILS DE L'IA — son jeu de phrases, dans les cinq langues.
 *
 * Réécrit deux fois le 23/12/2026 avec des listes de tournures et d'exceptions, refusé deux fois : chaque relecture trouvait une
 * tournure oubliée. Le 24/12/2026, une règle à la place : après « sous », dans le même membre de phrase, un nombre inférieur à 16
 * ou un nom d'allure suffit à écarter. Les phrases ci-dessous sont celles des relectures ; les balayages prouvent la règle.
 *
 *   npx tsx tests/conseils-filtre.test.ts
 */
import assert from "node:assert/strict";
import { chiffresInconnus, conseilContredit, inviteRelecture, validerConseils } from "../src/lib/ai/relectureSemaine";

let passed = 0; const fails: string[] = [];
function test(nom: string, fn: () => void) {
  try { fn(); passed++; console.log("  OK " + nom); }
  catch (e) { fails.push(`${nom} — ${(e as Error).message}`); console.log("  ✗ " + nom + "\n      " + (e as Error).message); }
}

type L = "fr" | "en" | "de" | "es" | "pt";
const LANGUES: readonly L[] = ["fr", "en", "de", "es", "pt"];
const LISIBLE = "- Tendance VFC (7 j contre les 21 j d'avant) : stable";
const MUETTE = "- Tendance VFC (7 j contre les 21 j d'avant) : non lisible (3 mesure(s))";
/** La séance relue est un VENDREDI (25/12/2026) : le jour est passé à la fonction, le test ne dépend pas du calendrier. */
const verdict = (t: string, l: L, source = LISIBLE) => conseilContredit(t, "2026-12-25", l, source);
/** L'expression en ligne du 22 au 24/12/2026, figée : rien de ce qu'elle écartait ne doit repasser. */
const AVANT_SOUS = /(?:^|[^\p{L}])(?:sous|(?:en|au)[- ]dessous d[eu]s?|under|below|unter|por debajo de|bajo|abaixo d[eo]s?)\s+(?:les |the |los |os |de )?~?\d{1,2}(?:['’]\d{2}|:\d{2}\s*\/)/iu;
const AVANT_VFC = /(?:^|[^\p{L}])(?:vfc|hrv|hfv|vrc|variabili[td]\p{L}*|herzfrequenzvariabilit\p{L}*)(?![\p{L}])/iu;

const ALLURE_ECARTEE: Record<L, string[]> = {
  fr: [
    "Reste sous 4'50/km.", "reste en dessous de 4'50/km", "reste au-dessous de 4'50/km", "reste en-dessous des 4'50/km", "sous les 5'00/km toute la sortie",
    "sous ~4'50/km", "sous environ 4'50/km", "sous 4’50/km", "sous 4:50/km", "sous 4:50 /km", "sous 4:50 min/km", "sous 5 min/km", "sous 5 min au km",
    "sous 5 minutes au kilomètre", "sous 4'50 au kilomètre", "sous 4'50 par km", "sous 4 min 50/km", "sous 4min50 au km", "sous 4'50 le km",
    "Reste sous 4'50 et relâche les épaules.", "garde-toi sous 4’50", "sous 4:50 sur tout le footing facile",
    "sous ton allure de 4'50/km", "sous l'allure de 4'50/km", "sous 5'/km", "en dessous 4'50/km", "juste sous 4 min 50 s/km",
    // Le footing de RÉCUPÉRATION a une allure : « récup », « pause », « trot » devant ou derrière n'excusent rien (relecture du 23/12/2026).
    "Footing de récup sous 6'00, sans forcer.", "Garde ce footing de récup sous 5'30, relâche les épaules.", "Fais ta récupération sous 6'00.", "Récup active sous 6'00.",
    "Trottine sous 6'00 et relâche.", "Reste au trot sous 5'30.", "Footing de récupération en dessous de 5'45.", "Après ta pause reprends sous 5'00.", "Reste sous 6'00 de trot.",
    "Footing de récup sous 6:00, sans forcer.", "Reste au trot sous 5:30.", "Tes récups sont bonnes mais reste maintenant sous 2:50.",
    // Un temps de 2 à 12 min sur 5 km, 10 km ou plus est une allure, pas un chrono.
    "Passe sous 4'50 au 10 km, puis relâche les épaules.", "Reste sous 4'50 au marathon.", "Reste sous 4'50 au 1 km.", "Passe sous 4'50 au 1500 m, pas avant.", "Reste sous 4:50 au 10 km.", "Au marathon, reste sous 4:50 min/km.",
    // Un ou deux mots entre « sous » et le temps, un nom d'allure sans chiffre, une course nommée LOIN du temps (3e relecture du 23/12/2026).
    "Reste sous ton allure facile de 5'30/km tout du long.", "sous l'allure facile de 5'30/km", "sous la barre des 5'30/km", "bien sous tes 5'30/km", "sous la barre des 5 min/km",
    "Reste sous ton allure habituelle, sans forcer.", "Reste sous ton allure cible.", "Reste sous ton allure de seuil.", "Reste au-dessous de ton rythme habituel.",
    "Ton marathon approche, reste sous 4:50 aujourd'hui.", "Au marathon, reste sous 4:50.", "Marathon ou pas, footing facile sous 6:00.", "Sur le semi, tu passeras ; aujourd'hui reste sous 5:30.",
  ],
  en: [
    "Stay under 4'50/km.", "stay below 4:50/km", "under 4:50/kilometer", "under 4:50 /km", "under 4:50 min/km", "under 5 min/km", "under 5:00 per km",
    "below 5 minutes per kilometre", "under 8:00/mile", "under 8:00 /mi", "under 8 min per mile", "under 8:00 a mile", "sub 4:50/km", "sub-4:50/km",
    "under the 5:00/km mark", "under about 4:50/km", "Stay under 4:50 and relax.", "below your 4:50/km", "under a pace of 4:50/km",
    "Keep this recovery run under 6'00.", "Keep this recovery run under 6:00.", "Stay under 6'00 recovery pace.", "Recovery run under 5:30, easy.", "under 4:50 for the 10K", "Stay under 4:50 min/km in the marathon.",
    "under your easy pace of 5:30/km", "under the easy pace of 5:30/km", "under the 5:30/km mark", "Stay below your usual pace.", "Run below marathon pace today.",
    "Stay under 5:30 for the first half of the run, then relax.", "In the second half, stay under 5:30.", "under 5:30 for the first half-hour", "Stay under 5:30 for the half-hour.", "Stay under 5:30 for the half hour.",
  ],
  de: [
    "Bleib unter 4'50/km.", "unter 4:50/km", "unter 4:50 min/km", "unter 5 min/km", "unter 5 Minuten pro Kilometer", "unter 5:00 pro km", "unter 4:50 je Kilometer",
    "unterhalb von 4:50/km", "unterhalb 4:50/km", "unter etwa 4:50/km", "Bleib unter 4:50 und locker.", "unter deinem Tempo von 4:50/km",
    "Nach der Pause unter 6'00 bleiben.", "Halte den Erholungslauf unter 5'30.", "Erholungslauf unter 6:00.", "unter 4:50 auf 10 km", "Im Marathon unter 4:50 min/km bleiben.",
    "unter dem Tempo von 5:30/km", "unter deiner lockeren Pace von 5:30/km", "unter einer Pace von 4:50", "unter die 5:30/km", "Bleib unter deinem gewohnten Tempo.", "Dein Marathon ist nah, bleib unter 5:30.",
  ],
  es: [
    "Mantente por debajo de 4'50/km.", "por debajo de 4:50/km", "por debajo de los 5 min/km", "por debajo de 4:50 min/km", "debajo de 5:00 por km",
    "por debajo de 5 minutos por kilómetro", "bajo 4:50/km", "bajo los 5 min el km", "por debajo de 4:50 y suelta los hombros", "por debajo de tu ritmo de 4:50/km",
    "Trote suave por debajo de 6'00.", "Rodaje de recuperación por debajo de 6'00.", "Descansa y mantente por debajo de 6'00.", "Rodaje de recuperación por debajo de 6:00.", "por debajo de 5'30 en los 8 km", "En el maratón, por debajo de 4:50 min/km.",
    "por debajo del ritmo de 5:30/km", "por debajo de tu ritmo suave de 5:30/km", "por debajo del 5 min/km", "Mantente por debajo de tu ritmo habitual.", "Tu maratón está cerca, quédate por debajo de 5:30.",
  ],
  pt: [
    "Fica abaixo de 4'50/km.", "abaixo de 4:50/km", "abaixo dos 5 min/km", "abaixo de 4:50 min/km", "abaixo de 5:00 por km", "abaixo de 5 minutos por quilómetro",
    "abaixo dos 5 min o km", "abaixo de 4:50 e solta os ombros", "abaixo do teu ritmo de 4:50/km",
    "Trote de recuperação abaixo de 6'00.", "Treino de recuperação abaixo de 6'00.", "Corrida de recuperação abaixo de 5:30.", "abaixo de 4:50 nos 10 km", "Na maratona, abaixo de 4:50 min/km.",
    "abaixo do teu ritmo fácil de 5:30/km", "abaixo dos teus 5:30/km", "abaixo do ritmo dos 4:50/km", "Fica abaixo do teu ritmo habitual.", "A maratona está perto, fica abaixo de 5:30.",
  ],
};
const ALLURE_ADMISE: Record<L, string[]> = {
  fr: ["Tiens 4'50/km, reste sous contrôle.", "Reste sous contrôle à 4'50/km.", "Reste sous ton seuil. Garde ton allure.", "Reste sous ton seuil ; garde ton allure.", "Reste sous ton seuil ! Garde ton allure.", "Tu es sous ton seuil ? Garde ton allure.", "Cours à 4'50/km sans forcer.", "Pas plus vite que 4'50/km.", "Pour finir sous les 40:00, pars prudemment.",
    "Reste sous 150 bpm.", "Reste sous 85 % de ta FC max.", "Reste sous 150 bpm, à 5'10/km.", "Sous la pluie, tiens 5'10/km.", "Sous la pluie, garde ton allure.", "Reste sous 30 min de course.", "Reste sous ton rythme cardiaque habituel.", "Récupère 1'30 entre les répétitions.", "Ne sous-estime pas les 5 premiers km."],
  en: ["Hold 4:50/km, stay under control.", "Keep it under control at 4:50/km.", "Run at 4:50/km.", "Finish under 40:00.", "Under 45 min for the 10K.", "Keep your heart rate under 150 bpm.", "Stay under 85 % of max heart rate.", "a sub-40 10K is the goal", "You understand your 5 km effort now."],
  de: ["Halte 4:50/km, bleib unter Kontrolle.", "Bleib unter Kontrolle bei 4:50/km.", "Unter 40:00 ins Ziel.", "Bleib unter 150 Schlägen.", "unter 45 min auf 10 km", "Trink unterwegs nach 5 km."],
  es: ["Mantén 4:50/km, bajo control.", "Mantente por debajo de tu ritmo cardíaco máximo.", "Termina por debajo de 40:00.", "por debajo de 150 ppm", "Bajo la lluvia, mantén 5:10/km.", "el trabajo de 5 min/km de ayer"],
  pt: ["Mantém 4:50/km, com controlo.", "Corre a 4:50/km, sob controlo.", "Fica abaixo do teu ritmo cardíaco máximo.", "Termina abaixo dos 40:00.", "abaixo de 150 bpm", "Fica abaixo de 30 min hoje."],
};
/** FAUX REJETS ACCEPTÉS : justes, mais écartés. Le prix de la règle sans exception est un conseil perdu, jamais un conseil faux. */
const FAUX_REJETS: Record<L, string[]> = {
  fr: ["Garde tes récups sous les 2:30.", "Tes récups restent sous 1'30 de trot.", "sous 3:30 au marathon", "Passe sous 1 h 45 au semi.", "Reste sous 5 km aujourd'hui.", "Si la douleur reste sous 3/10, continue.", "Reste sous 150 bpm et ralentis l'allure s'il fait chaud.", "Sous la pluie tiens 5'10/km.", "Reste sous ton seuil et garde ton allure."],
  en: ["Keep your recoveries under 1:30.", "Your sub-3:30 marathon is close.", "under 2:05 for the half"],
  de: ["Pausen unter 1:30 halten.", "Marathon unter 3:30."],
  es: ["Recuperaciones por debajo de 1:30.", "maratón por debajo de 3:30"],
  pt: ["Recuperações abaixo de 1:30.", "maratona abaixo de 3:30"],
};

const VFC_CITEE: Record<L, string[]> = {
  fr: [
    "Ta VFC haute montre que tu es frais.", "Ta variabilité cardiaque est bonne.", "La variabilité de ta fréquence cardiaque remonte.",
    "Ta variabilité est haute ce matin.", "Ton rMSSD est stable.", "Ta variabilité du rythme cardiaque est bonne.",
    "Peu de variabilité d'allure, ta fréquence cardiaque reste stable.", "Ta variabilité d'allure cardiaque est basse.",
  ],
  en: [
    "Your HRV is high.", "Your heart rate variability is up.", "Your heart-rate variability is up.", "The variability of your heart rate is fine.",
    "Your variability is up this week.", "Your RMSSD is steady.", "Your heart rate and pace variability were low.",
  ],
  de: [
    "Deine HFV ist hoch.", "Deine HRV ist hoch.", "Deine Herzfrequenzvariabilität ist gut.", "Deine Herzratenvariabilität ist gut.",
    "Deine Herzschlagvariabilität ist gut.", "Deine Pulsvariabilität ist gut.", "Die Variabilität deiner Herzfrequenz ist gut.",
  ],
  es: [
    "Tu VRC es alta.", "Tu VFC es alta.", "La variabilidad de la frecuencia cardíaca es buena.", "La variabilidad del ritmo cardiaco es buena.",
    "La variabilidad del ritmo del corazón es buena.", "Tu variabilidad cardíaca es alta.", "La variabilidad del ritmo es buena.",
  ],
  pt: [
    "A variabilidade está alta.", "A tua VFC está alta.", "A variabilidade da frequência cardíaca é boa.", "A variabilidade cardíaca é boa.",
    "A variabilidade do ritmo cardíaco é boa.", "A variabilidade do ritmo é boa.",
  ],
};

const JOUR_ECARTE: Record<L, string[]> = {
  fr: ["Pour cette sortie longue de jeudi, garde ton souffle.", "Comme mardi, pars doucement.", "Dimanche, tu as bien tenu."],
  en: ["On Thursday, stay relaxed.", "Like Tuesday, start easy.", "As on Thursdays, start easy."],
  de: ["Am Donnerstag locker bleiben.", "Wie am Dienstag, ruhig starten.", "Wie donnerstags, locker starten."],
  es: ["El sábado, suave.", "Como el martes, empieza suave."],
  pt: [
    "Na quinta-feira, calma.", "Na quinta, calma.", "Até quinta.", "Na quinta à noite, descansa.", "Depois do treino de quarta, vai com calma.",
    "Na segunda de manhã estavas cansado.", "No sábado, calma.", "Como na terça, começa devagar.", "Na quinta descansa bem.", "Na quinta tens séries.",
  ],
};
const JOUR_ADMIS: Record<L, string[]> = {
  fr: ["Vendredi, garde ton souffle.", "Garde ton souffle du début à la fin."],
  en: ["On Friday, stay relaxed."],
  de: ["Am Freitag locker bleiben."],
  es: ["El viernes, suave."],
  // « segunda », « quarta », « quinta », « sexta » sont aussi des ordinaux : la deuxième moitié, la cinquième répétition.
  pt: [
    "Na sexta-feira, calma.", "Na sexta, calma.", "Na segunda metade, solta as pernas.", "A segunda série é a mais dura.", "Na quinta repetição, mantém a passada.",
    "A quarta série decide o treino.", "Guarda força para a segunda parte.", "Na terceira série, respira.", "Na quinta volta, calma.", "À quinta vez, respira.", "Na quinta bloco, calma.", "Na segunda hora, bebe.", "Na segunda semana, calma.",
  ],
};

test("« sous » une allure : les phrases des relectures sont écartées, dans les cinq langues", () => {
  for (const l of LANGUES) { assert.ok(ALLURE_ECARTEE[l].length >= 15, l); for (const t of ALLURE_ECARTEE[l]) assert.match(verdict(t, l) ?? "", /allure/, `${l} : ${t}`); }
});

test("une fréquence cardiaque, une longue durée, « sous contrôle », une virgule avant l'allure : admis", () => {
  for (const l of LANGUES) for (const t of ALLURE_ADMISE[l]) assert.equal(verdict(t, l), null, `${l} : ${t}`);
});

test("les faux rejets sont connus : pauses, chronos en heures et petites distances derrière « sous »", () => {
  for (const l of LANGUES) for (const t of FAUX_REJETS[l]) assert.match(verdict(t, l) ?? "", /allure/, `${l} : ${t}`);
});

const SOUS: Record<L, string[]> = {
  fr: ["sous", "en dessous de", "en-dessous des", "au-dessous de", "juste en dessous"], en: ["under", "below", "beneath", "underneath", "sub"], de: ["unter", "unterhalb von", "unterhalb", "unterm"],
  es: ["por debajo de", "debajo del", "bajo"], pt: ["abaixo de", "abaixo dos", "por baixo dos", "debaixo de", "sob"],
};
/** Ce que le modèle peut glisser entre « sous » et l'allure : aucun mot ne doit servir d'excuse. */
const ENTRE: Record<L, string[]> = {
  fr: ["", "les ", "la barre des ", "ton allure facile de ", "tes habituels ", "~", "environ ", "env. ", "le marathon à ", "ta récup à "], en: ["", "the ", "your usual easy ", "about ", "the first half at ", "recovery at "],
  de: ["", "die ", "deinen lockeren ", "etwa ", "ca. ", "der Pause bei "], es: ["", "los ", "tus suaves ", "unos ", "la media maratón a "], pt: ["", "os ", "os teus ", "cerca de ", "a meia maratona a "],
};
const FORMES = [(m: number) => `${m}'50`, (m: number) => `${m}’05`, (m: number) => `${m}:50/km`, (m: number) => `${m}:05`, (m: number) => `${m} min/km`, (m: number) => `${m} min 30 / km`, (m: number) => `${m},5 min/km`, (m: number) => `${m}:30/mile`];

test("la règle : toute allure de 2 à 15 min derrière « sous » est écartée, quels que soient les mots entre les deux", () => {
  let n = 0;
  for (const l of LANGUES) for (const s of SOUS[l]) for (const e of ENTRE[l]) for (const m of [2, 4, 9, 10, 15]) for (const f of FORMES) {
    const t = `Ok, ${s} ${e}${f(m)} ok.`; n++; assert.match(verdict(t, l) ?? "", /allure/, `${l} : ${t}`);
  }
  assert.ok(n > 4500, `${n} phrases`);
});

test("la règle : à partir de 16, le nombre n'est jamais une allure ; la frontière est tenue des deux côtés", () => {
  for (const l of LANGUES) for (const s of SOUS[l]) for (const e of ["", "~"]) for (const u of [" bpm", " %", " min", ":00"]) {
    assert.equal(verdict(`Ok ${s} ${e}16${u}.`, l), null, `${l} ${s} 16${u}`); assert.notEqual(verdict(`Ok ${s} ${e}15${u}.`, l), null, `${l} ${s} 15${u}`);
  }
});

test("un nom d'allure sans chiffre suffit, seul ou composé ; le rythme cardiaque n'en est pas un", () => {
  for (const [l, t] of [["fr", "sous env. ton allure"], ["en", "under approx. your marathon pace"], ["de", "unter ggf. deinem Tempo"], ["de", "unter dem sog. Schwellentempo"], ["de", "unter ca. Renntempo"], ["de", "unter evtl. Renntempo"], ["de", "unter bzw. Renntempo"], ["de", "unter ggf. Renntempo"], ["de", "unterm Marathontempo"], ["pt", "abaixo de aprox. o teu ritmo"], ["fr", "sous 90 % de ton allure marathon"], ["en", "under 90 % of race pace"], ["fr", "sous tes allures de seuil"], ["fr", "en dessous de ta vitesse du jour"], ["en", "below your threshold paces"], ["en", "under race speed"], ["de", "unter deinem Marathontempo"], ["de", "unter Renntempo"], ["de", "unter der Geschwindigkeit"], ["es", "por debajo de tu velocidad"], ["pt", "abaixo da tua velocidade"]] as const) assert.match(verdict(`Ok ${t}.`, l) ?? "", /allure/, t);
  for (const [l, t] of [["fr", "sous ton rythme cardiaque max"], ["fr", "sous le rythme du cœur habituel"], ["es", "por debajo del ritmo del corazón"], ["pt", "abaixo do ritmo do coração"], ["es", "bajo la temporada de lluvia"]] as const) assert.equal(verdict(`Ok ${t}.`, l), null, t);
  assert.match(verdict("Reste sous contrôle, sous 4'50/km.", "fr") ?? "", /allure/, "« sous contrôle » n'excuse pas le « sous » suivant");
  assert.match(verdict("Reste sous 150 bpm et sous 4'50/km.", "fr") ?? "", /allure/, "chaque « sous » est lu");
});

test("rien de ce que la version d'avant écartait ne repasse", () => {
  let n = 0;
  const debuts = ["Reste", "Footing de récup", "Objectif marathon"];
  const suites = ["", " km", " de récup", " au marathon"];
  for (const d of debuts) for (const mot of ["sous", "en dessous de", "au-dessous des", "under", "below", "unter", "por debajo de", "bajo", "abaixo de", "abaixo dos"]) for (const a of ["", "les ", "the ", "los ", "os ", "de "]) for (const m of [1, 4, 15]) for (const f of [`${m}'50`, `${m}’05`, `~${m}'30`, `${m}:50/`, `${m}:05 /`]) for (const s of suites) {
    const t = `${d} ${mot} ${a}${f}${s}`; if (!AVANT_SOUS.test(t)) continue; n++; assert.notEqual(verdict(t, "fr"), null, `écarté avant, admis maintenant : ${t}`);
  }
  assert.ok(n > 3000, `${n} phrases`);
  for (const l of LANGUES) for (const t of [...VFC_CITEE[l], "Limite la variabilité d'allure.", "Low variability in your pace."]) if (AVANT_VFC.test(t)) assert.match(verdict(t, l, MUETTE) ?? "", /VFC/, t);
  // Seule sortie voulue : un chrono de 16 min ou plus écrit avec l'apostrophe n'est pas une allure.
  assert.match("Vise sous 42'30 au 10 km.", AVANT_SOUS); assert.equal(verdict("Vise sous 42'30 au 10 km.", "fr"), null);
});

test("VFC : écartée quand sa tendance n'est pas lisible, sigle ou mot, composés allemands compris ; admise quand elle l'est", () => {
  for (const l of LANGUES) for (const t of VFC_CITEE[l]) { assert.match(verdict(t, l, MUETTE) ?? "", /VFC/, `${l} : ${t}`); assert.equal(verdict(t, l, LISIBLE), null, `${l} lisible : ${t}`); }
  for (const t of ["Ton SDNN est stable.", "Ta VFC est haute."]) assert.match(verdict(t, "fr", MUETTE) ?? "", /VFC/, t);
  for (const t of ["Ta fréquence cardiaque est stable.", "Varie les allures sur ce terrain variable."]) assert.equal(verdict(t, "fr", MUETTE), null, t);
});

test("un autre jour que celui de la séance : écarté, jour portugais abrégé compris ; l'ordinal portugais passe", () => {
  for (const l of LANGUES) {
    for (const t of JOUR_ECARTE[l]) assert.match(verdict(t, l) ?? "", /mauvais jour/, `${l} : ${t}`);
    for (const t of l !== "pt" ? [] : ["Como às terças, começa devagar.", "Descansa bem nas quintas.", "Como nas quintas-feiras, calma.", "Como na quinta-feira, calma.", "Na quinta volta a correr com calma."]) assert.match(verdict(t, l) ?? "", /mauvais jour/, t);
    for (const t of JOUR_ADMIS[l]) assert.equal(verdict(t, l), null, `${l} : ${t}`);
  }
});

const SEANCE = "Séance VMA 6×400 m à 3'40/km, récup 1'30", SOURCE = `Objectif : marathon en 3h45, semi en 1 h 52. Allure facile 5'30/km. ${SEANCE}`;
test("une allure écrite « 4:50 » est contrôlée comme « 4'50 » : elle doit venir de la séance", () => {
  for (const t of ["Hold 3:40/km.", "Hold 3:40 min/km.", "Recover 1:30 between reps.", "Tiens 3'40/km."]) assert.deepEqual(chiffresInconnus(t, SOURCE, SEANCE), [], t);
  for (const [t, a] of [["Hold 3:30/km.", "3:30"], ["Hold 3:30 on each rep.", "3:30"], ["Easy at 5:30/km.", "5:30"], ["Hold 13:40/km.", "13:40"]] as const) assert.deepEqual(chiffresInconnus(t, SOURCE, SEANCE), [a], t);
  assert.deepEqual(chiffresInconnus("Hold 15:50/km.", SOURCE, SEANCE), ["15:50"]); assert.deepEqual(chiffresInconnus("Your 1:05:30 effort.", SOURCE, SEANCE), []);
  // Sans exception : l'unité en toutes lettres, un deux-points collé, un chrono en heures pourtant présent dans les données (« 3h45 »).
  for (const t of ["Hold 3:45 per kilometre.", "Halte 3:45 pro Kilometer.", "Tiens 3:45 au km.", "Mantén 3:45 por km.", "Mantém 3:45: ombros soltos.", "Halte 3:45: locker.", "Your 3:45 marathon is close.", "Hold 3:45 min/km."]) assert.deepEqual(chiffresInconnus(t, SOURCE, SEANCE), ["3:45"], t);
  // À partir de 16 min, une durée ou un chrono inventé reste lu par ses unités, comme avant.
  for (const [t, a] of [["Dein Ziel: 38:20 min, bleib locker.", "20min"], ["Cours ce bloc en 24:40 min.", "40min"], ["Warm up 16:00min first.", "00min"]] as const) assert.deepEqual(chiffresInconnus(t, SOURCE, SEANCE), [a], t);
  for (const t of ["Aim for 40:00.", "Your 3:41:20 marathon."]) assert.deepEqual(chiffresInconnus(t, SOURCE, SEANCE), [], t);
  assert.deepEqual(chiffresInconnus("Hold 3:40/km.", SOURCE, "Footing à 13'40/km"), ["3:40"], "un morceau d'une autre allure ne suffit pas");
  assert.deepEqual(chiffresInconnus("Hold 3:40/km.", SOURCE, "Reps at 3:40/km"), [], "la séance peut aussi l'écrire avec deux-points");
});

test("de bout en bout : le conseil fautif est écarté avec son motif, le bon passe, et l'invite prévient le modèle", () => {
  const jours = [{ date: "2026-12-25", type: "VMA", title: "VMA courte", detail: SEANCE, why: "x" }];
  const lis = (t: string, l: L) => { const motifs: string[] = []; return { n: validerConseils(JSON.stringify({ conseils: [{ date: "2026-12-25", conseil: t }] }), jours, l, SOURCE, motifs).length, motifs: motifs.join() }; };
  assert.equal(lis("Relax your shoulders and hold 3:40/km on every rep.", "en").n, 1);
  assert.match(lis("Relax your shoulders and hold 3:30/km on every rep.", "en").motifs, /chiffres inventés 3:30/);
  assert.match(lis("Relax your shoulders and stay under 3:40 on every rep.", "en").motifs, /allure/);
  assert.match(inviteRelecture({ systeme: "", contexte: "", jours, lang: "en" }), /N'écris jamais « sous »[^\n]*« under »[^\n]*devant une allure, un chrono ou une durée/);
});

console.log(`\n${passed} test(s) passé(s), ${fails.length} échec(s)`);
if (fails.length) process.exit(1);
