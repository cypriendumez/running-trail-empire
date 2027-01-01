# Registre des sources du calendrier des courses (@Dossard)

*Ouvert le 29/11/2026 ; complété le 30/11/2026 (dix sites proposés par Cyprien, pièces dans `sources-courses/sites-proposes-30-11/`). Verdict de `@Trésorier` du 29/11/2026 sur dossier de preuves (pages, en-têtes HTTP,
SHA-256, CGU, robots.txt), gardé HORS dépôt dans `~/Desktop/Pacevo/preuves/courses-nuit/sources-courses/`.
Une source vue et refusée ne se réexamine pas sans changement de sa page. Dépôt public : aucune donnée
personnelle ici.*

Colonnes : 1 = importer et rafraîchir chaque semaine ; 2 = garder ce qui est en base ; 3 = s'en servir pour
vérifier seulement.

## 1. Acceptées (sous conditions)

| Source | Licence (page lue le 29/11/2026) | 1 | 2 | 3 | Conditions |
|---|---|---|---|---|---|
| DATAtourisme, `datatourisme-fma.csv` (data.gouv.fr, mis à jour chaque jour, 118 020 événements, ~300 à 450 courses à venir) | Licence Ouverte (CGU v2.0, art. 63 et 65) | oui, sous conditions | oui, après rattrapage de la mention | oui | Sur chaque fiche : « <Créateur de la donnée>, via DATAtourisme, mise à jour le <date>, Licence Ouverte (Etalab) », y compris quand seule la DATE vient de DATAtourisme ; faits seulement (ni description ni photo) ; une ligne dans les mentions légales. **Pas encore fait** : voir « Décisions et travaux en attente ». |
| Sites des organisateurs, pour LEUR course | faits non protégés ; producteur = l'organisateur (CJCE 9/11/2004) | oui, sous conditions | oui | oui | Faits seulement ; `PacevoBot`, `robots.txt`, `SITES_EXCLUS` ; jamais une page hébergée par une plateforme d'inscription ou un chronométreur ; garder l'URL lue et la date de lecture. Avis d'avocat à obtenir. |
| Hérault Tourisme, fêtes et manifestations (~71 réponses, bruitées) | Licence Ouverte 2.0 | oui, sous conditions | — | oui | « Hérault Tourisme / Offices de Tourisme de l'Hérault » et la date sur la fiche ; tri à la main ligne à ligne, puis dédoublonnage avec DATAtourisme. Adaptateur à écrire. |
| Nantes Métropole, agenda | Licence Ouverte 2.0 | oui, sous conditions | — | oui | « Nantes Métropole » et la date sur la fiche ; très bruité. Adaptateur à écrire. |
| Bordeaux Métropole, agenda (alimenté par OpenAgenda) | Licence Ouverte 1.0 | oui, sous conditions | — | oui | Citer Bordeaux Métropole ET l'agenda d'origine, plus la date. Adaptateur à écrire. |
| Chronométrage.com (DAG System), pages `/events` et `/events/<slug>` (JSON `__NEXT_DATA__` servi à leur page ; pas de robots.txt, pas de flux public ; 20 événements les plus proches seulement) | Accord écrit du 14/12/2026 (preuve hors dépôt) | oui, chaque jour (`chronometrage.yml`) | oui | oui | Mention « Source : Chronométrage.com » avec lien sur chaque fiche ; bouton d'inscription vers leur page ; nom, date, ville, distances seulement (ni prix, ni textes, ni photos) ; retrait sur simple e-mail : `CHRONOMETRAGE_EXCLUES` (`src/lib/races/chronometrageLien.ts`), effet immédiat à l'affichage, lignes retirées à la synchro suivante. Leur API (identifiants d'application dans leur page) n'est PAS utilisée : demander un flux pour couvrir tout le calendrier. |
| NextRun (chronométreur breton), plan du site `sitemap.xml` (~143 événements, `lastmod`) et pages `/events/<slug>` (JSON-LD schema.org `SportsEvent` seulement ; robots.txt : tout permis, relu le 18/12/2026) | Accord écrit du 17/12/2026 (courriel de Maxime Poligné, gérant ; preuve hors dépôt) | oui, chaque jour (`nextrun.yml`) | oui | oui | Mention « Source : NextRun » avec lien vers leur site sur chaque fiche ; bouton d'inscription vers leur page d'événement ; nom, date, ville, distances seulement (ni tarifs, ni textes, ni photos) ; distance lue dans la phrase générée de chaque épreuve, disciplines de course à pied seulement (`DISCIPLINES_COURSE`, `src/lib/races/nextrun.ts`) ; retrait sur simple courriel : `NEXTRUN_EXCLUES` (`src/lib/races/nextrunLien.ts`). La réponse de leur API embarquée dans la page (`/api/events/…`, avec l'adresse de l'organisateur) n'est PAS lue. Mémoire des examens : migration 060 (à exécuter). |
| Wikidata | CC0 | inutile (aucune date future) | oui | oui | Verser au dossier une copie datée de la page Wikidata:Licensing. 93 courses françaises, 44 avec site officiel. |
| Ville d'Antibes, « Manifestations sportives à Antibes Juan-les-Pins » (data.gouv.fr, jeu `63872f28a3c9175973e743a5`, mis à jour le 28/07/2026, annuel) | Licence Ouverte (mention « Source : Ville d'Antibes, disponible sur data.gouv.fr ») | non (dernière date : 19/12/2025, aucune distance) | — | oui | Lu le 14/12/2026 (CSV, SHA-256 au dossier hors dépôt). Historique des manifestations dans les équipements de la ville : utile pour confirmer qu'une course antiboise existe, rien à importer. |
| API Géo (geo.api.gouv.fr) et Géoplateforme IGN (data.geopf.fr) | Licence Ouverte | — | — | oui | Référentiel des communes et lieux-dits pour les épingles (audit du 29/11/2026). |

## 1 bis. Annuaire de Cyprien (PDF « 10 km », ~75 sites), vérifié le 30/11/2026

Pièces et synthèse hors dépôt : `sources-courses/annuaire-30-11/` (lots 1 à 4). Liste d'envoi de la demande d'accord :
`~/Desktop/Pacevo/partenariats/`.
- **SasDépart (sasdepart.fr)** : CC BY 4.0, mais seulement dates de course, état et dates d'ouverture des inscriptions,
  mode d'attribution, liens organisateur et billetterie ; nom, lieu, distances, D+, prix relevés MAIS hors licence ;
  une partie vient d'un annuaire fédéral. Visa `@Trésorier` du 30/11/2026 : ACCEPTÉ SOUS CONDITIONS (C0 à C8) ;
  **aucun import avant la réponse écrite de l'éditeur** (e-mail envoyé par Cyprien), liste blanche figée par un test,
  nom et lieu pris chez l'organisateur, mention par fiche, veille de la licence.
- **HelloAsso** : programme partenaire API (accord à négocier, logo obligatoire) ; pas de licence.
- **Accord écrit nécessaire** (licence absente ou interdiction écrite) : Kourse, RunningMap, Calendrier du Sportif,
  RaceUp, World's Marathons, FollowMySport, Adeorun, Dossario, Active.com, Sports'N Connect, Ledossard, Sport-Up,
  On s'inscrit, Engage-Sports, Ok-Time, Chrono-Start, Chronoteam, Sportinnovation,
  Chrono Consult, Timing Zone, Normandie Course à Pied, Breizh Chrono (+ Klikego), Espace Compétition, Chronopale,
  L-Chrono, Logicourse, KMS, Sportips, Pyrénées Chrono, RunChrono, Chrono33, PB Organisation, Sport PRO Réunion,
  ligues et comités FFA, Ligue des Pays de la Loire.
  (Accord écrit reçu depuis : Sas Depart, Ikinoa, Top Chrono, TickRace, Chronométrage.com, NextRun.)
- **Hors sujet ou illisibles** : BPMoov, Genialp, Yanoo, ChronoCompétition, topchrono.biz ; GoTiming et Oxybol (défi
  anti-robot, non contourné).

## 2. Pistes (à faire viser, question précise)

| Source | Question |
|---|---|
| OpenAgenda, jeu public sur public.opendatasoft.com | Aucune pièce brute ne prouve la licence du jeu, son volume ni ses champs ; il faut un champ « agenda d'origine » par événement pour citer le concédant. Passer plutôt par les rééditions municipales (Bordeaux, Orléans). |
| Paris « Que faire à Paris », Pays de la Loire e-SPRIT | ODbL : un import régulier ferait de `races` une base dérivée à publier entière sous ODbL, impossible tant que la table mêle des lignes finishers et jogging-plus. À revoir après la sortie de ces lignes et l'avis d'un avocat. Consultation ponctuelle à la main seulement. |
| Formulaire « Ajouter ma course » (organisateurs) | Voie de découverte propre : l'organisateur concède la réutilisation de ses données. Texte de CGU à écrire, GO de Cyprien. |
| Localrun.fr, « Courses et évènements sportifs à venir en France » (data.gouv.fr, jeu `6b11c838d5a7449889c99ffc`, organisation « Localrun » non certifiée, créé le 03/12/2026, régénéré chaque jour ; fichier `https://localrun.fr/donnees/courses-a-venir.json`) — vu le 14/12/2026 | Licence Ouverte 2.0 affichée sur data.gouv.fr (nom, dates, commune, coordonnées, distances, lien ; « Source à citer : Localrun.fr »). **Avant tout visa** : (1) d'où viennent les données de Localrun ? Un concédant ne peut licencier que ce qu'il a le droit de diffuser : si son calendrier est compilé depuis des plateformes refusées (section 3) ou depuis les bases de la FFA, la licence ne couvre rien (CPI L342-1) ; lire ses mentions légales et CGU ; (2) qui édite (structure, SIREN) ? (3) dossier de preuves : `localrun.fr` est REFUSÉ par le réseau de la routine cloud (14/12/2026), ni le fichier ni les mentions légales n'ont pu être lus. À faire en session sur le Mac, ou après ouverture du domaine. |
| Recueils des actes administratifs des préfectures | Réutilisation en principe libre (CRPA L.321-1) mais données personnelles (L.322-2) ; aucun jeu ouvert de déclarations. |

## 3. Refusées (toute ligne ajoutée ici s'ajoute aussi à `SITES_EXCLUS`, `src/lib/races/robot.ts` : sinon les robots continuent de lire le site)

| Source | Clause ou raison (lue le 29/11/2026) |
|---|---|
| finishers.com | CGU en vigueur depuis le 27/10/2026 : art. 13.2 (droit du producteur sur le calendrier, dates, lieux, distances, dénivelés), 13.3 (opposition à la fouille de données), 13.4 (« sauf accord écrit préalable » : robots, collecte manuelle systématique, constitution d'un calendrier interdits), 13.5 (blocage et journaux de preuve). Permis : un lien simple vers une fiche (13.1). |
| running.life (ex-jogging-plus.com) | Base d'un agrégateur, aucune licence écrite ; jogging-plus redirige vers running.life, souvent vers la page d'accueil du calendrier. |
| Klikego, Njuko, Protiming, ATS-Sport, Le-Sportif (lien interdit aussi), UTMB, Chronopuces, Yaka-Chrono, Timepulse, i-Run, Betrail, Jogging International, Trail Endurance Mag, FSGT | Conditions qui interdisent la reprise ou les robots (clauses citées dans le dossier de preuves). |
| Kikourou, courseapied.net, 3wsport, RunTrail, Sporkrono, UFOLEP | Aucune licence écrite. |
| Bases de la FFA (bases.athle.fr, calendrier) | `robots.txt` : `Disallow: /` ; aucun export ni API ouverts. |
| ahotu, itra.run, ipitos, L'Équipe | Accès refusé au robot (403, 429) : non examinables, donc non utilisables. |
| Miles Republic (fr.milesrepublic.com) | Revu le 30/11/2026 : accès refusé au robot le 29/11 (403) ; `robots.txt` bloque `ClaudeBot`, `GPTBot`, `CCBot`… (`Disallow: /`), `/catalog-export.json` et ses propres pages de conditions pour tous. Non examinable, donc non utilisable. |
| Time To (timeto.com, A.S.O.) | CGU du 10/11/2026, art. 4.20 : robots et extraction interdits « sans notre consentement écrit préalable » (seuls les moteurs de recherche publics sont autorisés) ; art. 4.19 : même un lien vers le site demande une autorisation écrite. Plateforme d'inscription. |
| Preparun (preparun.com) | Concurrent (plans d'entraînement). Une « API publique de recherche » existe (`/api/search`, décrite dans `llms.txt` pour les assistants), mais les mentions légales interdisent toute « exploitation, partielle ou totale […] sans autorisation préalable écrite » et aucune licence n'accompagne l'API. 1 194 courses (France, Espagne, Italie, Allemagne) : moins que le catalogue. Lue le 30/11/2026, non appelée. |
| RunRun (runrun.fr) | Concurrent (plans d'entraînement). CGU art. 6 : toute reproduction ou publication de tout ou partie des éléments du site « interdite, sauf autorisation écrite préalable ». Aucune licence des données. |
| Campus Coach, Red Bull, Casa del Travel | Articles de rédaction (droit d'auteur), pas des bases : une sélection de grandes courses déjà au catalogue. Rien à importer. |

## 4. Décisions et travaux en attente (au 29/11/2026)

*Relu le 14/12/2026 d'après le code de `main` et le journal de la tâche du 08/12 (ce qui suit n'est vérifié que là) :
point 1 — finishers.com est dans `SITES_EXCLUS` (`src/lib/races/robot.ts`), la collecte du mardi ne lit plus rien ;
point 3 — les lignes finishers et jogging-plus sont mises de côté (commit cc3072f, migration 047 `races_reserve` ;
catalogue audité : 5 057 lignes le 08/12) ; point 4 — l'étape `datatourisme-attribution` tourne (162 mentions écrites
le 08/12) ; point 6 — le-sportif.com est dans `SITES_EXCLUS`. Les autres points : état non vérifiable depuis le cloud.*

1. **BLOQUANT, avant le mardi 01/12/2026 à 1 h 15** : Cyprien redécide sur finishers.com au vu des CGU du
   27/10/2026. PR prête sur la branche `claude/finishers-arret` (finishers.com et running.life remis dans
   `SITES_EXCLUS`, test réécrit), non poussée.
2. **BLOQUANT** : demande d'accord écrit à finishers, message à mettre à jour avec les art. 13.2 à 13.5.
3. **BLOQUANT, avant le premier euro** : plan de sortie pour les lignes finishers (11 763) et jogging-plus
   (2 469, au 29/11/2026 après le ménage) : accord écrit, purge, ou rapport de chaque ligne au site de l'organisateur (avis d'avocat).
4. **BLOQUANT** : attribution DATAtourisme complète (deux colonnes, rattrapage, mention par fiche, mentions
   légales, test).
5. **IMPORTANT** : réécrire `src/app/robot/textes.ts` pour qu'il décrive ce que les robots font vraiment.
6. **IMPORTANT (visa @Oracle du 29/11)** : contradiction à trancher par `@Trésorier` puis Cyprien : le-sportif.com
   est refusé ci-dessus (ses conditions refusent la reprise), mais la tâche `races-types.yml` le lit deux fois par
   jour pour corriger des types et ajouter des formats.
7. **SQL à donner à Cyprien** : `alter table public.races alter column elevation_gain_m drop default;` (la colonne
   vaut 0 par défaut depuis la migration 001 : tout écrivain qui l'oublie fabrique un « 0 m »).
