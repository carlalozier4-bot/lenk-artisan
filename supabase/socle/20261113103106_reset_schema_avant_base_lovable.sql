-- Socle LENK OS, migration 20261113103106 (reset_schema_avant_base_lovable), copiée depuis l'historique de la base BTP.
-- Base vérifiée vide (0 ligne, 0 utilisateur). On repart du schéma de la base Lovable, plus complet.
drop schema if exists private cascade;
drop schema if exists public cascade;
create schema public;
grant usage on schema public to postgres, anon, authenticated, service_role;
grant all on schema public to postgres, service_role;
;
