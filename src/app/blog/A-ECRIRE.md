# Sujets à écrire — le carnet de la routine bimensuelle

La routine Claude « Blog Pacevo — un article sourcé » (claude.ai/code/routines) tourne
le 1er et le 15 de chaque mois. À chaque passage elle prend **le premier sujet non coché**,
l'écrit selon les règles de `articles.ts` (aucun chiffre sans source citée et vérifiée
via l'API NCBI), et le coche ici dans le même commit. Elle ajoute aussi la ligne de l'article
dans `slugs.ts` (clé → adresse) et ses cinq titres dans `titres.ts` (copie exacte de ceux de
`blogI18n.ts`) : c'est ce qui le relie à l'accueil, aux autres articles et
aux pages de course ; `tests/blog-maillage.test.ts` rougit tant qu'elle manque.

## Le critère d'ordre : la pertinence pour les clients de Pacevo (Cyprien, 21/09/2026)

Les lecteurs visés sont les **utilisateurs de l'app** : des coureurs qui préparent un
5 km, un 10 km, un semi, un marathon ou un trail, qui portent une montre (Garmin, Coros…)
et qui sont coachés par le plan de Pacevo. Un sujet vient en tête de liste quand il
répond à une question qu'un tel coureur pose vraiment à son coach — reprise après
blessure, sommeil, allures, débutant, données de la montre — et quand il **explique
une décision que le plan prend** (le seuil que le coach vise, la séance déplacée par la
météo, le repos imposé). Un sujet de curiosité ou de niche va en bas. La **saison**
compte aussi : chaleur en été, froid et nuit en hiver, marathons au printemps et à
l'automne — la routine peut faire passer devant un sujet de saison.

Pour changer l'ordre ou ajouter un sujet : modifie cette liste, c'est tout. Un sujet
coché a un article ; un sujet retiré n'en aura pas. Quand la liste est vide, la routine
propose elle-même un sujet, avec le même critère.

Catégories possibles pour la carte : `AI`, `TRAINING`, `NUTRITION`, `HEALTH`, `RACES`, `GEAR`.

- [x] Courir par forte chaleur : ce que dit la littérature (acclimatation, hydratation, allure) — `HEALTH` (`courir-par-forte-chaleur-acclimatation-hydratation-allure`)
- [x] Reprendre après une blessure : les principes de progression qui tiennent la route — `HEALTH` (`reprendre-apres-une-blessure-progression`)
- [x] Le sommeil, la séance que personne ne planifie : dette de sommeil et performance — `HEALTH` (`sommeil-et-performance-du-coureur`)
- [x] Le seuil lactique expliqué sans jargon : pourquoi le coach le vise autant — `AI` (`seuil-lactique-pourquoi-le-coach-le-vise`)
- [ ] Marche-course : pourquoi alterner n'est pas « tricher » (reprise, débutants, ultra) — `TRAINING`
- [ ] Récupération active ou repos complet : ce que montrent les études contrôlées — `TRAINING`
- [ ] Le syndrome de l'essuie-glace et les autres blessures du coureur : facteurs de risque établis — `HEALTH`
- [ ] Cadence et foulée : ce que les 180 pas/min ont de vrai et de faux — `TRAINING`
- [ ] Entraînement en côte : ce qu'il change à la foulée et à l'économie de course — `TRAINING`
- [x] Courir dans le froid et la nuit : ce que la littérature dit vraiment (échauffement, visibilité, voies respiratoires) — `HEALTH` (`courir-dans-le-froid-et-la-nuit`)
- [ ] Caféine avant la course : dose, délai, effets, et à qui ça ne convient pas — `NUTRITION`
- [ ] Courir à jeun : ce que la littérature mesure vraiment (et ce qu'elle ne mesure pas) — `NUTRITION`
- [ ] Bâtons en trail : gain d'économie mesuré, et le coût qu'on oublie — `GEAR`
- [x] Quelle application de coaching running choisir en 2027 : six questions à poser, et nos réponses — `AI` (`quelle-application-coaching-running-2027-six-questions`) — hors carnet, demandé par Cyprien le 13/11/2026
