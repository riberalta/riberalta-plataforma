/**
 * El intérprete de `gastos_semanal_v1` — task 040 Fase A.
 *
 * El reporte semanal de gastos que Riberalta sube cada semana (formato que
 * Manuel mandó el 17-sep-2026). Hermano de `mapeo-modelo-financiero-ai.ts`,
 * con lo que el cliente contestó el 28-sep-2026 metido como reglas:
 *
 *   1. "Solo pagos realizados" → una `Fecha de Pago` posterior a `hoy` es
 *      duda que bloquea, no un pago programado.
 *   2. "Le agregamos un folio" → el folio es la referencia del DEPÓSITO, no
 *      del renglón: un depósito puede pagar varios renglones. Si viene, la
 *      llave es `FOLIO`, o `FOLIO/1`, `FOLIO/2`… en orden de aparición cuando
 *      se repite. Si no viene (el formato que el cliente usa hoy), la llave
 *      es el `N°` — decisión de Alex del 28-sep-2026 para salir a producción;
 *      el riesgo de renumeración queda aceptado y documentado (task 040 §3.1).
 *   3. "Todo el histórico" → cada carga es una foto completa. Detectar los
 *      folios que dejaron de venir es trabajo de `simular_corrida` (Fase C),
 *      no de este módulo: aquí no se conoce lo que ya está en la base.
 *   5. "Basta con que queden guardados" → IVA, Fuente de Pago y Factura
 *      viajan en la propuesta y se escriben al promover, sin pantalla.
 *
 * Igual que el v1: lógica pura sobre un `Libro` ya leído, sin base. Los
 * catálogos (`forma_pago`, `si_no`) salen del perfil, no de este archivo.
 */

import { restarDecimales, sumarDecimales } from "./dinero.ts";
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
  type RenglonPropuesto,
} from "./mapeo-comun.ts";
import type { PerfilMapeo } from "./perfil.ts";

export const HOJA_GASTOS_SEMANAL = "Conglomerado de Gastos ";
export const PREFIJO_LLAVE_SEMANAL = "gastos-semanal:";

/**
 * El folio tal como lo escribió el capturista. Un folio numérico que Excel
 * guardó como número (`1` → `1`, no `1.0`) se lee igual que si fuera texto.
 */
function folioDe(celda: unknown): string | null {
  if (typeof celda === "number" && Number.isFinite(celda)) {
    return Number.isInteger(celda) ? String(celda) : null;
  }
  return textoDe(celda as Parameters<typeof textoDe>[0]);
}

function contarFolios(
  libro: Libro,
  filaEncabezado: number,
  mapa: ReadonlyMap<string, number>,
): ReadonlyMap<string, number> {
  const hoja = libro.hojas.find((h) => h.nombre === HOJA_GASTOS_SEMANAL);
  const conteo = new Map<string, number>();
  if (!hoja) return conteo;
  for (let i = filaEncabezado + 1; i < hoja.filas.length; i++) {
    const folio = folioDe(valorDe(hoja.filas[i]!, mapa, "Folio"));
    if (folio) conteo.set(folio, (conteo.get(folio) ?? 0) + 1);
  }
  return conteo;
}

/**
 * La llave del renglón. `vistos` lleva cuántas veces ya apareció cada folio
 * repetido, para numerarlos en orden (`FOLIO/1`, `FOLIO/2`).
 */
function llaveDe(
  folio: string | null,
  numero: number | null,
  conteoFolios: ReadonlyMap<string, number>,
  vistos: Map<string, number>,
): string | null {
  if (folio) {
    if ((conteoFolios.get(folio) ?? 0) <= 1) return `${PREFIJO_LLAVE_SEMANAL}${folio}`;
    const orden = (vistos.get(folio) ?? 0) + 1;
    vistos.set(folio, orden);
    return `${PREFIJO_LLAVE_SEMANAL}${folio}/${orden}`;
  }
  return numero !== null ? `${PREFIJO_LLAVE_SEMANAL}n${numero}` : null;
}

/** `Monto + IVA = Total Pago`, al centavo. Sin `Monto` no hay nada que comprobar. */
function desgloseCuadra(monto: string | null, iva: string | null, total: string): boolean {
  if (monto === null) return true;
  const diferencia = restarDecimales(total, sumarDecimales([monto, iva ?? "0.00"]));
  return diferencia === "0.00" || diferencia === "-0.00";
}

/**
 * Conglomerado de Gastos (formato semanal) → propuestas de `canonico.gastos`.
 *
 * `hoy` en `AAAA-MM-DD`, inyectado para que la regla de "solo pagos
 * realizados" se pruebe sin depender del reloj. El extractor pasa la fecha
 * de la carga en la zona horaria del cliente.
 */
export function mapearGastosSemanal(
  libro: Libro,
  definicion: PerfilMapeo,
  hoy: string,
): readonly RenglonPropuesto<PropuestaGasto>[] {
  const hoja = libro.hojas.find((h) => h.nombre === HOJA_GASTOS_SEMANAL);
  if (!hoja) return [];

  const especificacion = definicion.hojas.find((h) => h.hoja === HOJA_GASTOS_SEMANAL);
  const filaEncabezado = especificacion?.fila_encabezado ?? 0;
  const mapa = mapaDeEncabezados(hoja, filaEncabezado);
  const formas = definicion.catalogos?.["forma_pago"] ?? {};
  const siNo = definicion.catalogos?.["si_no"] ?? {};
  const conteoFolios = contarFolios(libro, filaEncabezado, mapa);
  const foliosVistos = new Map<string, number>();
  const llavesVistas = new Set<string>();

  const resultado: RenglonPropuesto<PropuestaGasto>[] = [];

  for (let i = filaEncabezado + 1; i < hoja.filas.length; i++) {
    const fila = hoja.filas[i]!;
    const numeroDeFila = i + 1; // 1-based, para fuente_ref

    const celdaFolio = valorDe(fila, mapa, "Folio");
    const folio = folioDe(celdaFolio);
    const numero = enteroDe(valorDe(fila, mapa, "N°"));
    const totalPago = decimalDeCelda(valorDe(fila, mapa, "Total Pago"));

    if (esVacia(celdaFolio) && numero === null && totalPago === null) {
      // Relleno del template, incluida la fila del `#VALUE!` bajo el último
      // dato (task 040 §1): no trae folio, N° ni monto.
      continue;
    }

    const fecha = fechaTextoIso(valorDe(fila, mapa, "Fecha de Pago"));
    const partidaNombre = textoDe(valorDe(fila, mapa, "Partida Presupuestal"));
    const subpartidaNombre = textoDe(valorDe(fila, mapa, "Sub Partida"));
    const proveedor = textoDe(valorDe(fila, mapa, "Proveedor o Destinatario"));
    const concepto = textoDe(valorDe(fila, mapa, "Concepto"));
    const monto = decimalDeCelda(valorDe(fila, mapa, "Monto"));
    const celdaIva = valorDe(fila, mapa, "IVA");
    const iva = decimalDeCelda(celdaIva);
    const formaPagoTexto = textoDe(valorDe(fila, mapa, "Forma de Pago"));
    const datosBancarios = textoDe(valorDe(fila, mapa, "Datos Bancarios"));
    const fuentePago = textoDe(valorDe(fila, mapa, "Fuente de Pago"));
    const facturaTexto = textoDe(valorDe(fila, mapa, "Factura"));

    const businessKey = llaveDe(folio, numero, conteoFolios, foliosVistos);
    const crudo: Record<string, unknown> = {
      Folio: celdaFolio,
      "N°": numero,
      "Proveedor o Destinatario": proveedor,
      Concepto: concepto,
      "Partida Presupuestal": partidaNombre,
      "Sub Partida": subpartidaNombre,
      Monto: monto,
      IVA: iva,
      "Total Pago": totalPago,
      "Fecha de Pago": fecha,
      "Forma de Pago": formaPagoTexto,
      "Datos Bancarios": datosBancarios,
      "Fuente de Pago": fuentePago,
      Factura: facturaTexto,
    };

    if (!businessKey || totalPago === null || fecha === null || !partidaNombre) {
      resultado.push({
        hoja: HOJA_GASTOS_SEMANAL,
        fila: numeroDeFila,
        destino: "canonico.gastos",
        businessKey,
        crudo,
        propuesta: null,
        motivoDuda:
          `renglón incompleto: folio=${String(folio)} n=${String(numero)} total_pago=${String(totalPago)} ` +
          `fecha=${String(fecha)} partida=${String(partidaNombre)}`,
        completo: false,
      });
      continue;
    }

    const motivos: string[] = [];
    // Solo puede pasar con dos N° iguales sin folio: dos renglones con la
    // misma llave harían que uno pisara al otro al promover.
    if (llavesVistas.has(businessKey)) {
      motivos.push(`el N° ${String(numero)} se repite en el archivo — corrígelo en el Excel y vuelve a subirlo`);
    }
    llavesVistas.add(businessKey);
    if (fecha > hoy) {
      motivos.push(
        `fecha de pago ${fecha} posterior a hoy (${hoy}): este archivo solo lleva pagos realizados`,
      );
    }
    if (formaPagoTexto && !formas[formaPagoTexto]) {
      motivos.push(`forma de pago "${formaPagoTexto}" no está en el catálogo del perfil`);
    }
    if (!proveedor && partidaExigeProveedor(definicion, partidaNombre)) {
      motivos.push(`partida "${partidaNombre}" exige proveedor identificable y viene vacío`);
    }
    if (!esVacia(celdaIva) && iva === null) {
      motivos.push("IVA no es un número");
    }
    if (!desgloseCuadra(monto, iva, totalPago)) {
      motivos.push(`Monto (${monto}) + IVA (${iva ?? "0.00"}) no da Total Pago (${totalPago})`);
    }
    if (facturaTexto && !(facturaTexto in siNo)) {
      motivos.push(`Factura "${facturaTexto}" no es Sí/No`);
    }

    resultado.push({
      hoja: HOJA_GASTOS_SEMANAL,
      fila: numeroDeFila,
      destino: "canonico.gastos",
      businessKey,
      crudo,
      propuesta: {
        concepto,
        monto: totalPago,
        fecha,
        formaPago: catalogo(definicion, "forma_pago", formaPagoTexto),
        folio: folio ?? `N° ${String(numero)}`,
        partida: { tipo: "referencia_catalogo", entidad: "partida", nombre: partidaNombre },
        subpartida: subpartidaNombre
          ? { tipo: "referencia_catalogo", entidad: "partida", nombre: subpartidaNombre }
          : null,
        beneficiario: proveedor
          ? { tipo: "referencia_catalogo", entidad: "tercero", nombre: proveedor, marca: { es_proveedor: true } }
          : null,
        cuenta: datosBancarios
          ? { tipo: "referencia_catalogo", entidad: "cuenta", nombre: datosBancarios }
          : null,
        iva,
        fuentePago,
        conFactura: facturaTexto && facturaTexto in siNo ? siNo[facturaTexto] === "true" : null,
      },
      motivoDuda: motivos.length > 0 ? motivos.join("; ") : null,
      completo: motivos.length === 0,
    });
  }

  return resultado;
}
