/**
 * LIENS « NOUVEL ONGLET » ET APPLI NATIVE — 17/12/2026.
 *
 * Dans l'appli des stores, Capacitor iOS 8.5.3 confie à Safari TOUTE nouvelle fenêtre
 * (`target="_blank"`, `window.open`), même vers pacevo.fr : `WebViewDelegationHandler`,
 * `webView(_:createWebViewWith:…)` appelle `UIApplication.shared.open(url)` sans regarder
 * l'adresse. Une page de Pacevo ouverte ainsi sort de l'appli : sans la session du coureur
 * (une pièce jointe répond « non autorisé »), et une page tarifs y montrerait le paiement du
 * site, que l'appli ne doit jamais proposer (règle 3.1.1 d'Apple).
 *
 * D'où la règle, gardée par `tests/appli-native.test.ts` : un lien INTERNE n'ouvre jamais de
 * nouvel onglet dans l'appli. Hors de l'appli (navigateur), le nouvel onglet reste.
 */

/** Le lien mène-t-il à Pacevo (chemin du site, ou adresse pacevo.fr et ses sous-domaines) ? */
export function estLienInterne(href: string): boolean {
  const h = href.trim();
  if (h.startsWith("/") && !h.startsWith("//")) return true;
  return /^(?:https?:)?\/\/(?:[a-z0-9-]+\.)*pacevo\.fr(?::\d+)?(?:[/?#]|$)/i.test(h);
}

/**
 * La cible d'un lien qui s'ouvrait en nouvel onglet : `_blank` au navigateur, mais RIEN dans
 * l'appli pour un lien interne (il s'ouvre alors dans la fenêtre de l'appli, où le geste
 * « retour » ramène). `natif` vient de `useAppliNative()`.
 */
export function cibleLien(href: string, natif: boolean): "_blank" | undefined {
  return natif && estLienInterne(href) ? undefined : "_blank";
}
