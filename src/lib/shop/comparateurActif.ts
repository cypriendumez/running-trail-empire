/**
 * LE COMPARATEUR DE PRIX EST ÉTEINT — ET IL SE RALLUME ICI, EN UNE LIGNE.
 *
 * Décision de Cyprien (14/12/2026) : retirer pour l'instant de l'application et du site
 * public le comparateur de prix (offres marchandes, liens vers les enseignes, prix, codes
 * promo), SANS supprimer le code. Trop peu de marques ont accepté le partenariat
 * d'affiliation : un comparateur à trois enseignes ne compare rien, et des prix relevés
 * hors flux signé ne sont pas une base sur laquelle on renvoie des coureurs.
 *
 * Ce que le drapeau éteint (tout le reste du code reste en place et testé) :
 *  - l'entrée « Comparateur » du menu de l'espace connecté (`components/layout/navigation`) ;
 *  - les pages `/dashboard/shop` et `/dashboard/shop/[slug]`, qui affichent les offres :
 *    elles redirigent vers le catalogue public `/chaussures` (mêmes modèles, sans prix) ;
 *  - sur les fiches publiques `/chaussures/[slug]` : la ligne « prix public conseillé » et
 *    l'encart qui promettait le verdict personnel du comparateur connecté ;
 *  - sur l'accueil : la carte « Comparateur de chaussures » et la ligne du palier gratuit ;
 *  - dans l'aide (helpKb) : le chemin de menu qui n'existe plus.
 *
 * Ce qu'il NE touche PAS : le garage (paires du coureur, kilométrage, usure), le catalogue
 * public `/chaussures` (caractéristiques sourcées, aucun prix marchand, 300 pages indexées),
 * les scripts de collecte (`npm run gear:*`) et la route d'import des flux
 * `/api/shop/import-feed` (protégée par secret, elle ALIMENTE la table sans rien afficher).
 *
 * Pour rallumer : passer la valeur à `true`. `tests/comparateur-masque.test.ts` impose les
 * effets ci-dessus tant qu'elle vaut `false`.
 *
 * Typé `boolean` (et non le littéral `false`) pour que TypeScript ne déclare pas mort le
 * code de la branche allumée.
 */
export const COMPARATEUR_ACTIF: boolean = false;
