/**
 * « UN COUREUR A FIXÉ SON OBJECTIF » : l'alerte envoyée à l'éditeur.
 *
 * Capture de Cyprien, 21/12/2026 : ce message partait encore en texte brut, avec des puces
 * et une cible en emoji dans l'objet, à côté d'e-mails qui portent tous le logo et la carte
 * blanche. Il passe par la coquille commune (`lib/notify/gabarit`), sans emoji.
 *
 * ⚠️ LE PLAN N'EST DIT RECALCULÉ QUE S'IL L'A ÉTÉ. L'ancien texte affirmait toujours « l'IA
 * coach adapte déjà ses séances », même quand `setRaceObjective` n'avait rien reconstruit
 * (`planReconstruit` : `true` fait, `false` pas encore, `null` compte sans plan).
 */
import { coquille, carte, bouton, esc } from "@/lib/notify/gabarit";
import { formatDateCivile } from "@/lib/time/fuseau";
import { ecartJours } from "@/lib/streak/compute";

export function emailObjectifCoach(o: {
  nom: string; race: string; officielle: boolean; distanceKm: number;
  /** Jours civils « AAAA-MM-JJ » ; `jour` est aujourd'hui chez le coureur. */
  raceDate: string; jour: string;
  targetTime: string; targetPace: string;
  planReconstruit: boolean | null;
  base: string;
}): { objet: string; html: string; texte: string } {
  const date = formatDateCivile(o.raceDate, "fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const j = ecartJours(o.jour, o.raceDate);
  const delai = j <= 0 ? "aujourd'hui" : j === 1 ? "demain" : `dans ${j} jours`;
  const plan = o.planReconstruit === true ? "Son plan d'entraînement a été recalculé pour cet objectif."
    : o.planReconstruit === false ? "Son plan d'entraînement n'a pas encore été recalculé."
    : "Son compte ne reçoit pas de plan d'entraînement actuellement.";

  const lignes: [string, string][] = [
    [o.officielle ? "Course" : "Défi personnel", o.race],
    ["Distance", `${String(o.distanceKm).replace(".", ",")} km`],
    ["Date", `${date} (${delai})`],
    ["Temps visé", o.targetTime],
    ["Allure cible", o.targetPace],
  ];

  const objet = `Objectif de ${o.nom} : ${o.race} (${o.targetTime})`;
  const contenu = `
      <h1 style="margin:0;font-size:22px;line-height:1.3;color:#0f172a;font-weight:800">Nouvel objectif de course</h1>
      <p style="margin:8px 0 0;font-size:15px;line-height:1.6;color:#475569">${esc(o.nom)} vient de définir son objectif.</p>
      ${carte(`<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%">${lignes.map(([cle, valeur]) => `
        <tr>
          <td width="120" style="padding:6px 12px 6px 0;font-size:13px;line-height:1.5;color:#64748b;vertical-align:top">${esc(cle)}</td>
          <td style="padding:6px 0;font-size:15px;line-height:1.5;color:#0f172a;font-weight:600;vertical-align:top">${esc(valeur)}</td>
        </tr>`).join("")}
      </table>`)}
      <p style="margin:0;font-size:15px;line-height:1.6;color:#475569">${esc(plan)}</p>
      ${bouton(`${o.base}/admin`, "Ouvrir l'espace coach")}`;

  return {
    objet,
    html: coquille({
      lang: "fr", sujet: objet, appUrl: o.base, contenu,
      apercu: `${lignes[1][1]} en ${o.targetTime}, ${date}`,
      pied: "Tu reçois ce message parce que tu es l'éditeur de Pacevo. Réponds à cet e-mail pour écrire directement au coureur.",
    }),
    texte: `${o.nom} vient de définir son objectif de course.\n\n${lignes.map(([c, v]) => `${c} : ${v}`).join("\n")}\n\n${plan}\n\nEspace coach : ${o.base}/admin`,
  };
}
