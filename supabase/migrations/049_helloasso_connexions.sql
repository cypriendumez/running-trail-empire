-- 049 — Connexions HelloAsso (30/11/2026).
-- Une association donne à Pacevo SES clés d'API HelloAsso (client ID + secret) pour que ses événements
-- publics apparaissent dans le calendrier. Le secret est chiffré côté serveur (AES-256-GCM, clé
-- HELLOASSO_CLE_CHIFFREMENT) : la base n'en voit jamais la valeur en clair.
-- RLS activée SANS politique : seul le rôle de service (serveur) lit et écrit cette table.
-- « Révoquer » remplace le secret chiffré par '' (la colonne est NOT NULL) et passe le statut à 'revoquee'.

create table if not exists public.helloasso_connexions (
  id uuid primary key default gen_random_uuid(),
  organisation_slug text not null unique,
  client_id text not null,
  client_secret_chiffre text not null,
  contact_email text,
  statut text not null default 'en_attente',
  derniere_synchro timestamptz,
  derniere_erreur text,
  created_at timestamptz not null default now(),
  constraint helloasso_statut_valide check (statut in ('en_attente', 'active', 'revoquee')),
  constraint helloasso_slug_borne check (char_length(organisation_slug) between 2 and 200),
  constraint helloasso_erreur_bornee check (derniere_erreur is null or char_length(derniere_erreur) <= 500)
);
create index if not exists helloasso_connexions_statut_idx on public.helloasso_connexions (statut);
alter table public.helloasso_connexions enable row level security;
revoke all on table public.helloasso_connexions from anon, authenticated;
