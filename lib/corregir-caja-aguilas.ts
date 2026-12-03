import "server-only";

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join } from "node:path";
import { sql, TransactionRollbackError } from "drizzle-orm";
import XLSX from "xlsx";

import { exigirRolQueEscribe } from "./db/alcance.ts";
import { db } from "./db/index.ts";
import { proyectoPorSlug, resolverOperacion } from "./sembrar-comun.ts";

/**
 * Corrige la cuenta de cada movimiento de Rancho Las Águilas con el archivo de
 * caja de Manuel — task 054, 13-oct-2026.
 *
 *   npm run aguilas:caja -- <RiberAlta_BaseDatos_Aguilas_1.xlsx>             (en seco)
 *   npm run aguilas:caja -- <RiberAlta_BaseDatos_Aguilas_1.xlsx> --ensayo    (escribe, mide y revierte)
 *   npm run aguilas:caja -- <RiberAlta_BaseDatos_Aguilas_1.xlsx> --aplicar
 *
 * El Modelo Financiero no trae la cuenta por renglón: los gastos quedaron sin
 * `cuenta_id` y los cobros en efectivo en el Fideicomiso 10395 (asunción del
 * task 031). El archivo de caja sí la trae. Este script:
 *
 * 1. **Empata** cada renglón del archivo con producción, 1 a 1: fecha + monto,
 *    y si hay empate múltiple, el beneficiario/cliente. Exige que la forma de
 *    pago coincida. Si algo no empata, **se detiene sin escribir nada**.
 * 2. **Gastos:** cierra la versión vigente con `canonico.cerrar_version()` e
 *    inserta la nueva con la cuenta del archivo y `reemplaza_a` — el mismo
 *    patrón de `ingesta.aplicar_corrida()`, nunca un `update` en sitio.
 * 3. **Cobros:** `update` de `cuenta_id` (la tabla no es bitemporal; el
 *    respaldo JSONL va antes).
 * 4. **"Aportación RA" ($2 M):** es capital, no cobranza. Se inserta en
 *    `movimientos_capital` y el cobro se marca `cancelado`. No se borra a
 *    propósito: la promoción del Modelo hace `on conflict do nothing`, así que
 *    un renglón borrado volvería a entrar como cobro en la siguiente carga.
 *
 * La devolución de PH-4 viene en el archivo como gasto ("Otros / Mecánica de
 * Suelos"); en producción ya es un cobro negativo y así se queda — se empata
 * contra ese cobro y no se escribe como gasto.
 *
 * Todo corre en una sola transacción. Idempotente: lo que ya tiene la cuenta
 * correcta no se toca, y la aportación lleva `business_key` fijo.
 *
 * 🚨 Re-promover el Modelo Financiero de Águilas **borra estas cuentas**:
 * `aplicar_corrida` cierra cada gasto y lo reinserta con la cuenta del perfil,
 * que el Modelo no trae (null). Después de una promoción hay que volver a
 * correr este script con el archivo de caja vigente (task 054 §3).
 */

const CUENTA_POR_CLAVE: Record<string, string> = {
  "Banorte-Fid": "Fideicomiso 10395",
  "Efectivo-Caja": "Efectivo",
};
const UNIDAD_APORTACION = "Aportación RA";
const LLAVE_APORTACION = "task054:aportacion-ra:2024-12-20";
const ES_DEVOLUCION = /regreso anticipo/i;

type Renglon = { hoja: string; fila: number; fecha: string; centavos: bigint; formaPago: string; clave: string; quien: string; nota: string };
type Gasto = { id: string; fecha: string; monto: string; forma_pago: string | null; cuenta_id: string | null; beneficiario: string | null };
type Pago = { id: string; fecha: string; monto: string; forma_pago: string | null; cuenta_id: string | null; cliente: string | null; cliente_id: string | null; nota: string | null };

const norm = (s: string | null) =>
  (s ?? "").normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

/** "2000000.00" → 200000000n, sin pasar por flotante. */
function centavosDeTexto(monto: string): bigint {
  const [entero, dec = ""] = monto.split(".");
  return BigInt(entero + dec.padEnd(2, "0").slice(0, 2));
}

function fechaDeCelda(valor: unknown): string {
  if (typeof valor === "number") {
    const f = XLSX.SSF.parse_date_code(valor);
    return `${f.y}-${String(f.m).padStart(2, "0")}-${String(f.d).padStart(2, "0")}`;
  }
  if (typeof valor === "string" && /^\d{4}-\d{2}-\d{2}/.test(valor)) return valor.slice(0, 10);
  throw new Error(`Fecha ilegible: ${String(valor)}`);
}

function leerHoja(libro: XLSX.WorkBook, hoja: string, campos: { fecha: string; quien: string; nota: string }): Renglon[] {
  const ws = libro.Sheets[hoja];
  if (!ws) throw new Error(`El archivo no trae la pestaña "${hoja}".`);
  const filas = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { defval: null, raw: true });
  return filas
    .map((f, i) => ({ f, fila: i + 2 }))
    .filter(({ f }) => f.monto !== null && f[campos.quien] !== null)
    .map(({ f, fila }) => ({
      hoja,
      fila,
      fecha: fechaDeCelda(f[campos.fecha]),
      centavos: BigInt(Math.round(Number(f.monto) * 100)),
      formaPago: norm(String(f.forma_pago)),
      clave: String(f.cuenta),
      quien: String(f[campos.quien]),
      nota: String(f[campos.nota] ?? ""),
    }));
}

/** ¿Todas las palabras de `corto` están en `largo`? "Eduardo Galvez" ⊂ "Jorge Eduardo Gálvez Martínez". */
const nombreContenido = (largo: string | null, corto: string) => {
  const palabras = new Set(norm(largo).split(" "));
  const buscadas = norm(corto).split(" ").filter(Boolean);
  return buscadas.length > 0 && buscadas.every((p) => palabras.has(p));
};

/**
 * Uno y solo uno, o un error con el porqué. `nombre` desempata. Si quedan
 * varios y son gemelos exactos (misma fecha, monto y nombre — p. ej. dos
 * mensualidades de PH-2 del 2025-10-07 por $320,001.97), son intercambiables:
 * se toma el primero libre y el siguiente renglón toma el otro.
 */
function empatar<T extends { id: string; fecha: string; monto: string }>(
  r: Renglon,
  candidatos: T[],
  usados: Set<string>,
  nombreDe: (c: T) => string | null,
  nombre: string,
): T | string {
  const mismos = candidatos.filter(
    (c) => !usados.has(c.id) && c.fecha === r.fecha && centavosDeTexto(c.monto) === r.centavos,
  );
  const elegidos = mismos.length > 1 ? mismos.filter((c) => nombreContenido(nombreDe(c), nombre)) : mismos;
  if (elegidos.length === 1) return elegidos[0];
  if (elegidos.length > 1 && new Set(elegidos.map((c) => norm(nombreDe(c)))).size === 1) return elegidos[0];
  return `${r.hoja} fila ${r.fila} (${r.fecha}, ${r.centavos} ¢, ${nombre}): ${elegidos.length} candidatos`;
}

async function main(): Promise<void> {
  const ruta = process.argv[2];
  if (!ruta) throw new Error("Uso: npm run aguilas:caja -- <archivo de caja .xlsx> [--aplicar]");
  const aplicar = process.argv.includes("--aplicar");
  const ensayo = process.argv.includes("--ensayo");

  const op = await resolverOperacion("riberalta");
  const proyectoId = await proyectoPorSlug(op, "rancho_las_aguilas");
  exigirRolQueEscribe(op.alcance);
  const org = op.organizacionId;

  const libro = XLSX.read(readFileSync(ruta), { type: "buffer" });
  const archivo = basename(ruta);
  const gastosArchivo = leerHoja(libro, "Gastos", { fecha: "fecha", quien: "referencia", nota: "referencia" });
  const pagosArchivo = leerHoja(libro, "Pagos_Recibidos", { fecha: "fecha_pago", quien: "unidad", nota: "nota" });

  const cuentas = new Map<string, string>();
  for (const [clave, nombre] of Object.entries(CUENTA_POR_CLAVE)) {
    const filas = await db.execute<{ id: string }>(
      sql`select id from canonico.cuentas where organizacion_id = ${org} and nombre = ${nombre}`,
    );
    if (filas.length !== 1) throw new Error(`La cuenta "${nombre}" no existe (o está repetida) en la organización.`);
    cuentas.set(clave, filas[0].id);
  }

  const gastos = (await db.execute<Gasto>(sql`
    select g.id, g.fecha::text as fecha, g.monto::text as monto, g.forma_pago, g.cuenta_id, t.nombre as beneficiario
    from canonico.gastos g left join canonico.terceros t on t.id = g.beneficiario_id
    where g.organizacion_id = ${org} and g.proyecto_id = ${proyectoId}
      and g.conocido_hasta is null and g.vigente_hasta is null`)) as unknown as Gasto[];
  const pagos = (await db.execute<Pago>(sql`
    select r.id, r.fecha_recibido::text as fecha, r.monto::text as monto, r.forma_pago, r.cuenta_id,
           t.nombre as cliente, r.cliente_id, r.nota
    from canonico.pagos_recibidos r left join canonico.terceros t on t.id = r.cliente_id
    where r.organizacion_id = ${org} and r.proyecto_id = ${proyectoId} and not r.cancelado`)) as unknown as Pago[];

  const errores: string[] = [];
  const cuentaDe = (r: Renglon) => {
    const id = cuentas.get(r.clave);
    if (!id) errores.push(`${r.hoja} fila ${r.fila}: cuenta "${r.clave}" sin equivalente`);
    return id ?? null;
  };

  // --- Gastos -------------------------------------------------------------
  const usadosG = new Set<string>();
  const cambiosGasto: { gasto: Gasto; cuentaId: string; r: Renglon }[] = [];
  const devoluciones: Renglon[] = [];
  for (const r of gastosArchivo) {
    if (ES_DEVOLUCION.test(r.quien)) { devoluciones.push(r); continue; }
    const proveedor = r.quien.split("—")[0].split(" - ")[0].trim();
    const g = empatar(r, gastos, usadosG, (c) => c.beneficiario, proveedor);
    if (typeof g === "string") { errores.push(g); continue; }
    usadosG.add(g.id);
    if (g.forma_pago !== r.formaPago) errores.push(`Gastos fila ${r.fila}: forma de pago ${g.forma_pago} en base vs ${r.formaPago} en archivo`);
    const cuentaId = cuentaDe(r);
    if (cuentaId && g.cuenta_id !== cuentaId) cambiosGasto.push({ gasto: g, cuentaId, r });
  }
  for (const g of gastos) if (!usadosG.has(g.id)) errores.push(`Gasto en base sin renglón en el archivo: ${g.fecha} ${g.monto} ${g.beneficiario}`);

  // --- Cobros -------------------------------------------------------------
  const usadosP = new Set<string>();
  const cambiosPago: { pago: Pago; cuentaId: string; r: Renglon }[] = [];
  const cuentaDeRef = (r: Renglon) =>
    sql`jsonb_build_object('cuenta_de', jsonb_build_object('archivo', ${archivo}::text, 'hoja', ${r.hoja}::text, 'fila', ${r.fila}::int, 'task', '054'))`;
  let aportacion: { pago: Pago; cuentaId: string; r: Renglon } | null = null;
  const yaReclasificada = (await db.execute(sql`
    select 1 from canonico.movimientos_capital
    where organizacion_id = ${org} and proyecto_id = ${proyectoId} and business_key = ${LLAVE_APORTACION}`)).length > 0;
  for (const r of pagosArchivo) {
    const p = empatar(r, pagos, usadosP, (c) => c.cliente, r.nota.split("—")[0].trim());
    if (typeof p === "string" && r.quien === UNIDAD_APORTACION && yaReclasificada) continue;
    if (typeof p === "string") { errores.push(p); continue; }
    usadosP.add(p.id);
    if (p.forma_pago !== r.formaPago) errores.push(`Pagos fila ${r.fila}: forma de pago ${p.forma_pago} en base vs ${r.formaPago} en archivo`);
    const cuentaId = cuentaDe(r);
    if (!cuentaId) continue;
    if (r.quien === UNIDAD_APORTACION) aportacion = { pago: p, cuentaId, r };
    else if (p.cuenta_id !== cuentaId) cambiosPago.push({ pago: p, cuentaId, r });
  }
  // La devolución de PH-4: gasto en el archivo, cobro negativo en la base.
  for (const r of devoluciones) {
    const negativo = { ...r, centavos: -r.centavos };
    const p = empatar(negativo, pagos, usadosP, (c) => c.cliente, r.quien.split(/—| - /)[0].trim());
    if (typeof p === "string") { errores.push(`Devolución sin cobro negativo en base — ${p}`); continue; }
    usadosP.add(p.id);
    if (p.forma_pago !== r.formaPago) errores.push(`Devolución fila ${r.fila}: forma de pago ${p.forma_pago} en base vs ${r.formaPago} en archivo`);
    const cuentaId = cuentaDe(r);
    if (cuentaId && p.cuenta_id !== cuentaId) cambiosPago.push({ pago: p, cuentaId, r });
  }
  for (const p of pagos) if (!usadosP.has(p.id)) errores.push(`Cobro en base sin renglón en el archivo: ${p.fecha} ${p.monto} ${p.cliente}`);

  // --- Reporte ------------------------------------------------------------
  const nombreCuenta = (id: string | null) =>
    Object.entries(CUENTA_POR_CLAVE).find(([c]) => cuentas.get(c) === id)?.[1] ?? (id ? id : "(sin cuenta)");
  console.log(`\nArchivo: ${archivo} — ${gastosArchivo.length} gastos, ${pagosArchivo.length} cobros`);
  console.log(`Gastos empatados: ${usadosG.size}/${gastos.length} · por cambiar de cuenta: ${cambiosGasto.length}`);
  for (const c of cambiosGasto) console.log(`  gasto  fila ${c.r.fila}  ${c.gasto.fecha}  ${c.gasto.monto.padStart(13)}  ${c.gasto.forma_pago?.padEnd(13)}  ${nombreCuenta(c.gasto.cuenta_id)} → ${nombreCuenta(c.cuentaId)}`);
  console.log(`Cobros empatados: ${usadosP.size}/${pagos.length} · por cambiar de cuenta: ${cambiosPago.length}`);
  for (const c of cambiosPago) console.log(`  cobro  fila ${c.r.fila}  ${c.pago.fecha}  ${c.pago.monto.padStart(13)}  ${c.pago.forma_pago?.padEnd(13)}  ${nombreCuenta(c.pago.cuenta_id)} → ${nombreCuenta(c.cuentaId)}`);
  console.log(aportacion
    ? `Aportación RA: cobro ${aportacion.pago.id} (${aportacion.pago.monto}) → movimientos_capital, cobro cancelado`
    : "Aportación RA: ya reclasificada (no hay cobro vigente).");

  if (errores.length > 0) {
    console.error(`\n🚨 ${errores.length} renglón(es) sin empate 1:1 — no se escribe nada:`);
    for (const e of errores) console.error(`  - ${e}`);
    process.exitCode = 1;
    return;
  }
  if (!aplicar && !ensayo) { console.log("\nEn seco. Para escribir: --ensayo o --aplicar"); return; }

  if (aplicar) respaldar(gastos, pagos);

  await db.transaction(async (tx) => {
    for (const { gasto, cuentaId, r } of cambiosGasto) {
      await tx.execute(sql`select canonico.cerrar_version('gastos', ${gasto.id}::uuid)`);
      const nueva = await tx.execute(sql`
        insert into canonico.gastos (
          organizacion_id, proyecto_id, partida_id, partida_fiscal_id, cuenta_id, beneficiario_id,
          concepto, monto, fecha, forma_pago, folio, nota, origen, documento_id, fuente_ref,
          perfil_id, business_key, vigente_desde, contrato_id, reemplaza_a, creado_por)
        select organizacion_id, proyecto_id, partida_id, partida_fiscal_id, ${cuentaId}::uuid, beneficiario_id,
          concepto, monto, fecha, forma_pago, folio, nota, origen, documento_id,
          coalesce(fuente_ref, '{}'::jsonb) || jsonb_build_object('cuenta_de',
            jsonb_build_object('archivo', ${archivo}::text, 'hoja', 'Gastos', 'fila', ${r.fila}::int, 'task', '054')),
          perfil_id, business_key, vigente_desde, contrato_id, id, ${op.operadorId}::uuid
        from canonico.gastos
        where id = ${gasto.id}::uuid and organizacion_id = ${org} and proyecto_id = ${proyectoId}
        returning id`);
      if (nueva.length !== 1) throw new Error(`No se pudo versionar el gasto ${gasto.id}.`);
    }

    for (const { pago, cuentaId, r } of cambiosPago) {
      const hecho = await tx.execute(sql`
        update canonico.pagos_recibidos
        set cuenta_id = ${cuentaId}::uuid, fuente_ref = coalesce(fuente_ref, '{}'::jsonb) || ${cuentaDeRef(r)}
        where id = ${pago.id}::uuid and organizacion_id = ${org} and proyecto_id = ${proyectoId}
        returning id`);
      if (hecho.length !== 1) throw new Error(`No se pudo actualizar el cobro ${pago.id}.`);
    }

    if (aportacion) {
      const { pago, cuentaId, r } = aportacion;
      await tx.execute(sql`
        insert into canonico.movimientos_capital (
          organizacion_id, proyecto_id, tercero_id, tipo, monto, fecha, cuenta_id,
          concepto, nota, origen, fuente_ref, business_key)
        values (${org}, ${proyectoId}, ${pago.cliente_id}::uuid, 'aportacion', ${pago.monto}::numeric,
          ${pago.fecha}::date, ${cuentaId}::uuid,
          'Aportación RA — primer pago del terreno (opción de compra)',
          'Venía como cobro en el Modelo Financiero; reclasificada a capital (task 054).',
          'manual',
          jsonb_build_object('archivo', ${archivo}::text, 'hoja', 'Pagos_Recibidos', 'fila', ${r.fila}::int,
            'reclasifica_pago', ${pago.id}::text, 'task', '054'),
          ${LLAVE_APORTACION})
        on conflict (proyecto_id, business_key) do nothing`);
      const cancelado = await tx.execute(sql`
        update canonico.pagos_recibidos
        set cancelado = true, cuenta_id = ${cuentaId}::uuid,
            fuente_ref = coalesce(fuente_ref, '{}'::jsonb) || ${cuentaDeRef(r)},
            nota = coalesce(nota || ' · ', '') || 'Reclasificado a capital (task 054): aportación RA, no cobranza.'
        where id = ${pago.id}::uuid and organizacion_id = ${org} and proyecto_id = ${proyectoId}
        returning id`);
      if (cancelado.length !== 1) throw new Error(`No se pudo cancelar el cobro ${pago.id}.`);
    }

    await imprimirControles(tx, org, proyectoId);
    if (ensayo) tx.rollback();
  }).catch((error: unknown) => {
    // `tx.rollback()` revierte lanzando; en ensayo eso es el final esperado.
    if (ensayo && error instanceof TransactionRollbackError) return;
    throw error;
  });
  console.log(ensayo ? "\n↩️  Ensayo: todo revertido, nada quedó escrito." : "\n✅ Aplicado en una sola transacción.");
}

/** Cifras de control del task 054 §3.6, leídas dentro de la misma transacción. */
async function imprimirControles(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  org: string,
  proyectoId: string,
): Promise<void> {
  const [g] = await tx.execute<{ egresos: string; sin_cuenta: string }>(sql`
    select coalesce(sum(monto), 0)::text as egresos, count(*) filter (where cuenta_id is null)::text as sin_cuenta
    from canonico.gastos
    where organizacion_id = ${org} and proyecto_id = ${proyectoId}
      and conocido_hasta is null and vigente_hasta is null`);
  // `v_pyl` no expone organizacion_id; el proyecto ya se validó contra el alcance.
  const [v] = await tx.execute<{ cobrado: string }>(sql`
    select cobrado::text from lectura.v_pyl where proyecto_id = ${proyectoId}`);
  const [c] = await tx.execute<{ aportado: string }>(sql`
    select coalesce(sum(monto), 0)::text as aportado from canonico.movimientos_capital
    where organizacion_id = ${org} and proyecto_id = ${proyectoId} and tipo = 'aportacion'`);
  const caja = await tx.execute<{ cuenta: string; ingresos: string; egresos: string; capital: string; saldo: string }>(sql`
    select cuenta, ingresos::text, egresos::text, capital::text, saldo::text
    from lectura.v_caja_por_cuenta where organizacion_id = ${org} and proyecto_id = ${proyectoId} order by cuenta`);
  console.log("\nCifras de control (dentro de la transacción):");
  console.log(`  Egresos vigentes:    ${g.egresos}   · gastos sin cuenta: ${g.sin_cuenta}`);
  console.log(`  Cobrado (v_pyl):     ${v?.cobrado}`);
  console.log(`  Capital aportado:    ${c.aportado}`);
  for (const r of caja) console.log(`  Caja ${r.cuenta.padEnd(18)} entra ${r.ingresos.padStart(14)}  sale ${r.egresos.padStart(14)}  capital ${r.capital.padStart(12)}  saldo ${r.saldo.padStart(14)}`);
}

function respaldar(gastos: Gasto[], pagos: Pago[]): void {
  const dir = join(homedir(), ".config", "riberalta", "respaldos");
  mkdirSync(dir, { recursive: true });
  const sello = new Date().toISOString().replace(/[:.]/g, "-");
  const ruta = join(dir, `caja_aguilas_task054_${sello}.jsonl`);
  const lineas = [
    ...gastos.map((g) => JSON.stringify({ tabla: "gastos", ...g })),
    ...pagos.map((p) => JSON.stringify({ tabla: "pagos_recibidos", ...p })),
  ];
  writeFileSync(ruta, lineas.join("\n") + "\n");
  console.log(`Respaldo: ${ruta}`);
}

main()
  .then(() => process.exit(process.exitCode ?? 0))
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
