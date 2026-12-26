/**
 * CE COUREUR PORTE-T-IL UNE POLAR, QUI NE RECEVRA JAMAIS SA SÉANCE ? (26/12/2026)
 *
 * Décision de Cyprien : Polar reste reliée et au même prix, mais personne ne doit découvrir APRÈS avoir
 * payé que l'envoi sur la montre, vendu avec Premium, n'existe pas pour elle (l'API de Polar ne reçoit
 * aucune séance planifiée). /pricing le dit donc au-dessus du bouton d'achat.
 *
 * Pur : reçoit les réponses de `/api/polar/status` et de `/api/watch/status`, ou `null` si la lecture a
 * raté. Dans le doute, `false` : la carte Premium porte la même information pour tout le monde.
 */
type StatutPolar = { reliee?: unknown; intervals?: unknown } | null;
type StatutMontre = { pushReady?: unknown; direct?: unknown; lecture?: { appareil?: unknown; source?: unknown } | null } | null;

export function polarSansEnvoi(polar: StatutPolar, montre: StatutMontre): boolean {
  // Statut de la montre illisible : on ne sait pas ce que la personne porte.
  if (!montre) return false;
  // Une autre montre reçoit déjà la séance : l'avertissement ne la concerne pas.
  if (montre.pushReady === true) return false;
  // Garmin reliée en direct, même sans accord d'envoi : une ancienne liaison Polar ne dit plus sa montre.
  if (montre.direct === true) return false;
  // Relié aussi à intervals.icu, la liaison Polar directe est en pause : la dernière séance décide.
  if (polar?.reliee === true && polar.intervals !== true) return true;
  // Reliée par intervals.icu : la marque se lit sur la dernière séance reçue.
  const l = montre.lecture;
  return /polar/i.test(`${typeof l?.appareil === "string" ? l.appareil : ""} ${typeof l?.source === "string" ? l.source : ""}`);
}
