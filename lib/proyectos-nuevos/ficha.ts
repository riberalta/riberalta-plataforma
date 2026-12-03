import type { ClaseDeCifra } from "../documentos-libres/candado-cifras.ts";

/**
 * La ficha de un proyecto — task 065 §3.3. Lógica pura, sin conexión: la
 * usan el formulario de alta, la lectura de documentos y sus pruebas.
 *
 * Cada campo es un renglón de `canonico.proyecto_ficha` (migración 049) con
 * su origen. La lista de campos es la misma que el `check` de la tabla: si se
 * agrega uno aquí sin migración, el `insert` revienta, que es lo correcto.
 *
 * Regla 2: aquí solo hay datos declarados (presupuesto, margen OBJETIVO).
 * Nada de esto es una métrica calculada.
 */

export type TipoDeCampo = "texto" | "monto" | "numero" | "entero" | "fecha" | "porcentaje" | "opcion";

export type GrupoDeFicha = "ubicacion" | "producto" | "dinero" | "fechas" | "equipo";

export type DefinicionDeCampo = {
  readonly campo: string;
  readonly etiqueta: string;
  readonly tipo: TipoDeCampo;
  readonly grupo: GrupoDeFicha;
  readonly unidad?: string;
  readonly opciones?: readonly string[];
  /** Ayuda para el modelo que lee documentos. */
  readonly pista: string;
};

export const FORMAS_ADQUISICION = ["compra", "aportacion", "coinversion", "otro"] as const;

export const CAMPOS_FICHA = [
  { campo: "direccion", etiqueta: "Dirección", tipo: "texto", grupo: "ubicacion", pista: "calle y número del terreno" },
  { campo: "colonia", etiqueta: "Colonia", tipo: "texto", grupo: "ubicacion", pista: "colonia o fraccionamiento" },
  { campo: "municipio", etiqueta: "Alcaldía o municipio", tipo: "texto", grupo: "ubicacion", pista: "alcaldía o municipio" },
  { campo: "estado", etiqueta: "Estado", tipo: "texto", grupo: "ubicacion", pista: "entidad federativa" },
  { campo: "superficie_terreno_m2", etiqueta: "Superficie del terreno", tipo: "numero", unidad: "m²", grupo: "producto", pista: "superficie total del terreno en m²" },
  { campo: "m2_construibles", etiqueta: "m² construibles", tipo: "numero", unidad: "m²", grupo: "producto", pista: "área construible o de construcción total en m²" },
  { campo: "m2_vendibles", etiqueta: "m² vendibles", tipo: "numero", unidad: "m²", grupo: "producto", pista: "área vendible o comercializable en m²" },
  { campo: "niveles", etiqueta: "Niveles", tipo: "entero", grupo: "producto", pista: "número de niveles o pisos" },
  { campo: "numero_unidades", etiqueta: "Número de unidades", tipo: "entero", grupo: "producto", pista: "número de departamentos, casas, lotes o locales" },
  { campo: "precio_m2", etiqueta: "Precio de venta por m²", tipo: "monto", unidad: "MXN", grupo: "dinero", pista: "precio de lista o promedio por m² vendible" },
  { campo: "costo_terreno", etiqueta: "Costo del terreno", tipo: "monto", unidad: "MXN", grupo: "dinero", pista: "precio o valor del terreno" },
  { campo: "forma_adquisicion", etiqueta: "Forma de adquisición", tipo: "opcion", opciones: FORMAS_ADQUISICION, grupo: "dinero", pista: "compra, aportacion (el dueño aporta el terreno), coinversion u otro" },
  { campo: "presupuesto_obra", etiqueta: "Presupuesto de obra", tipo: "monto", unidad: "MXN", grupo: "dinero", pista: "presupuesto o costo de construcción total" },
  { campo: "margen_objetivo_pct", etiqueta: "Margen objetivo", tipo: "porcentaje", unidad: "%", grupo: "dinero", pista: "margen o utilidad objetivo en porcentaje, SOLO si está escrito" },
  { campo: "fecha_compra_terreno", etiqueta: "Compra del terreno", tipo: "fecha", grupo: "fechas", pista: "fecha de compra o escrituración del terreno" },
  { campo: "fecha_inicio_obra", etiqueta: "Inicio de obra", tipo: "fecha", grupo: "fechas", pista: "fecha de inicio de construcción" },
  { campo: "fecha_entrega", etiqueta: "Entrega", tipo: "fecha", grupo: "fechas", pista: "fecha de entrega o terminación" },
  { campo: "arquitecto", etiqueta: "Arquitecto", tipo: "texto", grupo: "equipo", pista: "despacho o arquitecto del proyecto" },
  { campo: "socios", etiqueta: "Socios y aportaciones", tipo: "texto", grupo: "equipo", pista: "socios o inversionistas y lo que aporta cada uno, tal como lo dice el documento" },
  { campo: "notas", etiqueta: "Notas", tipo: "texto", grupo: "equipo", pista: "otra información relevante del proyecto, en una o dos líneas" },
] as const satisfies readonly DefinicionDeCampo[];

export type CampoFicha = (typeof CAMPOS_FICHA)[number]["campo"];

export const GRUPOS_FICHA: Readonly<Record<GrupoDeFicha, string>> = {
  ubicacion: "Ubicación",
  producto: "Producto",
  dinero: "Dinero",
  fechas: "Fechas clave",
  equipo: "Equipo y notas",
};

const POR_CAMPO = new Map<string, DefinicionDeCampo>(CAMPOS_FICHA.map((c) => [c.campo, c]));

export function definicionDe(campo: string): DefinicionDeCampo | null {
  return POR_CAMPO.get(campo) ?? null;
}

export function esCampoFicha(valor: string): valor is CampoFicha {
  return POR_CAMPO.has(valor);
}

const MAX_TEXTO = 2000;

export type ValorNormalizado = { ok: true; valor: string } | { ok: false; mensaje: string };

/**
 * Lo que escribe una persona (o lo que propone el modelo) → el valor que se
 * guarda. Montos y números sin separadores ("1,250,000.50" → "1250000.50"),
 * fechas `AAAA-MM-DD`, porcentajes como número.
 */
export function normalizarValor(campo: string, crudo: string): ValorNormalizado {
  const definicion = definicionDe(campo);
  if (!definicion) return { ok: false, mensaje: `El campo "${campo}" no existe.` };
  const texto = crudo.trim();
  if (texto === "") return { ok: false, mensaje: `${definicion.etiqueta}: está vacío.` };

  switch (definicion.tipo) {
    case "texto":
      return texto.length > MAX_TEXTO
        ? { ok: false, mensaje: `${definicion.etiqueta}: máximo ${MAX_TEXTO} caracteres.` }
        : { ok: true, valor: texto };
    case "opcion": {
      const opcion = texto.toLowerCase();
      return definicion.opciones?.includes(opcion)
        ? { ok: true, valor: opcion }
        : { ok: false, mensaje: `${definicion.etiqueta}: elige una de las opciones.` };
    }
    case "fecha": {
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(texto);
      if (!m) return { ok: false, mensaje: `${definicion.etiqueta}: usa el formato AAAA-MM-DD.` };
      const fecha = new Date(`${texto}T00:00:00Z`);
      const valida = !Number.isNaN(fecha.getTime()) && fecha.toISOString().slice(0, 10) === texto;
      return valida ? { ok: true, valor: texto } : { ok: false, mensaje: `${definicion.etiqueta}: esa fecha no existe.` };
    }
    case "entero": {
      const limpio = texto.replace(/[,\s]/g, "");
      return /^\d{1,9}$/.test(limpio)
        ? { ok: true, valor: String(Number(limpio)) }
        : { ok: false, mensaje: `${definicion.etiqueta}: escribe un número entero.` };
    }
    case "monto":
    case "numero":
    case "porcentaje": {
      const limpio = texto.replace(/[$,%\s]/g, "");
      if (!/^\d{1,15}(\.\d{1,4})?$/.test(limpio)) {
        return { ok: false, mensaje: `${definicion.etiqueta}: escribe solo el número, sin letras.` };
      }
      if (definicion.tipo === "porcentaje" && Number(limpio) > 100) {
        return { ok: false, mensaje: `${definicion.etiqueta}: un porcentaje no pasa de 100.` };
      }
      return { ok: true, valor: limpio.replace(/^0+(?=\d)/, "") };
    }
  }
}

/** Con qué regla del candado de cifras se respalda cada tipo de campo. */
export function claseParaCandado(tipo: TipoDeCampo): ClaseDeCifra {
  switch (tipo) {
    case "monto":
    case "numero":
    case "entero":
      // "monto" en el candado = el número aparece en el texto, con cualquier
      // formato ("1,250", "1250.00"). "entero" exige que vaya seguido de
      // "pagos"/"meses", que es otra cosa.
      return "monto";
    case "porcentaje":
      return "porcentaje";
    case "fecha":
      return "fecha";
    case "texto":
    case "opcion":
      return "texto";
  }
}

/**
 * Los campos cuyo valor se respalda contra el texto. Un texto largo
 * (`socios`, `notas`) o una opción que el modelo clasifica (`forma_adquisicion`)
 * no se puede comparar palabra por palabra: va con su cita y el usuario la ve.
 */
export function seRespaldaContraElTexto(campo: string): boolean {
  const d = definicionDe(campo);
  if (!d) return false;
  if (d.tipo === "opcion") return false;
  return !(d.tipo === "texto" && (campo === "socios" || campo === "notas"));
}

// -----------------------------------------------------------------------------
// Para mostrar
// -----------------------------------------------------------------------------

const FORMATO_MONTO = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN", maximumFractionDigits: 2 });
const FORMATO_NUMERO = new Intl.NumberFormat("es-MX", { maximumFractionDigits: 4 });
const ETIQUETA_OPCION: Readonly<Record<string, string>> = {
  compra: "Compra",
  aportacion: "Aportación",
  coinversion: "Coinversión",
  otro: "Otro",
};

/** El valor guardado, como se lee en pantalla. Formatear no es calcular. */
export function mostrarValor(campo: string, valor: string | null): string {
  if (valor === null) return "—";
  const d = definicionDe(campo);
  if (!d) return valor;
  switch (d.tipo) {
    case "monto":
      return FORMATO_MONTO.format(Number(valor));
    case "numero":
    case "entero":
      return `${FORMATO_NUMERO.format(Number(valor))}${d.unidad ? ` ${d.unidad}` : ""}`;
    case "porcentaje":
      return `${FORMATO_NUMERO.format(Number(valor))} %`;
    case "opcion":
      return ETIQUETA_OPCION[valor] ?? valor;
    default:
      return valor;
  }
}
