import { textesIAEnPause } from "@/lib/ai/pauseIA";
import type { Lang } from "@/lib/i18n/translations";

/** Les pages publiques promettent l'analyse rédigée et les échanges avec l'IA : tant qu'ils sont en pause, c'est écrit à côté. */
export const NOTE_PAUSE_IA: Record<Lang, string> = {
  fr: "Les textes et réponses rédigés par IA sont en pause pour le moment. Le plan et les analyses calculées fonctionnent normalement.",
  en: "AI-written texts and answers are paused for now. The plan and the calculated analyses work as usual.",
  de: "KI-verfasste Texte und Antworten sind derzeit pausiert. Der Plan und die berechneten Analysen funktionieren wie gewohnt.",
  es: "Los textos y respuestas redactados por IA están en pausa por ahora. El plan y los análisis calculados funcionan con normalidad.",
  pt: "Os textos e respostas redigidos por IA estão em pausa por agora. O plano e as análises calculadas funcionam normalmente.",
};

export function NotePauseIA({ lang, className }: { lang: Lang; className?: string }) {
  if (!textesIAEnPause()) return null;
  return <p role="note" className={className}>{NOTE_PAUSE_IA[lang] ?? NOTE_PAUSE_IA.fr}</p>;
}
