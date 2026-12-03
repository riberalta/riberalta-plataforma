-- =============================================================================
-- 040 · Recorrido virtual del proyecto — canonico.proyectos.tour_virtual_url
-- =============================================================================
-- Sale del task 041 (12-oct-2026), onboarding de Rancho Las Águilas. Una
-- columna y nada más: no toca vistas, funciones ni ninguna tabla de dinero.
--
-- La liga es a un recorrido 360° hospedado por el proveedor del cliente
-- (Hauslab/3DVista) y el resumen del proyecto lo embebe en un <iframe>. Por
-- eso el candado: solo `https://`. Una liga `javascript:` o `http://` metida
-- a mano no debe llegar nunca al atributo `src`.
--
-- No es una métrica (regla 2) ni un hecho financiero (regla 3): es un dato
-- descriptivo del proyecto, como `ubicacion`.
-- =============================================================================

begin;

alter table canonico.proyectos
  add column tour_virtual_url text;

alter table canonico.proyectos
  add constraint proyectos_tour_virtual_url_https
  check (tour_virtual_url is null or tour_virtual_url ~ '^https://[^[:space:]]+$');

comment on column canonico.proyectos.tour_virtual_url is
  'Liga https:// al recorrido virtual 360° del proyecto; se embebe en el resumen. Task 041.';

commit;
