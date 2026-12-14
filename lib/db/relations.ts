import { relations } from "drizzle-orm/relations";
import { organizacionesInCanonico, reglasRuteoInIngesta, perfilesMapeoInIngesta, fachadasInCanonico, proyectosInCanonico, usuariosInCanonico, unidadesVentaInCanonico, tercerosInCanonico, documentosInIngesta, proyectoAccesoInCanonico, usersInAuth, partidasInCanonico, cuentasInCanonico, planPagosInCanonico, gastosInCanonico, contratosObraInCanonico, unidadesInCanonico, cuentaAliasInCanonico, inversionistasInCanonico, comisionesInCanonico, traspasosInternosInCanonico, supuestosProyectoInCanonico, pagosRecibidosInCanonico, corridasInIngesta, renglonesInIngesta, avanceObraInCanonico, proformaParametricoInCanonico, tercerosCuentasBancariasInCanonico, telegramVinculacionesInCanonico, telegramConsultasInCanonico, documentoTextoInIngesta, asistenteInstruccionesInCanonico, presupuestoInCanonico, prestamosInCanonico, movimientosCapitalInCanonico, prestamoMovimientosInCanonico, licenciasInCanonico, proyectoEstatusHistorialInCanonico, proyectoFichaInCanonico, unidadVentaComponenteInCanonico } from "./schema";

export const reglasRuteoInIngestaRelations = relations(reglasRuteoInIngesta, ({one}) => ({
	organizacionesInCanonico: one(organizacionesInCanonico, {
		fields: [reglasRuteoInIngesta.organizacionId],
		references: [organizacionesInCanonico.id]
	}),
	perfilesMapeoInIngesta: one(perfilesMapeoInIngesta, {
		fields: [reglasRuteoInIngesta.perfilId],
		references: [perfilesMapeoInIngesta.id]
	}),
}));

export const organizacionesInCanonicoRelations = relations(organizacionesInCanonico, ({many}) => ({
	reglasRuteoInIngestas: many(reglasRuteoInIngesta),
	fachadasInCanonicos: many(fachadasInCanonico),
	unidadesVentaInCanonicos: many(unidadesVentaInCanonico),
	usuariosInCanonicos: many(usuariosInCanonico),
	partidasInCanonicos: many(partidasInCanonico),
	cuentasInCanonicos: many(cuentasInCanonico),
	planPagosInCanonicos: many(planPagosInCanonico),
	gastosInCanonicos: many(gastosInCanonico),
	proyectosInCanonicos: many(proyectosInCanonico),
	unidadesInCanonicos: many(unidadesInCanonico),
	cuentaAliasInCanonicos: many(cuentaAliasInCanonico),
	tercerosInCanonicos: many(tercerosInCanonico),
	inversionistasInCanonicos: many(inversionistasInCanonico),
	comisionesInCanonicos: many(comisionesInCanonico),
	traspasosInternosInCanonicos: many(traspasosInternosInCanonico),
	supuestosProyectoInCanonicos: many(supuestosProyectoInCanonico),
	pagosRecibidosInCanonicos: many(pagosRecibidosInCanonico),
	renglonesInIngestas: many(renglonesInIngesta),
	documentosInIngestas: many(documentosInIngesta),
	perfilesMapeoInIngestas: many(perfilesMapeoInIngesta),
	avanceObraInCanonicos: many(avanceObraInCanonico),
	proformaParametricoInCanonicos: many(proformaParametricoInCanonico),
	tercerosCuentasBancariasInCanonicos: many(tercerosCuentasBancariasInCanonico),
	documentoTextoInIngestas: many(documentoTextoInIngesta),
	asistenteInstruccionesInCanonicos: many(asistenteInstruccionesInCanonico),
	presupuestoInCanonicos: many(presupuestoInCanonico),
	prestamosInCanonicos: many(prestamosInCanonico),
	movimientosCapitalInCanonicos: many(movimientosCapitalInCanonico),
	prestamoMovimientosInCanonicos: many(prestamoMovimientosInCanonico),
	licenciasInCanonicos: many(licenciasInCanonico),
	contratosObraInCanonicos: many(contratosObraInCanonico),
	corridasInIngestas: many(corridasInIngesta),
	proyectoEstatusHistorialInCanonicos: many(proyectoEstatusHistorialInCanonico),
	proyectoFichaInCanonicos: many(proyectoFichaInCanonico),
}));

export const perfilesMapeoInIngestaRelations = relations(perfilesMapeoInIngesta, ({one, many}) => ({
	reglasRuteoInIngestas: many(reglasRuteoInIngesta),
	unidadesVentaInCanonicos: many(unidadesVentaInCanonico),
	gastosInCanonicos: many(gastosInCanonico),
	traspasosInternosInCanonicos: many(traspasosInternosInCanonico),
	pagosRecibidosInCanonicos: many(pagosRecibidosInCanonico),
	usuariosInCanonico: one(usuariosInCanonico, {
		fields: [perfilesMapeoInIngesta.aprobadoPor],
		references: [usuariosInCanonico.id]
	}),
	organizacionesInCanonico: one(organizacionesInCanonico, {
		fields: [perfilesMapeoInIngesta.organizacionId],
		references: [organizacionesInCanonico.id]
	}),
	movimientosCapitalInCanonicos: many(movimientosCapitalInCanonico),
	prestamoMovimientosInCanonicos: many(prestamoMovimientosInCanonico),
	corridasInIngestas: many(corridasInIngesta),
}));

export const fachadasInCanonicoRelations = relations(fachadasInCanonico, ({one}) => ({
	organizacionesInCanonico: one(organizacionesInCanonico, {
		fields: [fachadasInCanonico.organizacionId],
		references: [organizacionesInCanonico.id]
	}),
	proyectosInCanonico: one(proyectosInCanonico, {
		fields: [fachadasInCanonico.proyectoId],
		references: [proyectosInCanonico.id]
	}),
}));

export const proyectosInCanonicoRelations = relations(proyectosInCanonico, ({one, many}) => ({
	fachadasInCanonicos: many(fachadasInCanonico),
	unidadesVentaInCanonicos: many(unidadesVentaInCanonico),
	proyectoAccesoInCanonicos: many(proyectoAccesoInCanonico),
	planPagosInCanonicos: many(planPagosInCanonico),
	gastosInCanonicos: many(gastosInCanonico),
	organizacionesInCanonico: one(organizacionesInCanonico, {
		fields: [proyectosInCanonico.organizacionId],
		references: [organizacionesInCanonico.id]
	}),
	unidadesInCanonicos: many(unidadesInCanonico),
	inversionistasInCanonicos: many(inversionistasInCanonico),
	comisionesInCanonicos: many(comisionesInCanonico),
	traspasosInternosInCanonicos: many(traspasosInternosInCanonico),
	supuestosProyectoInCanonicos: many(supuestosProyectoInCanonico),
	pagosRecibidosInCanonicos: many(pagosRecibidosInCanonico),
	documentosInIngestas: many(documentosInIngesta),
	avanceObraInCanonicos: many(avanceObraInCanonico),
	proformaParametricoInCanonicos: many(proformaParametricoInCanonico),
	telegramVinculacionesInCanonicos: many(telegramVinculacionesInCanonico),
	telegramConsultasInCanonicos: many(telegramConsultasInCanonico),
	documentoTextoInIngestas: many(documentoTextoInIngesta),
	presupuestoInCanonicos: many(presupuestoInCanonico),
	prestamosInCanonicos: many(prestamosInCanonico),
	movimientosCapitalInCanonicos: many(movimientosCapitalInCanonico),
	prestamoMovimientosInCanonicos: many(prestamoMovimientosInCanonico),
	licenciasInCanonicos: many(licenciasInCanonico),
	contratosObraInCanonicos: many(contratosObraInCanonico),
	corridasInIngestas: many(corridasInIngesta),
	proyectoEstatusHistorialInCanonicos: many(proyectoEstatusHistorialInCanonico),
	proyectoFichaInCanonicos: many(proyectoFichaInCanonico),
}));

export const unidadesVentaInCanonicoRelations = relations(unidadesVentaInCanonico, ({one, many}) => ({
	usuariosInCanonico: one(usuariosInCanonico, {
		fields: [unidadesVentaInCanonico.actualizadoPor],
		references: [usuariosInCanonico.id]
	}),
	tercerosInCanonico: one(tercerosInCanonico, {
		fields: [unidadesVentaInCanonico.clienteId],
		references: [tercerosInCanonico.id]
	}),
	documentosInIngesta: one(documentosInIngesta, {
		fields: [unidadesVentaInCanonico.documentoId],
		references: [documentosInIngesta.id],
		relationName: "unidadesVentaInCanonico_documentoId_documentosInIngesta_id"
	}),
	organizacionesInCanonico: one(organizacionesInCanonico, {
		fields: [unidadesVentaInCanonico.organizacionId],
		references: [organizacionesInCanonico.id]
	}),
	perfilesMapeoInIngesta: one(perfilesMapeoInIngesta, {
		fields: [unidadesVentaInCanonico.perfilId],
		references: [perfilesMapeoInIngesta.id]
	}),
	proyectosInCanonico: one(proyectosInCanonico, {
		fields: [unidadesVentaInCanonico.proyectoId],
		references: [proyectosInCanonico.id]
	}),
	planPagosInCanonicos: many(planPagosInCanonico),
	comisionesInCanonicos: many(comisionesInCanonico),
	pagosRecibidosInCanonicos: many(pagosRecibidosInCanonico),
	documentosInIngestas: many(documentosInIngesta, {
		relationName: "documentosInIngesta_unidadVentaId_unidadesVentaInCanonico_id"
	}),
	unidadVentaComponenteInCanonicos: many(unidadVentaComponenteInCanonico),
}));

export const usuariosInCanonicoRelations = relations(usuariosInCanonico, ({one, many}) => ({
	unidadesVentaInCanonicos: many(unidadesVentaInCanonico),
	proyectoAccesoInCanonicos: many(proyectoAccesoInCanonico),
	usersInAuth: one(usersInAuth, {
		fields: [usuariosInCanonico.id],
		references: [usersInAuth.id]
	}),
	organizacionesInCanonico: one(organizacionesInCanonico, {
		fields: [usuariosInCanonico.organizacionId],
		references: [organizacionesInCanonico.id]
	}),
	gastosInCanonicos: many(gastosInCanonico),
	pagosRecibidosInCanonicos: many(pagosRecibidosInCanonico),
	renglonesInIngestas: many(renglonesInIngesta),
	documentosInIngestas: many(documentosInIngesta),
	perfilesMapeoInIngestas: many(perfilesMapeoInIngesta),
	proformaParametricoInCanonicos: many(proformaParametricoInCanonico),
	tercerosCuentasBancariasInCanonicos: many(tercerosCuentasBancariasInCanonico),
	telegramVinculacionesInCanonicos: many(telegramVinculacionesInCanonico),
	asistenteInstruccionesInCanonicos: many(asistenteInstruccionesInCanonico),
	licenciasInCanonicos: many(licenciasInCanonico),
	contratosObraInCanonicos: many(contratosObraInCanonico),
	corridasInIngestas: many(corridasInIngesta),
	proyectoEstatusHistorialInCanonicos: many(proyectoEstatusHistorialInCanonico),
	proyectoFichaInCanonicos: many(proyectoFichaInCanonico),
}));

export const tercerosInCanonicoRelations = relations(tercerosInCanonico, ({one, many}) => ({
	unidadesVentaInCanonicos: many(unidadesVentaInCanonico),
	planPagosInCanonicos: many(planPagosInCanonico),
	gastosInCanonicos: many(gastosInCanonico),
	organizacionesInCanonico: one(organizacionesInCanonico, {
		fields: [tercerosInCanonico.organizacionId],
		references: [organizacionesInCanonico.id]
	}),
	inversionistasInCanonicos: many(inversionistasInCanonico),
	comisionesInCanonicos: many(comisionesInCanonico),
	traspasosInternosInCanonicos: many(traspasosInternosInCanonico),
	pagosRecibidosInCanonicos: many(pagosRecibidosInCanonico),
	tercerosCuentasBancariasInCanonicos: many(tercerosCuentasBancariasInCanonico),
	prestamosInCanonicos: many(prestamosInCanonico),
	movimientosCapitalInCanonicos: many(movimientosCapitalInCanonico),
	contratosObraInCanonicos: many(contratosObraInCanonico),
}));

export const documentosInIngestaRelations = relations(documentosInIngesta, ({one, many}) => ({
	unidadesVentaInCanonicos: many(unidadesVentaInCanonico, {
		relationName: "unidadesVentaInCanonico_documentoId_documentosInIngesta_id"
	}),
	planPagosInCanonicos: many(planPagosInCanonico),
	gastosInCanonicos: many(gastosInCanonico),
	comisionesInCanonicos: many(comisionesInCanonico),
	traspasosInternosInCanonicos: many(traspasosInternosInCanonico),
	pagosRecibidosInCanonicos: many(pagosRecibidosInCanonico),
	organizacionesInCanonico: one(organizacionesInCanonico, {
		fields: [documentosInIngesta.organizacionId],
		references: [organizacionesInCanonico.id]
	}),
	proyectosInCanonico: one(proyectosInCanonico, {
		fields: [documentosInIngesta.proyectoId],
		references: [proyectosInCanonico.id]
	}),
	usuariosInCanonico: one(usuariosInCanonico, {
		fields: [documentosInIngesta.subidoPor],
		references: [usuariosInCanonico.id]
	}),
	unidadesVentaInCanonico: one(unidadesVentaInCanonico, {
		fields: [documentosInIngesta.unidadVentaId],
		references: [unidadesVentaInCanonico.id],
		relationName: "documentosInIngesta_unidadVentaId_unidadesVentaInCanonico_id"
	}),
	proformaParametricoInCanonicos: many(proformaParametricoInCanonico),
	documentoTextoInIngestas: many(documentoTextoInIngesta),
	presupuestoInCanonicos: many(presupuestoInCanonico),
	movimientosCapitalInCanonicos: many(movimientosCapitalInCanonico),
	prestamoMovimientosInCanonicos: many(prestamoMovimientosInCanonico),
	licenciasInCanonicos: many(licenciasInCanonico),
	contratosObraInCanonicos: many(contratosObraInCanonico),
	corridasInIngestas: many(corridasInIngesta),
	proyectoFichaInCanonicos: many(proyectoFichaInCanonico),
}));

export const proyectoAccesoInCanonicoRelations = relations(proyectoAccesoInCanonico, ({one}) => ({
	proyectosInCanonico: one(proyectosInCanonico, {
		fields: [proyectoAccesoInCanonico.proyectoId],
		references: [proyectosInCanonico.id]
	}),
	usuariosInCanonico: one(usuariosInCanonico, {
		fields: [proyectoAccesoInCanonico.usuarioId],
		references: [usuariosInCanonico.id]
	}),
}));

export const usersInAuthRelations = relations(usersInAuth, ({many}) => ({
	usuariosInCanonicos: many(usuariosInCanonico),
}));

export const partidasInCanonicoRelations = relations(partidasInCanonico, ({one, many}) => ({
	organizacionesInCanonico: one(organizacionesInCanonico, {
		fields: [partidasInCanonico.organizacionId],
		references: [organizacionesInCanonico.id]
	}),
	partidasInCanonico: one(partidasInCanonico, {
		fields: [partidasInCanonico.padreId],
		references: [partidasInCanonico.id],
		relationName: "partidasInCanonico_padreId_partidasInCanonico_id"
	}),
	partidasInCanonicos: many(partidasInCanonico, {
		relationName: "partidasInCanonico_padreId_partidasInCanonico_id"
	}),
	gastosInCanonicos_partidaFiscalId: many(gastosInCanonico, {
		relationName: "gastosInCanonico_partidaFiscalId_partidasInCanonico_id"
	}),
	gastosInCanonicos_partidaId: many(gastosInCanonico, {
		relationName: "gastosInCanonico_partidaId_partidasInCanonico_id"
	}),
	presupuestoInCanonicos: many(presupuestoInCanonico),
	contratosObraInCanonicos: many(contratosObraInCanonico),
}));

export const cuentasInCanonicoRelations = relations(cuentasInCanonico, ({one, many}) => ({
	organizacionesInCanonico: one(organizacionesInCanonico, {
		fields: [cuentasInCanonico.organizacionId],
		references: [organizacionesInCanonico.id]
	}),
	gastosInCanonicos: many(gastosInCanonico),
	cuentaAliasInCanonicos: many(cuentaAliasInCanonico),
	traspasosInternosInCanonicos_cuentaDestinoId: many(traspasosInternosInCanonico, {
		relationName: "traspasosInternosInCanonico_cuentaDestinoId_cuentasInCanonico_id"
	}),
	traspasosInternosInCanonicos_cuentaOrigenId: many(traspasosInternosInCanonico, {
		relationName: "traspasosInternosInCanonico_cuentaOrigenId_cuentasInCanonico_id"
	}),
	pagosRecibidosInCanonicos: many(pagosRecibidosInCanonico),
	movimientosCapitalInCanonicos: many(movimientosCapitalInCanonico),
	prestamoMovimientosInCanonicos: many(prestamoMovimientosInCanonico),
}));

export const planPagosInCanonicoRelations = relations(planPagosInCanonico, ({one, many}) => ({
	tercerosInCanonico: one(tercerosInCanonico, {
		fields: [planPagosInCanonico.clienteId],
		references: [tercerosInCanonico.id]
	}),
	documentosInIngesta: one(documentosInIngesta, {
		fields: [planPagosInCanonico.documentoId],
		references: [documentosInIngesta.id]
	}),
	organizacionesInCanonico: one(organizacionesInCanonico, {
		fields: [planPagosInCanonico.organizacionId],
		references: [organizacionesInCanonico.id]
	}),
	proyectosInCanonico: one(proyectosInCanonico, {
		fields: [planPagosInCanonico.proyectoId],
		references: [proyectosInCanonico.id]
	}),
	planPagosInCanonico: one(planPagosInCanonico, {
		fields: [planPagosInCanonico.reemplazaA],
		references: [planPagosInCanonico.id],
		relationName: "planPagosInCanonico_reemplazaA_planPagosInCanonico_id"
	}),
	planPagosInCanonicos: many(planPagosInCanonico, {
		relationName: "planPagosInCanonico_reemplazaA_planPagosInCanonico_id"
	}),
	unidadesVentaInCanonico: one(unidadesVentaInCanonico, {
		fields: [planPagosInCanonico.unidadVentaId],
		references: [unidadesVentaInCanonico.id]
	}),
	pagosRecibidosInCanonicos: many(pagosRecibidosInCanonico),
}));

export const gastosInCanonicoRelations = relations(gastosInCanonico, ({one, many}) => ({
	tercerosInCanonico: one(tercerosInCanonico, {
		fields: [gastosInCanonico.beneficiarioId],
		references: [tercerosInCanonico.id]
	}),
	contratosObraInCanonico: one(contratosObraInCanonico, {
		fields: [gastosInCanonico.proyectoId],
		references: [contratosObraInCanonico.id]
	}),
	usuariosInCanonico: one(usuariosInCanonico, {
		fields: [gastosInCanonico.creadoPor],
		references: [usuariosInCanonico.id]
	}),
	cuentasInCanonico: one(cuentasInCanonico, {
		fields: [gastosInCanonico.cuentaId],
		references: [cuentasInCanonico.id]
	}),
	documentosInIngesta: one(documentosInIngesta, {
		fields: [gastosInCanonico.documentoId],
		references: [documentosInIngesta.id]
	}),
	organizacionesInCanonico: one(organizacionesInCanonico, {
		fields: [gastosInCanonico.organizacionId],
		references: [organizacionesInCanonico.id]
	}),
	partidasInCanonico_partidaFiscalId: one(partidasInCanonico, {
		fields: [gastosInCanonico.partidaFiscalId],
		references: [partidasInCanonico.id],
		relationName: "gastosInCanonico_partidaFiscalId_partidasInCanonico_id"
	}),
	partidasInCanonico_partidaId: one(partidasInCanonico, {
		fields: [gastosInCanonico.partidaId],
		references: [partidasInCanonico.id],
		relationName: "gastosInCanonico_partidaId_partidasInCanonico_id"
	}),
	perfilesMapeoInIngesta: one(perfilesMapeoInIngesta, {
		fields: [gastosInCanonico.perfilId],
		references: [perfilesMapeoInIngesta.id]
	}),
	proyectosInCanonico: one(proyectosInCanonico, {
		fields: [gastosInCanonico.proyectoId],
		references: [proyectosInCanonico.id]
	}),
	gastosInCanonico: one(gastosInCanonico, {
		fields: [gastosInCanonico.reemplazaA],
		references: [gastosInCanonico.id],
		relationName: "gastosInCanonico_reemplazaA_gastosInCanonico_id"
	}),
	gastosInCanonicos: many(gastosInCanonico, {
		relationName: "gastosInCanonico_reemplazaA_gastosInCanonico_id"
	}),
	comisionesInCanonicos: many(comisionesInCanonico),
	avanceObraInCanonicos: many(avanceObraInCanonico),
}));

export const contratosObraInCanonicoRelations = relations(contratosObraInCanonico, ({one, many}) => ({
	gastosInCanonicos: many(gastosInCanonico),
	usuariosInCanonico: one(usuariosInCanonico, {
		fields: [contratosObraInCanonico.creadoPor],
		references: [usuariosInCanonico.id]
	}),
	documentosInIngesta: one(documentosInIngesta, {
		fields: [contratosObraInCanonico.documentoId],
		references: [documentosInIngesta.id]
	}),
	organizacionesInCanonico: one(organizacionesInCanonico, {
		fields: [contratosObraInCanonico.organizacionId],
		references: [organizacionesInCanonico.id]
	}),
	partidasInCanonico: one(partidasInCanonico, {
		fields: [contratosObraInCanonico.partidaId],
		references: [partidasInCanonico.id]
	}),
	proyectosInCanonico: one(proyectosInCanonico, {
		fields: [contratosObraInCanonico.proyectoId],
		references: [proyectosInCanonico.id]
	}),
	contratosObraInCanonico: one(contratosObraInCanonico, {
		fields: [contratosObraInCanonico.reemplazaA],
		references: [contratosObraInCanonico.id],
		relationName: "contratosObraInCanonico_reemplazaA_contratosObraInCanonico_id"
	}),
	contratosObraInCanonicos: many(contratosObraInCanonico, {
		relationName: "contratosObraInCanonico_reemplazaA_contratosObraInCanonico_id"
	}),
	tercerosInCanonico: one(tercerosInCanonico, {
		fields: [contratosObraInCanonico.terceroId],
		references: [tercerosInCanonico.id]
	}),
}));

export const unidadesInCanonicoRelations = relations(unidadesInCanonico, ({one, many}) => ({
	organizacionesInCanonico: one(organizacionesInCanonico, {
		fields: [unidadesInCanonico.organizacionId],
		references: [organizacionesInCanonico.id]
	}),
	proyectosInCanonico: one(proyectosInCanonico, {
		fields: [unidadesInCanonico.proyectoId],
		references: [proyectosInCanonico.id]
	}),
	unidadVentaComponenteInCanonicos: many(unidadVentaComponenteInCanonico),
}));

export const cuentaAliasInCanonicoRelations = relations(cuentaAliasInCanonico, ({one}) => ({
	cuentasInCanonico: one(cuentasInCanonico, {
		fields: [cuentaAliasInCanonico.cuentaId],
		references: [cuentasInCanonico.id]
	}),
	organizacionesInCanonico: one(organizacionesInCanonico, {
		fields: [cuentaAliasInCanonico.organizacionId],
		references: [organizacionesInCanonico.id]
	}),
}));

export const inversionistasInCanonicoRelations = relations(inversionistasInCanonico, ({one}) => ({
	organizacionesInCanonico: one(organizacionesInCanonico, {
		fields: [inversionistasInCanonico.organizacionId],
		references: [organizacionesInCanonico.id]
	}),
	proyectosInCanonico: one(proyectosInCanonico, {
		fields: [inversionistasInCanonico.proyectoId],
		references: [proyectosInCanonico.id]
	}),
	tercerosInCanonico: one(tercerosInCanonico, {
		fields: [inversionistasInCanonico.terceroId],
		references: [tercerosInCanonico.id]
	}),
}));

export const comisionesInCanonicoRelations = relations(comisionesInCanonico, ({one}) => ({
	tercerosInCanonico: one(tercerosInCanonico, {
		fields: [comisionesInCanonico.brokerId],
		references: [tercerosInCanonico.id]
	}),
	documentosInIngesta: one(documentosInIngesta, {
		fields: [comisionesInCanonico.documentoId],
		references: [documentosInIngesta.id]
	}),
	gastosInCanonico: one(gastosInCanonico, {
		fields: [comisionesInCanonico.gastoId],
		references: [gastosInCanonico.id]
	}),
	organizacionesInCanonico: one(organizacionesInCanonico, {
		fields: [comisionesInCanonico.organizacionId],
		references: [organizacionesInCanonico.id]
	}),
	proyectosInCanonico: one(proyectosInCanonico, {
		fields: [comisionesInCanonico.proyectoId],
		references: [proyectosInCanonico.id]
	}),
	unidadesVentaInCanonico: one(unidadesVentaInCanonico, {
		fields: [comisionesInCanonico.unidadVentaId],
		references: [unidadesVentaInCanonico.id]
	}),
}));

export const traspasosInternosInCanonicoRelations = relations(traspasosInternosInCanonico, ({one}) => ({
	tercerosInCanonico: one(tercerosInCanonico, {
		fields: [traspasosInternosInCanonico.beneficiarioId],
		references: [tercerosInCanonico.id]
	}),
	cuentasInCanonico_cuentaDestinoId: one(cuentasInCanonico, {
		fields: [traspasosInternosInCanonico.cuentaDestinoId],
		references: [cuentasInCanonico.id],
		relationName: "traspasosInternosInCanonico_cuentaDestinoId_cuentasInCanonico_id"
	}),
	cuentasInCanonico_cuentaOrigenId: one(cuentasInCanonico, {
		fields: [traspasosInternosInCanonico.cuentaOrigenId],
		references: [cuentasInCanonico.id],
		relationName: "traspasosInternosInCanonico_cuentaOrigenId_cuentasInCanonico_id"
	}),
	documentosInIngesta: one(documentosInIngesta, {
		fields: [traspasosInternosInCanonico.documentoId],
		references: [documentosInIngesta.id]
	}),
	organizacionesInCanonico: one(organizacionesInCanonico, {
		fields: [traspasosInternosInCanonico.organizacionId],
		references: [organizacionesInCanonico.id]
	}),
	perfilesMapeoInIngesta: one(perfilesMapeoInIngesta, {
		fields: [traspasosInternosInCanonico.perfilId],
		references: [perfilesMapeoInIngesta.id]
	}),
	proyectosInCanonico: one(proyectosInCanonico, {
		fields: [traspasosInternosInCanonico.proyectoId],
		references: [proyectosInCanonico.id]
	}),
}));

export const supuestosProyectoInCanonicoRelations = relations(supuestosProyectoInCanonico, ({one, many}) => ({
	organizacionesInCanonico: one(organizacionesInCanonico, {
		fields: [supuestosProyectoInCanonico.organizacionId],
		references: [organizacionesInCanonico.id]
	}),
	proyectosInCanonico: one(proyectosInCanonico, {
		fields: [supuestosProyectoInCanonico.proyectoId],
		references: [proyectosInCanonico.id]
	}),
	supuestosProyectoInCanonico: one(supuestosProyectoInCanonico, {
		fields: [supuestosProyectoInCanonico.reemplazaA],
		references: [supuestosProyectoInCanonico.id],
		relationName: "supuestosProyectoInCanonico_reemplazaA_supuestosProyectoInCanonico_id"
	}),
	supuestosProyectoInCanonicos: many(supuestosProyectoInCanonico, {
		relationName: "supuestosProyectoInCanonico_reemplazaA_supuestosProyectoInCanonico_id"
	}),
}));

export const pagosRecibidosInCanonicoRelations = relations(pagosRecibidosInCanonico, ({one}) => ({
	tercerosInCanonico: one(tercerosInCanonico, {
		fields: [pagosRecibidosInCanonico.clienteId],
		references: [tercerosInCanonico.id]
	}),
	usuariosInCanonico: one(usuariosInCanonico, {
		fields: [pagosRecibidosInCanonico.creadoPor],
		references: [usuariosInCanonico.id]
	}),
	cuentasInCanonico: one(cuentasInCanonico, {
		fields: [pagosRecibidosInCanonico.cuentaId],
		references: [cuentasInCanonico.id]
	}),
	documentosInIngesta: one(documentosInIngesta, {
		fields: [pagosRecibidosInCanonico.documentoId],
		references: [documentosInIngesta.id]
	}),
	organizacionesInCanonico: one(organizacionesInCanonico, {
		fields: [pagosRecibidosInCanonico.organizacionId],
		references: [organizacionesInCanonico.id]
	}),
	perfilesMapeoInIngesta: one(perfilesMapeoInIngesta, {
		fields: [pagosRecibidosInCanonico.perfilId],
		references: [perfilesMapeoInIngesta.id]
	}),
	planPagosInCanonico: one(planPagosInCanonico, {
		fields: [pagosRecibidosInCanonico.planPagoId],
		references: [planPagosInCanonico.id]
	}),
	proyectosInCanonico: one(proyectosInCanonico, {
		fields: [pagosRecibidosInCanonico.proyectoId],
		references: [proyectosInCanonico.id]
	}),
	unidadesVentaInCanonico: one(unidadesVentaInCanonico, {
		fields: [pagosRecibidosInCanonico.unidadVentaId],
		references: [unidadesVentaInCanonico.id]
	}),
}));

export const renglonesInIngestaRelations = relations(renglonesInIngesta, ({one}) => ({
	corridasInIngesta: one(corridasInIngesta, {
		fields: [renglonesInIngesta.corridaId],
		references: [corridasInIngesta.id]
	}),
	organizacionesInCanonico: one(organizacionesInCanonico, {
		fields: [renglonesInIngesta.organizacionId],
		references: [organizacionesInCanonico.id]
	}),
	usuariosInCanonico: one(usuariosInCanonico, {
		fields: [renglonesInIngesta.revisadoPor],
		references: [usuariosInCanonico.id]
	}),
}));

export const corridasInIngestaRelations = relations(corridasInIngesta, ({one, many}) => ({
	renglonesInIngestas: many(renglonesInIngesta),
	documentosInIngesta: one(documentosInIngesta, {
		fields: [corridasInIngesta.documentoId],
		references: [documentosInIngesta.id]
	}),
	organizacionesInCanonico: one(organizacionesInCanonico, {
		fields: [corridasInIngesta.organizacionId],
		references: [organizacionesInCanonico.id]
	}),
	perfilesMapeoInIngesta: one(perfilesMapeoInIngesta, {
		fields: [corridasInIngesta.perfilId],
		references: [perfilesMapeoInIngesta.id]
	}),
	usuariosInCanonico: one(usuariosInCanonico, {
		fields: [corridasInIngesta.promovidaPor],
		references: [usuariosInCanonico.id]
	}),
	proyectosInCanonico: one(proyectosInCanonico, {
		fields: [corridasInIngesta.proyectoId],
		references: [proyectosInCanonico.id]
	}),
}));

export const avanceObraInCanonicoRelations = relations(avanceObraInCanonico, ({one}) => ({
	gastosInCanonico: one(gastosInCanonico, {
		fields: [avanceObraInCanonico.gastoId],
		references: [gastosInCanonico.id]
	}),
	organizacionesInCanonico: one(organizacionesInCanonico, {
		fields: [avanceObraInCanonico.organizacionId],
		references: [organizacionesInCanonico.id]
	}),
	proyectosInCanonico: one(proyectosInCanonico, {
		fields: [avanceObraInCanonico.proyectoId],
		references: [proyectosInCanonico.id]
	}),
}));

export const proformaParametricoInCanonicoRelations = relations(proformaParametricoInCanonico, ({one}) => ({
	usuariosInCanonico: one(usuariosInCanonico, {
		fields: [proformaParametricoInCanonico.creadoPor],
		references: [usuariosInCanonico.id]
	}),
	documentosInIngesta: one(documentosInIngesta, {
		fields: [proformaParametricoInCanonico.documentoId],
		references: [documentosInIngesta.id]
	}),
	organizacionesInCanonico: one(organizacionesInCanonico, {
		fields: [proformaParametricoInCanonico.organizacionId],
		references: [organizacionesInCanonico.id]
	}),
	proyectosInCanonico: one(proyectosInCanonico, {
		fields: [proformaParametricoInCanonico.proyectoId],
		references: [proyectosInCanonico.id]
	}),
}));

export const tercerosCuentasBancariasInCanonicoRelations = relations(tercerosCuentasBancariasInCanonico, ({one}) => ({
	usuariosInCanonico: one(usuariosInCanonico, {
		fields: [tercerosCuentasBancariasInCanonico.creadoPor],
		references: [usuariosInCanonico.id]
	}),
	organizacionesInCanonico: one(organizacionesInCanonico, {
		fields: [tercerosCuentasBancariasInCanonico.organizacionId],
		references: [organizacionesInCanonico.id]
	}),
	tercerosInCanonico: one(tercerosInCanonico, {
		fields: [tercerosCuentasBancariasInCanonico.terceroId],
		references: [tercerosInCanonico.id]
	}),
}));

export const telegramVinculacionesInCanonicoRelations = relations(telegramVinculacionesInCanonico, ({one, many}) => ({
	proyectosInCanonico: one(proyectosInCanonico, {
		fields: [telegramVinculacionesInCanonico.proyectoActivoId],
		references: [proyectosInCanonico.id]
	}),
	usuariosInCanonico: one(usuariosInCanonico, {
		fields: [telegramVinculacionesInCanonico.usuarioId],
		references: [usuariosInCanonico.id]
	}),
	telegramConsultasInCanonicos: many(telegramConsultasInCanonico),
}));

export const telegramConsultasInCanonicoRelations = relations(telegramConsultasInCanonico, ({one}) => ({
	proyectosInCanonico: one(proyectosInCanonico, {
		fields: [telegramConsultasInCanonico.proyectoId],
		references: [proyectosInCanonico.id]
	}),
	telegramVinculacionesInCanonico: one(telegramVinculacionesInCanonico, {
		fields: [telegramConsultasInCanonico.vinculacionId],
		references: [telegramVinculacionesInCanonico.id]
	}),
}));

export const documentoTextoInIngestaRelations = relations(documentoTextoInIngesta, ({one}) => ({
	documentosInIngesta: one(documentosInIngesta, {
		fields: [documentoTextoInIngesta.documentoId],
		references: [documentosInIngesta.id]
	}),
	organizacionesInCanonico: one(organizacionesInCanonico, {
		fields: [documentoTextoInIngesta.organizacionId],
		references: [organizacionesInCanonico.id]
	}),
	proyectosInCanonico: one(proyectosInCanonico, {
		fields: [documentoTextoInIngesta.proyectoId],
		references: [proyectosInCanonico.id]
	}),
}));

export const asistenteInstruccionesInCanonicoRelations = relations(asistenteInstruccionesInCanonico, ({one}) => ({
	usuariosInCanonico: one(usuariosInCanonico, {
		fields: [asistenteInstruccionesInCanonico.creadoPor],
		references: [usuariosInCanonico.id]
	}),
	organizacionesInCanonico: one(organizacionesInCanonico, {
		fields: [asistenteInstruccionesInCanonico.organizacionId],
		references: [organizacionesInCanonico.id]
	}),
}));

export const presupuestoInCanonicoRelations = relations(presupuestoInCanonico, ({one, many}) => ({
	documentosInIngesta: one(documentosInIngesta, {
		fields: [presupuestoInCanonico.documentoId],
		references: [documentosInIngesta.id]
	}),
	organizacionesInCanonico: one(organizacionesInCanonico, {
		fields: [presupuestoInCanonico.organizacionId],
		references: [organizacionesInCanonico.id]
	}),
	partidasInCanonico: one(partidasInCanonico, {
		fields: [presupuestoInCanonico.partidaId],
		references: [partidasInCanonico.id]
	}),
	proyectosInCanonico: one(proyectosInCanonico, {
		fields: [presupuestoInCanonico.proyectoId],
		references: [proyectosInCanonico.id]
	}),
	presupuestoInCanonico: one(presupuestoInCanonico, {
		fields: [presupuestoInCanonico.reemplazaA],
		references: [presupuestoInCanonico.id],
		relationName: "presupuestoInCanonico_reemplazaA_presupuestoInCanonico_id"
	}),
	presupuestoInCanonicos: many(presupuestoInCanonico, {
		relationName: "presupuestoInCanonico_reemplazaA_presupuestoInCanonico_id"
	}),
}));

export const prestamosInCanonicoRelations = relations(prestamosInCanonico, ({one, many}) => ({
	tercerosInCanonico: one(tercerosInCanonico, {
		fields: [prestamosInCanonico.acreedorId],
		references: [tercerosInCanonico.id]
	}),
	organizacionesInCanonico: one(organizacionesInCanonico, {
		fields: [prestamosInCanonico.organizacionId],
		references: [organizacionesInCanonico.id]
	}),
	proyectosInCanonico: one(proyectosInCanonico, {
		fields: [prestamosInCanonico.proyectoId],
		references: [proyectosInCanonico.id]
	}),
	prestamoMovimientosInCanonicos: many(prestamoMovimientosInCanonico),
}));

export const movimientosCapitalInCanonicoRelations = relations(movimientosCapitalInCanonico, ({one}) => ({
	cuentasInCanonico: one(cuentasInCanonico, {
		fields: [movimientosCapitalInCanonico.cuentaId],
		references: [cuentasInCanonico.id]
	}),
	documentosInIngesta: one(documentosInIngesta, {
		fields: [movimientosCapitalInCanonico.documentoId],
		references: [documentosInIngesta.id]
	}),
	organizacionesInCanonico: one(organizacionesInCanonico, {
		fields: [movimientosCapitalInCanonico.organizacionId],
		references: [organizacionesInCanonico.id]
	}),
	perfilesMapeoInIngesta: one(perfilesMapeoInIngesta, {
		fields: [movimientosCapitalInCanonico.perfilId],
		references: [perfilesMapeoInIngesta.id]
	}),
	proyectosInCanonico: one(proyectosInCanonico, {
		fields: [movimientosCapitalInCanonico.proyectoId],
		references: [proyectosInCanonico.id]
	}),
	tercerosInCanonico: one(tercerosInCanonico, {
		fields: [movimientosCapitalInCanonico.terceroId],
		references: [tercerosInCanonico.id]
	}),
}));

export const prestamoMovimientosInCanonicoRelations = relations(prestamoMovimientosInCanonico, ({one}) => ({
	cuentasInCanonico: one(cuentasInCanonico, {
		fields: [prestamoMovimientosInCanonico.cuentaId],
		references: [cuentasInCanonico.id]
	}),
	documentosInIngesta: one(documentosInIngesta, {
		fields: [prestamoMovimientosInCanonico.documentoId],
		references: [documentosInIngesta.id]
	}),
	organizacionesInCanonico: one(organizacionesInCanonico, {
		fields: [prestamoMovimientosInCanonico.organizacionId],
		references: [organizacionesInCanonico.id]
	}),
	perfilesMapeoInIngesta: one(perfilesMapeoInIngesta, {
		fields: [prestamoMovimientosInCanonico.perfilId],
		references: [perfilesMapeoInIngesta.id]
	}),
	prestamosInCanonico: one(prestamosInCanonico, {
		fields: [prestamoMovimientosInCanonico.prestamoId],
		references: [prestamosInCanonico.id]
	}),
	proyectosInCanonico: one(proyectosInCanonico, {
		fields: [prestamoMovimientosInCanonico.proyectoId],
		references: [proyectosInCanonico.id]
	}),
}));

export const licenciasInCanonicoRelations = relations(licenciasInCanonico, ({one}) => ({
	documentosInIngesta: one(documentosInIngesta, {
		fields: [licenciasInCanonico.documentoId],
		references: [documentosInIngesta.id]
	}),
	organizacionesInCanonico: one(organizacionesInCanonico, {
		fields: [licenciasInCanonico.organizacionId],
		references: [organizacionesInCanonico.id]
	}),
	proyectosInCanonico: one(proyectosInCanonico, {
		fields: [licenciasInCanonico.proyectoId],
		references: [proyectosInCanonico.id]
	}),
	usuariosInCanonico: one(usuariosInCanonico, {
		fields: [licenciasInCanonico.responsableId],
		references: [usuariosInCanonico.id]
	}),
}));

export const proyectoEstatusHistorialInCanonicoRelations = relations(proyectoEstatusHistorialInCanonico, ({one}) => ({
	organizacionesInCanonico: one(organizacionesInCanonico, {
		fields: [proyectoEstatusHistorialInCanonico.organizacionId],
		references: [organizacionesInCanonico.id]
	}),
	proyectosInCanonico: one(proyectosInCanonico, {
		fields: [proyectoEstatusHistorialInCanonico.proyectoId],
		references: [proyectosInCanonico.id]
	}),
	usuariosInCanonico: one(usuariosInCanonico, {
		fields: [proyectoEstatusHistorialInCanonico.usuarioId],
		references: [usuariosInCanonico.id]
	}),
}));

export const proyectoFichaInCanonicoRelations = relations(proyectoFichaInCanonico, ({one}) => ({
	documentosInIngesta: one(documentosInIngesta, {
		fields: [proyectoFichaInCanonico.documentoId],
		references: [documentosInIngesta.id]
	}),
	organizacionesInCanonico: one(organizacionesInCanonico, {
		fields: [proyectoFichaInCanonico.organizacionId],
		references: [organizacionesInCanonico.id]
	}),
	proyectosInCanonico: one(proyectosInCanonico, {
		fields: [proyectoFichaInCanonico.proyectoId],
		references: [proyectosInCanonico.id]
	}),
	usuariosInCanonico: one(usuariosInCanonico, {
		fields: [proyectoFichaInCanonico.registradoPor],
		references: [usuariosInCanonico.id]
	}),
}));

export const unidadVentaComponenteInCanonicoRelations = relations(unidadVentaComponenteInCanonico, ({one}) => ({
	unidadesInCanonico: one(unidadesInCanonico, {
		fields: [unidadVentaComponenteInCanonico.unidadId],
		references: [unidadesInCanonico.id]
	}),
	unidadesVentaInCanonico: one(unidadesVentaInCanonico, {
		fields: [unidadVentaComponenteInCanonico.unidadVentaId],
		references: [unidadesVentaInCanonico.id]
	}),
}));