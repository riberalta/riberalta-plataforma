-- =============================================================================
-- 046 · Documentos de proyecto: el PDF de una licencia y el de un contrato de obra
-- =============================================================================
-- Sale del task 060 (13-oct-2026). La zona de carga gana una sección
-- "Documentos" para subir el PDF de un contrato de venta (va al expediente de
-- la unidad, nada nuevo aquí), el de una licencia y el de un contrato de obra.
-- Para los dos últimos faltaba dónde colgarlo:
--
-- 1. `canonico.licencias.documento_id` → `ingesta.documentos`. `contratos_obra`
--    ya lo tenía desde la 024 (siempre null hasta hoy).
-- 2. `lectura.v_licencias_alerta` y `lectura.v_contratos_obra` exponen
--    `documento_id` y `documento_nombre` AL FINAL (`create or replace view` no
--    admite otra posición), para que las pantallas pinten "Ver"/"Descargar"
--    sin una consulta aparte por renglón.
--
-- El archivo en sí vive en `ingesta.documentos` como **documento de
-- proyecto**: `unidad_venta_id` y `categoria` nulos (el check de la 014 exige
-- "las dos o ninguna" y se cumple), `tipo` = `pdf_licencia` / `pdf_contrato`
-- (valores que el enum trae desde la 005), ruta en el bucket privado
-- `expedientes` bajo `{proyecto}/proyecto/{uuid}.ext`, y `metadata.liga` dice a
-- qué se ligó (`licencia` / `contrato_obra`) con su id, para listar los
-- documentos del proyecto sin join por tipo.
--
-- Quién ve qué (decisión de Alex, 13-oct): el inversionista SÍ ve licencias
-- y sus PDF; los contratos de obra siguen bajo la misma regla que la tabla
-- (RLS de la 011 + lo que la ruta de descarga exija). Ninguna vista nueva: la
-- frontera de `lib/db/alcance.ts` sigue filtrando por proyecto.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 1. licencias.documento_id
-- -----------------------------------------------------------------------------
alter table canonico.licencias
  add column documento_id uuid references ingesta.documentos(id) on delete set null;

comment on column canonico.licencias.documento_id is
  'El PDF (o foto) de la licencia en ingesta.documentos, como documento de proyecto (unidad_venta_id y categoria nulos, tipo pdf_licencia). Null si no se ha subido. Task 060, migración 046.';

create index on canonico.licencias (documento_id) where documento_id is not null;

-- -----------------------------------------------------------------------------
-- 2. v_licencias_alerta + documento_id, documento_nombre
-- -----------------------------------------------------------------------------
create or replace view lectura.v_licencias_alerta
with (security_invoker = true) as
select
  l.proyecto_id,
  l.id as licencia_id,
  l.nombre,
  l.dependencia,
  l.estatus,
  l.fecha_vencimiento,
  (l.fecha_vencimiento - current_date)          as dias_restantes,
  l.recordatorio_dias,
  u.nombre                                      as responsable,
  case
    when l.fecha_vencimiento is null                                  then 'sin_fecha'
    when l.fecha_vencimiento <  current_date                          then 'vencida'
    when l.fecha_vencimiento <= current_date + l.recordatorio_dias    then 'por_vencer'
    else 'vigente'
  end                                           as alerta,
  l.documento_id,
  d.nombre_archivo                              as documento_nombre
from canonico.licencias l
left join canonico.usuarios u on u.id = l.responsable_id
left join ingesta.documentos d on d.id = l.documento_id
where l.estatus <> 'no_aplica';

-- -----------------------------------------------------------------------------
-- 3. v_contratos_obra + documento_id, documento_nombre
-- -----------------------------------------------------------------------------
create or replace view lectura.v_contratos_obra
with (security_invoker = true) as
select
  c.id                          as contrato_id,
  c.proyecto_id,
  c.tercero_id,
  t.nombre                      as contratista,
  c.partida_id,
  p.nombre                      as partida,
  c.codigo,
  c.descripcion,
  c.monto_contratado            as contratado,
  c.anticipo_pct,
  c.retencion_pct,
  c.fecha_firma,
  c.fecha_inicio,
  c.fecha_fin_pactada,
  c.estatus,
  coalesce(pagos.pagado, 0)     as pagado,
  coalesce(pagos.movimientos, 0) as movimientos,
  c.monto_contratado - coalesce(pagos.pagado, 0) as saldo,
  round(
    100.0 * coalesce(pagos.pagado, 0) / nullif(c.monto_contratado, 0),
    2
  )                             as pct_ejercido,
  c.nota,
  c.documento_id,
  d.nombre_archivo              as documento_nombre
from canonico.contratos_obra c
join canonico.terceros t  on t.id = c.tercero_id
join canonico.partidas p  on p.id = c.partida_id
left join ingesta.documentos d on d.id = c.documento_id
left join lateral (
  select
    sum(g.monto) as pagado,
    count(*)     as movimientos
  from canonico.gastos g
  where g.contrato_id = c.id
    and g.conocido_hasta is null
    and g.vigente_hasta  is null
) pagos on true
where c.conocido_hasta is null
  and c.vigente_hasta  is null;

-- -----------------------------------------------------------------------------
-- 4. Privilegios (idempotentes)
-- -----------------------------------------------------------------------------
grant select on lectura.v_licencias_alerta to authenticated;
grant select on lectura.v_licencias_alerta to service_role;
grant select on lectura.v_contratos_obra   to authenticated;
grant select on lectura.v_contratos_obra   to service_role;

commit;
