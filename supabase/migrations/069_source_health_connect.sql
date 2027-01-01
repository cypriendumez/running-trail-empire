-- 069 : LA SOURCE « health_connect » (01/01/2027). À exécuter APRÈS la 064 (`seances_jumelles`) et la 065 (`workouts.debut`).
--
-- L'appli Android lit les séances de Health Connect (lecture seule) et les range dans `workouts`.
-- La source des séances est une liste fermée : sans cette ligne, la base refuse TOUTES ces séances (même défaut qu'en 030).
-- À exécuter dans l'éditeur SQL de Supabase, AVANT de publier une appli Android qui contient Health Connect.

alter type wearable_source add value if not exists 'health_connect';
