-- =============================================================================
-- Carga sintética congelada — task 035 (7-sep-2026)
-- =============================================================================
-- Copia congelada de `salida/carga.sql` (San Jerónimo, 100% sintético desde
-- el 1-sep-2026 — task 021) para que `npm run pruebas:alcance` corra sola en
-- CI sin necesitar `salida/`, que sigue gitignorado siempre por la regla 7.
--
-- Verificado archivo por archivo antes de congelarlo (task 035 §1): sin PII,
-- terceros con nombres genéricos fabricados, compradores "Cliente Unidad N".
-- Coincide exacto con las aserciones ya hardcodeadas en
-- `lib/pruebas-alcance.ts` (188 gastos, $810,389,633.41).
--
-- 🚨 Congelado a propósito, no regenerado. Si `salida/carga.sql` cambia de
-- verdad (otro ETL, otra versión de San Jerónimo), este archivo NO cambia
-- solo — se regenera a mano, en su propio commit, cuando la migración de
-- ingesta que lo motive lo pida. Ver `tasks/035_fixture_sintetico_ci.md` §5.
--
-- Las rutas de `\copy` son relativas al directorio de trabajo de `psql`, no a
-- este archivo: quien lo usa copia este archivo Y las CSVs de esta misma
-- carpeta a `Desarrollo/plataforma/salida/` antes de correr `db/aplicar.sh
-- --cargar` (que ya hace `cd salida/` internamente) — nunca se corre esta
-- copia in situ. Ver `.github/workflows/ci.yml`, job `alcance`.
-- =============================================================================
begin;

\copy canonico.organizaciones ("id", "nombre", "slug") from 'organizaciones.csv' with (format csv, header true, null '')
\copy canonico.proyectos ("id", "organizacion_id", "nombre", "slug", "tipo", "fase", "moneda") from 'proyectos.csv' with (format csv, header true, null '')
\copy ingesta.documentos ("id", "organizacion_id", "proyecto_id", "tipo", "nombre_archivo", "hash_sha256", "bytes") from 'documentos.csv' with (format csv, header true, null '')
\copy ingesta.perfiles_mapeo ("id", "organizacion_id", "nombre", "tipo_fuente", "version", "definicion") from 'perfiles_mapeo.csv' with (format csv, header true, null '')
\copy canonico.terceros ("id", "organizacion_id", "nombre", "es_cliente", "es_proveedor", "es_socio", "es_broker") from 'terceros.csv' with (format csv, header true, null '')
\copy canonico.cuentas ("id", "organizacion_id", "nombre", "tipo") from 'cuentas.csv' with (format csv, header true, null '')
\copy canonico.cuenta_alias ("id", "organizacion_id", "cuenta_id", "alias") from 'cuenta_alias.csv' with (format csv, header true, null '')
\copy canonico.partidas ("id", "organizacion_id", "codigo", "nombre", "naturaleza", "ambito") from 'partidas.csv' with (format csv, header true, null '')
\copy canonico.gastos ("id", "organizacion_id", "proyecto_id", "partida_id", "cuenta_id", "beneficiario_id", "concepto", "monto", "fecha", "forma_pago", "folio", "origen", "documento_id", "perfil_id", "fuente_ref", "business_key") from 'gastos.csv' with (format csv, header true, null '')
\copy canonico.pagos_recibidos ("id", "organizacion_id", "proyecto_id", "unidad_venta_id", "cliente_id", "plan_pago_id", "concepto", "monto", "fecha_recibido", "forma_pago", "cuenta_id", "canal", "cancelado", "nota", "origen", "documento_id", "perfil_id", "fuente_ref", "business_key") from 'pagos_recibidos.csv' with (format csv, header true, null '')

commit;
