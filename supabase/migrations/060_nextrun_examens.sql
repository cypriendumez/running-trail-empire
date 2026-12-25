-- 060 : MÉMOIRE DES ÉVÉNEMENTS NEXTRUN EXAMINÉS (18/12/2026).
--
-- La mise à jour quotidienne (`lib/races/nextrunSynchro`) lit le plan du site de NextRun (~143
-- événements, la plupart avec leur édition PASSÉE en ligne), puis au plus 15 fiches par jour. Sans
-- mémoire, les mêmes fiches refusées (édition passée, vélo, triathlon, aucune distance lisible…)
-- seraient relues chaque jour et les nouvelles n'arriveraient jamais. Ici : le dernier examen de chaque
-- événement. Un refusé n'est relu que si le plan du site le dit modifié depuis (`lastmod`), ou au plus
-- tard après 30 jours. Même table que `chronometrage_examens` (migration 056), pour NextRun.
--
-- Écrite uniquement par la route serveur (clé de service) : RLS sans politique, droits retirés au
-- public. Le code fonctionne sans cette table (il le signale dans le journal et relit chaque jour).
-- À exécuter dans l'éditeur SQL de Supabase. Ne contient aucune donnée personnelle.

create table if not exists public.nextrun_examens (
  slug text primary key check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug) <= 120),
  resultat text not null check (resultat in ('importee', 'doublon', 'incomplete', 'illisible', 'refusee')),
  examine_le timestamptz not null default now()
);
alter table public.nextrun_examens enable row level security;
revoke all on table public.nextrun_examens from anon, authenticated;
comment on table public.nextrun_examens is
  'Dernier examen de chaque événement NextRun par la synchro quotidienne (relecture espacée des refusés). Serveur seulement.';

-- Contrôle : select count(*) from public.nextrun_examens;  -- 0 juste après, puis ~15 après le premier passage
