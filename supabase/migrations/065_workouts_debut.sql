-- ─────────────────────────────────────────────────────────────────────────────
-- 065 : une course suivie par le téléphone ET par la montre ne compte qu'une fois (25/12/2026).
--
--  • workouts.debut : l'heure de départ. Deux enregistrements ne sont réunis que si leurs horaires se
--    recouvrent. NULL = inconnue (séances d'avant, saisie à la main) : jamais réunies.
--  • activity_tracks.du_telephone : le tracé vient du téléphone. Celui de la montre le remplacera s'il existe.
--
-- À EXÉCUTER À LA MAIN dans l'éditeur SQL de Supabase (projet running-trail-empire). Peut être relancé.
-- Sans ce SQL, l'application tourne comme avant.
-- ─────────────────────────────────────────────────────────────────────────────
begin;
alter table public.workouts add column if not exists debut timestamptz;
alter table public.activity_tracks add column if not exists du_telephone boolean not null default false;
commit;
notify pgrst, 'reload schema';
