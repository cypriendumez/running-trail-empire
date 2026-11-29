-- ─────────────────────────────────────────────────────────────────────────────
--  044 — COMPTE PRIVÉ : LA DEMANDE D'ABONNEMENT EST IMPOSÉE EN BASE (29/11/2026).
--
--  Depuis le 29/11/2026, suivre un compte privé (`profiles.is_private`) crée une ligne
--  `follows` en `pending`, que le compte suivi accepte ou refuse. L'application le fait
--  (route /api/social/follow, statut décidé côté serveur). Mais la politique
--  `follows_ecriture` laisse chacun écrire SES lignes directement par PostgREST : un
--  simple appel avec la clé publique pourrait insérer `accepted` vers un compte privé,
--  ou passer sa propre demande à `accepted`. Même raisonnement que la migration 021 :
--  une règle de confidentialité doit vivre en base.
--
--  Ce déclencheur :
--   · à l'INSERTION par un utilisateur, impose le statut d'après la cible (privé →
--     `pending`, public → `accepted`), quoi que le client ait envoyé ;
--   · à la MISE À JOUR par un utilisateur, refuse tout changement de statut (celui qui
--     suit ne s'accepte pas lui-même) ;
--   · laisse passer le rôle de service (routes serveur : accepter une demande,
--     repasser un compte en public).
--
--  À exécuter à la main dans l'éditeur SQL de Supabase. Sans risque pour les données :
--  aucune ligne n'est modifiée, et le 29/11/2026 la base comptait 0 compte privé et
--  0 demande en attente. Rejouable (`create or replace`).
-- ─────────────────────────────────────────────────────────────────────────────

create or replace function public.follows_statut_impose()
returns trigger
language plpgsql
-- ⚠️ SECURITY INVOKER, PAS DEFINER : dans une fonction DEFINER, `current_user` vaut
-- TOUJOURS son propriétaire (postgres), et le test ci-dessous laisserait tout passer.
-- En INVOKER, `current_user` est le rôle qui écrit : authenticated (l'application,
-- PostgREST), service_role (routes serveur) ou postgres (éditeur SQL).
-- `compte_est_prive` reste DEFINER (migration 022) : il lit `profiles` pour nous.
security invoker
set search_path = public
as $$
begin
  -- Le service (routes serveur) et l'administrateur (éditeur SQL) passent.
  if current_user in ('service_role', 'postgres', 'supabase_admin') or coalesce(auth.role(), '') = 'service_role' then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.status := case when public.compte_est_prive(new.following_id) then 'pending' else 'accepted' end;
  elsif new.status is distinct from old.status then
    raise exception 'Seul le compte suivi peut accepter une demande d''abonnement';
  end if;
  return new;
end;
$$;

comment on function public.follows_statut_impose() is
  'Compte privé : un suivi inséré par un utilisateur devient une demande (pending) ; seul le service change un statut.';

create or replace trigger follows_statut_impose
  before insert or update on public.follows
  for each row execute function public.follows_statut_impose();

-- ── 2. LES PUBLICATIONS D'UN COMPTE PRIVÉ, EN BASE AUSSI ─────────────────────
-- Relu le 29/11/2026 sur la base de production : `posts_lecture` laisse TOUT inscrit
-- lire une publication `public`, compte privé ou non. L'application filtre (route
-- /api/social/feed?auteur=), mais un appel direct à PostgREST lirait quand même les
-- publications « publiques » d'un compte privé, et par ricochet leurs commentaires et
-- encouragements (leurs politiques de lecture passent par celle-ci).
-- Nouvelle règle : public ET compte public → tout inscrit ; sinon (public ou abonnés)
-- → abonné ACCEPTÉ seulement ; « private » → l'auteur seul. `alter policy` (pas de
-- DROP, pas de fenêtre sans politique), comme en 021.
alter policy posts_lecture on public.activity_posts
  using (
    auth.uid() = user_id
    or (visibility = 'public' and public.compte_est_prive(user_id) = false)
    or (visibility in ('public', 'followers') and exists (
          select 1 from public.follows f
          where f.following_id = activity_posts.user_id
            and f.follower_id = auth.uid()
            and f.status = 'accepted'))
  );
