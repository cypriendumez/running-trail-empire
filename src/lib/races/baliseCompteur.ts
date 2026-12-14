/**
 * LA BALISE DU COMPTEUR PAR SOURCE, côté navigateur (`CompteurVueSource`). Module PUR, sans aucune
 * dépendance : il entre dans le paquet du navigateur.
 *
 * ⚠️ UNE PANNE DU COMPTEUR N'EMPÊCHE JAMAIS UNE INSCRIPTION. Le bouton « S'inscrire » garde son `href`
 * DIRECT vers le site d'inscription ; la balise part à côté (`sendBeacon`, repli `fetch keepalive`), sans
 * jamais retenir ni détourner la navigation. Ici, rien ne lève : ni un `sendBeacon` refusé, ni un `fetch`
 * absent, qui lève ou qui échoue.
 *
 * Le corps ne contient QUE l'identifiant de la course : la source et la destination sont relues en base.
 */
export const ROUTE_VUE = "/api/courses/vue";
export const ROUTE_CLIC = "/api/courses/clic";

export type EnvBalise = {
  sendBeacon?: (url: string, data: Blob) => boolean;
  fetch?: (url: string, init: RequestInit) => Promise<unknown>;
};

export function envoyerBalise(route: typeof ROUTE_VUE | typeof ROUTE_CLIC, raceId: string, env: EnvBalise): void {
  try {
    const corps = JSON.stringify({ race: raceId });
    if (env.sendBeacon) {
      try { if (env.sendBeacon(route, new Blob([corps], { type: "application/json" }))) return; } catch { /* repli ci-dessous */ }
    }
    const envoi = env.fetch?.(route, { method: "POST", body: corps, headers: { "Content-Type": "application/json" }, keepalive: true });
    if (envoi && typeof (envoi as Promise<unknown>).catch === "function") (envoi as Promise<unknown>).catch(() => {});
  } catch { /* une mesure ne fait jamais tomber une page ni un clic */ }
}

/** Le clic vise-t-il le bouton d'inscription compté (`a[data-compteur-clic]`) ? Ne lève pas. */
export function estClicCompte(cible: unknown): boolean {
  try {
    const el = cible as { closest?: (s: string) => unknown } | null;
    return !!el && typeof el.closest === "function" && !!el.closest("a[data-compteur-clic]");
  } catch { return false; }
}
