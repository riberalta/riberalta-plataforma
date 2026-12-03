-- =============================================================================
-- Rollback de 046 · quita licencias.documento_id y deja las dos vistas como
-- estaban (009 y 024)
-- =============================================================================
-- `create or replace view` no puede quitar columnas, así que las dos vistas se
-- tiran y se recrean tal cual. Los documentos de proyecto en
-- `ingesta.documentos` NO se borran: quedan como archivos sueltos del proyecto
-- (igual que lo que `quitarDelExpediente` deja atrás). Solo se pierde la liga.
-- =============================================================================

begin;

drop view if exists lectura.v_licencias_alerta;
drop view if exists lectura.v_contratos_obra;

alter table canonico.licencias drop column if exists documento_id;

create view lectura.v_licencias_alerta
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
  end                                           as alerta
from canonico.licencias l
left join canonico.usuarios u on u.id = l.responsable_id
where l.estatus <> 'no_aplica';

create view lectura.v_contratos_obra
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
  c.nota
from canonico.contratos_obra c
join canonico.terceros t  on t.id = c.tercero_id
join canonico.partidas p  on p.id = c.partida_id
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

comment on view lectura.v_contratos_obra is
  'Contratado contra pagado, por contrato. `pagado` es 0 y no NULL a propósito: un contrato sin pagos es una afirmación, no una ausencia. No se agrega junto a v_real_vs_presupuesto sin decir cuál contiene a cuál — el contrato es un subconjunto de la partida, no un sumando.';

grant select on lectura.v_licencias_alerta to authenticated;
grant select on lectura.v_licencias_alerta to service_role;
grant select on lectura.v_contratos_obra   to authenticated;
grant select on lectura.v_contratos_obra   to service_role;

commit;
