/**
 * El intérprete de `modelo_financiero_ai_v1` — task 022 Fase A (T3), puerto de
 * `Desarrollo/plataforma/ingesta/etl_modelo_financiero_ai.py` a TypeScript.
 *
 * ---------------------------------------------------------------------------
 * POR QUÉ ES UN MÓDULO PROPIO Y NO UN INTÉRPRETE GENÉRICO DEL PERFIL
 * ---------------------------------------------------------------------------
 * La tesis del producto (regla 8) es que un formato nuevo es un perfil nuevo,
 * no código nuevo — pero el propio task 009 dejó anotada la deuda real: el ETL
 * de Ahuehuetes tiene `cargar_unidades`, `cargar_egresos`, `cargar_ingresos`…
 * una función por hoja, en código. Mientras eso siga así, un formato con hojas
 * distintas necesita una función nueva, y este módulo es exactamente eso para
 * `modelo_financiero_ai_v1` — no una regresión, una continuación honesta de lo
 * que ya existía.
 *
 * Lo que SÍ es dato, y por eso no está aquí: los catálogos (`forma_pago`,
 * `concepto_cobro`, `canal_venta`), el alias de cuentas, y qué columnas se
 * importan o se ignoran — todo eso sale de `PerfilMapeo`, no de una constante
 * de este archivo.
 *
 * ---------------------------------------------------------------------------
 * QUÉ NO HACE: no resuelve catálogos contra la base
 * ---------------------------------------------------------------------------
 * `terceros`, `cuentas` y `partidas` no se consultan ni se crean aquí — task
 * 009 Task 2.7: viajan dentro de `propuesta` como una `ReferenciaCatalogo`
 * ("resolver o crear") y se materializan al promover (task 022 Fase C). Este
 * módulo no toca la base en absoluto: es lógica pura sobre un `Libro` ya leído,
 * como `firma-layout.ts`, y se prueba igual de barato.
 */

import type { Libro } from "./libro.ts";
import { decimalDeCelda } from "./libro.ts";
import {
  catalogo,
  enteroDe,
  esVacia,
  fechaTextoIso,
  mapaDeEncabezados,
  partidaExigeProveedor,
  textoDe,
  valorDe,
  type PropuestaGasto,
  type PropuestaPago,
  type ReferenciaCatalogo,
  type RenglonPropuesto,
} from "./mapeo-comun.ts";
import type { PerfilMapeo } from "./perfil.ts";

// Reexportados: `extractor.ts` y `edicion-renglon.ts` los importan de aquí
// desde antes de que existiera `mapeo-comun.ts`.
export { fechaTextoIso, type PropuestaGasto, type PropuestaPago, type ReferenciaCatalogo, type RenglonPropuesto };

const HOJA_GASTOS = "Conglomerado de Gastos ";
const HOJA_INGRESOS = "Conglomerado Ingresos";

/**
 * Conglomerado de Gastos -> propuestas de `canonico.gastos`.
 *
 * Espeja `cargar_gastos()` de `etl_modelo_financiero_ai.py`, incluida la
 * corrección del 1-sep-2026: un renglón vacío del template (sin `Solicitud de
 * Recursos` NI `Total Pago`) se descarta en silencio, no se marca como duda —
 * el generador de fixtures deja cientos de filas en blanco por debajo de la
 * última con datos.
 */
export function mapearGastos(
  libro: Libro,
  definicion: PerfilMapeo,
): readonly RenglonPropuesto<PropuestaGasto>[] {
  const hoja = libro.hojas.find((h) => h.nombre === HOJA_GASTOS);
  if (!hoja) return [];

  const especificacion = definicion.hojas.find((h) => h.hoja === HOJA_GASTOS);
  const filaEncabezado = especificacion?.fila_encabezado ?? 0;
  const mapa = mapaDeEncabezados(hoja, filaEncabezado);
  const formas = definicion.catalogos?.["forma_pago"] ?? {};

  const resultado: RenglonPropuesto<PropuestaGasto>[] = [];

  for (let i = filaEncabezado + 1; i < hoja.filas.length; i++) {
    const fila = hoja.filas[i]!;
    const numeroDeFila = i + 1; // 1-based, para fuente_ref

    const solicitud = valorDe(fila, mapa, "Solicitud de Recursos");
    const estimacion = valorDe(fila, mapa, "Estimación ");
    const totalPago = decimalDeCelda(valorDe(fila, mapa, "Total Pago"));
    const fecha = fechaTextoIso(valorDe(fila, mapa, "Fecha Solicitud"));
    const partidaNombre = textoDe(valorDe(fila, mapa, "Partida Presupuestal"));

    const idSolicitud = enteroDe(solicitud);

    if (esVacia(solicitud) && totalPago === null) {
      // Renglón vacío del template — no es un dato, es relleno.
      continue;
    }

    const crudo: Record<string, unknown> = {
      "Solicitud de Recursos": solicitud,
      "Estimación ": estimacion,
      "Partida Presupuestal": partidaNombre,
      "Sub Partida": textoDe(valorDe(fila, mapa, "Sub Partida")),
      "Proveedor o Destinatario": textoDe(valorDe(fila, mapa, "Proveedor o Destinatario")),
      "Total Pago": totalPago,
      "Fecha Solicitud": fecha,
      "Froma de Pago": textoDe(valorDe(fila, mapa, "Froma de Pago")),
      "Datos Bancarios": textoDe(valorDe(fila, mapa, "Datos Bancarios")),
    };

    if (totalPago === null || fecha === null || !partidaNombre || idSolicitud === null) {
      resultado.push({
        hoja: HOJA_GASTOS,
        fila: numeroDeFila,
        destino: "canonico.gastos",
        businessKey: idSolicitud !== null ? `gastos:${idSolicitud}:${enteroDe(estimacion) ?? 0}` : null,
        crudo,
        propuesta: null,
        motivoDuda:
          `renglón incompleto: total_pago=${String(totalPago)} fecha=${String(fecha)} ` +
          `partida=${String(partidaNombre)} solicitud=${String(solicitud)}`,
        completo: false,
      });
      continue;
    }

    const businessKey = `gastos:${idSolicitud}:${enteroDe(estimacion) ?? 0}`;
    const proveedor = textoDe(valorDe(fila, mapa, "Proveedor o Destinatario"));
    const datosBancarios = textoDe(valorDe(fila, mapa, "Datos Bancarios"));
    const formaPagoTexto = textoDe(valorDe(fila, mapa, "Froma de Pago"));

    // task 039 §2.B/§3.1/§3.4 — decidido con Alex el 10-sep-2026: un gasto de
    // obra o costo blando sin proveedor identificable es duda, igual que una
    // forma de pago desconocida. Notaría/marketing/financiamiento no lo
    // exigen (§3.1). Bloquea la promoción de la corrida completa hasta que
    // alguien lo resuelva — mismo mecanismo que ya existe, sin uno nuevo de
    // "advertencia sin bloqueo" (§3.4).
    const motivos: string[] = [];
    if (formaPagoTexto && !formas[formaPagoTexto]) {
      motivos.push(`forma de pago "${formaPagoTexto}" no está en el catálogo del perfil`);
    }
    if (!proveedor && partidaExigeProveedor(definicion, partidaNombre)) {
      motivos.push(`partida "${partidaNombre}" exige proveedor identificable y viene vacío`);
    }

    resultado.push({
      hoja: HOJA_GASTOS,
      fila: numeroDeFila,
      destino: "canonico.gastos",
      businessKey,
      crudo,
      propuesta: {
        concepto: textoDe(valorDe(fila, mapa, "Sub Partida")),
        monto: totalPago,
        fecha,
        formaPago: catalogo(definicion, "forma_pago", formaPagoTexto),
        folio:
          enteroDe(estimacion) !== null
            ? `SR-${idSolicitud}/EST-${enteroDe(estimacion)}`
            : `SR-${idSolicitud}`,
        partida: { tipo: "referencia_catalogo", entidad: "partida", nombre: partidaNombre },
        beneficiario: proveedor
          ? { tipo: "referencia_catalogo", entidad: "tercero", nombre: proveedor, marca: { es_proveedor: true } }
          : null,
        cuenta: datosBancarios
          ? { tipo: "referencia_catalogo", entidad: "cuenta", nombre: datosBancarios }
          : null,
      },
      motivoDuda: motivos.length > 0 ? motivos.join("; ") : null,
      completo: motivos.length === 0,
    });
  }

  return resultado;
}

/**
 * Conglomerado Ingresos -> propuestas de `canonico.pagos_recibidos`.
 *
 * `unidad_venta_id` queda `null` a propósito: la fuente de `unidades_venta`
 * para este formato no está decidida (task 021 §11). El número de unidad
 * crudo se conserva en `unidadCruda` para no perder el dato — se escribe a
 * `nota` al promover (Fase C), no aquí.
 */
export function mapearIngresos(
  libro: Libro,
  definicion: PerfilMapeo,
): readonly RenglonPropuesto<PropuestaPago>[] {
  const hoja = libro.hojas.find((h) => h.nombre === HOJA_INGRESOS);
  if (!hoja) return [];

  const especificacion = definicion.hojas.find((h) => h.hoja === HOJA_INGRESOS);
  const filaEncabezado = especificacion?.fila_encabezado ?? 0;
  const mapa = mapaDeEncabezados(hoja, filaEncabezado);
  const conceptos = definicion.catalogos?.["concepto_cobro"] ?? {};
  const cuenta: ReferenciaCatalogo | null = especificacion?.cuenta_default
    ? { tipo: "referencia_catalogo", entidad: "cuenta", nombre: especificacion.cuenta_default }
    : null;

  const resultado: RenglonPropuesto<PropuestaPago>[] = [];

  for (let i = filaEncabezado + 1; i < hoja.filas.length; i++) {
    const fila = hoja.filas[i]!;
    const numeroDeFila = i + 1;

    const n = valorDe(fila, mapa, "N°");
    const monto = decimalDeCelda(valorDe(fila, mapa, "Importe"));
    const fecha = fechaTextoIso(valorDe(fila, mapa, "Fecha de Pago"));
    const idN = enteroDe(n);

    if (esVacia(n) && monto === null) {
      // Renglón vacío del template. El panel "Resumen de Ingresos" a la
      // derecha del ledger mantiene el rango usado de la hoja más ancho que
      // los datos reales — sin este filtro, los meses tempranos generan
      // cientos de dudas falsas (visto en San Jerónimo Mes 01, task 021).
      continue;
    }

    const crudo: Record<string, unknown> = {
      "N°": n,
      Cliente: textoDe(valorDe(fila, mapa, "Cliente")),
      Departamento: textoDe(valorDe(fila, mapa, "Departamento")),
      Importe: monto,
      "Tipo de Pago": textoDe(valorDe(fila, mapa, "Tipo de Pago")),
      "Tipo de Ingreso": textoDe(valorDe(fila, mapa, "Tipo de Ingreso")),
      "Tipo de Venta": textoDe(valorDe(fila, mapa, "Tipo de Venta")),
      "Fecha de Pago": fecha,
    };

    if (monto === null || fecha === null || idN === null) {
      resultado.push({
        hoja: HOJA_INGRESOS,
        fila: numeroDeFila,
        destino: "canonico.pagos_recibidos",
        businessKey: idN !== null ? `ingresos:${idN}` : null,
        crudo,
        propuesta: null,
        motivoDuda: `renglón incompleto: importe=${String(monto)} fecha=${String(fecha)} n=${String(n)}`,
        completo: false,
      });
      continue;
    }

    const cliente = textoDe(valorDe(fila, mapa, "Cliente"));
    const depto = textoDe(valorDe(fila, mapa, "Departamento"));
    const tipoPago = textoDe(valorDe(fila, mapa, "Tipo de Pago"));
    const tipoIngreso = textoDe(valorDe(fila, mapa, "Tipo de Ingreso"));
    const tipoVenta = textoDe(valorDe(fila, mapa, "Tipo de Venta"));

    resultado.push({
      hoja: HOJA_INGRESOS,
      fila: numeroDeFila,
      destino: "canonico.pagos_recibidos",
      businessKey: `ingresos:${idN}`,
      crudo,
      propuesta: {
        concepto: (tipoPago && conceptos[tipoPago]) || "otro",
        monto,
        fechaRecibido: fecha,
        formaPago: catalogo(definicion, "forma_pago", tipoIngreso),
        canal: catalogo(definicion, "canal_venta", tipoVenta),
        cliente: cliente
          ? { tipo: "referencia_catalogo", entidad: "tercero", nombre: cliente, marca: { es_cliente: true } }
          : null,
        nota: depto ? `Depto ${depto} — sin resolver a unidad_venta_id` : null,
        unidadCruda: depto,
        cuenta,
      },
      motivoDuda: null,
      completo: true,
    });
  }

  return resultado;
}
