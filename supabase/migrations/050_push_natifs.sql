-- ─────────────────────────────────────────────────────────────────────────────
--  050 — LES JETONS D'APPAREIL DE L'APPLI IPHONE (03/12/2026)
--
--  La fenêtre web de l'appli des stores n'a pas le push du web : le téléphone donne un
--  « jeton d'appareil » d'Apple, et le serveur écrit à Apple (src/lib/push/apns.ts).
--  À exécuter À LA MAIN dans l'éditeur SQL de Supabase, comme les autres migrations.
--
--  Le contrat est repris du code :
--    · écriture  : upsert { user_id, jeton, plateforme, user_agent, vu_le }
--                  avec `onConflict: "jeton"` (/api/push/natif) → `jeton` UNIQUE ;
--    · lecture   : select jeton where user_id = … (src/lib/push/envoyer.ts) ;
--    · nettoyage : delete where jeton = … (Apple répond 410 : l'appli n'est plus là)
--                  et delete where jeton = … and user_id = … (déconnexion).
--
--  ⚠️ TOUS CES ACCÈS PASSENT PAR LA CLÉ DE SERVICE, qui ignore la RLS. La politique
--  ci-dessous évite qu'une table de données personnelles reste ouverte, et sert le jour où
--  un composant client la lirait. Même forme que 031_push_subscriptions.sql (sans `drop`).
-- ─────────────────────────────────────────────────────────────────────────────

create table if not exists public.push_natifs (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users(id) on delete cascade,
  -- Le jeton qu'Apple donne à CETTE installation de l'appli. Unique : un téléphone ne
  -- reçoit les notifications que d'un compte, celui qui s'y est connecté en dernier.
  jeton       text not null unique,
  plateforme  text not null default 'ios' check (plateforme in ('ios')),
  -- Pour dire à l'athlète QUEL appareil est inscrit. Tronqué à 300 par le code.
  user_agent  text,
  created_at  timestamptz not null default now(),
  -- Dernière inscription vue (l'appli la renouvelle à chaque ouverture).
  vu_le       timestamptz not null default now()
);

create index if not exists push_natifs_user_id_idx
  on public.push_natifs (user_id);

alter table public.push_natifs enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'push_natifs'
      and policyname = 'push_natifs_self'
  ) then
    create policy push_natifs_self on public.push_natifs
      for all
      using (auth.uid() = user_id)
      with check (auth.uid() = user_id);
  end if;
end $$;
