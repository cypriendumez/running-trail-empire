"use client";
import { useEffect, useRef } from "react";
import { toast } from "sonner";
import { useT } from "@/lib/i18n/LanguageProvider";
import { envoyerAttente, lireAttente, reponseEnvoi } from "@/lib/courses/horsLigne";

/**
 * LES COURSES ENREGISTRÉES SANS RÉSEAU REPARTENT TOUTES SEULES.
 *
 * Monté dans le layout du tableau de bord : à l'ouverture de n'importe quelle page et à
 * chaque retour du réseau (`online`), la file d'attente du téléphone est renvoyée vers
 * `/api/workouts/log`, une course à la fois, dans l'ordre. Rien à faire pour l'athlète —
 * c'est ce qui rend l'enregistrement sans 4G aussi simple que sur Strava.
 */
const T: Record<string, { envoyee: string; envoyees: string; abandon: string; session: string }> = {
  fr: { envoyee: "Sortie envoyée depuis ton téléphone.", envoyees: "{n} sorties envoyées depuis ton téléphone.", abandon: "Une sortie gardée sur ton téléphone a été refusée trois fois (trop courte ou incohérente) : elle n'a pas été enregistrée.", session: "Ta session a expiré : reconnecte-toi, ta sortie gardée sur ton téléphone partira ensuite." },
  en: { envoyee: "Activity uploaded from your phone.", envoyees: "{n} activities uploaded from your phone.", abandon: "An activity kept on your phone was rejected three times (too short or inconsistent): it was not saved.", session: "Your session has expired: sign in again and the activity kept on your phone will upload." },
  de: { envoyee: "Aktivität vom Handy gesendet.", envoyees: "{n} Aktivitäten vom Handy gesendet.", abandon: "Eine auf dem Handy gespeicherte Aktivität wurde dreimal abgelehnt (zu kurz oder unstimmig): Sie wurde nicht gespeichert.", session: "Deine Sitzung ist abgelaufen: Melde dich erneut an, dann wird die auf dem Handy gespeicherte Aktivität gesendet." },
  es: { envoyee: "Actividad enviada desde tu móvil.", envoyees: "{n} actividades enviadas desde tu móvil.", abandon: "Una actividad guardada en tu móvil fue rechazada tres veces (demasiado corta o incoherente): no se ha guardado.", session: "Tu sesión ha caducado: vuelve a iniciar sesión y la actividad guardada en tu móvil se enviará." },
  pt: { envoyee: "Atividade enviada do teu telemóvel.", envoyees: "{n} atividades enviadas do teu telemóvel.", abandon: "Uma atividade guardada no teu telemóvel foi recusada três vezes (demasiado curta ou incoerente): não foi guardada.", session: "A tua sessão expirou: volta a iniciar sessão e a atividade guardada no telemóvel será enviada." },
};

export function FileAttenteCourses() {
  const { lang } = useT();
  const enCoursRef = useRef(false);

  useEffect(() => {
    const t = T[lang] ?? T.fr;
    const vider = async () => {
      if (enCoursRef.current || typeof localStorage === "undefined") return;
      if (lireAttente(localStorage).length === 0) return;
      if (typeof navigator !== "undefined" && navigator.onLine === false) return;
      enCoursRef.current = true;
      try {
        const { envoyees, abandonnees, session } = await envoyerAttente(localStorage, async (corps) => {
          const r = await fetch("/api/workouts/log", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps), signal: AbortSignal.timeout?.(25_000) });
          const j = await r.json().catch(() => ({}));
          // 401/403 = session expirée : la course est GARDÉE (voir `reponseEnvoi`).
          return reponseEnvoi(r.status, Boolean((j as { ok?: boolean }).ok));
        });
        if (envoyees === 1) toast.success(t.envoyee, { duration: 6000 });
        else if (envoyees > 1) toast.success(t.envoyees.replace("{n}", String(envoyees)), { duration: 6000 });
        // Une course sortie de la file sans être enregistrée : on le DIT (elle disparaissait en silence).
        if (abandonnees > 0) toast.error(t.abandon, { duration: 10000 });
        if (session) toast.error(t.session, { duration: 10000 });
      } finally { enCoursRef.current = false; }
    };
    vider();
    window.addEventListener("online", vider);
    return () => window.removeEventListener("online", vider);
  }, [lang]);

  return null;
}
