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
  derniere_reception timestamptz,
  -- Le jour de la FC de repos en base : un résumé en retard ne la remplace pas.
  fc_repos_le date,
  -- Accord À PART pour l'envoi du plan vers Garmin. NULL : rien ne part.
  envoi_accepte_le timestamptz,
  -- Garmin refuse le plan : le coureur ne lui a pas donné cette autorisation. NULL : rien à signaler.
  envoi_refuse_le timestamptz,
  -- Garmin n'accepte plus notre accès (retiré chez lui, ou expiré) : l'écran propose de relier à nouveau.
  acces_perdu_le timestamptz,
  -- LE PLAN RESTE À REVOIR : posée dès qu'une séance ou une nuit est rangée, effacée une fois le plan refait. Un envoi
  -- arrivé juste après un autre, ou une coupure, n'est donc pas oublié : le passage suivant reprend la ligne.
  a_recaler_depuis timestamptz,
  a_recaler_seance boolean not null default false,
  a_recaler_nuit date,
  -- Un seul passage à la fois refait le plan d'un coureur : le sommeil et la VFC arrivent à quelques secondes d'écart.
  recalage_pris_le timestamptz,
  -- Une seule réception de santé à la fois par coureur : sinon le sommeil et la VFC, arrivés ensemble, s'effacent l'un l'autre.
  rangement_pris_le timestamptz
);
-- Un compte Garmin ne sert qu'UN compte Pacevo : ses séances arrivent sous ce seul identifiant.
create unique index if not exists garmin_liaisons_garmin_user_id_key on public.garmin_liaisons (garmin_user_id);

alter table public.garmin_liaisons enable row level security;
revoke all on table public.garmin_liaisons from anon, authenticated;
grant select, insert, update, delete on table public.garmin_liaisons to service_role;
comment on table public.garmin_liaisons is 'Compte Garmin relié directement : identifiant et jetons. Secret, serveur seulement.';

-- Ce que Pacevo a posé dans le calendrier Garmin : sans elle, on ne saurait plus quoi retirer.
create table if not exists public.garmin_seances (
  user_id uuid not null references public.garmin_liaisons(user_id) on delete cascade,
  date date not null,
  creneau text not null default '' check (creneau in ('', 'matin', 'soir', 'defi')),
  workout_id text not null,
  -- NULL : créée mais pas encore à l'agenda, à refaire.
  schedule_id text,
  empreinte text not null,
  primary key (user_id, date, creneau)
);
alter table public.garmin_seances enable row level security;
revoke all on table public.garmin_seances from anon, authenticated;
grant select, insert, update, delete on table public.garmin_seances to service_role;
comment on table public.garmin_seances is 'Séances du plan posées par Pacevo chez Garmin. Serveur seulement.';

-- Les nuits reçues : une version définitive remplace la provisoire, et une nuit reçue trop tôt attend ici.
create table if not exists public.garmin_nuits (
  user_id uuid not null references public.garmin_liaisons(user_id) on delete cascade,
  date date not null,
  debut bigint,
  fin bigint,
  finale boolean not null default false,
  -- Donnée de santé, gardée 10 jours au plus.
  attente jsonb,
  primary key (user_id, date)
);
alter table public.garmin_nuits enable row level security;
revoke all on table public.garmin_nuits from anon, authenticated;
grant select, insert, update, delete on table public.garmin_nuits to service_role;
comment on table public.garmin_nuits is 'Suivi des nuits reçues de Garmin (provisoires, définitives). Serveur seulement.';

-- Contrôle : select count(*) from public.garmin_liaisons;  -- 0 juste après
