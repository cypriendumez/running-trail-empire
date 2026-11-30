-- 047 : COURSES MISES DE CÔTÉ (30/11/2026, décision de Cyprien).
--
-- Seules les courses de sources légales restent sur le site. Les lignes venues de
-- finishers.com (CGU du 27/10/2026 : calendrier protégé, robots et constitution d'un
-- calendrier interdits « sauf accord écrit préalable ») et de jogging-plus.com /
-- running.life (aucune licence) passent dans `races_reserve` : hors ligne, illisibles
-- par l'application (RLS sans politique, droits retirés à anon et authenticated), prêtes
-- à revenir d'un seul SQL si un accord écrit arrive (voir « RETOUR » en bas).
--
-- Comptage en lecture seule le 30/11/2026 : 14 239 lignes à mettre de côté sur 14 331 ;
-- aucune liée à un résultat (`race_results`), un Ghost Runner ou un favori ; les objectifs
-- de course (`notifications` planned_race) gardent leur propre copie du nom et de la date.
-- Sauvegarde complète de la table, hors dépôt, avant exécution.
--
-- À exécuter dans l'éditeur SQL de Supabase, APRÈS le déploiement qui retire le chiffre
-- « 10 000+ courses » de la page d'accueil. Tout se fait en une transaction : si la copie
-- n'est pas complète, rien n'est retiré.

begin;

-- Création STRICTE : si la table existe déjà (essai précédent), tout s'arrête ici. Créée
-- dans cette transaction par `like`, ses colonnes suivent exactement l'ordre de `races`,
-- puis `motif` et `mis_de_cote_le` : l'insertion `r.*` ci-dessous ne peut pas se décaler.
create table public.races_reserve
  (like public.races including defaults including constraints including indexes);
alter table public.races_reserve add column motif text;
alter table public.races_reserve add column mis_de_cote_le timestamptz not null default now();
alter table public.races_reserve enable row level security;
revoke all on table public.races_reserve from anon, authenticated;
comment on table public.races_reserve is
  'Courses mises de côté le 30/11/2026 (finishers, jogging-plus) : hors ligne, en attente d''un accord écrit. Jamais lue par l''application.';

insert into public.races_reserve
select r.*,
       case when coalesce(r.source_id, '') ~ '^[0-9a-f]{8}-'
              or coalesce(r.registration_url, '') ~ 'finishers\.com/course/'
            then 'finishers' else 'jogging-plus' end,
       now()
from public.races r
where coalesce(r.source_id, '') not like 'dt:%'
  and (coalesce(r.source_id, '') ~ '^[0-9a-f]{8}-'
       or coalesce(r.registration_url, '') ~ 'finishers\.com/course/'
       or coalesce(r.registration_url, '') ilike '%jogging-plus%'
       or coalesce(r.organization, '') ilike '%jogging%');

do $$
declare n_cible int; n_copie int;
begin
  select count(*) into n_cible from public.races r
  where coalesce(r.source_id, '') not like 'dt:%'
    and (coalesce(r.source_id, '') ~ '^[0-9a-f]{8}-'
         or coalesce(r.registration_url, '') ~ 'finishers\.com/course/'
         or coalesce(r.registration_url, '') ilike '%jogging-plus%'
         or coalesce(r.organization, '') ilike '%jogging%');
  select count(*) into n_copie from public.races r
  where exists (select 1 from public.races_reserve s where s.id = r.id);
  if n_cible <> n_copie then
    raise exception 'Réserve incomplète : % lignes à mettre de côté, % copiées. Rien n''est retiré.', n_cible, n_copie;
  end if;
  -- Le périmètre a été compté à 14 239 le 30/11/2026 (aucune ligne prise par le seul mot
  -- « jogging » dans l'organisateur). Un écart de plus de 3 % veut dire que le catalogue a
  -- changé depuis : on s'arrête plutôt que de retirer ce qu'on n'a pas relu.
  if n_cible < 13800 or n_cible > 14700 then
    raise exception 'Périmètre inattendu : % lignes (14 239 comptées le 30/11/2026). Rien n''est retiré.', n_cible;
  end if;
end $$;

delete from public.races r
where exists (select 1 from public.races_reserve s where s.id = r.id);

commit;

-- Contrôle (à lancer après) : il doit rester une centaine de lignes, et 14 239 en réserve.
-- select (select count(*) from public.races) as en_ligne, (select count(*) from public.races_reserve) as de_cote;

-- ─── RETOUR, le jour d'un accord écrit (ne PAS exécuter avant) ───────────────────
-- Remplacer 'finishers' par la source qui a donné son accord. Les colonnes sont nommées
-- une à une pour ne pas dépendre de leur ordre.
--
-- begin;
-- do $$
-- declare cols text;
-- begin
--   select string_agg(quote_ident(column_name), ', ' order by ordinal_position) into cols
--   from information_schema.columns where table_schema = 'public' and table_name = 'races';
--   execute format('insert into public.races (%1$s) select %1$s from public.races_reserve where motif = %2$L on conflict (id) do nothing', cols, 'finishers');
-- end $$;
-- delete from public.races_reserve s where s.motif = 'finishers' and exists (select 1 from public.races r where r.id = s.id);
-- commit;
