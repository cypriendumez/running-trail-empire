-- ============================================================================
--  043 — Un parcours enregistré peut avoir un relief INCONNU (28/11/2026)
--
--  Le constructeur de parcours lit l'altitude à l'IGN (RGE ALTI), qui ne couvre que la France.
--  Hors de France, ou si la lecture échoue, le dénivelé, la durée estimée et la difficulté ne
--  sont pas connus : le code envoie `null` plutôt qu'un 0 (« plat », « facile ») inventé. Les
--  colonnes étaient NOT NULL : l'enregistrement en ligne échouait, et le parcours ne partait
--  que dans le navigateur (repli local, signalé à l'écran).
--
--  À exécuter par Cyprien dans l'éditeur SQL de Supabase. Aucune donnée n'est modifiée.
-- ============================================================================
alter table user_routes alter column elevation_gain_m drop not null;
alter table user_routes alter column duration_min drop not null;
alter table user_routes alter column difficulty drop not null;
-- La contrainte `difficulty in ('green','blue','red','black')` reste : un NULL la satisfait.
