-- 062 : LIAISON DIRECTE À GARMIN CONNECT (25/12/2026).
--
-- ⚠️ Les jetons sont des SECRETS : table lue et écrite par le SERVEUR seul (clé de service), RLS sans
-- politique, droits retirés au public. La ligne part avec le compte et à la déconnexion.
-- Le code fonctionne sans cette table : la liaison directe n'est alors pas proposée.
-- À exécuter dans l'éditeur SQL de Supabase.

create table if not exists public.garmin_liaisons (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  garmin_user_id text not null check (length(garmin_user_id) between 8 and 128),
  jeton text not null,
  jeton_expire_le timestamptz not null,
  renouvellement text not null,
  renouvellement_expire_le timestamptz not null,
  -- Ce que le coureur accepte de partager. NULL : Garmin ne l'a pas dit.
  autorisations text[],
  reliee_le timestamptz not null default now(),
  derniere_reception timestamptz
);
-- Un compte Garmin ne sert qu'UN compte Pacevo : ses séances arrivent sous ce seul identifiant.
create unique index if not exists garmin_liaisons_garmin_user_id_key on public.garmin_liaisons (garmin_user_id);

alter table public.garmin_liaisons enable row level security;
revoke all on table public.garmin_liaisons from anon, authenticated;
grant select, insert, update, delete on table public.garmin_liaisons to service_role;
comment on table public.garmin_liaisons is 'Compte Garmin relié directement : identifiant et jetons. Secret, serveur seulement.';

-- Contrôle : select count(*) from public.garmin_liaisons;  -- 0 juste après
