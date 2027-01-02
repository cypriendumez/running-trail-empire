/** Renforcement et repos : les phrases de la semaine (`lib/coach/pourquoiPerso`). Aucune ne parle du jour de la course à qui n'en a pas. */
import type { Lang } from "@/lib/i18n/translations";

export type RenfoPhase = "base" | "developpement" | "specifique" | "affutage" | "leger" | "debut" | "sansSaut";
type Textes = {
  renfo: Record<RenfoPhase, readonly [string, string]>;
  apresLongue: string; apresDure: string; avantLongue: string; avantDure: string; simple: readonly [string, string, string];
  /** La même distance une semaine sur deux, pour ne pas relire la même phrase. */
  longueTenue: (km: string) => string;
  /** Le footing à lignes droites, celui qui finit plus vite : quand la phrase du volume est déjà dite. */
  lignes: string; progressif: string;
};

export const SEMAINE_T: Record<Lang, Textes> = {
  fr: {
    renfo: {
      base: ["Tu poses les bases : des muscles et des tendons habitués à l'effort avant que les séances deviennent plus exigeantes.", "Cherche le mouvement propre, pas la charge. La régularité compte plus que la difficulté."],
      developpement: ["Des jambes plus fortes se fatiguent moins vite : tu gardes une foulée correcte plus longtemps.", "La force que tu gagnes ici sert surtout en fin de sortie, quand la foulée se dégrade."],
      specifique: ["Des gestes vifs et courts, pour que ta force serve à ta foulée. Arrête la série dès que le geste perd en qualité.", "Peu de répétitions, bien faites : ici, c'est la qualité du geste qui compte, pas la fatigue."],
      affutage: ["Juste de quoi garder ce que tu as construit, sans fatigue pour ta course.", "Tu entretiens, tu ne construis plus : tu dois finir aussi frais qu'en commençant."],
      leger: ["Une séance courte, qui entretient ta force sans gêner tes sorties de la semaine.", "Vingt minutes suffisent pour garder l'acquis. Si tu es fatigué, commence par le gainage et arrête-toi là."],
      debut: ["Peu d'exercices, faciles à apprendre : tes muscles et tes tendons s'habituent aux appuis de la course.", "Prends ton temps sur chaque mouvement. Si un exercice te gêne, fais-en moins ou passe au suivant."],
      sansSaut: ["Du renforcement en douceur, sans saut : tu gardes de la force sans ajouter d'impacts à ceux de la course.", "Des mouvements lents et contrôlés. Tu dois finir la séance détendu, pas épuisé."],
    },
    apresLongue: "Le lendemain de ta sortie longue, ne pas courir laisse à tes jambes le temps de récupérer.",
    apresDure: "Après ta séance exigeante de la veille, ce repos permet à ton corps de l'assimiler.",
    avantLongue: "Ta sortie longue est le lendemain : arrive reposé.",
    avantDure: "Une séance exigeante t'attend le lendemain : garde tes jambes fraîches.",
    simple: ["Un jour sans course, prévu. Rien à rattraper.", "Pas de course aujourd'hui : le repos fait partie de ton entraînement.", "Journée de repos : c'est entre les séances que ton corps devient plus solide."],
    lignes: "Un footing facile, avec quelques accélérations à la fin : tes jambes gardent l'habitude de la vitesse, sans vraie fatigue.", progressif: "Un footing facile qui finit un peu plus vite : tu apprends à garder de la réserve pour la fin.",
    longueTenue: (km) => `${km} km à allure facile, une distance que tu as déjà couverte ce dernier mois. La répéter la rend plus confortable, et c'est ce qui prépare la suite.`,
  },
  en: {
    renfo: {
      base: ["You are laying the foundations: muscles and tendons used to the work before the sessions get more demanding.", "Look for clean movement, not load. Regularity matters more than difficulty."],
      developpement: ["Stronger legs tire less quickly: you keep a sound stride for longer.", "The strength you gain here helps most at the end of a run, when your stride starts to fade."],
      specifique: ["Short, lively movements, so that your strength serves your stride. Stop the set as soon as the movement loses quality.", "Few repetitions, done well: what counts here is the quality of the movement, not fatigue."],
      affutage: ["Just enough to keep what you have built, with no fatigue for your race.", "You maintain, you no longer build: you should finish as fresh as you started."],
      leger: ["A short session that maintains your strength without getting in the way of your runs this week.", "Twenty minutes are enough to keep what you have. If you are tired, start with the core work and stop there."],
      debut: ["A few exercises that are easy to learn: your muscles and tendons get used to the impact of running.", "Take your time on each movement. If an exercise bothers you, do less of it or move on to the next one."],
      sansSaut: ["Gentle strength work with no jumps: you keep your strength without adding impact to that of running.", "Slow, controlled movements. You should finish relaxed, not exhausted."],
    },
    apresLongue: "The day after your long run, not running gives your legs time to recover.",
    apresDure: "After the demanding session of the day before, this rest lets your body absorb it.",
    avantLongue: "Your long run is the next day: arrive rested.",
    avantDure: "A demanding session awaits you the next day: keep your legs fresh.",
    simple: ["A planned day without running. Nothing to catch up on.", "No running today: rest is part of your training.", "Rest day: it is between sessions that your body grows stronger."],
    lignes: "An easy run with a few accelerations at the end: your legs stay used to speed, without real fatigue.", progressif: "An easy run that finishes a little faster: you learn to keep something in reserve for the end.",
    longueTenue: (km) => `${km} km at an easy pace, a distance you have already covered this past month. Repeating it makes it more comfortable, and that is what prepares the next step.`,
  },
  de: {
    renfo: {
      base: ["Du legst das Fundament: Muskeln und Sehnen gewöhnen sich an die Arbeit, bevor die Einheiten anspruchsvoller werden.", "Achte auf saubere Bewegungen, nicht auf Gewicht. Regelmäßigkeit zählt mehr als Schwierigkeit."],
      developpement: ["Kräftigere Beine ermüden langsamer: Du behältst länger einen guten Laufstil.", "Die Kraft, die du hier gewinnst, hilft vor allem am Ende eines Laufs, wenn der Schritt nachlässt."],
      specifique: ["Kurze, lebhafte Bewegungen, damit deine Kraft deinem Laufschritt dient. Beende den Satz, sobald die Bewegung unsauber wird.", "Wenige Wiederholungen, gut ausgeführt: Hier zählt die Qualität der Bewegung, nicht die Müdigkeit."],
      affutage: ["Gerade genug, um das Erreichte zu halten, ohne Müdigkeit für deinen Wettkampf.", "Du erhältst, du baust nicht mehr auf: Am Ende solltest du so frisch sein wie am Anfang."],
      leger: ["Eine kurze Einheit, die deine Kraft erhält, ohne deine Läufe dieser Woche zu stören.", "Zwanzig Minuten reichen, um das Erreichte zu halten. Bist du müde, beginne mit dem Rumpf und belasse es dabei."],
      debut: ["Wenige, leicht zu lernende Übungen: Deine Muskeln und Sehnen gewöhnen sich an die Belastung beim Laufen.", "Nimm dir für jede Bewegung Zeit. Stört dich eine Übung, mach weniger davon oder geh zur nächsten über."],
      sansSaut: ["Sanftes Krafttraining ohne Sprünge: Du behältst deine Kraft, ohne zusätzliche Stöße zum Laufen.", "Langsame, kontrollierte Bewegungen. Am Ende solltest du locker sein, nicht erschöpft."],
    },
    apresLongue: "Am Tag nach deinem langen Lauf gibt eine Laufpause deinen Beinen Zeit, sich zu erholen.",
    apresDure: "Nach der anspruchsvollen Einheit vom Vortag lässt diese Pause deinen Körper sie verarbeiten.",
    avantLongue: "Dein langer Lauf ist am nächsten Tag: Geh ausgeruht hinein.",
    avantDure: "Am nächsten Tag wartet eine anspruchsvolle Einheit: Halte deine Beine frisch.",
    simple: ["Ein geplanter Tag ohne Laufen. Nichts nachzuholen.", "Heute kein Lauf: Ruhe gehört zu deinem Training.", "Ruhetag: Zwischen den Einheiten wird dein Körper belastbarer."],
    lignes: "Ein lockerer Lauf mit ein paar Steigerungen am Ende: Deine Beine bleiben an Tempo gewöhnt, ohne echte Ermüdung.", progressif: "Ein lockerer Lauf, der etwas schneller endet: Du lernst, dir für den Schluss Reserven zu lassen.",
    longueTenue: (km) => `${km} km in lockerem Tempo, eine Distanz, die du im letzten Monat schon geschafft hast. Sie zu wiederholen macht sie angenehmer, und genau das bereitet den nächsten Schritt vor.`,
  },
  es: {
    renfo: {
      base: ["Pones los cimientos: músculos y tendones acostumbrados al esfuerzo antes de que las sesiones sean más exigentes.", "Busca un movimiento limpio, no la carga. La regularidad cuenta más que la dificultad."],
      developpement: ["Unas piernas más fuertes se cansan más despacio: mantienes una buena zancada durante más tiempo.", "La fuerza que ganas aquí sirve sobre todo al final de la salida, cuando la zancada se deteriora."],
      specifique: ["Gestos vivos y cortos, para que tu fuerza sirva a tu zancada. Para la serie en cuanto el gesto pierda calidad.", "Pocas repeticiones, bien hechas: aquí cuenta la calidad del gesto, no el cansancio."],
      affutage: ["Lo justo para conservar lo que has construido, sin cansarte para tu carrera.", "Mantienes, ya no construyes: debes terminar tan fresco como empezaste."],
      leger: ["Una sesión corta que mantiene tu fuerza sin estorbar tus salidas de la semana.", "Veinte minutos bastan para conservar lo ganado. Si estás cansado, empieza por el core y quédate ahí."],
      debut: ["Pocos ejercicios, fáciles de aprender: tus músculos y tendones se acostumbran a los apoyos de la carrera.", "Tómate tu tiempo en cada movimiento. Si un ejercicio te molesta, haz menos o pasa al siguiente."],
      sansSaut: ["Fuerza suave, sin saltos: conservas la fuerza sin añadir impactos a los de correr.", "Movimientos lentos y controlados. Debes terminar relajado, no agotado."],
    },
    apresLongue: "Al día siguiente de tu tirada larga, no correr da a tus piernas tiempo para recuperarse.",
    apresDure: "Después de la sesión exigente del día anterior, este descanso permite que tu cuerpo la asimile.",
    avantLongue: "Tu tirada larga es al día siguiente: llega descansado.",
    avantDure: "Al día siguiente te espera una sesión exigente: mantén las piernas frescas.",
    simple: ["Un día sin correr, previsto. Nada que recuperar.", "Hoy no se corre: el descanso forma parte de tu entrenamiento.", "Día de descanso: es entre sesión y sesión cuando tu cuerpo se hace más fuerte."],
    lignes: "Un rodaje fácil con algunas aceleraciones al final: tus piernas siguen acostumbradas a la velocidad, sin cansancio real.", progressif: "Un rodaje fácil que termina un poco más rápido: aprendes a guardar reservas para el final.",
    longueTenue: (km) => `${km} km a ritmo fácil, una distancia que ya has cubierto este último mes. Repetirla la hace más cómoda, y eso es lo que prepara lo siguiente.`,
  },
  pt: {
    renfo: {
      base: ["Constróis as bases: músculos e tendões habituados ao esforço antes de as sessões ficarem mais exigentes.", "Procura um movimento limpo, não a carga. A regularidade conta mais do que a dificuldade."],
      developpement: ["Pernas mais fortes cansam-se mais devagar: manténs uma boa passada durante mais tempo.", "A força que ganhas aqui serve sobretudo no fim da corrida, quando a passada se degrada."],
      specifique: ["Gestos vivos e curtos, para que a tua força sirva a tua passada. Para a série assim que o gesto perder qualidade.", "Poucas repetições, bem feitas: aqui conta a qualidade do gesto, não o cansaço."],
      affutage: ["Só o suficiente para manter o que construíste, sem cansaço para a tua prova.", "Manténs, já não constróis: deves acabar tão fresco como começaste."],
      leger: ["Uma sessão curta que mantém a tua força sem atrapalhar as tuas corridas da semana.", "Vinte minutos chegam para manter o que ganhaste. Se estiveres cansado, começa pelo core e fica por aí."],
      debut: ["Poucos exercícios, fáceis de aprender: os teus músculos e tendões habituam-se aos apoios da corrida.", "Leva o teu tempo em cada movimento. Se um exercício te incomodar, faz menos ou passa ao seguinte."],
      sansSaut: ["Reforço suave, sem saltos: manténs a força sem acrescentar impactos aos da corrida.", "Movimentos lentos e controlados. Deves acabar descontraído, não esgotado."],
    },
    apresLongue: "No dia seguinte à tua corrida longa, não correr dá às tuas pernas tempo para recuperar.",
    apresDure: "Depois da sessão exigente da véspera, este descanso permite ao teu corpo assimilá-la.",
    avantLongue: "A tua corrida longa é no dia seguinte: chega descansado.",
    avantDure: "No dia seguinte espera-te uma sessão exigente: mantém as pernas frescas.",
    simple: ["Um dia sem correr, previsto. Nada a recuperar.", "Hoje não se corre: o descanso faz parte do teu treino.", "Dia de descanso: é entre as sessões que o teu corpo fica mais forte."],
    lignes: "Uma corrida fácil com algumas acelerações no fim: as tuas pernas continuam habituadas à velocidade, sem cansaço real.", progressif: "Uma corrida fácil que acaba um pouco mais depressa: aprendes a guardar reservas para o fim.",
    longueTenue: (km) => `${km} km a ritmo fácil, uma distância que já fizeste neste último mês. Repeti-la torna-a mais confortável, e é isso que prepara o que vem a seguir.`,
  },
};
