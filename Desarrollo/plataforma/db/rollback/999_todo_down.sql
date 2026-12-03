-- Reverso completo: tira los tres esquemas y todo lo que contienen.
-- DESTRUCTIVO. Correr solo contra bases desechables.
-- El shim de auth se deja intacto: en Supabase ese esquema no es nuestro.
drop schema if exists lectura  cascade;
drop schema if exists ingesta  cascade;
drop schema if exists canonico cascade;
