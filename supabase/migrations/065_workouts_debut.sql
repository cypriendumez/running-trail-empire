-- ─────────────────────────────────────────────────────────────────────────────
-- 065 : une course suivie par le téléphone ET par la montre ne compte qu'une fois (25/12/2026).
--
--  • workouts.debut : l'heure de départ. Deux enregistrements ne sont réunis que si leurs horaires se
--    recouvrent. NULL = inconnue (séances d'avant, saisie à la main) : jamais réunies.
--  • activity_tracks.du_telephone : le tracé vient du téléphone. Celui de la montre le remplacera s'il existe.
--
--    Les tracés déjà écrits par le téléphone, dont la course n'a pas été reprise, sont marqués aussi.
--
-- À EXÉCUTER À LA MAIN dans l'éditeur SQL de Supabase (projet running-trail-empire). Peut être relancé, avant ou après la 064,
-- avant ou après la mise en ligne. Sans ce SQL, rien n'est réuni avec le téléphone : l'application tourne comme avant.
-- ─────────────────────────────────────────────────────────────────────────────
begin;
alter table public.workouts add column if not exists debut timestamptz;
alter table public.activity_tracks add column if not exists du_telephone boolean not null default false;
update public.activity_tracks t set du_telephone = true from public.workouts w
 where w.id = t.workout_id and w.source = 'phone_gps' and w.external_id is null and not t.du_telephone;
commit;
notify pgrst, 'reload schema';
