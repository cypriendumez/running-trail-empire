# État de l'équipe d'agents Pacevo

*Tenu par `@Nexus`. Mis à jour le 01/01/2027 (routine Direction du vendredi, relevé par commandes) ; auparavant le 25/12/2026 ; auparavant le 18/12/2026 ; auparavant le 14/12/2026 (routine Direction du lundi, qui remplace le passage du vendredi 11/12 resté sans trace ; relevé par commandes ci-dessous, point de `@Nexus`) ; auparavant le 04/12/2026 vers 6 h (routine Direction : relevé corrigé par `@Atlas`, revérifié par commandes par `@Nexus`) ; auparavant le 27/11/2026 (routine Direction) et le 13/11/2026 à 7 h ; retouché en session le 16/11/2026 (production, PR #47, #51, #54, #55 et #56) et le 19/11/2026 (contrôle des agents : journaux des routines, tâches du Mac, GitHub Actions). Chaque ligne dit ce qui TOURNE VRAIMENT,
pas ce qui est prévu : un agent écrit dans la constitution mais sans routine planifiée n'existe pas.*

> ⚠️ **Dépôt PUBLIC** (`cypriendumez/running-trail-empire`). Rien de personnel, de comptable ni
> de sécurité non corrigée ici : mails, factures, papiers, briefings et sauvegardes vivent
> UNIQUEMENT dans `~/Desktop/Pacevo/` (hors git). `.gitignore` bloque ces dossiers sous `ops/`.

## Relevé du 01/01/2027 (routine Direction, commandes de ce passage)

- **Calendrier** : début d'activité aujourd'hui, 01/01/2027.
- **Production** : pacevo.fr sert `60a7627e` (`version.json`), la tête de `main` (fusion de #352, le 01/01). Pas de retard de code.
- **PR créées depuis le passage du 25/12** : 46 (#308 à #353), dont 44 fusionnées, #329 et #353 ouvertes. Aucune fermée sans fusion.
- **PR ouvertes (13)** : #65 (39 j), #66 (38 j), #73 (34 j, branche de ce passage), #112 (32 j), #146 (26 j), #182 (25 j), #195, #196, #197 (17 j), #207 (17 j), #228 (11 j) : en attente de Cyprien depuis plus de 7 jours, file bloquée. #329 (Gazette du 28/12, date passée), #353 (Blog, « [À REVOIR] »). #196 est en conflit avec `main`.
- **Blog** : trois PR ouvertes sur le seuil lactique (#197, #207, #353) : en garder une au plus.
- **Routines** : passages prouvés par une PR ou un bilan : Gazette (#329, 27/12), Cartographe (bilan du 30/12 sur #196, BLOQUÉ pour l'import), Dossard (bilan du 31/12 sur #195, FAIT en partie), Blog (#353, 01/01). Aucune trace de Coach ni de Bugs depuis le 25/12, ni de Blog sujets du 28/12 : ni prouvé ni infirmé depuis le cloud.
- **GitHub Actions** (24 workflows) : les 5 derniers passages des tâches planifiées ont réussi, à l'exception des échecs déjà relevés le 15/12 (`newsletter-weekly`) et le 21/12 (Haute-Loire). `sauvegarde` réussie le 31/12 (lancée à la main ; dernier passage planifié réussi le 27/12), `newsletter-weekly` le lundi 28/12 à 17:07 UTC, `sync-coach` le 01/01 à 03:42 UTC, `vigie` le 01/01 à 03:28 UTC. GitHub espace toujours les planifications de 30 min de plusieurs heures.
- **Liaisons montres** : depuis le 31/12, une clé API intervals.icu collée est refusée (`DATE_FIN_CLES_API`) ; les coureurs concernés doivent autoriser Pacevo (OAuth). Leur nombre n'est pas lisible depuis le cloud.
- **Sécurité et confidentialité** : les 2 points du passage du 25/12 ne sont pas relisibles par ce passage (compte-rendu privé d'alors) : état inconnu. Ce passage : 1 point de sécurité : détail dans le compte-rendu privé.
- **`@Concierge` et `@TimeMachine`** : tâches du Mac, invisibles depuis le cloud ; état inchangé faute de preuve.

## Relevé du 25/12/2026 (routine Direction, commandes de ce passage)

- **Production** : pacevo.fr sert `96e34780` (`version.json`), la tête de `main` (fusion de #307, le 25/12 à 2 h 06). Pas de retard de code.
- **PR créées depuis le passage du 18/12** : 90, dont 88 fusionnées, #228 ouverte et #275 fermée sans fusion (remplacée par #301, une règle plus courte, selon son commentaire).
- **PR ouvertes (11)** : #65 (32 j), #66 (31 j), #73 (27 j, branche de ce passage), #112 (25 j), #146 (20 j), #182 (18 j), #195, #196 et #197, #207 (10 j) : en attente de Cyprien depuis plus de 7 jours, file bloquée. #228 (Gazette du 21/12, 4 j) : date passée.
- **Routines** : passages prouvés par une PR ou un bilan : Gazette (#228, 20/12), Cartographe (bilan du 23/12 sur #196), Dossard (bilan du 24/12 sur #195). Aucune trace de routine Coach, Bugs ni Blog depuis le 18/12 : ni prouvé ni infirmé depuis le cloud.
- **GitHub Actions** (24 workflows) : le dernier passage de chacun a réussi. Deux échecs depuis le 18/12, chacun suivi d'une relance manuelle réussie : NextRun (19/12) et relecture de la Haute-Loire (21/12). `sauvegarde` réussie le 20/12, `sync-coach` le 25/12 à 02:58 UTC, `vigie` le 25/12 à 02:39 UTC. `newsletter-weekly` réussie le lundi 21/12 à 15:57 UTC.
- **Polar** : liaison directe en ligne depuis le 24/12 (#304, #306) ; #304 dit la migration 061 exécutée.
- **Sécurité et confidentialité** : 2 points relevés par ce passage : détail dans le compte-rendu privé.
- **`@Concierge` et `@TimeMachine`** : tâches du Mac, invisibles depuis le cloud ; état inchangé faute de preuve.

## Relevé du 18/12/2026 (routine Direction, commandes de ce passage)

- **Production** : pacevo.fr sert `716d8558` (`version.json`), la tête de `main` (fusion de #217, le 17/12 à 13 h 36). Pas de retard de code.
- **PR fusionnées depuis le 14/12** : #198 à #206 et #208 à #217, toutes ouvertes en session par Cyprien. Aucune fermée sans fusion.
- **PR ouvertes (10)** : #65 (26 j), #66 (25 j), #73 (21 j, branche de ce passage), #112 (19 j), #146 (13 j), #182 (12 j) : file bloquée, en attente de Cyprien depuis plus de 7 jours. Plus #195 (`@Dossard`), #196 (`@Cartographe`), #197 et #207 (Blog, deux PR sur le même article `p19`, verdicts contraires de `@Mercator` sur la photo).
- **Routines** : passages prouvés par une PR ou un bilan : Cartographe (16/12), Dossard (17/12), Blog (15/12). Aucune trace de Coach, Gazette ni Bugs cette semaine : ni prouvé ni infirmé depuis le cloud.
- **GitHub Actions** (22 workflows, 5 derniers passages) : tous réussis sauf `newsletter-weekly` : étape « Envoyer le plan de la semaine » en échec le 15/12 à 02:28 UTC (GitHub a lancé le lundi 06:30 UTC un mardi ; la route répond `skippedGlobal`) : **le plan de la semaine du 14/12 n'est parti à personne**. Décision de Cyprien (envoi aux coureurs). `sauvegarde` réussie le 13/12 (dans les 8 jours), `sync-coach` le 18/12 à 02:03 UTC, `vigie` le 18/12 à 02:47 UTC.
- **Montres** : relevé `@Greffier` du 18/12, VISA `@Trésorier` ACCORDÉ ; COROS illisible (HTTP 403).
- **`@Concierge` et `@TimeMachine`** : tâches du Mac, invisibles depuis le cloud ; état inchangé faute de preuve.

## Relevé du 14/12/2026 (routine Direction, commandes de ce passage)

- **Production** : pacevo.fr sert `8310cedf` (`version.json`), la tête de `main` (fusion de #194, le 07/12 à 19 h 34). Aucun commit sur `main` depuis 7 jours : rien n'a été fusionné entre le 07/12 et le 14/12. Pas de retard de code.
- **PR ouvertes (6), toutes en attente de Cyprien depuis plus de 7 jours : file bloquée** : #65 (Gazette du 23/11, brouillon « [Sans visa] », 22 jours), #66 (Coach du 23/11, brouillon « [Sans visa] », 21 jours), #73 (Direction du 27/11, 17 jours : c'est la branche de ce passage), #112 (Gazette du 30/11, 15 jours), #146 (Sécurité et veille du 05/12, 9 jours), #182 (Gazette du 07/12, brouillon « [Sans visa] », 8 jours).
- **PR fusionnées depuis le 07/12** : #184 à #194 et #115 le 07/12 (toutes des sessions de Cyprien, sauf #115 « [À REVOIR] » et #188, studio vidéo) ; aucune depuis. Aucune PR fermée sans fusion cette semaine.
- **Routines** : seule trace d'une routine cette semaine : Gazette (#182, 06/12 au soir). Aucune PR « Coach : », « Bugs : », « Blog : » ni de `@Cartographe` ou `@Dossard` depuis le 07/12 : leur passage n'est ni prouvé ni infirmé depuis le cloud (journaux illisibles, limite hebdomadaire possible) ; état inchangé, à lire par Cyprien.
- **GitHub Actions** (19 workflows, 5 derniers passages de chacun) : tous réussis, y compris `sync-coach` (14/12 05:32 UTC), `vigie` (14/12 08:03 UTC) et `sauvegarde` (13/12 17:58 UTC, dans les 8 jours). `appli-ios` et `appli-android` : dernier passage le 03/12 (sur PR, normal). Aucun échec.
- **`@Concierge` et `@TimeMachine`** : tâches du Mac, invisibles depuis le cloud ; état inchangé faute de preuve.

## Calendrier

- **Entreprise immatriculée au RNE le 10/12/2026, SIREN obtenu ; début d'activité le 1er janvier 2027.** (L'ancien
  calendrier, dépôt en mars et début au 1er avril 2027, est abandonné depuis le 26/11/2026.)
- Échéances, barèmes et sources : `ops/greffier/REGLES-MICRO.md`. Aucune date n'est
  recopiée ici. Rappels planifiés sur le Mac de Cyprien : 01/01,
  15/01/2027, puis chaque trimestre.
- Suunto n'est plus bloqué par l'absence de SIREN. Garmin : accès ouvert le 24/12/2026 (`src/lib/garmin/oauth.ts`).
- Depuis le 01/01/2027, les lignes de `REGLES-MICRO.md` (vérifiées le 22/12/2026) se relisent à la source avant de servir, barèmes 2027 compris : à faire en janvier.

## Ce qui tourne réellement

**Routines cloud (claude.ai), toutes la NUIT** : elles partagent la limite d'usage des 5 heures
avec les sessions de Cyprien ; en journée, 8 passages sur 10 étaient refusés (07-08/11/2026).
Leurs journaux (`list_runs`, `get_run_log`) ne sont pas lisibles depuis une routine : un passage
sans PR ni rapport n'est classé ni « RAS » ni « refus » tant que Cyprien n'a pas lu le journal.

**Contrôle du 19/11 (journaux lus en session) : la limite HEBDOMADAIRE a coupé l'équipe du 17/11 au
soir au 19/11 à 12 h.** Journal : `rate_limit: rejected (seven_day)`, passage arrêté en une seconde. Touchés :
Bugs (17/11 23 h, 18/11 6 h et 23 h, 19/11 6 h : les quatre ont duré une dizaine de secondes ; journaux lus
pour 17/11 23 h et 19/11 6 h) et le courrier de `@Concierge` (19/11, aussi le 11/11). Les routines de nuit sont
les premières à tomber quand les sessions de la semaine ont consommé la limite : un passage de moins de
30 s est un refus, pas un RAS. Les 7 routines d'alors étaient actives (`RemoteTrigger list`, 19/11) ; Cartographe s'y ajoute le 28/11.

| Routine | Agents | Quand (heure de Paris) | Modèle |
|---|---|---|---|
| Bugs Pacevo | `@Sweeper` (+ visa `@Architect` depuis le 09/11, à prouver) | tous les jours, 6 h et 23 h | Sonnet 5.6 (depuis le 23/12/2026 ; avant : Sonnet 5.5) |
| Blog Pacevo, un article sourcé | `@Plume` (+ visa `@Mercator` depuis le 09/11, à prouver) | le 1er et le 15, 3 h | Opus 5 |
| Blog Pacevo, sujets | `@Plume` (+ visa `@Mercator` depuis le 09/11, à prouver) | lundi 3 h 30 | Sonnet 5.6 (depuis le 23/12/2026 ; avant : Sonnet 5) |
| Coach Pacevo | `@Sparring`, `@SafeRun` (+ visa `@HeadCoach` depuis le 09/11, à prouver) | lundi 5 h | Opus 5.5 |
| Direction Pacevo | `@Nexus`, `@PostMortem`, `@Greffier` (+ `@Atlas`, `@Strategos`, `@Trésorier`, appelés les 13/11, 27/11, 04/12, 14/12, 18/12, 25/12 et 01/01) | vendredi 6 h | Sonnet 5.6 (depuis le 23/12/2026 ; avant : Sonnet 5.5) |
| Gazette Pacevo, édition de la lettre (demandée le 10/11 ; passages prouvés par les PR #51 du 15/11, #65 du 22/11, #112 du 29/11, #182 du 06/12, #228 du 20/12 et #329 du 27/12) | `@Gazette` (+ visa `@Maestro`) : une PR, Cyprien fusionne | dimanche 22 h 30 | Opus 5.5 |
| Sécurité et veille Pacevo | `@Bunker`, `@Vault`, `@Radar` (+ contrôle de la sauvegarde publique ; + visas `@Architect` et `@Mercator` depuis le 09/11, à prouver) | le 5 du mois, 4 h | Sonnet 5.6 (depuis le 23/12/2026 ; avant : Sonnet 5.5) |
| Cartographe Pacevo (créée le 28/11/2026, passages prouvés par ses bilans sur #196 : 16/12, 23/12 et 30/12) | `@Cartographe` n°82 (+ visas `@Trésorier` et `@Oracle`) : parcours de sources à licence ouverte en PR, Cyprien fusionne | mercredi 2 h | Fable 5.2 |
| Dossard Pacevo (créée le 29/11/2026, passages prouvés par ses bilans sur #195 : 17/12, 24/12 et 31/12) | `@Dossard` n°83 (+ visas `@Trésorier` et `@Oracle`) : relit les constats de l'audit hebdomadaire du calendrier des courses (tâche GitHub du mardi), propose ses corrections et ses sources légales en PR, Cyprien fusionne | jeudi 2 h | Opus 5.5 |

**Tâches locales (Mac de Cyprien, app Claude)** : elles écrivent dans `~/Desktop/Pacevo/`, ce
qu'une routine cloud ne peut pas faire. Leur état n'est pas visible depuis le cloud.

| Tâche | Agent | Quand |
|---|---|---|
| Courrier du matin | `@Concierge` (+ visa `@Chancelier` depuis le 09/11, à prouver) | tous les jours, 8 h |
| Sauvegarde chiffrée de la base | `@TimeMachine` | dimanche 11 h |

**Tâches GitHub Actions** (suivies dans /admin › Automatisation) : synchro du coach, sauvegarde
hebdomadaire des tables publiques (dimanche 03 h 20), newsletter, veille des courses. Au 04/12 :
17 workflows, les 100 derniers passages depuis le 27/11 tous réussis ; sauvegarde publique réussie le 29/11
(12:08 UTC) ; lettre du 30/11 partie (ordre automatique, la PR #112 n'étant pas fusionnée) ; `@Vigie` réussie le
03/12 à 04:23 UTC. Les workflows des applis iPhone et Android n'ont tourné que sur `pull_request` : rien n'est parti vers les stores.
`@Vigie` (`vigie.yml`) sonde pacevo.fr : demandé toutes les 30 min, mais GitHub ne lance les
planifications de ce dépôt que toutes les 3 à 4 heures (mesuré le 09/11 : 2 passages planifiés en
15 h, comme `sync-coach`). Ce trou est comblé depuis le 09/11 par **UptimeRobot** (offre gratuite,
compte de Cyprien, alertes par mail) : deux sondes toutes les 5 min, l'accueil
https://pacevo.fr (HTTP 200) et https://pacevo.fr/version.json (alerte si « commit » disparaît).

**Production** (13/11) : pacevo.fr sert 96f288c1 (fusion de #45), `main` est à ff51926 (fusion de
#46). Une fusion de retard, déploiement sur GO de Cyprien (`/deployer`).
**Production au 16/11** (relevé en session, 15 h 40) : pacevo.fr sert `8476e160`, la tête de `main` avant
la fusion de la PR #54. Plus de retard de code.
**Production au 19/11** (relevé en session) : pacevo.fr sert `24637bab`, la tête de `main` (#57 à #61 en ligne).
**Production au 23/11** (relevé en session) : pacevo.fr sert `5a536813`, la tête de `main` depuis le 20/11 (#63, #64 en ligne).
**Production au 26/11 au soir** (relevé en session) : pacevo.fr sert `04b650c0` (#67, #68, #70 en ligne).
**Production au 27/11** (routine Direction) : pacevo.fr sert `87a983e8` = tête de `main` (#72 en ligne).
**Production au 04/12** (routine Direction, `pacevo.fr/version.json` relu le 04/12, commit daté du 03/12 à 23 h 59) :
pacevo.fr sert `59550a83` = tête de `main` (fusion de la PR #140). Aucun retard ce jour-là.
**Production au 25/12** (routine Direction) : pacevo.fr sert `96e34780` = tête de `main` (#307 en ligne).
**Production au 01/01/2027** (routine Direction) : pacevo.fr sert `60a7627e` = tête de `main` (#352 en ligne). **Aucun retard, rien à déployer.**

**Relevé du 04/12 (routine Direction, corrigé par `@Atlas`, revérifié par `@Nexus`)** : 258 commits sur `main` depuis le
27/11 (65 en première parenté). PR #74 à #140 fusionnées, sauf #112 et #115 (65 PR) ; aucune fermée sans fusion. PR
ouvertes : #65 et #66 (brouillons « [Sans visa] », ouverts depuis 12 et 11 jours), #73 (Direction du 27/11, qui porte aussi ce
passage), #112 (Gazette du 30/11, date passée), #115 (« [À REVOIR] », catalogue des courses et routine `@Dossard`). Toutes les
PR de la semaine viennent de sessions de Cyprien, sauf #73 et #112. Le relevé brut de la routine (« environ 35 commits »,
« #109 à #140 ») était lu sur une première page tronquée : leçon du 04/12.
**Passage Direction du 04/12** : branche `direction/2026-11-27` (PR #73), synthèse de `@Atlas` dans `ops/ATLAS_SYNC.md`
(verdict RENVOYÉ), en-tête de `ops/greffier/API-MONTRES.md` relu par `@Greffier` le 04/12, trois leçons ajoutées par
`@PostMortem`. **La PR #73 ne se fusionne avec ce passage que sur GO de Cyprien.**

## Vague 1 : 12 agents sur 12 en place

| # | Agent | État | Preuve / remarque |
|---|---|---|---|
| 1 | `@Nexus` | **EXÉCUTÉ** | 13/11, 27/11, 04/12, 14/12, 18/12, 25/12 et 01/01 (Direction) : ce fichier et le point de 2 minutes, faits du relevé revérifiés par commandes (PR par l'API REST, production, Actions, `git log --since`). Aucune trace d'un passage le 20/11. |
| 3 | `@Sparring` | **EXÉCUTÉ** | 09/11 (5 h) : PR #4 fusionnée et en ligne. 16/11 (5 h) : profil 7 éprouvé, PR #54 ; défaut de reprise corrigé par #57 (voir « BLOQUÉES », point 8). 23/11 (5 h) : PR #66 en brouillon sans visa (point 11). Lundis du 30/11 au 28/12 : ni PR ni trace, journaux non lus. |
| 7 | `@SafeRun` | **EXÉCUTÉ** | 16/11 (Coach) : `kine.crash`, `douleurs-course` et `sante` verts ; Kiné IA toujours retiré ; rien à corriger (PR #54). Lundis du 30/11 au 28/12 : passages Coach sans trace, journaux non lus. |
| 8 | `@Sweeper` | **EXÉCUTÉ** | 08/11 : pacevo.fr joignable depuis le cloud, aucun défaut sur 24 h. Journal du 16/11 à 23 h lu le 19/11 : vrai RAS. Du 17/11 à 23 h au 19/11 à 6 h : quatre passages refusés par la limite hebdomadaire. Depuis le 20/11 (relevé jusqu'au 01/01/2027) : aucune PR « Bugs », journaux non lus. |
| 9 | `@Bunker` | **EXÉCUTÉ** | 08/11 : 23 → 9 failles de dépendances, Next.js 16.4.5, déployé. Restent `zod` (importé nulle part) et la chaîne ESLint (non utilisée). 05/12 : `next` 16.5.0 proposé dans #146, non fusionnée. Prochain passage : 05/01/2027. |
| 10 | `@Vault` | **EXÉCUTÉ** | 05/12 (Sécurité et veille, PR #146, ouverte) : points de sécurité de la base relevés ; détail dans le compte rendu privé de la routine, jamais dans le dépôt. Lecture seule. |
| 21 | `@Plume` | **EXÉCUTÉ** | 09/11 : PR #6 fusionnée et en ligne. 15/11 (3 h) : PR #50 « Le sommeil », visa `@Mercator` ACCORDÉ, fusionnée. Blog sujets du 16/11 (journal lu le 19/11) : RENVOYÉ puis VISA ACCORDÉ à 5 sujets. Blog sujets du 23/11 et du 30/11, Blog article du 01/12 : aucune PR, journaux non lus. 14/12 et 15/12 : PR #197 et #207, ouvertes. 01/01/2027 : PR #353, brouillon « [À REVOIR] [Sans visa] », même sujet que les deux précédentes, RENVOYÉ deux fois par `@Mercator` (voir « BLOQUÉES », point 16). |
| 26 | `@Radar` | **EXÉCUTÉ** | 05/12 (Sécurité et veille, PR #146, ouverte) : `ops/veille/2026-12.md` (tarifs publics de concurrents ; certains sites illisibles). Non fusionnée. |
| 34 | `@Greffier` | **EXÉCUTÉ** | 13/11 (Direction) : `ops/greffier/API-MONTRES.md` mis à jour (Strava : interdiction IA confirmée). 27/11 : en-tête relu par mots-clés (COROS : HTTP 403). 04/12 : en-tête relu (HTTP 200 sur Garmin, Suunto, Polar et l'API Policy Strava) ; visa `@Trésorier` BLOQUÉ pour la 2ᵉ fois (voir « BLOQUÉES », point 9). 25/12 : relevé des marques et ligne Polar (liaison directe en ligne) ; visa `@Trésorier` RENVOYÉ, corrections recopiées telles quelles, ce qui vaut ACCORDÉ selon lui. 01/01/2027 : relevé des marques (HTTP 200 sur Garmin, Suunto, Polar et Strava ; COROS 403 ; intervals.icu refusé) et ligne Garmin remise à jour ; visa `@Trésorier` RENVOYÉ avec six corrections, recopiées telles quelles, même règle. |
| 48 | `@TimeMachine` | **EXÉCUTÉ** | 08/11 : 1re sauvegarde chiffrée complète de la base, relue et recomptée. Tâche locale chaque dimanche. **Le passage du 15/11 n'a rien produit** (aucune archive, aucune trace de passage dans l'app, cause inconnue) : 11 jours sans sauvegarde privée. Relancé en session le 19/11 : archive du 19/11 VALIDE (51 tables, 20 184 lignes, 12 comptes, 8,9 Mo), 2 archives gardées ; `journal.md` créé dans le dossier des sauvegardes (hors dépôt) pour voir un dimanche manqué. Passage du 22/11 non constaté (Mac, invisible depuis le cloud). |
| 61 | `@Concierge` | **EXÉCUTÉ** | 09/11 (8 h 05, 1er passage) : 9 fils classés, 1 brouillon propre (trou « à compléter » au lieu d'inventer), 0 envoi, briefing écrit dans `~/Desktop/Pacevo/`. Du 09/11 au 19/11 (relevé sur le Mac) : 8 passages réussis sur 11 jours ; échecs les 11/11 et 19/11 (limite hebdomadaire), aucun passage les 14, 15 et 18/11, plusieurs passages tardifs (Mac éteint ou en veille à 8 h, probablement). Courrier du 19/11 relancé en session. Le connecteur ne voit pas le Spam. Depuis le 20/11 : non constaté (Mac). |
| 64 | `@PostMortem` | **EXÉCUTÉ** | 13/11 et 27/11 (Direction) : leçons ajoutées (voir les passages précédents). 04/12 (Direction) : trois leçons (clone superficiel et « no merge base » ; BLOQUÉ répété de `@Trésorier` ; relevé hebdomadaire tronqué par la pagination). `@Strategos` a RENVOYÉ la première, texte corrigé, visa non redemandé ; la troisième n'est couverte par aucun visa (voir « BLOQUÉES », point 13). 25/12 : leçons de la semaine ajoutées ; visa `@Strategos` RENVOYÉ, corrigé, non redemandé. 01/01/2027 : leçons de la semaine ajoutées ; visa `@Strategos` RENVOYÉ (trois leçons adoptées, trois à corriger), corrigées, visa non redemandé. |

## Direction (créée le 09/11/2026) : 11 unités définies + `@Cartographe` (n°82), passages Direction les 13/11, 27/11, 04/12, 14/12, 18/12, 25/12 et 01/01

Organigramme, rattachements et statuts : `ops/direction/README.md` (source unique, gardée par
`tests/organigramme.test.ts`) ; fiches : `.claude/agents/` (sous-agents en lecture seule, modèle `opus`) ; textes à
ajouter aux routines : `ops/direction/routines/`. Chaîne : agent → directeur de pôle → `@Atlas` → `@Nexus` → Cyprien.
Aucune routine ni quota en plus : un directeur relit dans le passage de son agent, seulement s'il y a une PR ou un
rapport (seule exception : la routine Cartographe, correction 16). Statut honnête : « DÉFINI » tant qu'aucune routine n'appelle le sous-agent ; « ACTIF (dans …) » après un
premier passage prouvé (`list_runs`, `get_run_log`). Textes appliqués le 09/11/2026 vers 10 h avec le GO de Cyprien.

**Premier bilan (`ops/ATLAS_SYNC.md`, 13/11) : RENVOYÉ.** Les 43 PR fusionnées depuis le 09/11 (#4 à #46) n'ont
aucun visa de directeur au format exigé.

**Deuxième bilan (semaine du 20 au 27/11) : RENVOYÉ.** Aucune PR de #63 à #72 n'a de visa au format ; #65 et #66 renvoyés deux fois ; #72 et la politique de confidentialité (corrigée depuis, le 03/12) ; visa `@Trésorier` BLOQUÉ ; passage Direction du 20/11 sans trace.

**Troisième bilan (semaine du 27/11 au 04/12) : RENVOYÉ.** Aucune des 68 PR créées (#73 à #140) n'a de visa au format
(tag, verdict, grille, « Ce que je n'ai pas pu vérifier », « Pour @Atlas ») ; sept citent un directeur en mention résumée ;
#112 porte « VISA ACCORDÉ » de `@Maestro` sans grille. #115 annonce une routine `@Dossard` (n°83) et un agent `@Themis`
(n°84) hors constitution. Selon `@Atlas`, #100 (relecture « ÉCHOUE ») et #102 (3ᵉ verdict `@Trésorier` RENVOYÉ, qui crée
`@Cartographe`) ont été fusionnées par le compte propriétaire : c'est la décision de Cyprien, rapportée sans être jugée.
Dépendances non relues : `@Architect` sur #74, #98, #121, #134 (`autoPlan.ts`) ; `@Maestro` sur 43 PR qui touchent l'i18n ;
`@Conductor` sur les fonctions IA et les applis ; `@Trésorier` sur 14 PR de texte légal ou de prix ; `@Oracle` sur les parcours.

**Bilan de la semaine du 25/12 au 01/01 : RENVOYÉ** (bilans du 14/12, du 18/12 et du 25/12, RENVOYÉS aussi : `ops/ATLAS_SYNC.md`).
Aucune des 46 PR créées (#308 à #353) n'a de visa au format ; 27 citent un directeur en résumé, 19 n'en citent aucun.
Dépendances non relues : `@Architect` sur la montre (#323) ; `@Trésorier` sur les prix et textes légaux (#312, #313, #315, #348) ;
`@Oracle` et `@Trésorier` sur les sources de courses (#343, #345, #348) ; `@Conductor` sur l'IA (#315, #332).

| # | Agent | Rôle | État | Routine (premier passage à prouver) |
|---|---|---|---|---|
| 1 | `@Nexus` | directeur général délégué, bras droit | ACTIF | Direction ; passages comme sous-agent `nexus` les 13/11, 27/11, 04/12, 14/12, 18/12, 25/12 et 01/01 |
| 71 | `@Atlas` | directeur adjoint des opérations, bras gauche | DÉFINI, branché le 09/11 ; appelé les 13/11, 27/11, 04/12, 14/12, 18/12, 25/12 et 01/01 (synthèses rendues, RENVOYÉ les sept fois ; relevé du 04/12 corrigé par lui) | Direction (vendredi) ; ACTIF après lecture d'un journal Direction |
| 72 | `@Strategos` | pôle A, stratégie et qualité des agents | DÉFINI, branché le 09/11 ; appelé les 13/11, 27/11, 04/12, 14/12, 18/12, 25/12 et 01/01 (RENVOYÉ aux cinq derniers passages, textes corrigés, visas non redemandés) | Direction ; ACTIF après lecture d'un journal Direction |
| 73 | `@Chancelier` | pôle B, secrétaire général | DÉFINI, branché le 09/11 | Courrier (Mac, 8 h), après `@Concierge` ; non visible depuis le cloud |
| 74 | `@HeadCoach` | pôle C, directeur scientifique | DÉFINI, branché le 09/11 ; appelé le 16/11 (visas recopiés dans #54) et le 23/11 (deux RENVOYÉ dans #66) ; aucun visa au format sur #74, #113, #117, #120 ; accord cité en résumé dans les PR de session du coach du 25/12 au 01/01, sans visa au format | Coach (lundi 5 h), avant la PR ; ACTIF après lecture du journal du 16/11 |
| 75 | `@Architect` | pôle D, technique et sécurité | DÉFINI, branché le 09/11 | Bugs (6 h, 23 h) et Sécurité et veille (le 5) ; aucun visa prouvé |
| 76 | `@Maestro` | pôle E, produit et design | DÉFINI ; appelé dans la Gazette (#51 BLOQUÉ ; #65 deux RENVOYÉ ; #112 VISA ACCORDÉ sans grille ni « Pour @Atlas » ; #182 deux RENVOYÉ ; #228 RENVOYÉ puis ACCORDÉ, en résumé ; #329 deux RENVOYÉ) | Gazette (dimanche 22 h 30) ; à la demande sur toute PR d'interface |
| 77 | `@Mercator` | pôle F, marketing | ACTIF (Blog) : visa dans la PR #50 (15/11) et dans le journal des sujets du 16/11, lu le 19/11 ; #353 (01/01/2027) deux RENVOYÉ | Blog (le 1er et le 15, lundi) et Sécurité et veille (rapport de `@Radar`, le 05/12) |
| 78 | `@Alliance` | pôle G, commercial et partenariats | DÉFINI | avec son pôle (en attente) ; à la demande |
| 79 | `@Trésorier` | pôle H, finance et juridique | DÉFINI, branché le 09/11 ; appelé le 13/11 (RENVOYÉ), le 27/11 et le 04/12 (BLOQUÉ les deux fois : aucun accès web ; le reste de sa grille PASSE le 04/12), le 14/12 (RENVOYÉ), le 18/12 (ACCORDÉ), le 25/12 (RENVOYÉ, corrigé), le 01/01 (RENVOYÉ, six corrections recopiées) | Direction ; ACTIF après lecture d'un journal Direction |
| 80 | `@Oracle` | pôle I, données | DÉFINI, branché le 28/11 dans Cartographe ; cité dans #102 et #115 sans visa au format ; visa au format dans #195 (14/12) | Cartographe (mercredi 2 h), visa données avant la PR ; à la demande |
| 81 | `@Conductor` | pôle J, fonctions de l'application | DÉFINI | avec la Vague 2 (audit des 6 fonctions) ; à la demande |
| 82 | `@Cartographe` | pôle I, veille hebdomadaire des parcours légaux (créé le 28/11/2026) | DÉFINI, routine créée le 28/11 ; bilans du 16/12, du 23/12 et du 30/12 sur #196 (BLOQUÉ pour l'import) | Cartographe (mercredi 2 h) ; méthode `ops/parcours/README.md`, registre `ops/parcours/SOURCES.md` |
| 83 | `@Dossard` | pôle I, veille hebdomadaire du calendrier des courses (créé le 29/11/2026) | DÉFINI, routine créée le 29/11 ; bilans du 17/12, du 24/12 et du 31/12 sur #195 (FAIT en partie) | Dossard (jeudi 2 h) ; méthode `ops/courses/README.md`, registre `ops/courses/SOURCES.md` |
| 85–91 | studio vidéo : `@ChefMonteur`, `@Etalonneur`, `@Truquiste`, `@MonteurAnalyste`, `@StrategeReels`, `@ChefOperateur`, `@IngenieurSon` | pôle F, sous `@Mercator` (reels Instagram et TikTok, 07/12/2026) | n°85 à 88 ACTIFS à la demande (sessions Montage depuis le 03/12) ; n°89 à 91 DÉFINIS le 07/12 | à la demande en session ; sous-agents utilisateur `~/.claude/agents/`, skill `reels-course` ; aucune routine |

## Unités en Vague 2 (22) et en attente (24)

Décompte fait sur le tableau de la constitution le 09/11/2026 (son introduction inverse les deux chiffres) :
12 actifs + 11 de direction (définis, voir ci-dessus) + 22 en Vague 2 + 24 en attente + 6 fonctions de
l'application + 6 numéros fusionnés = 81 numéros, sans trou, + `@Vigie` ; + `@Cartographe` (n°82) depuis le 28/11 (correction 16).
Organigramme dans le dépôt : `ops/direction/README.md`. En PDF (hors dépôt) :
`~/Desktop/Pacevo/structure de l'entreprise/organigramme-agents-pacevo.pdf`, régénéré par
`organigramme-agents-pacevo.py` dans le même dossier.

Définies dans `ops/CONSTITUTION.md`, aucune routine. La Vague 2 sera ajoutée aux routines
existantes, pas en routines séparées, pour ménager la limite
d'usage. Les 6 fonctions « APP » sont à auditer : certaines existent déjà en partie.

## À RATTRAPER

- **Plan de la semaine du 14/12 : parti à personne.** `newsletter-weekly` a tourné le mardi 15/12 à 02:28 UTC et `plan-semaine` a refusé (« ce n'est pas lundi », journal 49447057019). Les passages des lundis 21/12 et 28/12 ont réussi, mais il n'y a toujours qu'un créneau ; un nouveau retard jusqu'au mardi aurait le même effet. Décision de Cyprien : second créneau ou tolérance de retard bornée sur la route (correctif en session, déploiement sur GO) ; un envoi de rattrapage est un envoi aux coureurs (Niveau 3).
- **Passages Direction du 20/11 et du 11/12 sans trace** (ni PR, ni commit ; dernier commit de la branche de la PR #73 avant ce passage : 04/12) : seul le journal dira refus ou passage avorté. La règle candidate de `@Strategos` (« un passage Direction se termine toujours par une trace, même RAS ») a sa 2ᵉ occurrence : à adopter ou non par Cyprien après lecture des journaux. Gazette du 13/12, Cartographe des 02/12 et 09/12, Dossard des 03/12 et 10/12, Coach des 30/11, 07/12, 14/12, 21/12 et 28/12, Bugs depuis le 04/12, Blog sujets des 21/12 et 28/12 : aucune PR, ni prouvé ni infirmé (limite hebdomadaire possible : 50 PR de session sur 54 depuis le 04/12).
- **Leçons manquantes** (cause à vérifier en session avant d'écrire) : « passage Direction sans trace », rechute de la Gazette sur la leçon du 27/11 (#182), causes des deux premiers RENVOYÉ de #146, leçons du 04/12 sur #117, #114 et le complément de la Gazette.
- **Limite hebdomadaire** (19/11) : elle a coupé Bugs et le courrier du 17/11 au soir au 19/11 à 12 h. Le
  remède n'est pas technique : moins de sessions en parallèle en début de semaine, ou une offre avec plus
  d'usage. Décision de Cyprien. (65 PR de session du 27/11 au 04/12, 89 du 18/12 au 25/12, 44 du 25/12 au 01/01 : la limite reste le premier suspect des passages sans trace.)
- **Veille des concurrents** (tâche locale unique prévue le 16/11) : jamais démarrée, son dossier de travail est
  introuvable (`start_failed, folder_missing`). À re-dater avec le bon dossier, ou à abandonner : décision de Cyprien.
- `@TimeMachine` : constater les passages automatiques des dimanches 22/11 au 27/12 (une ligne de plus chacun dans `journal.md`, hors dépôt). `@Concierge` : passages depuis le 20/11 non constatés. Invisibles depuis le cloud.
- **Journaux encore à lire** (`get_run_log`) : Direction depuis le 13/11 (20/11 et 11/12 d'abord) ; Coach depuis le 16/11 ; Bugs depuis le 20/11 ; Blog sujets depuis le 23/11 ; Blog article du 01/12 ; Gazette du 13/12 ; Cartographe des 02/12 et 09/12 ; Dossard des 03/12 et 10/12. Ils servent à classer les passages sans PR et à passer `@Atlas`, `@Strategos`, `@Trésorier`, `@HeadCoach` en ACTIF.
- **Leçons manquantes** (pôle A, à instruire en session, la routine n'en a pas vérifié la cause) : test à date de `effort-max-restes` (#117, rechute de la règle « test à date figée » de `CLAUDE.md`) ; source remise en opposition après le REFUSÉ de `@Trésorier` (#114) ; complément automatique de la Gazette (proposé par `@Maestro` dans #112) ; scènes de test dépendantes de la semaine allégée (#325).
- **`ops/greffier/REGLES-MICRO.md`** : relecture à la source, barèmes 2027 compris, avant de s'en servir (en janvier).
- **`CLAUDE.md` en retard sur le code** : « tout passe par intervals.icu » (liaisons directes depuis le 24/12), la liaison par clé API collée (refusée depuis le 31/12), `/chaussures` parmi les pages publiques (fermée par #348 selon `@Atlas`). À corriger par une PR que Cyprien fusionne.

## BLOQUÉES ou en cours

1. **Sauvegarde des données personnelles** : couverte chaque semaine sur le Mac (chiffrée), mais
   pas de copie quotidienne côté hébergeur tant que Supabase est sur l'offre gratuite. Passage à
   l'offre Pro à décider au lancement.
2. **PR Direction du 13/11** (#47) : visas `@Trésorier` et `@Strategos` ACCORDÉS au second et au troisième tour
   du 16/11 ; GO de fusion donné par Cyprien en session le 16/11. Réglé.
3. **Garmin** : accès ouvert à Pacevo le 24/12/2026 (`src/lib/garmin/oauth.ts`) ; aucun essai avec une vraie montre (#312).
   La correction 6 de `ops/CONSTITUTION.md` et `.claude/agents/maestro.md` (l. 49) disent encore que Garmin a suspendu
   les demandes, et la correction 6 que tout passe par intervals.icu : c'est périmé. À corriger par une PR, sur GO de Cyprien.
4. **Strava** : l'interdiction d'utiliser ses données dans une IA est confirmée (API Policy 2026,
   incorporée par renvoi dans l'accord). Aucune séance Strava relayée par intervals.icu ne doit atteindre Gemini :
   **toujours non vérifié**. Piste de `@Atlas` : confronter la ligne Strava de `ops/greffier/API-MONTRES.md` à
   `src/lib/intervals/donneesDemandeesI18n.ts` (ligne 25), qui affirme que ces séances n'arrivent pas dans Pacevo ;
   un texte d'interface n'est pas une preuve : à instruire par `@Greffier` et `@Architect`, visa `@Trésorier`.
5. **Description de la PR #43** : à corriger (signalée par `@Atlas`, le détail est dans la synthèse).
6. **Visas des PR de session** : les PR ouvertes en session doivent-elles aussi porter le visa de leur
   directeur (texte du plan → `@Architect`, i18n → `@Maestro`, IA → `@Conductor`, texte légal →
   `@Trésorier`) ? Décision de Cyprien, attendue depuis le 13/11. Du 18/12 au 25/12 : 89 PR de session sur 90. Du 25/12 au 01/01 : 44 sur 46, aucune avec un visa au format.
7. **Gazette, candidats périmés** : corrigé et en ligne le 16/11 (#55, `f252dddd` ; #56, `8476e160` : une panne
   de collecte se dit dans `pannes`, dans la lettre et dans `error_logs`). Une panne partielle (un flux sur
   plusieurs répond) reste sans signal. Les éditions du 23/11 (#65) et du 30/11 (#112) n'ont pas été fusionnées :
   les lettres sont parties dans leur ordre automatique.
8. **Reprise après un arrêt** (défaut trouvé par `@Sparring` le 16/11) : corrigé et EN LIGNE par #57 (17/11),
   #64 (20/11), #67 et #70 (26/11) ; détail et limites dans `ops/sparring/PROFILS.md`, profil 4. Restent ouverts :
   le retour d'un coup du volume à la fin de la reprise, et la suite ouverte par `@HeadCoach` pour `@PhysioLab`
   (une pause courte pendant la reprise d'un long arrêt fait perdre ses protections).
9. **COROS illisible** : HTTP 403 aux relevés des 13/11, 27/11, 04/12, 14/12, 18/12, 25/12 et 01/01 ; dernière vérification réelle le 08/11. Visa `@Trésorier` sur `ops/greffier/API-MONTRES.md` : BLOQUÉ les 27/11 et 04/12 (aucun accès web), RENVOYÉ le 14/12 (corrigé), ACCORDÉ le 18/12 (relevé relu par lui sur les pages officielles), RENVOYÉ le 25/12 (ses corrections recopiées telles quelles, ce qui vaut ACCORDÉ selon lui). Le 01/01/2027 : RENVOYÉ avec six corrections, recopiées telles quelles (même règle) ; l'offre Garmin « Personal », l'état d'intervals.icu et la section 3.5 de Strava, demandés le 25/12, sont cités. **intervals.icu** est refusé par le réseau des routines : ses conditions en vigueur depuis le 31/12/2026 ne sont pas relues. Conditions de Hammerhead et de Wahoo sur l'usage des données, IA comprise : à relever. Décision de Cyprien : ouvrir ces hôtes au réseau des routines, ou faire relire ces pages en session.
10. **CSP : deux hôtes de tuiles sans appel.** `next.config.ts` autorise encore `server.arcgisonline.com` et `*.mapbox.com`
    (l. 177 et 168), que `src/` n'appelle pas (grep du 01/01/2027). À retirer ou non : `@Architect`, puis GO de Cyprien.
    (L'écart de la politique de confidentialité ouvert par #72 est réglé : voir « Résolues le 04/12 ».)
11. **PR #65, #66, #112, #146 et #182, en attente de Cyprien depuis plus de 7 jours** (39, 38, 32, 26 et 25 jours au 01/01/2027). #228 (Gazette du 21/12, 11 jours) et #329 (Gazette du 28/12, brouillon « [Sans visa] », 4 jours) : dates passées, à fermer ou à garder comme traces. Fermeture proposée pour #65, #112, #182, #228 et #329. #73, #195, #196, #197 et #207 : points 15 à 18. #66 est en conflit avec `main` ; #146 ne l'est pas (relevé du 01/01/2027). #65, #66 et #182 : brouillons « [Sans visa] » ; sur #66, le bloquant du 2ᵉ RENVOYÉ de `@HeadCoach` (`noHistory` lu sur les 60 dernières séances tous sports) n'est pas corrigé : à reprendre en session ou à fermer. #112 : date passée, « VISA ACCORDÉ » de `@Maestro` sans grille : à fermer ou à garder comme trace. #146 (Sécurité et veille du 05/12) : `next` 16.5.0, `ops/veille/2026-12.md`, visas `@Architect` et `@Mercator` en résumé sans grille ; si fusionnée : `npm run verify`, puis déploiement sur GO (`/deployer`).
12. **Passage Direction du 20/11 sans trace** : voir « À RATTRAPER ».
13. **Leçons sans visa complet.** Leçons du 27/11 : visa `@Strategos` RENVOYÉ au second passage, leçons corrigées, nouveau
    visa à redemander. Leçons du 04/12 : `@Strategos` a RENVOYÉ la première (règle rendue conditionnelle à
    `git rev-parse --is-shallow-repository`, signal remis dans le bon sens), texte corrigé, visa non redemandé ; la troisième
    (relevé tronqué) n'a été relue par aucun directeur. Deux tours au plus dans la routine, le troisième est à Cyprien.
14. **`@Dossard` (n°83) et `@Themis` (n°84) sur `main` hors constitution.** #115 (« [À REVOIR] ») a été fusionnée le 07/12 par le compte propriétaire : décision de Cyprien, rapportée sans être jugée. `ops/direction/README.md` et `ops/direction/routines/dossard.md` décrivent une routine du jeudi 2 h et un juriste à droit de veto ; aucune correction de `ops/CONSTITUTION.md` ne les couvre (les corrections 16 à 18 : Cartographe, mentions `@`, studio vidéo). La routine tourne pourtant (PR #195 du 14/12, bilans du 17/12, du 24/12 et du 31/12), donc sans cadre écrit. Décision de Cyprien : une correction écrite, ou le retrait.
15. **PR #73 (Direction du 27/11, qui porte aussi les passages du 04/12, du 14/12, du 18/12, du 25/12 et du 01/01)** : ouverte, 34 jours, sans conflit ; `main` (`60a7627e`) y est fusionnée et rien n'en diffère hors de `ops/` (contrôlé le 01/01). Fusion sur GO de Cyprien seulement. Au passage du 14/12, la fusion de `main` dans la branche avait supprimé trois leçons du 04/12 et copié un bloc en double dans `WeatherChip.tsx` (RENVOYÉ par `@Strategos`) : leçons rétablies, `WeatherChip.tsx` identique à `main`, contrôle `git diff origin/main --stat -- . ':!ops'` vide avant l'envoi. Visas `@Strategos` et `@Trésorier` (RENVOYÉS le 25/12 et le 01/01, corrigés) non redemandés.
16. **Blog : trois PR ouvertes sur le seuil lactique.** #353 (01/01/2027, « [À REVOIR] [Sans visa] ») reprend le sujet de #197 et #207 sans les citer ; `@Mercator` l'a RENVOYÉE deux fois et son texte final reste à faire relire. Cause : le sujet se choisit dans `src/app/blog/A-ECRIRE.md` sur `main`, qui ne se coche qu'à la fusion. Consigne proposée, à ajouter à la routine par Cyprien : sauter tout sujet déjà porté par une PR ouverte. #197 (14/12) et #207 (15/12, « [Sans visa] ») : mêmes sept fichiers et même photo de partage ; `@Mercator` vise #197 en résumé et RENVOIE #207 pour cette photo, déjà refusée le 16/11. `unsplash.com` est injoignable depuis la routine. Décision de Cyprien : garder une PR au plus sur les trois, fermer les autres, choisir la photo. Chiffres de santé de `p19` sans visa `@HeadCoach`.
17. **`@Cartographe` BLOQUÉ par le réseau** et par sa propre PR en conflit (bilans du 16/12, du 23/12 et du 30/12, #196 ; quatrième mercredi sans import) : pages des conditions de la Géoplateforme, d'Overpass et du portail de la Haute-Loire refusées (403) depuis le cloud : aucun import. Première décision attendue : résoudre le conflit de #196 et la fusionner, ou la fermer, car la méthode interdit une seconde PR tant qu'elle est ouverte. Dates de licence à reprendre (Lyon, Lisières de l'Oise, Saint-Malo, Strasbourg). Décision de Cyprien : ouvrir ces domaines au réseau des routines, ou importer en session.
18. **Seuil de distance des courses** : `sasdepartReleve.ts` (l. 111) et `tickrace.ts` (l. 223) gardent dès 3 km, `KM_MIN = 4` dans `auditCatalogue.ts` (l. 271) : l'audit du mardi retire ce que l'import remet. Correctif à écrire en session, visa `@Oracle`, en reprenant la règle entière (exception du kilomètre vertical comprise). S'il touche `auditCatalogue.ts`, que #195 modifie aussi, traiter #195 d'abord ; sinon il n'a pas à l'attendre. Le contrôle des opérations de l'audit reste BLOQUÉ (artefact GitHub refusé).
19. **SQL remis à Cyprien** (01/01/2027 : s'ajoutent 062, 063 et 064, demandées par #312 ; 066 seulement après la réponse de Wahoo ; 065 et 067 dites exécutées dans #317 et #326. 25/12 : aucun fait nouveau sur 055 à 057 ; s'ajoutent 059, demandée par #218, et 060, demandée par #224, et le nettoyage annoncé par #286 ; 061 dite exécutée dans #304) : 056 (#203) et 057 (#202, déjà en ligne : sans elle, selon son corps, « la relecture répond 500 ») ; 058 dite exécutée dans #205 ; 055 sans mention d'exécution. Non vérifiable depuis la routine : à confirmer par Cyprien.
20. **Visas de la semaine du 14/12** : seule #195 porte un visa au format (`@Oracle`). `@Atlas` : RENVOYÉ ; dépendances non relues (`@Architect` #216, `@Conductor` #208, #209, #211, #215, #216, `@HeadCoach` p19, `@Trésorier` et `@Oracle` sur les courses et parcours). #214 et #215 (fusionnées) écrivent deux directeurs sans accents graves (correction 17).
21. **25/12** : #196 en conflit avec `main` (toujours le 01/01/2027, voir point 17). La boucle Sas Départ continue (bilan `@Dossard` du 24/12 : 49 formats retirés le 22/12 ; bilan du 31/12 : 59 retirés le 29/12, 48 de nouveau en ligne le 31/12, quatrième semaine) : `@Dossard` propose une PR `fix/` ouverte en session à la demande de Cyprien, sans attendre #195 (voir point 18) : à valider par Cyprien.
22. **25/12, correction 17** : 17 PR fusionnées depuis le 18/12 écrivent un nom d'agent avec un arobase nu dans leur corps (dont #298, #289, #284, #220, #218). Du 25/12 au 01/01 : 25 PR fusionnées de plus (liste dans `ops/ATLAS_SYNC.md`). La règle vit dans la constitution et les gabarits de routines, pas dans `CLAUDE.md`, que lit chaque session. Décision de Cyprien : l'y ajouter par une PR et corriger les corps cités.
23. **Coureurs reliés par clé API intervals.icu** : clé refusée depuis le 31/12/2026 (`DATE_FIN_CLES_API`, `src/lib/intervals/auth.ts`). Sans autorisation OAuth, leurs séances n'arrivent plus par ce chemin. Nombre inconnu depuis le cloud : à compter par Cyprien ; tout message aux coureurs demande son GO (Niveau 3).
24. **Liaisons directes jamais essayées en réel** : aucune vraie montre Garmin (#312), aucun vrai compteur Karoo (#351). Essais à faire par Cyprien ; Wahoo fermé, réponse attendue.
25. **Coach Claude Opus (#332)** : code fusionné, éteint ; `@HeadCoach` refuse l'allumage en l'état (selon `@Atlas`). Avant tout allumage : ses réserves levées, l'accord des coureurs, la politique de confidentialité (`@Trésorier`), puis le GO de Cyprien.

## Résolues le 01/01/2027

- Production à jour : `60a7627e`, la tête de `main` (#352 en ligne).
- Ligne Garmin de `ops/greffier/API-MONTRES.md` : elle demandait encore d'envoyer la demande ; elle dit désormais l'accès ouvert le 24/12/2026.
- Tests à fausse clé intervals.icu qui rougissaient depuis la coupure du 31/12 : corrigés sur `main` (commit `fc342af3`, selon la leçon du 31/12).

## Résolues le 25/12/2026

- Production à jour : `96e34780`. Calendrier de l'entreprise et routines en Sonnet 5.6 repris de `main` dans cette branche.

## Résolues le 14/12/2026

- Production à jour : pacevo.fr sert `8310cedf`, la tête de `main` (fusion de #194, 07/12) ; aucune fusion depuis. 19 workflows, tous les passages relevés réussis ; sauvegarde publique le 13/12.

## Résolues le 04/12/2026

- Production à jour : pacevo.fr sert `59550a83`, la tête de `main` (fusion de #140). 65 PR fusionnées (#74 à #140 sauf #112 et #115), aucune fermée sans fusion.
- Politique de confidentialité (point 10 du 27/11) : `src/app/legalI18n.ts` cite désormais, dans les 5 langues, OpenFreeMap et les autres fournisseurs de fonds de carte appelés par le navigateur (commit a302f944 du 03/12) ; CyclOSM est retiré du code depuis le 30/11 (`src/lib/courses/fondsCarte.ts`).
- GitHub Actions : 17 workflows, les 100 derniers passages depuis le 27/11 tous réussis.

## Résolues le 27/11/2026

- Production à jour : pacevo.fr sert `87a983e8`, la tête de `main` (#63, #64 et #67 à #72 en ligne). Aucune PR fermée sans fusion du 20 au 27/11.

## Résolues le 13/11/2026

- 43 PR fusionnées depuis le 09/11 (#4 à #46), aucune laissée ouverte ni fermée sans fusion.
- 1er passage de la routine Direction avec la chaîne `@Atlas` → `@Nexus` : synthèse écrite dans
  `ops/ATLAS_SYNC.md`.
- Ligne Strava de `ops/greffier/API-MONTRES.md` réécrite (interdiction confirmée, sources citées) ;
  date de la leçon FC max corrigée (12/11), « jamais plus haute » et un signal ajoutés.

## Résolues le 09/11/2026

- **Chantier sécurité du 08/11 terminé** (mots de passe, CSP appliquée, double authentification
  facultative, CAPTCHA). Migration 041 et réglages Supabase faits par Cyprien vers 0 h 25 ; double
  authentification active sur son compte. **CAPTCHA Cloudflare Turnstile actif partout depuis 8 h 15** :
  inscription, mot de passe oublié, changement de mot de passe (nos routes) et connexion par mot de
  passe (Supabase → Attack Protection). Widget « Pacevo » dans le compte Cloudflare de Cyprien (hôtes
  `pacevo.fr` et `localhost`), clés dans Vercel en Production. Essai réel réussi dans Chrome. Aucun
  agent ne change ces réglages à sa place. ⚠️ Un navigateur piloté (navigateur intégré de Claude,
  routines) échoue au CAPTCHA : pour voir une page authentifiée, lien `magiclink` fabriqué avec la clé
  d'administration, jamais le formulaire de connexion.
- Mails d'Outlook « perdus » vers Gmail : ils étaient tous dans le Spam de Gmail, invisible au connecteur. Sortis du spam, filtre posé ; `@Concierge` prévenu de cet angle mort.
- PR #4 du Coach relue, vérifiée sur le Mac, fusionnée et déployée.
- **Trois articles de blog en ligne le même jour**, sans que `@Plume` ait tourné plus souvent que prévu :
  p16 « froid et nuit » (PR #6) vient de la relance manuelle du 07/11 ; p14 « GPS en forêt et de nuit » et
  p15 « plaque carbone en trail » (PR #8) viennent d'une session de Cyprien, sujets choisis dans la veille.
  Depuis son passage prévu du 01/11 (arrêté en 15 s par la limite d'usage), la routine n'a été déclenchée
  qu'une fois, à la main le 07/11 (`RemoteTrigger get` : `last_fired_at` ; `list_runs`). À la
  relecture finale de p16, deux imprécisions ont été corrigées : les seuils de température de l'app portent
  sur la maximale prévue du jour, pas sur l'heure de la sortie ; et un optimum (El Helou 2012) suppose aussi
  une baisse de vitesse du côté froid.

## Résolues le 08/11/2026

- `@Plume` débloqué (PR #3 relue, corrigée, fusionnée, déployée).
- Réseau des routines : 22 domaines autorisés (pacevo.fr et pacevo.app compris), prouvé.
- `@Concierge` : connecteur Gmail branché, redirections OVH prouvées, `COACH_EMAIL` = `contact@pacevo.fr` en production.
- Données personnelles : sauvegarde chiffrée en place.
- Limite d'usage : routines déplacées la nuit.
