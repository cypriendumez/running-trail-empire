-- ─────────────────────────────────────────────────────────────────────────────
-- 068 : une photo n'est visible des AUTRES qu'après validation par l'éditeur (02/01/2027).
--
-- Règle Apple 1.2 (contenus des utilisateurs) : « a method for filtering objectionable
-- material from being posted ». Les textes ont leur filtre ; les photos partaient en ligne
-- sans aucun contrôle. Décision de Cyprien : validation avant publication.
--
-- La table ne garde que des DÉCISIONS. Pas de ligne = pas encore validée = invisible des
-- autres (l'auteur, lui, voit toujours sa photo). Rien ne sort par oubli.
--   cle    : chemin du fichier privé (« <compte>/<uuid>.jpeg »), ou adresse publique d'une
--            photo de profil déjà en ligne ;
--   genre  : seance, club, ou profil ;
--   statut : attente (photo de profil déposée, à regarder), validee, refusee.
--
-- À EXÉCUTER À LA MAIN, UNE FOIS, dans l'éditeur SQL de Supabase (projet running-trail-empire),
-- AVANT la mise en ligne du code. Sans ce SQL : les photos de séance et du Club restent
-- cachées aux autres, et changer de photo de profil répond « indisponible ».
-- ─────────────────────────────────────────────────────────────────────────────
begin;

create table if not exists public.photos_controle (
  cle        text primary key check (length(cle) between 1 and 600),
  user_id    uuid not null references auth.users(id) on delete cascade,
  genre      text not null check (genre in ('seance', 'club', 'profil')),
  statut     text not null check (statut in ('attente', 'validee', 'refusee')),
  created_at timestamptz not null default now(),
  decide_at  timestamptz
);
create index if not exists photos_controle_user on public.photos_controle (user_id, created_at desc);

-- RLS : chacun LIT les décisions sur SES photos (pour les lui dire à l'écran) ; personne
-- n'écrit depuis le navigateur. Les décisions passent par le serveur (clé de service).
alter table public.photos_controle enable row level security;
revoke all on public.photos_controle from anon, authenticated;
grant select on public.photos_controle to authenticated;
do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'photos_controle' and policyname = 'photos_controle lecture proprietaire') then
    create policy "photos_controle lecture proprietaire" on public.photos_controle
      for select using (auth.uid() = user_id);
  end if;
  -- Comme les autres tables de coureur : double authentification exigée si elle est activée.
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'photos_controle' and policyname = 'exiger_aal2_si_mfa') then
    create policy exiger_aal2_si_mfa on public.photos_controle as restrictive for all to authenticated
      using ((select public.exigence_mfa_respectee())) with check ((select public.exigence_mfa_respectee()));
  end if;
end $$;

-- `profiles.avatar_url` ne se pose plus depuis le navigateur : la politique de 001 laisse
-- chacun écrire sa ligne, donc un client modifié y mettrait n'importe quelle image, sans
-- validation. L'effacer (null) reste permis. Même lecture du rôle que 036 : la clé de
-- service et l'éditeur SQL ne sont jamais bridés.
create or replace function public.profiles_avatar_par_le_serveur()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_role text := coalesce(
    nullif(current_setting('request.jwt.claim.role', true), ''),
    nullif(current_setting('request.jwt.claims', true), '')::json ->> 'role'
  );
begin
  if v_role in ('authenticated', 'anon') and new.avatar_url is not null then
    if tg_op = 'INSERT' then
      raise exception 'profiles : la photo de profil passe par le serveur';
    elsif new.avatar_url is distinct from old.avatar_url then
      raise exception 'profiles : la photo de profil passe par le serveur';
    end if;
  end if;
  return new;
end;
$$;

do $$
begin
  if not exists (
    select 1 from pg_trigger
    where tgname = 'trg_profiles_avatar_par_le_serveur' and tgrelid = 'public.profiles'::regclass
  ) then
    create trigger trg_profiles_avatar_par_le_serveur
      before insert or update on public.profiles
      for each row execute function public.profiles_avatar_par_le_serveur();
  end if;
end $$;

commit;

-- Vérification (attendu : 1 ligne, relrowsecurity = true ; 1 déclencheur) :
-- select relname, relrowsecurity from pg_class where oid = 'public.photos_controle'::regclass;
-- select policyname from pg_policies where schemaname = 'storage';  -- attendu : aucune (vu le 02/01/2027)
-- select tgname from pg_trigger where tgname = 'trg_profiles_avatar_par_le_serveur';
