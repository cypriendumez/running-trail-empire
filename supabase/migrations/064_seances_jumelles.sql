-- 064 : LA MÊME SORTIE PAR DEUX SOURCES, RETENUE D'UN ENVOI À L'AUTRE (25/12/2026).
--
-- Garmin et Hammerhead envoient les sorties UNE PAR UNE. Un aller-retour le même jour (30 et 31 min, 10 km), dont seul l'aller
-- était déjà là par le téléphone : l'aller passait pour cette séance, puis le retour aussi, et le retour n'entrait jamais.
-- Ici : quelle séance déjà en base a servi de jumelle, et à quelle sortie. La sortie est gardée (`ligne`, avec sa FC) pour être
-- écrite si une autre, plus proche, prend sa place. Une séance n'a qu'une jumelle PAR MARQUE : deux envois simultanés ne la
-- prennent pas tous les deux, et la même sortie vue par Garmin et par Hammerhead est reconnue deux fois.
-- À exécuter dans l'éditeur SQL de Supabase AVANT d'ouvrir Garmin ou Hammerhead en direct.

create table if not exists public.seances_jumelles (
  user_id uuid not null references public.profiles(id) on delete cascade,
  external_id text not null,
  marque text not null,
  workout_id uuid not null references public.workouts(id) on delete cascade,
  ligne jsonb not null,
  primary key (user_id, external_id),
  unique (user_id, marque, workout_id)
);
create index if not exists seances_jumelles_workout_idx on public.seances_jumelles (workout_id);
alter table public.seances_jumelles enable row level security;
revoke all on table public.seances_jumelles from anon, authenticated;
grant select, insert, update, delete on table public.seances_jumelles to service_role;
comment on table public.seances_jumelles is 'Sorties reçues en direct déjà présentes par une autre source. Serveur seulement.';

-- L'heure de départ, quand la marque la donne : deux appareils partis ensemble ont suivi la même sortie, l'aller et le retour non.
alter table public.workouts add column if not exists debut timestamptz;

-- UN SEUL TRAVAIL À LA FOIS PAR COUREUR entre Garmin et Hammerhead (`src/lib/coach/placeSeule.ts`) : ranger une sortie, refaire
-- le plan. La ligne part à la fin ; restée plus de deux minutes, elle se reprend.
create table if not exists public.travaux_en_cours (
  user_id uuid not null references public.profiles(id) on delete cascade,
  travail text not null,
  pris_le timestamptz not null,
  primary key (user_id, travail)
);
alter table public.travaux_en_cours enable row level security;
revoke all on table public.travaux_en_cours from anon, authenticated;
grant select, insert, update, delete on table public.travaux_en_cours to service_role;
comment on table public.travaux_en_cours is 'Rangement ou plan en cours, un par coureur. Serveur seulement.';
