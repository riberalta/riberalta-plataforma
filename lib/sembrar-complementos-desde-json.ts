import "server-only";

import { readFileSync } from "node:fs";
import { and, eq, isNull, sql } from "drizzle-orm";

import { actualizarEn, insertarEn, seleccionarEn } from "./db/alcance.ts";
import { db } from "./db/index.ts";
import {
  documentosInIngesta,
  pagosRecibidosInCanonico,
  planPagosInCanonico,
  presupuestoInCanonico,
  unidadesVentaInCanonico,
} from "./db/schema.ts";
import {
  clienteDelPago,
  compararLlaves,
  exigir,
  exigirNaturalezaCompatible,
  llaveDePago,
  resumenDePagos,
  validar,
  type Archivo,
} from "./complementos-formato.ts";
import { idDeComprador, proyectoPorSlug, resolverOperacion, type Operacion } from "./sembrar-comun.ts";

/**
 * Completa un proyecto ya dado de alta con lo que la ingesta del Modelo
 * Financiero no lee — task 042, 12-oct-2026 (Rancho Las Águilas).
 *
 *   npm run proyecto:complementar -- Desarrollo/plataforma/salida/complementos_<proyecto>.json
 *   npm run proyecto:complementar -- <json> --solo-ligar   (cada mes, tras promover)
 *   npm run proyecto:complementar -- <json> --simular      (no escribe: dice qué haría)
 *
 * Cinco pasos, cada uno idempotente por su cuenta, en este orden:
 *
 * 1. **Unidades** — precio, estatus, canal, comprador, fecha de venta y nota,
 *    desde la Lista de Precios/Contratos. Es un `update` por etiqueta: correr
 *    dos veces deja lo mismo.
 * 2. **Presupuesto** por partida (`etiqueta_version = 'baseline'`). Si el
 *    proyecto ya tiene presupuesto, no se toca.
 * 3. **Plan de pagos** (calendario contractual). Si ya tiene, no se toca.
 * 4. **Pagos recibidos** (opcional, task 066 fase 3, Rubén Darío 71). El Modelo del
 *    comité de RD71 no es del formato que lee `/carga`, así que sus pagos entran
 *    aquí, por **unidad explícita** (no por comprador: hay compradores con
 *    varias unidades), con `forma_pago` (`especie`/`permuta` no son caja) y su
 *    cita (regla 3). Si el proyecto ya tiene pagos, no se toca (guarda de conteo).
 * 5. **Ligar pagos a su unidad** — `pagos_recibidos` sin `unidad_venta_id`
 *    cuyo `cliente_id` es el comprador de exactamente una unidad del
 *    proyecto. La ingesta los deja en `null` a propósito (no adivina por la
 *    nota); aquí la liga sale de un dato, no del texto. Se corre después de
 *    promover el Modelo Financiero, y otra vez cada mes **con
 *    `--solo-ligar`**: solo toca lo que sigue suelto, y no vuelve a pisar las
 *    unidades (que pudieron avanzar a escriturada en la app).
 *
 * `--simular` (regla 4: nada se escribe sin que una persona vea qué cambia):
 * hace TODAS las validaciones y lecturas, no escribe nada y imprime conteos,
 * sumas de pagos (caja contra especie/permuta, por forma de pago) y unidades
 * afectadas. En producción el alta de un tablero reconstruido es una EXCEPCIÓN a
 * la regla 4 (no pasa por staging ni por la promoción de `/carga`): solo con
 * simulación revisada, respaldo previo y aprobación escrita de Alberto.
 *
 * Trazabilidad: si el JSON trae `documento` (nombre, hash, bytes del tablero), se
 * registra en `ingesta.documentos` (sin subir el archivo a Storage: `ruta_storage`
 * queda nula) y todo lo que escribe lleva su `documento_id` y su `origen`
 * (`reconstruido` para un tablero derivado del Modelo; `excel` por omisión).
 *
 * Sin transacción, a propósito: `insertarEn`/`actualizarEn` usan el `db` global de
 * `alcance.ts` y no aceptan un `tx`; envolver los pasos exigiría tocar esa frontera.
 * Lo que protege contra una corrida a medias son las guardas de "ya hay filas" y
 * de conteo en cada paso (un paso truncado falla fuerte al re-correr).
 *
 * El JSON vive en `salida/` (regla 7) y cada fila trae su `fuente_ref`
 * (regla 3). Ninguna cifra se calcula aquí: los montos vienen del archivo.
 */

type UnidadVenta = { id: string; etiqueta: string; clienteId: string | null };

const SIMULAR = process.argv.includes("--simular");

/** Registra el tablero en `ingesta.documentos` (por hash: idempotente) y devuelve su id. */
async function registrarDocumento(op: Operacion, proyectoId: string, archivo: Archivo): Promise<string | null> {
  const d = archivo.documento;
  if (!d) return null;
  const [ya] = await seleccionarEn(op.alcance, documentosInIngesta, and(eq(documentosInIngesta.hashSha256, d.hash_sha256), eq(documentosInIngesta.proyectoId, proyectoId)));
  if (ya) {
    console.log(`Documento de origen: ya registrado (${d.nombre_archivo}, sha256 ${d.hash_sha256.slice(0, 12)}…).`);
    return ya.id;
  }
  if (SIMULAR) {
    console.log(`Documento de origen: se registraría ${d.nombre_archivo} (sha256 ${d.hash_sha256.slice(0, 12)}…, ${d.bytes} bytes), sin subirlo a Storage.`);
    return null;
  }
  const [creado] = await insertarEn(op.alcance, documentosInIngesta, proyectoId, {
    tipo: "excel",
    nombreArchivo: d.nombre_archivo,
    hashSha256: d.hash_sha256,
    bytes: d.bytes,
    subidoPor: op.operadorId,
    modulo: "cobranza",
    metadata: {
      derivado_de: "Modelo Financiero del comité (tablero reconstruido por el prototipo)",
      origen: archivo.origen ?? "excel",
      sin_archivo_en_storage: true,
      registrado_por_script: "sembrar-complementos-desde-json",
    },
  });
  console.log(`Documento de origen registrado: ${d.nombre_archivo}.`);
  return creado!.id as string;
}

async function unidadesDelProyecto(op: Operacion, proyectoId: string): Promise<Map<string, UnidadVenta>> {
  const filas = await seleccionarEn(op.alcance, unidadesVentaInCanonico, eq(unidadesVentaInCanonico.proyectoId, proyectoId));
  return new Map(filas.map((f) => [f.etiqueta, { id: f.id, etiqueta: f.etiqueta, clienteId: f.clienteId }]));
}

async function actualizarUnidades(op: Operacion, proyectoId: string, archivo: Archivo, documentoId: string | null): Promise<void> {
  const existentes = await unidadesDelProyecto(op, proyectoId);
  for (const u of archivo.unidades) {
    exigir(existentes.has(u.etiqueta), `la unidad "${u.etiqueta}" no existe en el proyecto`);
  }
  if (SIMULAR) {
    console.log(`Unidades: se actualizarían ${archivo.unidades.length} (todas existen en el proyecto).`);
    return;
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
        origen: archivo.origen ?? "excel",
        ...(documentoId ? { documentoId } : {}),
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

async function sembrarPresupuesto(op: Operacion, proyectoId: string, archivo: Archivo, documentoId: string | null): Promise<void> {
  const ya = await seleccionarEn(op.alcance, presupuestoInCanonico, eq(presupuestoInCanonico.proyectoId, proyectoId));
  if (ya.length > 0) {
    // Una corrida que murió a la mitad dejaría un presupuesto truncado que
    // "ya existe": se avisa fuerte en vez de seguir como si estuviera completo.
    exigir(ya.length === archivo.presupuesto.length, `Presupuesto incompleto: hay ${ya.length} filas y el archivo trae ${archivo.presupuesto.length}`);
    console.log(`Presupuesto: ya hay ${ya.length} filas — no se toca.`);
    return;
  }
  // `partidas` es catálogo de organización (sin proyecto_id): acotado a mano.
  // La búsqueda usa el mismo criterio que `ingesta._resolver_partida` (ámbito
  // 'registro', nombre normalizado con `canonico.norm`), para que la carga del
  // Modelo Financiero encuentre la misma fila. Una partida que ya existe con
  // otra naturaleza que la del archivo es un conflicto: se falla, no se ignora.
  const partidaIds = new Map<string, string>();
  for (const p of archivo.presupuesto) {
    const [existente] = await db.execute<{ id: string; naturaleza: string }>(
      sql`select id, naturaleza::text as naturaleza from canonico.partidas
          where organizacion_id = ${op.organizacionId}::uuid and ambito = 'registro'
            and canonico.norm(nombre) = canonico.norm(${p.partida}::text)
          limit 1`,
    );
    if (existente) {
      exigirNaturalezaCompatible(p.partida, existente.naturaleza, p.naturaleza);
      partidaIds.set(p.partida, existente.id);
      continue;
    }
    exigir(p.naturaleza !== undefined, `partida "${p.partida}" no está en el catálogo y el archivo no trae su naturaleza`);
    if (SIMULAR) {
      // La simulación hace la misma búsqueda y las mismas validaciones, pero no crea nada.
      console.log(`Partida que se crearía en el catálogo: ${p.partida} (${p.naturaleza})`);
      continue;
    }
    const definicion = sql`jsonb_build_object('naturaleza_por_partida', jsonb_build_object(canonico.norm(${p.partida}::text), ${p.naturaleza}::text))`;
    const [creada] = await db.execute<{ id: string }>(
      sql`select ingesta._resolver_partida(${op.organizacionId}::uuid, ${p.partida}::text, ${definicion}) as id`,
    );
    exigir(!!creada?.id, `no se pudo crear la partida "${p.partida}"`);
    partidaIds.set(p.partida, creada.id);
    console.log(`Partida creada en el catálogo: ${p.partida} (${p.naturaleza})`);
  }

  if (SIMULAR) {
    console.log(`Presupuesto: se sembrarían ${archivo.presupuesto.length} partidas (las nuevas, arriba, se crearían); partidas ya en el catálogo verificadas.`);
    return;
  }
  for (const p of archivo.presupuesto) {
    await insertarEn(op.alcance, presupuestoInCanonico, proyectoId, {
      partidaId: partidaIds.get(p.partida)!,
      etiquetaVersion: "baseline",
      monto: p.monto,
      origen: archivo.origen ?? "excel",
      ...(documentoId ? { documentoId } : {}),
      fuenteRef: p.fuente_ref,
      businessKey: `presupuesto:${p.partida}:baseline`,
    });
  }
  console.log(`Presupuesto: ${archivo.presupuesto.length} partidas sembradas.`);
}

async function sembrarPlanPagos(op: Operacion, proyectoId: string, archivo: Archivo, documentoId: string | null): Promise<void> {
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
  if (SIMULAR) {
    console.log(`Plan de pagos: se sembrarían ${archivo.plan_pagos.length} pagos en ${new Set(archivo.plan_pagos.map((p) => p.etiqueta)).size} unidades.`);
    return;
  }

  for (const p of archivo.plan_pagos) {
    const unidad = unidades.get(p.etiqueta)!;
    await insertarEn(op.alcance, planPagosInCanonico, proyectoId, {
      unidadVentaId: unidad.id,
      clienteId: unidad.clienteId,
      concepto: p.concepto,
      numeroPago: p.numero_pago,
      monto: p.monto,
      fechaProgramada: p.fecha_programada,
      origen: archivo.origen ?? "excel",
      ...(documentoId ? { documentoId } : {}),
      fuenteRef: p.fuente_ref,
      businessKey: `plan:${p.etiqueta}:${p.numero_pago}`,
    });
  }
  console.log(`Plan de pagos: ${archivo.plan_pagos.length} pagos sembrados.`);
}

async function sembrarPagosRecibidos(op: Operacion, proyectoId: string, archivo: Archivo, documentoId: string | null): Promise<void> {
  const pagos = archivo.pagos_recibidos;
  if (!pagos) return;
  const unidades = await unidadesDelProyecto(op, proyectoId);
  for (const p of pagos) exigir(unidades.has(p.etiqueta), `pago de "${p.etiqueta}" sin unidad en el proyecto`);

  // La guarda es por LLAVES, no por conteo: pagos con otras llaves son de otra
  // carga (u otra versión del tablero) y no se mezclan; si solo faltan llaves del
  // archivo, es una corrida que se cortó y se completa sin duplicar.
  const existentes = await seleccionarEn(op.alcance, pagosRecibidosInCanonico, eq(pagosRecibidosInCanonico.proyectoId, proyectoId));
  const llaves = pagos.map(llaveDePago);
  const { ajenas, faltantes } = compararLlaves(existentes.map((e) => e.businessKey), llaves);
  exigir(
    ajenas.length === 0,
    `el proyecto ya tiene ${ajenas.length} pago(s) con llaves que este archivo no trae (p. ej. "${ajenas[0]}"): es de otra carga; no se mezcla`,
  );

  const r = resumenDePagos(pagos);
  console.log(
    `Pagos recibidos: ${r.renglones} en el archivo, ${r.unidades} unidades; caja ${r.caja}, no caja (especie/permuta) ${r.no_caja}; ` +
      `por forma: ${Object.entries(r.por_forma).map(([k, v]) => `${k} ${v.renglones} (${v.monto})`).join(", ")}.`,
  );
  if (faltantes.length === 0) {
    console.log(`Pagos recibidos: ya están los ${existentes.length} — no se tocan.`);
    return;
  }
  if (existentes.length > 0) console.log(`Pagos recibidos: corrida previa cortada, faltan ${faltantes.length} de ${pagos.length}; se completan.`);
  if (SIMULAR) {
    console.log(`Pagos recibidos: se sembrarían ${faltantes.length}.`);
    return;
  }

  const pendientes = new Set(faltantes);
  let sembrados = 0;
  for (const p of pagos) {
    const llave = llaveDePago(p);
    if (!pendientes.has(llave)) continue;
    const unidad = unidades.get(p.etiqueta)!;
    await insertarEn(op.alcance, pagosRecibidosInCanonico, proyectoId, {
      unidadVentaId: unidad.id,
      clienteId: clienteDelPago(p, unidad.clienteId),
      concepto: p.concepto,
      monto: p.monto,
      fechaRecibido: p.fecha_recibido,
      formaPago: p.forma_pago,
      nota: p.nota,
      origen: archivo.origen ?? "excel",
      ...(documentoId ? { documentoId } : {}),
      fuenteRef: p.fuente_ref,
      businessKey: llave,
    });
    sembrados += 1;
  }
  console.log(`Pagos recibidos: ${sembrados} sembrados (por unidad explícita).`);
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

  if (SIMULAR) console.log("SIMULACIÓN: no se escribe nada.");
  if (!process.argv.includes("--solo-ligar")) {
    const documentoId = await registrarDocumento(op, proyectoId, archivo);
    await actualizarUnidades(op, proyectoId, archivo, documentoId);
    await sembrarPresupuesto(op, proyectoId, archivo, documentoId);
    await sembrarPlanPagos(op, proyectoId, archivo, documentoId);
    await sembrarPagosRecibidos(op, proyectoId, archivo, documentoId);
  }
  if (SIMULAR) {
    console.log("SIMULACIÓN terminada. (El ligado por comprador de `--solo-ligar` no se simula.)");
    return;
  }
  await ligarPagos(op, proyectoId);
}

main()
  .then(() => process.exit(0))
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
