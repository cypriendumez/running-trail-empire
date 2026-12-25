-- 063 : LIAISON DIRECTE À HAMMERHEAD (compteurs de vélo Karoo, 25/12/2026).
--
-- Un coureur relie son compte Hammerhead : ses sorties à vélo arrivent dans Pacevo et comptent dans sa charge.
-- ⚠️ Les jetons sont des SECRETS : table lue et écrite par le serveur seul (RLS sans politique, droits retirés au public).
-- Tout disparaît avec le compte (`on delete cascade`). Sans ces tables, la liaison n'est proposée nulle part.
-- À exécuter dans l'éditeur SQL de Supabase.

-- La source des séances est une liste fermée : sans cette ligne, la base refuse TOUTES les sorties (même défaut qu'en 030).
alter type wearable_source add value if not exists 'hammerhead';

create table if not exists public.hammerhead_liaisons (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  hammerhead_user_id text not null check (hammerhead_user_id ~ '^[A-Za-z0-9_-]{1,64}$'),
  jeton text not null,
  jeton_expire_le timestamptz not null,
  renouvellement text not null,
  reliee_le timestamptz not null default now(),
  -- Dernière lecture de la liste ALLÉE AU BOUT : espace les appels, et classe les coureurs au passage périodique.
  derniere_synchro timestamptz,
  -- Hammerhead n'accepte plus notre accès : l'écran propose de relier à nouveau.
  acces_perdu_le timestamptz,
  -- Une sortie est rangée et le plan n'en tient pas encore compte (garde des 10 minutes, panne) : le passage suivant reprend.
  a_recaler_depuis timestamptz,
  -- Un seul passage à la fois refait le plan d'un coureur : deux en même temps doubleraient son calendrier.
  recalage_pris_le timestamptz
);
create unique index if not exists hammerhead_liaisons_compte_key on public.hammerhead_liaisons (hammerhead_user_id);

-- Les sorties déjà traitées, pour ne pas retélécharger un fichier à chaque passage. L'identifiant seul, aucune mesure.
create table if not exists public.hammerhead_vues (
  user_id uuid not null references public.hammerhead_liaisons(user_id) on delete cascade,
  activite_id text not null,
  vue_le timestamptz not null default now(),
  primary key (user_id, activite_id)
);

alter table public.hammerhead_liaisons enable row level security;
alter table public.hammerhead_vues enable row level security;
revoke all on table public.hammerhead_liaisons from anon, authenticated;
revoke all on table public.hammerhead_vues from anon, authenticated;
grant select, insert, update, delete on table public.hammerhead_liaisons to service_role;
grant select, insert, update, delete on table public.hammerhead_vues to service_role;
comment on table public.hammerhead_liaisons is 'Compte Hammerhead relié directement : identifiant et jetons. Secret, serveur seulement.';
