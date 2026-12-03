import type { PropuestaGasto, PropuestaPago, ReferenciaCatalogo } from "./mapeo-modelo-financiero-ai.ts";

/**
 * Valida la propuesta corregida a mano de un renglón dudoso — task 022 Fase D.2/D.3.
 *
 * Solo conoce los dos destinos que `aplicar_corrida()` sabe promover
 * (`canonico.gastos`, `canonico.pagos_recibidos` — ver el encabezado de
 * `db/026_promocion_y_simulacion.sql`). **No hay re-ruteo de destino**: el
 * task 010 original preveía poder cambiar un renglón de `gastos` a
 * `movimientos_capital` como corrección legítima, pero hoy ningún perfil
 * activo produce esas tres tablas de evento y `aplicar_corrida()` no sabe
 * promoverlas — ofrecer ese cambio sería un selector que lleva a un error
 * garantizado. Se documenta como alcance reducido, no se absorbe en
 * silencio.
 *
 * Sin librería de validación (este repo no usa ninguna — ver `package.json`):
 * funciones explícitas, mismo estilo que `validarArchivoDeCarga()`.
 */

export type ResultadoValidacionPropuesta =
  | { ok: true; propuesta: PropuestaGasto | PropuestaPago }
  | { ok: false; mensaje: string };

/** Catálogos válidos para los selectores de la edición — coinciden con los `check` de la base. */
export const FORMAS_DE_PAGO = ["efectivo", "transferencia", "cheque", "tarjeta", "otro"] as const;
export const CONCEPTOS_DE_COBRO = [
  "apartado",
  "anticipo",
  "mensualidad",
  "finiquito",
  "escrituracion",
  "otro",
] as const;
export const CANALES_DE_VENTA = ["propia", "broker"] as const;

function texto(valor: FormDataEntryValue | null): string | null {
  const t = typeof valor === "string" ? valor.trim() : "";
  return t === "" ? null : t;
}

function referencia(
  entidad: ReferenciaCatalogo["entidad"],
  nombre: string | null,
  marca?: Readonly<Record<string, boolean>>,
): ReferenciaCatalogo | null {
  return nombre ? { tipo: "referencia_catalogo", entidad, nombre, marca } : null;
}

/**
 * 🚨 Bug real, encontrado en code review de Fase D y reproducido contra
 * Postgres — antes esta función solo comprobaba el FORMATO (`^\d{4}-\d{2}-
 * \d{2}$`), no que la fecha exista en el calendario. `"2026-13-45"` pasaba
 * esa regex, se guardaba como `corregido` (que ya no vuelve a pasar por
 * `estado = 'propuesto'`, así que la pantalla no ofrece re-editarlo), y
 * revienta `ingesta.aplicar_corrida()` en el `(propuesta ->> 'fecha')::date`
 * con un error crudo de Postgres ("date/time field value out of range")
 * que `mensajeDeErrorSql()` muestra tal cual — rompiendo la promoción de
 * TODA la corrida, no solo de este renglón, sin ningún camino de
 * recuperación en la pantalla. Ahora se reconstruye la fecha con
 * `Date.UTC()` y se compara componente a componente: JavaScript normaliza
 * fechas fuera de rango en vez de rechazarlas (`new Date(2026, 12, 45)` es
 * un día válido de otro mes), así que la única forma correcta de detectar
 * el desbordamiento es comprobar que lo que se guardó es lo que se pidió.
 */
function fechaValida(valor: string | null): valor is string {
  if (valor === null) return false;
  const coincidencia = /^(\d{4})-(\d{2})-(\d{2})$/.exec(valor);
  if (!coincidencia) return false;

  const anio = Number(coincidencia[1]);
  const mes = Number(coincidencia[2]);
  const dia = Number(coincidencia[3]);
  const fecha = new Date(Date.UTC(anio, mes - 1, dia));

  return (
    fecha.getUTCFullYear() === anio &&
    fecha.getUTCMonth() === mes - 1 &&
    fecha.getUTCDate() === dia
  );
}

/**
 * 🚨 También encontrado en el mismo review: `Number("1e3")` es `1000` en
 * JavaScript y `Number.isFinite` lo acepta, así que un monto en notación
 * científica pasaba como válido — un typo plausible (`1e6` en vez de
 * `1000000`) que además Postgres sí acepta en una columna `numeric`, así
 * que no hay una segunda barrera del lado de la base. Se exige la forma
 * decimal simple antes de convertir.
 */
function montoValido(valor: string | null): valor is string {
  if (valor === null) return false;
  // Hasta dos decimales, igual que `MONTO` en `app/actions/obra.ts` y que las
  // columnas `numeric(18,2)` de destino. Revisión pre-entrega (task 034,
  // 7-sep-2026): la versión anterior aceptaba `100.999`, y ese valor se
  // truncaba a `100.99` en `dinero.ts` (la suma de control T4) pero Postgres
  // lo redondeaba a `101.00` al promover — un centavo de diferencia entre lo
  // que la compuerta verificó y lo que llegó a `canonico`, por renglón
  // corregido. Rechazar la precisión inesperada en vez de truncarla.
  if (!/^\d{1,16}(\.\d{1,2})?$/.test(valor)) return false;
  const n = Number(valor);
  return Number.isFinite(n) && n > 0;
}

/**
 * `datos` trae los campos del formulario de `RenglonDudoso`, con nombres
 * fijos por destino — ver `components/ingesta/renglon-dudoso.tsx`.
 */
export function validarPropuestaCorregida(
  destino: string,
  datos: FormData,
): ResultadoValidacionPropuesta {
  const monto = texto(datos.get("monto"));
  const formaPago = texto(datos.get("formaPago"));
  if (formaPago && !(FORMAS_DE_PAGO as readonly string[]).includes(formaPago)) {
    return { ok: false, mensaje: "Esa forma de pago no es una de las que la base acepta." };
  }
  if (!montoValido(monto)) {
    return { ok: false, mensaje: "El monto tiene que ser un número mayor que cero." };
  }

  if (destino === "canonico.gastos") {
    const fecha = texto(datos.get("fecha"));
    const partidaNombre = texto(datos.get("partidaNombre"));
    if (!fechaValida(fecha)) {
      return { ok: false, mensaje: "La fecha tiene que tener el formato AAAA-MM-DD." };
    }
    if (!partidaNombre) {
      return { ok: false, mensaje: "La partida es obligatoria — sin ella no hay a dónde promover el gasto." };
    }

    const propuesta: PropuestaGasto = {
      concepto: texto(datos.get("concepto")),
      monto,
      fecha,
      formaPago,
      folio: texto(datos.get("folio")) ?? "",
      partida: { tipo: "referencia_catalogo", entidad: "partida", nombre: partidaNombre },
      beneficiario: referencia("tercero", texto(datos.get("beneficiarioNombre")), { es_proveedor: true }),
      cuenta: referencia("cuenta", texto(datos.get("cuentaNombre"))),
    };
    return { ok: true, propuesta };
  }

  if (destino === "canonico.pagos_recibidos") {
    const fechaRecibido = texto(datos.get("fechaRecibido"));
    const concepto = texto(datos.get("concepto"));
    const canal = texto(datos.get("canal"));
    if (!fechaValida(fechaRecibido)) {
      return { ok: false, mensaje: "La fecha tiene que tener el formato AAAA-MM-DD." };
    }
    if (!concepto || !(CONCEPTOS_DE_COBRO as readonly string[]).includes(concepto)) {
      return { ok: false, mensaje: "El concepto tiene que ser uno de los que la base acepta." };
    }
    if (canal && !(CANALES_DE_VENTA as readonly string[]).includes(canal)) {
      return { ok: false, mensaje: "Ese canal no es uno de los que la base acepta." };
    }

    const propuesta: PropuestaPago = {
      concepto,
      monto,
      fechaRecibido,
      formaPago,
      canal,
      cliente: referencia("tercero", texto(datos.get("clienteNombre")), { es_cliente: true }),
      nota: texto(datos.get("nota")),
      unidadCruda: null,
      cuenta: referencia("cuenta", texto(datos.get("cuentaNombre"))),
    };
    return { ok: true, propuesta };
  }

  return {
    ok: false,
    mensaje: `El destino "${destino}" no se puede corregir desde esta pantalla todavía.`,
  };
}
