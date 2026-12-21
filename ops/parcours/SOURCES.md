# Registre des sources de parcours (tenu par @Cartographe, n°82)

*Méthode : `ops/parcours/README.md`. Dépôt PUBLIC : aucun nom ni adresse de personne, aucun échange privé
(les demandes d'autorisation et leurs réponses vivent hors dépôt, dans `~/Desktop/Pacevo/partenariats/`).*

Une ligne par jeu de données VU, accepté, refusé ou en attente : la semaine suivante ne refait pas le travail.
« Vérifié le » = la dernière fois que la licence a été relue SUR LA PAGE DU PRODUCTEUR. Tout décompte de ce
fichier se recompte sur le fichier ou le catalogue qu'il cite, jamais de « ≈ » recopié.

## 1. Acceptées

Une source NOUVELLE n'est « acceptée » qu'après le VISA ACCORDÉ de `@Trésorier` (avant : « en attente de visa »).
**Les 27 sources ci-dessous sont au catalogue depuis des sessions de Cyprien, SANS visa de `@Trésorier`** : leur
dossier de preuves se constitue à la première rotation (étape 2), dates manquantes d'abord. L'attribution fait
foi dans `data/LICENCE.md`, que ce tableau suit ligne à ligne.

### Grandes sources

| Source | Licence | Ce qui en vient (catalogue en ligne du 28/11/2026, 38 700 parcours) | Vérifié le |
|---|---|---|---|
| OpenStreetMap (relations `route=hiking/foot/running/bicycle/mtb`, hors GR®) | ODbL 1.0 | 20 158 parcours | 28/11/2026 |
| IGN, BD TOPO® (classe `itineraire_autre`, extraction du 27/11/2026) | Licence Ouverte 2.0 | 17 663 parcours | 28/11/2026 |
| IGN, RGE ALTI® (service d'altimétrie de la Géoplateforme) | Licence Ouverte 2.0 | toutes les altitudes et tous les dénivelés | 28/11/2026 |
| Métropole Rouen Normandie, parcours de randonnée (mise à jour 09/2022) | Licence Ouverte 2.0 | 42 parcours | 28/11/2026 |

### Jeux ouverts des collectivités et des parcs : 23 jeux dans `data/LICENCE.md` sur `main` au 28/11/2026

Dates de mise à jour : reportées le 14/12/2026 depuis `data/LICENCE.md`, qui les porte toutes depuis les PR 101
et 103 (le registre disait encore « manque » pour 15 d'entre elles). Ce sont les dates d'EXTRACTION écrites dans l'attribution ; pour un
jeu moissonné, `last_update` de data.gouv.fr change chaque jour et `last_modified` peut être plus ancien (Écrins :
2022-01-25 ; Calvados : 2026-01-29 ; Lyon : 2026-07-29) : quelle date fait foi est une question posée à `@Trésorier`.
« Cannes, Super Parcours » : la page est bien `parcours-sportifs-super-parcours` (relue le 14/12/2026).

**Rotation du 14/12/2026** (licence relue dans le JSON brut de l'API data.gouv.fr ; dossier de preuves hors dépôt) :
les dix jeux marqués « 14/12/2026 » sont toujours en `lov2`, publiés par leur organisation. Deux réserves :
- **Parcs naturels régionaux de Provence-Alpes-Côte d'Azur** : l'organisation qui publie n'a PAS le badge
  « certifié » de data.gouv.fr (le jeu est moissonné depuis datasud.fr, portail refusé par le réseau cloud) ;
  la méthode exige un producteur identifié et certifié : à confirmer sur datasud.fr.
- **Métropole Européenne de Lille, voies vertes** : la fiche data.gouv.fr n'a plus AUCUNE ressource (moissonnée
  depuis data.lillemetropole.fr, portail refusé par le réseau cloud) : le fichier existe-t-il encore chez le
  producteur ? À vérifier avant toute réimportation.
Non relus (portail du producteur refusé par le réseau cloud le 14/12/2026) : Strasbourg, Toulouse (×2), Île-de-France,
Clermont, Isère, Rennes, Paris, Tours, Loire-Atlantique.

| Jeu | Licence | Page de la licence | Mise à jour du jeu | Vérifié le |
|---|---|---|---|---|
| Eurométropole de Strasbourg, boucles sportives Vitaboucle | Licence Ouverte 2.0 | https://data.strasbourg.eu/explore/dataset/boucles_sportives_vitaboucle/information/ | 10/2026 (data/LICENCE.md) | 28/11/2026 |
| Ville de Mulhouse, parcours de running (2024) | Licence Ouverte 2.0 | https://www.data.gouv.fr/datasets/les-parcours-de-running-de-la-ville-de-mulhouse | 02/2024 (data/LICENCE.md) | 14/12/2026 (data.gouv.fr) |
| Ville de Cannes, Cannes Urban Trail | Licence Ouverte 2.0 | https://www.data.gouv.fr/datasets/parcours-sportifs-cannes-urban-trail | 06/2026 (data/LICENCE.md) | 14/12/2026 (data.gouv.fr) |
| Ville de Cannes, Super Parcours | Licence Ouverte 2.0 | https://www.data.gouv.fr/datasets/parcours-sportifs-super-parcours | 03/2022 (data/LICENCE.md) | 14/12/2026 (data.gouv.fr) |
| Ville de Bayonne, parcours sportifs urbains | Licence Ouverte 2.0 | https://www.data.gouv.fr/datasets/parcours-sportifs-urbains-bayonne | 10/2025 (data/LICENCE.md) | 14/12/2026 (data.gouv.fr) |
| Saint-Quentin-en-Yvelines, parcours sportifs | Licence Ouverte 2.0 | https://www.data.gouv.fr/datasets/parcours-sportifs-ca-saint-quentin-en-yvelines | 11/2026 (data/LICENCE.md) | 14/12/2026 (data.gouv.fr) |
| Ville de Rennes, parcours pédestres (2018) | ODbL 1.0 | https://data.rennesmetropole.fr/explore/dataset/parcours-pedestres-sur-la-ville-de-rennes/information/ | 11/2018 (data/LICENCE.md) | 28/11/2026 |
| Toulouse Métropole, itinéraires des balades | Licence Ouverte 2.0 | https://data.toulouse-metropole.fr/explore/dataset/balade/information/ | 05/2024 (data/LICENCE.md) | 28/11/2026 |
| Toulouse Métropole, rando-vélos | Licence Ouverte 2.0 | https://data.toulouse-metropole.fr/explore/dataset/randonnees-velos/information/ | 11/2026 (data/LICENCE.md) | 28/11/2026 |
| Métropole de Lyon, boucles communales de randonnée | Licence Ouverte 2.0 | https://www.data.gouv.fr/datasets/boucles-communales-de-randonnee-de-la-metropole-de-lyon-1 | 11/2026 (data/LICENCE.md) | 14/12/2026 (data.gouv.fr) |
| Ville de Paris, Paris autrement – balades | ODbL 1.0 | https://opendata.paris.fr/explore/dataset/paris-autrement-balades-dans-les-arrondissements-peripheriques-parcours/information/ | 03/2024 (data/LICENCE.md) | 28/11/2026 |
| Région Île-de-France, itinéraires des îles de loisirs | Licence Ouverte 2.0 | https://data.iledefrance.fr/explore/dataset/iles_de_loisirs_itineraires/information/ | 10/2022 (data/LICENCE.md) | 28/11/2026 |
| Tours Métropole Val de Loire, circuits de randonnée pédestre (2020) | Licence Ouverte 2.0 | https://data.tours-metropole.fr/explore/dataset/circuit-de-randonnee-pedestre/information/ | 05/2020 (data/LICENCE.md) | 28/11/2026 |
| Clermont Auvergne Métropole, la Métro en balade | Licence Ouverte 2.0 | https://opendata.clermontmetropole.eu/explore/dataset/21-circuits-de-randonnee-la-metro-en-balade/information/ | 04/2025 (data/LICENCE.md) | 28/11/2026 |
| Département de l'Isère, PDESI Trail | Licence Ouverte 2.0 | https://opendata.isere.fr/explore/dataset/pdesi_trail/information/ | 07/2025 (data/LICENCE.md) | 28/11/2026 |
| Parc national des Cévennes, itinéraires de randonnée (05/2026) | Licence Ouverte 1.0 | https://www.data.gouv.fr/datasets/itineraires-de-randonnee-du-parc-national-des-cevennes | 05/2026 (data/LICENCE.md) | 28/11/2026 |
| Parc national des Écrins, randonnées | Licence Ouverte 2.0 | https://www.data.gouv.fr/datasets/randonnees-du-parc-national-des-ecrins | 11/2026 (data/LICENCE.md) | 14/12/2026 (data.gouv.fr) |
| Parcs naturels régionaux de Provence-Alpes-Côte d'Azur, Chemins des Parcs | Licence Ouverte 2.0 | https://www.data.gouv.fr/datasets/parcs-naturels-regionaux-itineraires-de-randonnees-a-pied-a-velo-a-vtt-et-a-cheval-publie-dans-chemins-des-parcs | 11/2026 (data/LICENCE.md) | 14/12/2026 (data.gouv.fr) |
| Métropole Nice Côte d'Azur, sentiers VTT (2015) | Licence Ouverte 2.0 | https://www.data.gouv.fr/datasets/cartographie-des-sentiers-vtt-des-communes-de-la-metropole | 10/2015 (data/LICENCE.md) | 28/11/2026 |
| Département de Loire-Atlantique, PDIPR (2021) | Licence Ouverte 2.0 | https://data.loire-atlantique.fr/explore/dataset/224400028_itineraires-de-promenade-et-de-randonnee-en-loire-atlantique-pdipr/information/ | 01/2021 (data/LICENCE.md) | 28/11/2026 |
| Département du Doubs, itinéraires de randonnée | ODbL 1.0 | https://www.data.gouv.fr/datasets/itineraires-de-randonnee | 06/2024 (data/LICENCE.md) | 28/11/2026 |
| Département du Calvados, circuits qualité | Licence Ouverte 2.0 | https://www.data.gouv.fr/datasets/itineraires-de-randonnee-circuits-qualite-departement-du-calvados | 11/2026 (data/LICENCE.md) | 14/12/2026 (data.gouv.fr) |
| Métropole Européenne de Lille, voies vertes | Licence Ouverte 2.0 | https://www.data.gouv.fr/datasets/voies-vertes-mel-a-horizon-2026-1 | 06/2024 (data/LICENCE.md) | 14/12/2026 (data.gouv.fr) |

Jeux ajoutés le 28/11/2026 par la session « nouvelles sources » (PR 100, fusionnée), lignes créées le 14/12/2026
d'après `data/LICENCE.md` (licence non relue ce jour : à la prochaine rotation) :

| Jeu | Licence | Page de la licence | Mise à jour du jeu | Vérifié le |
|---|---|---|---|---|
| Lunel Agglo, circuits de randonnée pédestre | Licence Ouverte 2.0 | https://www.data.gouv.fr/datasets/circuits-de-randonnee-pedestre | 11/2026 (data/LICENCE.md) | 28/11/2026 (session) |
| Parc national de Port-Cros, itinéraires pédestres | Licence Ouverte 2.0 | https://www.data.gouv.fr/datasets/itineraires-pedestres-du-parc-national-de-port-cros | 09/2026 (data/LICENCE.md) | 28/11/2026 (session) |
| Parc national de Port-Cros, itinéraires vélo | Licence Ouverte 2.0 | https://www.data.gouv.fr/datasets/itineraires-velo-du-parc-national-de-port-cros | 09/2026 (data/LICENCE.md) | 28/11/2026 (session) |
| Communauté de communes des Lisières de l'Oise, itinéraires de randonnée | Licence Ouverte 2.0 | https://www.data.gouv.fr/datasets/itineraire-de-randonnees-sur-la-communaute-de-communes-des-lisieres-de-loise | 11/2026 (data/LICENCE.md) | 28/11/2026 (session) |
| Clermont Auvergne Métropole, randonnées de l'Escapad' | Licence Ouverte 2.0 | https://www.data.gouv.fr/datasets/liste-des-randonnees-de-lescapad | 04/2026 (data/LICENCE.md) | 28/11/2026 (session) |
| Métropole de Lyon, sentiers nature des espaces naturels sensibles | Licence Ouverte 2.0 | https://www.data.gouv.fr/datasets/sentiers-nature-des-espaces-naturels-sensibles-de-la-metropole-de-lyon | 11/2026 (data/LICENCE.md) | 28/11/2026 (session) |
| Ville de Nevers, promenades piétonnes | Licence Ouverte 1.0 | https://www.data.gouv.fr/datasets/promenades-pietonnes | 06/2017 (data/LICENCE.md) | 28/11/2026 (session) |
| Ville de Saint-Malo, balades Chlorophylle | Licence Ouverte 1.0 | https://www.data.gouv.fr/datasets/traces-des-balades-chlorophylle | 06/2015 (data/LICENCE.md) | 28/11/2026 (session) |
| Communauté d'agglomération de l'Albigeois, balades et randonnées | ODbL 1.0 | https://www.data.gouv.fr/datasets/ballades-et-randonnees-en-albigeois | 11/2018 (data/LICENCE.md) | 28/11/2026 (session) |
| Département de l'Hérault, circuits du PDESI | Licence Ouverte 2.0 | https://www.herault-data.fr/explore/dataset/pdesi-herault/information/ | 03/2018 (data/LICENCE.md) | 28/11/2026 (session) |
| Département du Gers, itinéraires de cyclotourisme | Licence Ouverte 2.0 | https://data.gers.fr/explore/dataset/itineraires-de-cyclotourisme/information/ | 03/2024 (data/LICENCE.md) | 28/11/2026 (session) |
| Ville de Noisy-le-Grand, randonnées patrimoine par quartier | Licence Ouverte (sans version) | https://opendata.noisylegrand.fr/explore/dataset/itineraire_parcours_patrimoine_quartiers/information/ | 09/2024 (data/LICENCE.md) | 28/11/2026 (session) |
| Communauté de communes Roumois Seine, circuits de randonnée | ODbL 1.0 | https://opendata.roumoiseine.fr/explore/dataset/circuit-de-randonnee-en-roumois-seine/information/ | 11/2025 (data/LICENCE.md) | 28/11/2026 (session) |
| Agence des espaces verts d'Île-de-France, itinéraires de balade | ODbL 1.0 | https://data.iledefrance.fr/explore/dataset/itineraire_balade/information/ | 06/2013 (data/LICENCE.md) | 28/11/2026 (session) |

Toute ligne future de `data/LICENCE.md` reçoit sa ligne ici dans la MÊME PR (leçon du 14/12/2026).

### Accord écrit d'un producteur (hors licence ouverte)

| Source | Licence | Ce qui en vient | Vérifié le |
|---|---|---|---|
| Département de la Haute-Loire, itinéraires du PDESI (API Geotrek `admin.sportsnature.hauteloire.fr/api/v2/`, ouverte à Pacevo) | CC BY-ND 4.0, deux accords écrits du Département : le 03/12/2026 (licence CC BY-ND 4.0 et ouverture de l'API) et le 07/12/2026 (trois conditions d'intégration ; traitements techniques validés, dont la simplification d'affichage à moins de 5 m) (preuves hors dépôt), exception décidée par Cyprien le 03/12/2026 (`README.md`, section 1) : hors ODbL, ni textes ni photos, source « Département de la Haute-Loire » | trail, VTT, vélo et gravel des structures publiques (Département, intercommunalités) ; écartés : comité FFRandonnée (CDRP43), réseaux PR, GR et GRP, randonnée, équestre, non publiés, tronçons de véloroutes nationales. Le filtre `practice` de l'API ne s'applique pas au format GeoJSON : le tri se fait à la lecture (`lireHauteLoire`). Itinéraire en morceaux disjoints écarté (un seul au 03/12/2026 : « Entre Pays de Blesle et Brivadois »). Distance affichée : celle du Département (`length_2d`) | 03/12/2026 |

**Revérifier la Haute-Loire** (à chaque passage de @Cartographe) : relire l'API (`/api/v2/trek/?format=geojson&page=1&page_size=10000`,
le champ `count` doit égaler le nombre d'itinéraires reçus), puis les référentiels `structure`, `trek_practice` et
`trek_network` : une structure, une pratique ou un réseau NOUVEAU (en particulier un réseau de la FFRandonnée)
n'entre qu'après relecture et décision de Cyprien. Les accords écrits du 03/12/2026 (licence) et du 07/12/2026 (conditions) valent pour cette source seule ; s'il
est retiré ou si la licence change, les parcours se RETIRENT du catalogue. Aucune autre CC BY-ND n'est admise.

**Second accord écrit, du 07/12/2026 : traitements techniques validés (simplification d'affichage à moins de 5 m, distance du Département) et trois conditions** (code : `src/lib/parcours/hauteLoire.ts`) : (1) chaque fiche, son GPX
et les mentions citent l'origine (« Département de la Haute-Loire ») ET le propriétaire (champ `proprietaire`, tiré du
champ `structure` de l'API ; liste fermée `HAUTE_LOIRE_STRUCTURES`) ; (2) le nom et le numéro restent ceux du
Département (ni `nomOuvert` ni `reparerNom`) ; (3) leurs mises à jour sont reprises : chaque lundi,
`.github/workflows/parcours-haute-loire.yml` → `/api/cron/parcours-haute-loire` masque en production, liste et tracé (table
`parcours_etat_source`, migration 057) un itinéraire impraticable, retiré, dépublié ou republié avec un autre chemin
ou une autre distance ; puis @Cartographe lance `npx tsx scripts/parcours-haute-loire-reprendre.ts` (à blanc, puis
`--ecrire`) qui reprend noms et propriétaires, retire de `data/` les fiches retirées ou republiées, et dit comment
réimporter la nouvelle version (chemin et distance du Département, jamais les nôtres). Les PR dont le nom commence
par « PR® » restent exclus (décision de Cyprien en attente).

## 2. Refusées

Une page et une date pour chaque refus ; à défaut, « refus de principe, page non relue » (un refus de principe
ne crée aucun risque, mais il ne vaut pas preuve).

| Source | Raison | Décidé le | Page relue |
|---|---|---|---|
| FFRandonnée et ses comités (GR®, GRP®, PR®, itinéraires dont elle est opératrice) | marques déposées ; aucune licence de réutilisation commerciale | 28/11/2026 | refus de principe, page non relue ici |
| Gard (PDIPR) et Grand Pic Saint-Loup | itinéraires PR® de la FFRandonnée dans le jeu (droits de tiers) | 28/11/2026 | jeux lus par la session « nouvelles sources » |
| Visorando, AllTrails, Komoot, Wikiloc, OpenRunner, Cirkwi, Outdooractive, Relive, Google My Maps, plateformes des montres | contenus d'utilisateurs sur des plateformes privées ; aucune licence de réutilisation ; collecte par aspiration exclue | 28/11/2026 | refus de principe, page non relue |
| Itinéraires de communauté ou de partenaires des applications de l'IGN | contenus de tiers : seuls les jeux IGN sous Licence Ouverte sont ouverts | 28/11/2026 | refus de principe, page non relue |
| Strava (segments, itinéraires, cartes de chaleur) | API Policy, sections 5.3 et 5.4 (`ops/greffier/API-MONTRES.md`) | 28/11/2026 | 13/11/2026 |
| Apidae | pas de licence ouverte générale (hypothèse : conditions propres à chaque membre) | 28/11/2026 | refus de principe, page non relue |
| API Geotrek des portails de randonnée (sans accord écrit) | une API publique n'est pas une licence ; seul l'export publié par le producteur avec sa licence est repris | 28/11/2026 | refus de principe |
| open-meteo, offre gratuite (altitude et météo) | usage non commercial seulement ; altitude de surface (cimes des arbres), fausse pour un dénivelé | 28/11/2026 | conditions lues en session le 28/11/2026 |
| Jeux republiés par un tiers après une demande CADA, miroirs, agrégateurs | le républicateur n'est pas le producteur | 28/11/2026 | règle générale |
| Jeux sans licence écrite (`notspecified`) | doute = refus | 28/11/2026 | règle générale |
| Itinéraires équestres, alpinisme, ski, raquettes, moto, réseaux « points-nœuds » | hors des sports de Pacevo, ou pas des parcours | 28/11/2026 | règle générale |
| Ville de Grenoble, balades dans les massifs autour de Grenoble (ODbL) | balades « issues du site Grenoble-Montagne.com » : jeu d'un tiers ; alpinisme, raquette, ski mêlés | 14/12/2026 | JSON data.gouv.fr, 14/12/2026 |
| Clermont Auvergne Métropole, randonnées Ceyrando (Licence Ouverte 2.0) | itinéraires d'une association : le publicateur n'est pas le producteur | 14/12/2026 | JSON data.gouv.fr, 14/12/2026 |
| Communauté de communes Cœur de France, boucles de randonnées (Licence Ouverte 2.0) | « issues de la base de données Data ES » : jeu d'un tiers | 14/12/2026 | JSON data.gouv.fr, 14/12/2026 |
| Ville d'Antibes, circuits d'activité physique Peps (Licence Ouverte 2.0) | aucun tracé : un point et un rayon par circuit (CSV, SHA-1 conforme à data.gouv.fr) | 14/12/2026 | fichier lu le 14/12/2026 |
| Département du Loiret, petites randonnées du PDIPR (Licence Ouverte 2.0) | « itinéraires de petites randonnées du PDIPR » : PR, règle stricte de `data/LICENCE.md` | 14/12/2026 | JSON data.gouv.fr, 14/12/2026 |
| Jeux nommés GR® (Lannion-Trégor ; Grand Cahors, GR du Lot ; DDT Aveyron ; Haute-Garonne, GR 861 Via Garona) | marque GR® de la FFRandonnée | 14/12/2026 | titres data.gouv.fr, 14/12/2026 |
| Région Provence-Alpes-Côte d'Azur, « OpenStreetMap : itinéraires » | jeu republié par un tiers (OpenStreetMap est déjà repris à la source) | 14/12/2026 | titre data.gouv.fr, 14/12/2026 |
| 141 jeux `notspecified` trouvés par la recherche du 14/12/2026 | pas de licence écrite | 14/12/2026 | règle générale |

## 3. En attente d'un accord écrit

| Source | Ce qui est demandé | Depuis |
|---|---|---|
| Cinq portails Geotrek (départements et parcs ; la Haute-Loire a répondu, section 1) | autorisation écrite de réutilisation commerciale de leurs itinéraires | 28/11/2026 (demandes envoyées par Cyprien ; réponses suivies hors dépôt) |

Un accord n'est utilisable que s'il autorise par écrit l'usage commercial ET la rediffusion publique sous ODbL
(le catalogue est publié dans le dépôt public). Cyprien le range hors dépôt et ajoute ici « accord reçu le …
(preuve hors dépôt) » ; alors seulement l'import est permis, avec l'attribution que l'accord fixe.

## 4. Conditions de service des API utilisées (page, date)

| Service | Ce qu'il fournit | Conditions | Relues le |
|---|---|---|---|
| Overpass API (OpenStreetMap) | relations et tracés | page des conditions (wiki.openstreetmap.org) REFUSÉE par le réseau cloud le 14/12/2026 : aucun appel de données tant qu'elle n'est pas notée | — |
| Géoplateforme de l'IGN (`data.geopf.fr`, altimétrie) | altitudes | 5 requêtes par seconde par adresse (mesuré le 28/11/2026). Pages des conditions (geoservices.ign.fr, cartes.gouv.fr) REFUSÉES par le réseau cloud le 14/12/2026 ; l'API elle-même ne publie que sa version (2.11.0) : aucun appel de données tant qu'elles ne sont pas notées | — |
| geo.api.gouv.fr | commune, département et région d'un point | https://geo.api.gouv.fr/faq : « 10 requêtes par seconde et par IP pour l'API Découpage administratif » (texte servi par le script de la page FAQ, pas dans son HTML) | 14/12/2026 |
| data.gouv.fr (API) | recherche des jeux, fichiers `static.data.gouv.fr` | https://www.data.gouv.fr/fr/pages/legal/cgu/ : l'utilisateur peut « consulter les contenus mis à disposition sur la Plateforme et les télécharger à tout moment » ; aucune limite de débit écrite. Réseau instable le 14/12/2026 (connexions coupées une fois sur deux) : réessayer, jamais en parallèle | 14/12/2026 |

## 5. Autres données (hors catalogue de parcours)

Elles ne sont PAS des sources de parcours, et leur licence ne vaut pas précédent pour une source de parcours
(en particulier, la CC BY 4.0 de MET Norway ne dispense pas du visa de `@Trésorier`).

| Donnée | Licence | Usage | Décidé |
|---|---|---|---|
| MET Norway Locationforecast | CC BY 4.0 / NLOD | météo de l'application (attribution dans les mentions légales) | en session avec Cyprien, 28/11/2026 |
| geo.api.gouv.fr | à confirmer (section 4) | localisation des départs | 28/11/2026 |

## 6. Pistes à explorer (la plus prometteuse d'abord)

Rien n'est vérifié ici : chaque piste se lit à la source, sur le portail du PRODUCTEUR, avant tout import.

### Pistes trouvées le 14/12/2026 (recherche data.gouv.fr : 706 jeux, 400 sous licence acceptée et absents du catalogue)

Licence et organisation lues dans le JSON brut de l'API le 14/12/2026 ; « hôte » = où le fichier est servi
(un portail de collectivité est souvent refusé par le réseau cloud : voir le compte-rendu). Aucune n'est importée
tant que les conditions de la Géoplateforme ne sont pas notées (section 4).

| # | Jeu (organisation certifiée sauf mention) | Licence | Mise à jour | Hôte du fichier | Question avant import |
|---|---|---|---|---|---|
| 1 | CC du Frontonnais, sentiers de randonnées (10 circuits, Shapefile en Lambert CC43) | Licence Ouverte (`fr-lo`) | 05/2025 | static.data.gouv.fr (SHA-1 conforme, lu le 14/12/2026) | aucun champ de tiers dans la table ; le lecteur de `.prj` accepte-t-il le CC43 ? |
| 2 | Lunel Agglo, circuits VTT (9 boucles, GeoJSON WGS 84 + `Z_Licence.txt` Licence Ouverte 2.0) | Licence Ouverte 2.0 | 12/2026 | static.data.gouv.fr (SHA-1 conforme) | champ `producteur` = l'office de tourisme du Pays de Lunel, et les liens citent un label « Site VTT-FFC® » (marque de la Fédération française de cyclisme) : visa `@Trésorier` |
| 3 | Parc naturel régional du Vercors, itinéraires de randonnée (GeoPackage) | Licence Ouverte 2.0 | 03/2026 | static.data.gouv.fr | le jeu mêle PR, GR® et grandes traversées : trier les lignes de tiers champ par champ |
| 4 | Conseil départemental d'Eure-et-Loir : circuits pédestres (2020), VTT (2022), vélo (12/2026), « Beauce/Chartrain/Dunois/Perche à vélo » | Licence Ouverte 2.0 | voir colonne | data.eurelien.fr | données touristiques d'Eure-et-Loir Tourisme agrégées : provenance des tracés |
| 5 | Région Centre-Val de Loire, cyclotourisme – boucles cyclo | Licence Ouverte 2.0 | 12/2026 | data.centrevaldeloire.fr | — |
| 6 | Département du Loiret, boucles cyclotouristiques | Licence Ouverte 2.0 | 11/2024 | dcat-server.azurewebsites.net | l'hôte n'est pas le portail du Loiret : qui sert le fichier ? |
| 7 | Grand Besançon Métropole, 44 circuits de randonnée (GPX) | Licence Ouverte 2.0 | 09/2025 | datasets.grandbesancon.fr | PR / FFRandonnée dans les GPX ? |
| 8 | Grand Belfort, 12 circuits de randonnée pédestre | Licence Ouverte 2.0 | 04/2024 | sig.grandbelfort.fr | — |
| 9 | Saint-Nazaire Agglo (CARENE), circuits de randonnées | Licence Ouverte 2.0 | 10/2025 | data.saintnazaireagglo.fr | — |
| 10 | Mulhouse Alsace Agglomération, circuits de randonnées pédestres | Licence Ouverte 2.0 | 07/2026 | data.mulhouse-alsace.fr | Club vosgien / PR ? |
| 11 | Lannion-Trégor Communauté, randonnée pédestre et VTT | Licence Ouverte 2.0 | 07/2026 | datarmor.cotesdarmor.fr | lignes PDIPR (PR) à écarter |
| 12 | Département de la Seine-Maritime, PDESI pédestre (136 itinéraires) et vélo/VTT (21) | Licence Ouverte 2.0 | 10/2021 | opendata76.fr / arcgis.com | PR et GR® dans le PDESI ? |
| 13 | Département de l'Hérault, boucles cyclotouristiques | Licence Ouverte 2.0 | 12/2026 | herault-data.fr | — |
| 14 | Commune d'Anglet, « Chemins de la Forme » (parcours santé : course à pied) | Licence Ouverte 2.0 | 06/2026 | opendatasoft.com (portail du Pays basque) | le jeu a-t-il un tracé ? |
| 15 | Mairie de Cannes, parcours sportifs – vélo de route | Licence Ouverte 2.0 | 03/2022 | data.cannes.fr | — |
| 16 | Région Bourgogne-Franche-Comté, itinéraires de randonnée et VTT d'intérêt régional | Licence Ouverte 2.0 | 02/2021 | trouver.ternum-bfc.fr | GR® et PR dans le schéma régional ? |
| 17 | CC du Pays d'Orange en Provence, circuits pédestres ; vélotourisme | Licence Ouverte 2.0 | 03/2025 | datasud.fr | — |
| 18 | Département du Gard, référentiel 3V des boucles cyclables (≠ le PDIPR refusé) | Licence Ouverte 2.0 | 08/2025 | ckan.openig.org | — |
| 19 | Lorient Agglomération, chemins de randonnée | Licence Ouverte 2.0 | 06/2026 | carto.lorient-agglo.bzh | le jeu mêle PDIPR (PR), GR® et Equibreizh : refus en entier si les lignes ne se distinguent pas |
| 20 | PDIPR des départements (Saône-et-Loire, Haute-Garonne, Finistère, Meurthe-et-Moselle, Ain, Haute-Savoie, Savoie, Drôme, Gers, Doubs, Hauts-de-Seine, Calvados, Isère) | Licence Ouverte 2.0 | — | divers | règle PR stricte : seules des lignes non PR, non FFRandonnée ; rendement probablement faible |

1. **data.gouv.fr, départements restants** : PDIPR et PDESI des départements qui n'ont encore rien donné
   (recherche « PDIPR », « PDESI », « itinéraires de randonnée » + nom du département).
2. **Parcs nationaux** non encore repris (Vanoise, Mercantour, Pyrénées, Calanques, Forêts) : export avec licence ?
3. **Parcs naturels régionaux** hors Provence-Alpes-Côte d'Azur : même question.
4. **Véloroutes et voies vertes** (schéma national et schémas régionaux) : licence du producteur à lire.
5. **Parcours sportifs urbains et « parcours santé »** des villes (portails des métropoles).
6. **OpenStreetMap** : relations `route=running` et `route=fitness_trail`, et l'écart OSM du 28/11/2026
   (`scripts/parcours-ecart-osm.ts`).
7. **ONF** (forêts domaniales) : licence de ses données ouvertes à lire.
8. **Offices de tourisme** qui publient leurs circuits sous Licence Ouverte sur data.gouv.fr (pas leur site).
