-- ─────────────────────────────────────────────────────────────────────────────
-- 054 : la séance « façon Strava » (07/12/2026).
--
-- Cyprien : « mets de quelle montre ça vient, de quelle ville… des photos de ses séances ».
--  • workouts.appareil : le nom de la montre envoyé par intervals.icu (`device_name`).
--    NULL = inconnu : l'écran n'affiche alors rien (jamais une montre supposée).
--  • workouts.lieu : la commune de départ (API Géo de l'État, position arrondie ≈ 1 km).
--    NULL = pas encore cherchée ; '' = cherchée, aucune commune (hors de France, en mer).
--  • seance_photos : les photos qu'un athlète joint à SA séance. Les fichiers vivent dans
--    le seau PRIVÉ `pieces-jointes` ; ils ne sont servis que par /api/seance/photo, qui
--    vérifie que le lecteur voit la séance (mêmes règles que le fil).
--
-- À EXÉCUTER À LA MAIN, UNE FOIS, dans l'éditeur SQL de Supabase (projet running-trail-empire).
-- (Pas de DROP, règle maison : relancé une seconde fois, seul le « create policy » échouerait.)
-- Sans ce SQL, l'application tourne comme avant : elle sonde ces colonnes et cette table
-- et n'affiche ni montre, ni lieu, ni photos tant qu'elles manquent.
-- ─────────────────────────────────────────────────────────────────────────────

alter table public.workouts add column if not exists appareil text;
alter table public.workouts add column if not exists lieu text;

create table if not exists public.seance_photos (
  id          uuid primary key default gen_random_uuid(),
  workout_id  uuid not null references public.workouts(id) on delete cascade,
  user_id     uuid not null references auth.users(id) on delete cascade,
  -- Chemin dans le seau `pieces-jointes` : « <user_id>/<uuid>.<ext> ».
  chemin      text not null check (chemin ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpeg|png|gif|webp)$'),
  created_at  timestamptz not null default now(),
  unique (workout_id, chemin)
);
create index if not exists seance_photos_workout on public.seance_photos (workout_id, created_at);
create index if not exists seance_photos_user on public.seance_photos (user_id, created_at desc);

-- RLS : chacun ne lit, n'ajoute et ne retire que SES photos par le client de session.
-- Les lectures pour les AUTRES passent par le serveur (client admin) APRÈS le contrôle
-- d'accès à la séance : une politique ne saurait pas lire les blocages ni les réglages.
alter table public.seance_photos enable row level security;
create policy "seance_photos lecture proprietaire" on public.seance_photos
  for select using (auth.uid() = user_id);
create policy "seance_photos ajout proprietaire" on public.seance_photos
  for insert with check (
    auth.uid() = user_id
    and exists (select 1 from public.workouts w where w.id = seance_photos.workout_id and w.user_id = auth.uid())
  );
create policy "seance_photos retrait proprietaire" on public.seance_photos
  for delete using (auth.uid() = user_id);
