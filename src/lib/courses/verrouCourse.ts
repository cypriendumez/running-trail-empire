/**
 * UNE COURSE QUI TOURNE APPARTIENT À SON ONGLET (21/12/2026, crash-test).
 *
 * La copie de secours est commune à tous les onglets : un second onglet proposait d'« enregistrer »
 * ou d'« ignorer » la course qui court encore dans le premier (envoi en double, ou copie détruite).
 * Un verrou du navigateur dit qui court. Il tombe TOUT SEUL si l'onglet est fermé ou tué : la course
 * est alors proposée, sans attendre ni deviner d'après l'heure. Navigateur sans verrou : comme avant.
 */
const NOM = "pacevo.course";
export type VerrouCourse = { possede: () => boolean; liberer: () => void };
type Verrous = Pick<LockManager, "request" | "query">;
const verrousDuNavigateur = (): Verrous | undefined => (typeof navigator !== "undefined" ? navigator.locks : undefined);

export function prendreVerrou(verrous: Verrous | null | undefined = verrousDuNavigateur()): VerrouCourse {
  if (!verrous) return { possede: () => true, liberer: () => undefined };
  let possede = false, rendu = false, rendre: () => void = () => undefined;
  const fin = new Promise<void>((ok) => { rendre = ok; });
  const attente = new AbortController();
  // On ATTEND son tour : si l'autre onglet s'arrête, celui-ci prend le relais.
  // ⚠️ Verrou REFUSÉ par la fenêtre (et non rendu par nous) : on court comme avant, copie de secours comprise.
  const refuse = () => { if (!rendu) possede = true; };
  try { Promise.resolve(verrous.request(NOM, { signal: attente.signal }, () => { possede = !rendu; return fin; })).catch(refuse); }
  catch { refuse(); }
  return { possede: () => possede, liberer: () => { possede = false; rendu = true; rendre(); attente.abort(); } };
}

/** Une course tourne-t-elle dans un onglet ? (à n'appeler que si celui-ci n'en court pas) */
export async function courseAilleurs(verrous: Verrous | null | undefined = verrousDuNavigateur()): Promise<boolean> {
  try { return Boolean((await verrous?.query())?.held?.some((v) => v.name === NOM)); } catch { return false; }
}
