-- 046 : ATTRIBUTION DES DONNÉES DATATOURISME, FICHE PAR FICHE (29/11/2026).
--
-- Licence Ouverte / CGU DATAtourisme v2.0, art. 65 : la réutilisation cite le CRÉATEUR de chaque
-- fiche (office de tourisme) et la DATE de sa dernière mise à jour. Le catalogue n'écrivait que
-- « DATAtourisme » (verdict @Trésorier du 29/11/2026 : RENVOYÉ). Ces deux colonnes portent la
-- mention, pour les courses importées ET pour celles dont seule la date vient de DATAtourisme.
-- À exécuter dans l'éditeur SQL de Supabase (aucune RPC exec_sql n'existe).
alter table public.races add column if not exists source_createur text;
alter table public.races add column if not exists source_date_maj date;
comment on column public.races.source_createur is 'Créateur de la donnée reprise (DATAtourisme : office de tourisme), à citer sur la fiche';
comment on column public.races.source_date_maj is 'Date de dernière mise à jour de la donnée reprise, à citer sur la fiche';
