import "server-only";

import { and, desc, eq, inArray, sql } from "drizzle-orm";
// Relativos y con extensión, como `tenancy.ts`.
import { db } from "../db/index.ts";
import { alcanzaProyecto, exigirRolQueEscribe, insertarEn, seleccionarEn, type Alcance } from "../db/alcance.ts";
import {
  documentosInIngesta,
  proyectoEstatusHistorialInCanonico,
  proyectoFichaInCanonico,
  proyectosInCanonico,
} from "../db/schema.ts";
import { puedeAdministrar } from "../permisos.ts";
import type { CampoFicha } from "../proyectos-nuevos/ficha.ts";
import {
  slugDeNombre,
  slugDisponible,
  type EstatusPipeline,
  type TipoProyecto,
} from "../proyectos-nuevos/pipeline.ts";

/**
 * Alta de proyectos, pipeline y ficha — task 065.
 *
 * ---------------------------------------------------------------------------
 * Por qué este archivo usa el cliente crudo (excepción en `eslint.config.mjs`)
 * ---------------------------------------------------------------------------
 * `canonico.proyectos` **no es `TablaAcotable`**: es la raíz que define el
 * alcance (mismo caso que `sembrar-proyecto-desde-json.ts` y `tenancy.ts`).
 * Crear un proyecto o cambiarle el estatus no puede pasar por `insertarEn`
 * porque el proyecto todavía no está en `alcance.proyectoIds` (o porque la
 * fila a tocar es la raíz misma). Lo que hace de frontera aquí, a mano:
 *
 *   - crear: rol `owner`/`admin` (`puedeAdministrar`) y `organizacion_id`
 *     SIEMPRE del alcance, nunca de la petición;
 *   - cambiar estatus: rol `owner`/`admin`, el proyecto en el alcance, y el
 *     `where` por id **y** organización.
 *
 * La ficha y la bitácora sí son `TablaAcotable` (tienen `organizacion_id` y
 * `proyecto_id`) y se leen con `seleccionarEn`. En el alta se escriben dentro
 * de la misma transacción que el proyecto, con la organización del alcance.
 */

export class SinPermiso extends Error {}

export type DatoDeFicha = {
  readonly campo: CampoFicha;
  /** Ya normalizado (`normalizarValor`). `null` = el dato se borra a propósito. */
  readonly valor: string | null;
  readonly origen: "manual" | "documento";
  readonly documentoId: string | null;
  readonly pagina: number | null;
  readonly cita: string | null;
};

export type AltaDeProyecto = {
  readonly nombre: string;
  readonly tipo: TipoProyecto;
  readonly estatus: Extract<EstatusPipeline, "prospecto" | "activo">;
  readonly ubicacion: string | null;
  readonly motivo: string | null;
  readonly ficha: readonly DatoDeFicha[];
};

function exigirAdministrador(alcance: Alcance): void {
  exigirRolQueEscribe(alcance);
  if (!puedeAdministrar(alcance.rolOrganizacion)) {
    throw new SinPermiso("Solo la dirección (owner o admin) da de alta proyectos o les cambia el estatus.");
  }
}

/** Crea el proyecto, su primer renglón de bitácora y su ficha, en una transacción. Devuelve el id. */
export async function crearProyecto(alcance: Alcance, alta: AltaDeProyecto): Promise<string> {
  exigirAdministrador(alcance);
  try {
    return await crearProyectoUnaVez(alcance, alta);
  } catch (error) {
    // Review del 065: dos altas simultáneas con el mismo nombre leen los
    // mismos slugs y una choca con `proyectos_organizacion_id_slug_key`.
    // Un reintento vuelve a leer y toma el siguiente sufijo.
    const e = error as { cause?: { code?: string; constraint_name?: string } };
    if (e?.cause?.code === "23505" && e.cause.constraint_name === "proyectos_organizacion_id_slug_key") {
      return crearProyectoUnaVez(alcance, alta);
    }
    throw error;
  }
}

async function crearProyectoUnaVez(alcance: Alcance, alta: AltaDeProyecto): Promise<string> {
  const organizacionId = alcance.organizacionId;

  return db.transaction(async (tx) => {
    const existentes = await tx
      .select({ slug: proyectosInCanonico.slug })
      .from(proyectosInCanonico)
      .where(eq(proyectosInCanonico.organizacionId, organizacionId));
    const slug = slugDisponible(slugDeNombre(alta.nombre), new Set(existentes.map((e) => e.slug)));
    const ahora = new Date().toISOString();

    const [proyecto] = await tx
      .insert(proyectosInCanonico)
      .values({
        organizacionId,
        nombre: alta.nombre,
        slug,
        tipo: alta.tipo,
        // `fase` es el ciclo de vida del activo; un prospecto está en preinversión.
        fase: alta.estatus === "prospecto" ? "preinversion" : "desarrollo",
        ubicacion: alta.ubicacion,
        estatusPipeline: alta.estatus,
        motivoEstatus: alta.motivo,
        estatusCambiadoEn: ahora,
      })
      .returning({ id: proyectosInCanonico.id });
    const proyectoId = proyecto!.id;

    await tx.insert(proyectoEstatusHistorialInCanonico).values({
      organizacionId,
      proyectoId,
      de: null,
      a: alta.estatus,
      motivo: alta.motivo ?? "Alta del proyecto",
      usuarioId: alcance.usuarioId,
    });

    if (alta.ficha.length > 0) {
      await tx.insert(proyectoFichaInCanonico).values(
        alta.ficha.map((d) => ({
          organizacionId,
          proyectoId,
          campo: d.campo,
          valor: d.valor,
          origen: d.origen,
          documentoId: d.documentoId,
          pagina: d.pagina,
          cita: d.cita,
          registradoPor: alcance.usuarioId,
        })),
      );
    }
    return proyectoId;
  });
}

export type EstadoPipeline = { estatus: EstatusPipeline; motivo: string | null; cambiadoEn: string | null };

/** El estatus actual de un proyecto del alcance, o `null`. */
export async function estatusDeProyecto(alcance: Alcance, proyectoId: string): Promise<EstadoPipeline | null> {
  if (!alcanzaProyecto(alcance, proyectoId)) return null;
  const [fila] = await db
    .select({
      estatus: proyectosInCanonico.estatusPipeline,
      motivo: proyectosInCanonico.motivoEstatus,
      cambiadoEn: proyectosInCanonico.estatusCambiadoEn,
    })
    .from(proyectosInCanonico)
    .where(and(eq(proyectosInCanonico.id, proyectoId), eq(proyectosInCanonico.organizacionId, alcance.organizacionId)))
    .limit(1);
  return fila ?? null;
}

/**
 * Cambia el estatus y deja el renglón de bitácora, en una transacción. El
 * `where` por estatus anterior es el candado de dos pestañas: si alguien más
 * ya lo movió, no se pisa.
 */
export async function cambiarEstatus(
  alcance: Alcance,
  proyectoId: string,
  de: EstatusPipeline,
  a: EstatusPipeline,
  motivo: string | null,
): Promise<boolean> {
  exigirAdministrador(alcance);
  if (!alcanzaProyecto(alcance, proyectoId)) return false;

  return db.transaction(async (tx) => {
    const cambiados = await tx
      .update(proyectosInCanonico)
      .set({
        estatusPipeline: a,
        motivoEstatus: motivo,
        estatusCambiadoEn: new Date().toISOString(),
        actualizadoEn: new Date().toISOString(),
        // Al activarse deja de ser preinversión; otra `fase` no se toca.
        ...(a === "activo"
          ? { fase: sql`case when ${proyectosInCanonico.fase} = 'preinversion' then 'desarrollo'::canonico.fase_ciclo else ${proyectosInCanonico.fase} end` }
          : {}),
      })
      .where(
        and(
          eq(proyectosInCanonico.id, proyectoId),
          eq(proyectosInCanonico.organizacionId, alcance.organizacionId),
          eq(proyectosInCanonico.estatusPipeline, de),
        ),
      )
      .returning({ id: proyectosInCanonico.id });
    if (cambiados.length === 0) return false;
    await tx.insert(proyectoEstatusHistorialInCanonico).values({
      organizacionId: alcance.organizacionId,
      proyectoId,
      de,
      a,
      motivo,
      usuarioId: alcance.usuarioId,
    });
    return true;
  });
}

export type MovimientoDeEstatus = {
  id: string;
  de: EstatusPipeline | null;
  a: EstatusPipeline;
  motivo: string | null;
  creadoEn: string;
};

export async function historialDeEstatus(alcance: Alcance, proyectoId: string): Promise<MovimientoDeEstatus[]> {
  const filas = await seleccionarEn(
    alcance,
    proyectoEstatusHistorialInCanonico,
    eq(proyectoEstatusHistorialInCanonico.proyectoId, proyectoId),
  ).orderBy(desc(proyectoEstatusHistorialInCanonico.creadoEn));
  return filas.map((f) => ({ id: f.id, de: f.de, a: f.a, motivo: f.motivo, creadoEn: f.creadoEn }));
}

// -----------------------------------------------------------------------------
// Ficha
// -----------------------------------------------------------------------------

export type DatoVigente = {
  campo: string;
  valor: string | null;
  origen: "manual" | "documento";
  documentoId: string | null;
  nombreArchivo: string | null;
  pagina: number | null;
  cita: string | null;
  registradoEn: string;
};

/** El renglón más reciente de cada campo. Append-only: corregir es insertar otro. */
export async function fichaVigente(alcance: Alcance, proyectoId: string): Promise<DatoVigente[]> {
  const filas = await seleccionarEn(alcance, proyectoFichaInCanonico, eq(proyectoFichaInCanonico.proyectoId, proyectoId))
    .orderBy(desc(proyectoFichaInCanonico.registradoEn), desc(proyectoFichaInCanonico.id));
  const vistos = new Set<string>();
  const vigentes = filas.filter((f) => (vistos.has(f.campo) ? false : (vistos.add(f.campo), true)));

  const documentoIds = [...new Set(vigentes.flatMap((f) => (f.documentoId ? [f.documentoId] : [])))];
  const documentos = documentoIds.length
    ? await seleccionarEn(
        alcance,
        documentosInIngesta,
        and(eq(documentosInIngesta.proyectoId, proyectoId), inArray(documentosInIngesta.id, documentoIds)),
      )
    : [];
  const nombre = new Map(documentos.map((d) => [d.id, d.nombreArchivo]));

  return vigentes
    .filter((f) => f.valor !== null)
    .map((f) => ({
      campo: f.campo,
      valor: f.valor,
      origen: f.origen === "documento" ? "documento" : "manual",
      documentoId: f.documentoId,
      nombreArchivo: f.documentoId ? (nombre.get(f.documentoId) ?? null) : null,
      pagina: f.pagina,
      cita: f.cita,
      registradoEn: f.registradoEn,
    }));
}

/** Escribe datos de ficha en un proyecto que ya existe (por la puerta). */
export async function registrarFicha(
  alcance: Alcance,
  proyectoId: string,
  datos: readonly DatoDeFicha[],
): Promise<number> {
  const escritos = await insertarEn(
    alcance,
    proyectoFichaInCanonico,
    proyectoId,
    datos.map((d) => ({
      campo: d.campo,
      valor: d.valor,
      origen: d.origen,
      documentoId: d.documentoId,
      pagina: d.pagina,
      cita: d.cita,
      registradoPor: alcance.usuarioId,
    })),
  );
  return escritos.length;
}

// -----------------------------------------------------------------------------
// Documentos que alimentan la ficha
// -----------------------------------------------------------------------------

export type DocumentoDeFicha = { id: string; nombreArchivo: string; rutaStorage: string | null; hashSha256: string | null; subidoEn: string };

function esDeFicha(metadata: unknown): boolean {
  return (metadata as { origen?: unknown } | null)?.origen === "ficha";
}

/** Los documentos subidos desde la Ficha de este proyecto, más recientes primero. */
export async function documentosDeFicha(alcance: Alcance, proyectoId: string): Promise<DocumentoDeFicha[]> {
  const filas = await seleccionarEn(alcance, documentosInIngesta, eq(documentosInIngesta.proyectoId, proyectoId)).orderBy(
    desc(documentosInIngesta.subidoEn),
  );
  return filas
    .filter((f) => esDeFicha(f.metadata))
    .map((f) => ({ id: f.id, nombreArchivo: f.nombreArchivo, rutaStorage: f.rutaStorage, hashSha256: f.hashSha256, subidoEn: f.subidoEn }));
}

/** Un documento del proyecto (cualquier origen), para leerlo o citarlo. */
export async function documentoDelProyecto(
  alcance: Alcance,
  proyectoId: string,
  documentoId: string,
): Promise<DocumentoDeFicha | null> {
  const [f] = await seleccionarEn(
    alcance,
    documentosInIngesta,
    and(eq(documentosInIngesta.proyectoId, proyectoId), eq(documentosInIngesta.id, documentoId)),
  );
  return f ? { id: f.id, nombreArchivo: f.nombreArchivo, rutaStorage: f.rutaStorage, hashSha256: f.hashSha256, subidoEn: f.subidoEn } : null;
}
