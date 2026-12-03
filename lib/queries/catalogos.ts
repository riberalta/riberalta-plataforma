import "server-only";

import { and, asc, eq, sql } from "drizzle-orm";
// Relativos y con extensión: mismo motivo que `tenancy.ts` — sin
// `next/headers` de por medio, carga desde node.
import { db } from "../db/index.ts";
import { type Alcance } from "../db/alcance.ts";
import {
  cuentaAliasInCanonico,
  cuentasInCanonico,
  partidasInCanonico,
  perfilesMapeoInIngesta,
  reglasRuteoInIngesta,
  tercerosCuentasBancariasInCanonico,
  tercerosInCanonico,
} from "../db/schema.ts";
import type { NaturalezaPartida } from "./lectura.ts";

/**
 * Los catálogos editables de la organización — task 013 Fase 3.
 *
 * ---------------------------------------------------------------------------
 * Acotados a mano, no por las seis puertas — mismo motivo que `tenancy.ts`
 * ---------------------------------------------------------------------------
 * `canonico.cuentas`, `cuenta_alias`, `partidas`, `terceros` e
 * `ingesta.reglas_ruteo` tienen `organizacion_id` pero **no** `proyecto_id`:
 * son catálogos del tenant, no datos de un proyecto. Ninguna es
 * `TablaAcotable`, así que cada función de este archivo impone
 * `organizacion_id` desde `alcance.organizacionId` — nunca lo acepta como
 * parámetro — con el mismo argumento que ya documenta `tenancy.ts` y su
 * precedente, `perfilDeCorrida()` en `lib/queries/ingesta.ts`.
 *
 * El candado de **rol** (¿puede este usuario tocar catálogos?) no vive
 * aquí — vive en `app/actions/catalogos.ts`, igual que en `equipo.ts`: cada
 * función de este archivo confía en que quien la llama ya verificó
 * `puedeAdministrar()`.
 */

// -----------------------------------------------------------------------------
// Cuentas y alias — task 013 §3, "saldar la deuda de los alias"
// -----------------------------------------------------------------------------

export type AliasDeCuenta = { id: string; alias: string };

export type Cuenta = {
  id: string;
  nombre: string;
  tipo: string;
  banco: string | null;
  ultimosDigitos: string | null;
  moneda: string;
  activo: boolean;
  alias: AliasDeCuenta[];
};

/** Las cuentas de la organización, cada una con sus alias — para la pestaña de Cuentas y Alias. */
export async function cuentasDeLaOrganizacion(
  alcance: Alcance,
): Promise<Cuenta[]> {
  const cuentas = await db
    .select({
      id: cuentasInCanonico.id,
      nombre: cuentasInCanonico.nombre,
      tipo: cuentasInCanonico.tipo,
      banco: cuentasInCanonico.banco,
      ultimosDigitos: cuentasInCanonico.ultimosDigitos,
      moneda: cuentasInCanonico.moneda,
      activo: cuentasInCanonico.activo,
    })
    .from(cuentasInCanonico)
    .where(eq(cuentasInCanonico.organizacionId, alcance.organizacionId))
    .orderBy(asc(cuentasInCanonico.nombre));

  const alias = await db
    .select({
      id: cuentaAliasInCanonico.id,
      cuentaId: cuentaAliasInCanonico.cuentaId,
      alias: cuentaAliasInCanonico.alias,
    })
    .from(cuentaAliasInCanonico)
    .where(eq(cuentaAliasInCanonico.organizacionId, alcance.organizacionId))
    .orderBy(asc(cuentaAliasInCanonico.alias));

  return cuentas.map((c) => ({
    ...c,
    alias: alias
      .filter((a) => a.cuentaId === c.id)
      .map((a) => ({ id: a.id, alias: a.alias })),
  }));
}

export async function crearCuenta(
  alcance: Alcance,
  datos: {
    nombre: string;
    tipo: "bancaria" | "efectivo" | "fideicomiso" | "terceros";
    banco: string | null;
    ultimosDigitos: string | null;
    moneda: string;
  },
): Promise<void> {
  await db.insert(cuentasInCanonico).values({
    organizacionId: alcance.organizacionId,
    nombre: datos.nombre,
    tipo: datos.tipo,
    banco: datos.banco,
    ultimosDigitos: datos.ultimosDigitos,
    moneda: datos.moneda,
  });
}

export async function cambiarActivoDeCuenta(
  alcance: Alcance,
  cuentaId: string,
  activo: boolean,
): Promise<{ id: string }[]> {
  return db
    .update(cuentasInCanonico)
    .set({ activo })
    .where(
      and(
        eq(cuentasInCanonico.id, cuentaId),
        eq(cuentasInCanonico.organizacionId, alcance.organizacionId),
      ),
    )
    .returning({ id: cuentasInCanonico.id });
}

/**
 * Un alias nuevo para una cuenta — la base es la autoridad a partir de aquí
 * (task 013 §2 Decisión 3): el ETL hace *upsert* y nunca reasigna un alias
 * que ya exista, así que un alias capturado aquí sobrevive a la próxima
 * corrida.
 *
 * `cuentaId` se verifica contra la organización antes de insertar — sin
 * eso, un `cuentaId` de otra organización (impensable desde la UI, posible
 * si alguien invoca la Server Action a mano) colgaría un alias de una
 * cuenta ajena.
 */
export async function crearAliasDeCuenta(
  alcance: Alcance,
  cuentaId: string,
  alias: string,
): Promise<void> {
  const [cuenta] = await db
    .select({ id: cuentasInCanonico.id })
    .from(cuentasInCanonico)
    .where(
      and(
        eq(cuentasInCanonico.id, cuentaId),
        eq(cuentasInCanonico.organizacionId, alcance.organizacionId),
      ),
    );
  if (!cuenta) throw new Error("Esa cuenta no es de tu organización.");

  await db.insert(cuentaAliasInCanonico).values({
    organizacionId: alcance.organizacionId,
    cuentaId,
    alias,
  });
}

/** Mueve un alias existente a otra cuenta — la "reasignación" del §3.1. */
export async function reasignarAlias(
  alcance: Alcance,
  aliasId: string,
  nuevaCuentaId: string,
): Promise<void> {
  const [cuenta] = await db
    .select({ id: cuentasInCanonico.id })
    .from(cuentasInCanonico)
    .where(
      and(
        eq(cuentasInCanonico.id, nuevaCuentaId),
        eq(cuentasInCanonico.organizacionId, alcance.organizacionId),
      ),
    );
  if (!cuenta) throw new Error("Esa cuenta no es de tu organización.");

  const filas = await db
    .update(cuentaAliasInCanonico)
    .set({ cuentaId: nuevaCuentaId })
    .where(
      and(
        eq(cuentaAliasInCanonico.id, aliasId),
        eq(cuentaAliasInCanonico.organizacionId, alcance.organizacionId),
      ),
    )
    .returning({ id: cuentaAliasInCanonico.id });
  if (filas.length === 0) throw new Error("Ese alias no es de tu organización.");
}

// -----------------------------------------------------------------------------
// Partidas
// -----------------------------------------------------------------------------

export type Partida = {
  id: string;
  codigo: string;
  nombre: string;
  naturaleza: NaturalezaPartida;
  activo: boolean;
};

/** Solo `ambito = 'registro'` — el mismo filtro que ya usa `_resolver_partida()` de la 026: es el catálogo que el cliente edita, no el de underwriting. */
export async function partidasDeLaOrganizacion(
  alcance: Alcance,
): Promise<Partida[]> {
  return db
    .select({
      id: partidasInCanonico.id,
      codigo: partidasInCanonico.codigo,
      nombre: partidasInCanonico.nombre,
      naturaleza: partidasInCanonico.naturaleza,
      activo: partidasInCanonico.activo,
    })
    .from(partidasInCanonico)
    .where(
      and(
        eq(partidasInCanonico.organizacionId, alcance.organizacionId),
        eq(partidasInCanonico.ambito, "registro"),
      ),
    )
    .orderBy(asc(partidasInCanonico.nombre));
}

/** El mismo slug que ya deriva `_resolver_partida()` (026): minúsculas, espacios a `_`, 40 caracteres. No repite `canonico.norm()` —eso lo hace el índice único de la base, `canonico.norm(nombre)`, con acentos incluidos—, solo compone un código legible. */
function codigoDePartida(nombre: string): string {
  return nombre.trim().toLowerCase().replace(/\s+/g, "_").slice(0, 40);
}

export async function crearPartida(
  alcance: Alcance,
  datos: { nombre: string; naturaleza: NaturalezaPartida },
): Promise<void> {
  await db.insert(partidasInCanonico).values({
    organizacionId: alcance.organizacionId,
    codigo: codigoDePartida(datos.nombre),
    nombre: datos.nombre,
    naturaleza: datos.naturaleza,
    ambito: "registro",
  });
}

export async function editarPartida(
  alcance: Alcance,
  partidaId: string,
  datos: { nombre: string; naturaleza: NaturalezaPartida },
): Promise<{ id: string }[]> {
  return db
    .update(partidasInCanonico)
    .set({ nombre: datos.nombre, naturaleza: datos.naturaleza })
    .where(
      and(
        eq(partidasInCanonico.id, partidaId),
        eq(partidasInCanonico.organizacionId, alcance.organizacionId),
      ),
    )
    .returning({ id: partidasInCanonico.id });
}

export async function cambiarActivoDePartida(
  alcance: Alcance,
  partidaId: string,
  activo: boolean,
): Promise<{ id: string }[]> {
  return db
    .update(partidasInCanonico)
    .set({ activo })
    .where(
      and(
        eq(partidasInCanonico.id, partidaId),
        eq(partidasInCanonico.organizacionId, alcance.organizacionId),
      ),
    )
    .returning({ id: partidasInCanonico.id });
}

// -----------------------------------------------------------------------------
// Terceros
// -----------------------------------------------------------------------------

/**
 * Cuenta bancaria de un proveedor — task 039 Fase 4. Un tercero puede tener
 * varias (cambia de banco, o cobra distinto según el tipo de gasto), mismo
 * argumento que ya usa `cuenta_alias` para las cuentas de la organización.
 *
 * Solo se consulta desde `/organizacion/catalogos`, ya gateada a
 * `requiereRol("owner","admin")` en la página — la 037 restringe además la
 * lectura por RLS al mismo par de roles, así que no hay ruta por la que un
 * `editor`/`viewer` la alcance ni aunque esta función se llame mal desde
 * otro lado.
 */
export type CuentaBancariaDeTercero = {
  id: string;
  terceroId: string;
  banco: string;
  titular: string | null;
  clabe: string | null;
  numeroCuenta: string | null;
  alias: string | null;
  activa: boolean;
};

export type Tercero = {
  id: string;
  nombre: string;
  esCliente: boolean;
  esProveedor: boolean;
  esSocio: boolean;
  esBroker: boolean;
  rfc: string | null;
  email: string | null;
  telefono: string | null;
  cuentasBancarias: CuentaBancariaDeTercero[];
};

export async function tercerosDeLaOrganizacion(
  alcance: Alcance,
): Promise<Tercero[]> {
  const terceros = await db
    .select({
      id: tercerosInCanonico.id,
      nombre: tercerosInCanonico.nombre,
      esCliente: tercerosInCanonico.esCliente,
      esProveedor: tercerosInCanonico.esProveedor,
      esSocio: tercerosInCanonico.esSocio,
      esBroker: tercerosInCanonico.esBroker,
      rfc: tercerosInCanonico.rfc,
      email: tercerosInCanonico.email,
      telefono: tercerosInCanonico.telefono,
    })
    .from(tercerosInCanonico)
    .where(eq(tercerosInCanonico.organizacionId, alcance.organizacionId))
    .orderBy(asc(tercerosInCanonico.nombre));

  const cuentasBancarias = await db
    .select({
      id: tercerosCuentasBancariasInCanonico.id,
      terceroId: tercerosCuentasBancariasInCanonico.terceroId,
      banco: tercerosCuentasBancariasInCanonico.banco,
      titular: tercerosCuentasBancariasInCanonico.titular,
      clabe: tercerosCuentasBancariasInCanonico.clabe,
      numeroCuenta: tercerosCuentasBancariasInCanonico.numeroCuenta,
      alias: tercerosCuentasBancariasInCanonico.alias,
      activa: tercerosCuentasBancariasInCanonico.activa,
    })
    .from(tercerosCuentasBancariasInCanonico)
    .where(eq(tercerosCuentasBancariasInCanonico.organizacionId, alcance.organizacionId))
    .orderBy(asc(tercerosCuentasBancariasInCanonico.banco));

  return terceros.map((t) => ({
    ...t,
    cuentasBancarias: cuentasBancarias.filter((c) => c.terceroId === t.id),
  }));
}

/**
 * Verifica que el tercero sea de la organización antes de tocar sus cuentas
 * bancarias — mismo candado que ya impone `terceroYPartidaSonDeLaOrganizacion`
 * más abajo, para el mismo tipo de error (un id de otro tenant escrito a
 * mano en el formulario).
 */
async function terceroEsDeLaOrganizacion(
  alcance: Alcance,
  terceroId: string,
): Promise<boolean> {
  const [tercero] = await db
    .select({ id: tercerosInCanonico.id })
    .from(tercerosInCanonico)
    .where(
      and(
        eq(tercerosInCanonico.id, terceroId),
        eq(tercerosInCanonico.organizacionId, alcance.organizacionId),
      ),
    )
    .limit(1);

  return Boolean(tercero);
}

export type DatosDeCuentaBancaria = {
  banco: string;
  titular: string | null;
  clabe: string | null;
  numeroCuenta: string | null;
  alias: string | null;
};

export async function agregarCuentaBancaria(
  alcance: Alcance,
  terceroId: string,
  datos: DatosDeCuentaBancaria,
): Promise<{ ok: true } | { ok: false }> {
  if (!(await terceroEsDeLaOrganizacion(alcance, terceroId))) {
    return { ok: false };
  }

  await db.insert(tercerosCuentasBancariasInCanonico).values({
    organizacionId: alcance.organizacionId,
    terceroId,
    banco: datos.banco,
    titular: datos.titular,
    clabe: datos.clabe,
    numeroCuenta: datos.numeroCuenta,
    alias: datos.alias,
    creadoPor: alcance.usuarioId,
  });

  return { ok: true };
}

export async function editarCuentaBancaria(
  alcance: Alcance,
  cuentaBancariaId: string,
  datos: DatosDeCuentaBancaria,
): Promise<{ id: string }[]> {
  return db
    .update(tercerosCuentasBancariasInCanonico)
    .set({
      banco: datos.banco,
      titular: datos.titular,
      clabe: datos.clabe,
      numeroCuenta: datos.numeroCuenta,
      alias: datos.alias,
    })
    .where(
      and(
        eq(tercerosCuentasBancariasInCanonico.id, cuentaBancariaId),
        eq(tercerosCuentasBancariasInCanonico.organizacionId, alcance.organizacionId),
      ),
    )
    .returning({ id: tercerosCuentasBancariasInCanonico.id });
}

/** Desactiva/reactiva — nunca se borra, mismo patrón que `cambiarActivoDeCuenta`. */
export async function cambiarActivaCuentaBancaria(
  alcance: Alcance,
  cuentaBancariaId: string,
  activa: boolean,
): Promise<{ id: string }[]> {
  return db
    .update(tercerosCuentasBancariasInCanonico)
    .set({ activa })
    .where(
      and(
        eq(tercerosCuentasBancariasInCanonico.id, cuentaBancariaId),
        eq(tercerosCuentasBancariasInCanonico.organizacionId, alcance.organizacionId),
      ),
    )
    .returning({ id: tercerosCuentasBancariasInCanonico.id });
}

export type MarcasDeTercero = {
  esCliente: boolean;
  esProveedor: boolean;
  esSocio: boolean;
  esBroker: boolean;
};

export async function crearTercero(
  alcance: Alcance,
  datos: MarcasDeTercero & {
    nombre: string;
    rfc: string | null;
    email: string | null;
    telefono: string | null;
  },
): Promise<void> {
  await db.insert(tercerosInCanonico).values({
    organizacionId: alcance.organizacionId,
    nombre: datos.nombre,
    esCliente: datos.esCliente,
    esProveedor: datos.esProveedor,
    esSocio: datos.esSocio,
    esBroker: datos.esBroker,
    rfc: datos.rfc,
    email: datos.email,
    telefono: datos.telefono,
  });
}

export async function editarTercero(
  alcance: Alcance,
  terceroId: string,
  datos: MarcasDeTercero & {
    nombre: string;
    rfc: string | null;
    email: string | null;
    telefono: string | null;
  },
): Promise<{ id: string }[]> {
  return db
    .update(tercerosInCanonico)
    .set({
      nombre: datos.nombre,
      esCliente: datos.esCliente,
      esProveedor: datos.esProveedor,
      esSocio: datos.esSocio,
      esBroker: datos.esBroker,
      rfc: datos.rfc,
      email: datos.email,
      telefono: datos.telefono,
    })
    .where(
      and(
        eq(tercerosInCanonico.id, terceroId),
        eq(tercerosInCanonico.organizacionId, alcance.organizacionId),
      ),
    )
    .returning({ id: tercerosInCanonico.id });
}

// -----------------------------------------------------------------------------
// Reglas de ruteo — task 013 §2 Decisión 4
// -----------------------------------------------------------------------------

export type ReglaDeRuteo = {
  id: string;
  perfilId: string;
  perfilNombre: string;
  hoja: string;
  columna: string;
  valorNorm: string;
  destino: string;
  nota: string | null;
};

/**
 * ¿Ese contratista y esa partida son de la organización del alcance?
 *
 * Revisión pre-entrega (task 034, 7-sep-2026). `crearContrato()` recibía
 * `tercero_id` y `partida_id` del formulario y los escribía tal cual:
 * `insertarEn()` verifica el proyecto, pero no sabe que esas dos columnas
 * apuntan a catálogos de otra organización si alguien manipula el campo
 * oculto — y `lectura.v_contratos_obra` junta `terceros`/`partidas` por id
 * sin predicado de organización, así que el nombre de un contratista ajeno
 * habría aparecido en la pantalla de Obra del que lo manipuló. Mismo
 * patrón que `crearAliasDeCuenta()`/`crearReglaRuteo()`: comprobar contra
 * `alcance.organizacionId` antes de escribir, no confiar en la FK simple.
 */
export async function terceroYPartidaSonDeLaOrganizacion(
  alcance: Alcance,
  terceroId: string,
  partidaId: string,
): Promise<boolean> {
  const [[tercero], [partida]] = await Promise.all([
    db
      .select({ id: tercerosInCanonico.id })
      .from(tercerosInCanonico)
      .where(
        and(
          eq(tercerosInCanonico.id, terceroId),
          eq(tercerosInCanonico.organizacionId, alcance.organizacionId),
        ),
      )
      .limit(1),
    db
      .select({ id: partidasInCanonico.id })
      .from(partidasInCanonico)
      .where(
        and(
          eq(partidasInCanonico.id, partidaId),
          eq(partidasInCanonico.organizacionId, alcance.organizacionId),
        ),
      )
      .limit(1),
  ]);
  return Boolean(tercero) && Boolean(partida);
}

export async function reglasDeRuteo(alcance: Alcance): Promise<ReglaDeRuteo[]> {
  const filas = await db
    .select({
      id: reglasRuteoInIngesta.id,
      perfilId: reglasRuteoInIngesta.perfilId,
      perfilNombre: perfilesMapeoInIngesta.nombre,
      hoja: reglasRuteoInIngesta.hoja,
      columna: reglasRuteoInIngesta.columna,
      valorNorm: reglasRuteoInIngesta.valorNorm,
      destino: reglasRuteoInIngesta.destino,
      nota: reglasRuteoInIngesta.nota,
    })
    .from(reglasRuteoInIngesta)
    .innerJoin(
      perfilesMapeoInIngesta,
      eq(perfilesMapeoInIngesta.id, reglasRuteoInIngesta.perfilId),
    )
    .where(eq(reglasRuteoInIngesta.organizacionId, alcance.organizacionId))
    .orderBy(asc(reglasRuteoInIngesta.hoja), asc(reglasRuteoInIngesta.columna));

  return filas;
}

/** Los perfiles de mapeo activos de la organización — para el selector de "a qué perfil aplica" al crear una regla. */
export async function perfilesDeMapeoActivos(
  alcance: Alcance,
): Promise<{ id: string; nombre: string }[]> {
  return db
    .select({ id: perfilesMapeoInIngesta.id, nombre: perfilesMapeoInIngesta.nombre })
    .from(perfilesMapeoInIngesta)
    .where(
      and(
        eq(perfilesMapeoInIngesta.organizacionId, alcance.organizacionId),
        eq(perfilesMapeoInIngesta.activo, true),
      ),
    )
    .orderBy(asc(perfilesMapeoInIngesta.nombre));
}

/**
 * `valorNorm` se normaliza en la base, con `canonico.norm()` — el mismo que
 * usan `cuenta_alias.alias_norm`/`terceros.nombre_norm` como columna
 * generada. Aquí no es columna generada (`reglas_ruteo.valor_norm` es un
 * `text` normal), así que se normaliza a mano en el `insert` en vez de
 * reimplementar `unaccent()` en TypeScript, que divergiría del criterio real
 * de la base.
 */
export async function crearReglaRuteo(
  alcance: Alcance,
  datos: {
    perfilId: string;
    hoja: string;
    columna: string;
    valor: string;
    destino: string;
    nota: string | null;
  },
): Promise<void> {
  const [perfil] = await db
    .select({ id: perfilesMapeoInIngesta.id })
    .from(perfilesMapeoInIngesta)
    .where(
      and(
        eq(perfilesMapeoInIngesta.id, datos.perfilId),
        eq(perfilesMapeoInIngesta.organizacionId, alcance.organizacionId),
      ),
    );
  if (!perfil) throw new Error("Ese perfil no es de tu organización.");

  await db.insert(reglasRuteoInIngesta).values({
    organizacionId: alcance.organizacionId,
    perfilId: datos.perfilId,
    hoja: datos.hoja,
    columna: datos.columna,
    valorNorm: sql`canonico.norm(${datos.valor})`,
    destino: datos.destino,
    nota: datos.nota,
  });
}

export async function eliminarReglaRuteo(
  alcance: Alcance,
  reglaId: string,
): Promise<void> {
  await db
    .delete(reglasRuteoInIngesta)
    .where(
      and(
        eq(reglasRuteoInIngesta.id, reglaId),
        eq(reglasRuteoInIngesta.organizacionId, alcance.organizacionId),
      ),
    );
}
