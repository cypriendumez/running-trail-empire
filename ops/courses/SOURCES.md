# Registre des sources du calendrier des courses (@Dossard)

*Ouvert le 29/11/2026. Verdict de `@Trésorier` du 29/11/2026 sur dossier de preuves (pages, en-têtes HTTP,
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
| Wikidata | CC0 | inutile (aucune date future) | oui | oui | Verser au dossier une copie datée de la page Wikidata:Licensing. 93 courses françaises, 44 avec site officiel. |
| API Géo (geo.api.gouv.fr) et Géoplateforme IGN (data.geopf.fr) | Licence Ouverte | — | — | oui | Référentiel des communes et lieux-dits pour les épingles (audit du 29/11/2026). |

## 2. Pistes (à faire viser, question précise)

| Source | Question |
|---|---|
| OpenAgenda, jeu public sur public.opendatasoft.com | Aucune pièce brute ne prouve la licence du jeu, son volume ni ses champs ; il faut un champ « agenda d'origine » par événement pour citer le concédant. Passer plutôt par les rééditions municipales (Bordeaux, Orléans). |
| Paris « Que faire à Paris », Pays de la Loire e-SPRIT | ODbL : un import régulier ferait de `races` une base dérivée à publier entière sous ODbL, impossible tant que la table mêle des lignes finishers et jogging-plus. À revoir après la sortie de ces lignes et l'avis d'un avocat. Consultation ponctuelle à la main seulement. |
| Formulaire « Ajouter ma course » (organisateurs) | Voie de découverte propre : l'organisateur concède la réutilisation de ses données. Texte de CGU à écrire, GO de Cyprien. |
| Recueils des actes administratifs des préfectures | Réutilisation en principe libre (CRPA L.321-1) mais données personnelles (L.322-2) ; aucun jeu ouvert de déclarations. |

## 3. Refusées

| Source | Clause ou raison (lue le 29/11/2026) |
|---|---|
| finishers.com | CGU en vigueur depuis le 27/10/2026 : art. 13.2 (droit du producteur sur le calendrier, dates, lieux, distances, dénivelés), 13.3 (opposition à la fouille de données), 13.4 (« sauf accord écrit préalable » : robots, collecte manuelle systématique, constitution d'un calendrier interdits), 13.5 (blocage et journaux de preuve). Permis : un lien simple vers une fiche (13.1). |
| running.life (ex-jogging-plus.com) | Base d'un agrégateur, aucune licence écrite ; jogging-plus redirige vers running.life, souvent vers la page d'accueil du calendrier. |
| Klikego, Njuko, Protiming, ATS-Sport, Le-Sportif, UTMB, Chronopuces, Yaka-Chrono, Timepulse, i-Run, Betrail, Jogging International, Trail Endurance Mag, FSGT | Conditions qui interdisent la reprise ou les robots (clauses citées dans le dossier de preuves). |
| Kikourou, courseapied.net, 3wsport, RunTrail, Sporkrono, UFOLEP | Aucune licence écrite. |
| Bases de la FFA (bases.athle.fr, calendrier) | `robots.txt` : `Disallow: /` ; aucun export ni API ouverts. |
| ahotu, itra.run, Miles Republic, ipitos, L'Équipe | Accès refusé au robot (403, 429) : non examinables, donc non utilisables. |

## 4. Décisions et travaux en attente (au 29/11/2026)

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
