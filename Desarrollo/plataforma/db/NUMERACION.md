# Registro de numeración de migraciones

**Antes de escribir una migración, reserva su número aquí y commitea esa reserva.**
Es un archivo de una línea por migración y existe para evitar exactamente lo que
ya pasó una vez: dos migraciones distintas reclamando el `011` desde dos máquinas.

El número es el orden de aplicación, así que dos archivos con el mismo número no
son un detalle cosmético — rompen la serie y hacen imposible reproducir la base
desde cero.

## Aplicadas

| Nº | Archivo | Qué hace | Estado |
|---:|---|---|---|
| 000 | `000_shim_auth_pruebas.sql` | Simula `auth` de Supabase | **Solo pruebas.** Nunca en producción |
| 001 | `001_extensiones.sql` | Extensiones, esquemas, `norm()`, fechas | aplicada |
| 002 | `002_tenancy.sql` | Organizaciones, usuarios, acceso por proyecto | aplicada |
| 003 | `003_catalogos.sql` | Partidas, cuentas y alias, terceros | aplicada |
| 004 | `004_proyectos_inventario.sql` | Proyectos, supuestos, unidades, obra, licencias | aplicada |
| 005 | `005_ingesta_provenance.sql` | Documentos, perfiles de mapeo, staging | aplicada |
| 006 | `006_dinero.sql` | Gastos, presupuesto, cobranza, comisiones | aplicada |
| 007 | `007_capital.sql` | Socios, aportaciones, traspasos, préstamos | aplicada |
| 008 | `008_rls.sql` | Row Level Security | aplicada |
| 009 | `009_vistas_lectura.sql` | Las once vistas de lectura | aplicada |
| 010 | `010_grants.sql` | Privilegios por rol de Supabase | aplicada |
| 011 | `011_retiro_rol_inversionista_y_alcance_por_proyecto.sql` | Retiro del rol `inversionista`, rol de proyecto como membresía, y partir las políticas `for all` | **aplicada en producción el 7-ago-2026** |
| 013 | `013_vistas_inventario_y_trazabilidad_cobranza.sql` | `v_trazabilidad_cobranza`, `v_unidad_composicion`, y `precio_m2_ponderado` en `v_inventario` | **aplicada en producción el 7-ago-2026** |
| 015 | `015_fechas_editables_de_unidad.sql` | `fecha_escritura` en `v_unidades` y `actualizado_por` en `canonico.unidades_venta` | **aplicada en producción el 7-ago-2026** |
| 016 | `016_vistas_egresos.sql` | `pct_del_total`, `partida_id` + `beneficiario`, y la rama de proveedores en `terceros_lectura` | **aplicada en producción el 10-ago-2026** |
| 014 | `014_expediente_por_unidad.sql` | `unidad_venta_id` y `categoria` en `ingesta.documentos`, más el tipo `categoria_medio` | **aplicada en producción el 10-ago-2026** |
| 017 | `017_revoke_postgrest.sql` | Cierra PostgREST: revoca `canonico`, `ingesta` y `lectura` a `anon` y `authenticated` | **aplicada en producción el 10-ago-2026** |
| 019 | `019_vistas_cobranza.sql` | `v_cobranza_mensual` y `v_cobranza_unidad` para la página de cobranza | **aplicada en producción el 11-ago-2026** |
| 020 | `020_cobranza_mensual_sin_fanout.sql` | Rehace `v_cobranza_mensual` sin fan-out: el join por `plan_pago_id` duplicaba `programado` con pagos parciales | **aplicada en producción el 11-ago-2026** |
| 021 | `021_ingesta_operable.sql` | `proyecto_id` en `renglones`, `not null` en los de `corridas` y `documentos`, columnas de cola y `documentos.modulo` | **aplicada en producción el 12-ago-2026** |
| 023 | `023_renglones_fk_redundante.sql` | Quita `renglones_corrida_id_fkey`, que la compuesta de la 021 subsume y que rompía `db:pull` | **aplicada en producción el 12-ago-2026** |
| 024 | `024_contratos_de_obra.sql` | `canonico.contratos_obra` (bitemporal), `gastos.contrato_id` con FK compuesta, y las vistas `v_proveedores` y `v_contratos_obra` | **aplicada en producción el 13-ago-2026** |
| 025 | `025_trazabilidad_beneficiario_id.sql` | `beneficiario_id` y `contrato_id` al final de `lectura.v_trazabilidad_gastos` | **aplicada en producción el 13-ago-2026** |
| 027 | `027_proforma_parametrico.sql` | `canonico.proforma_parametrico` — la foto inicial congelada del proyecto (task 023) | **aplicada en producción el 2-sep-2026** — serie completa desde cero contra una desechable real (Postgres en Docker), ciclo aplicar → revertir → aplicar, `pruebas:alcance` completa (17 secciones) en verde |
| 026 | `026_promocion_y_simulacion.sql` | `ingesta.aplicar_corrida` / `simular_corrida` / `promover_corrida` (promoción y panel de impacto), tres resolvers de catálogo, y el escape hatch de conexión de sistema en `cerrar_version()` | **aplicada en producción el 2-sep-2026** — ver la nota debajo con la promoción real que la verificó |
| 028 | `028_tesoreria_caja_por_cuenta.sql` | `lectura.v_caja_por_cuenta` — tesorería básica (task 025, carta §03.5): ingresos, egresos y saldo por cuenta, sin movimientos de capital | **aplicada en producción el 3-sep-2026** — serie completa desde cero contra una desechable real (Postgres en Docker), ciclo aplicar → revertir → aplicar, `pruebas:alcance` 19 secciones en verde |
| 022 | `022_pg_cron_barrido.sql` | `pg_cron` + `pg_net` y el job `ingesta-barrido` (cada 5 min → `/api/ingesta/barrido`, secreto desde `vault`) | **aplicada en producción el 3-sep-2026** (task 026, Fase 3) — protocolo en desechable corrido el 1-sep (archivo sin cambios desde `e3f1fae`); lo que la desechable no podía probar se verificó en producción: secreto sembrado en `vault`, tres ejecuciones `succeeded` en `cron.job_run_details`, tres `200` en `net._http_response`, y una corrida forzada a `pendiente` atorada 1 h que el barrido reencoló de verdad (`{"encontradas":1,"reencoladas":1}`) |
| 029 | `029_vista_totales_de_corrida.sql` | `lectura.v_totales_de_corrida` — renglones y suma de `propuesta->>monto` por corrida, hoja, destino y estado de staging (task 029, total de la bandeja) | **aplicada en producción el 4-sep-2026** — serie completa desde cero contra una desechable real (Postgres en Docker) con carga histórica y montaje, ciclo aplicar → revertir → aplicar, `pruebas:alcance` 19 secciones / 123 aserciones en verde |
| 030 | `030_modulo_capital.sql` | `documentos_modulo_check` con `capital` (nueve módulos de carga; las llaves existentes no cambian) | **aplicada en producción el 4-sep-2026** — serie desde cero con carga y montaje en desechable, ciclo aplicar → revertir → aplicar, `pruebas:alcance` en verde |
| 031 | `031_totales_de_corrida_por_hoja.sql` | Rehace `v_totales_de_corrida` con grano (corrida, hoja, destino): `renglones`/`monto` de lo que no está descartado, `sin_monto` a prueba de propuesta vacía (HIGH del review), `pendientes`, `descartados` | **aplicada en producción el 4-sep-2026** — serie desde cero en desechable, ciclo aplicar → revertir → aplicar, prueba semántica (`{}`, negativo, descartado, propuesto → 4 / 80.50 / 2 / 2 / 1), `pruebas:alcance` 123 aserciones |
| 034 | `034_vistas_resumen_proyecto.sql` | `lectura.v_flujo_mensual_acumulado` y `lectura.v_resumen_proyecto` — los ocho KPIs y el flujo acumulado del resumen estilo Águilas (task 033, Fase 1) | **aplicada en producción el 5-sep-2026** — ver nota abajo |
| 035 | `035_telegram_vinculacion.sql` | `canonico.telegram_vinculaciones` y `canonico.telegram_consultas` — identidad Telegram↔usuario, proyecto activo por chat, y bitácora de qué se preguntó (task 037, Fase 1) | **aplicada en producción el 7-sep-2026** — ver nota abajo |
| 036 | `036_asistente_instrucciones.sql` | `canonico.asistente_instrucciones` — bloque de tono/reglas editable por organización, append-only con historial (task 038, Fase 1) | **aplicada en producción el 7-sep-2026** — ver nota abajo |
| 037 | `037_terceros_cuentas_bancarias.sql` | `canonico.terceros_cuentas_bancarias` — datos bancarios del proveedor, varias cuentas por tercero, RLS restringida a owner/admin (task 039, Fase 4) | **aplicada en producción el 10-sep-2026** — protocolo completo en desechable el mismo día (ciclo aplicar→revertir→aplicar, `pruebas:alcance` 20 secciones), aplicada directamente (un solo archivo, no la serie completa) contra producción, `validacion/validar_carga.py` idéntico antes/después, `db:pull` real corrido después |
| 038 | `038_proveedores_nuevos_en_panel_de_impacto.sql` | `ingesta.simular_corrida` agrega `proveedores_nuevos` al panel de impacto — visibilidad de lo que `_resolver_tercero()` ya crea en silencio (task 039, Fase 1) | **aplicada en producción el 10-sep-2026** — cero tablas nuevas, un `create or replace function`. Protocolo completo en desechable (serie 001-038, ciclo aplicar→revertir→aplicar, `pruebas:alcance` 20 secciones, `validacion/validar_carga.py` idéntico), más una corrida sintética real contra `ingesta.simular_corrida()` (renglón con proveedor inexistente → detectado exacto, corrida y terceros sin residuo tras el rollback), repetida contra producción tras aplicar |
| 040 | `040_proyecto_tour_virtual.sql` | `canonico.proyectos.tour_virtual_url` (`text`, `check ^https://`) — recorrido 360° embebido en el resumen (task 041) | **aplicada en producción el 12-oct-2026** — serie 001-040 desde cero en desechable (Postgres en Docker), ciclo aplicar → revertir → aplicar, candado probado (`http://`, `javascript:` y espacios rechazados), `pruebas:alcance` en verde, `validar_carga.py` idéntico antes/después (Ahuehuetes y San Jerónimo), `db:pull` real |
| 041 | `041_utilidad_proyectada_resumen.sql` | `lectura.v_resumen_proyecto`: `utilidad_proyectada`, `margen_proyectado_pct`, `presupuestado_obra` (valor − presupuesto con baseline) y `margen_sobre_obra_pct` contra presupuesto de obra (task 042) | **aplicada en producción el 12-oct-2026** — serie 001-041 desde cero en desechable (Docker), aplicar → revertir → aplicar (23 → 20 → 23 columnas), `pruebas:alcance` en verde sobre base limpia, prueba semántica (Águilas $42,013,000 = Inputs Live L101), `validar_carga.py` idéntico antes/después, `db:pull` |
| 042 | `042_proyecto_portada.sql` | `canonico.proyectos.portada_ruta` con `check` que la amarra a `{id}/portada/{uuid}.(jpg|png|webp)` (task 046) | **aplicada en producción el 12-oct-2026** — serie 001-042 desde cero en desechable (Docker), aplicar → revertir → aplicar, candado probado (otro proyecto, PDF, otra carpeta y `../` rechazados), `pruebas:alcance` en verde, `validar_carga.py` idéntico antes/después, `db:pull` |
| 043 | `043_mosaico_sobre_foto.sql` | `proyectos.mosaico_ruta` (check de carpeta propia) y `unidades_venta.mosaico_x/mosaico_y` (0–100 %, las dos o ninguna) (task 047) | **aplicada en producción el 12-oct-2026** — serie 001-043 desde cero en desechable (Docker), aplicar → revertir → aplicar; **el protocolo encontró un hueco** (el `check` aceptaba x con y nula porque `between` con null da null) y se corrigió antes de producción; `pruebas:alcance` en verde, `validar_carga.py` idéntico, `db:pull` |
| 044 | `044_caja_con_capital.sql` | `lectura.v_caja_por_cuenta` suma el capital con cuenta (columna `capital`; saldo = ingresos − egresos + capital) para que el saldo cuadre con el banco (task 054 §5) | **aplicada en producción el 13-oct-2026** — serie 001-044 desde cero en desechable (Docker), aplicar → revertir → aplicar (11 → 10 → 11 columnas), prueba semántica (+1000 aporte −300 retorno −100 distribución = +600; capital sin cuenta fuera; cuenta solo con capital aparece), `pruebas:alcance` en verde, `validar_carga.py` idéntico antes/después, `db:pull`. Águilas Fideicomiso 10395 = $8,936,231.88 |
| 045 | `045_contrato_vs_pagado.sql` | `lectura.v_cobranza_unidad` + `pactado_total`, `debia_a_hoy` (pactado con fecha ≤ current_date), `diferencia` (cobrado − debía) y `tiene_contrato`; vista nueva `lectura.v_estado_cuenta_unidad` (cada pago pactado con lo cobrado aplicado FIFO: cubierto/pendiente/estado). Task 057 fase A | **aplicada en producción el 13-oct-2026** — desechable local con el fixture sintético (serie 001-045), prueba semántica (cobrado 150 vs plan 100+100 vencidos+100 futuro → debía 200, diferencia −50, estados cubierto/parcial/pendiente; sin plan → null), aplicar → revertir → aplicar (14 → 10 → 14 columnas), `pruebas:alcance` en verde, `validar_carga.py` idéntico antes/después, `db:pull`. Después se cargó el pactado completo de Águilas (`cobranza:pactado --aplicar`: 43 cerrados, 81 insertados, respaldo en ~/.config/riberalta/respaldos/) |
| 046 | `046_documentos_de_proyecto.sql` | `canonico.licencias.documento_id` → `ingesta.documentos` (on delete set null, índice parcial); `lectura.v_licencias_alerta` y `lectura.v_contratos_obra` ganan `documento_id` y `documento_nombre` al final. Documentos de proyecto = `ingesta.documentos` con unidad y categoría nulas, `tipo` pdf_licencia/pdf_contrato, `metadata.liga`. Task 060 | **aplicada en producción el 13-oct-2026** — desechable local (serie 001-046), prueba semántica (liga, `documento_nombre`, `on delete set null`), aplicar → revertir → aplicar (3 → 0 → 3 columnas), `pruebas:alcance` en verde, `validar_carga.py` idéntico antes/después, `db:pull` |
| 047 | `047_documentos_libres.sql` | Carga libre de documentos (task 062): `ingesta.corridas.modo/modelo/prompt_version/interpretacion`; tabla `ingesta.documento_texto` (texto por página, RLS); `tipo_documento` + `word`; `cerrar_version` (cuerpo de la 026) + `contratos_obra`; `aplicar_corrida` con ramas `plan_pagos` (cierra el plan vigente de la unidad), `unidades_venta` (lista blanca de columnas, ISO en fecha) y `contratos_obra` (reemplazo religa los gastos vigentes), `for update` y candado "un documento se aplica completo"; `promover_corrida` solo desde `en_revision`; `simular_corrida` + `planes_nuevos`/`contratos_nuevos`/`advertencias`/`efectos` (lo insertado y cerrado se mide con `conocido_desde/hasta = now()`) | **aplicada en producción el 28-oct-2026** — desechable local desde cero (serie 001-047, fixture sintético) dos veces (antes y después de la code review), aplicar → revertir → aplicar, prueba semántica (plan cerrado y nuevo con totales de SQL, ficha, contrato de obra y su reemplazo con 3 gastos religados, base intacta tras simular, unidad ajena rechazada, aplicar dos veces rechazado, pago descartado suelto rechazado), `pruebas:alcance` §21 en verde y verificada por mutación, `validar_carga.py` idéntico antes/después (Ahuehuetes y San Jerónimo). Bucket `expedientes` amplió su lista blanca (Word, Excel, CSV, texto) |

### 049 · aplicada en producción el 27-nov-2026

Task 065. Pipeline de proyectos + `canonico.proyecto_ficha` y `proyecto_estatus_historial`. Probada en desechable (serie desde cero, aplicar → revertir → aplicar), aplicada con psql directo, `db:pull` sin diferencias de columnas.

## Reservadas

| Nº | Para qué | Quién la tiene | Estado |
|---:|---|---|---|
| **012** | Vista `v_pagos_sin_asignar` (conciliación de cobros sin unidad) | Task 004, Decisión 3B | **probablemente innecesaria** — ver nota |
| **018** | `drop policy` de las 114 políticas y retiro de `force row level security` | Task 019, Fase 5 | **escrita y probada el 10-ago-2026 · NO aplicada a producción** — ver nota |
| **032** | `ingesta.aplicar_corrida` resuelve `cuenta_id` también para `pagos_recibidos` (hoy solo lo hace para `gastos`) | Task 031, 5-sep-2026 | reservada, sin escribir |
| **033** | Fusión de terceros duplicados — DML, no DDL: reasigna FKs en las 9 tablas que cuelgan de `terceros.id` y retira la fila sobrante | Task 032, 5-sep-2026 | **escrita y probada en desechable el 5-sep-2026 · NO aplicada a producción** — ver nota |
| **038** | `ingesta.simular_corrida` agrega `proveedores_nuevos` al panel de impacto (task 039, Fase 1) | Task 039, 10-sep-2026 | reservada, sin escribir |
| **039** | Formato semanal de gastos: `gastos.iva`/`fuente_pago`/`con_factura`, subpartida por `padre_id` en `_resolver_partida`, `aplicar_corrida` sin versionar renglones idénticos y con candado de llave repetida, `simular_corrida` con folios ausentes/cuentas no reconocidas/préstamos, `promover_corrida` con confirmación de bajas | Task 040, 28-sep-2026 | reservada, sin escribir |
| **048** | `canonico.terrenos` (bitemporal) + `lectura.v_terreno` + rama en `aplicar_corrida`/`simular_corrida` | Task 062 fase D, 28-oct-2026 | reservada, **bloqueada hasta tener un documento de terreno real** |
| **050** | Estatus de venta `aportada` (unidad dada en permuta) y pago en especie; las vistas `lectura.*` que agrupan estatus la clasifican (no es disponible ni caja cobrada) | Task 066 Fase 1, 3-dic-2026 | **aplicada en producción el 14-dic-2026** (Postgres 17.12; detalle en `docs/tareas/068_produccion_rd71.md` §9). Historial previo: escrita, sin aplicar hasta entonces. Verificada en desechable el 4-dic-2026: serie 001–050 desde cero, `prueba_050_aportada.sql` en verde, aplicar → revertir → aplicar, guarda del down con fila aportada, cifras de proyectos existentes idénticas con y sin la 050 (md5 de vistas), `pruebas:alcance` en verde, `validar_carga.py` idéntico antes/después (San Jerónimo sintético). Pendiente: aplicar en producción con aprobación y respaldo, luego `db:pull`. **Re-verificada el 4-dic-2026 con `saldo_inicial`** (rama `fase-066-2-alta-rd71`; desechable nueva desde cero: `prueba_050_aportada.sql` en verde antes y después del ciclo, aplicar → revertir → aplicar, md5 idénticos con y sin la 050 en 11 vistas incluida `v_estado_cuenta_unidad`, las 4 guardas del down probadas por separado —aportada, especie, plan `saldo_inicial`, pago `saldo_inicial`—, `pruebas:alcance` 163/163 sin RD71) (valor nuevo de `concepto_cobro`: excluido de `v_cobranza`/`v_cobranza_mensual`, incluido en `v_cobranza_unidad`/`v_estado_cuenta_unidad`; el down falla si hay filas `saldo_inicial`). El PR de la Fase 1 NO se fusiona antes de eso. `lib/db/schema.ts` se editó a mano (enum `estatus_venta` y `concepto_cobro`, `v_inventario.aportadas` y `v_cobranza_unidad.cobrado_especie`): el `db:pull` posterior debe dar el mismo diff. El código lee `v_inventario.aportadas` y `v_cobranza_unidad.cobrado_especie`. **D5 (4-dic-2026, fase 3 de la 066): `v_unidades.por_cobrar` de una `aportada` con plan de pagos = `pactado_total − (cobrado + especie)`; sin plan, 0** (editada en la 050 porque aún no se aplica; `prueba_050_aportada.sql` ahora ejercita un proyecto D con aportada con plan y sin plan, 61 verificaciones en verde, y la 050 desde cero con `pruebas:alcance` 163/163 sin RD71). **I1 (vuelta 1, 4-dic-2026): `v_valor_proyecto` excluye a las aportadas de `cobrado` y de la especie y suma el `por_cobrar` D5 de las que tienen plan; los proyectos sin aportadas dan md5 idéntico, nulos incluidos; borde: un proyecto con aportadas y sin ventas ya no deja `por_cobrar` nulo (caso E de `prueba_050`).** |
| **051** | Fachada por proyecto: `canonico.fachadas` (geometría `jsonb`, RLS), `unidades_venta.fachada_clave`, vista `lectura.v_fachada_unidades` | Task 066 Fase 4, 3-dic-2026 | **aplicada en producción el 14-dic-2026** (Postgres 17.12; detalle en `docs/tareas/068_produccion_rd71.md` §9). Historial previo: escrita, sin aplicar hasta entonces. Verificada en desechable el 4-dic-2026: serie 001–052 desde cero (la 051 corre antes que la 052 y no depende de ella; sí de la 050: usa `v_cobranza_unidad.cobrado_especie`/`avance_pct`), `prueba_051_fachada.sql` en verde (29 verificaciones: `pct_cobrado` con caja + especie, nulo sin precio, sin truncar el sobrepago; `clave` con y sin `fachada_clave`; m² de fusionadas; checks de forma del JSON; una fachada por proyecto; `fachada_clave` única por proyecto y limpia), aplicar → revertir → aplicar (el down se niega a correr si hay fachadas o claves cargadas, probado), md5 de las 22 vistas `lectura.*` existentes idénticos con y sin la 051 (`db/pruebas/md5_vistas_lectura.sql`), `pruebas:alcance` 180/180 en una desechable sin RD71 (sección 22 nueva). ⚠️ Efecto de la 051: dentro de un proyecto ya no se pueden dar de alta etiquetas de unidad que solo difieren en mayúsculas o espacios ('A 2' y 'a  2'); el trigger normaliza igual que `normalizarClave` de `lib/fachada/geometria.ts` (deben cambiar juntos). Vuelta 2: normalización con espacios internos y tabs, `prueba_051` con 40 verificaciones. Vuelta 1: trigger `t_unidades_venta_clave_fachada` (clave efectiva única por proyecto; el down lo quita), `prueba_051` con 37 verificaciones, `pruebas:alcance` 182/182. Añade `canonico.fachadas` (geometría `jsonb`, RLS), `unidades_venta.fachada_clave` y `lectura.v_fachada_unidades`; no cambia ninguna vista existente. `lib/db/schema.ts` se editó a mano (tabla, columna, índice, checks y vista): el `db:pull` posterior debe dar el mismo diff. Pendiente: aplicar en producción con aprobación y respaldo, luego `db:pull`. |
| **052** | P&L de proyecto: `financiamiento` no resta de `utilidad_proyectada` ni de las columnas que la usan en `v_resumen_proyecto` (decisión D4 de Alberto); `v_trazabilidad_cobranza` gana `forma_pago` al final | Task 066 Fase 3, 4-dic-2026 | **aplicada en producción el 14-dic-2026** (Postgres 17.12; detalle en `docs/tareas/068_produccion_rd71.md` §9). Historial previo: escrita, sin aplicar hasta entonces. Verificada en desechable el 4-dic-2026: serie 001–052 desde cero, `prueba_052_financiamiento.sql` en verde (con y sin `financiamiento`, y presupuesto solo de financiamiento; falla contra la 041), aplicar → revertir → aplicar, el down deja `pg_get_viewdef` idéntico (md5) al previo, y md5 de las 22 vistas `lectura.*` idénticos con y sin la 052 para los proyectos existentes (`db/pruebas/md5_vistas_lectura.sql`, con un presupuesto sintético sin `financiamiento`). `v_resumen_proyecto`: `costo_total`, `utilidad_proyectada`, `margen_proyectado_pct`, `margen_sobre_obra_pct`, `unidades_break_even` y `faltan_para_break_even` usan el presupuesto sin partidas `financiamiento`; `precio_promedio_unidad`, `ingreso_*`, `pct_cobrado` y `v_pyl` no cambian. Borde conocido, probado (caso J de `prueba_052`): el criterio "hay presupuesto" sigue siendo `presupuestado_total > 0` (el de la 041); con un `financiamiento` negativo mayor que el costo el proyecto cae a lo real (v_pyl). ⚠️ **La 052 CAMBIA la `utilidad_proyectada` de San Jerónimo en producción** (su "Gasto Financiero" mapea a `financiamiento` y deja de restarse; si son intereses, son costo real). Decisión de Alberto, registrada aquí. Antes de aplicar: medir antes y después con una consulta de solo lectura de `v_resumen_proyecto` y anotar la diferencia. ⚠️ **El código lee `v_trazabilidad_cobranza.forma_pago` (`lib/queries/lectura.ts`, Drizzle): el PR no se fusiona antes de aplicar la 052, y para el down hay que desplegar antes el código anterior.** Pendiente: aplicar con aprobación y respaldo, luego `db:pull` (el `schema.ts` se parchó a mano en `v_unidades`, `v_resumen_proyecto` y `v_trazabilidad_cobranza`). |

### Sobre la 036 · aplicada en producción el 7-sep-2026

Task 038, Fase 1. Una tabla, sin tocar ninguna existente:
`canonico.asistente_instrucciones` — el bloque de tono/reglas de negocio
que un `owner`/`admin` puede agregar al asistente, append-only (nunca
`update`/`delete`; "vigente" es la fila más reciente por
`organizacion_id`). Se concatena SIEMPRE después del bloque fijo de
seguridad de `lib/asistente/agente.ts`, nunca antes ni en su lugar —
`construirSystemPrompt()`.

✅ Protocolo completo en desechable: serie desde cero (000→036), ciclo
aplicar → revertir → aplicar, `pruebas:alcance` en verde (la tabla no
pasa por `alcance.ts`, no es `TablaAcotable`). Aplicada a producción con
`psql` directo (mismo motivo que la 035: es incremental, no bootstrap).
`db:pull` después, `typecheck`/`lint` limpios.

### Sobre la 035 · aplicada en producción el 7-sep-2026

Task 037, Fase 1. Dos tablas nuevas, sin tocar ninguna existente:
`canonico.telegram_vinculaciones` (identidad Telegram↔usuario, token de
un solo uso, `proyecto_activo_id` — el equivalente de Telegram a "la ruta
ya resolvió el proyecto" del catálogo de herramientas del asistente) y
`canonico.telegram_consultas` (bitácora de qué se preguntó y desde qué
chat, sin la respuesta del modelo — ver el comentario en el propio SQL).

✅ **Protocolo completo corrido contra una desechable real** (Docker
local): serie completa desde cero (000→035), ciclo aplicar → revertir →
aplicar, `npm run pruebas:alcance` en verde antes y después (19 secciones
— cero aserciones tocadas, ninguna de las dos tablas pasa por
`lib/db/alcance.ts`). `validar_carga.py` no aplica: la migración no toca
`canonico.gastos`/`pagos_recibidos` ni ninguna vista financiera.

🚨 **Corrección de un supuesto equivocado antes de escribir el SQL:** el
task doc asumía al principio que RLS ya no hacía falta porque "la 018 la
retiró". Falso — verificado contra `027_proforma_parametrico.sql`
(2-sep-2026, la migración más reciente que crea una tabla), que sigue
encendiendo `force row level security` porque la 018 sigue sin aplicarse.
`035` sigue ese mismo patrón: RLS encendida en las dos tablas, con una
política de "cada quien lo suyo" — higiene de esquema, no la frontera
real (la app conecta como `postgres`, `rolbypassrls = true`).

Aplicada directo con `psql` contra producción (no vía `aplicar.sh`, que
re-correría toda la serie 000→035 sobre una base que ya tiene 000→034 —
ese script es para desechables/bootstrap, no para incrementales). `npm
run db:pull` después: diff de 81 líneas aditivas en `schema.ts`/
`relations.ts`, sin tocar nada existente. `typecheck`/`lint`/
`pruebas:puras` limpios antes y después.

### Sobre la 034 · aplicada en producción el 5-sep-2026

Task 033, Fase 1. Dos vistas, sin tocar ninguna existente: `v_flujo_mensual_
acumulado` (acumulado corrido de `v_flujo_mensual`, con un `acumulado_
operativo` que excluye capital y préstamos — decisión de Alex, task 033 §6.6)
y `v_resumen_proyecto` (una fila por proyecto con los ocho KPIs y los datos
de meta de ventas / punto de equilibrio del resumen estilo Águilas).

✅ **Protocolo completo corrido contra una desechable real** (Docker local,
esta Mac): serie completa desde cero (000→034, con la 033 en medio),
ciclo aplicar → revertir → aplicar, y **probada en los dos órdenes que pedía
el task doc**: con la 033 presente en la serie (se sale sola sin datos, igual
que documenta su propia nota — el `raise notice` corre en la fase de esquema,
antes de `--cargar`) y con la 033 retirada del todo del directorio (movida
fuera, `desechable.sh` corrido de nuevo, 034 aplica idéntico). Las dos vistas
no referencian `terceros` ni nada que la fusión de la 033 modifique — `sum()`
es asociativo, así que fusionar dos filas de socio en una no cambia
`capital_aportado`/`capital_comprometido` agregados por proyecto.

✅ **Prueba semántica contra San Jerónimo real en producción, antes de dar la
migración por buena** (no solo en la desechable): `ingreso_firme` =
`v_valor_proyecto.vendido` exacto ($1,082,278,800.00, 0 apartadas hoy),
`capital_requerido` ($246,061,778.42) y `unidades_break_even` (79, entero)
positivos, `pct_firme_sobre_meta` (99.40) y `pct_cobrado` (97.89) en 0–100.
Ahuehuetes (sin proforma, sin presupuesto) confirma el otro lado: `meta_
ventas`/`pct_firme_sobre_meta` en null (no `0` fabricado) y `hay_baseline =
false` con `costo_total` cayendo al fallback de `v_pyl.egresos_totales`.

✅ **Fixture adicional en la desechable** (mezcla de vendida/apartada/
disponible, presupuesto, proforma, capital y flujo con fecha — San Jerónimo
solo no tiene apartadas hoy) para ejercer las ramas que la producción real no
toca: confirmado `ingreso_firme + ingreso_apartado = v_valor_proyecto.
vendido` con apartadas presentes, y que `acumulado_operativo` excluye
exactamente la aportación de capital del mes (acumulado $3,000,000 vs.
acumulado_operativo $0 en el mes de la aportación).

✅ `npm run pruebas:alcance` — nueva sección 20, mismo patrón que la 15 —
verde en dos corridas (schema de ensayo contra la desechable, y de nuevo con
el `schema.ts` real pulled de producción). `typecheck`/`lint`/`pruebas:puras`
(12 suites)/`build` limpios. Compuerta (`validar_carga.py --fuente db`) en
verde, delta cero, antes y después. `npm run db:pull` reflejado — diff
limpio y puramente aditivo (32 líneas, 0 borradas); la primera corrida de
`db:pull` fue contra la desechable como ensayo y se descartó (`git checkout`)
porque reordenó el archivo completo por el orden de introspección de una
base recién creada — no se commiteó.

🚨 **No aplica ningún `grant` nuevo.** `010_grants.sql` ya otorga `select` a
`authenticated` sobre "all tables in schema lectura", así que una vista nueva
lo hereda sin SQL adicional — verificado, no asumido: la app la consulta con
su rol de conexión (`postgres`, bypassa privilegios) y el `grant` de
`authenticated` es el que importaría si algún día PostgREST se reabre.

### Sobre la 033 · escrita y probada en desechable, NO aplicada a producción

Task 032 §1. Los seis pares de `AHE/Desarrolladora AHE`, `Josef Schatz
Rapaport/Josef Schatz`, `Carlos Schatz Zaga/Carlos Schatz`, `Marcos Schatz
Zaga/Marcos Schatz`, `Edher Acevedo Olivera/Edher Acevedo` y `Santiago de la
Selva Hierro/Santiago de la Selva`. No incluye a Jorge Arozarena Meldahl ni a
Ernesto Mariscal (ver abajo).

✅ **Protocolo completo corrido contra una desechable real** (Docker local):
serie completa desde cero (000→033, incluido el `032` en progreso de la
sesión paralela del task 031), ciclo aplicar → revertir → aplicar, y `npm run
pruebas:alcance` — 19 secciones, 0 fallas — corrido tres veces: contra la
base recién creada (sin datos de capital, la migración se sale sola sin
tronar — ver abajo), y otra vez tras sembrar un fixture con los datos reales
de capital de Ahuehuetes (capturados de producción el 5-sep-2026, colgados
del `proyecto_id` de San Jerónimo para no alterar el conteo de proyectos que
otras secciones de `pruebas:alcance` dan por hecho) y aplicar la fusión de
verdad.

🐛 **Dos ajustes que hicieron falta y no estaban en el diseño original del
task doc:** el bloque `do $$` original tronaba con `raise exception` si la
organización "riberalta" o el tercero "oficial" de un par no existían.
Correcto para production (donde siempre existen), pero **la migración corre
en la fase de esquema de `aplicar.sh`, antes de `--cargar`**, así que contra
una base recién creada sin ninguna organización sembrada la migración
abortaba la serie completa. Se cambió a `raise notice` + salida temprana
cuando la organización no existe, y a `raise notice` + `continue` cuando el
tercero duplicado no existe (idempotencia normal de un re-run) — el único
caso que sigue siendo `raise exception` es que el duplicado exista pero el
oficial no, que sí es una configuración rota real.

✅ **Verificado antes/después de `lectura.v_capital` con el fixture**: `AHE`
`aportado` pasa de `$0.00` a `$15,597,600.00` (match exacto con el task doc),
`Carlos Schatz Zaga`/`Marcos Schatz Zaga`/`Edher Acevedo Olivera`/`Santiago de
la Selva Hierro`/`Josef Schatz Rapaport` no mueven `aportado` — mueven
`distribuido`, ver el hallazgo de abajo — y los 6 terceros duplicados
desaparecen de `canonico.terceros` (126 → 120). El ciclo revertir → reaplicar
reproduce exactamente los mismos números las dos veces.

⚠️ **Corrección al hallazgo del task doc sobre Jorge Arozarena Meldahl, medida
al escribir esta migración — no cambia la decisión de excluirlo, cambia POR
QUÉ.** El task 032 §1.2 asumía que los $5,950,000.00 del duplicado eran
`aportacion` mal tipada. Verificado contra la fila real: son dos movimientos
`retorno_capital` ("Retorno de inversion", `egresos:419` y `egresos:449`). Si
se fusionara, `v_capital.distribuido` de Jorge Manuel Arozarena Meldahl
subiría de $0 a $5,950,000.00 (MOIC 0.85) — no `aportado`. El socio ya
comprometió sus $7,000,000.00 exactos (3 `aportacion` que cuadran con
`capital_comprometido`) y ya recibió el 85% de vuelta, que es un MOIC parcial
normal, no la anomalía de "aportó 85% más de lo comprometido" del hallazgo
original. Sigue sin incluirse en esta migración — no estaba entre los seis
pares que Alex tiene que confirmar — pero el motivo para no tocarlo hoy ya no
es "hay algo raro que decidir", es simplemente que no es de los seis
aprobados. Corrección documentada en el encabezado de `033_fusion_terceros_
duplicados.sql` y en el task doc.

🛑 **NO aplicada a producción.** Pendiente de la confirmación explícita de
Alex sobre la tabla de pares (task 032 §1.3, paso 5).

### Sobre la 025 · aplicada el 13-ago-2026

Sale de un hueco del task 020 que **destapó la ejecución, no la lectura**: su §9
pide que la ficha del contratista liste *"los pagos que lo componen"*, y no hay
por dónde. `v_trazabilidad_gastos` expone `beneficiario` —el **nombre**, agregado
por la 016— pero no `beneficiario_id`, así que filtrar los pagos de un
contratista obligaría a hacerlo por texto.

🚨 **Y filtrar por nombre fusiona terceros distintos, medido contra producción
el 13-ago-2026.** `Honorarios CI Banco` ($1,988,325.80 en 4 pagos),
`Honorarios CI Banco 3122` ($1,280,800.00 en 5) y `Honorarios CI Banco 3123`
($1,804,800.00 en 8) son tres filas separadas y **las tres tienen gastos**: un
`like 'Honorarios CI Banco%'` devuelve $5,073,925.80 donde el catálogo, que
agrupa por id, dice $1,988,325.80. Dos pantallas del mismo producto
contradiciéndose por 2.5×.

Y el catálogo está lleno de nombres así porque además hay **terceros
duplicados** —Arozarena, Schatz, De la Selva, AHE—, ninguno con RFC.

⚠️ **Corrección del mismo día.** La primera versión de esta nota y del
encabezado de la 025 usaban el par Arozarena como ejemplo del riesgo, afirmando
que un filtro por nombre daría $37.3M contra $30.3M. **Es falso y lo destapó
medirlo:** solo una de esas dos filas tiene gastos —los $7,000,000.00 de la otra
son capital comprometido, que no entra en esta vista—, así que ahí el filtro por
nombre habría dado la misma cifra. El par Arozarena explica el descuadre de
`lectura.v_capital`, no este riesgo. El ejemplo real es CI Banco. Se corrigió el
comentario del archivo `.sql`; **la DDL aplicada no cambió** —el texto erróneo
vivía en el encabezado, no en el `comment on view`—.

Va también `contrato_id`, y no es de paso: la Fase 3.2 del task 020 asigna a
mano el contrato de 75 pagos históricos, y sin esa columna la pantalla no puede
distinguir el pago ya asignado del que falta. Serían dos migraciones sobre la
misma vista en la misma semana.

⚠️ **Las dos van `create or replace` agregando AL FINAL**, que es lo único que
Postgres admite sobre una vista con dependientes — el mismo procedimiento de la
016, que agregó `partida_id` y `beneficiario` por esa misma razón. Hay que
reproducir la definición completa que dejó la 016 y añadir las dos columnas
después, sin reordenar ni cambiar tipos.

**No movió un solo dato**: son dos columnas que ya existían en `canonico.gastos`.
Verificado por estado — antes: 15 columnas, 455 gastos, $254,076,484.16. Después:
**17 columnas**, los mismos 455 gastos por **$254,076,484.16**, y **433 con
`beneficiario_id`**, que es la misma cifra que reporta el §3 del task 020. La
compuerta dio idéntica.

No hizo falta regenerar el rollback de la 018: esta migración no toca ninguna
política.

### Sobre la 024 · aplicada el 13-ago-2026

Sale del task 020. Una tabla, una columna nullable y dos vistas.

**Verificada por estado, no por código de salida.** Antes: 0 tablas
`contratos_obra`, 114 políticas, 15 vistas en `lectura`, 455 gastos por
$254,076,484.16. Después: 1 tabla, **118 políticas**, **17 vistas**, y los mismos
455 gastos por **$254,076,484.16**. La compuerta dio idéntica antes y después,
que es lo que afirma que este task no movió un peso de lo canónico.

🚨 **Y por eso el rollback de la 018 se regeneró el mismo día.** Nombraba 114
políticas; con las 4 de `contratos_obra` producción tiene 118, así que revertir
la 018 habría restituido el esquema **sin las políticas de la tabla nueva** — el
rollback que parece que funcionó, que es contra lo que advierte la nota del
propio generador. Es la tercera vez que la deriva muerde (la `011`, la `016` y
ahora ésta), así que queda como regla: **toda migración que agregue o quite una
política re-corre `rollback/generar_018_down.sh` mientras la 018 siga sin
aplicarse.**

🚨 **Llave foránea COMPUESTA `gastos (contrato_id, proyecto_id) → contratos_obra
(id, proyecto_id)`, y no estaba en el task 020.** Con una FK simple, un gasto del
proyecto A podía colgar del contrato del proyecto B: su monto se sumaría al
`pagado` de aquél y ninguna pantalla lo delataría. **No lo cubre la frontera de
TypeScript** — `actualizarEn()` acota *el gasto* por organización y proyecto,
pero nada mira a qué proyecto pertenece el `contrato_id` que se le escribe. Es el
mismo argumento que cerró la 021, y como allá se resuelve declarativamente.
`contratos_obra_id_proyecto_uk` existe solo para sostenerla.

⚠️ Con `contrato_id` nulo la restricción **no se evalúa** (MATCH SIMPLE: si
alguna columna de la llave es NULL, la fila pasa). Es lo que se quiere — el gasto
sin contrato es el caso normal— y por eso la columna puede ser nulable sin
aflojar nada.

**Lo que encontró correrla y no leerla:** las columnas de ventana
`atribuido_proyecto` y `sin_beneficiario_proyecto` de `v_proveedores` necesitan
`coalesce(..., 0)`. Un proyecto cuyos gastos TODOS tienen beneficiario daba NULL
—`sum()` sobre cero filas— y el pie de reconciliación no podía sumar sus tres
cifras. Medido en la desechable el 13-ago.

**Y una trampa de las pruebas, no del esquema:** `db.execute()` de drizzle-orm
0.45.2 envuelve el fallo en un `DrizzleQueryError` cuyo `.message` es
`"Failed query: …"` —el SQL, no el error— y deja el `PostgresError` real en
`.cause`. Una aserción que solo mire `.message` reporta que la restricción no
actuó justo cuando sí actuó.

🚨 **`canonico.contratos_obra` nace bitemporal**, con el mismo juego de columnas
que `gastos` y `presupuesto` (`vigente_desde/hasta`, `conocido_desde/hasta`,
`reemplaza_a`, `cerrado_por`). No es adorno: **así se modelan las órdenes de
cambio.** Un contrato que sube de $70M a $77M no es un `update` — es cerrar la
versión y abrir otra, para que *"¿contra qué monto medíamos en marzo?"* tenga
respuesta.

⚠️ **La tabla lleva `organizacion_id` Y `proyecto_id`**, o no sería
`TablaAcotable` y ninguna de las seis puertas de `lib/db/alcance.ts` la podría
escribir — la misma lección que obligó a la 021. **Y sus cuatro políticas RLS**,
porque la 018 sigue sin aplicarse y una tabla sin política dentro de un esquema
con `force` quedaría incoherente con las otras 29.

⚠️ **Las dos vistas exponen `proyecto_id`.** Las 15 vistas anteriores de
`lectura` exponen `proyecto_id` y no `organizacion_id`; una vista sin él no la
puede acotar `seleccionarDe()` y no compila.

⚠️ **En la desechable, la 024 queda como la única tabla con `force row level
security`**, y no es un defecto de la migración: `aplicar.sh` recorre `0*.sql`, o
sea que **la 018 se aplica antes que la 024** y baja las políticas de las otras
29. En producción, donde la 018 no está aplicada, las cuatro políticas nuevas son
coherentes con el resto — que es el estado que importa. No rompe nada porque el
rol de la conexión evita RLS por `rolbypassrls`, pero conviene saberlo antes de
contar políticas en una base desechable y asustarse.

⚠️ **Toda lectura de `gastos` en las vistas lleva
`where vigente_hasta is null and conocido_hasta is null`.** Sin eso, el día que
el task 010 promueva la primera corrección el pagado de un contratista cuenta
doble, **y no revienta**.

⚠️ **Su rollback pierde datos**: se lleva la tabla de contratos y los
`contrato_id` ya asignados a los gastos. Exporta antes.

Y la lección de la 023 aplica igual: **`npm run db:pull` y `npm run typecheck`
antes de dar la migración por buena.**

### Sobre la 021 y la 022, y por qué son dos

**La 021 es un requisito para escribir una sola línea del extractor**, y la 022
no. Van separadas porque su rollback es distinto y su riesgo también: la 021
cambia columnas de tablas vacías, la 022 habilita dos extensiones y agenda un job
que corre con los privilegios de quien lo agendó.

🚨 **La 021 existe porque `ingesta.renglones` no tiene `proyecto_id`**, y sin esa
columna la tabla no es `TablaAcotable`: **ninguna de las seis puertas de
`lib/db/alcance.ts` la puede escribir.** El detalle está en el task 009. De la
misma familia son los dos `proyecto_id` que aceptan nulos en `corridas` y
`documentos`: `fronteraDeTabla()` acota con `inArray(...)`, y un NULL nunca
pertenece a un `IN`, así que esas filas quedan invisibles e inescribibles por la
puerta **sin dar error**.

⚠️ **Antes del `set not null` hay que contar en producción.** El único documento
que existe hoy (la carga de Ahuehuetes) trae `proyecto_id`, y los del expediente
los escribió `insertarEn()`, que lo impone — pero eso se verifica con un `count`,
no se asume: un solo nulo tumba la migración a media aplicación.

**Condiciones de la 022, que son de Alex y no negociables:** el agendado va en la
migración y no en el panel, o la base deja de reproducirse desde cero; el job
**solo reencola, nunca escribe hechos**, porque corre como quien lo agendó y se
salta la frontera; el secreto del endpoint va en `supabase_vault` y no en el SQL
del job, porque `cron.job` lo lee cualquiera; y un job que falla se sigue
disparando en silencio — los errores caen en `cron.job_run_details` sin alerta, y
eso se revisa a mano hasta que haya algo mejor.

**La 022 se movió a la Fase 2 del task 009 el 12-ago**, y es esa última condición
la que lo obliga: `/api/ingesta/barrido` no existe todavía, y agendar hoy un job
cada 5 minutos contra una ruta que responde 404 son **288 fallas diarias en
`cron.job_run_details`, sin alerta**. Sería construir a propósito el problema que
la condición advierte.

⚠️ **Y cuando se escriba, tiene que ir con guarda.** Medido el 12-ago: en
`pgvector/pgvector:pg15` **`pg_cron` no está instalada en el sistema** —no
aparece en `pg_available_extensions` y `create extension` responde *"Could not
open extension control file"*—, así que un `create extension pg_cron` a secas
**aborta la serie en la base desechable** y con ella el paso 3 del protocolo. En
producción sí están, disponibles y sin instalar: `pg_cron 1.6.4` y
`pg_net 0.20.4`.

### Sobre la 026 · aplicada en producción el 2-sep-2026

**Aplicada directo por `psql`** (no `db/aplicar.sh`, que reintentaría toda la
serie ya aplicada — mismo cuidado que exige el protocolo desde el task 009),
con las siete funciones (`aplicar_corrida`/`simular_corrida`/
`promover_corrida`, los tres resolvers, y `cerrar_version()` actualizada)
confirmadas por `pg_proc` después. El protocolo completo contra una
desechable ya estaba corrido de antes (ver el detalle original abajo); esta
nota agrega la verificación **real, contra producción**.

✅ **Promoción real de punta a punta contra San Jerónimo, no un proyecto de
prueba vacío.** La corrida que Fase D dejó en `en_revision` desde el 2-sep
(`eda6f719-0b22-418f-8699-37d0957d5244`, San Jerónimo Mes 01, 12/12
aprobados) se promovió desde el navegador real contra
`riberalta-plataforma.vercel.app`, sesión de Alex: "Ver impacto" (panel con
Antes/Después/Delta en `—` porque `v_pyl` sigue vacía para San Jerónimo —
ver la brecha de `unidades_venta` documentada en el task 023) → "Confirmar
promoción" → la corrida quedó `promovida`, los 12 renglones `promovido`.

🔍 **Verificado antes de confirmar, no solo después**, un detalle que no
estaba cubierto por la prueba contra el proyecto de prueba vacío: los 12
renglones de esta corrida ya existían en `canonico` desde el `carga.sql`
original que dio de alta a San Jerónimo en producción (mismo
`business_key`, `origen='excel'`). Promover una corrida cuyos hechos ya
están en `canonico` **no es un caso degenerado** — es exactamente lo que
`aplicar_corrida()` está diseñado para hacer: los 7 gastos cerraron su
versión previa (`cerrar_version()`) y se re-insertaron con trazabilidad de
ingesta completa (`perfil_id`, `documento_id`, `fuente_ref`), mismo monto;
los 5 pagos se saltaron por `on conflict (proyecto_id, business_key) do
nothing` (de ahí que el panel de impacto dijera "0 pago(s) por promover").

✅ **Reconciliación verificada al centavo después, con la compuerta real —
no solo un conteo de filas**: `python3 validacion/validar_carga.py --fuente
db --controles validacion/cifras_control_modelo_financiero_ai.json` sobre
San Jerónimo, ±0.0% de tolerancia contractual: `egresos_totales`
$810,389,633.41, 188 renglones de gastos, 1,630 de pagos, las nueve
partidas — los mismos números exactos que antes de promover. Los gastos
vigentes (`conocido_hasta is null and vigente_hasta is null`) siguen siendo
188 filas por el mismo total: 7 versiones viejas quedaron históricas, 7
nuevas quedaron vigentes, sin duplicar dinero.

**Efecto para la Fase D, que ya estaba desplegada esperando esto**: "Ver
impacto" y "Confirmar promoción" dejan de fallar con el error de función
inexistente — la bandeja de revisión de ingesta queda funcional de punta a
punta en producción por primera vez.

<details>
<summary>Nota original, escrita el 2-sep-2026 antes de aplicar (protocolo contra la desechable)</summary>

Escrita y probada el 2-sep-2026 (task 022 Fase C), sin aplicar a producción
en ese momento.

Tres funciones — `ingesta.aplicar_corrida`, `simular_corrida`, `promover_corrida`
— más tres resolvers de catálogo internos (`_resolver_tercero`,
`_resolver_partida`, `_resolver_cuenta`) y una actualización a
`canonico.cerrar_version()`. Diseño de task 010 §7, ejecutado con una
desviación real y verificada antes de escribir el SQL: `auth.uid()` es
siempre `null` bajo la conexión que usa la aplicación (`lib/db/index.ts`,
Supavisor sin JWT) — confirmado con `select auth.uid()` directo contra
producción — así que el candado interno de `cerrar_version()` nunca podía
confirmar ni rechazar nada desde ahí. Las tres funciones nuevas reciben
`p_usuario_id` como parámetro explícito en vez de derivarlo de `auth.uid()`;
el candado real vive en la Server Action que las llama (Fase D, sin
empezar), verificando el alcance con `lib/db/alcance.ts` antes de invocar el
SQL. `cerrar_version()` ganó el mismo escape hatch de "conexión de sistema"
que `puede_ver_costos()` ya usaba desde la 008, en vez de dejar su candado
como código muerto.

✅ **Protocolo completo corrido contra una desechable real** (Postgres en
Docker, igual que la 022): serie desde cero (000→026), ciclo aplicar →
revertir → aplicar, y `npm run pruebas:alcance` completa — 17 secciones, 0
fallas, incluida la sección 17 nueva que restituye la prueba de
`cerrar_version()` cruzando organizaciones (deuda del 10-ago-2026, task
010/022, marcada como requisito).

🐛 **Dos bugs reales encontrados y corregidos de paso, fuera del SQL:**
`db/pruebas/montaje_aislamiento.sql` no dejaba ninguna unidad de venta en el
proyecto histórico desde que San Jerónimo sustituyó a Ahuehuetes como fixture
(`modelo_financiero_ai_v1` no produce `unidades_venta` a propósito, task 021
§11) — `npm run pruebas:alcance` truena por completo desde entonces en una
corrida fresca; corregido sembrando dos unidades sintéticas en el montaje.
Y dos aserciones de `lib/pruebas-alcance.ts` seguían con las cifras
hardcodeadas de Ahuehuetes (455 gastos / $254,076,484.16) en vez de las de
San Jerónimo (188 / $810,389,633.41) — actualizadas.

✅ **Promoción real de punta a punta, verificada, no solo tipada**: un script
manual (no committeado) sembró staging real —extracción de
`San Jeronimo Sintetico - Mes 01.xlsx` vía las funciones puras de mapeo,
sin pasar por Storage— en un proyecto nuevo y vacío, y ejerció el ciclo
completo: `simular_corrida` (7 gastos + 5 pagos en el conteo, la base
seguía en 0 después — la reversión funciona), `promover_corrida` (los
mismos 7+5 escritos de verdad, con `partida_id`/`cuenta_id`/`beneficiario_id`/
`cliente_id` resueltos contra catálogos reales, algunos creados sobre la
marcha), reconciliación exacta contra el total de staging (gastos
$166,854,757.24, pagos $8,556,160.00, delta cero en los dos), rechazo
correcto al promover la misma corrida dos veces, y reprocesar el mismo
archivo en una segunda corrida cerró la versión vigente sin duplicar
(vigentes: 7, no 14 — histórico: 14, la vieja cerrada + la nueva) y no
duplicó ningún pago (`on conflict do nothing`).

🛑 **Lo que sigue sin probarse**: el panel de impacto (`simular_corrida`)
contra un proyecto CON inventario real — en la prueba de arriba `antes`/
`despues` salieron `null` porque el proyecto de prueba no tenía
`unidades_venta` y `lectura.v_pyl` depende de ellas; eso no es un bug de la
función, es que el proyecto de prueba no tenía la base para calcular un P&L.
Falta probarlo contra un proyecto con inventario (Ahuehuetes, o San Jerónimo
si algún día resuelve su brecha de `unidades_venta`, task 021 §11) — **y
efectivamente salió `—` de nuevo en la promoción real contra San Jerónimo,
mismo motivo, ver la nota de arriba.**

</details>

### Sobre la 022 · aplicada en producción el 3-sep-2026 (task 026, Fase 3)

✅ **Aplicada y verificada de punta a punta el 3-sep-2026.** `pg_cron` 1.6.4 y
`pg_net` 0.20.4 instaladas, `ingesta-barrido` agendado (`*/5 * * * *`), el
secreto sembrado en `vault` por variable de `psql` (nunca en un archivo
versionado). Verificado: `cron.job_run_details` con ejecuciones `succeeded`
cada 5 minutos, `net._http_response` con `200` y el JSON de
`correrBarrido()`, y la prueba real de reencolado — una corrida forzada a
`pendiente` con `ultimo_intento_en` de hace una hora fue reencolada en el
siguiente tick y el extractor la terminó (`intentos = 1`). El párrafo
"🛑 Lo que sigue sin probarse" de abajo quedó resuelto por esa prueba; se
conserva como historia.

#### Historia · escrita y probada en desechable el 1-sep-2026 (task 022 Fase A)

La condición de guardia que la tenía bloqueada ya se cumplió:
`/api/ingesta/barrido` existe (`lib/ingesta/barrido.ts` +
`app/api/ingesta/barrido/route.ts`). El archivo instala `pg_cron`/`pg_net` con
guarda (sin abortar si no están disponibles, como en la desechable) y agenda
`ingesta-barrido` cada 5 minutos, leyendo el secreto compartido de
`vault.decrypted_secrets` — nunca escrito en el SQL del job.

✅ **El protocolo completo sí se corrió, contra una desechable de verdad** —
contra Postgres en Docker en `localhost:55432`, igual que la desechable
local de siempre. Serie completa desde cero (000→025, con la 022 en medio),
ciclo aplicar → revertir → aplicar, y reaplicar dos veces seguidas sin error
(idempotencia) — los tres en verde.

🐛 **Y encontró un bug real**: el `comment on extension pg_cron` al final del
archivo no tenía guarda y reventaba `extension "pg_cron" does not exist` en
la desechable (que nunca tiene la extensión). Corregido, envuelto en el mismo
`do $$ ... $$` condicional que el resto del archivo.

🛑 **Lo que sigue sin probarse**: que el job realmente se agende y dispare
donde `pg_cron`/`pg_net` sí existen — ninguna imagen de Postgres desechable
las trae, así que eso solo se puede confirmar contra producción o un
Supabase real. La sintaxis de `cron.schedule()` y `vault.decrypted_secrets`
sigue sin ejercitarse de verdad. **No aplicar contra producción sin haber
confirmado esa parte primero.**

Requiere un paso manual fuera de la migración: sembrar el secreto con
`select vault.create_secret('<valor>', 'ingesta_secreto_interno')`, una vez,
con acceso directo a la base — ver el encabezado del archivo.

### Sobre la 021 · la llave compuesta que no es adorno

`ingesta.renglones` no tenía `proyecto_id`, y por eso la 011 resolvió su alcance
**transitivamente**: `renglones_lectura` mira `corrida_id in (select c.id from
ingesta.corridas c where c.proyecto_id in (...))`.

Al darle columna propia aparecen **dos fuentes de verdad para el mismo hecho**.
Un renglón que declarara un proyecto distinto al de su corrida sería visible por
un camino e invisible por el otro — el bug recurrente de este proyecto, pero
sobre la frontera de aislamiento. Por eso la 021 agrega
`renglones_corrida_proyecto_fk`, una llave foránea **compuesta** contra
`corridas (id, proyecto_id)`: Postgres hace imposible la discrepancia y no queda
regla que recordar. El único `corridas_id_proyecto_uk` existe solo para
sostenerla.

El rollback suelta la FK **antes** que ese único: al revés, Postgres se niega
porque la llave todavía depende de él.

🚨 **Y esa llave compuesta obligó a la 023, el mismo día.** `drizzle-kit pull`
representa una FK compuesta quedándose **solo con su primera columna**, así que
con las dos llaves contra `corridas` —la simple del 005 y la compuesta de la
021— emitió dos relaciones idénticas y `lib/db/relations.ts` dejó de compilar
(`TS1117`). La 023 quita la **simple**, que la compuesta subsume: si
`(corrida_id, proyecto_id)` tiene que existir en `corridas`, entonces
`corrida_id` existe, y las dos borraban en cascada. Se arregló en la base y no
parchando `lib/db/normalizar-pull.mjs`, porque lo que sobraba era la llave.

⚠️ **Lección para la próxima FK compuesta de este repo:** después de agregarla,
`npm run db:pull` y `npm run typecheck` **antes** de darla por buena. El espejo
introspectado es parte del contrato del esquema desde el task 019, y una
restricción que la base acepta puede dejar el espejo sin compilar.

### ⚠️ El mismo defecto sigue vivo en `v_cobranza` (migración 009)

La 020 corrigió el fan-out en `v_cobranza_mensual`, pero **`lectura.v_cobranza`
tiene la misma estructura y el mismo defecto**: une `plan_pagos` con
`pagos_recibidos` por `plan_pago_id` y hace `sum(pl.monto)` del lado "uno", así
que duplica `programado` una vez por cada abono parcial de la misma cuota.

No se arregló aquí a propósito: de esa vista cuelga el detalle de unidad y su
alcance es otro. **Está dormido mientras `canonico.plan_pagos` esté vacío**, y
despierta el día que se cargue el plan de pagos — el mismo día que despertaba el
de la 019. Quien tome ese task tiene que arreglar las dos.

### Sobre la 019 · y por qué la 012 sigue sin hacer falta

La 012 quedó reservada para `v_pagos_sin_asignar`, o sea para poder enseñar el
pago de $1,000,000.00 del 21-feb-2024 que no está aplicado a ninguna unidad. La
**019 lo resuelve sin una vista aparte**: `v_cobranza_mensual` trae
`pagos_sin_unidad` y `recibido_sin_unidad` como columnas del mismo renglón
mensual, que es lo que la tabla y el pie de reconciliación necesitan para no
restar nada en la aplicación.

O sea que la 012 se puede soltar cuando alguien la revise. Se deja reservada y no
se libera: liberar un número reservado es lo que produce colisiones.

### Sobre la 017 y la 018 · por qué son dos y no una

Salen del task 019, que movió la autorización de RLS a TypeScript. Podrían
escribirse juntas —las dos desmontan la frontera vieja— y van separadas a
propósito, porque su reversibilidad es muy distinta:

| | Qué hace | Volver atrás cuesta |
|---|---|---|
| **017** | Quita los `grant` a `anon` y `authenticated` | **Nada**: se vuelven a otorgar. El rollback es un espejo de la `010` |
| **018** | Baja las 114 políticas y el `force row level security` | **Caro**: reconstruir lo que producen la `008` (385 líneas) y la parte de políticas de la `011` (508) |

**El `017` ya cierra PostgREST por completo**, porque falla en la capa de
permisos, antes de llegar a RLS. Con la puerta cerrada, las políticas no
gobiernan nada y borrarlas es cosmético. Por eso la `018` no se aplica hasta que
la `017` lleve tiempo corriendo en producción: mientras tanto, el camino de
vuelta si Drizzle falla es revertir la `017` y ya.

⚠️ **`service_role` NO se toca en ninguna de las dos.** El ETL emite su carga
para correrse con ese rol (`etl_consolidado.py:579`) y la conexión de la
aplicación es `postgres`, que es dueño de las tablas. Revocarle a `service_role`
rompería la carga histórica sin ganar nada.

⚠️ **`auth` tampoco.** Supabase Auth sigue siendo el proveedor de identidad; lo
que deja de usarse es PostgREST como API de datos, no la sesión.

### Sobre la 018 · escrita, probada, y deliberadamente sin aplicar

Está en `db/018_drop_rls.sql` con su rollback, y el ciclo completo pasó en
desechable **verificando definiciones y no conteos**: la huella md5 de las 114
políticas es idéntica antes y después de aplicar → revertir. Con cero políticas,
`npm run pruebas:alcance` sigue pasando sus 41 aserciones, que es la
demostración de que el aislamiento ya no lo hace la base.

**No se aplica todavía, y es a propósito.** La 017 ya cerró PostgREST, así que
estas políticas no gobiernan nada: son defensa en profundidad inactiva. Mientras
sigan puestas, un error futuro —alguien que reexponga un esquema, un rol mal
otorgado— se topa con ellas. Aplicar la 018 solo ahorra mantener 893 líneas que
nadie ejerce; a cambio, deja a TypeScript como única frontera.

El task 019 pide expresamente esperar a que la 017 lleve tiempo corriendo. **Es
la decisión menos urgente del proyecto y la más difícil de deshacer.**

⚠️ Su rollback es **generado**, no escrito: `rollback/generar_018_down.sh` lo
produce leyendo `pg_policies` de una base que todavía las tenga. Una copia a mano
de la `008` y la `011` se habría quedado vieja en cuanto alguien tocara una
política —como ya pasó con la `011` y con la `016`— y restituiría un estado que
no es el que había. 🛑 **El generador se corre ANTES de aplicar la 018**: después
ya no hay de dónde leer.

### Sobre la 016 · aplicada el 10-ago-2026

Sale del task 007. **Dos vistas y una política**, ninguna tabla, ningún dato
movido. Se reservó como dos vistas y creció; ver abajo por qué.

1. **`pct_del_total` en `lectura.v_egresos_por_partida`.** El wireframe afirmaba
   que el porcentaje "es de la misma vista"; no lo era. Las salidas eran un
   `reduce()` sobre once filas en el componente o una columna en la vista, y la
   regla 2 del proyecto no admite la primera. Va como función de ventana sobre
   `proyecto_id`, con `nullif` en el divisor: un proyecto sin gastos daría
   división entre cero.
2. **`partida_id` y `beneficiario` en `lectura.v_trazabilidad_gastos`.** Sin
   `partida_id`, filtrar los movimientos de una partida obligaría a hacerlo por
   nombre, que es frágil y además rompería la regla de no escribir nombres de
   partida en el código. El beneficiario ya existe en `canonico.gastos` y **trae
   dato en 433 de 455 movimientos**, así que no es una columna vacía: es la
   respuesta a "¿a quién se le pagó?".

3. **La rama de proveedores en `terceros_lectura`.** Ver abajo.

Las dos vistas van por `create or replace view` **agregando al final**, que es lo
único que Postgres admite sobre una vista con dependientes. De
`v_egresos_por_partida` cuelgan `v_pyl` y `v_real_vs_presupuesto`, así que
soltarlas no es opción.

⚠️ **El task 007 pedía el número `011`.** Se escribió el 4-ago, cuando estaba
libre; desde entonces lo tomó el retiro del rol `inversionista`, y el `013` y el
`015` también se aplicaron. Es exactamente la colisión que este archivo existe
para evitar.

**Creció sobre la marcha, y el motivo importa.** Se reservó como "dos vistas,
ninguna política". Terminó tocando `terceros_lectura`, porque la prueba de
aislamiento midió que la contadora veía **2 de 433 beneficiarios**: los
proveedores no estaban en ninguna de las tres ramas de esa política, y la
columna nueva le habría salido vacía en 431 movimientos, indistinguible de "este
gasto no tiene proveedor". La rama agregada es simétrica a la de compradores y
va acotada por `proyectos_visibles()`, así que no reabre lo que cerró la 011:
verificado, la contadora ve 138 de 159 terceros y sigue sin alcanzar la PII del
comprador del proyecto ajeno.

⚠️ **Su rollback quita esa rama**, así que revertir la 016 le devuelve a la
contadora la columna vacía. Y va con `cascade` sobre `v_egresos_por_partida`,
de la que cuelgan **dos** vistas —`v_pyl` y `v_real_vs_presupuesto`—, no una:
la primera versión del rollback solo reconstruía `v_pyl` y **destruía**
`v_real_vs_presupuesto` sin reponerla. Lo encontró el ciclo aplicar → revertir →
aplicar, no la lectura del código.

**Lo que la rama de proveedores hace de más, y se deja a propósito.** El
`exists` sobre `canonico.gastos` **no filtra por vigencia bitemporal**, así que
un proveedor que figuró en una versión de un gasto ya corregida sigue siendo
legible. Lo levantó el code review del 10-ago-2026 y se decidió no cambiarlo:

- Está acotado a los proyectos que el usuario alcanza. **No hay ensanche entre
  proyectos ni entre organizaciones**, que es lo que importaba.
- `gastos_lectura` tampoco filtra por vigencia, así que ponerlo solo aquí
  produciría dos criterios distintos para el mismo hecho.
- Y es defendible que se vea: quien audita una corrección quiere saber quién
  estaba en la versión anterior. Esconderlo sería la clase de hueco que este
  producto evita en otras pantallas.

Si algún día se decide que las versiones cerradas no deben resolver PII, el
cambio es agregar `and g.conocido_hasta is null and g.vigente_hasta is null` al
`exists`, en su propia migración, y hacerlo **también** en `gastos_lectura`.

⚠️ **La 016 y el task 008 tocan la misma vista.** `v_trazabilidad_gastos` es la
que la página de trazabilidad va a consumir. Quien llegue segundo se numera
aparte y **rebasa** lo del primero, no reordena.

### Sobre la 015 · aplicada el 7-ago-2026

Sale de la Decisión 9 del task 005: las dos fechas de la unidad son editables
desde el detalle. Dos cambios, y ninguno mueve un dato.

1. **`fecha_escritura` al final de `lectura.v_unidades`.** La columna existe en
   `canonico.unidades_venta` desde la 004 y ninguna vista la expone, así que hoy
   el bloque VENTA no la podría ni mostrar ni releer después de guardarla. Va
   por `create or replace` **agregando al final**: es lo único que Postgres
   permite sobre una vista con dependientes, y de `v_unidades` cuelgan
   `v_inventario` y `v_valor_proyecto`.
2. **`actualizado_por` en `canonico.unidades_venta`**, nullable, contra
   `canonico.usuarios(id)`. Es la primera vez que la aplicación escribe; sin
   autor, una fecha capturada a mano es una afirmación sin firma, y la regla 3
   del proyecto pide lo contrario. **Sin trigger a propósito**: la asigna la
   Server Action con el usuario en sesión. Un trigger se dispararía también en
   la carga del ETL, que corre con `service_role` y sin sesión, y sembraría
   nulos que se leerían como "nadie lo tocó" cuando sí lo tocó la ingesta.

**Lo que la 015 no hace:** no cambia `origen` a `'manual'` cuando se captura una
fecha, aunque el task 005 lo insinuaba. `origen`, `documento_id` y `fuente_ref`
documentan de dónde salió la fila —en la práctica, de dónde salió
`precio_lista`, que es la cifra que el cliente va a cuestionar— y sobrescribirlos
porque alguien tecleó una fecha borra esa procedencia. Decisión de Alex del
7-ago-2026. La procedencia por campo, si algún día hace falta, es la tabla de
anotaciones de la Fase 3, no esta columna.

⚠️ **Su rollback es el primero de la serie que pierde datos.** Los anteriores
tocaban vistas; este suelta `actualizado_por`, y esa autoría no se reconstruye
desde ningún archivo porque no vino de ninguno. Además va con `cascade` y
reconstruye cuatro vistas: Postgres deja **agregar** columnas al final de una
vista con `create or replace`, pero no quitarlas, y de `v_unidades` cuelgan
`v_inventario`, `v_valor_proyecto` y, por esta última, `v_pyl`. Las tres se
recrean **como las dejó la 013**, con `precio_m2_ponderado` incluido: el
rollback de la 015 deshace la 015 y nada más. Probado el ciclo completo el
7-ago-2026 en `pgvector/pgvector:pg15` con la carga histórica.

**La imagen de prueba es `pgvector/pgvector:pg15`, no `postgres:15`.** La 001
crea la extensión `vector`, que la imagen oficial no trae: la serie desde cero
revienta en el segundo archivo. Cuesta diez minutos descubrirlo cada vez.

### Sobre la 011

> **Corrección del 6-ago-2026.** Este renglón decía que la 011 estaba *"escrita
> en la máquina Linux, task 014, sin publicar"*. **Es falso y se verificó
> contra todo el historial de git:** no existe ninguna migración 011 en ninguna
> rama ni en ningún commit, y los tasks 014 y 015 nunca existieron en este
> repo. La afirmación se propagó durante una sesión y llegó a bloquear trabajo
> que no estaba bloqueado. La 011 simplemente **no está escrita** y su número
> está libre.

Qué tiene que hacer, según el task 016:

1. **Retirar `inversionista`** del enum `canonico.rol_proyecto`.
2. **Dejar el rol de proyecto como marca de membresía.** Ojo: `supervisor` es
   ahora un rol **de organización** (quien alcanza todos los proyectos). Poner
   ese valor en el enum *de proyecto* crearía un rol que no significa nada y que
   alguien asignaría creyendo que otorga alcance de supervisión — la misma
   ambigüedad que causó el bug del task 003.
3. **Reescribir los cuerpos que comparan contra el vocabulario viejo**, o
   revientan en runtime con `invalid input value for enum` **dentro de una
   política de RLS**: `008_rls.sql:96` y `:114` (`pa.rol in ('editor','viewer')`)
   y `006_dinero.sql:263` (`pa.rol = 'editor'`).
4. **Partir las políticas `for all`** en `insert`/`update`/`delete`, para que el
   alcance por proyecto se sostenga (task 016 §4).

El código de la aplicación ya anticipa el cambio:
`lib/permisos.ts` traduce el vocabulario viejo (`editor` → `usuario`,
`viewer` → `supervisor`) con un mapa de compatibilidad, y lanza error ante un
valor desconocido.

**Cuando se aplique**, esas dos entradas de compatibilidad se pueden borrar y el
mapa queda como identidad. Antes de aplicarla, confirmar que ninguna fila de
`canonico.proyecto_acceso` use un valor que el enum nuevo no tenga — el rol
`inversionista` ya se eliminó de producción el 5-ago-2026, así que hoy no hay
ninguna.

### Sobre la 012 · probablemente ya no hace falta

Nació para hacer visible el pago de $1,000,000.00 que llegó sin
`unidad_venta_id` (task 004, Decisión 3B). **La 013 lo resolvió de paso:**
`v_trazabilidad_cobranza` usa `left join` a `unidades_venta` en vez del `join`
interno que trae `v_trazabilidad_gastos`, así que ese pago aparece en la vista
con `unidad` en null y es consultable.

Verificado en producción el 7-ago-2026: 284 pagos, 1 sin unidad asignada, por
$1,000,000.00 exactos.

Antes de escribir la 012, comprobar si la UI puede resolverse consultando
`v_trazabilidad_cobranza where unidad is null`. Si sí, este número se libera.

### Nota histórica sobre la 012

Nació como `011` en el task 004 y se renumeró el 6-ago-2026 al detectarse la
colisión. La sesión que redactó el task no llegó a escribirla: detectó el choque
y se abstuvo, que fue lo correcto.

## Cómo reservar

1. Agrega el renglón a "Reservadas" con el número siguiente disponible.
2. Commitea **solo esa reserva**, antes de escribir el SQL.
3. Escribe la migración y su rollback en `db/rollback/`.
4. Al aplicarla, muévela a "Aplicadas".

El protocolo completo de cambios al esquema está en la sección 7 de
`ai_docs/dev_templates/task_template.md`.
