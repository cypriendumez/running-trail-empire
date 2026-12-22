import type { Lang } from "@/lib/i18n/translations";
import type { MotifAbsence } from "@/lib/coach/absences";

/** Les textes de l'absence déclarée au calendrier (`components/training/Absences`). Dates déjà mises en forme. */
export type TextesAbsence = {
  bouton: string; titre: string; intro: string; du: string; au: string; pourquoi: string;
  motifs: Record<MotifAbsence, string>;
  /** Le bouton « autre » du formulaire (`motifs.autre` se lit seul sur un jour). */
  autre: string;
  enregistrer: string; fermer: string; annuler: string; /** Absence déjà commencée : la terminer aujourd'hui. */ rentre: string; enregistree: string; annulee: string; /** Retour anticipé. */ revenu: string;
  jour: (motif: string) => string;
  /** `au` nul : un seul jour. */
  periode: (du: string, au: string | null) => string;
  court: (jours: number, retour: string, nuance: "facile" | "avant" | null) => string;
  reprise: (jours: number, retour: string, fin: string) => string;
  coursePendant: (course: string, date: string) => string;
  courseReprise: (course: string, date: string) => string;
  coursePrete: (course: string, date: string, jours: number) => string;
  verrou: string; verrouCta: string;
};

export const ABSENCE_T: Record<Lang, TextesAbsence> = {
  fr: {
    bouton: "Je m'absente", titre: "Tu ne pourras pas courir ?", intro: "Donne tes dates : ton coach retire les séances et prépare ton retour.",
    du: "Premier jour sans course", au: "Dernier jour sans course", pourquoi: "Pourquoi ?",
    motifs: { ski: "Ski", vacances: "Vacances", deplacement: "Déplacement", autre: "Absence" }, autre: "Autre raison",
    enregistrer: "Adapter mon plan", fermer: "Fermer", annuler: "Annuler cette absence", rentre: "Je suis de retour",
    enregistree: "Absence enregistrée : ton plan est à jour", annulee: "Absence annulée : ton plan est à jour", revenu: "Bon retour : ton plan est à jour",
    jour: (m) => `${m} : ton coach n'y met aucune séance.`,
    periode: (du, au) => (au ? `du ${du} au ${au}` : `le ${du}`),
    court: (n, r, m) => `${n > 1 ? `${n} jours` : "1 jour"} sans course : retour le ${r}${m === "facile" ? ". Avec tes autres jours sans course, une sortie facile passera avant toute séance dure." : m === "avant" ? ". Pas de reprise progressive si tu cours juste avant de partir." : "."}`,
    reprise: (n, r, f) => `${n} jours sans course. Retour le ${r}, avec moins de kilomètres et peu d'intensité jusqu'au ${f}.`,
    coursePendant: (c, d) => `Attention : ${c} (${d}) tombe pendant cette absence.`,
    courseReprise: (c, d) => `Attention : ${c} (${d}) tombe avant la fin de ta reprise. Tu la courras avec moins de préparation.`,
    coursePrete: (c, d, n) => n === 0 ? `${c} (${d}) tombe le jour de ton retour.` : n === 1 ? `${c} (${d}) tombe le lendemain de ton retour.` : `${c} (${d}) : il te restera ${n} jours après ton retour pour la préparer.`,
    verrou: "Adapter ton plan à une absence fait partie des formules Starter et Premium.", verrouCta: "Voir les formules",
  },
  en: {
    bouton: "I'll be away", titre: "Won't be able to run?", intro: "Give your dates: your coach removes the sessions and plans your return.",
    du: "First day without running", au: "Last day without running", pourquoi: "Why?",
    motifs: { ski: "Skiing", vacances: "Holiday", deplacement: "Travel", autre: "Away" }, autre: "Other reason",
    enregistrer: "Adapt my plan", fermer: "Close", annuler: "Cancel this absence", rentre: "I'm back",
    enregistree: "Absence saved: your plan is up to date", annulee: "Absence cancelled: your plan is up to date", revenu: "Welcome back: your plan is up to date",
    jour: (m) => `${m}: your coach won't schedule any session.`,
    periode: (du, au) => (au ? `from ${du} to ${au}` : `on ${du}`),
    court: (n, r, m) => `${n > 1 ? `${n} days` : "1 day"} without running: back on ${r}${m === "facile" ? ". With your other days off, an easy run will come before any hard session." : m === "avant" ? ". No gradual comeback needed if you run just before leaving." : "."}`,
    reprise: (n, r, f) => `${n} days without running. Back on ${r}, with fewer kilometres and little intensity until ${f}.`,
    coursePendant: (c, d) => `Careful: ${c} (${d}) falls during this absence.`,
    courseReprise: (c, d) => `Careful: ${c} (${d}) falls before the end of your comeback. You will race it with less preparation.`,
    coursePrete: (c, d, n) => n === 0 ? `${c} (${d}) falls on the day you return.` : n === 1 ? `${c} (${d}) falls the day after you return.` : `${c} (${d}): you will have ${n} days after your return to prepare for it.`,
    verrou: "Adapting your plan to an absence is part of the Starter and Premium plans.", verrouCta: "See the plans",
  },
  de: {
    bouton: "Ich bin weg", titre: "Du kannst nicht laufen?", intro: "Gib deine Daten an: Dein Coach streicht die Einheiten und plant deine Rückkehr.",
    du: "Erster Tag ohne Laufen", au: "Letzter Tag ohne Laufen", pourquoi: "Warum?",
    motifs: { ski: "Skifahren", vacances: "Urlaub", deplacement: "Reise", autre: "Abwesend" }, autre: "Anderer Grund",
    enregistrer: "Plan anpassen", fermer: "Schließen", annuler: "Abwesenheit löschen", rentre: "Ich bin zurück",
    enregistree: "Abwesenheit gespeichert: Dein Plan ist aktuell", annulee: "Abwesenheit gelöscht: Dein Plan ist aktuell", revenu: "Willkommen zurück: Dein Plan ist aktuell",
    jour: (m) => `${m}: Dein Coach plant hier keine Einheit.`,
    periode: (du, au) => (au ? `vom ${du} bis ${au}` : `am ${du}`),
    court: (n, r, m) => `${n > 1 ? `${n} Tage` : "1 Tag"} ohne Laufen: Rückkehr am ${r}${m === "facile" ? ". Mit deinen anderen Tagen ohne Laufen kommt ein lockerer Lauf vor jeder harten Einheit." : m === "avant" ? ". Kein schrittweiser Wiedereinstieg, wenn du kurz vor der Abreise läufst." : "."}`,
    reprise: (n, r, f) => `${n} Tage ohne Laufen. Rückkehr am ${r}, mit weniger Kilometern und wenig Intensität bis ${f}.`,
    coursePendant: (c, d) => `Achtung: ${c} (${d}) fällt in diese Abwesenheit.`,
    courseReprise: (c, d) => `Achtung: ${c} (${d}) liegt vor dem Ende deines Wiedereinstiegs. Du läufst mit weniger Vorbereitung.`,
    coursePrete: (c, d, n) => n === 0 ? `${c} (${d}) fällt auf den Tag deiner Rückkehr.` : n === 1 ? `${c} (${d}) liegt am Tag nach deiner Rückkehr.` : `${c} (${d}): Nach deiner Rückkehr bleiben dir ${n} Tage zur Vorbereitung.`,
    verrou: "Den Plan an eine Abwesenheit anzupassen gehört zu Starter und Premium.", verrouCta: "Angebote ansehen",
  },
  es: {
    bouton: "Voy a estar fuera", titre: "¿No vas a poder correr?", intro: "Indica tus fechas: tu entrenador quita las sesiones y prepara tu vuelta.",
    du: "Primer día sin correr", au: "Último día sin correr", pourquoi: "¿Por qué?",
    motifs: { ski: "Esquí", vacances: "Vacaciones", deplacement: "Viaje", autre: "Ausencia" }, autre: "Otro motivo",
    enregistrer: "Adaptar mi plan", fermer: "Cerrar", annuler: "Anular esta ausencia", rentre: "Ya he vuelto",
    enregistree: "Ausencia guardada: tu plan está al día", annulee: "Ausencia anulada: tu plan está al día", revenu: "Ya estás de vuelta: tu plan está al día",
    jour: (m) => `${m}: tu entrenador no pondrá ninguna sesión.`,
    periode: (du, au) => (au ? `del ${du} al ${au}` : `el ${du}`),
    court: (n, r, m) => `${n > 1 ? `${n} días` : "1 día"} sin correr: vuelta el ${r}${m === "facile" ? ". Con tus otros días sin correr, un rodaje suave irá antes de cualquier sesión dura." : m === "avant" ? ". Sin vuelta progresiva si corres justo antes de irte." : "."}`,
    reprise: (n, r, f) => `${n} días sin correr. Vuelta el ${r}, con menos kilómetros y poca intensidad hasta el ${f}.`,
    coursePendant: (c, d) => `Atención: ${c} (${d}) cae durante esta ausencia.`,
    courseReprise: (c, d) => `Atención: ${c} (${d}) cae antes del final de tu vuelta progresiva. La correrás con menos preparación.`,
    coursePrete: (c, d, n) => n === 0 ? `${c} (${d}) cae el día de tu vuelta.` : n === 1 ? `${c} (${d}) cae al día siguiente de tu vuelta.` : `${c} (${d}): te quedarán ${n} días tras tu vuelta para prepararla.`,
    verrou: "Adaptar tu plan a una ausencia forma parte de Starter y Premium.", verrouCta: "Ver los planes",
  },
  pt: {
    bouton: "Vou estar ausente", titre: "Não vais poder correr?", intro: "Indica as tuas datas: o teu treinador retira as sessões e prepara o teu regresso.",
    du: "Primeiro dia sem correr", au: "Último dia sem correr", pourquoi: "Porquê?",
    motifs: { ski: "Esqui", vacances: "Férias", deplacement: "Viagem", autre: "Ausência" }, autre: "Outro motivo",
    enregistrer: "Adaptar o meu plano", fermer: "Fechar", annuler: "Anular esta ausência", rentre: "Já voltei",
    enregistree: "Ausência guardada: o teu plano está atualizado", annulee: "Ausência anulada: o teu plano está atualizado", revenu: "Já estás de volta: o teu plano está atualizado",
    jour: (m) => `${m}: o teu treinador não põe nenhuma sessão.`,
    periode: (du, au) => (au ? `de ${du} a ${au}` : `a ${du}`),
    court: (n, r, m) => `${n > 1 ? `${n} dias` : "1 dia"} sem correr: regresso a ${r}${m === "facile" ? ". Com os teus outros dias sem correr, uma corrida leve vem antes de qualquer sessão dura." : m === "avant" ? ". Sem regresso progressivo se correres mesmo antes de partir." : "."}`,
    reprise: (n, r, f) => `${n} dias sem correr. Regresso a ${r}, com menos quilómetros e pouca intensidade até ${f}.`,
    coursePendant: (c, d) => `Atenção: ${c} (${d}) calha durante esta ausência.`,
    courseReprise: (c, d) => `Atenção: ${c} (${d}) calha antes do fim do teu regresso progressivo. Vais corrê-la com menos preparação.`,
    coursePrete: (c, d, n) => n === 0 ? `${c} (${d}) calha no dia do teu regresso.` : n === 1 ? `${c} (${d}) calha no dia seguinte ao teu regresso.` : `${c} (${d}): terás ${n} dias após o regresso para a preparar.`,
    verrou: "Adaptar o teu plano a uma ausência faz parte do Starter e do Premium.", verrouCta: "Ver os planos",
  },
};
