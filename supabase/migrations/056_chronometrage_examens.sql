-- 056 : MÉMOIRE DES ÉVÉNEMENTS CHRONOMÉTRAGE.COM EXAMINÉS (14/12/2026).
--
-- La mise à jour quotidienne (`lib/races/chronometrageSynchro`) lit au plus 12 fiches d'événements
-- par jour. Sans mémoire, un événement refusé (aucune distance lisible, enfants seulement, déjà au
-- catalogue sous une autre source…) était relu CHAQUE jour : douze refusés devant un bon bloquaient
-- son import pour toujours (relecture du 14/12/2026). Ici : le dernier examen de chaque événement ;
-- un refusé n'est relu qu'au plus une fois tous les 7 jours.
--
-- Écrite uniquement par la route serveur (clé de service) : RLS sans politique, droits retirés au
-- public. Le code fonctionne sans cette table (il le signale dans le journal et relit chaque jour).
-- À exécuter dans l'éditeur SQL de Supabase. Ne contient aucune donnée personnelle.

create table if not exists public.chronometrage_examens (
  slug text primary key check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug) <= 120),
  resultat text not null check (resultat in ('importee', 'doublon', 'incomplete', 'illisible', 'refusee')),
  examine_le timestamptz not null default now()
);
alter table public.chronometrage_examens enable row level security;
revoke all on table public.chronometrage_examens from anon, authenticated;
comment on table public.chronometrage_examens is
  'Dernier examen de chaque événement Chronométrage.com par la synchro quotidienne (relecture espacée des refusés). Serveur seulement.';

-- Contrôle : select count(*) from public.chronometrage_examens;  -- 0 juste après, puis ~20 après le premier passage
