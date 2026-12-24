-- 061 : LIAISON DIRECTE À POLAR (24/12/2026).
--
-- Polar a ouvert son API (AccessLink) à Pacevo le 24/12/2026 : un coureur relie son compte Polar
-- en deux clics, sans passer par intervals.icu. Cette table garde, par coureur, l'identifiant Polar
-- et le jeton d'accès que Polar délivre.
--
-- ⚠️ Le jeton est un SECRET : il donne accès aux séances du coureur chez Polar. Il ne vit donc pas
-- dans `profiles` (que des écrans lisent), mais ici, dans une table que SEUL le serveur lit et écrit
-- (clé de service) : RLS sans politique, droits retirés au public. Le navigateur ne peut pas la lire.
--
-- La ligne disparaît avec le compte (`on delete cascade`) et à la déconnexion (le serveur demande
-- d'abord à Polar de supprimer l'utilisateur, ce que le contrat AccessLink exige).
--
-- Le code fonctionne sans cette table : le bouton « Relier mon compte Polar » n'est alors pas proposé.
-- À exécuter dans l'éditeur SQL de Supabase.

create table if not exists public.polar_liaisons (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  polar_user_id bigint not null check (polar_user_id > 0),
  jeton text not null check (length(jeton) between 16 and 512),
  reliee_le timestamptz not null default now(),
  -- Dernier passage RÉUSSI de la lecture des séances : sert à espacer les appels (limites de Polar).
  derniere_synchro timestamptz
);
-- Un compte Polar ne se relie qu'à UN compte Pacevo : sinon les deux liraient les mêmes séances, et
-- le retrait par l'un couperait l'accès de l'autre.
create unique index if not exists polar_liaisons_polar_user_id_key on public.polar_liaisons (polar_user_id);

alter table public.polar_liaisons enable row level security;
revoke all on table public.polar_liaisons from anon, authenticated;
-- Écrit en toutes lettres : Supabase cesse de donner ces droits d'office aux nouvelles tables.
grant select, insert, update, delete on table public.polar_liaisons to service_role;
comment on table public.polar_liaisons is
  'Compte Polar relié directement (AccessLink) : identifiant Polar et jeton d''accès. Secret, serveur seulement.';

-- Contrôle : select count(*) from public.polar_liaisons;  -- 0 juste après
