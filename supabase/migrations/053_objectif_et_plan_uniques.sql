-- ─────────────────────────────────────────────────────────────────────────────
--  UN SEUL OBJECTIF ET UN SEUL PLAN ACTIF PAR COUREUR, garantis par la base (06/12/2026).
--
--  Deux lignes `race_objective` (ou deux plans actifs) faisaient échouer toutes les lectures
--  « une ligne » de l'application (PR 175 : elles prennent désormais la plus récente). Un ancien
--  défaut d'insertion pouvait en créer (src/lib/coach/objective.ts). Relevé en lecture seule le
--  06/12/2026 : AUCUN doublon en base, donc ces index se créent sans rien supprimer.
--
--  Si un doublon apparaissait entre-temps, la création échoue (« could not create unique
--  index ») sans rien modifier : relancer d'abord la requête de contrôle ci-dessous.
--
--  À exécuter par Cyprien dans l'éditeur SQL de Supabase (projet running-trail-empire).
-- ─────────────────────────────────────────────────────────────────────────────

-- Contrôle (doit rendre 0 et 0) :
-- select
--   (select count(*) from (select user_id from notifications where type = 'race_objective' group by user_id having count(*) > 1) d) as objectifs_en_double,
--   (select count(*) from (select user_id from training_plans where is_active group by user_id having count(*) > 1) p) as plans_actifs_en_double;

create unique index if not exists notifications_un_objectif_par_coureur
  on public.notifications (user_id) where type = 'race_objective';

create unique index if not exists training_plans_un_actif_par_coureur
  on public.training_plans (user_id) where is_active;
