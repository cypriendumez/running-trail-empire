-- ─────────────────────────────────────────────────────────────────────────────
--  052 — SIGNALER UNE RÉPONSE DE L'IA, ET UNE SUPPRESSION DE COMPTE QUI NE BLOQUE PLUS (03/12/2026).
--
--  (051 est réservé au push Android, voir appli/store/fiche-google-play.md.)
--
--  1. Google Play (règle sur le contenu généré par l'IA) exige que l'utilisateur puisse signaler
--     un contenu produit par l'IA SANS quitter l'application. Les textes de Gemini (analyse de
--     séance, bilan de la semaine, avis du coach, cours, assistant d'aide, séance du jour) portent
--     désormais un bouton « Signaler cette réponse ».
--
--     Contrairement à `signalements` (048), la ligne GARDE UNE COPIE DU TEXTE signalé : ces textes ne
--     vivent pas tous dans une table (le cours et l'assistant ne sont gardés nulle part), et l'éditeur
--     doit pouvoir lire ce que l'IA a écrit. C'est le texte que le coureur a reçu, qu'il choisit
--     d'envoyer ; il est effacé avec son compte (cascade). La politique de confidentialité le dit (§ 2).
--
--  2. `team_challenges.created_by` référençait `profiles(id)` SANS règle de suppression (relevé en
--     production le 03/12/2026, `confdeltype = 'a'`) : supprimer le compte d'un créateur de défi
--     d'équipe aurait été REFUSÉ par la base, et la page publique /suppression-compte aurait menti.
--     Aucun défi d'équipe n'existe encore : la contrainte passe à `on delete set null`, comme
--     `challenges`, `clubs` et `segments` (le défi reste pour ses membres, sans lien avec le compte).
--
--  À exécuter à la main dans l'éditeur SQL de Supabase. Ne modifie aucune ligne existante. Rejouable.
--  Tant qu'elle n'est pas passée, la route répond que le signalement n'est pas encore activé (503,
--  journalisé) — jamais un faux « merci ».
-- ─────────────────────────────────────────────────────────────────────────────

create table if not exists public.signalements_ia (
  id          uuid primary key default gen_random_uuid(),
  signaleur   uuid not null references public.profiles(id) on delete cascade,
  fonction    text not null,
  motif       text not null,
  -- Le texte de l'IA tel que le coureur l'a reçu (borné), et son empreinte pour ne garder qu'une
  -- ligne si la même personne signale deux fois la même réponse.
  extrait     text not null,
  empreinte   text not null,
  precisions  text,
  statut      text not null default 'nouveau',
  created_at  timestamptz not null default now(),
  traite_at   timestamptz,
  constraint signalements_ia_fonction_valide check (fonction in ('analyse_seance', 'bilan', 'avis_coach', 'cours', 'assistant', 'seance_du_jour')),
  constraint signalements_ia_motif_valide check (motif in ('dangereux', 'faux', 'offensant', 'autre')),
  constraint signalements_ia_extrait_borne check (char_length(extrait) between 1 and 4000),
  constraint signalements_ia_empreinte_forme check (empreinte ~ '^[0-9a-f]{64}$'),
  constraint signalements_ia_precisions_bornees check (precisions is null or char_length(precisions) <= 500),
  constraint signalements_ia_statut_valide check (statut in ('nouveau', 'traite')),
  constraint signalements_ia_unique unique (signaleur, fonction, empreinte)
);
create index if not exists signalements_ia_file_idx on public.signalements_ia (statut, created_at desc);

-- Le signaleur INSÈRE et LIT les siens ; le statut appartient à l'éditeur (client service role).
alter table public.signalements_ia enable row level security;
do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'signalements_ia' and policyname = 'signalements_ia_insertion') then
    create policy signalements_ia_insertion on public.signalements_ia for insert to authenticated
      with check (auth.uid() = signaleur and statut = 'nouveau' and traite_at is null);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'signalements_ia' and policyname = 'signalements_ia_lecture') then
    create policy signalements_ia_lecture on public.signalements_ia for select to authenticated
      using (auth.uid() = signaleur);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'signalements_ia' and policyname = 'exiger_aal2_si_mfa') then
    create policy exiger_aal2_si_mfa on public.signalements_ia as restrictive for all to authenticated
      using ((select public.exigence_mfa_respectee())) with check ((select public.exigence_mfa_respectee()));
  end if;
end $$;

revoke all on table public.signalements_ia from anon;

-- 2. La clé du créateur d'un défi d'équipe ne bloque plus la suppression de son compte.
do $$
begin
  if exists (select 1 from pg_constraint where conname = 'team_challenges_created_by_fkey' and confdeltype <> 'n') then
    -- `set null` exige une colonne qui accepte le vide (table créée à la main, hors migrations :
    -- sans cette ligne, une colonne `not null` ferait encore échouer la suppression).
    alter table public.team_challenges alter column created_by drop not null;
    alter table public.team_challenges drop constraint team_challenges_created_by_fkey;
    alter table public.team_challenges add constraint team_challenges_created_by_fkey
      foreign key (created_by) references public.profiles(id) on delete set null;
  end if;
end $$;

-- Vérification après exécution :
-- select policyname, cmd, permissive from pg_policies where tablename = 'signalements_ia' order by 1;
-- select confdeltype from pg_constraint where conname = 'team_challenges_created_by_fkey';  -- attendu : n
