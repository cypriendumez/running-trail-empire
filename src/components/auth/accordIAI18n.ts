import type { Lang } from "@/lib/i18n/translations";

/**
 * LES TEXTES DE L'ACCORD « TEXTES RÉDIGÉS PAR IA » (06/12/2026).
 *
 * ⚠️ `envoye` DOIT DIRE CE QUE L'INVITE EMPORTE VRAIMENT, pas l'intention : la politique disait
 * « données d'entraînement » quand le dossier du coach envoyait antécédents, douleurs et note
 * santé (juriste, 06/12/2026). Une donnée ajoutée au dossier (`coachContext.text`) s'ajoute
 * ici et dans la politique (`legalI18n`, §4 et §5), dans les 5 langues.
 */
export type TextesAccordIA = {
  titre: string; question: string; envoye: string; sans: string; changer: string;
  oui: string; non: string; retirer: string; activer: string;
  etatOui: string; etatNon: string; erreur: string; garmin: string; wahoo: string; pause: string; lien: string;
};

export const ACCORD_IA: Record<Lang, TextesAccordIA> = {
  fr: {
    titre: "Textes rédigés par IA",
    question: "Veux-tu que l'IA de Google (Gemini) rédige l'analyse de tes séances, ton bilan de la semaine, les conseils de tes séances clés et les réponses du chat ?",
    envoye: "Pour les écrire, Pacevo envoie à Google (Gemini, société américaine) le dossier que ton coach utilise : ton prénom, ton âge, ton sexe, ta taille, ton niveau ; tes séances, allures, fréquence cardiaque, charge, records et chaussures ; tes terrains, ton altitude, la météo prévue et ton objectif de course ; ta VFC, ton sommeil, ton bilan du matin (fatigue, jambes, stress), la phase de ton cycle si tu le synchronises, ton poids, tes pesées et le mode poids si tu l'utilises ; tes douleurs, antécédents (dont cardiaques et grossesse), consignes de ton kiné, note santé et notes de ressenti ; les questions que tu écris et, dans les cours, les derniers messages de l'équipe. Jamais ton e-mail.",
    sans: "Sans cet accord, ton plan est calculé et envoyé à ta montre exactement comme avant : seuls ces textes ne sont pas rédigés.",
    changer: "Tu peux changer d'avis à tout moment dans Paramètres › Compte.",
    oui: "J'accepte", non: "Non merci", retirer: "Retirer mon accord", activer: "Activer les textes IA",
    etatOui: "Accord donné : ces textes sont rédigés par IA.",
    etatNon: "Pas d'accord : aucune de tes données n'est envoyée à Gemini, aucun texte n'est rédigé par IA.",
    erreur: "Ta réponse n'a pas pu être enregistrée. Réessaie dans un moment.",
    garmin: "Tu as relié ta montre directement à Garmin : depuis, Pacevo n'envoie plus rien de ton compte à l'IA de Google. Ces textes ne sont donc pas disponibles sur ton compte.",
    wahoo: "Tes séances arrivent directement de Wahoo : Pacevo ne les envoie pas à l'IA de Google. Ces textes ne sont donc pas disponibles sur ton compte.",
    pause: "Les textes rédigés par IA sont en pause pour le moment : Pacevo n'envoie plus rien de ton compte à l'IA de Google. Ton plan, ta montre et les analyses calculées continuent comme avant.",
    lien: "Ce texte est rédigé par IA, et tu ne l'as pas activé.",
  },
  en: {
    titre: "AI-written texts",
    question: "Do you want Google's AI (Gemini) to write the analysis of your sessions, your weekly review, the advice for your key sessions and the chat answers?",
    envoye: "To write them, Pacevo sends Google (Gemini, a US company) the file your coach uses: your first name, age, sex, height and level; your sessions, paces, heart rate, load, records and shoes; your terrain, altitude, the weather forecast and your race goal; your HRV, sleep, morning check-in (fatigue, legs, stress), your cycle phase if you sync it, your weight, weigh-ins and weight mode if you use it; your pain, medical history (including heart conditions and pregnancy), physio's instructions, health note and post-run notes; the questions you type and, in courses, the team's latest messages. Never your email.",
    sans: "Without this consent, your plan is calculated and sent to your watch exactly as before: only these texts are not written.",
    changer: "You can change your mind at any time in Settings › Account.",
    oui: "I agree", non: "No thanks", retirer: "Withdraw my consent", activer: "Turn on AI texts",
    etatOui: "Consent given: these texts are written by AI.",
    etatNon: "No consent: none of your data is sent to Gemini, no text is written by AI.",
    erreur: "Your answer could not be saved. Try again in a moment.",
    garmin: "You linked your watch directly through Garmin: since then, Pacevo sends nothing from your account to Google's AI. These texts are therefore not available on your account.",
    wahoo: "Your workouts come straight from Wahoo: Pacevo does not send them to Google's AI. These texts are therefore not available on your account.",
    pause: "AI-written texts are paused for now: Pacevo no longer sends anything from your account to Google's AI. Your plan, your watch and the calculated analyses carry on as before.",
    lien: "This text is written by AI, and you have not turned it on.",
  },
  de: {
    titre: "Von KI verfasste Texte",
    question: "Möchtest du, dass die KI von Google (Gemini) die Analyse deiner Einheiten, deinen Wochenrückblick, die Tipps zu deinen Schlüsseleinheiten und die Antworten im Chat verfasst?",
    envoye: "Dafür sendet Pacevo an Google (Gemini, US-Unternehmen) die Akte, die dein Coach nutzt: Vorname, Alter, Geschlecht, Größe und Niveau; deine Einheiten, Tempi, Herzfrequenz, Belastung, Bestzeiten und Schuhe; dein Gelände, deine Höhe, die Wettervorhersage und dein Wettkampfziel; deine HRV, deinen Schlaf, deinen Morgen-Check (Müdigkeit, Beine, Stress), deine Zyklusphase, falls du sie synchronisierst, dein Gewicht, deine Wiegungen und den Gewichtsmodus, falls du ihn nutzt; deine Schmerzen, Vorerkrankungen (auch Herz und Schwangerschaft), Vorgaben deines Physiotherapeuten, Gesundheitsnotiz und Notizen nach dem Lauf; die Fragen, die du schreibst, und in den Kursen die letzten Nachrichten des Teams. Niemals deine E-Mail.",
    sans: "Ohne diese Einwilligung wird dein Plan genau wie bisher berechnet und an deine Uhr gesendet: Nur diese Texte werden nicht verfasst.",
    changer: "Du kannst deine Meinung jederzeit unter Einstellungen › Konto ändern.",
    oui: "Ich willige ein", non: "Nein danke", retirer: "Einwilligung widerrufen", activer: "KI-Texte aktivieren",
    etatOui: "Einwilligung erteilt: Diese Texte werden von KI verfasst.",
    etatNon: "Keine Einwilligung: Keine deiner Daten wird an Gemini gesendet, kein Text wird von KI verfasst.",
    erreur: "Deine Antwort konnte nicht gespeichert werden. Versuche es gleich noch einmal.",
    garmin: "Du hast deine Uhr direkt über Garmin verbunden: Seitdem sendet Pacevo nichts mehr aus deinem Konto an die KI von Google. Diese Texte sind für dein Konto daher nicht verfügbar.",
    wahoo: "Deine Einheiten kommen direkt von Wahoo: Pacevo sendet sie nicht an die KI von Google. Diese Texte sind für dein Konto daher nicht verfügbar.",
    pause: "KI-verfasste Texte sind derzeit pausiert: Pacevo sendet nichts mehr aus deinem Konto an die KI von Google. Dein Plan, deine Uhr und die berechneten Analysen laufen wie bisher weiter.",
    lien: "Dieser Text wird von KI verfasst, und du hast das nicht aktiviert.",
  },
  es: {
    titre: "Textos redactados por IA",
    question: "¿Quieres que la IA de Google (Gemini) redacte el análisis de tus sesiones, tu resumen semanal, los consejos de tus sesiones clave y las respuestas del chat?",
    envoye: "Para redactarlos, Pacevo envía a Google (Gemini, empresa estadounidense) el expediente que usa tu entrenador: tu nombre, edad, sexo, altura y nivel; tus sesiones, ritmos, frecuencia cardiaca, carga, marcas y zapatillas; tus terrenos, tu altitud, la previsión meteorológica y tu objetivo de carrera; tu VFC, tu sueño, tu control de la mañana (fatiga, piernas, estrés), la fase de tu ciclo si lo sincronizas, tu peso, tus pesajes y el modo peso si lo usas; tus dolores, antecedentes (incluidos cardiacos y embarazo), indicaciones de tu fisioterapeuta, nota de salud y notas tras la sesión; las preguntas que escribes y, en los cursos, los últimos mensajes del equipo. Nunca tu correo.",
    sans: "Sin este consentimiento, tu plan se calcula y se envía a tu reloj exactamente como antes: solo esos textos no se redactan.",
    changer: "Puedes cambiar de opinión en cualquier momento en Ajustes › Cuenta.",
    oui: "Acepto", non: "No, gracias", retirer: "Retirar mi consentimiento", activer: "Activar los textos IA",
    etatOui: "Consentimiento dado: estos textos los redacta la IA.",
    etatNon: "Sin consentimiento: ninguno de tus datos se envía a Gemini y ningún texto lo redacta la IA.",
    erreur: "No se ha podido guardar tu respuesta. Inténtalo de nuevo en un momento.",
    garmin: "Has vinculado tu reloj directamente con Garmin: desde entonces, Pacevo no envía nada de tu cuenta a la IA de Google. Por eso estos textos no están disponibles en tu cuenta.",
    wahoo: "Tus sesiones llegan directamente de Wahoo: Pacevo no las envía a la IA de Google. Por eso estos textos no están disponibles en tu cuenta.",
    pause: "Los textos redactados por IA están en pausa por ahora: Pacevo ya no envía nada de tu cuenta a la IA de Google. Tu plan, tu reloj y los análisis calculados siguen como antes.",
    lien: "Este texto lo redacta la IA y no lo has activado.",
  },
  pt: {
    titre: "Textos redigidos por IA",
    question: "Queres que a IA da Google (Gemini) redija a análise das tuas sessões, o teu balanço da semana, os conselhos das tuas sessões-chave e as respostas do chat?",
    envoye: "Para os redigir, a Pacevo envia à Google (Gemini, empresa norte-americana) o dossiê que o teu treinador usa: o teu nome, idade, sexo, altura e nível; as tuas sessões, ritmos, frequência cardíaca, carga, recordes e sapatilhas; os teus terrenos, a tua altitude, a previsão meteorológica e o teu objetivo de prova; a tua VFC, o teu sono, o teu balanço da manhã (cansaço, pernas, stress), a fase do teu ciclo se o sincronizares, o teu peso, as tuas pesagens e o modo peso se o usares; as tuas dores, antecedentes (incluindo cardíacos e gravidez), indicações do teu fisioterapeuta, nota de saúde e notas pós-sessão; as perguntas que escreves e, nos cursos, as últimas mensagens da equipa. Nunca o teu e-mail.",
    sans: "Sem este consentimento, o teu plano é calculado e enviado para o teu relógio exatamente como antes: só esses textos não são redigidos.",
    changer: "Podes mudar de ideias a qualquer momento em Definições › Conta.",
    oui: "Aceito", non: "Não, obrigado", retirer: "Retirar o meu consentimento", activer: "Ativar os textos IA",
    etatOui: "Consentimento dado: estes textos são redigidos por IA.",
    etatNon: "Sem consentimento: nenhum dos teus dados é enviado à Gemini e nenhum texto é redigido por IA.",
    erreur: "Não foi possível guardar a tua resposta. Tenta de novo daqui a pouco.",
    garmin: "Ligaste o teu relógio diretamente pela Garmin: desde então, o Pacevo não envia nada da tua conta à IA da Google. Por isso, estes textos não estão disponíveis na tua conta.",
    wahoo: "As tuas sessões chegam diretamente da Wahoo: o Pacevo não as envia à IA da Google. Por isso, estes textos não estão disponíveis na tua conta.",
    pause: "Os textos redigidos por IA estão em pausa por agora: o Pacevo já não envia nada da tua conta à IA da Google. O teu plano, o teu relógio e as análises calculadas continuam como antes.",
    lien: "Este texto é redigido por IA e não o ativaste.",
  },
};
