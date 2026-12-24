import type { Lang } from "@/lib/i18n/translations";
import { pilotageSensation, REPERES_SENSATION_T } from "@/lib/health/effortMaximal";

/**
 * « REPÈRES, PAS CIBLES » (23/12/2026). Un coureur que son plan guide à la sensation (`pilotageSensation`) ne
 * reçoit ni allure ni cible cardiaque dans ses séances, sur sa montre ni dans Enregistrer. Les écrans de
 * repères (VMA et temps prédits du tableau de bord, performance du Profil, zones des Cours) lui montraient
 * pourtant les mêmes chiffres qu'à tout le monde, sans un mot. Ils restent visibles : la note dit ce qu'ils
 * sont. Rien pour les autres coureurs ; l'antécédent n'est pas nommé.
 */
export function NoteReperesSensation({ conditions, lang, className = "" }: { conditions: unknown; lang: Lang; className?: string }) {
  if (!pilotageSensation(conditions)) return null;
  return (
    <p role="note" className={`rounded-xl bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-900 ${className}`}>
      {REPERES_SENSATION_T[lang] ?? REPERES_SENSATION_T.fr}
    </p>
  );
}
