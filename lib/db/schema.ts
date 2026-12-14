// ===========================================================================
// ARCHIVO GENERADO — NO LO EDITES A MANO
// ===========================================================================
//
// Lo produce `npm run db:pull` por introspección de la base. La fuente de
// verdad del esquema son los archivos SQL numerados de
// Desarrollo/plataforma/db/, registrados en db/NUMERACION.md.
//
// Drizzle es cliente de consulta, NO dueño del esquema: el esquema lo comparten
// esta aplicación y el ETL en Python, y un esquema con dos dueños es un esquema
// sin dueño. Nunca corras `drizzle-kit generate`, `push` ni `migrate`
// contra esta base — la introspección trajo también las 114 políticas de RLS y
// las 13 vistas con su cuerpo SQL, así que Drizzle cree que las gobierna.
//
// Cambio al esquema = archivo SQL numerado nuevo + rollback + `npm run db:pull`.
//
// 🚨 Consultar estas tablas por `lib/db/index.ts` EVITA RLS. Toda consulta de
// producto pasa por lib/db/alcance.ts. Ver el task 019 §8.
// ===========================================================================

import { pgTable, pgSchema, foreignKey, unique, pgPolicy, uuid, text, timestamp, check, jsonb, integer, type AnyPgColumn, uniqueIndex, numeric, date, boolean, index, char, bigint, primaryKey } from "drizzle-orm/pg-core"
import { sql } from "drizzle-orm"

export const lectura = pgSchema("lectura");
export const auth = pgSchema("auth");
export const ingesta = pgSchema("ingesta");
export const canonico = pgSchema("canonico");
export const canalVentaInCanonico = canonico.enum("canal_venta", ['propia', 'broker'])
export const conceptoCobroInCanonico = canonico.enum("concepto_cobro", ['apartado', 'anticipo', 'mensualidad', 'finiquito', 'escrituracion', 'otro', 'saldo_inicial'])
export const estatusContratoInCanonico = canonico.enum("estatus_contrato", ['vigente', 'terminado', 'cancelado'])
export const estatusLicenciaInCanonico = canonico.enum("estatus_licencia", ['no_iniciado', 'en_tramite', 'vigente', 'por_vencer', 'vencida', 'no_aplica'])
export const estatusPipelineInCanonico = canonico.enum("estatus_pipeline", ['prospecto', 'en_pausa', 'descartado', 'activo'])
export const estatusVentaInCanonico = canonico.enum("estatus_venta", ['disponible', 'apartada', 'vendida', 'escriturada', 'finiquitada', 'cancelada', 'aportada'])
export const faseCicloInCanonico = canonico.enum("fase_ciclo", ['preinversion', 'desarrollo', 'comercializacion', 'estabilizado', 'cerrado'])
export const naturalezaPartidaInCanonico = canonico.enum("naturaleza_partida", ['terreno', 'costo_duro', 'costo_blando', 'comercializacion', 'financiamiento', 'operacion', 'otro'])
export const rolOrganizacionInCanonico = canonico.enum("rol_organizacion", ['owner', 'admin', 'editor', 'viewer', 'agente'])
export const rolProyectoInCanonico = canonico.enum("rol_proyecto", ['miembro'])
export const tipoCuentaInCanonico = canonico.enum("tipo_cuenta", ['bancaria', 'efectivo', 'fideicomiso', 'terceros'])
export const tipoMovimientoCapitalInCanonico = canonico.enum("tipo_movimiento_capital", ['aportacion', 'distribucion', 'retorno_capital'])
export const tipoMovimientoPrestamoInCanonico = canonico.enum("tipo_movimiento_prestamo", ['disposicion', 'amortizacion', 'interes'])
export const tipoPrestamoInCanonico = canonico.enum("tipo_prestamo", ['socio', 'bancario', 'puente', 'privado', 'otro'])
export const tipoProyectoInCanonico = canonico.enum("tipo_proyecto", ['residencial', 'oficinas', 'hotel', 'comercial', 'industrial', 'usos_mixtos'])
export const tipoUnidadInCanonico = canonico.enum("tipo_unidad", ['departamento', 'casa', 'local', 'oficina', 'bodega', 'cajon', 'lote'])
export const categoriaMedioInIngesta = ingesta.enum("categoria_medio", ['render', 'foto', 'plano', 'documento'])
export const estadoCorridaInIngesta = ingesta.enum("estado_corrida", ['pendiente', 'extrayendo', 'en_revision', 'promovida', 'rechazada', 'error'])
export const tipoDocumentoInIngesta = ingesta.enum("tipo_documento", ['excel', 'pdf_contrato', 'pdf_estado_cuenta', 'pdf_factura', 'pdf_licencia', 'imagen', 'otro', 'word'])


export const reglasRuteoInIngesta = ingesta.table("reglas_ruteo", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	organizacionId: uuid("organizacion_id").notNull(),
	perfilId: uuid("perfil_id").notNull(),
	hoja: text().notNull(),
	columna: text().notNull(),
	valorNorm: text("valor_norm").notNull(),
	destino: text().notNull(),
	nota: text(),
	creadoEn: timestamp("creado_en", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	foreignKey({
			columns: [table.organizacionId],
			foreignColumns: [organizacionesInCanonico.id],
			name: "reglas_ruteo_organizacion_id_fkey"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.perfilId],
			foreignColumns: [perfilesMapeoInIngesta.id],
			name: "reglas_ruteo_perfil_id_fkey"
		}).onDelete("cascade"),
	unique("reglas_ruteo_perfil_id_hoja_columna_valor_norm_key").on(table.perfilId, table.hoja, table.columna, table.valorNorm),
	pgPolicy("reglas_ruteo_lectura", { as: "permissive", for: "select", to: ["public"], using: sql`(organizacion_id = canonico.org_actual())` }),
	pgPolicy("reglas_ruteo_insercion", { as: "permissive", for: "insert", to: ["public"] }),
	pgPolicy("reglas_ruteo_actualizacion", { as: "permissive", for: "update", to: ["public"] }),
	pgPolicy("reglas_ruteo_borrado", { as: "permissive", for: "delete", to: ["public"] }),
]);

export const fachadasInCanonico = canonico.table("fachadas", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	organizacionId: uuid("organizacion_id").notNull(),
	proyectoId: uuid("proyecto_id").notNull(),
	geometria: jsonb().notNull(),
	version: integer().default(1).notNull(),
	fuenteRef: jsonb("fuente_ref"),
	creadoEn: timestamp("creado_en", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	actualizadoEn: timestamp("actualizado_en", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	foreignKey({
			columns: [table.organizacionId],
			foreignColumns: [organizacionesInCanonico.id],
			name: "fachadas_organizacion_id_fkey"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.proyectoId],
			foreignColumns: [proyectosInCanonico.id],
			name: "fachadas_proyecto_id_fkey"
		}).onDelete("cascade"),
	unique("fachadas_proyecto_uk").on(table.proyectoId),
	pgPolicy("fachadas_lectura", { as: "permissive", for: "select", to: ["public"], using: sql`((organizacion_id = canonico.org_actual()) AND (proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)))` }),
	pgPolicy("fachadas_insercion", { as: "permissive", for: "insert", to: ["public"] }),
	pgPolicy("fachadas_actualizacion", { as: "permissive", for: "update", to: ["public"] }),
	pgPolicy("fachadas_borrado", { as: "permissive", for: "delete", to: ["public"] }),
	check("fachadas_forma_minima", sql`(jsonb_typeof(geometria) = 'object'::text) AND (geometria ?& ARRAY['version'::text, 'niveles'::text, 'cuerpos'::text, 'unidades'::text]) AND (jsonb_typeof((geometria -> 'niveles'::text)) = 'array'::text) AND (jsonb_typeof((geometria -> 'cuerpos'::text)) = 'array'::text) AND (jsonb_typeof((geometria -> 'unidades'::text)) = 'object'::text) AND ((geometria -> 'version'::text) = to_jsonb(version))`),
	check("fachadas_version_valida", sql`version >= 1`),
]);

export const unidadesVentaInCanonico = canonico.table("unidades_venta", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	organizacionId: uuid("organizacion_id").notNull(),
	proyectoId: uuid("proyecto_id").notNull(),
	etiqueta: text().notNull(),
	clienteId: uuid("cliente_id"),
	precioLista: numeric("precio_lista", { precision: 18, scale:  6 }),
	estatus: estatusVentaInCanonico().default('disponible').notNull(),
	canal: canalVentaInCanonico(),
	fechaVenta: date("fecha_venta"),
	fechaEscritura: date("fecha_escritura"),
	notaLegal: text("nota_legal"),
	origen: text().default('manual').notNull(),
	documentoId: uuid("documento_id"),
	fuenteRef: jsonb("fuente_ref"),
	perfilId: uuid("perfil_id"),
	creadoEn: timestamp("creado_en", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	actualizadoEn: timestamp("actualizado_en", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	actualizadoPor: uuid("actualizado_por"),
	mosaicoX: numeric("mosaico_x", { precision: 5, scale:  2 }),
	mosaicoY: numeric("mosaico_y", { precision: 5, scale:  2 }),
	fachadaClave: text("fachada_clave"),
}, (table) => [
	uniqueIndex("unidades_venta_fachada_clave_uq").using("btree", table.proyectoId.asc().nullsLast().op("text_ops"), table.fachadaClave.asc().nullsLast().op("uuid_ops")).where(sql`(fachada_clave IS NOT NULL)`),
	foreignKey({
			columns: [table.actualizadoPor],
			foreignColumns: [usuariosInCanonico.id],
			name: "unidades_venta_actualizado_por_fkey"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.clienteId],
			foreignColumns: [tercerosInCanonico.id],
			name: "unidades_venta_cliente_id_fkey"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.documentoId],
			foreignColumns: [documentosInIngesta.id],
			name: "unidades_venta_documento_fk"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.organizacionId],
			foreignColumns: [organizacionesInCanonico.id],
			name: "unidades_venta_organizacion_id_fkey"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.perfilId],
			foreignColumns: [perfilesMapeoInIngesta.id],
			name: "unidades_venta_perfil_fk"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.proyectoId],
			foreignColumns: [proyectosInCanonico.id],
			name: "unidades_venta_proyecto_id_fkey"
		}).onDelete("cascade"),
	unique("unidades_venta_proyecto_id_etiqueta_key").on(table.proyectoId, table.etiqueta),
	pgPolicy("unidades_venta_lectura", { as: "permissive", for: "select", to: ["public"], using: sql`(proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles))` }),
	pgPolicy("unidades_venta_insercion", { as: "permissive", for: "insert", to: ["public"] }),
	pgPolicy("unidades_venta_actualizacion", { as: "permissive", for: "update", to: ["public"] }),
	pgPolicy("unidades_venta_borrado", { as: "permissive", for: "delete", to: ["public"] }),
	check("unidades_venta_fachada_clave_limpia", sql`(fachada_clave IS NULL) OR ((fachada_clave <> ''::text) AND (fachada_clave = btrim(fachada_clave)))`),
	check("unidades_venta_mosaico_posicion", sql`((mosaico_x IS NULL) = (mosaico_y IS NULL)) AND ((mosaico_x IS NULL) OR (((mosaico_x >= (0)::numeric) AND (mosaico_x <= (100)::numeric)) AND ((mosaico_y >= (0)::numeric) AND (mosaico_y <= (100)::numeric))))`),
	check("unidades_venta_origen_check", sql`origen = ANY (ARRAY['excel'::text, 'pdf'::text, 'manual'::text, 'reconstruido'::text, 'api'::text])`),
]);

export const organizacionesInCanonico = canonico.table("organizaciones", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	nombre: text().notNull(),
	slug: text().notNull(),
	rfc: text(),
	activo: boolean().default(true).notNull(),
	creadoEn: timestamp("creado_en", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	actualizadoEn: timestamp("actualizado_en", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	unique("organizaciones_slug_key").on(table.slug),
	pgPolicy("org_propia", { as: "permissive", for: "select", to: ["public"], using: sql`(id = canonico.org_actual())` }),
	pgPolicy("org_admin", { as: "permissive", for: "update", to: ["public"] }),
]);

export const proyectoAccesoInCanonico = canonico.table("proyecto_acceso", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	usuarioId: uuid("usuario_id").notNull(),
	proyectoId: uuid("proyecto_id").notNull(),
	rol: rolProyectoInCanonico().default('miembro').notNull(),
	creadoEn: timestamp("creado_en", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	index("proyecto_acceso_proyecto_id_idx").using("btree", table.proyectoId.asc().nullsLast().op("uuid_ops")),
	foreignKey({
			columns: [table.proyectoId],
			foreignColumns: [proyectosInCanonico.id],
			name: "proyecto_acceso_proyecto_fk"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.usuarioId],
			foreignColumns: [usuariosInCanonico.id],
			name: "proyecto_acceso_usuario_id_fkey"
		}).onDelete("cascade"),
	unique("proyecto_acceso_usuario_id_proyecto_id_key").on(table.usuarioId, table.proyectoId),
	pgPolicy("acceso_visible", { as: "permissive", for: "select", to: ["public"], using: sql`((usuario_id = auth.uid()) OR (EXISTS ( SELECT 1
   FROM canonico.usuarios u
  WHERE ((u.id = proyecto_acceso.usuario_id) AND (u.organizacion_id = canonico.org_actual()) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion]))))))` }),
	pgPolicy("acceso_insercion", { as: "permissive", for: "insert", to: ["public"] }),
	pgPolicy("acceso_actualizacion", { as: "permissive", for: "update", to: ["public"] }),
	pgPolicy("acceso_borrado", { as: "permissive", for: "delete", to: ["public"] }),
]);

export const usuariosInCanonico = canonico.table("usuarios", {
	id: uuid().primaryKey().notNull(),
	organizacionId: uuid("organizacion_id").notNull(),
	nombre: text().notNull(),
	email: text().notNull(),
	rol: rolOrganizacionInCanonico().default('viewer').notNull(),
	activo: boolean().default(true).notNull(),
	creadoEn: timestamp("creado_en", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	actualizadoEn: timestamp("actualizado_en", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	index("usuarios_organizacion_id_idx").using("btree", table.organizacionId.asc().nullsLast().op("uuid_ops")),
	foreignKey({
			columns: [table.id],
			foreignColumns: [users.id],
			name: "usuarios_id_fkey"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.organizacionId],
			foreignColumns: [organizacionesInCanonico.id],
			name: "usuarios_organizacion_id_fkey"
		}).onDelete("restrict"),
	pgPolicy("usuarios_mismo_tenant", { as: "permissive", for: "select", to: ["public"], using: sql`(organizacion_id = canonico.org_actual())` }),
	pgPolicy("usuarios_insercion", { as: "permissive", for: "insert", to: ["public"] }),
	pgPolicy("usuarios_actualizacion", { as: "permissive", for: "update", to: ["public"] }),
	pgPolicy("usuarios_borrado", { as: "permissive", for: "delete", to: ["public"] }),
]);

export const partidasInCanonico = canonico.table("partidas", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	organizacionId: uuid("organizacion_id").notNull(),
	padreId: uuid("padre_id"),
	codigo: text().notNull(),
	nombre: text().notNull(),
	naturaleza: naturalezaPartidaInCanonico().default('otro').notNull(),
	ambito: text().default('registro').notNull(),
	orden: integer().default(0).notNull(),
	activo: boolean().default(true).notNull(),
	creadoEn: timestamp("creado_en", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	actualizadoEn: timestamp("actualizado_en", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	uniqueIndex("partidas_nombre_norm_uk").using("btree", sql`organizacion_id`, sql`ambito`, sql`canonico.norm(nombre)`),
	index("partidas_organizacion_id_ambito_idx").using("btree", table.organizacionId.asc().nullsLast().op("uuid_ops"), table.ambito.asc().nullsLast().op("text_ops")),
	index("partidas_padre_id_idx").using("btree", table.padreId.asc().nullsLast().op("uuid_ops")),
	foreignKey({
			columns: [table.organizacionId],
			foreignColumns: [organizacionesInCanonico.id],
			name: "partidas_organizacion_id_fkey"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.padreId],
			foreignColumns: [table.id],
			name: "partidas_padre_id_fkey"
		}).onDelete("restrict"),
	unique("partidas_organizacion_id_ambito_codigo_key").on(table.organizacionId, table.codigo, table.ambito),
	pgPolicy("partidas_lectura", { as: "permissive", for: "select", to: ["public"], using: sql`(organizacion_id = canonico.org_actual())` }),
	pgPolicy("partidas_insercion", { as: "permissive", for: "insert", to: ["public"] }),
	pgPolicy("partidas_actualizacion", { as: "permissive", for: "update", to: ["public"] }),
	pgPolicy("partidas_borrado", { as: "permissive", for: "delete", to: ["public"] }),
	check("partidas_ambito_check", sql`ambito = ANY (ARRAY['registro'::text, 'fiscal'::text])`),
]);

export const cuentasInCanonico = canonico.table("cuentas", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	organizacionId: uuid("organizacion_id").notNull(),
	nombre: text().notNull(),
	tipo: tipoCuentaInCanonico().default('bancaria').notNull(),
	banco: text(),
	ultimosDigitos: text("ultimos_digitos"),
	moneda: char({ length: 3 }).default('MXN').notNull(),
	activo: boolean().default(true).notNull(),
	creadoEn: timestamp("creado_en", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	foreignKey({
			columns: [table.organizacionId],
			foreignColumns: [organizacionesInCanonico.id],
			name: "cuentas_organizacion_id_fkey"
		}).onDelete("cascade"),
	unique("cuentas_organizacion_id_nombre_key").on(table.organizacionId, table.nombre),
	pgPolicy("cuentas_lectura", { as: "permissive", for: "select", to: ["public"], using: sql`(organizacion_id = canonico.org_actual())` }),
	pgPolicy("cuentas_insercion", { as: "permissive", for: "insert", to: ["public"] }),
	pgPolicy("cuentas_actualizacion", { as: "permissive", for: "update", to: ["public"] }),
	pgPolicy("cuentas_borrado", { as: "permissive", for: "delete", to: ["public"] }),
]);

export const planPagosInCanonico = canonico.table("plan_pagos", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	organizacionId: uuid("organizacion_id").notNull(),
	proyectoId: uuid("proyecto_id").notNull(),
	unidadVentaId: uuid("unidad_venta_id").notNull(),
	clienteId: uuid("cliente_id"),
	concepto: conceptoCobroInCanonico().default('mensualidad').notNull(),
	numeroPago: integer("numero_pago"),
	monto: numeric({ precision: 18, scale:  2 }).notNull(),
	fechaProgramada: date("fecha_programada").notNull(),
	origen: text().default('manual').notNull(),
	documentoId: uuid("documento_id"),
	fuenteRef: jsonb("fuente_ref"),
	businessKey: text("business_key").notNull(),
	vigenteDesde: date("vigente_desde").default(sql`CURRENT_DATE`).notNull(),
	vigenteHasta: date("vigente_hasta"),
	conocidoDesde: timestamp("conocido_desde", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	conocidoHasta: timestamp("conocido_hasta", { withTimezone: true, mode: 'string' }),
	reemplazaA: uuid("reemplaza_a"),
	cerradoPor: uuid("cerrado_por"),
}, (table) => [
	index("plan_pagos_unidad_venta_id_fecha_programada_idx").using("btree", table.unidadVentaId.asc().nullsLast().op("date_ops"), table.fechaProgramada.asc().nullsLast().op("uuid_ops")),
	uniqueIndex("plan_pagos_vigente_uk").using("btree", table.proyectoId.asc().nullsLast().op("uuid_ops"), table.businessKey.asc().nullsLast().op("text_ops")).where(sql`((conocido_hasta IS NULL) AND (vigente_hasta IS NULL))`),
	foreignKey({
			columns: [table.clienteId],
			foreignColumns: [tercerosInCanonico.id],
			name: "plan_pagos_cliente_id_fkey"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.documentoId],
			foreignColumns: [documentosInIngesta.id],
			name: "plan_pagos_documento_id_fkey"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.organizacionId],
			foreignColumns: [organizacionesInCanonico.id],
			name: "plan_pagos_organizacion_id_fkey"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.proyectoId],
			foreignColumns: [proyectosInCanonico.id],
			name: "plan_pagos_proyecto_id_fkey"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.reemplazaA],
			foreignColumns: [table.id],
			name: "plan_pagos_reemplaza_a_fkey"
		}),
	foreignKey({
			columns: [table.unidadVentaId],
			foreignColumns: [unidadesVentaInCanonico.id],
			name: "plan_pagos_unidad_venta_id_fkey"
		}).onDelete("cascade"),
	pgPolicy("plan_pagos_lectura", { as: "permissive", for: "select", to: ["public"], using: sql`(proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles))` }),
	pgPolicy("plan_pagos_insercion", { as: "permissive", for: "insert", to: ["public"] }),
	pgPolicy("plan_pagos_actualizacion", { as: "permissive", for: "update", to: ["public"] }),
	pgPolicy("plan_pagos_borrado", { as: "permissive", for: "delete", to: ["public"] }),
]);

export const gastosInCanonico = canonico.table("gastos", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	organizacionId: uuid("organizacion_id").notNull(),
	proyectoId: uuid("proyecto_id").notNull(),
	partidaId: uuid("partida_id").notNull(),
	partidaFiscalId: uuid("partida_fiscal_id"),
	cuentaId: uuid("cuenta_id"),
	beneficiarioId: uuid("beneficiario_id"),
	concepto: text(),
	monto: numeric({ precision: 18, scale:  2 }).notNull(),
	fecha: date().notNull(),
	formaPago: text("forma_pago"),
	folio: text(),
	nota: text(),
	origen: text().default('manual').notNull(),
	documentoId: uuid("documento_id"),
	fuenteRef: jsonb("fuente_ref"),
	perfilId: uuid("perfil_id"),
	businessKey: text("business_key").notNull(),
	vigenteDesde: date("vigente_desde").default(sql`CURRENT_DATE`).notNull(),
	vigenteHasta: date("vigente_hasta"),
	conocidoDesde: timestamp("conocido_desde", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	conocidoHasta: timestamp("conocido_hasta", { withTimezone: true, mode: 'string' }),
	reemplazaA: uuid("reemplaza_a"),
	cerradoPor: uuid("cerrado_por"),
	creadoPor: uuid("creado_por"),
	contratoId: uuid("contrato_id"),
}, (table) => [
	index("gastos_contrato_idx").using("btree", table.contratoId.asc().nullsLast().op("uuid_ops"), table.proyectoId.asc().nullsLast().op("uuid_ops")).where(sql`(contrato_id IS NOT NULL)`),
	index("gastos_documento_id_idx").using("btree", table.documentoId.asc().nullsLast().op("uuid_ops")),
	index("gastos_partida_id_idx").using("btree", table.partidaId.asc().nullsLast().op("uuid_ops")),
	index("gastos_proyecto_id_fecha_idx").using("btree", table.proyectoId.asc().nullsLast().op("date_ops"), table.fecha.asc().nullsLast().op("date_ops")),
	uniqueIndex("gastos_vigente_uk").using("btree", table.proyectoId.asc().nullsLast().op("text_ops"), table.businessKey.asc().nullsLast().op("uuid_ops")).where(sql`((conocido_hasta IS NULL) AND (vigente_hasta IS NULL))`),
	foreignKey({
			columns: [table.beneficiarioId],
			foreignColumns: [tercerosInCanonico.id],
			name: "gastos_beneficiario_id_fkey"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.proyectoId, table.contratoId],
			foreignColumns: [contratosObraInCanonico.id, contratosObraInCanonico.proyectoId],
			name: "gastos_contrato_proyecto_fk"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.creadoPor],
			foreignColumns: [usuariosInCanonico.id],
			name: "gastos_creado_por_fkey"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.cuentaId],
			foreignColumns: [cuentasInCanonico.id],
			name: "gastos_cuenta_id_fkey"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.documentoId],
			foreignColumns: [documentosInIngesta.id],
			name: "gastos_documento_id_fkey"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.organizacionId],
			foreignColumns: [organizacionesInCanonico.id],
			name: "gastos_organizacion_id_fkey"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.partidaFiscalId],
			foreignColumns: [partidasInCanonico.id],
			name: "gastos_partida_fiscal_id_fkey"
		}).onDelete("restrict"),
	foreignKey({
			columns: [table.partidaId],
			foreignColumns: [partidasInCanonico.id],
			name: "gastos_partida_id_fkey"
		}).onDelete("restrict"),
	foreignKey({
			columns: [table.perfilId],
			foreignColumns: [perfilesMapeoInIngesta.id],
			name: "gastos_perfil_id_fkey"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.proyectoId],
			foreignColumns: [proyectosInCanonico.id],
			name: "gastos_proyecto_id_fkey"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.reemplazaA],
			foreignColumns: [table.id],
			name: "gastos_reemplaza_a_fkey"
		}),
	pgPolicy("gastos_lectura", { as: "permissive", for: "select", to: ["public"], using: sql`((proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)) AND canonico.puede_ver_costos(proyecto_id))` }),
	pgPolicy("gastos_insercion", { as: "permissive", for: "insert", to: ["public"] }),
	pgPolicy("gastos_actualizacion", { as: "permissive", for: "update", to: ["public"] }),
	pgPolicy("gastos_borrado", { as: "permissive", for: "delete", to: ["public"] }),
	check("gastos_forma_pago_check", sql`forma_pago = ANY (ARRAY['efectivo'::text, 'transferencia'::text, 'cheque'::text, 'tarjeta'::text, 'otro'::text])`),
	check("gastos_origen_check", sql`origen = ANY (ARRAY['excel'::text, 'pdf'::text, 'manual'::text, 'reconstruido'::text, 'api'::text])`),
]);

export const proyectosInCanonico = canonico.table("proyectos", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	organizacionId: uuid("organizacion_id").notNull(),
	nombre: text().notNull(),
	slug: text().notNull(),
	tipo: tipoProyectoInCanonico().default('residencial').notNull(),
	fase: faseCicloInCanonico().default('desarrollo').notNull(),
	ubicacion: text(),
	fechaInicio: date("fecha_inicio"),
	fechaCierre: date("fecha_cierre"),
	moneda: char({ length: 3 }).default('MXN').notNull(),
	creadoEn: timestamp("creado_en", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	actualizadoEn: timestamp("actualizado_en", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	tourVirtualUrl: text("tour_virtual_url"),
	portadaRuta: text("portada_ruta"),
	mosaicoRuta: text("mosaico_ruta"),
	estatusPipeline: estatusPipelineInCanonico("estatus_pipeline").default('activo').notNull(),
	motivoEstatus: text("motivo_estatus"),
	estatusCambiadoEn: timestamp("estatus_cambiado_en", { withTimezone: true, mode: 'string' }),
}, (table) => [
	foreignKey({
			columns: [table.organizacionId],
			foreignColumns: [organizacionesInCanonico.id],
			name: "proyectos_organizacion_id_fkey"
		}).onDelete("cascade"),
	unique("proyectos_organizacion_id_slug_key").on(table.organizacionId, table.slug),
	pgPolicy("proyectos_lectura", { as: "permissive", for: "select", to: ["public"], using: sql`(id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles))` }),
	pgPolicy("proyectos_insercion", { as: "permissive", for: "insert", to: ["public"] }),
	pgPolicy("proyectos_actualizacion", { as: "permissive", for: "update", to: ["public"] }),
	pgPolicy("proyectos_borrado", { as: "permissive", for: "delete", to: ["public"] }),
	check("proyectos_descartado_con_motivo", sql`(estatus_pipeline <> 'descartado'::canonico.estatus_pipeline) OR (NULLIF(btrim(motivo_estatus), ''::text) IS NOT NULL)`),
	check("proyectos_mosaico_ruta_propia", sql`(mosaico_ruta IS NULL) OR ((mosaico_ruta ~~ ((id)::text || '/mosaico/%'::text)) AND (mosaico_ruta ~ '^[0-9a-f-]{36}/mosaico/[0-9a-f-]{36}\.(jpg|png|webp)$'::text))`),
	check("proyectos_portada_ruta_propia", sql`(portada_ruta IS NULL) OR ((portada_ruta ~~ ((id)::text || '/portada/%'::text)) AND (portada_ruta ~ '^[0-9a-f-]{36}/portada/[0-9a-f-]{36}\.(jpg|png|webp)$'::text))`),
	check("proyectos_tour_virtual_url_https", sql`(tour_virtual_url IS NULL) OR (tour_virtual_url ~ '^https://[^[:space:]]+$'::text)`),
]);

export const unidadesInCanonico = canonico.table("unidades", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	organizacionId: uuid("organizacion_id").notNull(),
	proyectoId: uuid("proyecto_id").notNull(),
	etiqueta: text().notNull(),
	tipo: tipoUnidadInCanonico().default('departamento').notNull(),
	nivel: text(),
	m2Interior: numeric("m2_interior", { precision: 12, scale:  4 }),
	m2Exterior: numeric("m2_exterior", { precision: 12, scale:  4 }),
	m2Escriturado: numeric("m2_escriturado", { precision: 12, scale:  4 }),
	creadoEn: timestamp("creado_en", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	foreignKey({
			columns: [table.organizacionId],
			foreignColumns: [organizacionesInCanonico.id],
			name: "unidades_organizacion_id_fkey"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.proyectoId],
			foreignColumns: [proyectosInCanonico.id],
			name: "unidades_proyecto_id_fkey"
		}).onDelete("cascade"),
	unique("unidades_proyecto_id_etiqueta_key").on(table.proyectoId, table.etiqueta),
	pgPolicy("unidades_lectura", { as: "permissive", for: "select", to: ["public"], using: sql`(proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles))` }),
	pgPolicy("unidades_insercion", { as: "permissive", for: "insert", to: ["public"] }),
	pgPolicy("unidades_actualizacion", { as: "permissive", for: "update", to: ["public"] }),
	pgPolicy("unidades_borrado", { as: "permissive", for: "delete", to: ["public"] }),
]);

export const cuentaAliasInCanonico = canonico.table("cuenta_alias", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	organizacionId: uuid("organizacion_id").notNull(),
	cuentaId: uuid("cuenta_id").notNull(),
	alias: text().notNull(),
	aliasNorm: text("alias_norm").generatedAlwaysAs(sql`canonico.norm(alias)`),
	creadoEn: timestamp("creado_en", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	uniqueIndex("cuenta_alias_uk").using("btree", table.organizacionId.asc().nullsLast().op("text_ops"), table.aliasNorm.asc().nullsLast().op("text_ops")),
	foreignKey({
			columns: [table.cuentaId],
			foreignColumns: [cuentasInCanonico.id],
			name: "cuenta_alias_cuenta_id_fkey"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.organizacionId],
			foreignColumns: [organizacionesInCanonico.id],
			name: "cuenta_alias_organizacion_id_fkey"
		}).onDelete("cascade"),
	pgPolicy("cuenta_alias_lectura", { as: "permissive", for: "select", to: ["public"], using: sql`(organizacion_id = canonico.org_actual())` }),
	pgPolicy("cuenta_alias_insercion", { as: "permissive", for: "insert", to: ["public"] }),
	pgPolicy("cuenta_alias_actualizacion", { as: "permissive", for: "update", to: ["public"] }),
	pgPolicy("cuenta_alias_borrado", { as: "permissive", for: "delete", to: ["public"] }),
]);

export const tercerosInCanonico = canonico.table("terceros", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	organizacionId: uuid("organizacion_id").notNull(),
	nombre: text().notNull(),
	nombreNorm: text("nombre_norm").generatedAlwaysAs(sql`canonico.norm(nombre)`),
	esCliente: boolean("es_cliente").default(false).notNull(),
	esProveedor: boolean("es_proveedor").default(false).notNull(),
	esSocio: boolean("es_socio").default(false).notNull(),
	esBroker: boolean("es_broker").default(false).notNull(),
	rfc: text(),
	email: text(),
	telefono: text(),
	notas: text(),
	creadoEn: timestamp("creado_en", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	actualizadoEn: timestamp("actualizado_en", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	uniqueIndex("terceros_nombre_uk").using("btree", table.organizacionId.asc().nullsLast().op("text_ops"), table.nombreNorm.asc().nullsLast().op("text_ops")),
	index("terceros_trgm").using("gin", table.nombreNorm.asc().nullsLast().op("gin_trgm_ops")),
	foreignKey({
			columns: [table.organizacionId],
			foreignColumns: [organizacionesInCanonico.id],
			name: "terceros_organizacion_id_fkey"
		}).onDelete("cascade"),
	pgPolicy("terceros_insercion", { as: "permissive", for: "insert", to: ["public"], withCheck: sql`((organizacion_id = canonico.org_actual()) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion, 'editor'::canonico.rol_organizacion])))`  }),
	pgPolicy("terceros_actualizacion", { as: "permissive", for: "update", to: ["public"] }),
	pgPolicy("terceros_borrado", { as: "permissive", for: "delete", to: ["public"] }),
	pgPolicy("terceros_lectura", { as: "permissive", for: "select", to: ["public"] }),
]);

export const inversionistasInCanonico = canonico.table("inversionistas", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	organizacionId: uuid("organizacion_id").notNull(),
	proyectoId: uuid("proyecto_id").notNull(),
	terceroId: uuid("tercero_id").notNull(),
	capitalComprometido: numeric("capital_comprometido", { precision: 18, scale:  2 }).default('0').notNull(),
	participacionPct: numeric("participacion_pct", { precision: 9, scale:  6 }),
	hurdleAnualPct: numeric("hurdle_anual_pct", { precision: 9, scale:  6 }),
	fechaCompromiso: date("fecha_compromiso"),
	nota: text(),
	creadoEn: timestamp("creado_en", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	actualizadoEn: timestamp("actualizado_en", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	foreignKey({
			columns: [table.organizacionId],
			foreignColumns: [organizacionesInCanonico.id],
			name: "inversionistas_organizacion_id_fkey"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.proyectoId],
			foreignColumns: [proyectosInCanonico.id],
			name: "inversionistas_proyecto_id_fkey"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.terceroId],
			foreignColumns: [tercerosInCanonico.id],
			name: "inversionistas_tercero_id_fkey"
		}).onDelete("restrict"),
	unique("inversionistas_proyecto_id_tercero_id_key").on(table.proyectoId, table.terceroId),
	pgPolicy("inversionistas_lectura", { as: "permissive", for: "select", to: ["public"], using: sql`((proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)) AND canonico.puede_ver_costos(proyecto_id))` }),
	pgPolicy("inversionistas_insercion", { as: "permissive", for: "insert", to: ["public"] }),
	pgPolicy("inversionistas_actualizacion", { as: "permissive", for: "update", to: ["public"] }),
	pgPolicy("inversionistas_borrado", { as: "permissive", for: "delete", to: ["public"] }),
]);

export const comisionesInCanonico = canonico.table("comisiones", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	organizacionId: uuid("organizacion_id").notNull(),
	proyectoId: uuid("proyecto_id").notNull(),
	unidadVentaId: uuid("unidad_venta_id").notNull(),
	brokerId: uuid("broker_id"),
	baseCalculo: numeric("base_calculo", { precision: 18, scale:  6 }).notNull(),
	porcentaje: numeric({ precision: 6, scale:  4 }),
	monto: numeric({ precision: 18, scale:  2 }).notNull(),
	pagada: boolean().default(false).notNull(),
	fechaPago: date("fecha_pago"),
	gastoId: uuid("gasto_id"),
	origen: text().default('manual').notNull(),
	documentoId: uuid("documento_id"),
	fuenteRef: jsonb("fuente_ref"),
	businessKey: text("business_key").notNull(),
	nota: text(),
	creadoEn: timestamp("creado_en", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	foreignKey({
			columns: [table.brokerId],
			foreignColumns: [tercerosInCanonico.id],
			name: "comisiones_broker_id_fkey"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.documentoId],
			foreignColumns: [documentosInIngesta.id],
			name: "comisiones_documento_id_fkey"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.gastoId],
			foreignColumns: [gastosInCanonico.id],
			name: "comisiones_gasto_id_fkey"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.organizacionId],
			foreignColumns: [organizacionesInCanonico.id],
			name: "comisiones_organizacion_id_fkey"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.proyectoId],
			foreignColumns: [proyectosInCanonico.id],
			name: "comisiones_proyecto_id_fkey"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.unidadVentaId],
			foreignColumns: [unidadesVentaInCanonico.id],
			name: "comisiones_unidad_venta_id_fkey"
		}).onDelete("cascade"),
	unique("comisiones_proyecto_id_business_key_key").on(table.proyectoId, table.businessKey),
	pgPolicy("comisiones_lectura", { as: "permissive", for: "select", to: ["public"], using: sql`((proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)) AND canonico.puede_ver_costos(proyecto_id))` }),
	pgPolicy("comisiones_insercion", { as: "permissive", for: "insert", to: ["public"] }),
	pgPolicy("comisiones_actualizacion", { as: "permissive", for: "update", to: ["public"] }),
	pgPolicy("comisiones_borrado", { as: "permissive", for: "delete", to: ["public"] }),
	check("comisiones_origen_check", sql`origen = ANY (ARRAY['excel'::text, 'pdf'::text, 'manual'::text, 'reconstruido'::text, 'api'::text])`),
]);

export const traspasosInternosInCanonico = canonico.table("traspasos_internos", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	organizacionId: uuid("organizacion_id").notNull(),
	proyectoId: uuid("proyecto_id").notNull(),
	cuentaOrigenId: uuid("cuenta_origen_id"),
	cuentaDestinoId: uuid("cuenta_destino_id"),
	monto: numeric({ precision: 18, scale:  2 }).notNull(),
	fecha: date().notNull(),
	concepto: text(),
	beneficiarioId: uuid("beneficiario_id"),
	nota: text(),
	origen: text().default('manual').notNull(),
	documentoId: uuid("documento_id"),
	fuenteRef: jsonb("fuente_ref"),
	perfilId: uuid("perfil_id"),
	businessKey: text("business_key").notNull(),
	creadoEn: timestamp("creado_en", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	foreignKey({
			columns: [table.beneficiarioId],
			foreignColumns: [tercerosInCanonico.id],
			name: "traspasos_internos_beneficiario_id_fkey"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.cuentaDestinoId],
			foreignColumns: [cuentasInCanonico.id],
			name: "traspasos_internos_cuenta_destino_id_fkey"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.cuentaOrigenId],
			foreignColumns: [cuentasInCanonico.id],
			name: "traspasos_internos_cuenta_origen_id_fkey"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.documentoId],
			foreignColumns: [documentosInIngesta.id],
			name: "traspasos_internos_documento_id_fkey"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.organizacionId],
			foreignColumns: [organizacionesInCanonico.id],
			name: "traspasos_internos_organizacion_id_fkey"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.perfilId],
			foreignColumns: [perfilesMapeoInIngesta.id],
			name: "traspasos_internos_perfil_id_fkey"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.proyectoId],
			foreignColumns: [proyectosInCanonico.id],
			name: "traspasos_internos_proyecto_id_fkey"
		}).onDelete("cascade"),
	unique("traspasos_internos_proyecto_id_business_key_key").on(table.proyectoId, table.businessKey),
	pgPolicy("traspasos_internos_lectura", { as: "permissive", for: "select", to: ["public"], using: sql`((proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)) AND canonico.puede_ver_costos(proyecto_id))` }),
	pgPolicy("traspasos_internos_insercion", { as: "permissive", for: "insert", to: ["public"] }),
	pgPolicy("traspasos_internos_actualizacion", { as: "permissive", for: "update", to: ["public"] }),
	pgPolicy("traspasos_internos_borrado", { as: "permissive", for: "delete", to: ["public"] }),
	check("traspasos_internos_origen_check", sql`origen = ANY (ARRAY['excel'::text, 'pdf'::text, 'manual'::text, 'reconstruido'::text, 'api'::text])`),
]);

export const supuestosProyectoInCanonico = canonico.table("supuestos_proyecto", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	organizacionId: uuid("organizacion_id").notNull(),
	proyectoId: uuid("proyecto_id").notNull(),
	clave: text().notNull(),
	valor: numeric({ precision: 18, scale:  6 }).notNull(),
	unidad: text(),
	nota: text(),
	vigenteDesde: date("vigente_desde").default(sql`CURRENT_DATE`).notNull(),
	vigenteHasta: date("vigente_hasta"),
	conocidoDesde: timestamp("conocido_desde", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	conocidoHasta: timestamp("conocido_hasta", { withTimezone: true, mode: 'string' }),
	reemplazaA: uuid("reemplaza_a"),
	cerradoPor: uuid("cerrado_por"),
}, (table) => [
	uniqueIndex("supuestos_vigente_uk").using("btree", table.proyectoId.asc().nullsLast().op("text_ops"), table.clave.asc().nullsLast().op("text_ops")).where(sql`((conocido_hasta IS NULL) AND (vigente_hasta IS NULL))`),
	foreignKey({
			columns: [table.organizacionId],
			foreignColumns: [organizacionesInCanonico.id],
			name: "supuestos_proyecto_organizacion_id_fkey"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.proyectoId],
			foreignColumns: [proyectosInCanonico.id],
			name: "supuestos_proyecto_proyecto_id_fkey"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.reemplazaA],
			foreignColumns: [table.id],
			name: "supuestos_proyecto_reemplaza_a_fkey"
		}),
	pgPolicy("supuestos_proyecto_lectura", { as: "permissive", for: "select", to: ["public"], using: sql`(proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles))` }),
	pgPolicy("supuestos_proyecto_insercion", { as: "permissive", for: "insert", to: ["public"] }),
	pgPolicy("supuestos_proyecto_actualizacion", { as: "permissive", for: "update", to: ["public"] }),
	pgPolicy("supuestos_proyecto_borrado", { as: "permissive", for: "delete", to: ["public"] }),
]);

export const pagosRecibidosInCanonico = canonico.table("pagos_recibidos", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	organizacionId: uuid("organizacion_id").notNull(),
	proyectoId: uuid("proyecto_id").notNull(),
	unidadVentaId: uuid("unidad_venta_id"),
	clienteId: uuid("cliente_id"),
	planPagoId: uuid("plan_pago_id"),
	concepto: conceptoCobroInCanonico().default('mensualidad').notNull(),
	monto: numeric({ precision: 18, scale:  2 }).notNull(),
	fechaRecibido: date("fecha_recibido").notNull(),
	formaPago: text("forma_pago"),
	cuentaId: uuid("cuenta_id"),
	canal: canalVentaInCanonico(),
	cancelado: boolean().default(false).notNull(),
	nota: text(),
	origen: text().default('manual').notNull(),
	documentoId: uuid("documento_id"),
	fuenteRef: jsonb("fuente_ref"),
	perfilId: uuid("perfil_id"),
	businessKey: text("business_key").notNull(),
	creadoEn: timestamp("creado_en", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	creadoPor: uuid("creado_por"),
}, (table) => [
	index("pagos_recibidos_proyecto_id_fecha_recibido_idx").using("btree", table.proyectoId.asc().nullsLast().op("date_ops"), table.fechaRecibido.asc().nullsLast().op("uuid_ops")),
	uniqueIndex("pagos_recibidos_uk").using("btree", table.proyectoId.asc().nullsLast().op("uuid_ops"), table.businessKey.asc().nullsLast().op("uuid_ops")),
	index("pagos_recibidos_unidad_venta_id_fecha_recibido_idx").using("btree", table.unidadVentaId.asc().nullsLast().op("date_ops"), table.fechaRecibido.asc().nullsLast().op("date_ops")),
	foreignKey({
			columns: [table.clienteId],
			foreignColumns: [tercerosInCanonico.id],
			name: "pagos_recibidos_cliente_id_fkey"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.creadoPor],
			foreignColumns: [usuariosInCanonico.id],
			name: "pagos_recibidos_creado_por_fkey"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.cuentaId],
			foreignColumns: [cuentasInCanonico.id],
			name: "pagos_recibidos_cuenta_id_fkey"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.documentoId],
			foreignColumns: [documentosInIngesta.id],
			name: "pagos_recibidos_documento_id_fkey"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.organizacionId],
			foreignColumns: [organizacionesInCanonico.id],
			name: "pagos_recibidos_organizacion_id_fkey"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.perfilId],
			foreignColumns: [perfilesMapeoInIngesta.id],
			name: "pagos_recibidos_perfil_id_fkey"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.planPagoId],
			foreignColumns: [planPagosInCanonico.id],
			name: "pagos_recibidos_plan_pago_id_fkey"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.proyectoId],
			foreignColumns: [proyectosInCanonico.id],
			name: "pagos_recibidos_proyecto_id_fkey"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.unidadVentaId],
			foreignColumns: [unidadesVentaInCanonico.id],
			name: "pagos_recibidos_unidad_venta_id_fkey"
		}).onDelete("set null"),
	pgPolicy("pagos_recibidos_lectura", { as: "permissive", for: "select", to: ["public"], using: sql`(proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles))` }),
	pgPolicy("pagos_recibidos_insercion", { as: "permissive", for: "insert", to: ["public"] }),
	pgPolicy("pagos_recibidos_actualizacion", { as: "permissive", for: "update", to: ["public"] }),
	pgPolicy("pagos_recibidos_borrado", { as: "permissive", for: "delete", to: ["public"] }),
	check("pagos_recibidos_forma_pago_check", sql`forma_pago = ANY (ARRAY['efectivo'::text, 'transferencia'::text, 'cheque'::text, 'tarjeta'::text, 'otro'::text, 'especie'::text, 'permuta'::text])`),
	check("pagos_recibidos_origen_check", sql`origen = ANY (ARRAY['excel'::text, 'pdf'::text, 'manual'::text, 'reconstruido'::text, 'api'::text])`),
]);

export const renglonesInIngesta = ingesta.table("renglones", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	organizacionId: uuid("organizacion_id").notNull(),
	corridaId: uuid("corrida_id").notNull(),
	hoja: text(),
	fila: integer(),
	crudo: jsonb().notNull(),
	propuesta: jsonb().notNull(),
	destino: text().notNull(),
	businessKey: text("business_key"),
	confianza: numeric({ precision: 4, scale:  3 }),
	estado: text().default('propuesto').notNull(),
	motivoDuda: text("motivo_duda"),
	revisadoPor: uuid("revisado_por"),
	revisadoEn: timestamp("revisado_en", { withTimezone: true, mode: 'string' }),
	creadoEn: timestamp("creado_en", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	proyectoId: uuid("proyecto_id").notNull(),
}, (table) => [
	index("renglones_corrida_id_estado_idx").using("btree", table.corridaId.asc().nullsLast().op("text_ops"), table.estado.asc().nullsLast().op("text_ops")),
	index("renglones_corrida_proyecto_idx").using("btree", table.corridaId.asc().nullsLast().op("uuid_ops"), table.proyectoId.asc().nullsLast().op("uuid_ops")),
	index("renglones_organizacion_id_business_key_idx").using("btree", table.organizacionId.asc().nullsLast().op("text_ops"), table.businessKey.asc().nullsLast().op("uuid_ops")),
	foreignKey({
			columns: [table.corridaId, table.proyectoId],
			foreignColumns: [corridasInIngesta.id, corridasInIngesta.proyectoId],
			name: "renglones_corrida_proyecto_fk"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.organizacionId],
			foreignColumns: [organizacionesInCanonico.id],
			name: "renglones_organizacion_id_fkey"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.revisadoPor],
			foreignColumns: [usuariosInCanonico.id],
			name: "renglones_revisado_por_fkey"
		}).onDelete("set null"),
	pgPolicy("renglones_lectura", { as: "permissive", for: "select", to: ["public"], using: sql`((organizacion_id = canonico.org_actual()) AND (corrida_id IN ( SELECT c.id
   FROM ingesta.corridas c
  WHERE (c.proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)))))` }),
	pgPolicy("renglones_insercion", { as: "permissive", for: "insert", to: ["public"] }),
	pgPolicy("renglones_actualizacion", { as: "permissive", for: "update", to: ["public"] }),
	pgPolicy("renglones_borrado", { as: "permissive", for: "delete", to: ["public"] }),
	check("renglones_confianza_check", sql`(confianza >= (0)::numeric) AND (confianza <= (1)::numeric)`),
	check("renglones_estado_check", sql`estado = ANY (ARRAY['propuesto'::text, 'aprobado'::text, 'corregido'::text, 'descartado'::text, 'promovido'::text])`),
]);

export const documentosInIngesta = ingesta.table("documentos", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	organizacionId: uuid("organizacion_id").notNull(),
	proyectoId: uuid("proyecto_id").notNull(),
	tipo: tipoDocumentoInIngesta().notNull(),
	nombreArchivo: text("nombre_archivo").notNull(),
	rutaStorage: text("ruta_storage"),
	hashSha256: text("hash_sha256"),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	bytes: bigint({ mode: "number" }),
	subidoPor: uuid("subido_por"),
	subidoEn: timestamp("subido_en", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	metadata: jsonb().default({}).notNull(),
	unidadVentaId: uuid("unidad_venta_id"),
	categoria: categoriaMedioInIngesta(),
	modulo: text(),
}, (table) => [
	uniqueIndex("documentos_hash_uk").using("btree", table.organizacionId.asc().nullsLast().op("text_ops"), table.hashSha256.asc().nullsLast().op("text_ops")).where(sql`(hash_sha256 IS NOT NULL)`),
	index("documentos_unidad_venta_idx").using("btree", table.unidadVentaId.asc().nullsLast().op("uuid_ops")).where(sql`(unidad_venta_id IS NOT NULL)`),
	foreignKey({
			columns: [table.organizacionId],
			foreignColumns: [organizacionesInCanonico.id],
			name: "documentos_organizacion_id_fkey"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.proyectoId],
			foreignColumns: [proyectosInCanonico.id],
			name: "documentos_proyecto_id_fkey"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.subidoPor],
			foreignColumns: [usuariosInCanonico.id],
			name: "documentos_subido_por_fkey"
		}).onDelete("set null"),
	pgPolicy("documentos_lectura", { as: "permissive", for: "select", to: ["public"], using: sql`((organizacion_id = canonico.org_actual()) AND (proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)))` }),
	pgPolicy("documentos_insercion", { as: "permissive", for: "insert", to: ["public"] }),
	pgPolicy("documentos_actualizacion", { as: "permissive", for: "update", to: ["public"] }),
	pgPolicy("documentos_borrado", { as: "permissive", for: "delete", to: ["public"] }),
	check("documentos_expediente_completo", sql`((unidad_venta_id IS NULL) AND (categoria IS NULL)) OR ((unidad_venta_id IS NOT NULL) AND (categoria IS NOT NULL))`),
	check("documentos_modulo_check", sql`modulo = ANY (ARRAY['gastos'::text, 'cobranza'::text, 'inventario'::text, 'presupuesto'::text, 'obra'::text, 'licencias'::text, 'terreno'::text, 'contratos'::text, 'capital'::text])`),
]);

export const perfilesMapeoInIngesta = ingesta.table("perfiles_mapeo", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	organizacionId: uuid("organizacion_id").notNull(),
	nombre: text().notNull(),
	tipoFuente: tipoDocumentoInIngesta("tipo_fuente").notNull(),
	firmaLayout: text("firma_layout"),
	version: integer().default(1).notNull(),
	definicion: jsonb().notNull(),
	aprobadoPor: uuid("aprobado_por"),
	aprobadoEn: timestamp("aprobado_en", { withTimezone: true, mode: 'string' }),
	activo: boolean().default(true).notNull(),
	creadoEn: timestamp("creado_en", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	index("perfiles_mapeo_organizacion_id_firma_layout_idx").using("btree", table.organizacionId.asc().nullsLast().op("text_ops"), table.firmaLayout.asc().nullsLast().op("uuid_ops")).where(sql`activo`),
	foreignKey({
			columns: [table.aprobadoPor],
			foreignColumns: [usuariosInCanonico.id],
			name: "perfiles_mapeo_aprobado_por_fkey"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.organizacionId],
			foreignColumns: [organizacionesInCanonico.id],
			name: "perfiles_mapeo_organizacion_id_fkey"
		}).onDelete("cascade"),
	unique("perfiles_mapeo_organizacion_id_nombre_version_key").on(table.organizacionId, table.nombre, table.version),
	pgPolicy("perfiles_mapeo_lectura", { as: "permissive", for: "select", to: ["public"], using: sql`(organizacion_id = canonico.org_actual())` }),
	pgPolicy("perfiles_mapeo_insercion", { as: "permissive", for: "insert", to: ["public"] }),
	pgPolicy("perfiles_mapeo_actualizacion", { as: "permissive", for: "update", to: ["public"] }),
	pgPolicy("perfiles_mapeo_borrado", { as: "permissive", for: "delete", to: ["public"] }),
]);

export const avanceObraInCanonico = canonico.table("avance_obra", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	organizacionId: uuid("organizacion_id").notNull(),
	proyectoId: uuid("proyecto_id").notNull(),
	concepto: text().notNull(),
	nivel: text(),
	porcentaje: numeric({ precision: 5, scale:  2 }).notNull(),
	fechaCorte: date("fecha_corte").notNull(),
	gastoId: uuid("gasto_id"),
	nota: text(),
	creadoEn: timestamp("creado_en", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	index("avance_obra_proyecto_id_fecha_corte_idx").using("btree", table.proyectoId.asc().nullsLast().op("date_ops"), table.fechaCorte.asc().nullsLast().op("date_ops")),
	foreignKey({
			columns: [table.gastoId],
			foreignColumns: [gastosInCanonico.id],
			name: "avance_obra_gasto_fk"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.organizacionId],
			foreignColumns: [organizacionesInCanonico.id],
			name: "avance_obra_organizacion_id_fkey"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.proyectoId],
			foreignColumns: [proyectosInCanonico.id],
			name: "avance_obra_proyecto_id_fkey"
		}).onDelete("cascade"),
	pgPolicy("avance_obra_lectura", { as: "permissive", for: "select", to: ["public"], using: sql`(proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles))` }),
	pgPolicy("avance_obra_insercion", { as: "permissive", for: "insert", to: ["public"] }),
	pgPolicy("avance_obra_actualizacion", { as: "permissive", for: "update", to: ["public"] }),
	pgPolicy("avance_obra_borrado", { as: "permissive", for: "delete", to: ["public"] }),
	check("avance_obra_porcentaje_check", sql`(porcentaje >= (0)::numeric) AND (porcentaje <= (100)::numeric)`),
]);

export const proformaParametricoInCanonico = canonico.table("proforma_parametrico", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	organizacionId: uuid("organizacion_id").notNull(),
	proyectoId: uuid("proyecto_id").notNull(),
	documentoId: uuid("documento_id"),
	ingresosTotales: numeric("ingresos_totales", { precision: 18, scale:  2 }).notNull(),
	comisionesVenta: numeric("comisiones_venta", { precision: 18, scale:  2 }).notNull(),
	costoTerreno: numeric("costo_terreno", { precision: 18, scale:  2 }).notNull(),
	costoDirectoObra: numeric("costo_directo_obra", { precision: 18, scale:  2 }).notNull(),
	costosIndirectos: numeric("costos_indirectos", { precision: 18, scale:  2 }).notNull(),
	costosFinancieros: numeric("costos_financieros", { precision: 18, scale:  2 }).notNull(),
	utilidadNeta: numeric("utilidad_neta", { precision: 18, scale:  2 }).notNull(),
	margenPct: numeric("margen_pct", { precision: 7, scale:  4 }).notNull(),
	costoObraM2: numeric("costo_obra_m2", { precision: 12, scale:  2 }),
	precioM2Promedio: numeric("precio_m2_promedio", { precision: 12, scale:  2 }),
	tirProyecto: numeric("tir_proyecto", { precision: 7, scale:  4 }),
	tirObjetivo: numeric("tir_objetivo", { precision: 7, scale:  4 }),
	moic: numeric({ precision: 7, scale:  4 }),
	developmentBudget: jsonb("development_budget").default({}).notNull(),
	notaMetodologia: text("nota_metodologia"),
	creadoEn: timestamp("creado_en", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	creadoPor: uuid("creado_por"),
}, (table) => [
	foreignKey({
			columns: [table.creadoPor],
			foreignColumns: [usuariosInCanonico.id],
			name: "proforma_parametrico_creado_por_fkey"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.documentoId],
			foreignColumns: [documentosInIngesta.id],
			name: "proforma_parametrico_documento_id_fkey"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.organizacionId],
			foreignColumns: [organizacionesInCanonico.id],
			name: "proforma_parametrico_organizacion_id_fkey"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.proyectoId],
			foreignColumns: [proyectosInCanonico.id],
			name: "proforma_parametrico_proyecto_id_fkey"
		}).onDelete("cascade"),
	unique("proforma_parametrico_proyecto_uk").on(table.proyectoId),
	pgPolicy("proforma_parametrico_lectura", { as: "permissive", for: "select", to: ["public"], using: sql`((proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)) AND canonico.puede_ver_costos(proyecto_id))` }),
	pgPolicy("proforma_parametrico_insercion", { as: "permissive", for: "insert", to: ["public"] }),
	pgPolicy("proforma_parametrico_actualizacion", { as: "permissive", for: "update", to: ["public"] }),
	pgPolicy("proforma_parametrico_borrado", { as: "permissive", for: "delete", to: ["public"] }),
]);

export const tercerosCuentasBancariasInCanonico = canonico.table("terceros_cuentas_bancarias", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	organizacionId: uuid("organizacion_id").notNull(),
	terceroId: uuid("tercero_id").notNull(),
	banco: text().notNull(),
	titular: text(),
	clabe: text(),
	numeroCuenta: text("numero_cuenta"),
	alias: text(),
	activa: boolean().default(true).notNull(),
	nota: text(),
	creadoPor: uuid("creado_por"),
	creadoEn: timestamp("creado_en", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	actualizadoEn: timestamp("actualizado_en", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	index("terceros_cuentas_bancarias_organizacion_id_tercero_id_idx").using("btree", table.organizacionId.asc().nullsLast().op("uuid_ops"), table.terceroId.asc().nullsLast().op("uuid_ops")),
	foreignKey({
			columns: [table.creadoPor],
			foreignColumns: [usuariosInCanonico.id],
			name: "terceros_cuentas_bancarias_creado_por_fkey"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.organizacionId],
			foreignColumns: [organizacionesInCanonico.id],
			name: "terceros_cuentas_bancarias_organizacion_id_fkey"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.terceroId],
			foreignColumns: [tercerosInCanonico.id],
			name: "terceros_cuentas_bancarias_tercero_id_fkey"
		}).onDelete("cascade"),
	pgPolicy("terceros_cuentas_bancarias_lectura", { as: "permissive", for: "select", to: ["public"], using: sql`((organizacion_id = canonico.org_actual()) AND (canonico.rol_actual() = ANY (ARRAY['owner'::canonico.rol_organizacion, 'admin'::canonico.rol_organizacion])))` }),
	pgPolicy("terceros_cuentas_bancarias_escritura", { as: "permissive", for: "all", to: ["public"] }),
]);

export const telegramVinculacionesInCanonico = canonico.table("telegram_vinculaciones", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	usuarioId: uuid("usuario_id").notNull(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	chatId: bigint("chat_id", { mode: "number" }),
	proyectoActivoId: uuid("proyecto_activo_id"),
	token: text(),
	tokenExpiraEn: timestamp("token_expira_en", { withTimezone: true, mode: 'string' }),
	vinculadoEn: timestamp("vinculado_en", { withTimezone: true, mode: 'string' }),
	creadoEn: timestamp("creado_en", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	index("telegram_vinculaciones_proyecto_activo_id_idx").using("btree", table.proyectoActivoId.asc().nullsLast().op("uuid_ops")),
	foreignKey({
			columns: [table.proyectoActivoId],
			foreignColumns: [proyectosInCanonico.id],
			name: "telegram_vinculaciones_proyecto_activo_id_fkey"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.usuarioId],
			foreignColumns: [usuariosInCanonico.id],
			name: "telegram_vinculaciones_usuario_id_fkey"
		}).onDelete("cascade"),
	unique("telegram_vinculaciones_usuario_id_key").on(table.usuarioId),
	unique("telegram_vinculaciones_chat_id_key").on(table.chatId),
	unique("telegram_vinculaciones_token_key").on(table.token),
	pgPolicy("telegram_vinculaciones_propia", { as: "permissive", for: "all", to: ["public"], using: sql`(usuario_id = auth.uid())`, withCheck: sql`(usuario_id = auth.uid())`  }),
]);

export const telegramConsultasInCanonico = canonico.table("telegram_consultas", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	vinculacionId: uuid("vinculacion_id").notNull(),
	proyectoId: uuid("proyecto_id").notNull(),
	herramientas: text().array().default([""]).notNull(),
	pregunta: text().notNull(),
	creadoEn: timestamp("creado_en", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	index("telegram_consultas_proyecto_id_idx").using("btree", table.proyectoId.asc().nullsLast().op("uuid_ops")),
	index("telegram_consultas_vinculacion_id_creado_en_idx").using("btree", table.vinculacionId.asc().nullsLast().op("timestamptz_ops"), table.creadoEn.desc().nullsFirst().op("timestamptz_ops")),
	foreignKey({
			columns: [table.proyectoId],
			foreignColumns: [proyectosInCanonico.id],
			name: "telegram_consultas_proyecto_id_fkey"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.vinculacionId],
			foreignColumns: [telegramVinculacionesInCanonico.id],
			name: "telegram_consultas_vinculacion_id_fkey"
		}).onDelete("cascade"),
	pgPolicy("telegram_consultas_propia", { as: "permissive", for: "select", to: ["public"], using: sql`(EXISTS ( SELECT 1
   FROM canonico.telegram_vinculaciones v
  WHERE ((v.id = telegram_consultas.vinculacion_id) AND (v.usuario_id = auth.uid()))))` }),
]);

export const documentoTextoInIngesta = ingesta.table("documento_texto", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	organizacionId: uuid("organizacion_id").notNull(),
	proyectoId: uuid("proyecto_id").notNull(),
	documentoId: uuid("documento_id").notNull(),
	pagina: integer().notNull(),
	texto: text().notNull(),
	metodo: text().notNull(),
	creadoEn: timestamp("creado_en", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	foreignKey({
			columns: [table.documentoId],
			foreignColumns: [documentosInIngesta.id],
			name: "documento_texto_documento_id_fkey"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.organizacionId],
			foreignColumns: [organizacionesInCanonico.id],
			name: "documento_texto_organizacion_id_fkey"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.proyectoId],
			foreignColumns: [proyectosInCanonico.id],
			name: "documento_texto_proyecto_id_fkey"
		}).onDelete("cascade"),
	unique("documento_texto_pagina_uk").on(table.documentoId, table.pagina),
	pgPolicy("documento_texto_lectura", { as: "permissive", for: "select", to: ["public"], using: sql`((organizacion_id = canonico.org_actual()) AND (proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)))` }),
	pgPolicy("documento_texto_insercion", { as: "permissive", for: "insert", to: ["public"] }),
	pgPolicy("documento_texto_actualizacion", { as: "permissive", for: "update", to: ["public"] }),
	pgPolicy("documento_texto_borrado", { as: "permissive", for: "delete", to: ["public"] }),
	check("documento_texto_metodo_check", sql`metodo = ANY (ARRAY['ocr_modelo'::text, 'capa_texto'::text, 'docx'::text, 'hoja'::text, 'texto'::text])`),
	check("documento_texto_pagina_check", sql`pagina >= 1`),
]);

export const asistenteInstruccionesInCanonico = canonico.table("asistente_instrucciones", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	organizacionId: uuid("organizacion_id").notNull(),
	texto: text().notNull(),
	creadoPor: uuid("creado_por"),
	creadoEn: timestamp("creado_en", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	index("asistente_instrucciones_organizacion_id_creado_en_idx").using("btree", table.organizacionId.asc().nullsLast().op("timestamptz_ops"), table.creadoEn.desc().nullsFirst().op("timestamptz_ops")),
	foreignKey({
			columns: [table.creadoPor],
			foreignColumns: [usuariosInCanonico.id],
			name: "asistente_instrucciones_creado_por_fkey"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.organizacionId],
			foreignColumns: [organizacionesInCanonico.id],
			name: "asistente_instrucciones_organizacion_id_fkey"
		}).onDelete("cascade"),
	pgPolicy("asistente_instrucciones_lectura", { as: "permissive", for: "select", to: ["public"], using: sql`(organizacion_id = canonico.org_actual())` }),
	pgPolicy("asistente_instrucciones_insercion", { as: "permissive", for: "insert", to: ["public"] }),
]);

export const presupuestoInCanonico = canonico.table("presupuesto", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	organizacionId: uuid("organizacion_id").notNull(),
	proyectoId: uuid("proyecto_id").notNull(),
	partidaId: uuid("partida_id").notNull(),
	etiquetaVersion: text("etiqueta_version").default('baseline').notNull(),
	monto: numeric({ precision: 18, scale:  2 }).notNull(),
	nota: text(),
	origen: text().default('manual').notNull(),
	documentoId: uuid("documento_id"),
	fuenteRef: jsonb("fuente_ref"),
	businessKey: text("business_key").notNull(),
	vigenteDesde: date("vigente_desde").default(sql`CURRENT_DATE`).notNull(),
	vigenteHasta: date("vigente_hasta"),
	conocidoDesde: timestamp("conocido_desde", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	conocidoHasta: timestamp("conocido_hasta", { withTimezone: true, mode: 'string' }),
	reemplazaA: uuid("reemplaza_a"),
	cerradoPor: uuid("cerrado_por"),
}, (table) => [
	uniqueIndex("presupuesto_vigente_uk").using("btree", table.proyectoId.asc().nullsLast().op("text_ops"), table.businessKey.asc().nullsLast().op("text_ops")).where(sql`((conocido_hasta IS NULL) AND (vigente_hasta IS NULL))`),
	foreignKey({
			columns: [table.documentoId],
			foreignColumns: [documentosInIngesta.id],
			name: "presupuesto_documento_id_fkey"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.organizacionId],
			foreignColumns: [organizacionesInCanonico.id],
			name: "presupuesto_organizacion_id_fkey"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.partidaId],
			foreignColumns: [partidasInCanonico.id],
			name: "presupuesto_partida_id_fkey"
		}).onDelete("restrict"),
	foreignKey({
			columns: [table.proyectoId],
			foreignColumns: [proyectosInCanonico.id],
			name: "presupuesto_proyecto_id_fkey"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.reemplazaA],
			foreignColumns: [table.id],
			name: "presupuesto_reemplaza_a_fkey"
		}),
	pgPolicy("presupuesto_lectura", { as: "permissive", for: "select", to: ["public"], using: sql`((proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)) AND canonico.puede_ver_costos(proyecto_id))` }),
	pgPolicy("presupuesto_insercion", { as: "permissive", for: "insert", to: ["public"] }),
	pgPolicy("presupuesto_actualizacion", { as: "permissive", for: "update", to: ["public"] }),
	pgPolicy("presupuesto_borrado", { as: "permissive", for: "delete", to: ["public"] }),
]);

export const prestamosInCanonico = canonico.table("prestamos", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	organizacionId: uuid("organizacion_id").notNull(),
	proyectoId: uuid("proyecto_id").notNull(),
	acreedorId: uuid("acreedor_id"),
	tipo: tipoPrestamoInCanonico().default('otro').notNull(),
	montoPrincipal: numeric("monto_principal", { precision: 18, scale:  2 }),
	tasaAnualPct: numeric("tasa_anual_pct", { precision: 9, scale:  6 }),
	fechaInicio: date("fecha_inicio"),
	fechaVencimiento: date("fecha_vencimiento"),
	nota: text(),
	creadoEn: timestamp("creado_en", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	foreignKey({
			columns: [table.acreedorId],
			foreignColumns: [tercerosInCanonico.id],
			name: "prestamos_acreedor_id_fkey"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.organizacionId],
			foreignColumns: [organizacionesInCanonico.id],
			name: "prestamos_organizacion_id_fkey"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.proyectoId],
			foreignColumns: [proyectosInCanonico.id],
			name: "prestamos_proyecto_id_fkey"
		}).onDelete("cascade"),
	pgPolicy("prestamos_lectura", { as: "permissive", for: "select", to: ["public"], using: sql`((proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)) AND canonico.puede_ver_costos(proyecto_id))` }),
	pgPolicy("prestamos_insercion", { as: "permissive", for: "insert", to: ["public"] }),
	pgPolicy("prestamos_actualizacion", { as: "permissive", for: "update", to: ["public"] }),
	pgPolicy("prestamos_borrado", { as: "permissive", for: "delete", to: ["public"] }),
]);

export const movimientosCapitalInCanonico = canonico.table("movimientos_capital", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	organizacionId: uuid("organizacion_id").notNull(),
	proyectoId: uuid("proyecto_id").notNull(),
	terceroId: uuid("tercero_id"),
	tipo: tipoMovimientoCapitalInCanonico().notNull(),
	monto: numeric({ precision: 18, scale:  2 }).notNull(),
	fecha: date().notNull(),
	llamadaCapital: text("llamada_capital"),
	cuentaId: uuid("cuenta_id"),
	concepto: text(),
	nota: text(),
	origen: text().default('manual').notNull(),
	documentoId: uuid("documento_id"),
	fuenteRef: jsonb("fuente_ref"),
	perfilId: uuid("perfil_id"),
	businessKey: text("business_key").notNull(),
	creadoEn: timestamp("creado_en", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	index("movimientos_capital_proyecto_id_tipo_fecha_idx").using("btree", table.proyectoId.asc().nullsLast().op("date_ops"), table.tipo.asc().nullsLast().op("date_ops"), table.fecha.asc().nullsLast().op("date_ops")),
	index("movimientos_capital_tercero_id_idx").using("btree", table.terceroId.asc().nullsLast().op("uuid_ops")),
	foreignKey({
			columns: [table.cuentaId],
			foreignColumns: [cuentasInCanonico.id],
			name: "movimientos_capital_cuenta_id_fkey"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.documentoId],
			foreignColumns: [documentosInIngesta.id],
			name: "movimientos_capital_documento_id_fkey"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.organizacionId],
			foreignColumns: [organizacionesInCanonico.id],
			name: "movimientos_capital_organizacion_id_fkey"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.perfilId],
			foreignColumns: [perfilesMapeoInIngesta.id],
			name: "movimientos_capital_perfil_id_fkey"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.proyectoId],
			foreignColumns: [proyectosInCanonico.id],
			name: "movimientos_capital_proyecto_id_fkey"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.terceroId],
			foreignColumns: [tercerosInCanonico.id],
			name: "movimientos_capital_tercero_id_fkey"
		}).onDelete("set null"),
	unique("movimientos_capital_proyecto_id_business_key_key").on(table.proyectoId, table.businessKey),
	pgPolicy("movimientos_capital_lectura", { as: "permissive", for: "select", to: ["public"], using: sql`((proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)) AND canonico.puede_ver_costos(proyecto_id))` }),
	pgPolicy("movimientos_capital_insercion", { as: "permissive", for: "insert", to: ["public"] }),
	pgPolicy("movimientos_capital_actualizacion", { as: "permissive", for: "update", to: ["public"] }),
	pgPolicy("movimientos_capital_borrado", { as: "permissive", for: "delete", to: ["public"] }),
	check("movimientos_capital_origen_check", sql`origen = ANY (ARRAY['excel'::text, 'pdf'::text, 'manual'::text, 'reconstruido'::text, 'api'::text])`),
]);

export const prestamoMovimientosInCanonico = canonico.table("prestamo_movimientos", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	organizacionId: uuid("organizacion_id").notNull(),
	proyectoId: uuid("proyecto_id").notNull(),
	prestamoId: uuid("prestamo_id"),
	tipo: tipoMovimientoPrestamoInCanonico().notNull(),
	monto: numeric({ precision: 18, scale:  2 }).notNull(),
	fecha: date().notNull(),
	cuentaId: uuid("cuenta_id"),
	concepto: text(),
	origen: text().default('manual').notNull(),
	documentoId: uuid("documento_id"),
	fuenteRef: jsonb("fuente_ref"),
	perfilId: uuid("perfil_id"),
	businessKey: text("business_key").notNull(),
	nota: text(),
	creadoEn: timestamp("creado_en", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	index("prestamo_movimientos_proyecto_id_fecha_idx").using("btree", table.proyectoId.asc().nullsLast().op("date_ops"), table.fecha.asc().nullsLast().op("date_ops")),
	foreignKey({
			columns: [table.cuentaId],
			foreignColumns: [cuentasInCanonico.id],
			name: "prestamo_movimientos_cuenta_id_fkey"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.documentoId],
			foreignColumns: [documentosInIngesta.id],
			name: "prestamo_movimientos_documento_id_fkey"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.organizacionId],
			foreignColumns: [organizacionesInCanonico.id],
			name: "prestamo_movimientos_organizacion_id_fkey"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.perfilId],
			foreignColumns: [perfilesMapeoInIngesta.id],
			name: "prestamo_movimientos_perfil_id_fkey"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.prestamoId],
			foreignColumns: [prestamosInCanonico.id],
			name: "prestamo_movimientos_prestamo_id_fkey"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.proyectoId],
			foreignColumns: [proyectosInCanonico.id],
			name: "prestamo_movimientos_proyecto_id_fkey"
		}).onDelete("cascade"),
	unique("prestamo_movimientos_proyecto_id_business_key_key").on(table.proyectoId, table.businessKey),
	pgPolicy("prestamo_movimientos_lectura", { as: "permissive", for: "select", to: ["public"], using: sql`((proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)) AND canonico.puede_ver_costos(proyecto_id))` }),
	pgPolicy("prestamo_movimientos_insercion", { as: "permissive", for: "insert", to: ["public"] }),
	pgPolicy("prestamo_movimientos_actualizacion", { as: "permissive", for: "update", to: ["public"] }),
	pgPolicy("prestamo_movimientos_borrado", { as: "permissive", for: "delete", to: ["public"] }),
	check("prestamo_movimientos_origen_check", sql`origen = ANY (ARRAY['excel'::text, 'pdf'::text, 'manual'::text, 'reconstruido'::text, 'api'::text])`),
]);

export const licenciasInCanonico = canonico.table("licencias", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	organizacionId: uuid("organizacion_id").notNull(),
	proyectoId: uuid("proyecto_id").notNull(),
	nombre: text().notNull(),
	dependencia: text(),
	folio: text(),
	estatus: estatusLicenciaInCanonico().default('no_iniciado').notNull(),
	fechaSolicitud: date("fecha_solicitud"),
	fechaObtencion: date("fecha_obtencion"),
	fechaVencimiento: date("fecha_vencimiento"),
	responsableId: uuid("responsable_id"),
	recordatorioDias: integer("recordatorio_dias").default(30).notNull(),
	costo: numeric({ precision: 18, scale:  2 }),
	nota: text(),
	creadoEn: timestamp("creado_en", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	actualizadoEn: timestamp("actualizado_en", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	documentoId: uuid("documento_id"),
}, (table) => [
	index("licencias_documento_id_idx").using("btree", table.documentoId.asc().nullsLast().op("uuid_ops")).where(sql`(documento_id IS NOT NULL)`),
	index("licencias_proyecto_id_fecha_vencimiento_idx").using("btree", table.proyectoId.asc().nullsLast().op("date_ops"), table.fechaVencimiento.asc().nullsLast().op("date_ops")),
	foreignKey({
			columns: [table.documentoId],
			foreignColumns: [documentosInIngesta.id],
			name: "licencias_documento_id_fkey"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.organizacionId],
			foreignColumns: [organizacionesInCanonico.id],
			name: "licencias_organizacion_id_fkey"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.proyectoId],
			foreignColumns: [proyectosInCanonico.id],
			name: "licencias_proyecto_id_fkey"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.responsableId],
			foreignColumns: [usuariosInCanonico.id],
			name: "licencias_responsable_id_fkey"
		}).onDelete("set null"),
	pgPolicy("licencias_lectura", { as: "permissive", for: "select", to: ["public"], using: sql`(proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles))` }),
	pgPolicy("licencias_insercion", { as: "permissive", for: "insert", to: ["public"] }),
	pgPolicy("licencias_actualizacion", { as: "permissive", for: "update", to: ["public"] }),
	pgPolicy("licencias_borrado", { as: "permissive", for: "delete", to: ["public"] }),
]);

export const contratosObraInCanonico = canonico.table("contratos_obra", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	organizacionId: uuid("organizacion_id").notNull(),
	proyectoId: uuid("proyecto_id").notNull(),
	terceroId: uuid("tercero_id").notNull(),
	partidaId: uuid("partida_id").notNull(),
	codigo: text(),
	descripcion: text(),
	montoContratado: numeric("monto_contratado", { precision: 18, scale:  2 }).notNull(),
	anticipoPct: numeric("anticipo_pct", { precision: 5, scale:  2 }),
	retencionPct: numeric("retencion_pct", { precision: 5, scale:  2 }),
	fechaFirma: date("fecha_firma"),
	fechaInicio: date("fecha_inicio"),
	fechaFinPactada: date("fecha_fin_pactada"),
	estatus: estatusContratoInCanonico().default('vigente').notNull(),
	nota: text(),
	origen: text().default('manual').notNull(),
	documentoId: uuid("documento_id"),
	fuenteRef: jsonb("fuente_ref"),
	businessKey: text("business_key").notNull(),
	vigenteDesde: date("vigente_desde").default(sql`CURRENT_DATE`).notNull(),
	vigenteHasta: date("vigente_hasta"),
	conocidoDesde: timestamp("conocido_desde", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	conocidoHasta: timestamp("conocido_hasta", { withTimezone: true, mode: 'string' }),
	reemplazaA: uuid("reemplaza_a"),
	cerradoPor: uuid("cerrado_por"),
	creadoPor: uuid("creado_por"),
}, (table) => [
	index("contratos_obra_partida_id_idx").using("btree", table.partidaId.asc().nullsLast().op("uuid_ops")),
	index("contratos_obra_proyecto_id_tercero_id_idx").using("btree", table.proyectoId.asc().nullsLast().op("uuid_ops"), table.terceroId.asc().nullsLast().op("uuid_ops")),
	uniqueIndex("contratos_obra_vigente_uk").using("btree", table.proyectoId.asc().nullsLast().op("uuid_ops"), table.businessKey.asc().nullsLast().op("uuid_ops")).where(sql`((conocido_hasta IS NULL) AND (vigente_hasta IS NULL))`),
	foreignKey({
			columns: [table.creadoPor],
			foreignColumns: [usuariosInCanonico.id],
			name: "contratos_obra_creado_por_fkey"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.documentoId],
			foreignColumns: [documentosInIngesta.id],
			name: "contratos_obra_documento_id_fkey"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.organizacionId],
			foreignColumns: [organizacionesInCanonico.id],
			name: "contratos_obra_organizacion_id_fkey"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.partidaId],
			foreignColumns: [partidasInCanonico.id],
			name: "contratos_obra_partida_id_fkey"
		}).onDelete("restrict"),
	foreignKey({
			columns: [table.proyectoId],
			foreignColumns: [proyectosInCanonico.id],
			name: "contratos_obra_proyecto_id_fkey"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.reemplazaA],
			foreignColumns: [table.id],
			name: "contratos_obra_reemplaza_a_fkey"
		}),
	foreignKey({
			columns: [table.terceroId],
			foreignColumns: [tercerosInCanonico.id],
			name: "contratos_obra_tercero_id_fkey"
		}).onDelete("restrict"),
	unique("contratos_obra_id_proyecto_uk").on(table.id, table.proyectoId),
	pgPolicy("contratos_obra_lectura", { as: "permissive", for: "select", to: ["public"], using: sql`((proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)) AND canonico.puede_ver_costos(proyecto_id))` }),
	pgPolicy("contratos_obra_insercion", { as: "permissive", for: "insert", to: ["public"] }),
	pgPolicy("contratos_obra_actualizacion", { as: "permissive", for: "update", to: ["public"] }),
	pgPolicy("contratos_obra_borrado", { as: "permissive", for: "delete", to: ["public"] }),
	check("contratos_obra_origen_check", sql`origen = ANY (ARRAY['excel'::text, 'pdf'::text, 'manual'::text, 'reconstruido'::text, 'api'::text])`),
]);

export const corridasInIngesta = ingesta.table("corridas", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	organizacionId: uuid("organizacion_id").notNull(),
	proyectoId: uuid("proyecto_id").notNull(),
	documentoId: uuid("documento_id").notNull(),
	perfilId: uuid("perfil_id"),
	estado: estadoCorridaInIngesta().default('pendiente').notNull(),
	renglonesLeidos: integer("renglones_leidos").default(0).notNull(),
	renglonesOk: integer("renglones_ok").default(0).notNull(),
	renglonesDuda: integer("renglones_duda").default(0).notNull(),
	errorTexto: text("error_texto"),
	iniciadaEn: timestamp("iniciada_en", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
	terminadaEn: timestamp("terminada_en", { withTimezone: true, mode: 'string' }),
	promovidaPor: uuid("promovida_por"),
	promovidaEn: timestamp("promovida_en", { withTimezone: true, mode: 'string' }),
	intentos: integer().default(0).notNull(),
	ultimoIntentoEn: timestamp("ultimo_intento_en", { withTimezone: true, mode: 'string' }),
	paso: text(),
	modo: text().default('hoja').notNull(),
	modelo: text(),
	promptVersion: text("prompt_version"),
	interpretacion: jsonb(),
}, (table) => [
	index("corridas_barrido_idx").using("btree", table.estado.asc().nullsLast().op("timestamptz_ops"), table.ultimoIntentoEn.asc().nullsLast().op("enum_ops")).where(sql`(estado = ANY (ARRAY['pendiente'::ingesta.estado_corrida, 'extrayendo'::ingesta.estado_corrida]))`),
	index("corridas_organizacion_id_estado_idx").using("btree", table.organizacionId.asc().nullsLast().op("enum_ops"), table.estado.asc().nullsLast().op("enum_ops")),
	foreignKey({
			columns: [table.documentoId],
			foreignColumns: [documentosInIngesta.id],
			name: "corridas_documento_id_fkey"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.organizacionId],
			foreignColumns: [organizacionesInCanonico.id],
			name: "corridas_organizacion_id_fkey"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.perfilId],
			foreignColumns: [perfilesMapeoInIngesta.id],
			name: "corridas_perfil_id_fkey"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.promovidaPor],
			foreignColumns: [usuariosInCanonico.id],
			name: "corridas_promovida_por_fkey"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.proyectoId],
			foreignColumns: [proyectosInCanonico.id],
			name: "corridas_proyecto_id_fkey"
		}).onDelete("cascade"),
	unique("corridas_id_proyecto_uk").on(table.id, table.proyectoId),
	pgPolicy("corridas_lectura", { as: "permissive", for: "select", to: ["public"], using: sql`((organizacion_id = canonico.org_actual()) AND (proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)))` }),
	pgPolicy("corridas_insercion", { as: "permissive", for: "insert", to: ["public"] }),
	pgPolicy("corridas_actualizacion", { as: "permissive", for: "update", to: ["public"] }),
	pgPolicy("corridas_borrado", { as: "permissive", for: "delete", to: ["public"] }),
	check("corridas_modo_check", sql`modo = ANY (ARRAY['hoja'::text, 'documento'::text])`),
	check("corridas_paso_check", sql`paso = ANY (ARRAY['registrar'::text, 'detectar_firma'::text, 'extraer'::text, 'validar'::text])`),
]);

export const proyectoEstatusHistorialInCanonico = canonico.table("proyecto_estatus_historial", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	organizacionId: uuid("organizacion_id").notNull(),
	proyectoId: uuid("proyecto_id").notNull(),
	de: estatusPipelineInCanonico(),
	a: estatusPipelineInCanonico().notNull(),
	motivo: text(),
	usuarioId: uuid("usuario_id"),
	creadoEn: timestamp("creado_en", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	index("proyecto_estatus_historial_proyecto_idx").using("btree", table.proyectoId.asc().nullsLast().op("timestamptz_ops"), table.creadoEn.desc().nullsFirst().op("timestamptz_ops")),
	foreignKey({
			columns: [table.organizacionId],
			foreignColumns: [organizacionesInCanonico.id],
			name: "proyecto_estatus_historial_organizacion_id_fkey"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.proyectoId],
			foreignColumns: [proyectosInCanonico.id],
			name: "proyecto_estatus_historial_proyecto_id_fkey"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.usuarioId],
			foreignColumns: [usuariosInCanonico.id],
			name: "proyecto_estatus_historial_usuario_id_fkey"
		}).onDelete("set null"),
	pgPolicy("proyecto_estatus_historial_lectura", { as: "permissive", for: "select", to: ["public"], using: sql`((organizacion_id = canonico.org_actual()) AND (proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)))` }),
	pgPolicy("proyecto_estatus_historial_insercion", { as: "permissive", for: "insert", to: ["public"] }),
]);

export const proyectoFichaInCanonico = canonico.table("proyecto_ficha", {
	id: uuid().defaultRandom().primaryKey().notNull(),
	organizacionId: uuid("organizacion_id").notNull(),
	proyectoId: uuid("proyecto_id").notNull(),
	campo: text().notNull(),
	valor: text(),
	origen: text().notNull(),
	documentoId: uuid("documento_id"),
	pagina: integer(),
	cita: text(),
	registradoPor: uuid("registrado_por"),
	registradoEn: timestamp("registrado_en", { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
}, (table) => [
	index("proyecto_ficha_vigente_idx").using("btree", table.proyectoId.asc().nullsLast().op("text_ops"), table.campo.asc().nullsLast().op("text_ops"), table.registradoEn.desc().nullsFirst().op("text_ops")),
	foreignKey({
			columns: [table.documentoId],
			foreignColumns: [documentosInIngesta.id],
			name: "proyecto_ficha_documento_id_fkey"
		}).onDelete("set null"),
	foreignKey({
			columns: [table.organizacionId],
			foreignColumns: [organizacionesInCanonico.id],
			name: "proyecto_ficha_organizacion_id_fkey"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.proyectoId],
			foreignColumns: [proyectosInCanonico.id],
			name: "proyecto_ficha_proyecto_id_fkey"
		}).onDelete("cascade"),
	foreignKey({
			columns: [table.registradoPor],
			foreignColumns: [usuariosInCanonico.id],
			name: "proyecto_ficha_registrado_por_fkey"
		}).onDelete("set null"),
	pgPolicy("proyecto_ficha_lectura", { as: "permissive", for: "select", to: ["public"], using: sql`((organizacion_id = canonico.org_actual()) AND (proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles)))` }),
	pgPolicy("proyecto_ficha_insercion", { as: "permissive", for: "insert", to: ["public"] }),
	check("proyecto_ficha_campo_check", sql`campo = ANY (ARRAY['direccion'::text, 'colonia'::text, 'municipio'::text, 'estado'::text, 'superficie_terreno_m2'::text, 'm2_construibles'::text, 'm2_vendibles'::text, 'niveles'::text, 'numero_unidades'::text, 'precio_m2'::text, 'costo_terreno'::text, 'forma_adquisicion'::text, 'presupuesto_obra'::text, 'fecha_compra_terreno'::text, 'fecha_inicio_obra'::text, 'fecha_entrega'::text, 'arquitecto'::text, 'socios'::text, 'margen_objetivo_pct'::text, 'notas'::text])`),
	check("proyecto_ficha_documento_con_fuente", sql`(origen <> 'documento'::text) OR (documento_id IS NOT NULL)`),
	check("proyecto_ficha_origen_check", sql`origen = ANY (ARRAY['manual'::text, 'documento'::text])`),
	check("proyecto_ficha_pagina_check", sql`(pagina IS NULL) OR (pagina >= 1)`),
]);

export const unidadVentaComponenteInCanonico = canonico.table("unidad_venta_componente", {
	unidadVentaId: uuid("unidad_venta_id").notNull(),
	unidadId: uuid("unidad_id").notNull(),
}, (table) => [
	foreignKey({
			columns: [table.unidadId],
			foreignColumns: [unidadesInCanonico.id],
			name: "unidad_venta_componente_unidad_id_fkey"
		}).onDelete("restrict"),
	foreignKey({
			columns: [table.unidadVentaId],
			foreignColumns: [unidadesVentaInCanonico.id],
			name: "unidad_venta_componente_unidad_venta_id_fkey"
		}).onDelete("cascade"),
	primaryKey({ columns: [table.unidadVentaId, table.unidadId], name: "unidad_venta_componente_pkey"}),
	pgPolicy("componente_lectura", { as: "permissive", for: "select", to: ["public"], using: sql`(unidad_venta_id IN ( SELECT unidades_venta.id
   FROM canonico.unidades_venta
  WHERE (unidades_venta.proyecto_id IN ( SELECT canonico.proyectos_visibles() AS proyectos_visibles))))` }),
	pgPolicy("componente_insercion", { as: "permissive", for: "insert", to: ["public"] }),
	pgPolicy("componente_actualizacion", { as: "permissive", for: "update", to: ["public"] }),
	pgPolicy("componente_borrado", { as: "permissive", for: "delete", to: ["public"] }),
]);
export const vInventarioInLectura = lectura.view("v_inventario", {	proyectoId: uuid("proyecto_id"),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	unidadesVenta: bigint("unidades_venta", { mode: "number" }),
	unidadesFisicas: numeric("unidades_fisicas"),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	disponibles: bigint({ mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	apartadas: bigint({ mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	vendidas: bigint({ mode: "number" }),
	pctVendido: numeric("pct_vendido"),
	m2Totales: numeric("m2_totales"),
	precioM2Ponderado: numeric("precio_m2_ponderado"),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	aportadas: bigint({ mode: "number" }),
}).with({"securityInvoker":true}).as(sql`SELECT proyecto_id, count(*) AS unidades_venta, sum(unidades_fisicas) AS unidades_fisicas, count(*) FILTER (WHERE estatus = 'disponible'::canonico.estatus_venta) AS disponibles, count(*) FILTER (WHERE estatus = 'apartada'::canonico.estatus_venta) AS apartadas, count(*) FILTER (WHERE estatus = ANY (ARRAY['vendida'::canonico.estatus_venta, 'escriturada'::canonico.estatus_venta, 'finiquitada'::canonico.estatus_venta])) AS vendidas, round(100.0 * count(*) FILTER (WHERE estatus = ANY (ARRAY['vendida'::canonico.estatus_venta, 'escriturada'::canonico.estatus_venta, 'finiquitada'::canonico.estatus_venta]))::numeric / NULLIF(count(*) FILTER (WHERE estatus::text <> 'aportada'::text), 0)::numeric, 2) AS pct_vendido, sum(m2_total) AS m2_totales, round(sum(precio_lista) / NULLIF(sum(m2_total), 0::numeric), 2) AS precio_m2_ponderado, count(*) FILTER (WHERE estatus::text = 'aportada'::text) AS aportadas FROM lectura.v_unidades GROUP BY proyecto_id`);

export const vValorProyectoInLectura = lectura.view("v_valor_proyecto", {	proyectoId: uuid("proyecto_id"),
	valorTotal: numeric("valor_total"),
	vendido: numeric(),
	porVender: numeric("por_vender"),
	cobrado: numeric(),
	porCobrar: numeric("por_cobrar"),
}).with({"securityInvoker":true}).as(sql`SELECT u.proyecto_id, sum(u.precio_lista) AS valor_total, sum(u.precio_lista) FILTER (WHERE u.estatus::text <> ALL (ARRAY['disponible'::text, 'aportada'::text])) AS vendido, sum(u.precio_lista) FILTER (WHERE u.estatus = 'disponible'::canonico.estatus_venta) AS por_vender, sum(u.cobrado) FILTER (WHERE u.estatus::text <> 'aportada'::text) AS cobrado, CASE WHEN count(*) FILTER (WHERE u.estatus::text = 'aportada'::text) > 0 THEN COALESCE(sum(u.precio_lista) FILTER (WHERE u.estatus::text <> ALL (ARRAY['disponible'::text, 'aportada'::text])), 0::numeric) - COALESCE(sum(u.cobrado) FILTER (WHERE u.estatus::text <> 'aportada'::text), 0::numeric) - COALESCE(e.cobrado_especie, 0::numeric) + COALESCE(sum(u.por_cobrar) FILTER (WHERE u.estatus::text = 'aportada'::text), 0::numeric) ELSE sum(u.precio_lista) FILTER (WHERE u.estatus::text <> ALL (ARRAY['disponible'::text, 'aportada'::text])) - sum(u.cobrado) FILTER (WHERE u.estatus::text <> 'aportada'::text) - COALESCE(e.cobrado_especie, 0::numeric) END AS por_cobrar FROM lectura.v_unidades u LEFT JOIN ( SELECT pr.proyecto_id, sum(pr.monto) AS cobrado_especie FROM canonico.pagos_recibidos pr JOIN canonico.unidades_venta uv ON uv.id = pr.unidad_venta_id WHERE NOT pr.cancelado AND pr.unidad_venta_id IS NOT NULL AND (pr.forma_pago = ANY (ARRAY['especie'::text, 'permuta'::text])) AND uv.estatus::text <> 'aportada'::text GROUP BY pr.proyecto_id) e ON e.proyecto_id = u.proyecto_id GROUP BY u.proyecto_id, e.cobrado_especie`);

export const vCobranzaInLectura = lectura.view("v_cobranza", {	proyectoId: uuid("proyecto_id"),
	unidadVentaId: uuid("unidad_venta_id"),
	mes: date(),
	programado: numeric(),
	recibido: numeric(),
	diferencia: numeric(),
}).with({"securityInvoker":true}).as(sql`SELECT COALESCE(pl.proyecto_id, pr.proyecto_id) AS proyecto_id, COALESCE(pl.unidad_venta_id, pr.unidad_venta_id) AS unidad_venta_id, date_trunc('month'::text, COALESCE(pl.fecha_programada, pr.fecha_recibido)::timestamp with time zone)::date AS mes, COALESCE(sum(pl.monto), 0::numeric) AS programado, COALESCE(sum(pr.monto), 0::numeric) AS recibido, COALESCE(sum(pr.monto), 0::numeric) - COALESCE(sum(pl.monto), 0::numeric) AS diferencia FROM ( SELECT plan_pagos.id, plan_pagos.organizacion_id, plan_pagos.proyecto_id, plan_pagos.unidad_venta_id, plan_pagos.cliente_id, plan_pagos.concepto, plan_pagos.numero_pago, plan_pagos.monto, plan_pagos.fecha_programada, plan_pagos.origen, plan_pagos.documento_id, plan_pagos.fuente_ref, plan_pagos.business_key, plan_pagos.vigente_desde, plan_pagos.vigente_hasta, plan_pagos.conocido_desde, plan_pagos.conocido_hasta, plan_pagos.reemplaza_a, plan_pagos.cerrado_por FROM canonico.plan_pagos WHERE plan_pagos.conocido_hasta IS NULL AND plan_pagos.vigente_hasta IS NULL AND plan_pagos.concepto::text <> 'saldo_inicial'::text) pl FULL JOIN ( SELECT pagos_recibidos.id, pagos_recibidos.organizacion_id, pagos_recibidos.proyecto_id, pagos_recibidos.unidad_venta_id, pagos_recibidos.cliente_id, pagos_recibidos.plan_pago_id, pagos_recibidos.concepto, pagos_recibidos.monto, pagos_recibidos.fecha_recibido, pagos_recibidos.forma_pago, pagos_recibidos.cuenta_id, pagos_recibidos.canal, pagos_recibidos.cancelado, pagos_recibidos.nota, pagos_recibidos.origen, pagos_recibidos.documento_id, pagos_recibidos.fuente_ref, pagos_recibidos.perfil_id, pagos_recibidos.business_key, pagos_recibidos.creado_en, pagos_recibidos.creado_por FROM canonico.pagos_recibidos WHERE NOT pagos_recibidos.cancelado AND (COALESCE(pagos_recibidos.forma_pago, ''::text) <> ALL (ARRAY['especie'::text, 'permuta'::text]))) pr ON pr.plan_pago_id = pl.id GROUP BY (COALESCE(pl.proyecto_id, pr.proyecto_id)), (COALESCE(pl.unidad_venta_id, pr.unidad_venta_id)), (date_trunc('month'::text, COALESCE(pl.fecha_programada, pr.fecha_recibido)::timestamp with time zone)::date)`);

export const vFlujoMensualInLectura = lectura.view("v_flujo_mensual", {	proyectoId: uuid("proyecto_id"),
	mes: date(),
	concepto: text(),
	monto: numeric(),
}).with({"securityInvoker":true}).as(sql`WITH mov AS ( SELECT pagos_recibidos.proyecto_id, date_trunc('month'::text, pagos_recibidos.fecha_recibido::timestamp with time zone)::date AS mes, 'cobranza'::text AS concepto, pagos_recibidos.monto FROM canonico.pagos_recibidos WHERE NOT pagos_recibidos.cancelado AND (COALESCE(pagos_recibidos.forma_pago, ''::text) <> ALL (ARRAY['especie'::text, 'permuta'::text])) UNION ALL SELECT gastos.proyecto_id, date_trunc('month'::text, gastos.fecha::timestamp with time zone)::date AS date_trunc, 'egreso_operativo'::text, - gastos.monto FROM canonico.gastos WHERE gastos.conocido_hasta IS NULL AND gastos.vigente_hasta IS NULL UNION ALL SELECT movimientos_capital.proyecto_id, date_trunc('month'::text, movimientos_capital.fecha::timestamp with time zone)::date AS date_trunc, CASE movimientos_capital.tipo WHEN 'aportacion'::canonico.tipo_movimiento_capital THEN 'aportacion_capital'::text ELSE 'retorno_capital'::text END AS "case", CASE movimientos_capital.tipo WHEN 'aportacion'::canonico.tipo_movimiento_capital THEN movimientos_capital.monto ELSE - movimientos_capital.monto END AS "case" FROM canonico.movimientos_capital UNION ALL SELECT traspasos_internos.proyecto_id, date_trunc('month'::text, traspasos_internos.fecha::timestamp with time zone)::date AS date_trunc, 'traspaso_interno'::text, - traspasos_internos.monto FROM canonico.traspasos_internos UNION ALL SELECT prestamo_movimientos.proyecto_id, date_trunc('month'::text, prestamo_movimientos.fecha::timestamp with time zone)::date AS date_trunc, CASE prestamo_movimientos.tipo WHEN 'disposicion'::canonico.tipo_movimiento_prestamo THEN 'prestamo_disposicion'::text ELSE 'prestamo_pago'::text END AS "case", CASE prestamo_movimientos.tipo WHEN 'disposicion'::canonico.tipo_movimiento_prestamo THEN prestamo_movimientos.monto ELSE - prestamo_movimientos.monto END AS "case" FROM canonico.prestamo_movimientos ) SELECT proyecto_id, mes, concepto, sum(monto) AS monto FROM mov GROUP BY proyecto_id, mes, concepto`);

export const vFachadaUnidadesInLectura = lectura.view("v_fachada_unidades", {	proyectoId: uuid("proyecto_id"),
	unidadVentaId: uuid("unidad_venta_id"),
	etiqueta: text(),
	clave: text(),
	estatus: estatusVentaInCanonico(),
	precioLista: numeric("precio_lista", { precision: 18, scale:  6 }),
	cobrado: numeric(),
	porCobrar: numeric("por_cobrar"),
	cobradoEspecie: numeric("cobrado_especie"),
	pctCobrado: numeric("pct_cobrado"),
	m2Interior: numeric("m2_interior"),
	m2Exterior: numeric("m2_exterior"),
	cliente: text(),
}).with({"securityInvoker":true}).as(sql`SELECT u.proyecto_id, u.unidad_venta_id, u.etiqueta, COALESCE(uv.fachada_clave, u.etiqueta) AS clave, u.estatus, u.precio_lista, u.cobrado, u.por_cobrar, c.cobrado_especie, c.avance_pct AS pct_cobrado, m.m2_interior, m.m2_exterior, u.cliente FROM lectura.v_unidades u JOIN lectura.v_cobranza_unidad c ON c.unidad_venta_id = u.unidad_venta_id JOIN canonico.unidades_venta uv ON uv.id = u.unidad_venta_id LEFT JOIN LATERAL ( SELECT sum(COALESCE(f.m2_interior, 0::numeric)) AS m2_interior, sum(COALESCE(f.m2_exterior, 0::numeric)) AS m2_exterior FROM canonico.unidad_venta_componente uvc JOIN canonico.unidades f ON f.id = uvc.unidad_id WHERE uvc.unidad_venta_id = u.unidad_venta_id) m ON true`);

export const vRealVsPresupuestoInLectura = lectura.view("v_real_vs_presupuesto", {	proyectoId: uuid("proyecto_id"),
	partidaId: uuid("partida_id"),
	partida: text(),
	presupuestado: numeric(),
	erogado: numeric(),
	variacion: numeric(),
	pctEjercido: numeric("pct_ejercido"),
}).with({"securityInvoker":true}).as(sql`SELECT COALESCE(r.proyecto_id, b.proyecto_id) AS proyecto_id, COALESCE(r.partida_id, b.partida_id) AS partida_id, COALESCE(r.partida, p.nombre) AS partida, CASE WHEN canonico.puede_ver_costos(COALESCE(r.proyecto_id, b.proyecto_id)) THEN COALESCE(b.presupuestado, 0::numeric) ELSE NULL::numeric END AS presupuestado, CASE WHEN canonico.puede_ver_costos(COALESCE(r.proyecto_id, b.proyecto_id)) THEN COALESCE(r.erogado, 0::numeric) ELSE NULL::numeric END AS erogado, CASE WHEN canonico.puede_ver_costos(COALESCE(r.proyecto_id, b.proyecto_id)) THEN COALESCE(b.presupuestado, 0::numeric) - COALESCE(r.erogado, 0::numeric) ELSE NULL::numeric END AS variacion, CASE WHEN canonico.puede_ver_costos(COALESCE(r.proyecto_id, b.proyecto_id)) AND COALESCE(b.presupuestado, 0::numeric) <> 0::numeric THEN round(100.0 * COALESCE(r.erogado, 0::numeric) / b.presupuestado, 2) ELSE NULL::numeric END AS pct_ejercido FROM lectura.v_egresos_por_partida r FULL JOIN ( SELECT presupuesto.proyecto_id, presupuesto.partida_id, sum(presupuesto.monto) AS presupuestado FROM canonico.presupuesto WHERE presupuesto.conocido_hasta IS NULL AND presupuesto.vigente_hasta IS NULL GROUP BY presupuesto.proyecto_id, presupuesto.partida_id) b ON b.proyecto_id = r.proyecto_id AND b.partida_id = r.partida_id LEFT JOIN canonico.partidas p ON p.id = COALESCE(r.partida_id, b.partida_id)`);

export const vPylInLectura = lectura.view("v_pyl", {	proyectoId: uuid("proyecto_id"),
	ingresosTotales: numeric("ingresos_totales"),
	vendido: numeric(),
	porVender: numeric("por_vender"),
	cobrado: numeric(),
	porCobrar: numeric("por_cobrar"),
	egresosTotales: numeric("egresos_totales"),
	utilidadNeta: numeric("utilidad_neta"),
	margenPct: numeric("margen_pct"),
}).with({"securityInvoker":true}).as(sql`SELECT v.proyecto_id, v.valor_total AS ingresos_totales, v.vendido, v.por_vender, v.cobrado, v.por_cobrar, CASE WHEN canonico.puede_ver_costos(v.proyecto_id) THEN COALESCE(e.egresos, 0::numeric) ELSE NULL::numeric END AS egresos_totales, CASE WHEN canonico.puede_ver_costos(v.proyecto_id) THEN v.valor_total - COALESCE(e.egresos, 0::numeric) ELSE NULL::numeric END AS utilidad_neta, CASE WHEN canonico.puede_ver_costos(v.proyecto_id) AND v.valor_total <> 0::numeric THEN round(100.0 * (v.valor_total - COALESCE(e.egresos, 0::numeric)) / v.valor_total, 4) ELSE NULL::numeric END AS margen_pct FROM lectura.v_valor_proyecto v LEFT JOIN ( SELECT v_egresos_por_partida.proyecto_id, sum(v_egresos_por_partida.erogado) AS egresos FROM lectura.v_egresos_por_partida GROUP BY v_egresos_por_partida.proyecto_id) e ON e.proyecto_id = v.proyecto_id`);

export const vEgresosPorPartidaInLectura = lectura.view("v_egresos_por_partida", {	proyectoId: uuid("proyecto_id"),
	partidaId: uuid("partida_id"),
	codigo: text(),
	partida: text(),
	naturaleza: naturalezaPartidaInCanonico(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	movimientos: bigint({ mode: "number" }),
	erogado: numeric(),
	pctDelTotal: numeric("pct_del_total"),
}).with({"securityInvoker":true}).as(sql`SELECT g.proyecto_id, p.id AS partida_id, p.codigo, p.nombre AS partida, p.naturaleza, count(*) AS movimientos, sum(g.monto) AS erogado, round(100.0 * sum(g.monto) / NULLIF(sum(sum(g.monto)) OVER (PARTITION BY g.proyecto_id), 0::numeric), 2) AS pct_del_total FROM canonico.gastos g JOIN canonico.partidas p ON p.id = g.partida_id WHERE g.conocido_hasta IS NULL AND g.vigente_hasta IS NULL GROUP BY g.proyecto_id, p.id, p.codigo, p.nombre, p.naturaleza`);

export const vUnidadesInLectura = lectura.view("v_unidades", {	unidadVentaId: uuid("unidad_venta_id"),
	proyectoId: uuid("proyecto_id"),
	etiqueta: text(),
	estatus: estatusVentaInCanonico(),
	canal: canalVentaInCanonico(),
	fechaVenta: date("fecha_venta"),
	cliente: text(),
	precioLista: numeric("precio_lista", { precision: 18, scale:  6 }),
	m2Total: numeric("m2_total"),
	precioM2: numeric("precio_m2"),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	unidadesFisicas: bigint("unidades_fisicas", { mode: "number" }),
	cobrado: numeric(),
	porCobrar: numeric("por_cobrar"),
	fechaEscritura: date("fecha_escritura"),
}).with({"securityInvoker":true}).as(sql`SELECT uv.id AS unidad_venta_id, uv.proyecto_id, uv.etiqueta, uv.estatus, uv.canal, uv.fecha_venta, t.nombre AS cliente, uv.precio_lista, m.m2_total, CASE WHEN COALESCE(m.m2_total, 0::numeric) > 0::numeric THEN round(uv.precio_lista / m.m2_total, 2) ELSE NULL::numeric END AS precio_m2, m.unidades_fisicas, COALESCE(c.cobrado, 0::numeric) AS cobrado, CASE WHEN uv.estatus::text = 'aportada'::text THEN CASE WHEN pl.pactado_total IS NOT NULL THEN pl.pactado_total - COALESCE(c.cobrado, 0::numeric) - COALESCE(c.cobrado_especie, 0::numeric) ELSE 0::numeric END ELSE uv.precio_lista - COALESCE(c.cobrado, 0::numeric) - COALESCE(c.cobrado_especie, 0::numeric) END AS por_cobrar, uv.fecha_escritura FROM canonico.unidades_venta uv LEFT JOIN canonico.terceros t ON t.id = uv.cliente_id LEFT JOIN LATERAL ( SELECT sum(COALESCE(u.m2_interior, 0::numeric) + COALESCE(u.m2_exterior, 0::numeric)) AS m2_total, count(*) AS unidades_fisicas FROM canonico.unidad_venta_componente uvc JOIN canonico.unidades u ON u.id = uvc.unidad_id WHERE uvc.unidad_venta_id = uv.id) m ON true LEFT JOIN LATERAL ( SELECT sum(pr.monto) FILTER (WHERE COALESCE(pr.forma_pago, ''::text) <> ALL (ARRAY['especie'::text, 'permuta'::text])) AS cobrado, sum(pr.monto) FILTER (WHERE pr.forma_pago = ANY (ARRAY['especie'::text, 'permuta'::text])) AS cobrado_especie FROM canonico.pagos_recibidos pr WHERE pr.unidad_venta_id = uv.id AND NOT pr.cancelado) c ON true LEFT JOIN LATERAL ( SELECT sum(pp.monto) AS pactado_total FROM canonico.plan_pagos pp WHERE pp.unidad_venta_id = uv.id AND pp.conocido_hasta IS NULL AND pp.vigente_hasta IS NULL HAVING count(*) > 0) pl ON true`);

export const vCobranzaMensualInLectura = lectura.view("v_cobranza_mensual", {	proyectoId: uuid("proyecto_id"),
	mes: date(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	pagos: bigint({ mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	pagosSinUnidad: bigint("pagos_sin_unidad", { mode: "number" }),
	programado: numeric(),
	recibido: numeric(),
	recibidoSinUnidad: numeric("recibido_sin_unidad"),
	diferencia: numeric(),
}).with({"securityInvoker":true}).as(sql`WITH programado AS ( SELECT plan_pagos.proyecto_id, date_trunc('month'::text, plan_pagos.fecha_programada::timestamp with time zone)::date AS mes, sum(plan_pagos.monto) AS programado FROM canonico.plan_pagos WHERE plan_pagos.conocido_hasta IS NULL AND plan_pagos.vigente_hasta IS NULL AND plan_pagos.concepto::text <> 'saldo_inicial'::text GROUP BY plan_pagos.proyecto_id, (date_trunc('month'::text, plan_pagos.fecha_programada::timestamp with time zone)::date) ), recibido AS ( SELECT pagos_recibidos.proyecto_id, date_trunc('month'::text, pagos_recibidos.fecha_recibido::timestamp with time zone)::date AS mes, count(*) AS pagos, count(*) FILTER (WHERE pagos_recibidos.unidad_venta_id IS NULL) AS pagos_sin_unidad, sum(pagos_recibidos.monto) AS recibido, COALESCE(sum(pagos_recibidos.monto) FILTER (WHERE pagos_recibidos.unidad_venta_id IS NULL), 0::numeric) AS recibido_sin_unidad FROM canonico.pagos_recibidos WHERE NOT pagos_recibidos.cancelado AND (COALESCE(pagos_recibidos.forma_pago, ''::text) <> ALL (ARRAY['especie'::text, 'permuta'::text])) GROUP BY pagos_recibidos.proyecto_id, (date_trunc('month'::text, pagos_recibidos.fecha_recibido::timestamp with time zone)::date) ) SELECT COALESCE(r.proyecto_id, p.proyecto_id) AS proyecto_id, COALESCE(r.mes, p.mes) AS mes, COALESCE(r.pagos, 0::bigint) AS pagos, COALESCE(r.pagos_sin_unidad, 0::bigint) AS pagos_sin_unidad, COALESCE(p.programado, 0::numeric) AS programado, COALESCE(r.recibido, 0::numeric) AS recibido, COALESCE(r.recibido_sin_unidad, 0::numeric) AS recibido_sin_unidad, COALESCE(r.recibido, 0::numeric) - COALESCE(p.programado, 0::numeric) AS diferencia FROM recibido r FULL JOIN programado p ON p.proyecto_id = r.proyecto_id AND p.mes = r.mes`);

export const vTrazabilidadCobranzaInLectura = lectura.view("v_trazabilidad_cobranza", {	pagoId: uuid("pago_id"),
	proyectoId: uuid("proyecto_id"),
	unidadVentaId: uuid("unidad_venta_id"),
	unidad: text(),
	fecha: date(),
	concepto: text(),
	monto: numeric({ precision: 18, scale:  2 }),
	cliente: text(),
	origen: text(),
	nombreArchivo: text("nombre_archivo"),
	hoja: text(),
	fila: text(),
	perfilMapeo: text("perfil_mapeo"),
	perfilVersion: integer("perfil_version"),
	businessKey: text("business_key"),
	formaPago: text("forma_pago"),
}).with({"securityInvoker":true}).as(sql`SELECT pr.id AS pago_id, pr.proyecto_id, pr.unidad_venta_id, uv.etiqueta AS unidad, pr.fecha_recibido AS fecha, pr.concepto::text AS concepto, pr.monto, t.nombre AS cliente, pr.origen, d.nombre_archivo, pr.fuente_ref ->> 'hoja'::text AS hoja, pr.fuente_ref ->> 'fila'::text AS fila, pm.nombre AS perfil_mapeo, pm.version AS perfil_version, pr.business_key, pr.forma_pago FROM canonico.pagos_recibidos pr LEFT JOIN canonico.unidades_venta uv ON uv.id = pr.unidad_venta_id LEFT JOIN canonico.terceros t ON t.id = pr.cliente_id LEFT JOIN ingesta.documentos d ON d.id = pr.documento_id LEFT JOIN ingesta.perfiles_mapeo pm ON pm.id = pr.perfil_id WHERE NOT pr.cancelado`);

export const vUnidadComposicionInLectura = lectura.view("v_unidad_composicion", {	unidadVentaId: uuid("unidad_venta_id"),
	proyectoId: uuid("proyecto_id"),
	unidadId: uuid("unidad_id"),
	etiqueta: text(),
	tipo: text(),
	nivel: text(),
	m2Interior: numeric("m2_interior", { precision: 12, scale:  4 }),
	m2Exterior: numeric("m2_exterior", { precision: 12, scale:  4 }),
	m2Unidad: numeric("m2_unidad"),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	unidadesFisicas: bigint("unidades_fisicas", { mode: "number" }),
	m2InteriorTotal: numeric("m2_interior_total"),
	m2ExteriorTotal: numeric("m2_exterior_total"),
	m2Total: numeric("m2_total"),
}).with({"securityInvoker":true}).as(sql`SELECT uvc.unidad_venta_id, uv.proyecto_id, u.id AS unidad_id, u.etiqueta, u.tipo::text AS tipo, u.nivel, u.m2_interior, u.m2_exterior, COALESCE(u.m2_interior, 0::numeric) + COALESCE(u.m2_exterior, 0::numeric) AS m2_unidad, count(*) OVER (PARTITION BY uvc.unidad_venta_id) AS unidades_fisicas, sum(u.m2_interior) OVER (PARTITION BY uvc.unidad_venta_id) AS m2_interior_total, sum(u.m2_exterior) OVER (PARTITION BY uvc.unidad_venta_id) AS m2_exterior_total, sum(COALESCE(u.m2_interior, 0::numeric) + COALESCE(u.m2_exterior, 0::numeric)) OVER (PARTITION BY uvc.unidad_venta_id) AS m2_total FROM canonico.unidad_venta_componente uvc JOIN canonico.unidades_venta uv ON uv.id = uvc.unidad_venta_id JOIN canonico.unidades u ON u.id = uvc.unidad_id`);

export const vCapitalInLectura = lectura.view("v_capital", {	proyectoId: uuid("proyecto_id"),
	terceroId: uuid("tercero_id"),
	socio: text(),
	capitalComprometido: numeric("capital_comprometido", { precision: 18, scale:  2 }),
	participacionPct: numeric("participacion_pct", { precision: 9, scale:  6 }),
	hurdleAnualPct: numeric("hurdle_anual_pct", { precision: 9, scale:  6 }),
	aportado: numeric(),
	distribuido: numeric(),
	moic: numeric(),
}).with({"securityInvoker":true}).as(sql`SELECT i.proyecto_id, i.tercero_id, t.nombre AS socio, i.capital_comprometido, i.participacion_pct, i.hurdle_anual_pct, COALESCE(m.aportado, 0::numeric) AS aportado, COALESCE(m.distribuido, 0::numeric) AS distribuido, CASE WHEN COALESCE(m.aportado, 0::numeric) > 0::numeric THEN round(COALESCE(m.distribuido, 0::numeric) / m.aportado, 4) ELSE NULL::numeric END AS moic FROM canonico.inversionistas i JOIN canonico.terceros t ON t.id = i.tercero_id LEFT JOIN LATERAL ( SELECT sum(mc.monto) FILTER (WHERE mc.tipo = 'aportacion'::canonico.tipo_movimiento_capital) AS aportado, sum(mc.monto) FILTER (WHERE mc.tipo = ANY (ARRAY['distribucion'::canonico.tipo_movimiento_capital, 'retorno_capital'::canonico.tipo_movimiento_capital])) AS distribuido FROM canonico.movimientos_capital mc WHERE mc.proyecto_id = i.proyecto_id AND mc.tercero_id = i.tercero_id) m ON true`);

export const vLicenciasAlertaInLectura = lectura.view("v_licencias_alerta", {	proyectoId: uuid("proyecto_id"),
	licenciaId: uuid("licencia_id"),
	nombre: text(),
	dependencia: text(),
	estatus: estatusLicenciaInCanonico(),
	fechaVencimiento: date("fecha_vencimiento"),
	diasRestantes: integer("dias_restantes"),
	recordatorioDias: integer("recordatorio_dias"),
	responsable: text(),
	alerta: text(),
	documentoId: uuid("documento_id"),
	documentoNombre: text("documento_nombre"),
}).with({"securityInvoker":true}).as(sql`SELECT l.proyecto_id, l.id AS licencia_id, l.nombre, l.dependencia, l.estatus, l.fecha_vencimiento, l.fecha_vencimiento - CURRENT_DATE AS dias_restantes, l.recordatorio_dias, u.nombre AS responsable, CASE WHEN l.fecha_vencimiento IS NULL THEN 'sin_fecha'::text WHEN l.fecha_vencimiento < CURRENT_DATE THEN 'vencida'::text WHEN l.fecha_vencimiento <= (CURRENT_DATE + l.recordatorio_dias) THEN 'por_vencer'::text ELSE 'vigente'::text END AS alerta, l.documento_id, d.nombre_archivo AS documento_nombre FROM canonico.licencias l LEFT JOIN canonico.usuarios u ON u.id = l.responsable_id LEFT JOIN ingesta.documentos d ON d.id = l.documento_id WHERE l.estatus <> 'no_aplica'::canonico.estatus_licencia`);

export const vTrazabilidadGastosInLectura = lectura.view("v_trazabilidad_gastos", {	gastoId: uuid("gasto_id"),
	proyectoId: uuid("proyecto_id"),
	fecha: date(),
	concepto: text(),
	monto: numeric({ precision: 18, scale:  2 }),
	partida: text(),
	origen: text(),
	nombreArchivo: text("nombre_archivo"),
	hoja: text(),
	fila: text(),
	perfilMapeo: text("perfil_mapeo"),
	perfilVersion: integer("perfil_version"),
	businessKey: text("business_key"),
	partidaId: uuid("partida_id"),
	beneficiario: text(),
	beneficiarioId: uuid("beneficiario_id"),
	contratoId: uuid("contrato_id"),
}).with({"securityInvoker":true}).as(sql`SELECT g.id AS gasto_id, g.proyecto_id, g.fecha, g.concepto, g.monto, p.nombre AS partida, g.origen, d.nombre_archivo, g.fuente_ref ->> 'hoja'::text AS hoja, g.fuente_ref ->> 'fila'::text AS fila, pm.nombre AS perfil_mapeo, pm.version AS perfil_version, g.business_key, g.partida_id, t.nombre AS beneficiario, g.beneficiario_id, g.contrato_id FROM canonico.gastos g JOIN canonico.partidas p ON p.id = g.partida_id LEFT JOIN ingesta.documentos d ON d.id = g.documento_id LEFT JOIN ingesta.perfiles_mapeo pm ON pm.id = g.perfil_id LEFT JOIN canonico.terceros t ON t.id = g.beneficiario_id WHERE g.conocido_hasta IS NULL AND g.vigente_hasta IS NULL`);

export const vCajaPorCuentaInLectura = lectura.view("v_caja_por_cuenta", {	organizacionId: uuid("organizacion_id"),
	proyectoId: uuid("proyecto_id"),
	cuentaId: uuid("cuenta_id"),
	cuenta: text(),
	tipo: tipoCuentaInCanonico(),
	banco: text(),
	moneda: char({ length: 3 }),
	ingresos: numeric(),
	egresos: numeric(),
	saldo: numeric(),
	capital: numeric(),
}).with({"securityInvoker":true}).as(sql`WITH ingresos_por_cuenta AS ( SELECT pagos_recibidos.cuenta_id, pagos_recibidos.proyecto_id, sum(pagos_recibidos.monto) AS ingresos FROM canonico.pagos_recibidos WHERE pagos_recibidos.cuenta_id IS NOT NULL AND pagos_recibidos.cancelado = false AND (COALESCE(pagos_recibidos.forma_pago, ''::text) <> ALL (ARRAY['especie'::text, 'permuta'::text])) GROUP BY pagos_recibidos.cuenta_id, pagos_recibidos.proyecto_id ), egresos_por_cuenta AS ( SELECT gastos.cuenta_id, gastos.proyecto_id, sum(gastos.monto) AS egresos FROM canonico.gastos WHERE gastos.cuenta_id IS NOT NULL AND gastos.vigente_hasta IS NULL AND gastos.conocido_hasta IS NULL GROUP BY gastos.cuenta_id, gastos.proyecto_id ), capital_por_cuenta AS ( SELECT movimientos_capital.cuenta_id, movimientos_capital.proyecto_id, sum( CASE WHEN movimientos_capital.tipo = 'aportacion'::canonico.tipo_movimiento_capital THEN movimientos_capital.monto ELSE - movimientos_capital.monto END) AS capital FROM canonico.movimientos_capital WHERE movimientos_capital.cuenta_id IS NOT NULL GROUP BY movimientos_capital.cuenta_id, movimientos_capital.proyecto_id ), cuentas_con_movimiento AS ( SELECT ingresos_por_cuenta.cuenta_id, ingresos_por_cuenta.proyecto_id FROM ingresos_por_cuenta UNION SELECT egresos_por_cuenta.cuenta_id, egresos_por_cuenta.proyecto_id FROM egresos_por_cuenta UNION SELECT capital_por_cuenta.cuenta_id, capital_por_cuenta.proyecto_id FROM capital_por_cuenta ) SELECT c.organizacion_id, m.proyecto_id, c.id AS cuenta_id, c.nombre AS cuenta, c.tipo, c.banco, c.moneda, COALESCE(i.ingresos, 0::numeric) AS ingresos, COALESCE(e.egresos, 0::numeric) AS egresos, COALESCE(i.ingresos, 0::numeric) - COALESCE(e.egresos, 0::numeric) + COALESCE(k.capital, 0::numeric) AS saldo, COALESCE(k.capital, 0::numeric) AS capital FROM cuentas_con_movimiento m JOIN canonico.cuentas c ON c.id = m.cuenta_id LEFT JOIN ingresos_por_cuenta i ON i.cuenta_id = m.cuenta_id AND i.proyecto_id = m.proyecto_id LEFT JOIN egresos_por_cuenta e ON e.cuenta_id = m.cuenta_id AND e.proyecto_id = m.proyecto_id LEFT JOIN capital_por_cuenta k ON k.cuenta_id = m.cuenta_id AND k.proyecto_id = m.proyecto_id`);

export const vProveedoresInLectura = lectura.view("v_proveedores", {	proyectoId: uuid("proyecto_id"),
	terceroId: uuid("tercero_id"),
	beneficiario: text(),
	rfc: text(),
	esSocio: boolean("es_socio"),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	movimientos: bigint({ mode: "number" }),
	pagado: numeric(),
	primerPago: date("primer_pago"),
	ultimoPago: date("ultimo_pago"),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	partidas: bigint({ mode: "number" }),
	pctDelTotal: numeric("pct_del_total"),
	egresosProyecto: numeric("egresos_proyecto"),
	atribuidoProyecto: numeric("atribuido_proyecto"),
	sinBeneficiarioProyecto: numeric("sin_beneficiario_proyecto"),
}).with({"securityInvoker":true}).as(sql`SELECT g.proyecto_id, g.beneficiario_id AS tercero_id, t.nombre AS beneficiario, t.rfc, t.es_socio, count(*) AS movimientos, sum(g.monto) AS pagado, min(g.fecha) AS primer_pago, max(g.fecha) AS ultimo_pago, count(DISTINCT g.partida_id) AS partidas, round(100.0 * sum(g.monto) / NULLIF(sum(sum(g.monto)) OVER (PARTITION BY g.proyecto_id), 0::numeric), 2) AS pct_del_total, sum(sum(g.monto)) OVER (PARTITION BY g.proyecto_id) AS egresos_proyecto, COALESCE(sum(sum(g.monto)) FILTER (WHERE g.beneficiario_id IS NOT NULL) OVER (PARTITION BY g.proyecto_id), 0::numeric) AS atribuido_proyecto, COALESCE(sum(sum(g.monto)) FILTER (WHERE g.beneficiario_id IS NULL) OVER (PARTITION BY g.proyecto_id), 0::numeric) AS sin_beneficiario_proyecto FROM canonico.gastos g LEFT JOIN canonico.terceros t ON t.id = g.beneficiario_id WHERE g.conocido_hasta IS NULL AND g.vigente_hasta IS NULL GROUP BY g.proyecto_id, g.beneficiario_id, t.nombre, t.rfc, t.es_socio`);

export const vResumenProyectoInLectura = lectura.view("v_resumen_proyecto", {	proyectoId: uuid("proyecto_id"),
	ingresoFirme: numeric("ingreso_firme"),
	ingresoApartado: numeric("ingreso_apartado"),
	ingresoDisponible: numeric("ingreso_disponible"),
	metaVentas: numeric("meta_ventas", { precision: 18, scale:  2 }),
	faltanteParaMeta: numeric("faltante_para_meta"),
	inventarioVsMeta: numeric("inventario_vs_meta"),
	pctFirmeSobreMeta: numeric("pct_firme_sobre_meta"),
	pctCobrado: numeric("pct_cobrado"),
	costoTotal: numeric("costo_total"),
	hayBaseline: boolean("hay_baseline"),
	precioPromedioUnidad: numeric("precio_promedio_unidad"),
	unidadesBreakEven: integer("unidades_break_even"),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	faltanParaBreakEven: bigint("faltan_para_break_even", { mode: "number" }),
	erogadoObra: numeric("erogado_obra"),
	margenSobreObraPct: numeric("margen_sobre_obra_pct"),
	capitalRequerido: numeric("capital_requerido"),
	mesPico: date("mes_pico"),
	capitalAportado: numeric("capital_aportado"),
	capitalComprometido: numeric("capital_comprometido"),
	utilidadProyectada: numeric("utilidad_proyectada"),
	margenProyectadoPct: numeric("margen_proyectado_pct"),
	presupuestadoObra: numeric("presupuestado_obra"),
}).with({"securityInvoker":true}).as(sql`WITH unidades_agg AS ( SELECT v_unidades.proyecto_id, sum(v_unidades.precio_lista) FILTER (WHERE v_unidades.estatus = ANY (ARRAY['vendida'::canonico.estatus_venta, 'escriturada'::canonico.estatus_venta, 'finiquitada'::canonico.estatus_venta])) AS ingreso_firme, sum(v_unidades.precio_lista) FILTER (WHERE v_unidades.estatus = 'apartada'::canonico.estatus_venta) AS ingreso_apartado, sum(v_unidades.precio_lista) FILTER (WHERE v_unidades.estatus = 'disponible'::canonico.estatus_venta) AS ingreso_disponible FROM lectura.v_unidades GROUP BY v_unidades.proyecto_id ), costo_agg AS ( SELECT rp.proyecto_id, sum(rp.presupuestado) AS presupuestado_total, COALESCE(sum(rp.presupuestado) FILTER (WHERE p.naturaleza IS DISTINCT FROM 'financiamiento'::canonico.naturaleza_partida), 0::numeric) AS presupuestado_pl, sum(rp.erogado) FILTER (WHERE p.naturaleza = 'costo_duro'::canonico.naturaleza_partida) AS erogado_obra, sum(rp.presupuestado) FILTER (WHERE p.naturaleza = 'costo_duro'::canonico.naturaleza_partida) AS presupuestado_obra, bool_or(COALESCE(rp.presupuestado, 0::numeric) > 0::numeric) AS hay_baseline FROM lectura.v_real_vs_presupuesto rp JOIN canonico.partidas p ON p.id = rp.partida_id GROUP BY rp.proyecto_id ), capital_agg AS ( SELECT v_capital.proyecto_id, sum(v_capital.capital_comprometido) AS capital_comprometido, sum(v_capital.aportado) AS capital_aportado FROM lectura.v_capital GROUP BY v_capital.proyecto_id ) SELECT v.proyecto_id, COALESCE(ua.ingreso_firme, 0::numeric) AS ingreso_firme, COALESCE(ua.ingreso_apartado, 0::numeric) AS ingreso_apartado, COALESCE(ua.ingreso_disponible, 0::numeric) AS ingreso_disponible, pp.ingresos_totales AS meta_ventas, CASE WHEN pp.ingresos_totales IS NOT NULL THEN GREATEST(0::numeric, pp.ingresos_totales - COALESCE(ua.ingreso_firme, 0::numeric) - COALESCE(ua.ingreso_apartado, 0::numeric)) ELSE NULL::numeric END AS faltante_para_meta, CASE WHEN pp.ingresos_totales IS NOT NULL THEN v.valor_total - pp.ingresos_totales ELSE NULL::numeric END AS inventario_vs_meta, CASE WHEN COALESCE(pp.ingresos_totales, 0::numeric) <> 0::numeric THEN round(100.0 * COALESCE(ua.ingreso_firme, 0::numeric) / pp.ingresos_totales, 2) ELSE NULL::numeric END AS pct_firme_sobre_meta, CASE WHEN COALESCE(v.vendido, 0::numeric) <> 0::numeric THEN round(100.0 * COALESCE(v.cobrado, 0::numeric) / v.vendido, 2) ELSE NULL::numeric END AS pct_cobrado, CASE WHEN canonico.puede_ver_costos(v.proyecto_id) THEN CASE WHEN COALESCE(ca.presupuestado_total, 0::numeric) > 0::numeric THEN ca.presupuestado_pl ELSE pyl.egresos_totales END ELSE NULL::numeric END AS costo_total, COALESCE(ca.hay_baseline, false) AS hay_baseline, CASE WHEN COALESCE(iv.unidades_venta, 0::bigint) > 0 THEN round(v.valor_total / iv.unidades_venta::numeric, 2) ELSE NULL::numeric END AS precio_promedio_unidad, CASE WHEN canonico.puede_ver_costos(v.proyecto_id) AND COALESCE(iv.unidades_venta, 0::bigint) > 0 AND v.valor_total > 0::numeric THEN ceil( CASE WHEN COALESCE(ca.presupuestado_total, 0::numeric) > 0::numeric THEN ca.presupuestado_pl ELSE pyl.egresos_totales END / (v.valor_total / iv.unidades_venta::numeric))::integer ELSE NULL::integer END AS unidades_break_even, CASE WHEN canonico.puede_ver_costos(v.proyecto_id) AND COALESCE(iv.unidades_venta, 0::bigint) > 0 AND v.valor_total > 0::numeric THEN GREATEST(0::bigint, ceil( CASE WHEN COALESCE(ca.presupuestado_total, 0::numeric) > 0::numeric THEN ca.presupuestado_pl ELSE pyl.egresos_totales END / (v.valor_total / iv.unidades_venta::numeric))::integer - COALESCE(iv.vendidas, 0::bigint)) ELSE NULL::bigint END AS faltan_para_break_even, CASE WHEN canonico.puede_ver_costos(v.proyecto_id) THEN ca.erogado_obra ELSE NULL::numeric END AS erogado_obra, CASE WHEN canonico.puede_ver_costos(v.proyecto_id) THEN CASE WHEN COALESCE(ca.presupuestado_total, 0::numeric) > 0::numeric THEN CASE WHEN COALESCE(ca.presupuestado_obra, 0::numeric) <> 0::numeric THEN round(100.0 * (v.valor_total - ca.presupuestado_pl) / ca.presupuestado_obra, 2) ELSE NULL::numeric END WHEN COALESCE(ca.erogado_obra, 0::numeric) <> 0::numeric THEN round(100.0 * pyl.utilidad_neta / ca.erogado_obra, 2) ELSE NULL::numeric END ELSE NULL::numeric END AS margen_sobre_obra_pct, CASE WHEN pico.mes IS NOT NULL THEN abs(LEAST(0::numeric, pico.acumulado_operativo)) ELSE NULL::numeric END AS capital_requerido, pico.mes AS mes_pico, cap.capital_aportado, cap.capital_comprometido, CASE WHEN canonico.puede_ver_costos(v.proyecto_id) THEN CASE WHEN COALESCE(ca.presupuestado_total, 0::numeric) > 0::numeric THEN v.valor_total - ca.presupuestado_pl ELSE pyl.utilidad_neta END ELSE NULL::numeric END AS utilidad_proyectada, CASE WHEN canonico.puede_ver_costos(v.proyecto_id) AND v.valor_total <> 0::numeric THEN CASE WHEN COALESCE(ca.presupuestado_total, 0::numeric) > 0::numeric THEN round(100.0 * (v.valor_total - ca.presupuestado_pl) / v.valor_total, 4) ELSE pyl.margen_pct END ELSE NULL::numeric END AS margen_proyectado_pct, CASE WHEN canonico.puede_ver_costos(v.proyecto_id) THEN ca.presupuestado_obra ELSE NULL::numeric END AS presupuestado_obra FROM lectura.v_valor_proyecto v JOIN lectura.v_pyl pyl ON pyl.proyecto_id = v.proyecto_id LEFT JOIN lectura.v_inventario iv ON iv.proyecto_id = v.proyecto_id LEFT JOIN unidades_agg ua ON ua.proyecto_id = v.proyecto_id LEFT JOIN canonico.proforma_parametrico pp ON pp.proyecto_id = v.proyecto_id LEFT JOIN costo_agg ca ON ca.proyecto_id = v.proyecto_id LEFT JOIN capital_agg cap ON cap.proyecto_id = v.proyecto_id LEFT JOIN LATERAL ( SELECT fm.mes, fm.acumulado_operativo FROM lectura.v_flujo_mensual_acumulado fm WHERE fm.proyecto_id = v.proyecto_id ORDER BY fm.acumulado_operativo, fm.mes LIMIT 1) pico ON true`);

export const vContratosObraInLectura = lectura.view("v_contratos_obra", {	contratoId: uuid("contrato_id"),
	proyectoId: uuid("proyecto_id"),
	terceroId: uuid("tercero_id"),
	contratista: text(),
	partidaId: uuid("partida_id"),
	partida: text(),
	codigo: text(),
	descripcion: text(),
	contratado: numeric({ precision: 18, scale:  2 }),
	anticipoPct: numeric("anticipo_pct", { precision: 5, scale:  2 }),
	retencionPct: numeric("retencion_pct", { precision: 5, scale:  2 }),
	fechaFirma: date("fecha_firma"),
	fechaInicio: date("fecha_inicio"),
	fechaFinPactada: date("fecha_fin_pactada"),
	estatus: estatusContratoInCanonico(),
	pagado: numeric(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	movimientos: bigint({ mode: "number" }),
	saldo: numeric(),
	pctEjercido: numeric("pct_ejercido"),
	nota: text(),
	documentoId: uuid("documento_id"),
	documentoNombre: text("documento_nombre"),
}).with({"securityInvoker":true}).as(sql`SELECT c.id AS contrato_id, c.proyecto_id, c.tercero_id, t.nombre AS contratista, c.partida_id, p.nombre AS partida, c.codigo, c.descripcion, c.monto_contratado AS contratado, c.anticipo_pct, c.retencion_pct, c.fecha_firma, c.fecha_inicio, c.fecha_fin_pactada, c.estatus, COALESCE(pagos.pagado, 0::numeric) AS pagado, COALESCE(pagos.movimientos, 0::bigint) AS movimientos, c.monto_contratado - COALESCE(pagos.pagado, 0::numeric) AS saldo, round(100.0 * COALESCE(pagos.pagado, 0::numeric) / NULLIF(c.monto_contratado, 0::numeric), 2) AS pct_ejercido, c.nota, c.documento_id, d.nombre_archivo AS documento_nombre FROM canonico.contratos_obra c JOIN canonico.terceros t ON t.id = c.tercero_id JOIN canonico.partidas p ON p.id = c.partida_id LEFT JOIN ingesta.documentos d ON d.id = c.documento_id LEFT JOIN LATERAL ( SELECT sum(g.monto) AS pagado, count(*) AS movimientos FROM canonico.gastos g WHERE g.contrato_id = c.id AND g.conocido_hasta IS NULL AND g.vigente_hasta IS NULL) pagos ON true WHERE c.conocido_hasta IS NULL AND c.vigente_hasta IS NULL`);

export const vTotalesDeCorridaInLectura = lectura.view("v_totales_de_corrida", {	proyectoId: uuid("proyecto_id"),
	corridaId: uuid("corrida_id"),
	hoja: text(),
	destino: text(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	renglones: bigint({ mode: "number" }),
	monto: numeric(),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	sinMonto: bigint("sin_monto", { mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	pendientes: bigint({ mode: "number" }),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	descartados: bigint({ mode: "number" }),
}).with({"securityInvoker":true}).as(sql`WITH renglon AS ( SELECT r.proyecto_id, r.corrida_id, r.hoja, r.destino, r.estado, (r.propuesta ->> 'monto'::text) ~ '^-?[0-9]+(\.[0-9]+)?$'::text AS tiene_monto, CASE WHEN (r.propuesta ->> 'monto'::text) ~ '^-?[0-9]+(\.[0-9]+)?$'::text THEN (r.propuesta ->> 'monto'::text)::numeric ELSE NULL::numeric END AS monto FROM ingesta.renglones r ) SELECT proyecto_id, corrida_id, hoja, destino, count(*) FILTER (WHERE estado <> 'descartado'::text) AS renglones, COALESCE(sum(monto) FILTER (WHERE estado <> 'descartado'::text), 0::numeric) AS monto, count(*) FILTER (WHERE estado <> 'descartado'::text AND NOT COALESCE(tiene_monto, false)) AS sin_monto, count(*) FILTER (WHERE estado = 'propuesto'::text) AS pendientes, count(*) FILTER (WHERE estado = 'descartado'::text) AS descartados FROM renglon GROUP BY proyecto_id, corrida_id, hoja, destino`);

export const vFlujoMensualAcumuladoInLectura = lectura.view("v_flujo_mensual_acumulado", {	proyectoId: uuid("proyecto_id"),
	mes: date(),
	ingresos: numeric(),
	egresos: numeric(),
	neto: numeric(),
	acumulado: numeric(),
	acumuladoOperativo: numeric("acumulado_operativo"),
}).with({"securityInvoker":true}).as(sql`WITH por_mes AS ( SELECT v_flujo_mensual.proyecto_id, v_flujo_mensual.mes, sum(v_flujo_mensual.monto) FILTER (WHERE v_flujo_mensual.monto > 0::numeric) AS ingresos, sum(v_flujo_mensual.monto) FILTER (WHERE v_flujo_mensual.monto < 0::numeric) AS egresos, sum(v_flujo_mensual.monto) AS neto, sum(v_flujo_mensual.monto) FILTER (WHERE v_flujo_mensual.concepto = ANY (ARRAY['cobranza'::text, 'egreso_operativo'::text])) AS neto_operativo FROM lectura.v_flujo_mensual GROUP BY v_flujo_mensual.proyecto_id, v_flujo_mensual.mes ) SELECT proyecto_id, mes, COALESCE(ingresos, 0::numeric) AS ingresos, COALESCE(egresos, 0::numeric) AS egresos, neto, sum(neto) OVER (PARTITION BY proyecto_id ORDER BY mes ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW) AS acumulado, sum(COALESCE(neto_operativo, 0::numeric)) OVER (PARTITION BY proyecto_id ORDER BY mes ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW) AS acumulado_operativo FROM por_mes`);

export const vCobranzaUnidadInLectura = lectura.view("v_cobranza_unidad", {	proyectoId: uuid("proyecto_id"),
	unidadVentaId: uuid("unidad_venta_id"),
	etiqueta: text(),
	estatus: estatusVentaInCanonico(),
	cliente: text(),
	precioLista: numeric("precio_lista", { precision: 18, scale:  6 }),
	cobrado: numeric(),
	porCobrar: numeric("por_cobrar"),
	// You can use { mode: "bigint" } if numbers are exceeding js number limitations
	unidadesFisicas: bigint("unidades_fisicas", { mode: "number" }),
	avancePct: numeric("avance_pct"),
	pactadoTotal: numeric("pactado_total"),
	debiaAHoy: numeric("debia_a_hoy"),
	diferencia: numeric(),
	tieneContrato: boolean("tiene_contrato"),
	cobradoEspecie: numeric("cobrado_especie"),
}).with({"securityInvoker":true}).as(sql`SELECT u.proyecto_id, u.unidad_venta_id, u.etiqueta, u.estatus, u.cliente, u.precio_lista, u.cobrado, u.por_cobrar, u.unidades_fisicas, round(100.0 * (u.cobrado + COALESCE(e.cobrado_especie, 0::numeric)) / NULLIF(u.precio_lista, 0::numeric), 2) AS avance_pct, p.pactado_total, p.debia_a_hoy, CASE WHEN p.debia_a_hoy IS NULL THEN NULL::numeric ELSE u.cobrado + COALESCE(e.cobrado_especie, 0::numeric) - p.debia_a_hoy END AS diferencia, COALESCE(d.tiene_contrato, false) AS tiene_contrato, COALESCE(e.cobrado_especie, 0::numeric) AS cobrado_especie FROM lectura.v_unidades u LEFT JOIN LATERAL ( SELECT sum(pr.monto) AS cobrado_especie FROM canonico.pagos_recibidos pr WHERE pr.unidad_venta_id = u.unidad_venta_id AND NOT pr.cancelado AND (pr.forma_pago = ANY (ARRAY['especie'::text, 'permuta'::text]))) e ON true LEFT JOIN LATERAL ( SELECT sum(pl.monto) AS pactado_total, COALESCE(sum(pl.monto) FILTER (WHERE pl.fecha_programada <= CURRENT_DATE), 0::numeric) AS debia_a_hoy FROM canonico.plan_pagos pl WHERE pl.unidad_venta_id = u.unidad_venta_id AND pl.conocido_hasta IS NULL AND pl.vigente_hasta IS NULL HAVING count(*) > 0) p ON true LEFT JOIN LATERAL ( SELECT true AS tiene_contrato FROM ingesta.documentos d_1 WHERE d_1.unidad_venta_id = u.unidad_venta_id AND d_1.categoria = 'documento'::ingesta.categoria_medio LIMIT 1) d ON true`);

export const vEstadoCuentaUnidadInLectura = lectura.view("v_estado_cuenta_unidad", {	proyectoId: uuid("proyecto_id"),
	unidadVentaId: uuid("unidad_venta_id"),
	planPagoId: uuid("plan_pago_id"),
	numeroPago: integer("numero_pago"),
	concepto: conceptoCobroInCanonico(),
	monto: numeric({ precision: 18, scale:  2 }),
	fechaProgramada: date("fecha_programada"),
	vencido: boolean(),
	cubierto: numeric(),
	pendiente: numeric(),
	estado: text(),
}).with({"securityInvoker":true}).as(sql`WITH pactado AS ( SELECT pl.proyecto_id, pl.unidad_venta_id, pl.id AS plan_pago_id, pl.numero_pago, pl.concepto, pl.monto, pl.fecha_programada, COALESCE(sum(pl.monto) OVER (PARTITION BY pl.unidad_venta_id ORDER BY pl.fecha_programada, pl.numero_pago, pl.id ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING), 0::numeric) AS acumulado_antes FROM canonico.plan_pagos pl WHERE pl.conocido_hasta IS NULL AND pl.vigente_hasta IS NULL ), cobrado AS ( SELECT pr.unidad_venta_id, sum(pr.monto) AS cobrado FROM canonico.pagos_recibidos pr WHERE NOT pr.cancelado GROUP BY pr.unidad_venta_id ), aplicado AS ( SELECT p.proyecto_id, p.unidad_venta_id, p.plan_pago_id, p.numero_pago, p.concepto, p.monto, p.fecha_programada, p.acumulado_antes, GREATEST(0::numeric, LEAST(p.monto, COALESCE(c.cobrado, 0::numeric) - p.acumulado_antes)) AS cubierto FROM pactado p LEFT JOIN cobrado c ON c.unidad_venta_id = p.unidad_venta_id ) SELECT proyecto_id, unidad_venta_id, plan_pago_id, numero_pago, concepto, monto, fecha_programada, fecha_programada <= CURRENT_DATE AS vencido, cubierto, monto - cubierto AS pendiente, CASE WHEN cubierto >= monto THEN 'cubierto'::text WHEN cubierto > 0::numeric THEN 'parcial'::text ELSE 'pendiente'::text END AS estado FROM aplicado a`);

// <<< normalizar-pull.mjs
/**
 * `auth.users` de Supabase, declarada al mínimo: solo `id`, que es lo único
 * que necesita la llave foránea de `canonico.usuarios`. Ver el encabezado de
 * lib/db/normalizar-pull.mjs para por qué no sale de la introspección.
 *
 * No la consultes. La identidad la resuelve @supabase/ssr, no Drizzle.
 */
export const usersInAuth = auth.table("users", {
	id: uuid().primaryKey().notNull(),
});

/** Alias: el esquema generado referencia `users` a secas en la llave foránea. */
const users = usersInAuth;
