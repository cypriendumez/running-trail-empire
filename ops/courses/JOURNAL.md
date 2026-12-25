# Journal de @Dossard (un bilan par passage, le plus récent en tête)

## 14/12/2026 (routine cloud du jeudi, passée le lundi 14/12 à 9 h 43 UTC)

**État : FAIT en partie** : rapport d'audit illisible depuis le cloud, 9 corrections relues, 1 règle, 0 source acceptée.

- **Traces des passages précédents** : aucun bilan, aucune PR ni branche `courses/*` pour les jeudis 03/12 et 10/12. Ces
  passages n'ont rien laissé : journaux de routine à lire par Cyprien (`get_run_log`).
- **Audit du mardi 08/12** (tâche réussie, run 48044656807) : **l'artefact `audit-courses` ne se télécharge pas** depuis la
  routine (le stockage `productionresultssa4.blob.core.windows.net` est refusé par le réseau de la routine). Compteurs lus
  dans le journal de la tâche : 5 057 lignes ; appliqué : `geo.sans_position` 138 (142 proposées), `distance.format_enfants`
  45, `type.distance` 5, `dplus.aberrant` 1 (144 modifications, 45 retraits, 0 écartée, 0 erreur) ; constats :
  `distance.semi_absent` 8, `distance.a_verifier` 4, `doublon.sans_date_nom_voisin` 1. Premier audit complet
  automatique (la tâche du 01/12 n'avait pas encore l'étape) : pas de bilan précédent comparable. La baisse de 14 324 à
  ~5 000 lignes s'explique par la mise de côté des lignes finishers et jogging-plus (commit cc3072f, migration 047).
- **Contrôle des 20 opérations appliquées : impossible** (le détail est dans l'artefact). Rien de simulé.
- **Constats du rapport (13) : non tranchés**, faute du rapport ; et les sites des organisateurs sont refusés par le réseau
  de la routine (essai sur deux sites le 14/12).
- **Défaut trouvé dans le journal de l'import DATAtourisme du 08/12** : 5 événements à commune mal décodée (U+FFFD) dans
  la liste de l'import ; 2 ont été insérés (9 lignes), les 3 autres (Barèges, Ulteam, Bédarieux) arrêtés par `source_id`
  (au catalogue avec une ville propre). Vérifié sur le catalogue public (`https://pacevo.fr/api/races/list`, 14/12) :
  **9 lignes illisibles** encore en ligne (« Bagn‹?›‹?›res-de-Luchon » ×6, « Le M‹?›‹?›nil » ×3), toutes insérées le 08/12.
  4 d'entre elles ont une sœur propre au catalogue (`cd35551f`/`3e4aea2d` 42 km même date ; `8801ff7d`/`a628dd37` 14,2
  contre 14 km ; `cda6cab5` et `c5536985`, 10 et 85 km, datées du 02/07 contre 04/07) : la commune illisible empêchait
  l'import de reconnaître l'événement. Les 5 autres (Luchon 21, 42, 45, 65 km ; Le Ménil 30 km) n'ont aucune sœur. Le fichier DATAtourisme du 14/12 est propre (0 U+FFFD) et le
  fichier du 08/12 n'est plus en ligne (404) : cause chez le producteur ou au téléchargement, non établie.
  → `corrections/2026-12-14.json` : 9 villes corrigées (preuve : fiche DATAtourisme et Géoplateforme IGN, garde `avant`).
  `cd35551f` (Le Ménil 42 km) est un doublon exact de `3e4aea2d` ; son retrait manuel a été retiré du fichier sur la
  relecture (un retrait n'a pas de garde) : sa ville est corrigée, le doublon reste à retirer par un retrait gardé.
  Non tranchés (site de l'organisateur requis) : Luchon Aneto Trail (DATAtourisme : 02/07/2027, au catalogue : 04/07/2027 ;
  la fiche couvre du 02 au 04/07), Trail des Hautes-Vosges 14,2 km contre 14 km (06/03/2027), Trail Barèges – Pic du Midi
  (11/09/2027 contre 18/09/2027).
- **Règle ajoutée** : constat `texte.illisible` (nom ou ville contenant U+FFFD) ; l'import DATAtourisme refuse une telle
  fiche, la compte et l'annonce (`::warning::`) ; `courses-corriger` journalise et annonce une opération non appliquée.
- **Sources** : examinées 4. Localrun.fr (Licence Ouverte 2.0 sur data.gouv.fr, créée le 03/12/2026) → piste, domaine
  refusé par le réseau de la routine, origine des données à prouver ; Ville d'Antibes (Licence Ouverte) → vérification
  seulement (aucune date à venir) ; DossardScore (prix des dossards) et RunningMap (ID Facebook des régions) → hors sujet.
  Acceptées 0, refusées 0. Wikidata et geo.api.gouv.fr refusés par le réseau ce jour (data.geopf.fr et data.gouv.fr ouverts).
- **Temps perdu** : téléchargement de l'artefact et des sites refusés par le réseau ; tunnels data.gouv.fr instables
  (réessayer trois fois).

### Leçons (pour @PostMortem)
- [14/12/2026] [@Dossard] 9 lignes à commune illisible (« Le M‹?›‹?›nil ») insérées le 08/12 sans aucun signal, dont 4 ont
  une sœur propre au catalogue (2 à une autre date) -> le rapprochement de l'import compare les communes, et une ville inconnue du référentiel
  avec une épingle dans le bon département ne déclenche aucune règle de l'audit -> Règle : un texte qui contient U+FFFD
  n'est jamais importé, il est compté et annoncé ; l'audit en fait un constat `texte.illisible`.
- [14/12/2026] [@Dossard] Le rapport d'audit du mardi est illisible depuis la routine cloud (artefact sur un stockage refusé
  par le réseau) et deux passages du jeudi n'ont laissé aucune trace -> la méthode supposait `gh run download` possible ->
  Règle : lire les compteurs dans le journal de la tâche et les lignes sur le catalogue public ; le dire dans le bilan
  quand le contrôle des 20 opérations est impossible.
- [14/12/2026] [@Dossard] (visa `@Oracle`) Bilan rédigé d'après la liste « nouveaux » de l'import, pas d'après ce qui est
  en base (« 5 fiches insérées », « 9 doublons ») -> chiffre non recompté -> Règle : un chiffre d'insertion se recompte
  ligne par ligne sur le catalogue (ou par `source_id`), et « doublon » ne s'écrit que ligne par ligne, sœur nommée.
  Signal : un nombre qui ne retombe pas sur le « insérées : N » du journal.

### Décisions attendues de Cyprien
- Ouvrir à la routine (réseau de l'environnement) : `productionresultssa4.blob.core.windows.net` (artefacts GitHub),
  `localrun.fr`, `query.wikidata.org`, `geo.api.gouv.fr`. Ou, à défaut, publier le rapport d'audit ailleurs que dans un artefact.
- finishers.com : collecte arrêtée dans le code (liste d'opposition) ; décision sur le sort des lignes mises de côté
  (accord écrit, purge, ou rapport de chaque ligne au site de l'organisateur) toujours ouverte.

## 29/11/2026, nuit (passage fondateur, en session avec Cyprien endormi, sur sa demande)

**État : FAIT** pour l'audit et les corrections ; **BLOQUÉ** pour l'ajout de courses (voir « Décisions »).

### Audit du catalogue, course par course
- Avant : 15 157 lignes (8 098 événements). Après : 14 324 lignes (7 421 événements). Sauvegardes complètes
  avant chaque écriture, hors dépôt (`~/Desktop/Pacevo/preuves/courses-nuit/`), ainsi que chaque rapport appliqué.
- **833 lignes retirées** : 57 courses étrangères rangées dans un département au hasard (Bruxelles « dans l'Aube »,
  Vienne, Salt Lake City, São Paulo, Machu Picchu…), 343 + 199 « Date à venir » doublées par une édition datée
  du même événement, 72 doublons datés entre deux sources sous deux noms (« Colmarienne - Les Courses Yago » =
  « La Colmarienne »), 91 formats enfants ou distances invérifiables sous 4 km, 44 raids multisports et
  cross-triathlons, 2 lignes « nom » qui étaient le menu d'un calendrier, 25 lignes relues à la main.
- **≈ 3 250 lignes corrigées** : 1 624 types contredits par la distance (un 10 km rangé « Semi-marathon » ou
  « Marathon » apparaissait sous ces filtres), 662 dénivelés « 0 m » (inconnus) remis à « — », 436 noms aux espaces
  parasites, 17 marathons lus « 195 km » (« 42,195 »), 18 distances fausses relues dans la fiche, 20 épingles posées
  à 16-95 km de leur commune, 6 + 18 départements faux (homonymes : « Trail du Bro Reoz » à Rieux « en
  Seine-Maritime » au lieu du Morbihan), 32 départements d'outre-mer vides, et **677 liens** : 47 adresses de
  19 domaines de courses rachetés par des casinos ou des sites de paris (« 10kmmontpellier.fr », « Running
  Betting »), 616 pages mortes (404/410 à deux relevés), 14 mauvaises pages relues à la main.
- Ré-audit après corrections : **0 opération restante**. Constats à relire au prochain passage :
  `distance.semi_absent` 83, `doublon.sans_date_nom_voisin` 16, `geo.source_autre_departement` 14,
  `distance.a_verifier` 7 (courses de 6 h sur une boucle de 3 km : vraies courses, distance = la boucle),
  `geo.hors_commune` 1.
- Liens des organisateurs (4 162 adresses lues une fois, PacevoBot, robots.txt respecté) : 3 840 vivantes et qui
  nomment la course, 288 refusées par robots.txt (non lues), 650 plateformes non lues (leurs conditions refusent
  les robots).

### Sources
- Inventaire juridique complet et verdict `@Trésorier` : `ops/courses/SOURCES.md`. Aucune source ouverte ne
  remplace finishers.com ni jogging-plus ; DATAtourisme apporte ~300 à 450 courses à venir, Hérault Tourisme,
  Nantes et Bordeaux quelques dizaines chacune.
- **Aucune course ajoutée cette nuit** : l'import DATAtourisme exige désormais la mention complète (créateur et
  date de chaque fiche, CGU art. 65), donc les colonnes de la migration 046 ; sans elles, l'import s'arrête et le dit.

### Double relecture
Deux tours (`relecteur-independant` + `chasseur-echecs-muets`), deux ÉCHOUE, tous les bloquants corrigés ensuite
sans troisième relecture (limite de la procédure) : règle « nom marathon = route » limitée aux sources sans
discipline, < 50 km, < 25 m/km ; mots génériques exclus des doublons ; « casino » d'un sponsor épargné ; page morte
à deux passages hebdomadaires ; courses liées à un coureur (`race_results`, `ghost_runner_sessions`) jamais
retirées ; point non résolu = aucune opération ; département vide jamais « étranger » ; édition passée ne remplace
pas la prochaine ; import DATAtourisme atomique ; audit en fin de tâche. 21 mutations, toutes ROUGE (code 1).
Le D+ « 0 m » sur ROUTE reste permis (décision testée de `dplusDe`) : les 475 routes à 0 m remises à « — » cette
nuit s'affichent pareil (aucun D+ affiché).

### Visa @Oracle (29/11, après le commit) : RENVOYÉ, corrigé dans la nuit
`geo.etranger`, `nature.multisport` et `distance.lue_dans_la_fiche` sortent des corrections automatiques du mardi
(constats relus) ; la source d'une ligne se prouve par son lien (`deFinishers`), pas par `organization` ; un format
enfants se reconnaît avant de lire le texte ; une distance déduite d'un mot sans chiffre est un constat ;
`races-types` écrit `elevation_gain_m: null` (7 lignes à 0 m apparues après l'audit final, remises à « — »).
Restent ouverts : marquer les épingles posées au centre d'une commune, publier le détail des retraits en artefact.

**Comptage reproductible** (lecture seule, base de production, 29/11/2026 23 h 30) :
`select count(*) from races where date >= '2026-11-30' and date < '2099-01-01'` → 9 959 formats datés à venir
(chiffre public « 9 000+ », arrondi au millier inférieur) ; `select count(*) from races` → 14 331 après les ajouts
des robots de la soirée.

### Ce qui a coûté du temps pour rien
- Recherche web sans clé Firecrawl (refusée) : passer par WebSearch.
- Lire le fichier DATAtourisme complet (91 Mo) en mémoire sur un Mac de 8 Go pendant `npm run verify` : mémoire
  épuisée. Lancer l'un après l'autre.

### Leçons (pour @PostMortem)
- [29/11/2026] [@Dossard] Une règle « outre-mer : l'épingle fait foi » a rangé « Machu Picchu Trail Adventure »
  (département « Ardennes », épinglé à L'Étang-Salé) à La Réunion -> une course étrangère peut avoir été épinglée
  n'importe où, outre-mer compris -> Règle : un département MÉTROPOLITAIN écrit et une ville inconnue de la
  collectivité = constat à relire, jamais une correction (`geo.outremer_douteux`).
- [29/11/2026] [@Dossard] « 20 bornes d'Andrésy » paraissait faire 2 km : ses vrais formats (5, 10, 21,1 km)
  étaient datés une semaine plus tôt -> les dates sont estimées format par format -> Règle : un format enfants se
  reconnaît par le nom et la ville, pas par la date (`controleCourse`, `memeNomVille`).
- [29/11/2026] [@Dossard] 13 « Date à venir » rapprochées à tort d'une course datée (« Tout Betton Court » contre
  « Tout Rennes Court », « Light On Run » contre « Light On Tri ») -> deux mots communs ne prouvent pas le même
  événement -> Règle : ce rapprochement produit des CONSTATS relus, jamais des retraits automatiques.
- [29/11/2026] [@Dossard] 19 domaines de courses rachetés par des casinos étaient proposés comme « site officiel »
  -> personne ne relisait les liens des courses lointaines -> Règle : tâche hebdomadaire
  `courses-liens-organisateurs.yml`, titre de page relu (`pageSquattee`).
- [29/11/2026] [@Dossard] Les CGU de finishers ont changé le 27/10/2026 sans que la décision du 03/10 soit revue ->
  une dérogation s'appuie sur une version datée de CGU -> Règle (proposée par `@Trésorier`) : toute source tenue
  par une décision dérogatoire garde l'URL et la date de ses CGU, relues chaque mois par `@LegalWatch`.

### Décisions attendues de Cyprien
Voir `ops/courses/SOURCES.md`, section 4 (finishers.com avant le mardi 01/12 à 1 h 15, migration 046, plan de
sortie finishers et jogging-plus, avis d'avocat).
