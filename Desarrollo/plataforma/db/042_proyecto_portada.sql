-- =============================================================================
-- 042 · Portada del proyecto — canonico.proyectos.portada_ruta
-- =============================================================================
-- Task 046 (12-oct-2026), a pedido de Alex: una imagen que identifique cada
-- proyecto en el portafolio (Rancho Las Águilas con el render de fachada).
--
-- La imagen vive en el bucket privado `expedientes`, como el expediente por
-- unidad, y se sirve por `/proyectos/[id]/portada` después de comprobar el
-- alcance — nunca por URL directa (misma razón que el 017: la frontera vive en
-- `lib/db/alcance.ts`, no en políticas de Storage).
--
-- El candado amarra la ruta a la carpeta del propio proyecto
-- (`{id}/portada/…`) y a una extensión de imagen: una fila no puede apuntar a
-- un objeto de otro proyecto ni a algo que no sea imagen, aunque alguien la
-- escriba a mano.
--
-- No es métrica ni hecho financiero (reglas 2 y 3): dato descriptivo, como
-- `ubicacion` o `tour_virtual_url` (040).
-- =============================================================================

begin;

alter table canonico.proyectos
  add column portada_ruta text;

alter table canonico.proyectos
  add constraint proyectos_portada_ruta_propia
  check (
    portada_ruta is null
    or (
      portada_ruta like (id::text || '/portada/%')
      and portada_ruta ~ '^[0-9a-f-]{36}/portada/[0-9a-f-]{36}\.(jpg|png|webp)$'
    )
  );

comment on column canonico.proyectos.portada_ruta is
  'Ruta en el bucket privado expedientes ({id}/portada/{uuid}.ext) de la imagen de portada; se sirve por /proyectos/[id]/portada. Task 046.';

commit;
