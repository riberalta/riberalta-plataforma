import type { ClaseDeCifra } from "./candado-cifras.ts";
import { PERIODICIDADES, type Cifra, type Extraccion, type PagoUnico, type Periodicidad, type Serie, type TerminosObra, type TerminosVenta } from "./esquemas.ts";
import { esFechaReal } from "./expandir.ts";
import type { CampoFicha, Decisiones } from "./interpretar.ts";

/**
 * "Guardar correcciones" — task 062 §3.6. Lo que el usuario cambió en la
 * pantalla, aplicado sobre la extracción. Puro.
 *
 * Una cifra corregida a mano deja de citar el documento (`cita` = "Corregido
 * a mano") y su `valor` es el del usuario: si no aparece literal en el texto,
 * el candado la vuelve a marcar y "Revisé los campos en ámbar" es lo que la
 * libera. Corregir no es un atajo para saltarse el candado.
 */

export const CITA_MANUAL = "Corregido a mano";

/** Clave del campo (la misma de `Campo.clave`) → valor escrito por el usuario. */
export type ValoresCorregidos = Readonly<Record<string, string>>;

export type ResultadoCorrecciones =
  | { ok: true; extraccion: Extraccion }
  | { ok: false; mensaje: string };

const MONTO = /^\d{1,16}(\.\d{1,2})?$/;
const PORCENTAJE = /^\d{1,3}(\.\d{1,2})?$/;
const ENTERO = /^\d{1,3}$/;
const MES = /^\d{4}-(0[1-9]|1[0-2])$/;

/** "$1,275,000" → "1275000"; deja pasar lo demás tal cual para que lo rechace el formato. */
function limpiarMonto(valor: string): string {
  return valor.replace(/[$\s,]/g, "");
}

function validar(clase: ClaseDeCifra, valor: string): string | null {
  switch (clase) {
    case "monto": {
      const v = limpiarMonto(valor);
      return MONTO.test(v) ? v : null;
    }
    case "porcentaje":
      return PORCENTAJE.test(valor) && Number(valor) <= 100 ? valor : null;
    case "entero":
      return ENTERO.test(valor) && Number(valor) >= 1 ? valor : null;
    case "fecha":
      return esFechaReal(valor) ? valor : null;
    case "mes":
      return MES.test(valor) ? valor : null;
    case "texto":
      return valor.length <= 300 ? valor : null;
  }
}

const NOMBRE_CLASE: Record<ClaseDeCifra, string> = {
  monto: "un monto (por ejemplo 350625.00)",
  porcentaje: "un porcentaje entre 0 y 100",
  entero: "un número entero",
  fecha: "una fecha AAAA-MM-DD",
  mes: "un mes AAAA-MM",
  texto: "un texto de hasta 300 caracteres",
};

function corregir(
  actual: Cifra | null,
  clave: string,
  clase: ClaseDeCifra,
  valores: ValoresCorregidos,
  errores: string[],
): Cifra | null {
  if (!(clave in valores)) return actual;
  const escrito = valores[clave]!.trim();
  if (escrito === "") return null;
  if (actual && escrito === actual.valor) return actual;
  const valido = validar(clase, escrito);
  if (valido === null) {
    errores.push(`"${escrito}" no es ${NOMBRE_CLASE[clase]}.`);
    return actual;
  }
  return { valor: valido, pagina: actual?.pagina ?? null, cita: CITA_MANUAL };
}

function corregirVenta(v: TerminosVenta, valores: ValoresCorregidos, errores: string[]): TerminosVenta {
  const c = (actual: Cifra | null, clave: string, clase: ClaseDeCifra) => corregir(actual, clave, clase, valores, errores);
  return {
    unidad: c(v.unidad, "unidad", "texto"),
    compradores: v.compradores
      .map((x, i) => c(x, `comprador:${i}`, "texto"))
      .filter((x): x is Cifra => x !== null),
    precio: c(v.precio, "precio", "monto"),
    fechaFirma: c(v.fechaFirma, "fechaFirma", "fecha"),
    pagos: v.pagos
      .map((p, i): PagoUnico | null => {
        const monto = c(p.monto, `pago:${i}:monto`, "monto");
        if (!monto) return null;
        const fecha = c(p.fecha, `pago:${i}:fecha`, "fecha");
        return { ...p, monto, fecha, evento: fecha ? null : p.evento };
      })
      .filter((p): p is PagoUnico => p !== null),
    series: v.series
      .map((s, i): Serie | null => {
        const numero = c(s.numero, `serie:${i}:numero`, "entero");
        const primerMes = c(s.primerMes, `serie:${i}:primerMes`, "mes");
        if (!numero || !primerMes) return null;
        return {
          ...s,
          numero,
          primerMes,
          montoCada: c(s.montoCada, `serie:${i}:montoCada`, "monto"),
          montoTotal: c(s.montoTotal, `serie:${i}:montoTotal`, "monto"),
          periodicidad: periodicidadCorregida(s, `serie:${i}:periodicidad`, valores, errores),
        };
      })
      .filter((s): s is Serie => s !== null),
  };
}

/** Task 064: la periodicidad se corrige eligiendo de la lista cerrada. */
function periodicidadCorregida(s: Serie, clave: string, valores: ValoresCorregidos, errores: string[]): Periodicidad {
  const actual = s.periodicidad ?? "mensual";
  if (!(clave in valores)) return actual;
  const escrita = valores[clave]!.trim().toLowerCase();
  if ((PERIODICIDADES as readonly string[]).includes(escrita)) return escrita as Periodicidad;
  errores.push(`"${valores[clave]}" no es una periodicidad (${PERIODICIDADES.join(", ")}).`);
  return actual;
}

function corregirObra(o: TerminosObra, valores: ValoresCorregidos, errores: string[]): TerminosObra {
  const c = (actual: Cifra | null, clave: string, clase: ClaseDeCifra) => corregir(actual, clave, clase, valores, errores);
  return {
    ...o,
    contratista: c(o.contratista, "contratista", "texto"),
    objeto: c(o.objeto, "objeto", "texto"),
    codigo: c(o.codigo, "codigo", "texto"),
    monto: c(o.monto, "monto", "monto"),
    anticipoPct: c(o.anticipoPct, "anticipoPct", "porcentaje"),
    retencionPct: c(o.retencionPct, "retencionPct", "porcentaje"),
    fechaFirma: c(o.fechaFirma, "fechaFirma", "fecha"),
    fechaInicio: c(o.fechaInicio, "fechaInicio", "fecha"),
    fechaFin: c(o.fechaFin, "fechaFin", "fecha"),
  };
}

export function aplicarCorrecciones(extraccion: Extraccion, valores: ValoresCorregidos): ResultadoCorrecciones {
  const errores: string[] = [];
  const corregida: Extraccion = {
    ...extraccion,
    venta: extraccion.venta ? corregirVenta(extraccion.venta, valores, errores) : null,
    obra: extraccion.obra ? corregirObra(extraccion.obra, valores, errores) : null,
  };
  if (errores.length > 0) return { ok: false, mensaje: errores.join(" ") };
  return { ok: true, extraccion: corregida };
}

const CAMPOS_FICHA: readonly CampoFicha[] = ["precio_lista", "cliente", "fecha_venta", "estatus"];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Las decisiones del formulario. Los ids que trae se comprueban contra el
 * contexto en `interpretar()` (una unidad que no es del proyecto no se
 * resuelve) y otra vez en SQL (`aplicar_corrida` verifica que unidad, partida
 * y contrato sean del proyecto).
 */
export function decisionesDelFormulario(datos: FormData): { ok: true; decisiones: Decisiones } | { ok: false; mensaje: string } {
  const id = (campo: string) => {
    const v = String(datos.get(campo) ?? "").trim();
    return UUID.test(v) ? v : null;
  };
  const fechasAsignadas: Record<string, string> = {};
  for (const [campo, valor] of datos.entries()) {
    if (typeof valor !== "string" || !campo.startsWith("fecha:")) continue;
    const v = valor.trim();
    if (v === "") continue;
    if (!esFechaReal(v)) return { ok: false, mensaje: `"${v}" no es una fecha AAAA-MM-DD.` };
    fechasAsignadas[campo.slice("fecha:".length)] = v;
  }
  const existente = String(datos.get("contratoExistente") ?? "");
  return {
    ok: true,
    decisiones: {
      unidadVentaId: id("unidadVentaId"),
      partidaId: id("partidaId"),
      contratoExistente: existente === "nuevo" ? "nuevo" : id("contratoExistente"),
      actualizarFicha: datos.getAll("ficha").filter((v): v is CampoFicha => CAMPOS_FICHA.includes(v as CampoFicha)),
      fechasAsignadas,
      aceptarDescuadre: datos.get("aceptarDescuadre") === "si",
      confirmado: datos.get("confirmado") === "si",
    },
  };
}

/** Los valores `c:<clave>` del formulario. */
export function valoresDelFormulario(datos: FormData): ValoresCorregidos {
  const valores: Record<string, string> = {};
  for (const [campo, valor] of datos.entries()) {
    if (typeof valor === "string" && campo.startsWith("c:")) valores[campo.slice(2)] = valor;
  }
  return valores;
}
