import "server-only";

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join } from "node:path";
import { and, eq, isNull } from "drizzle-orm";
import { sql } from "drizzle-orm";
import XLSX from "xlsx";

import { exigirRolQueEscribe, seleccionarEn } from "./db/alcance.ts";
import { db } from "./db/index.ts";
import { planPagosInCanonico, unidadesVentaInCanonico } from "./db/schema.ts";
import {
  HOJA,
  centavos,
  leerHoja,
  numerar,
  pesos,
  resumenDeConceptos,
} from "./pactado-hoja.ts";
import { proyectoPorSlug, resolverOperacion } from "./sembrar-comun.ts";

/**
 * Carga el calendario PACTADO completo de cobranza desde la hoja
 * `Cobranza_Contrato` del tablero de Alberto (`RiberAlta_BaseDatos_Aguilas_*.xlsx`)
 * — task 057, fase A.
 *
 *   npm run cobranza:pactado -- <archivo.xlsx> <proyecto_slug> [--aplicar] [--cerrar-ausentes]
 *
 * Por qué existe: el `plan_pagos` que sembró el task 042 trae **solo los
 * renglones futuros** (desde nov-2026) de esa misma hoja. Sin los vencidos no
 * se puede calcular "debía a hoy" (migración 045). Alex decidió el 13-oct que
 * la fuente del pactado es la hoja de Alberto (no el PDF del contrato, que
 * difiere en fechas y redondeos; eso lo compara el task 056 cuando lea los
 * PDF).
 *
 * Qué hace:
 * 1. Lee la hoja, normaliza etiquetas (`PH-1` → `PH-01`, `201` numérico →
 *    `201`) y conceptos (`Anticipo`, `Mensualidad`, `Pago`, `Escrituración`).
 * 2. Numera los pagos de cada unidad por fecha (1..n) y arma el business_key
 *    `plan:<etiqueta>:<n>` — el mismo del task 042, para que la versión nueva
 *    reemplace a la vieja renglón a renglón donde coincidan y el índice único
 *    `plan_pagos_vigente_uk` no choque (la vieja se cierra primero).
 * 3. En seco: imprime por unidad cuántos renglones, el total pactado contra el
 *    precio de lista y qué se cerraría. **No escribe nada sin `--aplicar`.**
 * 4. Con `--aplicar`: respalda las filas vigentes en
 *    `~/.config/riberalta/respaldos/`, y en UNA transacción cierra cada fila
 *    vigente del proyecto con `canonico.cerrar_version('plan_pagos', id)` (nunca
 *    se borra: bitemporal) e inserta las nuevas en la misma transacción,
 *    con `origen = 'contrato'` y `fuente_ref` apuntando al archivo, hoja y fila.
 *
 * Correrlo dos veces con la misma hoja cierra la versión que acaba de insertar
 * y la vuelve a insertar idéntica: el vigente no cambia, el historial crece.
 * No compara contra lo vigente; si eso importa, se mira el respaldo.
 *
 * Guardas (code review del 13-oct): una hoja vacía o ilegible aborta antes de
 * cerrar nada; las filas descartadas se cuentan y se imprimen; si hay unidades
 * con plan vigente que la hoja NO trae, no se cierran salvo con
 * `--cerrar-ausentes` explícito; y el seco imprime el conteo por concepto y
 * los textos que cayeron en `otro`, para que una columna mal escrita no entre
 * como "mensualidad" sin que nadie lo vea.
 *
 * No toca `pagos_recibidos`: lo cobrado es lo cobrado. Solo cambia lo pactado.
 */

const ORIGEN = "contrato";
const TASK = "057";
const BANDERA_CERRAR_AUSENTES = "--cerrar-ausentes";

function respaldar(filas: unknown[], proyectoSlug: string): string {
  const carpeta = join(homedir(), ".config", "riberalta", "respaldos");
  mkdirSync(carpeta, { recursive: true });
  const ruta = join(carpeta, `plan_pagos_${proyectoSlug}_${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
  writeFileSync(ruta, JSON.stringify(filas, null, 2));
  return ruta;
}

async function main(): Promise<void> {
  const [ruta, proyectoSlug, ...banderas] = process.argv.slice(2);
  if (!ruta || !proyectoSlug) throw new Error(`Uso: npm run cobranza:pactado -- <archivo.xlsx> <proyecto_slug> [--aplicar] [${BANDERA_CERRAR_AUSENTES}]`);
  const aplicar = banderas.includes("--aplicar");
  const cerrarAusentes = banderas.includes(BANDERA_CERRAR_AUSENTES);
  const archivo = basename(ruta);

  const lectura = leerHoja(XLSX.read(readFileSync(ruta), { type: "buffer" }));
  if (lectura.renglones.length === 0) {
    throw new Error(`${HOJA} no trae ningún renglón con unidad y monto (${lectura.descartadas} filas vacías). No se cierra nada.`);
  }
  const plan = numerar(lectura.renglones);

  // Organización fija: hoy el único cliente. Si entra otra, se vuelve argumento.
  const op = await resolverOperacion("riberalta");
  exigirRolQueEscribe(op.alcance);
  const proyectoId = await proyectoPorSlug(op, proyectoSlug);
  const unidades = await seleccionarEn(op.alcance, unidadesVentaInCanonico, eq(unidadesVentaInCanonico.proyectoId, proyectoId));
  const unidadPor = new Map(unidades.map((u) => [u.etiqueta, u]));
  const vigentes = await seleccionarEn(
    op.alcance,
    planPagosInCanonico,
    and(eq(planPagosInCanonico.proyectoId, proyectoId), isNull(planPagosInCanonico.conocidoHasta), isNull(planPagosInCanonico.vigenteHasta)),
  );

  // --- Validar todo antes de escribir nada -------------------------------
  const errores: string[] = [];
  for (const p of plan) if (!unidadPor.has(p.etiqueta)) errores.push(`${HOJA} fila ${p.fila}: la unidad "${p.etiqueta}" no existe en ${proyectoSlug}.`);
  if (errores.length > 0) {
    console.error(`🚨 ${errores.length} problema(s) — no se escribe nada:`);
    for (const e of errores) console.error(`  - ${e}`);
    process.exitCode = 1;
    return;
  }

  // --- Reporte en seco ------------------------------------------------------
  const vigentePor = new Map<string, bigint>();
  for (const v of vigentes) {
    const u = unidades.find((x) => x.id === v.unidadVentaId);
    const k = u?.etiqueta ?? "?";
    vigentePor.set(k, (vigentePor.get(k) ?? BigInt(0)) + centavos(Number(v.monto).toFixed(2)));
  }
  const unidadesEnHoja = new Set(plan.map((p) => p.etiqueta));
  const ausentes = [...new Set(vigentes.map((v) => unidades.find((u) => u.id === v.unidadVentaId)?.etiqueta ?? "?"))]
    .filter((e) => !unidadesEnHoja.has(e))
    .sort();
  const { porConcepto, enOtro } = resumenDeConceptos(plan);
  console.log(`\n${archivo} · ${HOJA}: ${plan.length} renglones pactados en ${unidadesEnHoja.size} unidades; ${lectura.descartadas} fila(s) sin unidad o sin monto, descartadas.`);
  console.log(`Por concepto: ${Object.entries(porConcepto).filter(([, n]) => n > 0).map(([c, n]) => `${c} ${n}`).join(" · ")}.`);
  if (enOtro.length > 0) console.log(`⚠️ Cayeron en "otro" (revisar la hoja): ${enOtro.map((t) => JSON.stringify(t)).join(", ")}`);
  console.log(`Vigente hoy en la base: ${vigentes.length} renglones (se cierran con cerrar_version).`);
  if (ausentes.length > 0) {
    console.log(
      cerrarAusentes
        ? `⚠️ Unidades con plan vigente que la hoja NO trae y que SÍ se cierran (${BANDERA_CERRAR_AUSENTES}): ${ausentes.join(", ")}`
        : `⚠️ Unidades con plan vigente que la hoja NO trae: ${ausentes.join(", ")} — su plan se CONSERVA (para cerrarlo también: ${BANDERA_CERRAR_AUSENTES}).`,
    );
  }
  console.log("");
  console.log("  unidad   renglones   pactado total      precio lista       Δ vs precio      vigente hoy");
  let totalPactado = BigInt(0);
  for (const u of [...unidadPor.values()].sort((a, b) => a.etiqueta.localeCompare(b.etiqueta))) {
    const suyos = plan.filter((p) => p.etiqueta === u.etiqueta);
    if (suyos.length === 0 && !vigentePor.has(u.etiqueta)) continue;
    const pactado = suyos.reduce((s, p) => s + centavos(p.monto), BigInt(0));
    totalPactado += pactado;
    const precio = u.precioLista === null ? null : centavos(Number(u.precioLista).toFixed(2));
    const delta = precio === null ? "sin precio" : pesos(pactado - precio);
    const marca = precio !== null && pactado !== precio ? "  ⚠️" : "";
    console.log(
      `  ${u.etiqueta.padEnd(7)} ${String(suyos.length).padStart(9)}   ${pesos(pactado).padStart(16)}   ${(precio === null ? "—" : pesos(precio)).padStart(16)}   ${delta.padStart(14)}   ${pesos(vigentePor.get(u.etiqueta) ?? BigInt(0)).padStart(14)}${marca}`,
    );
  }
  console.log(`\n  Total pactado: $${pesos(totalPactado)}. ⚠️ = el pactado no suma el precio de lista (se carga igual; es dato del cliente, se le pregunta).`);

  if (!aplicar) {
    console.log("\nEn seco. Para escribir: --aplicar");
    return;
  }

  // --- Aplicar ---------------------------------------------------------------
  const porCerrar = cerrarAusentes
    ? vigentes
    : vigentes.filter((v) => unidadesEnHoja.has(unidades.find((u) => u.id === v.unidadVentaId)?.etiqueta ?? ""));
  const respaldo = respaldar(porCerrar, proyectoSlug);
  console.log(`\nRespaldo de lo que se cierra: ${respaldo}`);

  await db.transaction(async (tx) => {
    for (const v of porCerrar) {
      await tx.execute(sql`select canonico.cerrar_version('plan_pagos', ${v.id}::uuid)`);
    }
    // Inserción cruda dentro de la MISMA transacción que los cierres: si una
    // falla, no queda el plan a medias. `insertarEn()` no recibe transacción;
    // la frontera se cubre igual: `exigirRolQueEscribe` arriba, organización y
    // proyecto fijos del operador, y `unidadPor` solo trae unidades del
    // proyecto (vienen por `seleccionarEn`, que ya filtró).
    for (const p of plan) {
      const u = unidadPor.get(p.etiqueta)!;
      const fuenteRef = JSON.stringify({ archivo, hoja: HOJA, fila: p.fila, task: TASK });
      const hecho = await tx.execute(sql`
        insert into canonico.plan_pagos (
          organizacion_id, proyecto_id, unidad_venta_id, cliente_id, concepto, numero_pago,
          monto, fecha_programada, origen, fuente_ref, business_key)
        values (
          ${op.organizacionId}::uuid, ${proyectoId}::uuid, ${u.id}::uuid, ${u.clienteId}::uuid,
          ${p.concepto}::canonico.concepto_cobro, ${p.numeroPago}::int,
          ${p.monto}::numeric, ${p.fecha}::date, ${ORIGEN}, ${fuenteRef}::jsonb, ${p.businessKey})
        returning id`);
      if (hecho.length !== 1) throw new Error(`No se pudo insertar ${p.businessKey}.`);
    }
  });
  console.log(`Cerrados ${porCerrar.length}, insertados ${plan.length}. Listo.`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
