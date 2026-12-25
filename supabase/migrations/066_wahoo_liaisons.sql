-- 066 : LIAISON DIRECTE À WAHOO (25/12/2026). À exécuter APRÈS la 064 (`seances_jumelles`, `workouts.debut`).
--
-- Un coureur relie son compte Wahoo : ses séances arrivent dans Pacevo et comptent dans sa charge.
-- ⚠️ Les jetons sont des SECRETS : table lue et écrite par le serveur seul (RLS sans politique, droits retirés au public).
-- Tout disparaît avec le compte (`on delete cascade`). Sans cette table, la liaison n'est proposée nulle part.
-- À exécuter dans l'éditeur SQL de Supabase.

-- La source des séances est une liste fermée : sans cette ligne, la base refuse TOUTES les séances (même défaut qu'en 030).
alter type wearable_source add value if not exists 'wahoo';

create table if not exists public.wahoo_liaisons (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  wahoo_user_id text not null check (wahoo_user_id ~ '^[1-9][0-9]{0,18}$'),
  jeton text not null,
  jeton_expire_le timestamptz not null,
  renouvellement text not null,
  reliee_le timestamptz not null default now(),
  -- Dernière lecture de la liste ALLÉE AU BOUT : espace les appels, et évite de réécrire ce qui n'a pas changé.
  derniere_synchro timestamptz,
  -- Wahoo n'accepte plus notre accès : l'écran propose de relier. Au bout de 7 jours, ses séances s'effacent.
  acces_perdu_le timestamptz,
  -- Une séance est rangée et le plan n'en tient pas encore compte : le passage suivant reprend.
  a_recaler_depuis timestamptz,
  -- Un seul passage à la fois refait le plan d'un coureur.
  recalage_pris_le timestamptz,
  -- Accès retiré : tout ce qui vient de Wahoo doit partir (contrat d'API). La ligne ne s'efface qu'une fois le reste parti.
  a_effacer_depuis timestamptz
);
create unique index if not exists wahoo_liaisons_compte_key on public.wahoo_liaisons (wahoo_user_id);

alter table public.wahoo_liaisons enable row level security;
revoke all on table public.wahoo_liaisons from anon, authenticated;
grant select, insert, update, delete on table public.wahoo_liaisons to service_role;
comment on table public.wahoo_liaisons is 'Compte Wahoo relié directement : identifiant et jetons. Secret, serveur seulement.';
