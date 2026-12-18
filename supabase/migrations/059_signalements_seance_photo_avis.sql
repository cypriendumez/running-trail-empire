-- ─────────────────────────────────────────────────────────────────────────────
-- 059 : signaler une SÉANCE, une PHOTO de séance et un AVIS publié (17/12/2026).
--
-- Audit Apple 1.2 (contenus des utilisateurs) : le fil des séances d'amis, la visionneuse
-- de photos et la page publique /avis n'avaient aucun bouton « Signaler ». La table
-- `signalements` (048) n'acceptait que six types : la contrainte est élargie à neuf.
--
-- À EXÉCUTER À LA MAIN, UNE FOIS, dans l'éditeur SQL de Supabase (projet running-trail-empire).
-- Relançable sans dégât (la contrainte est retirée puis recréée dans la même transaction).
-- Sans ce SQL, l'application tourne : un signalement de séance, de photo ou d'avis est
-- enregistré sous le PROFIL de son auteur (type déjà accepté), avec l'identifiant du
-- contenu dans les précisions, et l'absence de la migration est journalisée (error_logs).
-- ─────────────────────────────────────────────────────────────────────────────
begin;

alter table public.signalements drop constraint if exists signalements_type_valide;
alter table public.signalements add constraint signalements_type_valide check (type_contenu in ('post', 'commentaire', 'message', 'club', 'defi', 'profil', 'seance', 'photo', 'avis'));

commit;

-- Vérification :
-- select pg_get_constraintdef(oid) from pg_constraint where conname = 'signalements_type_valide';
