-- ─────────────────────────────────────────────────────────────────────────────
--  048 — SIGNALER UN CONTENU (30/11/2026).
--
--  Audit des stores du 30/11/2026 (B1) : publications, commentaires, messages, clubs,
--  défis et profils publics n'avaient aucun bouton « Signaler ». Apple 1.2 exige « a
--  mechanism to report offensive content and timely responses », Google Play (contenus
--  des utilisateurs) « an in-app system for reporting ». Le blocage existe (045).
--
--  Une ligne par signalement : qui signale, quel contenu (type + identifiant), son auteur,
--  le motif (liste courte), des précisions bornées, la date et le statut. AUCUNE copie du
--  contenu : /admin/signalements le relit au moment de le traiter.
--
--  À exécuter à la main dans l'éditeur SQL de Supabase. Ne modifie aucune ligne
--  existante. Rejouable. Tant qu'elle n'est pas passée, la route répond que le
--  signalement n'est pas encore activé (503, journalisé) — jamais un faux « merci ».
-- ─────────────────────────────────────────────────────────────────────────────

create table if not exists public.signalements (
  id           uuid primary key default gen_random_uuid(),
  signaleur    uuid not null references public.profiles(id) on delete cascade,
  type_contenu text not null,
  contenu_id   uuid not null,
  -- L'auteur du contenu, relu par le serveur au moment du signalement (null : inconnu
  -- ou compte supprimé depuis).
  auteur_id    uuid references public.profiles(id) on delete set null,
  motif        text not null,
  precisions   text,
  statut       text not null default 'nouveau',
  created_at   timestamptz not null default now(),
  traite_at    timestamptz,
  constraint signalements_type_valide check (type_contenu in ('post', 'commentaire', 'message', 'club', 'defi', 'profil')),
  constraint signalements_motif_valide check (motif in ('harcelement', 'haine', 'sexuel', 'violence', 'spam', 'autre')),
  constraint signalements_precisions_bornees check (precisions is null or char_length(precisions) <= 500),
  constraint signalements_statut_valide check (statut in ('nouveau', 'traite')),
  constraint signalements_pas_soi_meme check (auteur_id is null or auteur_id <> signaleur),
  -- Le même contenu signalé deux fois par la même personne : une seule ligne.
  constraint signalements_unique unique (signaleur, type_contenu, contenu_id)
);
create index if not exists signalements_file_idx on public.signalements (statut, created_at desc);
create index if not exists signalements_contenu_idx on public.signalements (type_contenu, contenu_id);

-- Le signaleur INSÈRE et LIT les siens ; il ne les modifie ni ne les supprime (le statut
-- appartient à l'éditeur). L'éditeur lit et traite tout par le client service role, qui
-- passe outre la RLS. Aucune politique ne joint `profiles`.
alter table public.signalements enable row level security;
-- Créées seulement si absentes (pas de DROP : l'éditeur Supabase le signalerait comme
-- destructif). Le dernier verrou est celui de toutes les tables (migration 041).
do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'signalements' and policyname = 'signalements_insertion') then
    create policy signalements_insertion on public.signalements for insert to authenticated
      with check (auth.uid() = signaleur and statut = 'nouveau' and traite_at is null);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'signalements' and policyname = 'signalements_lecture') then
    create policy signalements_lecture on public.signalements for select to authenticated
      using (auth.uid() = signaleur);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'signalements' and policyname = 'exiger_aal2_si_mfa') then
    create policy exiger_aal2_si_mfa on public.signalements as restrictive for all to authenticated
      using ((select public.exigence_mfa_respectee())) with check ((select public.exigence_mfa_respectee()));
  end if;
end $$;

-- Les visiteurs anonymes n'ont rien à faire ici (comme 023).
revoke all on table public.signalements from anon;

-- Vérification après exécution :
-- select policyname, cmd, permissive from pg_policies where tablename = 'signalements' order by 1;
