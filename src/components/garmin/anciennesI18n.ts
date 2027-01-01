// Textes de l'écran « anciennes courses Garmin » (5 langues). `exporter` est le libellé du bouton CHEZ GARMIN : relevé sur
// connect.garmin.com pour le français, sur support.garmin.com pour les autres (26/12/2026). Ne pas le retraduire.
import type { Lang } from "@/lib/i18n/base";

export type TextesAnciennes = {
  lien: string; lienSous: string; retour: string; titre: string; intro: string;
  e1: string; e1Sous: string; e1Bouton: string; e2: string; e2Sous: string; activites: string; exporter: string;
  e3: string; e3Sous: string; e3Bouton: string; telSous: string; telT: string; telTexte: string; telFenetre: string; telSans: string; telFichier: string; unite: string; miles: string; court: (n: number) => string;
  trouvees: (n: number) => string; total: string; longue: string; periode: string; ajouter: (n: number) => string; ajout: string; autre: string;
  sports: string; anciennes: string; illisibles: (n: number) => string;
  ajoutees: (n: number) => string; corrigees: (n: number) => string; deja: (n: number) => string; refusees: (n: number) => string; planOk: string; planAttend: string; voirPlan: string;
  autresT: string; autresTexte: string; autresLien: string;
  err: Record<"format" | "vide" | "aucune" | "taille" | "session" | "accord" | "serveur", string>;
};

export const ANCIENNES_I18N: Record<Lang, TextesAnciennes> = {
  fr: {
    lien: "Ajouter mes anciennes sorties Garmin", lienSous: "Ton plan tiendra compte de ce que tu cours déjà", retour: "Sync Montre",
    titre: "Retrouve tes anciennes sorties", intro: "Garmin ne les envoie pas automatiquement. Télécharge-les depuis son site, puis ajoute-les ici : ton plan tiendra compte de ce que tu cours déjà.",
    e1: "Ouvre tes activités Garmin", e1Sous: "Connecte-toi si Garmin te le demande.", e1Bouton: "Ouvrir Garmin Connect",
    e2: "Fais défiler tes sorties, puis clique sur « Exporter au format CSV »", e2Sous: "Garmin n'exporte que les sorties affichées : descends dans la liste, un mois au moins, un an au plus. Le bouton est en haut à droite ; si tu ne le vois pas, agrandis la fenêtre ou réduis le zoom.", activites: "Activités", exporter: "Exporter au format CSV",
    e3: "Reviens ici et choisis le fichier", e3Sous: "Il est dans tes téléchargements et s'appelle Activities.csv.", e3Bouton: "Choisir le fichier",
    telSous: "À faire sur un ordinateur", telT: "Il te faut un ordinateur", telTexte: "Garmin n'affiche pas son bouton d'export sur téléphone. Sur un ordinateur, avec le même compte, ouvre :", telFenetre: "Déjà sur un ordinateur ? Agrandis la fenêtre ou réduis le zoom.", telSans: "Pas d'ordinateur ? Ce n'est pas obligatoire, tu peux continuer sans.", telFichier: "J'ai déjà le fichier",
    unite: "Dans ton compte Garmin, les distances sont en", court: (n) => `Ce fichier ne couvre que ${n} ${n > 1 ? "jours" : "jour"}. Avec un mois de sorties, ton plan sera plus juste.`,
    miles: "miles",
    trouvees: (n) => n > 1 ? `${n} sorties trouvées` : "1 sortie trouvée", total: "au total", longue: "la plus longue", periode: "du {a} au {b}",
    ajouter: (n) => n > 1 ? `Ajouter mes ${n} sorties` : "Ajouter ma sortie", ajout: "Ajout en cours…", autre: "Choisir un autre fichier",
    sports: "Seules tes courses à pied sont reprises.", anciennes: "Celles de plus d'un an sont laissées de côté.", illisibles: (n) => n > 1 ? `${n} sorties n'ont pas pu être lues.` : "1 sortie n'a pas pu être lue.",
    ajoutees: (n) => n > 1 ? `${n} sorties ajoutées` : n === 1 ? "1 sortie ajoutée" : "Tout était déjà là", corrigees: (n) => n > 1 ? `${n} distances corrigées.` : "1 distance corrigée.", deja: (n) => n > 1 ? `${n} étaient déjà dans Pacevo.` : "1 était déjà dans Pacevo.",
    refusees: (n) => n > 1 ? `${n} n'ont pas pu être enregistrées.` : "1 n'a pas pu être enregistrée.",
    planOk: "Ton plan vient d'être recalculé.", planAttend: "Ton plan sera recalculé à sa prochaine mise à jour.", voirPlan: "Voir mon plan",
    autresT: "Une autre montre ?", autresTexte: "Pas besoin de fichier. Relie-la par Intervals.icu : Pacevo reprend jusqu'à un an de séances, si elles y sont déjà.", autresLien: "Relier ma montre",
    err: { format: "Ce fichier n'est pas la liste d'activités de Garmin. Exporte-la depuis Garmin Connect, puis réessaie.", vide: "Ce fichier ne contient aucune activité.", aucune: "Aucune course à pied de moins d'un an dans ce fichier.", taille: "Ce fichier est trop lourd.", session: "Ta session a expiré. Reconnecte-toi, puis recommence.", accord: "Il manque ton accord sur les données de santé. Donne-le, puis recommence.", serveur: "L'ajout n'a pas abouti. Réessaie dans un instant : rien ne sera compté deux fois." },
  },
  en: {
    lien: "Add my past Garmin runs", lienSous: "Your plan will take your past running into account", retour: "Watch Sync",
    titre: "Bring back your past runs", intro: "Garmin doesn't send them automatically. Download them from its website, then add them here: your plan will take your past running into account.",
    e1: "Open your Garmin activities", e1Sous: "Sign in if Garmin asks you to.", e1Bouton: "Open Garmin Connect",
    e2: "Scroll through your runs, then click “Export CSV”", e2Sous: "Garmin only exports the runs shown on screen: scroll down to go back at least one month, up to one year. The button is at the top right; if you don't see it, make the window wider or zoom out.", activites: "Activities", exporter: "Export CSV",
    e3: "Come back and choose the file", e3Sous: "It's in your downloads, named Activities.csv.", e3Bouton: "Choose the file",
    telSous: "Needs a computer", telT: "You'll need a computer", telTexte: "Garmin doesn't show its export button on phones. On a computer, with the same account, open:", telFenetre: "Already on a computer? Make the window wider or zoom out.", telSans: "No computer? It's optional, you can carry on without it.", telFichier: "I already have the file",
    unite: "In your Garmin account, distances are in", court: (n) => `This file only covers ${n} ${n > 1 ? "days" : "day"}. With a month of runs, your plan will be more accurate.`,
    miles: "miles",
    trouvees: (n) => n > 1 ? `${n} runs found` : "1 run found", total: "in total", longue: "longest", periode: "from {a} to {b}",
    ajouter: (n) => n > 1 ? `Add my ${n} runs` : "Add my run", ajout: "Adding…", autre: "Choose another file",
    sports: "Only your runs are added.", anciennes: "Runs over a year old are left out.", illisibles: (n) => n > 1 ? `${n} runs could not be read.` : "1 run could not be read.",
    ajoutees: (n) => n > 1 ? `${n} runs added` : n === 1 ? "1 run added" : "Everything was already here", corrigees: (n) => n > 1 ? `${n} distances corrected.` : "1 distance corrected.", deja: (n) => n > 1 ? `${n} were already in Pacevo.` : "1 was already in Pacevo.",
    refusees: (n) => `${n} could not be saved.`,
    planOk: "Your plan has just been recalculated.", planAttend: "Your plan will be recalculated at its next update.", voirPlan: "See my plan",
    autresT: "Another watch?", autresTexte: "No file needed. Link it through Intervals.icu: Pacevo brings in up to a year of workouts, if they are already there.", autresLien: "Link my watch",
    err: { format: "This file is not Garmin's activity list. Export it from Garmin Connect, then try again.", vide: "This file contains no activity.", aucune: "No run from the past year in this file.", taille: "This file is too large.", session: "Your session has expired. Sign in again, then retry.", accord: "Your consent for health data is missing. Give it, then retry.", serveur: "The runs could not be added. Try again in a moment: nothing will be counted twice." },
  },
  de: {
    lien: "Meine früheren Garmin-Läufe hinzufügen", lienSous: "Dein Plan berücksichtigt, was du schon läufst", retour: "Uhr-Sync",
    titre: "Übernimm deine früheren Läufe", intro: "Garmin schickt sie nicht automatisch. Lade sie auf der Garmin-Website herunter und füge sie hier hinzu: Dein Plan berücksichtigt dann, was du schon läufst.",
    e1: "Öffne deine Garmin-Aktivitäten", e1Sous: "Melde dich an, wenn Garmin danach fragt.", e1Bouton: "Garmin Connect öffnen",
    e2: "Scrolle durch deine Läufe und klicke auf „CSV-Datei exportieren“", e2Sous: "Garmin exportiert nur die angezeigten Läufe: Scrolle in der Liste nach unten, mindestens einen Monat, höchstens ein Jahr. Die Schaltfläche ist oben rechts; falls du sie nicht siehst, vergrößere das Fenster oder verkleinere den Zoom.", activites: "Aktivitäten", exporter: "CSV-Datei exportieren",
    e3: "Komm zurück und wähle die Datei", e3Sous: "Sie liegt in deinen Downloads und heißt Activities.csv.", e3Bouton: "Datei auswählen",
    telSous: "Geht nur am Computer", telT: "Du brauchst einen Computer", telTexte: "Garmin zeigt die Export-Schaltfläche auf dem Handy nicht an. Öffne am Computer, mit demselben Konto:", telFenetre: "Schon am Computer? Vergrößere das Fenster oder verkleinere den Zoom.", telSans: "Kein Computer? Das ist freiwillig, du kannst auch ohne weitermachen.", telFichier: "Ich habe die Datei schon",
    unite: "In deinem Garmin-Konto stehen Distanzen in", court: (n) => `Diese Datei umfasst nur ${n} ${n > 1 ? "Tage" : "Tag"}. Mit einem Monat an Läufen wird dein Plan genauer.`,
    miles: "Meilen",
    trouvees: (n) => n > 1 ? `${n} Läufe gefunden` : "1 Lauf gefunden", total: "insgesamt", longue: "der längste", periode: "vom {a} bis zum {b}",
    ajouter: (n) => n > 1 ? `Meine ${n} Läufe hinzufügen` : "Meinen Lauf hinzufügen", ajout: "Wird hinzugefügt…", autre: "Andere Datei auswählen",
    sports: "Nur deine Läufe werden übernommen.", anciennes: "Läufe, die älter als ein Jahr sind, bleiben außen vor.", illisibles: (n) => n > 1 ? `${n} Läufe konnten nicht gelesen werden.` : "1 Lauf konnte nicht gelesen werden.",
    ajoutees: (n) => n > 1 ? `${n} Läufe hinzugefügt` : n === 1 ? "1 Lauf hinzugefügt" : "Alles war schon da", corrigees: (n) => n > 1 ? `${n} Distanzen korrigiert.` : "1 Distanz korrigiert.", deja: (n) => n > 1 ? `${n} waren schon in Pacevo.` : "1 war schon in Pacevo.",
    refusees: (n) => n > 1 ? `${n} konnten nicht gespeichert werden.` : "1 konnte nicht gespeichert werden.",
    planOk: "Dein Plan wurde gerade neu berechnet.", planAttend: "Dein Plan wird beim nächsten Update neu berechnet.", voirPlan: "Meinen Plan ansehen",
    autresT: "Eine andere Uhr?", autresTexte: "Keine Datei nötig. Verbinde sie über Intervals.icu: Pacevo übernimmt bis zu einem Jahr an Einheiten, wenn sie schon dort sind.", autresLien: "Meine Uhr verbinden",
    err: { format: "Diese Datei ist nicht die Aktivitätenliste von Garmin. Exportiere sie aus Garmin Connect und versuche es noch einmal.", vide: "Diese Datei enthält keine Aktivität.", aucune: "Kein Lauf aus dem letzten Jahr in dieser Datei.", taille: "Diese Datei ist zu groß.", session: "Deine Sitzung ist abgelaufen. Melde dich neu an und versuche es noch einmal.", accord: "Deine Einwilligung zu Gesundheitsdaten fehlt. Gib sie und versuche es noch einmal.", serveur: "Das Hinzufügen hat nicht geklappt. Versuche es gleich noch einmal: Nichts wird doppelt gezählt." },
  },
  es: {
    lien: "Añadir mis salidas anteriores de Garmin", lienSous: "Tu plan tendrá en cuenta lo que ya corres", retour: "Sincronizar reloj",
    titre: "Recupera tus salidas anteriores", intro: "Garmin no las envía automáticamente. Descárgalas desde su web y añádelas aquí: tu plan tendrá en cuenta lo que ya corres.",
    e1: "Abre tus actividades de Garmin", e1Sous: "Inicia sesión si Garmin te lo pide.", e1Bouton: "Abrir Garmin Connect",
    e2: "Recorre tus salidas y haz clic en «Exportar CSV»", e2Sous: "Garmin solo exporta las salidas que se ven en pantalla: baja por la lista, un mes como mínimo, un año como máximo. El botón está arriba a la derecha; si no lo ves, agranda la ventana o reduce el zoom.", activites: "Actividades", exporter: "Exportar CSV",
    e3: "Vuelve aquí y elige el archivo", e3Sous: "Está en tus descargas y se llama Activities.csv.", e3Bouton: "Elegir el archivo",
    telSous: "Se hace desde un ordenador", telT: "Necesitas un ordenador", telTexte: "Garmin no muestra su botón de exportación en el móvil. En un ordenador, con la misma cuenta, abre:", telFenetre: "¿Ya estás en un ordenador? Agranda la ventana o reduce el zoom.", telSans: "¿No tienes ordenador? No es obligatorio, puedes seguir sin ello.", telFichier: "Ya tengo el archivo",
    unite: "En tu cuenta de Garmin, las distancias están en", court: (n) => `Este archivo solo cubre ${n} ${n > 1 ? "días" : "día"}. Con un mes de salidas, tu plan será más preciso.`,
    miles: "millas",
    trouvees: (n) => n > 1 ? `${n} salidas encontradas` : "1 salida encontrada", total: "en total", longue: "la más larga", periode: "del {a} al {b}",
    ajouter: (n) => n > 1 ? `Añadir mis ${n} salidas` : "Añadir mi salida", ajout: "Añadiendo…", autre: "Elegir otro archivo",
    sports: "Solo se añaden tus carreras a pie.", anciennes: "Las de hace más de un año no se añaden.", illisibles: (n) => n > 1 ? `${n} salidas no se han podido leer.` : "1 salida no se ha podido leer.",
    ajoutees: (n) => n > 1 ? `${n} salidas añadidas` : n === 1 ? "1 salida añadida" : "Ya estaba todo", corrigees: (n) => n > 1 ? `${n} distancias corregidas.` : "1 distancia corregida.", deja: (n) => n > 1 ? `${n} ya estaban en Pacevo.` : "1 ya estaba en Pacevo.",
    refusees: (n) => n > 1 ? `${n} no se han podido guardar.` : "1 no se ha podido guardar.",
    planOk: "Tu plan se acaba de recalcular.", planAttend: "Tu plan se recalculará en su próxima actualización.", voirPlan: "Ver mi plan",
    autresT: "¿Otro reloj?", autresTexte: "No hace falta ningún archivo. Conéctalo por Intervals.icu: Pacevo recupera hasta un año de sesiones, si ya están allí.", autresLien: "Conectar mi reloj",
    err: { format: "Este archivo no es la lista de actividades de Garmin. Expórtala desde Garmin Connect y vuelve a intentarlo.", vide: "Este archivo no contiene ninguna actividad.", aucune: "No hay carreras del último año en este archivo.", taille: "Este archivo pesa demasiado.", session: "Tu sesión ha caducado. Inicia sesión y vuelve a intentarlo.", accord: "Falta tu consentimiento sobre los datos de salud. Dalo y vuelve a intentarlo.", serveur: "No se han podido añadir. Inténtalo de nuevo en un momento: nada se contará dos veces." },
  },
  pt: {
    lien: "Adicionar as minhas corridas Garmin anteriores", lienSous: "O teu plano vai ter em conta o que já corres", retour: "Sincronizar relógio",
    titre: "Recupera as tuas corridas anteriores", intro: "A Garmin não as envia automaticamente. Descarrega-as do site da Garmin e adiciona-as aqui: o teu plano vai ter em conta o que já corres.",
    e1: "Abre as tuas atividades Garmin", e1Sous: "Inicia sessão se a Garmin te pedir.", e1Bouton: "Abrir o Garmin Connect",
    e2: "Percorre as tuas corridas e clica em «Exportar CSV»", e2Sous: "A Garmin só exporta as corridas mostradas no ecrã: desce na lista, um mês no mínimo, um ano no máximo. O botão está em cima, à direita; se não o vires, aumenta a janela ou reduz o zoom.", activites: "Atividades", exporter: "Exportar CSV",
    e3: "Volta aqui e escolhe o ficheiro", e3Sous: "Está nas tuas transferências e chama-se Activities.csv.", e3Bouton: "Escolher o ficheiro",
    telSous: "Faz-se num computador", telT: "Precisas de um computador", telTexte: "A Garmin não mostra o botão de exportação no telemóvel. Num computador, com a mesma conta, abre:", telFenetre: "Já estás num computador? Aumenta a janela ou reduz o zoom.", telSans: "Não tens computador? Não é obrigatório, podes continuar sem isso.", telFichier: "Já tenho o ficheiro",
    unite: "Na tua conta Garmin, as distâncias estão em", court: (n) => `Este ficheiro só cobre ${n} ${n > 1 ? "dias" : "dia"}. Com um mês de corridas, o teu plano será mais preciso.`,
    miles: "milhas",
    trouvees: (n) => n > 1 ? `${n} corridas encontradas` : "1 corrida encontrada", total: "no total", longue: "a mais longa", periode: "de {a} a {b}",
    ajouter: (n) => n > 1 ? `Adicionar as minhas ${n} corridas` : "Adicionar a minha corrida", ajout: "A adicionar…", autre: "Escolher outro ficheiro",
    sports: "Só as tuas corridas a pé são adicionadas.", anciennes: "As que têm mais de um ano ficam de fora.", illisibles: (n) => n > 1 ? `${n} corridas não puderam ser lidas.` : "1 corrida não pôde ser lida.",
    ajoutees: (n) => n > 1 ? `${n} corridas adicionadas` : n === 1 ? "1 corrida adicionada" : "Já estava tudo cá", corrigees: (n) => n > 1 ? `${n} distâncias corrigidas.` : "1 distância corrigida.", deja: (n) => n > 1 ? `${n} já estavam no Pacevo.` : "1 já estava no Pacevo.",
    refusees: (n) => n > 1 ? `${n} não puderam ser guardadas.` : "1 não pôde ser guardada.",
    planOk: "O teu plano acabou de ser recalculado.", planAttend: "O teu plano será recalculado na próxima atualização.", voirPlan: "Ver o meu plano",
    autresT: "Outro relógio?", autresTexte: "Não precisas de ficheiro. Liga-o pelo Intervals.icu: o Pacevo recupera até um ano de treinos, se já lá estiverem.", autresLien: "Ligar o meu relógio",
    err: { format: "Este ficheiro não é a lista de atividades da Garmin. Exporta-a do Garmin Connect e tenta de novo.", vide: "Este ficheiro não contém nenhuma atividade.", aucune: "Não há corridas do último ano neste ficheiro.", taille: "Este ficheiro é demasiado grande.", session: "A tua sessão expirou. Inicia sessão e tenta de novo.", accord: "Falta o teu consentimento para os dados de saúde. Dá-o e tenta de novo.", serveur: "Não foi possível adicioná-las. Tenta de novo daqui a pouco: nada será contado duas vezes." },
  },
};
