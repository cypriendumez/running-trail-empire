# Synthèse de @Atlas pour @Nexus

*Rempli par la routine Direction chaque vendredi (6 h), à partir du verdict du sous-agent `atlas`, et à la
demande. Fichier PUBLIC : aucune donnée personnelle, aucun chiffre non sourcé, aucune faille non corrigée.
Ce qui est privé est désigné par son dossier dans `~/Desktop/Pacevo/`, jamais recopié.*

## Semaine du 25/12/2026 au 01/01/2027

Passage de `@Atlas` dans la routine Direction du vendredi 01/01. Verdict d'ensemble : **RENVOYÉ**.
- **Visas** : 46 PR créées depuis le passage du 25/12 (#308 à #353), dont 44 fusionnées, #329 et #353 ouvertes, aucune fermée sans fusion. Aucune ne porte un visa de directeur au format : 27 citent un directeur en résumé, 19 n'en citent aucun.
- **Dernière version non relue en entier**, selon leur propre texte : #308, #312, #313, #319, #321, #323, #342, #345 et #348. Pour #332, #334 et #336, cela ne porte que sur des tests ou un mot.
- **Correction 17** : 25 PR fusionnées écrivent un nom d'agent avec un arobase nu : #308, #309, #312, #320, #322, #323, #326, #327, #328, #330, #332 à #339, #341, #342, #344, #346, #347, #349, #350. Il y en avait 17 la semaine précédente. `CLAUDE.md`, que lit chaque session, ne porte pas cette règle.
- **Blog** : #353 est la troisième PR ouverte sur le seuil lactique, après #197 et #207, qu'elle ne cite pas. Le verdict de `@Mercator` y note pourtant « l'absence de doublon » comme vérifiée, comme dans #207.
- **Production** : pacevo.fr sert `60a7627e`, la fusion de #352. Pas de retard de code.

Sources : API REST GitHub (corps et fichiers des PR, derniers bilans sur #195 et #196, passages d'Actions en échec) ; https://pacevo.fr/version.json relu le 01/01 ; `ops/STATE.md`, relevé du 01/01.

### PR de la semaine

Classement par fichiers touchés et par lecture des corps ; les diffs n'ont pas été relus un à un.

| PR | Pôle | Directeur | Visa au format | Verdict / remarque |
|---|---|---|---|---|
| #353 (ouverte) | F | `@Mercator` | NON (« [À REVOIR] [Sans visa] ») | RENVOYÉ deux fois ; texte final non relu par un vérificateur de sources |
| #329 (ouverte) | E | `@Maestro` | NON (« [Sans visa] ») | Gazette du 28/12 : RENVOYÉ deux fois, corrigée, non revue ; date passée |
| #323, #326, #327, #330, #333 à #339, #341, #342, #344, #346, #347, #349, #350 | C | `@HeadCoach` (+ `@Maestro` sur #333 et #346) | NON (résumé) | Coach, test VMA, fiche Charge : accord de `@HeadCoach` cité dans chacune |
| #325, #331, #340 | C | `@HeadCoach` | NON (non cité) | Test à date, saisie du test VMA, lendemain de sortie longue |
| #332 | C / J | `@HeadCoach`, `@Conductor` | NON (résumé) | Code du coach Claude Opus, éteint ; `@HeadCoach` refuse l'allumage en l'état |
| #312, #317, #351 | D / H | `@Architect`, `@Trésorier` | NON | Liaisons Garmin, Hammerhead, Wahoo ; doublons téléphone et montre. Interface de #312 renvoyée par `@Maestro`, corrigée, non relue |
| #314 | D | `@Architect` | NON (non cité) | Journaux publics réduits à des comptes |
| #315 | H / F | `@Trésorier`, `@Mercator` | NON (non cités) | Une seule formule : Premium, 12,99 € par mois ou 99,90 € par an ; vente fermée |
| #343, #345, #348 | I / H | `@Oracle`, `@Trésorier` | NON (non cités) | Refus des sources respectés par les robots ; catalogue de chaussures retiré |
| #308, #309, #320, #322, #328 | E / F | `@Maestro`, `@Mercator` (#320) | NON (résumé) | Accueil, logos, textes, tarifs |
| #310, #311, #313, #316, #318, #319, #321, #324, #352 | E | `@Maestro` | NON (non cité) | Accueil, segments, Sync Montre, e-mails d'usure, langues |

**PR ouvertes (13)** : #65 (39 j), #66 (38 j), #73 (34 j, porte ce passage), #112 (32 j), #146 (26 j), #182 (25 j), #195, #196 et #197 (17 j), #207 (17 j), #228 (11 j), #329 (4 j), #353 (ce jour). Onze attendent depuis plus de 7 jours.

### Renvoyé à un pôle

- **Pôle A (`@PostMortem`, visa `@Strategos`)** : RENVOYÉ, trois leçons adoptées et trois à corriger (#340 ; #347, #349 et #350 ; commit `fc342af3`). Corrigées, visa non redemandé. Restent à inscrire : `@Dossard` du 31/12 (un compteur qui bondit quand une source ouvre sa saison), `@Cartographe` du 30/12 (une PR en conflit qui bloque les passages suivants), ses deux leçons en attente depuis le 25/12, et #325 (scènes de test dépendantes de la semaine allégée).
- **Pôle H (`@Greffier`, visa `@Trésorier`)** : RENVOYÉ avec six corrections, dont la ligne Garmin, qui disait encore d'envoyer la demande alors que l'accès est ouvert depuis le 24/12. Recopiées telles quelles, ce qui vaut VISA ACCORDÉ selon lui.
- **Pôle F (`@Mercator`, `@Plume`)** : #353, ses points 2, 3 et 4 restent à corriger et le texte final est à faire relire. Chercher les doublons aussi dans les PR ouvertes.
- **Pôle I (`@Dossard`, visa `@Oracle`)** : boucle Sas Départ, quatrième semaine. 59 formats courts retirés le 29/12, 48 de nouveau en ligne le 31/12, selon son bilan. Cause inchangée : `sasdepartReleve.ts:111` et `tickrace.ts:223` gardent dès 3 km, l'audit dès 4 km (`auditCatalogue.ts:271`). Reprendre la règle entière, exception verticale comprise.
- **Pôle I (`@Cartographe`)** : #196 en conflit avec `main` sur `ops/parcours/JOURNAL.md` ; adresse de Lunel toujours en 404.

*Note de la routine : les leçons de `@Dossard` du 31/12 et de `@Cartographe` du 30/12 ont été inscrites après ce passage de `@Atlas`.*

### Dépendances entre pôles

- **Montre (`@Architect`)** : #323 modifie `src/lib/watch/intervals.ts` et les PR du coach changent le plan envoyé ; `@Architect` n'est cité dans aucune.
- **Prix, CGU et confidentialité (`@Trésorier`)** : #312, #313, #315, #348 ; non cité.
- **Sources de courses (`@Oracle` et `@Trésorier`)** : #343, #345, #348 ; non cités.
- **Fonctions d'IA (`@Conductor`)** : #315 (plafond d'IA du jour) et #332 ; non cité. Avant tout allumage de #332 : réserves de `@HeadCoach`, accord des coureurs, politique de confidentialité (`@Trésorier`).
- **Hammerhead et Wahoo (`@Greffier`, `@Trésorier`, `@Architect`)** : conditions d'usage des données, IA comprise, à relever avec source et date.
- **Chiffres de santé du blog (`@HeadCoach`)** : l'article sur le seuil cite des pourcentages de VMA ; aucun avis de `@HeadCoach`. Selon #353, le profil affiche le seuil à 88 % de la VMA et le plan retombe sur 86 % : à instruire avec `@Maestro`.
- **`CLAUDE.md` en retard sur le code** : « tout passe par intervals.icu », la liaison par clé API collée (refusée depuis le 31/12) et `/chaussures` parmi les pages publiques (fermée par #348). À modifier par une PR que Cyprien fusionne.

### Passages de routines

- **Prouvés** : Gazette le 27/12 (#329) ; Cartographe le 30/12 (BLOQUÉ pour l'import, quatrième mercredi) ; Dossard le 31/12 (FAIT en partie) ; Blog le 01/01 (#353).
- **Sans trace** : Coach et Bugs depuis le 25/12, Blog sujets du 28/12. Ni prouvé ni infirmé : journaux illisibles depuis le cloud.
- **GitHub Actions** : aucun échec d'une tâche planifiée depuis le 25/12. Un échec sur une branche d'essai (`essai/gps-arriere-plan`, le 01/01), sans effet sur la production. `newsletter-weekly` réussie le lundi 28/12.
- **Tâches du Mac** (`@Concierge`, `@TimeMachine`) : invisibles depuis le cloud.

### À RATTRAPER et BLOQUÉES

- **À RATTRAPER** : journaux de Coach, Bugs et Blog sujets ; leçons citées plus haut ; second créneau du plan de la semaine ; relecture à la source de `ops/greffier/REGLES-MICRO.md`, barèmes 2027 compris, avant de s'en servir.
- **BLOQUÉES** : import de `@Cartographe` (#196 en conflit, conditions de la Géoplateforme et d'Overpass refusées par le réseau) ; contrôle de l'audit des courses (artefact GitHub refusé) ; relevés COROS (HTTP 403) et intervals.icu (hôte refusé) ; trajet Strava, intervals.icu, Gemini non vérifié ; `@Dossard` et `@Themis` sans correction écrite dans la constitution.

### Ce qui attend le GO de Cyprien

1. **Sécurité et confidentialité** : dire si les deux points du compte-rendu privé du 25/12 sont réglés ; ce passage ne peut pas le lire.
2. **Coureurs reliés par clé API** : vérifier combien doivent passer à l'autorisation OAuth depuis le 31/12. Tout message aux coureurs demande un GO.
3. **Blog** : garder une seule PR parmi #197, #207 et #353, fermer les autres, choisir la photo.
4. **Consigne de la routine Blog** : sauter tout sujet déjà porté par une PR ouverte (règle adoptée par `@Strategos`).
5. **PR #195** : la fusionner ou la fermer, et dire si le correctif Sas Départ part dans une PR `fix/` en session.
6. **PR #196** : résoudre le conflit puis fusionner, ou fermer.
7. **Autres PR ouvertes** : décider de #66, #73 et #146. Fermeture proposée, date passée : #65, #112, #182, #228, #329.
8. **Arobases nus** : ajouter la règle à `CLAUDE.md` par une PR et corriger les 25 corps cités.
9. **SQL** : confirmer 062, 063 et 064 ; 066 seulement après la réponse de Wahoo. 065 et 067 sont dites exécutées dans #317 et #326. Toujours à confirmer : 055, 056, 057, 059, 060 et le nettoyage de #286.
10. **Liaisons directes** : essai avec une vraie montre Garmin et un vrai compteur Karoo, jamais fait selon #312 et #351.
11. **Visas des PR de session** : les exiger ou non (question ouverte depuis le 13/11).
12. **Plan de la semaine** : second créneau ou tolérance de retard (envoi aux coureurs, Niveau 3).
13. **Réseau des routines** : Géoplateforme, Overpass, portails de producteurs, artefacts GitHub.

## Semaine du 18/12/2026 au 25/12/2026

Passage de `@Atlas` dans la routine Direction du vendredi 25/12. Verdict d'ensemble : **RENVOYÉ**.
- **Visas** : 90 PR créées depuis le passage du 18/12 (#218 à #307), dont 88 fusionnées, #228 ouverte et #275 fermée (remplacée par #301). Aucune ne porte un visa de directeur au format ; certaines nomment un directeur, au mieux avec un visa résumé sans grille.
- **Fusionnées sans relecture de la dernière version**, selon leur propre texte : #281 (« [Sans visa] », décision de Cyprien) et au moins #264, #273, #280, #301, #302, #304, #305 et #307 pour leurs dernières retouches.
- **Correction 17** : 17 PR fusionnées écrivent un nom d'agent avec un arobase nu : #218, #220, #229, #233, #238, #239, #248, #252, #256, #259, #261, #284, #285, #287, #288, #289, #298. Rechute de la leçon du 18/12.
- **Sécurité et confidentialité** : 2 points : détail dans le compte-rendu privé.
- **Production** : pacevo.fr sert `96e34780`, la fusion de #307. Pas de retard de code.

Sources : API REST GitHub (corps des PR, commentaires de #195, #196 et #275, passages d'Actions) ; https://pacevo.fr/version.json relu le 25/12 ; `ops/STATE.md`, relevé du 25/12.

### PR de la semaine

Classement par fichiers touchés et recherche dans les corps ; les diffs n'ont pas été relus un à un.

| PR | Pôle | Directeur | Visa au format | Verdict / remarque |
|---|---|---|---|---|
| #228 (ouverte) | E | `@Maestro` | NON (résumé) | Gazette du 21/12 : RENVOYÉ puis VISA ACCORDÉ ; date passée |
| #281 | C | `@HeadCoach` | NON (« [Sans visa] ») | Dernière version non relue ; fusion décidée par Cyprien |
| #246, #249, #265, #267, #270 à #273, #278, #286, #287, #293, #301 | C | `@HeadCoach` | NON (résumé, ou aucun) | Volume, sortie longue, absences, reprise |
| #297 à #300, #302, #303 | C / D | `@HeadCoach`, `@Architect` | NON | Test VMA et kiné ; avis médical attendu : écrans, envois, montre |
| #304, #306 | D / H | `@Architect`, `@Trésorier` | NON | Liaison Polar directe ; textes de confidentialité modifiés |
| #221 à #223, #254, #258, #260, #262, #269, #276 | H | `@Trésorier` | NON | Vente, CGV, médiateur, résiliation ; la vente n'ouvre plus seule le 1er janvier |
| #264 | H | `@Trésorier` | NON | RENVOYÉ puis corrigée ; version finale non relue |
| #224, #225, #239 | I | `@Oracle`, `@Trésorier` | NON | Courses partenaires ; VTT de la Haute-Loire |
| #218, #268 | J / E | `@Conductor`, `@Maestro` | NON | Appli iPhone et règles d'Apple |
| #290, #292 | A | `@Strategos` | NON | #290 modifie `CLAUDE.md` ; #292 passe quatre routines en Sonnet 5.6 |
| Autres PR de #218 à #307 | surtout E, C, D | `@Maestro`, `@HeadCoach`, `@Architect` | NON | Interface, langues, hors ligne, course au téléphone, inscription |

**PR ouvertes (11)** : #65 (32 j), #66 (31 j), #73 (27 j, porte ce passage), #112 (25 j), #146 (20 j), #182 (18 j), #195, #196 et #197 (10 j), #207 (10 j), #228 (4 j). Dix attendent depuis plus de 7 jours.

### Renvoyé à un pôle

- **Pôle A (`@PostMortem`, visa `@Strategos`)** : RENVOYÉ sur trois leçons et sur la proposition de `@Dossard`, résumée sans sa condition. Corrigé, visa non redemandé. Deux leçons de `@Cartographe` restent à inscrire une fois leur cause vérifiée : dates des jeux moissonnés, adresse de Lunel en 404.
- **Pôle H (`@Greffier`, visa `@Trésorier`)** : RENVOYÉ sur `ops/greffier/API-MONTRES.md`. Ses quatre corrections ont été recopiées telles quelles, ce qui vaut VISA ACCORDÉ selon lui. Calendrier : PASSE.
- **Pôle H (`@Trésorier`, `@Themis`)** : version finale de #264 à relire.
- **Pôle C (`@HeadCoach`)** : dernière version de #281 à relire, bien qu'en ligne.
- **Pôle I (`@Dossard`, visa `@Oracle`)** : boucle Sas Départ. `sasdepartReleve.ts:110` et `tickrace.ts:223` gardent dès 3 km, l'audit refuse sous 4 km (`auditCatalogue.ts:271`). Reprendre la règle entière, exception du kilomètre vertical comprise.
- **Pôle I (`@Cartographe`)** : #196 est en conflit avec `main`, selon son bilan du 23/12.

### Dépendances entre pôles

- **Accord Polar (`@Themis`, `@Architect`, `@Conductor`)** : contrôler la permission du coureur avant toute transmission à un tiers, IA comprise (3.1.1), et la mention de la source (3.1.5). Non vérifié à ce jour.
- **Textes périmés par Polar** : `CLAUDE.md` (« tout passe par intervals.icu ») et la correction 6 de la constitution. À modifier par une PR que Cyprien fusionne.
- **Montre (`@Architect`)**, **langues (`@Maestro`)**, **textes légaux et facturation (`@Trésorier`)**, **courses partenaires (`@Oracle` et `@Trésorier`)** : des PR de la semaine y touchent, aucun visa au format.
- **#195 et le correctif Sas Départ** : même fichier (`auditCatalogue.ts`), risque de conflit.

### Passages de routines

- **Prouvés** : Gazette le 20/12 (#228) ; Cartographe le 23/12 (BLOQUÉ pour l'import) ; Dossard le 24/12 (FAIT en partie).
- **Sans trace** : Coach, Bugs et Blog depuis le 18/12. Ni prouvé ni infirmé : journaux illisibles depuis le cloud.
- **GitHub Actions** (24 workflows) : le dernier passage de chacun a réussi. Deux échecs, relancés avec succès : NextRun (19/12) et Haute-Loire (21/12).
- **Tâches du Mac** (`@Concierge`, `@TimeMachine`) : invisibles depuis le cloud.

### À RATTRAPER et BLOQUÉES

- **À RATTRAPER** : journaux de Coach, Bugs et Blog ; deux leçons de `@Cartographe` ; plan de la semaine toujours sans second créneau.
- **BLOQUÉES** : import de `@Cartographe` (réseau, et #196 ouverte) ; contrôle de l'audit des courses (artefact GitHub refusé) ; relevé COROS (HTTP 403) et intervals.icu (hôte refusé) ; trajet Strava, intervals.icu, Gemini non vérifié ; `@Dossard` et `@Themis` sans correction écrite dans la constitution.

### Ce qui attend le GO de Cyprien

1. **Sécurité et confidentialité** : lire le compte-rendu privé.
2. **PR #195** : la fusionner ou la fermer, et dire si le correctif Sas Départ part dans une PR `fix/` ouverte en session à sa demande.
3. **Autres PR ouvertes** : #196 (conflit), #197 ou #207 (une seule), #66, #73, #146. Fermeture proposée, date passée : #65, #112, #182, #228.
4. **Proposition de `@Cartographe`** : quand la plus ancienne source est injoignable, relire la plus ancienne joignable.
5. **Corps de PR** : mettre les noms d'agents entre accents graves dans les 17 PR citées.
6. **SQL** : confirmer 055, 056, 057, 059 (#218), 060 (#224) et le nettoyage des raisons d'absence (#286). La 058 et la 061 sont dites exécutées dans #205 et #304.
7. **Visas des PR de session** : les exiger ou non (question ouverte depuis le 13/11).
8. **Plan de la semaine** : second créneau ou tolérance de retard (envoi aux coureurs, Niveau 3).
9. **Réseau des routines** : Géoplateforme, Overpass, portails de producteurs, artefacts GitHub.

## Semaine du 14/12/2026 au 18/12/2026

Passage de `@Atlas` dans la routine Direction du vendredi 18/12. Verdict d'ensemble : **RENVOYÉ**.
- 23 PR créées depuis le 14/12 (#195 à #217) : 19 fusionnées (#198 à #206, #208 à #217), toutes issues de sessions de Cyprien ; 4 ouvertes, issues de routines (#195, #196, #197, #207) ; aucune fermée sans fusion. Une seule porte un visa de directeur au format : #195 (`@Oracle`, VISA ACCORDÉ, grille complète).
- #197 et #207 sont deux PR ouvertes du Blog sur le même article (clé `p19`, seuil lactique). Elles touchent les mêmes sept fichiers et ajoutent la même photo de partage (`photo-1544034287-c9c09e0341a1`). `@Mercator` accorde son visa à #197, en résumé, en laissant la photo « à ta main », et renvoie #207 parce que cette photo « ne colle pas au sujet ». La grille de #207 dit « absence de doublon PASSE » alors que #197 est ouverte.
- #214 et #215 (fusionnées) écrivent `@Maestro` et `@HeadCoach` en clair dans leur corps : rechute de la correction 17 (leçon inscrite le 18/12).
- Leçons du 18/12 : `@Strategos` les a RENVOYÉES pour 4 corrections de texte, faites. Relues par `@Atlas` contre le code de `main`, le diff de #195 et le journal du passage 49447057019 : PASSE. Les chiffres 45 et 49 de `@Dossard` ne sont pas vérifiables depuis le dépôt, et la leçon le dit. Visa `@Strategos` non redemandé.
- Relevé `@Greffier` du 18/12 (`ops/greffier/API-MONTRES.md`) : VISA ACCORDÉ par `@Trésorier`. Au prochain relevé, citer l'offre Garmin « Personal », l'état d'intervals.icu et la section 3.5 de Strava. COROS reste illisible (HTTP 403).
- `ops/STATE.md` : fragments en double aux points 11 et 14 des « BLOQUÉES » ; en-tête daté du 14/12 (corrigés par `@Nexus` dans ce passage).

Sources : API REST GitHub (PR #195 à #217 : corps, fichiers, fusion ; commentaires de #195 et #196 ; passage 49447057019 et historique de `newsletter-weekly`) ; `git log origin/main` (tête `716d8558`, fusion de #217 le 17/12) ; https://pacevo.fr/version.json relu par la routine le 18/12 (`716d8558`) ; `git diff -- ops/memory ops/greffier` de la branche Direction.

### PR de la semaine

19 fusionnées, 4 ouvertes créées cette semaine, aucune fermée sans fusion. Dix PR ouvertes au total : #65 (26 j), #66 (25 j), #73 (21 j, porte ce passage), #112 (19 j), #146 (13 j), #182 (12 j), #195, #196, #197 (4 j), #207 (3 j).

| PR | Pôle | Directeur | Visa au format | Verdict / remarque |
|---|---|---|---|---|
| #195 | I | `@Oracle` (+ `@Trésorier`) | OUI (`@Oracle`) | VISA ACCORDÉ au 2ᵉ passage ; `@Trésorier` « non requis ». Ouverte ; bilan `@Dossard` du 17/12 en commentaire |
| #196 | I | `@Oracle` + `@Trésorier` | NON | Bilan `@Cartographe` sans parcours (méthode, étape 7). Ouverte ; bilans du 16/12 en commentaire |
| #197 | F | `@Mercator` (+ `@HeadCoach`) | NON (résumé, sans grille) | Blog `p19` ; photo laissée à Cyprien |
| #207 | F | `@Mercator` (+ `@HeadCoach`) | NON (« [Sans visa] ») | RENVOYÉ : photo déjà refusée le 16/11 ; texte validé. Doublon de #197 |
| #198, #199, #200, #217 | H / D | `@Trésorier`, `@Architect` | NON | Paiement Stripe, e-mails d'abonnement, webhook |
| #201, #203, #205, #206 | I / H | `@Oracle`, `@Trésorier` | NON | Courses partenaires (accords du 14/12) ; SQL 055, 056, 058 ; workflows `tickrace.yml`, `chronometrage.yml` |
| #202 | I / H | `@Oracle`, `@Trésorier` | NON | 247 parcours de la Haute-Loire ; SQL 057 avant mise en ligne ; workflow `parcours-haute-loire.yml` |
| #204 | G / H | `@Alliance`, `@Trésorier` | NON | Comparateur de prix masqué, balise d'affiliation |
| #208, #209 | J / C | `@Conductor` | NON | Analyse de séance par l'IA |
| #210, #211 | E (+ H, J) | `@Maestro` | NON | Intégrations du 16/12 (i18n, textes légaux, facturation, IA) |
| #212, #213, #214 | E / D | `@Maestro`, `@Architect` | NON (`@Maestro` cité en résumé dans #212 et #214) | Langues, erreurs des routes, suppression du compte |
| #215 | C | `@HeadCoach` | NON (« HOMOLOGUÉ » résumé) | VMA |
| #216 | D / E / J | `@Architect`, `@Maestro`, `@Conductor` | NON | Montre, vie privée, langues, IA (125 fichiers) |

### Renvoyé à un pôle

- **Cyprien** : garder une seule des PR `p19` (#197 ou #207), fermer l'autre, décider de la photo.
- **Pôle F (`@Mercator`)** : verdicts contraires sur la même photo ; verdicts de #197 et #207 à recopier au format complet.
- **Pôle A (`@PostMortem`)** : leçons encore manquantes : `@Cartographe` 14/12 (deux) et 16/12 (deux) ; photo de la réserve (à fusionner avec la leçon Blog du 09/11) ; doublon de PR du Blog (cause à établir dans le journal).
- **Pôle I (`@Dossard`, visa `@Oracle`)** : correctif du seuil de distance (`sasdepartReleve.ts:110` et `tickrace.ts:223` à 3 km, contre `KM_MIN = 4` dans `auditCatalogue.ts:271`) après la fusion ou la fermeture de #195.
- **Pôle I (`@Cartographe`)** : dates de licence à reprendre (Lyon, Lisières de l'Oise, Saint-Malo, Strasbourg) et adresse de l'adaptateur `lunel-pedestre` (HTTP 404 selon le bilan du 16/12).
- **Visas des PR de session** : décision attendue de Cyprien depuis le 13/11 ; 19 PR de session cette semaine.

### Dépendances entre pôles

- **Texte du plan et montre (`@Architect`)** : #216 touche `src/lib/watch/intervals.ts` ; aucun visa.
- **Fonctions de l'IA (`@Conductor`)** : #208, #209, #211, #215, #216 ; aucun visa.
- **Chiffres de santé dans le blog (`@HeadCoach`)** : `p19` cite 86 % de la VMA et une zone de FC au seuil ; aucun visa.
- **Prix, facturation, texte légal (`@Trésorier`)** : #198, #199, #200, #210, #211, #216, #202, #204 ; aucun visa au format.
- **Courses et parcours (`@Oracle` ET `@Trésorier`)** : #196, #201, #202, #203, #205, #206 ; seule #195 a son visa `@Oracle`.
- **#195 et le correctif `KM_MIN`** : même fichier (`auditCatalogue.ts`), une PR à la fois.
- **SQL remis à Cyprien** : 056 (#203) et 057 (#202) ; 058 dit exécuté dans le corps de #205 ; 055 non vérifié.

### Passages de routines

- **Prouvés** : Cartographe le 16/12 (BLOQUÉ pour l'import : conditions IGN et Overpass, portail de la Haute-Loire refusés par le réseau) ; Dossard le 17/12 (FAIT en partie : artefact d'audit illisible, boucle de retraits trouvée) ; Blog le 15/12 (#207).
- **Sans trace** : Gazette du 13/12, Coach du 14/12, Bugs. Ni prouvé ni infirmé (journaux illisibles depuis le cloud).
- **GitHub Actions** (22 workflows) : tout réussi sauf `newsletter-weekly` : le 15/12 à 02:28 UTC (un mardi), l'étape « Envoyer le plan de la semaine » a échoué avec `skippedGlobal` : le plan de la semaine n'est parti à personne. Retards des lundis précédents : 23/11 à 18:39, 30/11 à 19:38, 07/12 à 20:04 UTC pour une planification à 06:30 UTC. Sauvegarde publique réussie le 13/12.
- **Tâches du Mac** (`@Concierge`, `@TimeMachine`) : invisibles depuis le cloud.

### À RATTRAPER et BLOQUÉES

- **À RATTRAPER** : plan de la semaine du 14/12 non envoyé ; journaux de la Gazette du 13/12, du Coach du 14/12 et de Bugs ; leçons manquantes.
- **BLOQUÉES** : import `@Cartographe` (réseau) ; contrôle des opérations de l'audit des courses (artefact refusé) ; correctif `KM_MIN` (attend #195) ; photo de `p19` (`unsplash.com` injoignable) ; Strava → intervals.icu → Gemini non vérifié ; `@Dossard` et `@Themis` hors constitution ; sauvegarde quotidienne de l'hébergeur.

### Ce qui attend le GO de Cyprien

- **Plan de la semaine** : second créneau ou tolérance de retard bornée sur `plan-semaine` (envoi aux coureurs, Niveau 3).
- **PR ouvertes** : #195, #196, #197 ou #207 (une seule), #65, #66, #73, #112, #146, #182.
- **Réseau des routines** : Géoplateforme, Overpass, portail de la Haute-Loire, artefacts GitHub, `unsplash.com`.
- **SQL** 056 et 057 (et 055 si ce n'est pas fait).
- **Production** : rien à déployer (`716d8558` servi, tête de `main`).

### Pour `@Nexus` (une ligne)

Semaine du 14 au 18/12, RENVOYÉ : 23 PR (#195 à #217), un seul visa au format (#195) ; deux PR du Blog sur le même article avec des verdicts contraires sur la même photo ; mentions nues dans #214 et #215 ; plan de la semaine non envoyé le 15/12 ; leçons du 18/12 PASSE ; Cartographe BLOQUÉ par le réseau ; production à jour.

## Semaine du 04/12/2026 au 14/12/2026

Passage de `@Atlas` dans la routine Direction du lundi 14/12. Le passage prévu le vendredi 11/12 n'a laissé aucune trace : le dernier commit de `origin/direction/2026-11-27` datait du 04/12. Verdict d'ensemble : **RENVOYÉ**.
- Aucune des 54 PR créées depuis le 04/12 (#141 à #194) ne porte de visa de directeur au format exigé (tag, verdict, grille, « Ce que je n'ai pas pu vérifier », « Pour @Atlas »). #146 (Sécurité et veille) cite `@Architect` et `@Mercator` en une phrase chacun, sans grille. #182 (Gazette) est en brouillon « [Sans visa] » après deux RENVOYÉ de `@Maestro`. 50 des 54 PR viennent de sessions de Cyprien.
- #115 (« [À REVOIR] ») a été fusionnée le 07/12 par le compte propriétaire : décision de Cyprien, rapportée sans être jugée. La routine `@Dossard` (n°83, jeudi 2 h) et `@Themis` (n°84) figurent donc sur `main` (`ops/direction/README.md`, `ops/direction/routines/dossard.md`) sans correction de `ops/CONSTITUTION.md` (les corrections 16 à 18 couvrent Cartographe, les mentions et le studio vidéo). À trancher par Cyprien : écrire la correction, ou retirer la routine.
- Fusion de `main` dans la branche Direction (ce passage) : `@Strategos` l'a RENVOYÉE (trois leçons du 04/12 supprimées, bloc en double dans `WeatherChip.tsx`). Corrigé : leçons rétablies à l'identique de `f792737b`, `git diff origin/main --stat -- . ':!ops'` vide, leçon du 14/12 ajoutée. Visa non redemandé.
- `ops/greffier/API-MONTRES.md` : `@Trésorier` a RENVOYÉ l'en-tête (portée du Strava MCP omise, deux « relevé le plus récent », « page inchangée » de Garmin trop fort). Corrigé ; visa non redemandé. Le BLOQUÉ des 27/11 et 04/12 (aucun accès web) est levé selon `@Trésorier`, qui dit avoir relu lui-même les pages le 14/12 ; `@Atlas` n'a pas pu le vérifier.
- Routines : seuls deux passages sont prouvés, Sécurité et veille (05/12, #146) et Gazette (06/12, #182). Aucune PR de la Gazette pour le 13/12 ; aucune PR de Coach, Bugs, Blog, Cartographe ni Dossard depuis le 07/12 : ni prouvé ni infirmé, journaux à lire.
- Leçons manquantes : « passage Direction sans trace » (20/11 puis 11/12, cause à établir par le journal), rechute de la Gazette sur la leçon du 27/11 (#182), causes des deux premiers RENVOYÉ de #146, leçons du 04/12 sur #117, #114 et le complément de la Gazette.

Sources : API REST GitHub (PR #115 à #194, `actions/runs` depuis le 07/12 : 125 passages tous réussis, 19 workflows), `git log origin/main --since=2026-12-08` (vide), https://pacevo.fr/version.json (14/12 : `8310cedf`, tête de `main`).

### PR de la semaine

53 fusionnées (#141 à #194 sauf #146 et #182, plus #115 fusionnée le 07/12), aucune fermée sans fusion, aucune créée ni fusionnée depuis le 07/12. Six PR ouvertes, toutes depuis plus de 7 jours : #65 (22 j), #66 (21 j), #73 (17 j), #112 (15 j), #146 (9 j), #182 (8 j). Visa au format : NON pour toutes.

| Pôle | Directeur | PR | Remarque |
|---|---|---|---|
| H | `@Trésorier` | #141 à #148, #165, #194 | Droits des abonnés, rétractation et remboursement Google Play, accord Gemini, confidentialité |
| E | `@Maestro` | #149, #150, #153 à #156, #160, #161, #164, #166 à #169, #171 à #174, #180, #182 à #184, #186, #187, #189 à #193 | Interface, i18n (20 PR touchent un fichier i18n), messagerie, ligues, social |
| I | `@Oracle` (+ `@Trésorier`) | #115, #159, #162, #176, #178, #179, #181 | Parcours, courses, PPS, résultats |
| C | `@HeadCoach` | #163, #170, #172, #175, #177, #185 | Santé, cours (VMA, FC max), objectif, prédictions ; SQL 053 remis à Cyprien (#177) |
| D / F | `@Architect`, `@Mercator` | #146 | Sécurité et veille, visas résumés |
| B | `@Chancelier` | #151, #152 | Consigne du courrier |
| A | `@Strategos` | #157, #158 | Mentions nues retirées (correction 17) |
| F | `@Mercator` | #188 | Studio vidéo (correction 18) |

### Renvoyé à un pôle

- **Cyprien** : `@Dossard` et `@Themis` sur `main` sans correction de la constitution.
- **Pôle A** : inscrire les leçons manquantes (causes à vérifier d'abord) ; redemander `@Strategos`.
- **Pôle H** : redemander `@Trésorier` sur l'en-tête de `API-MONTRES.md` ; Strava → intervals.icu → Gemini toujours non vérifié.
- **Pôle E** : Gazette du 13/12 à lire dans le journal ; #182 reste en brouillon.
- **Pôles D et F** : recopier les verdicts de #146 au format complet.
- **Visas des PR de session** : décision attendue de Cyprien depuis le 13/11.

### Dépendances entre pôles

- Texte du plan et montre : #149 et #184 touchent `src/lib/watch/intervals.ts` ; aucun visa `@Architect`.
- Fonctions de l'IA : #149, #165, #184 ; aucun visa `@Conductor`.
- Textes légaux : #115, #141, #165, #189, #193, #194 ; aucun visa au format `@Trésorier`.
- SQL 053 (#177) et 054 (#193) remis à Cyprien : exécution non vérifiée ici.
- CSP : `next.config.ts` autorise encore des hôtes de tuiles (`*.mapbox.com`, `server.arcgisonline.com`) que `src/` n'appelle pas selon `@Atlas` (grep du 14/12) : `@Architect`.

### Ce qui attend le GO de Cyprien

`@Dossard` et `@Themis` ; PR ouvertes depuis plus de 7 jours (#65, #66, #73, #112, #146, #182) ; SQL 053 et 054 ; CSP ; visas des PR de session ; lecture des journaux des routines. Production : rien à déployer.

### Pour @Nexus (une ligne)

Semaine du 04/12 au 14/12, RENVOYÉ : 54 PR sans visa au format ; `@Dossard` et `@Themis` sur `main` sans correction de la constitution ; Direction du 11/12 et Gazette du 13/12 sans trace ; corrections `@Strategos` et `@Trésorier` faites, visas non redemandés ; production à jour (`8310cedf`).

## Semaine du 27/11/2026 au 04/12/2026

Passage de `@Atlas` dans la routine Direction du 04/12. Verdict d'ensemble : **RENVOYÉ**.
- Aucune des 68 PR créées depuis le 27/11 (#73 à #140) ne porte de visa de directeur au format exigé (tag, verdict, grille, « Ce que je n'ai pas pu vérifier », « Pour @Atlas »). Sept citent un directeur en mention résumée (#74, #90, #100, #102, #114, #115, #140). #112 (Gazette) porte « VISA ACCORDÉ » de `@Maestro` sans grille.
- #115 (ouverte, « [À REVOIR] ») annonce dans son corps une routine `@Dossard` (n°83) « du jeudi 2 h », déjà « créée ». Aucune correction de `ops/CONSTITUTION.md` ne la couvre (seule exception : Cartographe, correction 16). Elle ajoute aussi `@Themis` (n°84) à l'organigramme. À trancher par Cyprien.
- #100 et #102 ont été fusionnées par le compte propriétaire avec, dans leur corps, une relecture « ÉCHOUE » (#100) et un 3ᵉ verdict `@Trésorier` RENVOYÉ « sans nouveau tour » (#102, qui crée `@Cartographe`). C'est la décision de Cyprien ; elle est rapportée ici, pas jugée.
- Leçons du 04/12 (clone superficiel ; BLOQUÉ répété de `@Trésorier`) : `@Strategos` a RENVOYÉ la première, la routine a corrigé le texte (règle conditionnelle à `git rev-parse --is-shallow-repository`, signal remis dans le bon sens) ; le visa n'a pas été redemandé.
- Visa `@Trésorier` sur `ops/greffier/API-MONTRES.md` : **BLOQUÉ** pour la 2ᵉ fois de suite, même cause (aucun accès web) ; le reste de sa grille PASSE.
- Relevé corrigé par `@Atlas` : 258 commits sur `main` depuis le 27/11 (65 en première parenté), PR fusionnées #74 à #140 sauf #112 et #115 (65), 17 workflows, dernière `@Vigie` le 03/12 à 04:23 UTC.

Sources : API REST GitHub (PR #73 à #140 : corps, fichiers, fusion ; 100 derniers runs Actions depuis le 27/11), `git log origin/main --since=2026-11-27`, https://pacevo.fr/version.json (relu le 04/12 : `59550a83`, tête de `main`), diff indexé `ops/` de la branche `direction/2026-11-27`.

### PR de la semaine

65 fusionnées (#74 à #140 sauf #112 et #115), 3 ouvertes créées dans la semaine (#73, #112, #115), aucune fermée sans fusion. Ouvertes plus anciennes : #65 et #66, brouillons « [Sans visa] » depuis 12 et 11 jours. Pôles attribués par `@Atlas` d'après les titres et les fichiers.

| PR | Pôle | Directeur | Visa au format | Remarque |
|---|---|---|---|---|
| #73 | A | `@Strategos` | NON (verdicts résumés) | Direction du 27/11, ouverte, porte aussi ce passage |
| #74 | C | `@HeadCoach` | NON (« ACCORDÉ AVEC RÉSERVES » résumé) | `autoPlan.ts`, `planI18n.ts` : `@Architect`, `@Maestro` |
| #75 à #81, #84 à #88, #90 à #95, #105 à #111, #125, #128, #133, #137, #138 | E | `@Maestro` | NON | Interface, Enregistrer, carte, agenda, amis, météo, accueil ; i18n et SQL sur plusieurs ; #90 « relu par @Maestro » en mention résumée |
| #82 | D | `@Architect` | NON | Envoi vers la montre, i18n |
| #83 | J | `@Conductor` | NON | Assistant de support, i18n |
| #89, #96 à #99, #101, #103, #104, #116, #118, #127, #129 à #131 | I | `@Oracle` | NON | Parcours et courses : licences `@Trésorier` ; #98 touche aussi `autoPlan.ts`, IA, page légale, SQL |
| #100 | I | `@Oracle` | NON (visas `@Trésorier` résumés) | « [À REVOIR] », relecture ÉCHOUE, fusionnée |
| #102 | A / I | `@Strategos`, `@Oracle` | NON (3ᵉ verdict `@Trésorier` RENVOYÉ, résumé) | Crée `@Cartographe` et la correction 16, fusionnée |
| #112 | E | `@Maestro` | NON (VISA ACCORDÉ sans grille) | Gazette du 30/11, ouverte, date passée |
| #113, #117, #120 | C | `@HeadCoach` | NON | VMA inventée retirée, test à date, douleur à la poitrine |
| #114 | H | `@Trésorier` | NON (« REFUSÉ » résumé) | Source remise en opposition |
| #115 | I | `@Oracle` | NON (RENVOYÉ ×2 résumés) | Ouverte, « [À REVOIR] », routine `@Dossard` hors constitution |
| #119, #121 à #124, #126 | H | `@Trésorier` | NON | Consentement, transparence IA (touche `autoPlan.ts`), vente et prix, licences, signalement (SQL 048 remis à Cyprien), éditeur |
| #132, #134, #135, #136 | D | `@Architect` | NON | Anti-robot, conditions d'API intervals.icu (#134 touche `autoPlan.ts`, IA, page légale), `CLAUDE.md` (#136) |
| #139, #140 | J | `@Conductor` | NON (#140 : `@Trésorier` résumé) | Applis iPhone et Android : page légale, prix, i18n, workflows |

### Renvoyé à un pôle

- **Cyprien (pôle A, `@Strategos`)** : routine `@Dossard` annoncée par #115 sans correction de la constitution : une correction écrite, ou la retirer. Même question pour `@Themis` (n°84).
- **Pôle A (`@PostMortem`, visa `@Strategos`)** : leçons manquantes, sans cause vérifiée par la routine, à instruire en session : test à date de `effort-max-restes` (#117, rechute de la règle « test à date figée » de `CLAUDE.md`, à fusionner avec elle) ; source remise en opposition après le REFUSÉ de `@Trésorier` (#114) ; complément automatique de la Gazette (proposée par `@Maestro` dans #112). Redemander le visa `@Strategos` sur les leçons du 04/12.
- **Pôle A (`@Nexus`)** : relevé de l'étape 1 corrigé dans `ops/STATE.md`.
- **Pôle E (`@Gazette`, `@Maestro`)** : le verdict recopié dans #112 n'a ni grille complète ni ligne « Pour @Atlas ».
- **Pôle H (`@Greffier`, visa `@Trésorier`)** : instruire Strava → intervals.icu → Gemini (ligne 29 de `API-MONTRES.md` contre `src/lib/intervals/donneesDemandeesI18n.ts:25`, qui dit que ces séances n'arrivent pas dans Pacevo) ; brouillon Garmin local à ranger (hors dépôt).
- **PR de session** : décision « visas des PR de session » toujours attendue de Cyprien. Cette semaine, toutes les PR sauf #112 et #73 viennent de sessions.

### Dépendances entre pôles

- **Texte du plan → montre (`@Architect`)** : #74, #98, #121 et #134 modifient `src/lib/ai/autoPlan.ts`. Aucun visa `@Architect`.
- **Interface en 5 langues (`@Maestro`)** : 43 PR touchent un fichier i18n ; seule #90 cite `@Maestro`, en mention résumée.
- **Fonctions de l'IA et de l'application (`@Conductor`)** : #74, #98, #121, #134, #83, #139 et #140. Aucun visa `@Conductor`.
- **Texte légal et prix (`@Trésorier`)** : #88, #98, #114 à #116, #119, #121, #122, #126, #127, #129, #134, #139, #140 ; seules #114 et #140 le citent, en mention résumée.
- **Parcours et courses (`@Trésorier` licences ET `@Oracle` données)** : `@Oracle` n'apparaît que dans #102 et #115, sans visa au format.
- **Strava → intervals.icu → Gemini** : toujours non vérifié.
- **Fonds de carte** : l'écart de #72 est corrigé sur `main` (03/12). La CSP de `next.config.ts` (l.159, l.168) autorise encore `server.arcgisonline.com` et `*.mapbox.com`, que `src/` n'appelle pas : à retirer ou non (`@Architect`).

### Passages de routines suspects

- **Journaux non lus** : aucun passage sans PR n'est classé « refus » ou « RAS ». Coach du 30/11, Blog article du 01/12, Blog sujets du 30/11, Bugs (aucune PR « Bugs » depuis le 20/11), Cartographe (aucune PR ni trace depuis sa création le 28/11, 1er passage prévu le 02/12).
- **Gazette du 29/11** : passage prouvé par #112. **Direction** : 27/11 prouvé par #73 ; 04/12 est ce passage. Sécurité et veille : pas encore due (05/12).
- **Tâches du Mac** (`@Concierge`, `@TimeMachine`) : invisibles depuis le cloud, non déclarées en panne.
- **GitHub Actions** : 17 workflows, les 100 derniers passages depuis le 27/11 tous réussis ; sauvegarde publique le 29/11 à 12:08 UTC ; lettre du 30/11 réussie alors que #112 n'était pas fusionnée (ordre automatique) ; `@Vigie` le 03/12 à 04:23 UTC ; les workflows des applis n'ont tourné que sur `pull_request` : rien n'est parti vers les stores.

### Ce qui attend le GO de Cyprien

- **Routine `@Dossard` et agent `@Themis` (#115)** : correction de la constitution, ou retrait.
- **PR ouvertes** : #115 « [À REVOIR] » (deux relectures ÉCHOUE) ; #112 (date passée) ; #65 et #66 (plus de 7 jours) ; #73 (Direction, à fusionner sur GO).
- **Visa `@Trésorier` sur les sources** : lecture web pour le sous-agent, ou extraits datés et cités par `@Greffier`. À décider avant le 11/12.
- **CSP** : retirer ou non les deux hôtes de tuiles sans appel.
- **Toujours en attente** : visas des PR de session, correction 6 sur Garmin, corps de la PR #43, offre Pro de Supabase.
- **Production** : rien à déployer, pacevo.fr sert `59550a83`, la tête de `main`.

### Pour @Nexus (une ligne)

Semaine du 27/11 au 04/12, RENVOYÉ : 68 PR (#73 à #140), aucune avec un visa au format ; #115 annonce une routine `@Dossard` hors constitution ; #100 et #102 fusionnées malgré des relectures défavorables ; trois leçons manquantes et leçons du 04/12 sans visa `@Strategos` ; visa `@Trésorier` BLOQUÉ pour la 2ᵉ fois ; production à jour (`59550a83`).

## Semaine du 20/11/2026 au 27/11/2026

Passage de `@Atlas` dans la routine Direction du 27/11. Verdict d'ensemble : **RENVOYÉ**.
- Aucune PR de la semaine (#63 à #72) ne porte de visa de directeur au format exigé (tag, verdict, grille, « Ce que je n'ai pas pu vérifier ») : #63, #64, #67, #68 et #70 citent `@HeadCoach` en mention résumée ; #65 et #66 sont des brouillons « [Sans visa] » qui recopient les verdicts les ayant renvoyés ; #69, #71 et #72 n'en citent aucun.
- La PR #72 ajoute un hébergeur de fonds de carte (`tiles.openfreemap.org`, `next.config.ts`) absent de la liste des destinataires de la politique de confidentialité (`src/app/legalI18n.ts`, qui ne cite que MapTiler et OpenStreetMap) ; neuf autres hôtes de tuiles de `next.config.ts` y manquent aussi, manque antérieur à #72 (grep du 27/11). À faire vérifier par `@Trésorier`, puis à corriger en 5 langues.
- Visa `@Trésorier` sur `ops/greffier/API-MONTRES.md` : **BLOQUÉ** (sa lecture des quatre pages officielles a été refusée par ses permissions) ; à lever par Cyprien. Visa `@Strategos` du 27/11 : ACCORDÉ avant l'ajout de deux leçons par la routine (raisons de la Gazette ; CSP et confidentialité), visa redemandé ensuite : RENVOYÉ, leçons corrigées, nouveau visa à redemander.
- Le passage Direction du 20/11 n'a laissé ni PR, ni commit, ni synthèse. Règle candidate de `@Strategos` : « un passage Direction se termine toujours par une PR, même RAS », à confirmer par une 2ᵉ occurrence.

Sources : API REST GitHub (PR #63 à #72, corps, runs Actions), `git log`, https://pacevo.fr/version.json (relu le 27/11 : `87a983e8`, tête de `main`).

### PR de la semaine

8 fusionnées (#63, #64, #67 à #72), 2 ouvertes en brouillon (#65 Gazette depuis le 22/11, #66 Coach depuis le 23/11, aucune de plus de 7 jours), aucune fermée sans fusion.

| PR | Pôle | Directeur | Visa au format | Remarque |
|---|---|---|---|---|
| #63 | C | `@HeadCoach` | NON (mention résumée) | Touche aussi `src/lib/watch/intervals.ts` (`@Architect`) et l'i18n (`@Maestro`) |
| #64 | C | `@HeadCoach` | NON (mention résumée) | `autoPlan.ts`, `reasonsI18n.ts` |
| #65 | E | `@Maestro` | NON (brouillon, renvoyé 2 fois) | Le verdict recopié n'a pas de ligne « Pour @Atlas » |
| #66 | C | `@HeadCoach` | NON (brouillon, renvoyé 2 fois) | Verdict recopié au format complet |
| #67 | C | `@HeadCoach` | NON (mention résumée) | `autoPlan.ts`, `reasonsI18n.ts` |
| #68 | C | `@HeadCoach` | NON (mention résumée) | Routes d'IA : aussi `@Conductor` ; i18n : `@Maestro` |
| #69 | A | `@Strategos` | NON | `ops/STATE.md` seul |
| #70 | C | `@HeadCoach` | NON (mention résumée) | Une phrase retirée après la relecture finale, sans nouvelle relecture |
| #71 | A | `@Strategos` | NON | `ops/STATE.md` seul |
| #72 | E | `@Maestro` (+ `@Architect`, `@Trésorier`) | NON | CSP élargie, nouvel hébergeur de tuiles absent de la politique de confidentialité |

### Renvoyé à un pôle

- **Pôle H (`@Trésorier`), #72** : politique de confidentialité à compléter (OpenFreeMap reçoit l'adresse IP du navigateur).
- **Pôle A (`@PostMortem`)** : causes des deux refus de #65 et #66 à porter au fichier de leçons ; la leçon « `auth.crash` sans DNS dans le cloud » existe déjà (09/11), à ne pas dupliquer ; celle sur la lecture de `noHistory` sur 60 séances tous sports rejoint la leçon du 19/11.
- **Pôle E (`@Gazette`)** : ligne « Pour @Atlas » manquante dans le verdict recopié de #65.
- **PR de session** : décision « visas des PR de session » toujours attendue de Cyprien.

### Dépendances entre pôles

- `@Architect` absent de #63, #64, #66, #67, #68, #70 (touchent `autoPlan.ts`) et de #72 (CSP).
- `@Maestro` absent des PR qui touchent les fichiers i18n (#63, #64, #66, #67, #68, #70) et de #72.
- `@Conductor` absent de #68 (routes d'IA).
- Garmin : la correction 6 de `ops/CONSTITUTION.md` et `.claude/agents/maestro.md` disent encore « suspendu » ; la page officielle ne le dit plus depuis le 13/11 (texte de Cyprien, signalé sans modification).
- Strava → Gemini : toujours non vérifié (STATE.md, BLOQUÉES, point 4).

### Passages de routines suspects

- Journaux des routines cloud non lus (illisibles depuis une routine) : aucun passage sans PR ne se classe « refus » ou « RAS ». À lire : Direction du 20/11, Bugs depuis le 20/11 (aucune PR « Bugs »), Blog sujets du 23/11.
- Gazette (22/11) et Coach (23/11) : passages réels, prouvés par #65 et #66.
- Tâches du Mac (`@Concierge`, `@TimeMachine`) : invisibles depuis le cloud.
- GitHub Actions : tous les passages relevés réussis ; sauvegarde publique le 22/11 ; `@Vigie` le 27/11 à 02:18 UTC.

### Ce qui attend le GO de Cyprien

- PR #65 (Gazette, brouillon sans visa) : fermer ou garder comme trace. PR #66 (Coach, brouillon sans visa) : trois corrections de `@HeadCoach` restent à faire.
- PR Direction du 27/11 : à fusionner sur GO.
- Visa `@Trésorier` : lire les quatre pages officielles, ou accorder la lecture réseau au sous-agent.
- Politique de confidentialité (hébergeur de tuiles de #72) ; correction 6 sur Garmin ; visas des PR de session ; PR #43 (corps à relire) ; offre Pro de Supabase au lancement.

### Pour @Nexus (une ligne)

Semaine du 20 au 27/11, RENVOYÉ : aucun visa au format sur #63 à #72, #65 et #66 renvoyés deux fois, #72 sans mention du nouvel hébergeur de tuiles dans la confidentialité, visa `@Trésorier` BLOQUÉ, passage Direction du 20/11 sans trace ; la production est à jour (`87a983e8`).

## Semaine du 06/11/2026 au 13/11/2026

Premier passage de `@Atlas` (routine Direction du 13/11). Verdict d'ensemble : **RENVOYÉ**.
- Aucune PR de la semaine ne porte de visa de directeur au format exigé.
- Deux corrections de ce passage sont à reprendre (ligne Strava, date d'une leçon).
- Le corps d'une PR publique est à relire avant fusion de celle-ci (détail dans le compte rendu privé).

Sources de ce fichier : API REST GitHub (liste des PR et de leurs fichiers, runs Actions), `git log origin/main`,
https://pacevo.fr/version.json, pages officielles Strava relues le 13/11/2026.

> **Reprises faites après cette synthèse, dans le même passage** : ligne Strava réécrite (interdiction confirmée par
> l'API Policy 2026, relue par la routine), date de la leçon FC max corrigée (12/11), « jamais plus haute » et signaux
> ajoutés, deux leçons ajoutées (clause incorporée par renvoi ; visa = bloc tagué). Les visas de @Strategos et de
> @Trésorier sur ces versions corrigées ne sont PAS obtenus : à redemander au prochain passage.

## PR de la semaine

43 PR créées entre le 09/11 et le 13/11, toutes fusionnées (#4 à #46). Aucune n'est ouverte, aucune n'a été fermée
sans fusion. 172 commits sur `main` depuis le 06/11.

Les PR #4 à #6 sont nées de routines avant le branchement des directeurs (09/11 vers 10 h) ; toutes les
autres sont des sessions de Cyprien.

« Mention résumée » = le corps cite une relecture de directeur (« directeur scientifique : HOMOLOGUÉ »,
« tresorier : RENVOYÉ, puis VISA ») sans tag `[@Nom]`, sans VISA ACCORDÉ et sans grille. Cela ne vaut pas visa.

| PR | Pôle | Directeur | Visa dans la description | Verdict | Remarque |
|---|---|---|---|---|---|
| #4 | C | @HeadCoach | NON | [Sans visa] | Routine Coach du 09/11, avant le branchement ; touche `autoPlan.ts` (texte lu par la montre) |
| #5 | C | @HeadCoach | NON | [Sans visa] | `autoPlan.ts` + `planI18n.ts` |
| #6 | F | @Mercator | NON | [Sans visa] | Blog p16, relance manuelle du 07/11, avant le branchement |
| #7 | A | @Strategos | NON | [Sans visa] | Création de la direction (documentation `ops/`, fiches) |
| #8 | F | @Mercator | NON | [Sans visa] | Blog p14, p15 (session) |
| #9 | A | @Strategos | NON | [Sans visa] | Textes de routines appliqués |
| #10 | A | @Strategos | NON | [Sans visa] | Alignement de la direction |
| #11 | D | @Architect | NON | [Sans visa] | Compétence `/deployer` |
| #12 | A | @Strategos | NON | [Sans visa] | `ops/STATE.md` |
| #13 | A | @Strategos | NON | [Sans visa] | Leçons @Plume |
| #14 | E | @Maestro | NON | [Sans visa] | Interface + CSP (aussi @Architect) |
| #15 | E | @Maestro | NON | [Sans visa] | Interface, i18n |
| #16 | E | @Maestro | NON | [Sans visa] | Tableau de bord, i18n, risque de blessure (aussi @HeadCoach) |
| #17 | C | @HeadCoach | NON | [Sans visa] | Prédictions (aussi @Oracle) |
| #18 | C | @HeadCoach | NON | [Sans visa] | `autoPlan.ts` + `planI18n.ts` |
| #19 | C | @HeadCoach | NON | [Sans visa] | `autoPlan.ts`, interface |
| #20 | D | @Architect | NON | [Sans visa] | Tracés de parcours, i18n |
| #21 | D | @Architect | NON | [Sans visa] | Tracés de parcours |
| #22 | E | @Maestro | NON | [Sans visa] | Lettre du lundi |
| #23 | D | @Architect | NON | [Sans visa] | Cache des tracés |
| #24 | E | @Maestro | NON | [Sans visa] | Lettre du lundi |
| #25 | D | @Architect | NON | [Sans visa] | Tracés, `estErreurTransitoire` |
| #26 | E | @Maestro | NON | [Sans visa] | Lettre du lundi |
| #27 | E | @Maestro | NON | [Sans visa] | Lettre du lundi |
| #28 | C | @HeadCoach | NON | [Sans visa] | `autoPlan.ts`, `coach/footings`, `coach/qualityBudget` |
| #29 | E | @Maestro | NON | [Sans visa] | Lettre du lundi |
| #30 | C | @HeadCoach | NON | [Sans visa] | Arrêts relus sur la trace et donnés au coach (aussi @Conductor), i18n |
| #31 | E | @Maestro | NON | [Sans visa] | Décrit le visa @Maestro que demandera la future routine Gazette : aucun verdict dans le corps |
| #32 | D | @Architect | NON | [Sans visa] | Connexion montre, `src/lib/intervals/` |
| #33 | C | @HeadCoach | NON | [Sans visa] | Douleur, `coach/arretsQualite` |
| #34 | C | @HeadCoach | NON | [Sans visa] | Arrêts mémorisés |
| #35 | E | @Maestro | NON | [Sans visa] | Bandeau d'installation, i18n |
| #36 | C | @HeadCoach | NON | Mention résumée (@Trésorier) | Fiches kiné : visa juridique résumé sans grille ; ni @HeadCoach ni @Conductor |
| #37 | C | @HeadCoach | NON | Mention résumée | `autoPlan.ts` + `planI18n.ts`, Kiné |
| #38 | C | @HeadCoach | NON | Mention résumée | `autoPlan.ts` |
| #39 | C | @HeadCoach | NON | [Sans visa] | Santé, interface |
| #40 | C | @HeadCoach | NON | Mention résumée | Questionnaire d'aptitude : touche `legalI18n.ts` (texte légal, aucun @Trésorier) |
| #41 | C | @HeadCoach | NON | Mention résumée | Page « Comment Pacevo calcule », `autoPlan.ts`, i18n |
| #42 | C | @HeadCoach | NON | Mention résumée | FC max sans repli inventé ; contexte envoyé à l'IA (aussi @Conductor) |
| #43 | C | @HeadCoach | NON | Mention résumée | Une seule FC max, une seule VMA. Corps de PR à relire (voir plus bas) |
| #44 | E | @Maestro | NON | [Sans visa] | Bandeau de panne, i18n |
| #45 | E | @Maestro | NON | [Sans visa] | Bandeau, langue du compte |
| #46 | J | @Conductor | NON | [Sans visa] | Langue des textes de l'IA, i18n (aussi @Maestro) |

Verdicts de directeurs rendus dans ce passage (routine Direction du 13/11), sur le diff `ops/` non commité :

| Livrable | Directeur | Verdict | Suite |
|---|---|---|---|
| Leçons de la semaine (`ops/memory/LESSONS_LEARNED.md`) | @Strategos | RENVOYÉ | Corrigé, visa non redemandé ; relu par @Atlas : deux reprises (voir plus bas) |
| `ops/greffier/API-MONTRES.md` | @Trésorier | RENVOYÉ | Corrigé, visa non redemandé ; relu par @Atlas : ligne Strava inexacte (voir plus bas) |

## Renvoyé à un pôle

- **Pôle H (@Greffier, puis visa @Trésorier)** : la ligne Strava de `ops/greffier/API-MONTRES.md` dit que la clause
  sur l'IA n'est « pas retrouvée » dans l'accord 2026 ; l'interdiction n'y est « maintenue que par prudence ».
  - L'accord intègre par renvoi l'« API Policy (2026) » (https://www.strava.com/legal/api_policy), en vigueur au
    1er juin 2026.
  - Sa section 5.3 interdit d'utiliser les données Strava dans toute application d'IA, y compris pour remplir une
    fenêtre de contexte. Sa section 5.4 interdit aussi l'agrégation et l'analytique.
  - Il faut donc écrire : interdiction CONFIRMÉE, sources exactes, lien ajouté. Puis demander à nouveau le visa de
    @Trésorier.
- **Pôle A (@PostMortem, puis visa @Strategos)**, trois reprises dans `ops/memory/LESSONS_LEARNED.md` :
  - Ligne 33 : la rechute (PR #42) date du 12/11/2026, pas du 13/11.
  - Ligne 33 : « VMA… donc plus basse » doit devenir « jamais plus haute ». La PR dit « identique » quand une séance
    dure est dans la fenêtre.
  - 1re leçon du 13/11 : il manque un « Signal : » explicite.
  - Puis demander à nouveau le visa de @Strategos.
- **Toutes les PR de la semaine** : aucun visa au format.
  - Les relectures citées (« directeur scientifique : HOMOLOGUÉ » sur #37, #38, #40, #41, #42, #43 ; « tresorier :
    VISA » sur #36) doivent, à l'avenir, être collées telles quelles : tag, verdict, grille, « Ce que je n'ai pas pu
    vérifier ».
  - Rappel adressé aux sessions qui ouvrent des PR, à décider par Cyprien : les directeurs ne sont pas obligatoires
    hors routines.
- **PR #43 (Cyprien)** : la section « Mesure en production » du corps de la PR est à relire et à anonymiser ; détail dans le compte rendu privé.

## Dépendances entre pôles

- **Texte du plan → montre (@Architect)** : #4, #5, #18, #19, #28, #37, #38, #40 et #41 modifient
  `src/lib/ai/autoPlan.ts` ; #5, #18 et #37 modifient aussi `planI18n.ts`. La montre analyse la prose française
  (`src/lib/watch/intervals.ts`). @Architect n'apparaît sur aucune d'elles.
- **Interface en 5 langues (@Maestro)** : #15, #16, #20, #30, #35, #37, #40, #41, #43, #44, #45 et #46 touchent des
  fichiers i18n. Aucun visa @Maestro.
- **Fonctions embarquées (@Conductor)** : #30 (arrêts donnés à l'analyse), #36 et #37 (Kiné), #42 et #43 (contexte
  envoyé à l'IA, analyse de séance), #46 (langue des textes de l'IA). Aucun visa @Conductor.
- **Texte légal (@Trésorier)** : #40 modifie `src/app/legalI18n.ts` sans @Trésorier. #36 a une relecture juridique
  résumée, et des points y sont laissés à un juriste avant toute signature.
- **Données de coureurs agrégées (@Oracle)** : #17 (prédictions) ; #42 et #43 (mesures en production, en lecture
  seule). Aucun visa @Oracle.
- **Règle FC max / VMA des leçons (@HeadCoach)** : suggérée par @Strategos, à faire homologuer sur la leçon corrigée.
- **Strava, API Policy 2026, sections 5.3 et 5.4 (@Trésorier, @Architect, et @Alliance pour @Trophy)** : vérifier
  qu'aucune séance venue de Strava, relayée par intervals.icu, n'atteint Gemini. La section 5.3 couvre aussi les
  données dérivées. Non vérifié ici.
- **Garmin (Cyprien, @Maestro)** :
  - `ops/CONSTITUTION.md` (correction 6) et `.claude/agents/maestro.md` (ligne 49) disent encore « Garmin a
    suspendu ».
  - La page officielle relue le 13/11 ne le dit plus ; la reprise des demandes n'est pas confirmée par un texte daté.
  - Signalé sans modification : la correction 6 est un texte de Cyprien.

## Passages de routines suspects

- **Journaux des routines cloud non lus** : `@Atlas` n'a pas accès à `get_run_log`. Aucun passage ne peut être classé
  « refus pour limite d'usage » ou « vrai RAS ».
- **Bugs (6 h et 23 h, avec @Architect depuis le 09/11)** : huit passages prévus selon l'horaire de `ops/STATE.md`,
  du 09/11 23 h au 13/11 6 h, et aucune PR « Bugs ». Il faut lire le journal : RAS ou refus. Le premier visa
  @Architect n'est toujours pas prouvé.
- **Blog sujets (lundi 3 h 30, avec @Mercator)** : passage du 10/11 non visible d'ici, aucune PR. Journal à lire.
- **Courrier (tâche locale, avec @Chancelier depuis le 10/11)** : invisible d'ici. Premier visa @Chancelier non
  prouvé.
- **Pas encore dus** : Gazette (1er passage le 15/11 à 22 h 30), Blog article (15/11 à 3 h), Coach (16/11 à 5 h),
  Sécurité et veille (05/12).
- **Direction** : ce passage est le premier.
  - @Strategos et @Trésorier ont rendu RENVOYÉ, et leurs corrections n'ont pas été soumises à nouveau.
  - Le passage à « ACTIF (dans Direction) » de @Atlas, @Strategos et @Trésorier attend la lecture du journal de ce
    passage.
- **GitHub Actions** : 13 workflows depuis le 06/11, 0 échec.
  - Sauvegarde des données réussie le 08/11 ; prochaine attendue le dimanche 15/11.
  - Vigie : dernier succès le 13/11 à 01:58 UTC.

## Tâches À RATTRAPER et BLOQUÉES

- **À RATTRAPER** : aucune connue. Les tâches locales (@Concierge, @TimeMachine) sont invisibles depuis le cloud :
  leur état n'est pas vérifié.
- **BLOQUÉE** : pas de sauvegarde quotidienne côté hébergeur tant que Supabase est sur l'offre gratuite. Passage à
  l'offre Pro à décider (Cyprien). La sauvegarde hebdomadaire chiffrée sur le Mac couvre l'intervalle.

## Ce qui attend le GO de Cyprien

- **Déploiement** : la production sert 96f288c1 (fusion de #45), `main` est à ff51926 (fusion de #46). La prod a une
  fusion de retard. Procédure `/deployer`.
- **PR #43** : relire et anonymiser la section « Mesure en production » de son corps.
- **PR Direction du 13/11** (documentation `ops/`) : à fusionner après la reprise de la ligne Strava et des leçons, et
  les nouveaux visas de @Trésorier et @Strategos.
- **Garmin** : décider s'il faut reformuler la correction 6 de `ops/CONSTITUTION.md` et `.claude/agents/maestro.md`
  (ligne 49), avec @Maestro.
- **Visas des PR de session** : dire si les PR ouvertes en session doivent aussi porter le visa de leur directeur
  (aujourd'hui, seules les routines y sont tenues).
- **Statuts « ACTIF (dans Direction) »** de @Atlas, @Strategos et @Trésorier, après lecture du journal de ce passage.
- **Offre Pro de Supabase** (sauvegarde quotidienne) : décision au lancement.

## Pour @Nexus (une ligne)

- Première synthèse Direction, RENVOYÉ.
  - 43 PR fusionnées (#4 à #46), aucune avec un visa de directeur au format ; #31 n'en porte pas.
  - À reprendre : la ligne Strava (interdiction IA CONFIRMÉE par l'API Policy 2026, section 5.3) et la date de la
    leçon FC max (12/11).
  - Corps de la PR #43 à relire et anonymiser (détail privé).
  - La prod a une fusion de retard (#46).
  - Journaux des routines non lus : aucun directeur ne passe ACTIF sur preuve cette semaine.