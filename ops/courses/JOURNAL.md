# Journal de @Dossard (un bilan par passage, le plus récent en tête)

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
