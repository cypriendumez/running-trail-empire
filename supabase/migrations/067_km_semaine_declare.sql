-- 067 : LE VOLUME DÉCLARÉ À L'INSCRIPTION (26/12/2026)
--
-- Garmin et Polar ne donnent aucune séance d'avant la liaison. Le premier plan part donc de ce que le coureur déclare
-- courir en ce moment et de sa plus longue sortie du dernier mois (src/lib/coach/volumeDeclare.ts), puis de ses vraies
-- séances. Nombre NULL et date remplie = « Je ne sais pas » ; les deux NULL = question sans réponse.
-- `km_semaine_prudent_le` : la déclaration, désignée par sa date, dont le départ reste borné à 15 km. Écrite par le coach.
-- ⚠️ Ce n'est PAS `target_weekly_km` (035), le volume qu'il vise.
-- À exécuter dans l'éditeur SQL de Supabase, AVANT la mise en ligne.

alter table public.profiles
  add column if not exists km_semaine_declare integer,
  add column if not exists km_semaine_declare_le date,
  add column if not exists longue_declaree_km integer,
  add column if not exists km_semaine_prudent_le date;

alter table public.profiles drop constraint if exists profiles_km_semaine_declare_check;
alter table public.profiles add constraint profiles_km_semaine_declare_check
  check (km_semaine_declare is null or km_semaine_declare between 0 and 200);

alter table public.profiles drop constraint if exists profiles_longue_declaree_km_check;
alter table public.profiles add constraint profiles_longue_declaree_km_check
  check (longue_declaree_km is null or longue_declaree_km between 1 and 100);
