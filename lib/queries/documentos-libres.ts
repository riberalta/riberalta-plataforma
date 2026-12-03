import "server-only";

import { and, asc, eq, isNull } from "drizzle-orm";
// Relativos y con extensión: este módulo lo carga `lib/pruebas-alcance.ts`.
import { seleccionarDe, seleccionarEn, type Alcance } from "../db/alcance.ts";
import {
  contratosObraInCanonico,
  documentoTextoInIngesta,
  documentosInIngesta,
  unidadesVentaInCanonico,
  vContratosObraInLectura,
  vUnidadesInLectura,
} from "../db/schema.ts";
import type { Contexto } from "../documentos-libres/interpretar.ts";
import type { Pagina } from "../documentos-libres/modelo.ts";
import { partidasDeLaOrganizacion } from "./catalogos.ts";

/**
 * Lecturas de la carga libre de documentos — task 062. Todas por las puertas
 * de `lib/db/alcance.ts`, por proyecto Y documento (con solo el id, el
 * documento de otro proyecto de la misma organización se encontraría).
 */

/** El texto por página que se guardó al leer el documento, en orden. */
export async function textoDeDocumento(
  alcance: Alcance,
  proyectoId: string,
  documentoId: string,
): Promise<Pagina[]> {
  const filas = await seleccionarEn(
    alcance,
    documentoTextoInIngesta,
    and(eq(documentoTextoInIngesta.proyectoId, proyectoId), eq(documentoTextoInIngesta.documentoId, documentoId)),
  ).orderBy(asc(documentoTextoInIngesta.pagina));
  return filas.map((f) => ({ pagina: f.pagina, texto: f.texto }));
}

export type DocumentoLibre = {
  id: string;
  nombreArchivo: string;
  rutaStorage: string | null;
  hashSha256: string | null;
  tipoElegido: "auto" | "venta" | "obra" | "terreno";
};

function tipoElegidoDe(metadata: unknown): DocumentoLibre["tipoElegido"] {
  const t = (metadata as { tipo_elegido?: unknown } | null)?.tipo_elegido;
  return t === "venta" || t === "obra" || t === "terreno" ? t : "auto";
}

export function esMetadataDeDocumentoLibre(metadata: unknown): boolean {
  return (metadata as { origen?: unknown } | null)?.origen === "documento_libre";
}

/** Un documento subido por la carga libre (`metadata.origen = 'documento_libre'`), del proyecto pedido. */
export async function documentoLibre(
  alcance: Alcance,
  proyectoId: string,
  documentoId: string,
): Promise<DocumentoLibre | null> {
  const [fila] = await seleccionarEn(
    alcance,
    documentosInIngesta,
    and(
      eq(documentosInIngesta.id, documentoId),
      eq(documentosInIngesta.proyectoId, proyectoId),
      isNull(documentosInIngesta.unidadVentaId),
      isNull(documentosInIngesta.categoria),
    ),
  );
  if (!fila || !esMetadataDeDocumentoLibre(fila.metadata)) return null;
  return {
    id: fila.id,
    nombreArchivo: fila.nombreArchivo,
    rutaStorage: fila.rutaStorage,
    hashSha256: fila.hashSha256,
    tipoElegido: tipoElegidoDe(fila.metadata),
  };
}

/**
 * Lo que `interpretar()` necesita saber del proyecto: unidades (con su
 * cliente), partidas de la organización y contratos de obra vigentes (con su
 * business_key, para reemplazar sin romper la historia).
 */
export async function contextoDeInterpretacion(
  alcance: Alcance,
  proyectoId: string,
  documentoId: string,
): Promise<Contexto> {
  const [unidades, vistaUnidades, partidas, contratos, vistaContratos] = await Promise.all([
    seleccionarEn(alcance, unidadesVentaInCanonico, eq(unidadesVentaInCanonico.proyectoId, proyectoId)),
    seleccionarDe(alcance, vUnidadesInLectura, eq(vUnidadesInLectura.proyectoId, proyectoId)),
    partidasDeLaOrganizacion(alcance),
    seleccionarEn(
      alcance,
      contratosObraInCanonico,
      and(
        eq(contratosObraInCanonico.proyectoId, proyectoId),
        isNull(contratosObraInCanonico.conocidoHasta),
        isNull(contratosObraInCanonico.vigenteHasta),
      ),
    ),
    seleccionarDe(alcance, vContratosObraInLectura, eq(vContratosObraInLectura.proyectoId, proyectoId)),
  ]);

  const clientePor = new Map(vistaUnidades.map((u) => [u.unidadVentaId, u.cliente]));
  const contratistaPor = new Map(vistaContratos.map((c) => [c.contratoId, c.contratista]));

  return {
    documentoId,
    unidades: unidades
      .map((u) => ({
        id: u.id,
        etiqueta: u.etiqueta,
        precioLista: u.precioLista,
        estatus: u.estatus,
        clienteId: u.clienteId,
        clienteNombre: clientePor.get(u.id) ?? null,
        fechaVenta: u.fechaVenta,
      }))
      .sort((a, b) => a.etiqueta.localeCompare(b.etiqueta, "es", { numeric: true })),
    partidas: partidas.filter((p) => p.activo).map((p) => ({ id: p.id, nombre: p.nombre, codigo: p.codigo })),
    contratos: contratos.map((c) => ({
      id: c.id,
      contratista: contratistaPor.get(c.id) ?? "",
      partidaId: c.partidaId,
      codigo: c.codigo,
      monto: c.montoContratado,
      businessKey: c.businessKey,
    })),
  };
}
