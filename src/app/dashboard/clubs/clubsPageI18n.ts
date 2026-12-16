// Les deux textes que la page serveur des clubs écrivait en dur (16/12/2026) : l'état
// « fonctionnalité pas encore activée » et le nom par défaut d'un participant sans nom,
// affiché dans chaque classement de défi.
import type { Lang } from "@/lib/i18n/base";

export const CLUBS_PAGE_T: Record<Lang, { attenteTitre: string; attenteTexte: string; athlete: string }> = {
  fr: { attenteTitre: "Clubs & Défis en attente d'activation", attenteTexte: "Cette fonction n'est pas encore activée. Le reste de l'application fonctionne normalement.", athlete: "Athlète" },
  en: { attenteTitre: "Clubs & Challenges awaiting activation", attenteTexte: "This feature has not been switched on yet. The rest of the app works normally.", athlete: "Athlete" },
  de: { attenteTitre: "Clubs & Challenges noch nicht aktiviert", attenteTexte: "Diese Funktion ist noch nicht freigeschaltet. Der Rest der App funktioniert normal.", athlete: "Athlet" },
  es: { attenteTitre: "Clubes y retos pendientes de activación", attenteTexte: "Esta función aún no está activada. El resto de la aplicación funciona con normalidad.", athlete: "Atleta" },
  pt: { attenteTitre: "Clubes e desafios a aguardar ativação", attenteTexte: "Esta funcionalidade ainda não foi ativada. O resto da aplicação funciona normalmente.", athlete: "Atleta" },
};
