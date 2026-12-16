// La page publique de suivi en direct (/suivre/…) est ouverte par les PROCHES du coureur,
// qui ne parlent pas forcément sa langue : elle suit donc celle du visiteur (16/12/2026).
// Elle était en français en dur : « En attente de la position… », « 3,2 km restants ».
import type { Lang } from "@/lib/i18n/base";

export const SUIVI_DIRECT_T: Record<Lang, { attente: string; connexion: string; direct: string; restants: string }> = {
  fr: { attente: "En attente de la position…", connexion: "Connexion…", direct: "Suivi en direct", restants: "{d} restants" },
  en: { attente: "Waiting for position…", connexion: "Connecting…", direct: "Live tracking", restants: "{d} to go" },
  de: { attente: "Warte auf Position…", connexion: "Verbinde…", direct: "Live-Verfolgung", restants: "noch {d}" },
  es: { attente: "Esperando la posición…", connexion: "Conectando…", direct: "Seguimiento en directo", restants: "faltan {d}" },
  pt: { attente: "À espera da posição…", connexion: "A ligar…", direct: "Seguimento em direto", restants: "faltam {d}" },
};
