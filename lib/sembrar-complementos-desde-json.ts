import "server-only";

import { readFileSync } from "node:fs";
import { and, eq, isNull } from "drizzle-orm";

import { actualizarEn, insertarEn, seleccionarEn } from "./db/alcance.ts";
import { db } from "./db/index.ts";
import {
  pagosRecibidosInCanonico,
  partidasInCanonico,
  planPagosInCanonico,
  presupuestoInCanonico,
  unidadesVentaInCanonico,
} from "./db/schema.ts";
import { idDeComprador, proyectoPorSlug, resolverOperacion, type Operacion } from "./sembrar-comun.ts";

/**
 * Completa un proyecto ya dado de alta con lo que la ingesta del Modelo
 * Financiero no lee — task 042, 12-oct-2026 (Rancho Las Águilas).
 *
 *   npm run proyecto:complementar -- Desarrollo/plataforma/salida/complementos_<proyecto>.json
 *   npm run proyecto:complementar -- <json> --solo-ligar   (cada mes, tras promover)
 *
 * Cuatro pasos, cada uno idempotente por su cuenta, en este orden:
 *
 * 1. **Unidades** — precio, estatus, canal, comprador, fecha de venta y nota,
 *    desde la Lista de Precios/Contratos. Es un `update` por etiqueta: correr
 *    dos veces deja lo mismo.
 * 2. **Presupuesto** por partida (`etiqueta_version = 'baseline'`). Si el
 *    proyecto ya tiene presupuesto, no se toca.
 * 3. **Plan de pagos** (calendario contractual). Si ya tiene, no se toca.
 * 4. **Ligar pagos a su unidad** — `pagos_recibidos` sin `unidad_venta_id`
 *    cuyo `cliente_id` es el comprador de exactamente una unidad del
 *    proyecto. La ingesta los deja en `null` a propósito (no adivina por la
 *    nota); aquí la liga sale de un dato, no del texto. Se corre después de
 *    promover el Modelo Financiero, y otra vez cada mes **con
 *    `--solo-ligar`**: solo toca lo que sigue suelto, y no vuelve a pisar las
 *    unidades (que pudieron avanzar a escriturada en la app).
 *
 * El JSON vive en `salida/` (regla 7) y cada fila trae su `fuente_ref`
 * (regla 3). Ninguna cifra se calcula aquí: los montos vienen del archivo.
 */

type Archivo = {
  organizacion_slug: string;
  proyecto_slug: string;
  unidades: {
    etiqueta: string;
    precio_lista: string;
    estatus: "disponible" | "apartada" | "vendida";
    canal: "propia" | "broker" | null;
    cliente: string | null;
    fecha_venta: string | null;
    nota_legal: string | null;
    fuente_ref: Record<string, unknown>;
  }[];
  presupuesto: { partida: string; monto: string; fuente_ref: Record<string, unknown> }[];
  plan_pagos: {
    etiqueta: string;
    numero_pago: number;
    concepto: "mensualidad" | "escrituracion";
    monto: string;
    fecha_programada: string;
    fuente_ref: Record<string, unknown>;
  }[];
};

const DECIMAL = /^-?\d+(\.\d{1,2})?$/;
const FECHA = /^\d{4}-\d{2}-\d{2}$/;

function exigir(condicion: boolean, mensaje: string): asserts condicion {
  if (!condicion) throw new Error(`JSON de complementos inválido: ${mensaje}`);
}

function validar(crudo: unknown): Archivo {
  const a = crudo as Archivo;
  exigir(typeof a?.organizacion_slug === "string" && typeof a.proyecto_slug === "string", "slugs");
  exigir(Array.isArray(a.unidades) && Array.isArray(a.presupuesto) && Array.isArray(a.plan_pagos), "secciones");
  a.unidades.forEach((u, i) => {
    exigir(DECIMAL.test(u.precio_lista), `unidades[${i}].precio_lista`);
    exigir(["disponible", "apartada", "vendida"].includes(u.estatus), `unidades[${i}].estatus`);
    exigir(u.fecha_venta === null || FECHA.test(u.fecha_venta), `unidades[${i}].fecha_venta`);
    exigir(u.estatus === "disponible" || u.cliente !== null, `unidades[${i}] vendida sin comprador`);
  });
  a.presupuesto.forEach((p, i) => exigir(DECIMAL.test(p.monto) && !!p.partida, `presupuesto[${i}]`));
  a.plan_pagos.forEach((p, i) =>
    exigir(DECIMAL.test(p.monto) && FECHA.test(p.fecha_programada) && Number(p.monto) > 0, `plan_pagos[${i}]`),
  );
  return a;
}

type UnidadVenta = { id: string; etiqueta: string; clienteId: string | null };

async function unidadesDelProyecto(op: Operacion, proyectoId: string): Promise<Map<string, UnidadVenta>> {
  const filas = await seleccionarEn(op.alcance, unidadesVentaInCanonico, eq(unidadesVentaInCanonico.proyectoId, proyectoId));
  return new Map(filas.map((f) => [f.etiqueta, { id: f.id, etiqueta: f.etiqueta, clienteId: f.clienteId }]));
}

async function actualizarUnidades(op: Operacion, proyectoId: string, archivo: Archivo): Promise<void> {
  const existentes = await unidadesDelProyecto(op, proyectoId);
  for (const u of archivo.unidades) {
    exigir(existentes.has(u.etiqueta), `la unidad "${u.etiqueta}" no existe en el proyecto`);
  }
  // Compradores primero: si uno falla, ninguna unidad quedó a medias.
  const compradores = new Map<string, string>();
  for (const u of archivo.unidades) {
    if (u.cliente) compradores.set(u.cliente, await idDeComprador(op.organizacionId, u.cliente));
  }
  for (const u of archivo.unidades) {
    const escritas = await actualizarEn(
      op.alcance,
      unidadesVentaInCanonico,
      {
        precioLista: u.precio_lista,
        estatus: u.estatus,
        canal: u.canal,
        clienteId: u.cliente ? compradores.get(u.cliente)! : null,
        fechaVenta: u.fecha_venta,
        notaLegal: u.nota_legal,
        fuenteRef: u.fuente_ref,
        actualizadoPor: op.operadorId,
        actualizadoEn: new Date().toISOString(),
      },
      eq(unidadesVentaInCanonico.proyectoId, proyectoId),
      eq(unidadesVentaInCanonico.etiqueta, u.etiqueta),
    );
    exigir(escritas.length === 1, `"${u.etiqueta}" actualizó ${escritas.length} filas`);
  }
  console.log(`Unidades: ${archivo.unidades.length} actualizadas.`);
}

async function sembrarPresupuesto(op: Operacion, proyectoId: string, archivo: Archivo): Promise<void> {
  const ya = await seleccionarEn(op.alcance, presupuestoInCanonico, eq(presupuestoInCanonico.proyectoId, proyectoId));
  if (ya.length > 0) {
    // Una corrida que murió a la mitad dejaría un presupuesto truncado que
    // "ya existe": se avisa fuerte en vez de seguir como si estuviera completo.
    exigir(ya.length === archivo.presupuesto.length, `Presupuesto incompleto: hay ${ya.length} filas y el archivo trae ${archivo.presupuesto.length}`);
    console.log(`Presupuesto: ya hay ${ya.length} filas — no se toca.`);
    return;
  }
  // `partidas` es catálogo de organización (sin proyecto_id): acotado a mano.
  const partidas = await db
    .select({ id: partidasInCanonico.id, nombre: partidasInCanonico.nombre })
    .from(partidasInCanonico)
    .where(eq(partidasInCanonico.organizacionId, op.organizacionId));
  const porNombre = new Map(partidas.map((p) => [p.nombre, p.id]));
  for (const p of archivo.presupuesto) exigir(porNombre.has(p.partida), `partida "${p.partida}" no está en el catálogo`);

  for (const p of archivo.presupuesto) {
    await insertarEn(op.alcance, presupuestoInCanonico, proyectoId, {
      partidaId: porNombre.get(p.partida)!,
      etiquetaVersion: "baseline",
      monto: p.monto,
      origen: "excel",
      fuenteRef: p.fuente_ref,
      businessKey: `presupuesto:${p.partida}:baseline`,
    });
  }
  console.log(`Presupuesto: ${archivo.presupuesto.length} partidas sembradas.`);
}

async function sembrarPlanPagos(op: Operacion, proyectoId: string, archivo: Archivo): Promise<void> {
  const ya = await seleccionarEn(op.alcance, planPagosInCanonico, eq(planPagosInCanonico.proyectoId, proyectoId));
  if (ya.length > 0) {
    // Una corrida que murió a la mitad dejaría un plan de pagos truncado que
    // "ya existe": se avisa fuerte en vez de seguir como si estuviera completo.
    exigir(ya.length === archivo.plan_pagos.length, `Plan de pagos incompleto: hay ${ya.length} filas y el archivo trae ${archivo.plan_pagos.length}`);
    console.log(`Plan de pagos: ya hay ${ya.length} filas — no se toca.`);
    return;
  }
  const unidades = await unidadesDelProyecto(op, proyectoId);
  for (const p of archivo.plan_pagos) exigir(unidades.has(p.etiqueta), `plan de "${p.etiqueta}" sin unidad`);

  for (const p of archivo.plan_pagos) {
    const unidad = unidades.get(p.etiqueta)!;
    await insertarEn(op.alcance, planPagosInCanonico, proyectoId, {
      unidadVentaId: unidad.id,
      clienteId: unidad.clienteId,
      concepto: p.concepto,
      numeroPago: p.numero_pago,
      monto: p.monto,
      fechaProgramada: p.fecha_programada,
      origen: "excel",
      fuenteRef: p.fuente_ref,
      businessKey: `plan:${p.etiqueta}:${p.numero_pago}`,
    });
  }
  console.log(`Plan de pagos: ${archivo.plan_pagos.length} pagos sembrados.`);
}

async function ligarPagos(op: Operacion, proyectoId: string): Promise<void> {
  const unidades = [...(await unidadesDelProyecto(op, proyectoId)).values()];
  // Un comprador con dos unidades no se liga: el dato no dice a cuál va cada pago.
  const porCliente = new Map<string, UnidadVenta[]>();
  for (const u of unidades) {
    if (u.clienteId) porCliente.set(u.clienteId, [...(porCliente.get(u.clienteId) ?? []), u]);
  }
  let ligados = 0;
  for (const [clienteId, suyas] of porCliente) {
    if (suyas.length !== 1) {
      console.log(`  comprador con ${suyas.length} unidades — sus pagos se quedan sin ligar`);
      continue;
    }
    const filas = await actualizarEn(
      op.alcance,
      pagosRecibidosInCanonico,
      { unidadVentaId: suyas[0]!.id },
      and(
        eq(pagosRecibidosInCanonico.proyectoId, proyectoId),
        eq(pagosRecibidosInCanonico.clienteId, clienteId),
        isNull(pagosRecibidosInCanonico.unidadVentaId),
      ),
    );
    ligados += filas.length;
  }
  const sueltos = await seleccionarEn(
    op.alcance,
    pagosRecibidosInCanonico,
    and(eq(pagosRecibidosInCanonico.proyectoId, proyectoId), isNull(pagosRecibidosInCanonico.unidadVentaId)),
  );
  console.log(`Pagos ligados ahora: ${ligados}. Siguen sin unidad: ${sueltos.length}.`);
}

async function main(): Promise<void> {
  const ruta = process.argv[2];
  if (!ruta) throw new Error("Uso: npm run proyecto:complementar -- <ruta al JSON de complementos>");
  const archivo = validar(JSON.parse(readFileSync(ruta, "utf-8")));
  const op = await resolverOperacion(archivo.organizacion_slug);
  const proyectoId = await proyectoPorSlug(op, archivo.proyecto_slug);

  if (!process.argv.includes("--solo-ligar")) {
    await actualizarUnidades(op, proyectoId, archivo);
    await sembrarPresupuesto(op, proyectoId, archivo);
    await sembrarPlanPagos(op, proyectoId, archivo);
  }
  await ligarPagos(op, proyectoId);
}

main()
  .then(() => process.exit(0))
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
