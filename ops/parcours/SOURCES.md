# Registre des sources de parcours (tenu par @Cartographe, n°82)

*Méthode : `ops/parcours/README.md`. Dépôt PUBLIC : aucun nom ni adresse de personne, aucun échange privé
(les demandes d'autorisation et leurs réponses vivent hors dépôt, dans `~/Desktop/Pacevo/partenariats/`).*

Une ligne par jeu de données VU, qu'il soit accepté, refusé ou en attente : la semaine suivante ne refait pas
le travail. « Vérifié le » = la dernière fois que la licence a été relue SUR LA PAGE DU PRODUCTEUR.

## 1. Acceptées

La liste complète des jeux importés, avec leur licence et la page où elle est écrite, est
**`data/LICENCE.md`** (source unique, citée par les mentions légales de l'application). Ce tableau ne la
recopie pas : il garde la date de dernière vérification, pour la rotation de l'étape 2 de la méthode.

| Famille | Licence | Ce qui en vient | Vérifié le |
|---|---|---|---|
| OpenStreetMap (relations `route=hiking/foot/running/bicycle/mtb`, hors GR®) | ODbL 1.0 | la majorité du catalogue | 28/11/2026 |
| IGN, BD TOPO® (classe `itineraire_autre`) | Licence Ouverte 2.0 | ≈ 17 700 itinéraires (import du 27/11/2026) | 28/11/2026 |
| IGN, RGE ALTI® (service d'altimétrie de la Géoplateforme) | Licence Ouverte 2.0 | toutes les altitudes et tous les dénivelés | 28/11/2026 |
| Métropole Rouen Normandie, parcours de randonnée | Licence Ouverte 2.0 | 42 parcours | 28/11/2026 |
| Jeux ouverts des collectivités, parcs et départements (≈ 80 jeux, liste dans `data/LICENCE.md`) | Licence Ouverte 1.0/2.0 ou ODbL 1.0 | lots des 28/11/2026 (session « nouvelles sources ») | 28/11/2026 |
| geo.api.gouv.fr (commune, département et région du départ) | Licence Ouverte 2.0 | la localisation de chaque départ | 28/11/2026 |
| MET Norway Locationforecast (météo, pas des parcours) | CC BY 4.0 / NLOD | les prévisions de l'application | 28/11/2026 |

## 2. Refusées

| Source | Raison | Décidé le |
|---|---|---|
| FFRandonnée et ses comités (GR®, GRP®, PR®, itinéraires dont elle est opératrice) | marques déposées ; aucune licence de réutilisation commerciale | 28/11/2026 |
| Gard (PDIPR) et Grand Pic Saint-Loup | itinéraires PR® de la FFRandonnée dans le jeu | 28/11/2026 |
| Visorando, AllTrails, Komoot, Wikiloc, OpenRunner, Cirkwi | plateformes privées : aucune licence de réutilisation ; collecte par aspiration exclue | 28/11/2026 |
| Strava (segments, itinéraires, cartes de chaleur) | conditions de l'API (usage IA interdit, voir `ops/greffier/API-MONTRES.md`) ; aucune rediffusion | 28/11/2026 |
| Apidae | conditions propres à chaque membre, pas de licence ouverte générale | 28/11/2026 |
| API Geotrek des portails de randonnée (sans accord écrit) | une API publique n'est pas une licence ; seul l'export publié par le producteur sur data.gouv.fr avec sa licence est repris | 28/11/2026 |
| open-meteo, offre gratuite (altitude et météo) | conditions : usage non commercial seulement ; altitude de surface (cimes des arbres), fausse pour un dénivelé | 28/11/2026 |
| Jeux republiés par un tiers après une demande CADA | le républicateur n'est pas le producteur : la licence ne fait pas foi | 28/11/2026 |
| Jeux sans licence écrite (`notspecified`) | doute = refus | 28/11/2026 |
| Itinéraires équestres, alpinisme, ski, raquettes, moto, réseaux « points-nœuds » | hors des sports de Pacevo, ou pas des parcours | 28/11/2026 |

## 3. En attente d'un accord écrit

| Source | Ce qui est demandé | Depuis |
|---|---|---|
| Six portails Geotrek (départements et parcs) | autorisation écrite de réutilisation commerciale de leurs itinéraires | 28/11/2026 (demandes envoyées par Cyprien ; réponses suivies hors dépôt) |

Un accord écrit arrivé = Cyprien le range hors dépôt et ajoute ici « accord reçu le … (preuve hors dépôt) » ;
alors seulement l'import est permis, avec la licence et l'attribution que l'accord fixe.

## 4. Pistes à explorer (la plus prometteuse d'abord)

Rien n'est vérifié ici : chaque piste se lit à la source avant tout import.

1. **data.gouv.fr, départements restants** : PDIPR et PDESI des départements qui n'ont encore rien donné
   (recherche « PDIPR », « PDESI », « itinéraires de randonnée » + nom du département).
2. **Parcs nationaux** non encore repris (Vanoise, Mercantour, Pyrénées, Calanques, Forêts) : export sur
   data.gouv.fr avec licence ?
3. **Parcs naturels régionaux** hors Provence-Alpes-Côte d'Azur : même question.
4. **Véloroutes et voies vertes** (schéma national et schémas régionaux) : licence du producteur à lire ;
   utile au vélo, peu au running.
5. **Parcours sportifs urbains et « parcours santé »** des villes (portails Opendatasoft des métropoles).
6. **OpenStreetMap** : relations `route=running` et `route=fitness_trail`, et l'écart OSM du 28/11/2026
   (`scripts/parcours-ecart-osm.ts`).
7. **ONF** (forêts domaniales) : licence de ses données ouvertes à lire.
8. **Offices de tourisme** qui publient leurs circuits en Licence Ouverte sur data.gouv.fr (pas leur site).
