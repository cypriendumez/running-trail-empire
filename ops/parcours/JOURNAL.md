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

## 2026-12-14 — BLOQUÉ (aucun import : conditions de la Géoplateforme illisibles depuis le cloud)

*Premier bilan écrit par la routine : les passages prévus les 02/12 et 09/12 n'ont laissé ni bilan ni PR. Ce
passage a été déclenché le lundi 14/12/2026 vers 9 h 45 UTC, pas le mercredi à 2 h.*

- Catalogue : 39 000 → 39 000 parcours (Running 1 689, Trail 12 146, Randonnée 18 147, VTT 3 028, Vélo 3 990) ;
  `CHIFFRES.parcours` = « 39 000 », juste. Sources du catalogue : OpenStreetMap 20 389, IGN BD TOPO® 17 661,
  jeux des collectivités et des parcs 950.
- Audit complet (`scripts/parcours-audit-complet.ts`) : 221 constats sur 221 parcours : `trace.saut` 155,
  `relief.boucle_desequilibree` 60, `relief.raide` 5, `sport.velo_raide` 1 ; **zéro** `legal.*`, `nom.vide`,
  `champ.*`, `trace.absent`, `trace.hors_france`. Premier relevé par code : base de la semaine prochaine.
  `parcours-catalogue` 57/57 et `parcours.crash` 6/6 verts.
- Licences revérifiées (rotation) : 10 (Mulhouse, Cannes ×2, Bayonne, Saint-Quentin-en-Yvelines, Lyon boucles,
  Écrins, PNR de Provence-Alpes-Côte d'Azur, Calvados, Lille voies vertes), toutes encore en Licence Ouverte 2.0 ;
  aucune licence changée. Réserves : l'organisation des PNR de Provence-Alpes-Côte d'Azur n'est pas certifiée sur
  data.gouv.fr ; la fiche des voies vertes de Lille n'a plus aucune ressource. 23 dates du registre (15 « manque »,
  2 « — », 6 années sans mois) reportées depuis `data/LICENCE.md` (elles y étaient depuis les PR 101 et 103) ; 14 jeux de `data/LICENCE.md`
  sans ligne au registre en ont reçu une.
- Sources examinées : 706 jeux trouvés sur data.gouv.fr (19 mots), 400 sous licence acceptée et absents du
  catalogue, 29 lus en détail (+ 3 fichiers téléchargés) ; acceptées : 0 ; refusées : 7 lignes au registre
  (Grenoble, Ceyrando, Cœur de France, Antibes, Loiret PR, jeux GR®, OSM republié par la Région) + 141 jeux sans
  licence ; en piste : 20 lignes classées (Frontonnais et Lunel VTT prêtes à mesurer).
- Rendement : 0 parcours ajouté (import bloqué, pas faute de sources) ; familles qui rendent le plus en
  candidats : départements et intercommunalités sur data.gouv.fr, fichiers sur `static.data.gouv.fr`.
- Contrôle à la main : sans objet (aucun parcours ajouté).
- Réseau refusé par l'environnement cloud (403) : geoservices.ign.fr, cartes.gouv.fr, wiki.openstreetmap.org,
  www.etalab.gouv.fr, et les portails des producteurs essayés (data.strasbourg.eu, opendata.isere.fr,
  data.lillemetropole.fr, www.datasud.fr, data.ecrins-parcnational.fr). Instables (une connexion sur deux
  coupée) : www.data.gouv.fr, geo.api.gouv.fr, overpass-api.de. Passent : data.geopf.fr, data.opendatasoft.com,
  static.data.gouv.fr.
- PR : bilan seulement (`ops/parcours/`), sans visa de directeur (aucune donnée).
- Temps perdu : les connexions coupées de data.gouv.fr (réessais) ; chercher en vain une page de conditions sur
  l'API d'altimétrie elle-même (elle ne publie que sa version). La semaine prochaine : sonder d'abord les pages
  de conditions, pas seulement les API.
- Leçons (format LESSONS_LEARNED) :
  - [2026-12-14] [@Cartographe] Le registre annonçait 15 dates « manque » déjà écrites dans `data/LICENCE.md`, et
    14 jeux de `data/LICENCE.md` n'y avaient aucune ligne -> les PR 100, 101 et 103 ont complété l'attribution
    sans toucher `ops/parcours/SOURCES.md` -> Toute PR qui modifie `data/LICENCE.md` met à jour `SOURCES.md` dans
    le même commit ; l'étape 2 commence par comparer les deux fichiers. Signal : « manque » dans le registre en
    face d'une date entre parenthèses dans `data/LICENCE.md`.
  - [2026-12-14] [@Cartographe] La sonde réseau de l'étape 0 disait l'IGN joignable, mais aucun import n'était
    permis : les pages des CONDITIONS (geoservices.ign.fr, cartes.gouv.fr, wiki.openstreetmap.org) sont refusées
    par le réseau cloud -> l'étape 0 sonde les API, pas les pages de leurs conditions -> Sonder aussi, à l'étape 0,
    la page des conditions de chaque service de la section 4 ; une page refusée = pas d'import, dit dès le début.
- Pistes ouvertes pour la semaine prochaine : faire noter par Cyprien les conditions de la Géoplateforme et
  d'Overpass (ou autoriser leurs pages), puis mesurer le Frontonnais (10) et Lunel VTT (9) ; pistes 3 à 19 de
  `SOURCES.md` section 6.

## 2026-11-28 — point de départ (avant le premier passage)

- Catalogue : 38 700 parcours en ligne (production 3fd1dd62), avant les lots de la session « nouvelles
  sources » et l'audit de cohérence de la nuit du 28 au 29/11/2026 (branches pas encore fusionnées).
- Méthode de mesure : relief IGN RGE ALTI (v5 en cours de remesure : points en mer écartés, min, max et pente
  sur le profil lissé) ; 1 444 allers simples remis dans le sens de la montée (PR 99).
- Premier passage prévu le mercredi 02/12/2026 à 2 h. S'il trouve encore ouverte une PR de parcours
  d'une session, il ne touche pas à `data/` (méthode, étape 0).
