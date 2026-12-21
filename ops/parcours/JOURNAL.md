# Journal de @Cartographe (n°82) : un bilan par passage, le plus récent en haut

*Écrit à la fin de chaque passage, même sans PR (méthode : `ops/parcours/README.md`, étape 7). Les trois
derniers bilans se relisent au début du passage suivant. Dépôt PUBLIC : rien de personnel.*

Format d'un bilan :

```
## AAAA-MM-JJ — <EXÉCUTÉ | RAS | BLOQUÉ>
- Catalogue : <total avant> → <total après> parcours (Running x, Trail x, Randonnée x, VTT x, Vélo x)
- Audit complet : <codes et compteurs>, écart au bilan précédent : <…>
- Licences revérifiées (rotation) : <n> ; changées : <aucune | lesquelles>
- Sources examinées : <n> ; acceptées : <n> ; refusées : <n> ; en piste : <n>
- Rendement : <parcours ajoutés / source examinée> ; familles qui rendent le plus : <…>
- Contrôle à la main (20 tirés, graine <g>) : <n> justes, <défauts>
- Réseau refusé par l'environnement cloud : <aucun | domaines>
- PR : <lien | aucune> ; visas : @Trésorier <…>, @Oracle <…>
- Temps perdu / à éviter la semaine prochaine : <…>
- Leçons (format LESSONS_LEARNED) : <…>
- Pistes ouvertes pour la semaine prochaine : <…>
```

## 2026-12-21 — EXÉCUTÉ (reprise des mises à jour de la Haute-Loire, hors passage hebdomadaire)

- Catalogue : 39 247 → 39 247 parcours ; 13 VTT repris dans leur nouvelle version (chemin ou distance), 17 fiches
  au nom, au propriétaire ou à la date de version mis à jour. Mêmes identifiants.
- Sources examinées : 1, déjà acceptée (Département de la Haute-Loire, CC BY-ND 4.0) ; aucune source nouvelle.
- Contrôle : distances = `length_2d` du Département ; allègement ≤ 4,5 m ; relecture à blanc après la reprise :
  0 fiche modifiée, 0 masquée. Audit complet : 221 constats avant et après.
- Visas : @Trésorier non requis (pas de source nouvelle) ; @Oracle : données conformes.
- Leçon : après une reprise, comparer les fiches RETIRÉES et RÉIMPORTÉES une à une ; l'importeur prenait la 114 et
  la 121 pour des doublons de la 113 et de la 123 (même parking, longueur proche) et les aurait perdues sans rien dire.
- À surveiller : 134 et 135 se recouvrent à 0,81 / 0,49 (refus à 0,70 / 0,50) : une prochaine version pourrait
  faire écarter l'une des deux.
- Après la mise en ligne : relancer la relecture (`parcours-haute-loire.yml`), sinon les 13 restent masqués.

## 2026-11-28 — point de départ (avant le premier passage)

- Catalogue : 38 700 parcours en ligne (production 3fd1dd62), avant les lots de la session « nouvelles
  sources » et l'audit de cohérence de la nuit du 28 au 29/11/2026 (branches pas encore fusionnées).
- Méthode de mesure : relief IGN RGE ALTI (v5 en cours de remesure : points en mer écartés, min, max et pente
  sur le profil lissé) ; 1 444 allers simples remis dans le sens de la montée (PR 99).
- Premier passage prévu le mercredi 02/12/2026 à 2 h. S'il trouve encore ouverte une PR de parcours
  d'une session, il ne touche pas à `data/` (méthode, étape 0).
