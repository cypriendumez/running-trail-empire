-- ─────────────────────────────────────────────────────────────────────────────
--  045 — COMPTES BLOQUÉS, TENUS PAR LA BASE (29/11/2026).
--
--  Première version : la liste dans les préférences (`notifications.user_settings`),
--  relue puis réécrite en entier. Deux relectures indépendantes l'ont refusée :
--   · deux enregistrements qui se croisent s'écrasent : un blocage pouvait disparaître
--     sans signal ;
--   · rien en base n'empêchait un compte bloqué de recréer l'abonnement par un appel
--     direct (PostgREST, clé publique), ni de lire les publications « publiques ».
--  Une table : bloquer = une ligne insérée, débloquer = une ligne retirée. Atomique.
--
--  À exécuter à la main dans l'éditeur SQL de Supabase. Ne modifie aucune ligne
--  existante. Rejouable. Tant qu'elle n'est pas passée, l'application dit que le
--  blocage n'est pas encore disponible (et rien d'autre ne casse).
-- ─────────────────────────────────────────────────────────────────────────────

create table if not exists public.blocages (
  bloqueur   uuid not null references public.profiles(id) on delete cascade,
  bloque     uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (bloqueur, bloque),
  constraint blocages_pas_soi_meme check (bloqueur <> bloque)
);
create index if not exists blocages_bloque_idx on public.blocages (bloque);

-- Chacun voit et gère SES blocages ; personne ne voit qui l'a bloqué.
alter table public.blocages enable row level security;
-- Créées seulement si absentes (pas de DROP : l'éditeur Supabase le signalerait
-- comme destructif). Le second verrou est celui de toutes les tables (migration 041).
do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'blocages' and policyname = 'blocages_proprietaire') then
    create policy blocages_proprietaire on public.blocages for all to authenticated
      using (auth.uid() = bloqueur) with check (auth.uid() = bloqueur);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'blocages' and policyname = 'exiger_aal2_si_mfa') then
    create policy exiger_aal2_si_mfa on public.blocages as restrictive for all to authenticated
      using ((select public.exigence_mfa_respectee())) with check ((select public.exigence_mfa_respectee()));
  end if;
end $$;

-- A et B se sont-ils bloqués, dans un sens ou dans l'autre ? DEFINER : lit la table
-- au-delà de la RLS, mais ne rend qu'un booléen.
-- ⚠️ DANS UN SCHÉMA NON EXPOSÉ (`prive`), PAS DANS `public` (relecture du 29/11/2026) :
-- PostgREST publie toute fonction de `public` en RPC ; n'importe quel inscrit aurait pu
-- appeler bloque_entre(moi, X) et apprendre si X l'a bloqué. Le déclencheur et la
-- politique s'en servent ; l'API, non.
create schema if not exists prive;
revoke all on schema prive from public, anon;
grant usage on schema prive to authenticated, service_role;

create or replace function prive.bloque_entre(a uuid, b uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  -- Et seulement pour une paire dont on fait partie : un inscrit ne peut pas tester
  -- qui a bloqué qui (le service, sans auth.uid(), passe pour les routes serveur).
  select (auth.uid() is null or auth.uid() in (a, b)) and exists (
    select 1 from public.blocages
    where (bloqueur = a and bloque = b) or (bloqueur = b and bloque = a)
  );
$$;
revoke all on function prive.bloque_entre(uuid, uuid) from public, anon;
grant execute on function prive.bloque_entre(uuid, uuid) to authenticated, service_role;

-- Un abonnement entre deux comptes bloqués est refusé, quel que soit le chemin.
-- (Le déclencheur 044 décide le statut ; celui-ci passe avant, par ordre alphabétique.)
create or replace function public.follows_refuse_bloques()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  if prive.bloque_entre(new.follower_id, new.following_id) then
    -- Message NEUTRE : il ne doit pas apprendre au bloqué qu'il l'est.
    raise exception 'Abonnement impossible';
  end if;
  return new;
end;
$$;
create or replace trigger follows_a_refuse_bloques
  before insert on public.follows
  for each row execute function public.follows_refuse_bloques();

-- Les publications d'un compte qui m'a bloqué (ou que j'ai bloqué) ne me sont plus
-- lisibles, même « publiques ». Reprend la règle de 044 et ajoute le blocage.
alter policy posts_lecture on public.activity_posts
  using (
    auth.uid() = user_id
    or (
      not prive.bloque_entre(user_id, auth.uid())
      and (
        (visibility = 'public' and public.compte_est_prive(user_id) = false)
        or (visibility in ('public', 'followers') and exists (
              select 1 from public.follows f
              where f.following_id = activity_posts.user_id
                and f.follower_id = auth.uid()
                and f.status = 'accepted'))
      )
    )
  );
