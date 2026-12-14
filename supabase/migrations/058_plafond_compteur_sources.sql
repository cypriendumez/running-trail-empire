-- 058 : PLAFOND ANTI-GONFLEMENT du compteur par source (bilan promis à Top Chrono).
--
-- La migration 055 est DÉJÀ appliquée en production : on ne la modifie pas. Celle-ci remplace
-- seulement la fonction d'incrément : au-delà de 500 vues ou de 500 clics par jour et par course,
-- le compteur ne monte plus (même valeur que PLAFOND_JOUR, src/lib/races/sourcesSuivies.ts).
-- Aucune donnée personnelle, aucune table ni colonne nouvelle. À exécuter dans l'éditeur SQL Supabase.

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
    set views  = least(s.views  + excluded.views,  500),
        clicks = least(s.clicks + excluded.clicks, 500);
end;
$$;

revoke all on function public.compter_source_course(text, uuid, text) from public, anon, authenticated;
grant execute on function public.compter_source_course(text, uuid, text) to service_role;
