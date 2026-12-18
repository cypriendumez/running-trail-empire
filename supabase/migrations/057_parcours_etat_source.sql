-- ─────────────────────────────────────────────────────────────────────────────
--  057 — L'ÉTAT DES PARCOURS DE LA HAUTE-LOIRE, RELU CHAQUE SEMAINE CHEZ LE DÉPARTEMENT (14/12/2026).
--
--  Accord écrit du Département de la Haute-Loire (07/12/2026), condition 3 : reprendre ses mises à
--  jour. Le catalogue de parcours vit dans data/ (fichiers déployés, en lecture seule en production) ;
--  la relecture hebdomadaire (.github/workflows/parcours-haute-loire.yml → /api/cron/parcours-haute-loire)
--  écrit ici, pour chaque fiche du Département, si elle est MASQUÉE (impraticable, retirée, dépubliée,
--  ou nouvelle version publiée à reprendre) et le nom ou le propriétaire que le Département a changés.
--  /api/parcours lit cette table (mémoire de 15 min) et masque ces fiches ; /api/parcours/geometry
--  refuse leur tracé (404).
--
--  Une lecture ratée de l'API n'écrit rien : l'état de la semaine précédente reste en place.
--  RLS activée SANS politique : seul le rôle service (routes serveur) lit et écrit.
--
--  À exécuter à la main dans l'éditeur SQL de Supabase. Ne modifie aucune autre table. Rejouable.
--  Tant qu'elle n'est pas passée : la relecture répond 500 (journalisé dans error_logs) et le
--  catalogue s'affiche sans masque, comme avant.
-- ─────────────────────────────────────────────────────────────────────────────

create table if not exists public.parcours_etat_source (
  -- « ouv-haute-loire-<uuid de l'API> » : la clé de la fiche dans data/parcours_certifies.json.
  cle_source    text primary key,
  masque        boolean not null default false,
  raison        text,
  -- Le nom ou le propriétaire publiés par le Département quand ils diffèrent de la fiche.
  nom           text,
  proprietaire  text,
  -- `update_datetime` de l'API au moment de la relecture.
  maj_source    text,
  releve_le     timestamptz not null default now(),
  constraint parcours_etat_source_raison_valide check (
    raison is null or raison in ('impraticable', 'retiré par le Département', 'dépublié ou hors des listes relues', 'nouvelle version à reprendre')
  ),
  constraint parcours_etat_source_masque_raison check (masque = (raison is not null))
);

alter table public.parcours_etat_source enable row level security;
