-- 055 — Compteur par source de course : vues des fiches et clics sortants (bilan Top Chrono).
--
-- Pourquoi : Pacevo a promis à Top Chrono (accord du 06/12/2026) un bilan début février 2027 :
-- nombre de visites des fiches de leurs courses et nombre de clics vers leur site. Générique :
-- une ligne par jour, par source partenaire et par course (src/lib/races/sourcesSuivies.ts).
--
-- ⚠️ AUCUNE DONNÉE PERSONNELLE : ni adresse IP, ni compte, ni empreinte, ni appareil, ni langue.
-- Deux compteurs, c'est tout.
-- ⚠️ PAS DE CLÉ ÉTRANGÈRE vers races : le dédoublonnage du mardi supprime des courses, et le
-- bilan d'un partenaire ne doit pas perdre leurs vues passées.
-- ⚠️ RLS ACTIVÉE, AUCUNE POLITIQUE : ni lecture ni écriture pour anon/authenticated. Seul le
-- rôle de service (routes serveur) lit la table et appelle la fonction d'incrément.
--
-- À exécuter par Cyprien dans l'éditeur SQL de Supabase. Rejouable sans dommage.

create table if not exists public.race_source_stats (
  day     date    not null,
  source  text    not null check (source ~ '^[a-z0-9-]{2,30}$'),
  race_id uuid    not null,
  views   integer not null default 0 check (views >= 0),
  clicks  integer not null default 0 check (clicks >= 0),
  primary key (day, source, race_id)
);

create index if not exists race_source_stats_source_day_idx on public.race_source_stats (source, day);

alter table public.race_source_stats enable row level security;
revoke all on table public.race_source_stats from anon, authenticated;
grant select, insert, update on table public.race_source_stats to service_role;

-- Incrément ATOMIQUE (insert … on conflict do update) : deux clics simultanés ne s'écrasent pas.
-- Le jour est celui de Paris, calculé ici : l'appelant ne choisit pas la date.
create or replace function public.compter_source_course(p_source text, p_race uuid, p_type text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_type not in ('vue', 'clic') then
    raise exception 'type de comptage inconnu : %', p_type;
  end if;
  insert into public.race_source_stats as s (day, source, race_id, views, clicks)
  values (
    (now() at time zone 'Europe/Paris')::date,
    p_source,
    p_race,
    case when p_type = 'vue' then 1 else 0 end,
    case when p_type = 'clic' then 1 else 0 end
  )
  on conflict (day, source, race_id) do update
    set views  = s.views  + excluded.views,
        clicks = s.clicks + excluded.clicks;
end;
$$;

revoke all on function public.compter_source_course(text, uuid, text) from public, anon, authenticated;
grant execute on function public.compter_source_course(text, uuid, text) to service_role;
