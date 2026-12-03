import "server-only";

import { and, eq, inArray, sql } from "drizzle-orm";

import { alcanceDeUsuarioId, type Alcance } from "./db/alcance.ts";
import { db } from "./db/index.ts";
import {
  organizacionesInCanonico,
  proyectosInCanonico,
  tercerosInCanonico,
  usuariosInCanonico,
} from "./db/schema.ts";

/**
 * Lo que comparten los scripts de onboarding genéricos (task 041/042):
 * resolver organización y operador sin sesión HTTP, y encontrar o crear un
 * comprador. Los `sembrar-*-san-jeronimo.ts` no se tocaron: son históricos.
 */

export type Operacion = {
  alcance: Alcance;
  organizacionId: string;
  operadorId: string;
};

/** Organización por slug y su primer owner/admin activo, con su `Alcance`. */
export async function resolverOperacion(organizacionSlug: string): Promise<Operacion> {
  const [org] = await db
    .select({ id: organizacionesInCanonico.id })
    .from(organizacionesInCanonico)
    .where(eq(organizacionesInCanonico.slug, organizacionSlug))
    .limit(1);
  if (!org) throw new Error(`No existe la organización "${organizacionSlug}".`);

  const [operador] = await db
    .select({ id: usuariosInCanonico.id, email: usuariosInCanonico.email })
    .from(usuariosInCanonico)
    .where(
      and(
        eq(usuariosInCanonico.organizacionId, org.id),
        inArray(usuariosInCanonico.rol, ["owner", "admin"]),
        eq(usuariosInCanonico.activo, true),
      ),
    )
    .limit(1);
  if (!operador) throw new Error(`No hay owner/admin activo en "${organizacionSlug}".`);

  const alcance = await alcanceDeUsuarioId(operador.id);
  if (!alcance) throw new Error(`${operador.email} no tiene alcance.`);
  return { alcance, organizacionId: org.id, operadorId: operador.id };
}

/** Id del proyecto por slug dentro de la organización, y que el operador lo alcance. */
export async function proyectoPorSlug(op: Operacion, slug: string): Promise<string> {
  const [proyecto] = await db
    .select({ id: proyectosInCanonico.id })
    .from(proyectosInCanonico)
    .where(and(eq(proyectosInCanonico.organizacionId, op.organizacionId), eq(proyectosInCanonico.slug, slug)))
    .limit(1);
  if (!proyecto) throw new Error(`No existe el proyecto "${slug}".`);
  if (!op.alcance.proyectoIds.includes(proyecto.id)) {
    throw new Error(`El operador no alcanza el proyecto "${slug}".`);
  }
  return proyecto.id;
}

/**
 * Id del tercero comprador, creándolo si no existe. `terceros` no es
 * `TablaAcotable` (no tiene proyecto_id): se acota a mano por organización.
 * La búsqueda va por `nombre_norm`, la misma llave del `on conflict`.
 */
export async function idDeComprador(organizacionId: string, nombre: string): Promise<string> {
  const [creado] = await db
    .insert(tercerosInCanonico)
    .values({ organizacionId, nombre, esCliente: true })
    .onConflictDoNothing({ target: [tercerosInCanonico.organizacionId, tercerosInCanonico.nombreNorm] })
    .returning({ id: tercerosInCanonico.id });
  if (creado) return creado.id;

  const [existente] = await db
    .select({ id: tercerosInCanonico.id })
    .from(tercerosInCanonico)
    .where(
      and(
        eq(tercerosInCanonico.organizacionId, organizacionId),
        sql`${tercerosInCanonico.nombreNorm} = canonico.norm(${nombre})`,
      ),
    )
    .limit(1);
  if (!existente) throw new Error(`No se pudo crear ni encontrar el tercero "${nombre}".`);
  return existente.id;
}
