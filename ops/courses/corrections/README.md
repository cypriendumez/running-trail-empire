# Corrections relues du calendrier des courses

Un fichier par passage de `@Dossard` (`AAAA-MM-JJ.json`), au format d'un rapport d'audit
(`scripts/courses-audit-complet.ts`) : `{ "operations": [ … ] }`. La tâche du mardi
(`courses-rafraichissement.yml`) applique chaque fichier fusionné avec `scripts/courses-corriger.ts` : une
ligne dont les valeurs `avant` ne sont plus celles de la base est écartée sans rien écrire, et une course mise en
favori n'est jamais retirée. Rejouer un fichier déjà appliqué n'écrit donc rien.

Dépôt public : aucune donnée personnelle dans une `raison` (pas de nom de bénévole, de téléphone, d'e-mail).
