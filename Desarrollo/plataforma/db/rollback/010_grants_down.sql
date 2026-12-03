-- Reverso de 010_grants.sql. Devuelve los privilegios al estado previo.
alter default privileges in schema canonico, ingesta  revoke select, insert, update, delete on tables from authenticated;
alter default privileges in schema lectura            revoke select on tables from authenticated;
alter default privileges in schema canonico, ingesta, lectura revoke all on tables from service_role;

revoke all on all functions in schema canonico from authenticated, service_role;
revoke all on all sequences in schema canonico, ingesta from authenticated, service_role;
revoke all on all tables in schema canonico, ingesta, lectura from authenticated, service_role;
revoke usage on schema canonico, ingesta, lectura from authenticated, service_role;
