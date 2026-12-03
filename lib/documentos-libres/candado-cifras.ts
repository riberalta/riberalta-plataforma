/**
 * El candado de cifras de la extracción — task 062 §3.2 (2).
 *
 * Mismo espíritu que `lib/asistente/verificar-cifras.ts`, en la otra
 * dirección: allá ningún monto llega al usuario sin respaldo en lo que
 * devolvieron las herramientas; aquí **ningún monto, porcentaje o fecha que
 * proponga el modelo llega a la base sin aparecer literal en el documento**.
 * Si el modelo sumó, dividió o "corrigió" algo, el valor no está en el texto y
 * el campo queda como duda (`cifra_sin_respaldo`) hasta que un humano lo
 * confirme.
 *
 * "Literal" admite las formas en que un contrato mexicano escribe una cifra:
 * `$1´275,000.00`, `1'275,000.00`, `1.275.000,00`, con letra ("un millón
 * doscientos setenta y cinco mil pesos"), porcentajes con `%` o "por ciento",
 * y fechas `1/12/2025` o "1 de diciembre de 2025" / "diciembre del 2025".
 *
 * Puro y determinista: lo prueba `lib/pruebas-candado-cifras-extraccion.ts`.
 */

export type ClaseDeCifra = "monto" | "porcentaje" | "entero" | "fecha" | "mes" | "texto";

export type IndiceDeCifras = {
  /** Todo número del texto, en centavos (`"127500000"` = $1,275,000.00). */
  readonly centavos: ReadonlySet<string>;
  /**
   * Solo los números pegados a `%` o "por ciento", en centavos. Aparte porque
   * un número chico ("30") casi siempre aparece en algún lado (un día, una
   * cláusula): sin esto, un 30% inventado pasaba por el "30" de 30/06/2027.
   */
  readonly porcentajes: ReadonlySet<string>;
  /**
   * Solo los enteros pegados a "pagos", "mensualidades", "parcialidades"…, en
   * centavos. Mismo motivo que `porcentajes` (review del 062): con el índice
   * general, un "12 mensualidades" inventado pasaba por el "12" de "12/2025".
   */
  readonly enteros: ReadonlySet<string>;
  /** `AAAA-MM-DD`. */
  readonly fechas: ReadonlySet<string>;
  /** `AAAA-MM`. */
  readonly meses: ReadonlySet<string>;
  /** El texto en minúsculas, sin acentos ni signos: para nombres y etiquetas. */
  readonly plano: string;
};

const MESES: Record<string, number> = {
  enero: 1, febrero: 2, marzo: 3, abril: 4, mayo: 5, junio: 6, julio: 7, agosto: 8,
  septiembre: 9, setiembre: 9, octubre: 10, noviembre: 11, diciembre: 12,
};

export function normalizar(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ");
}

function aCentavos(entero: string, decimales: string | undefined): string {
  const d = (decimales ?? "").padEnd(2, "0").slice(0, 2);
  const valor = BigInt(entero.replace(/^0+(?=\d)/, "") || "0") * BigInt(100) + BigInt(d || "0");
  return valor.toString();
}

/** Cifras escritas con número: miles con `,` `.` `'` `´` `’`; decimales con `.` o `,` (1–2 dígitos). */
function numerosConDigitos(texto: string, destino: Set<string>): void {
  const patron = /(\d{1,3}(?:[,.'´’]\d{3})+|\d+)(?:[.,](\d{1,2}))?(?!\d)/g;
  for (const m of texto.matchAll(patron)) {
    destino.add(aCentavos(m[1]!.replace(/[,.'´’]/g, ""), m[2]));
  }
}

const UNIDADES: Record<string, number> = {
  cero: 0, un: 1, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8,
  nueve: 9, diez: 10, once: 11, doce: 12, trece: 13, catorce: 14, quince: 15, dieciseis: 16,
  diecisiete: 17, dieciocho: 18, diecinueve: 19, veinte: 20, veintiun: 21, veintiuno: 21,
  veintiuna: 21, veintidos: 22, veintitres: 23, veinticuatro: 24, veinticinco: 25,
  veintiseis: 26, veintisiete: 27, veintiocho: 28, veintinueve: 29, treinta: 30, cuarenta: 40,
  cincuenta: 50, sesenta: 60, setenta: 70, ochenta: 80, noventa: 90, cien: 100, ciento: 100,
  doscientos: 200, doscientas: 200, trescientos: 300, trescientas: 300, cuatrocientos: 400,
  cuatrocientas: 400, quinientos: 500, quinientas: 500, seiscientos: 600, seiscientas: 600,
  setecientos: 700, setecientas: 700, ochocientos: 800, ochocientas: 800, novecientos: 900,
  novecientas: 900,
};

function esPalabraNumero(p: string): boolean {
  return p in UNIDADES || p === "mil" || p === "millon" || p === "millones";
}

/**
 * Cada corrida de palabras-número del texto ("un millon doscientos setenta y
 * cinco mil") → su valor entero. Exportada para las fechas con letra.
 */
export function valoresConLetra(textoNormalizado: string): number[] {
  const palabras = textoNormalizado.replace(/[^a-z0-9 ]/g, " ").split(" ").filter(Boolean);
  const valores: number[] = [];
  let total = 0;
  let actual = 0;
  let enCorrida = false;

  const cerrar = () => {
    if (enCorrida) valores.push(total + actual);
    total = 0;
    actual = 0;
    enCorrida = false;
  };

  for (let i = 0; i < palabras.length; i++) {
    const p = palabras[i]!;
    if (p === "y" && enCorrida && esPalabraNumero(palabras[i + 1] ?? "")) continue;
    if (!esPalabraNumero(p)) {
      cerrar();
      continue;
    }
    enCorrida = true;
    if (p === "mil") {
      total += (actual === 0 ? 1 : actual) * 1000;
      actual = 0;
    } else if (p === "millon" || p === "millones") {
      total = (total + (actual === 0 ? 1 : actual)) * 1_000_000;
      actual = 0;
    } else {
      actual += UNIDADES[p]!;
    }
  }
  cerrar();
  return valores;
}

function numeroDeFragmento(fragmento: string): number | null {
  const limpio = fragmento.trim();
  if (/^\d+$/.test(limpio)) return Number(limpio);
  if (limpio === "primero") return 1;
  const valores = valoresConLetra(limpio);
  return valores.length === 1 ? valores[0]! : null;
}

function dosDigitos(n: number): string {
  return String(n).padStart(2, "0");
}

function fechaValida(anio: number, mes: number, dia: number): boolean {
  const f = new Date(Date.UTC(anio, mes - 1, dia));
  return f.getUTCFullYear() === anio && f.getUTCMonth() === mes - 1 && f.getUTCDate() === dia;
}

function agregarFecha(fechas: Set<string>, meses: Set<string>, anio: number, mes: number, dia: number | null): void {
  if (anio < 1900 || anio > 2200 || mes < 1 || mes > 12) return;
  meses.add(`${anio}-${dosDigitos(mes)}`);
  if (dia !== null && fechaValida(anio, mes, dia)) fechas.add(`${anio}-${dosDigitos(mes)}-${dosDigitos(dia)}`);
}

const PALABRA_NUMERO = "(?:\\d+|[a-z]+(?: y [a-z]+)?)";
const ANIO = "(\\d{4}|dos mil(?: [a-z]+){0,2})";

function fechasDelTexto(t: string, fechas: Set<string>, meses: Set<string>): void {
  // 01/12/2025, 1-12-2025, 1.12.2025 (día primero, como en México)
  for (const m of t.matchAll(/(?<!\d)(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})(?!\d)/g)) {
    agregarFecha(fechas, meses, Number(m[3]), Number(m[2]), Number(m[1]));
  }
  // 2025-12-01
  for (const m of t.matchAll(/(?<!\d)(\d{4})-(\d{2})-(\d{2})(?!\d)/g)) {
    agregarFecha(fechas, meses, Number(m[1]), Number(m[2]), Number(m[3]));
  }
  // 12/2025
  for (const m of t.matchAll(/(?<![\d/])(\d{1,2})\/(\d{4})(?!\d)/g)) {
    agregarFecha(fechas, meses, Number(m[2]), Number(m[1]), null);
  }
  const nombresMes = Object.keys(MESES).join("|");
  // "1 de diciembre de 2025", "primero de diciembre del dos mil veinticinco",
  // y "diciembre del 2025" / "diciembre de 2025" / "diciembre 2025" sin día.
  const patron = new RegExp(
    `(?:(${PALABRA_NUMERO}) de )?(${nombresMes})(?: de| del)? ${ANIO}`,
    "g",
  );
  for (const m of t.matchAll(patron)) {
    const mes = MESES[m[2]!]!;
    const anio = numeroDeFragmento(m[3]!);
    if (anio === null) continue;
    const dia = m[1] ? numeroDeFragmento(m[1]) : null;
    agregarFecha(fechas, meses, anio, mes, dia);
  }
}

export function indexarCifras(texto: string): IndiceDeCifras {
  const t = normalizar(texto);
  const centavos = new Set<string>();
  numerosConDigitos(t, centavos);
  for (const v of valoresConLetra(t)) centavos.add((BigInt(v) * BigInt(100)).toString());
  const porcentajes = new Set<string>();
  for (const m of t.matchAll(/(\d+)(?:[.,](\d{1,2}))?\s*(?:%|por ciento)/g)) porcentajes.add(aCentavos(m[1]!, m[2]));
  for (const m of t.matchAll(/((?:[a-z]+ ){1,4})por ciento/g)) {
    const valores = valoresConLetra(m[1]!);
    const ultimo = valores.at(-1);
    if (ultimo !== undefined) porcentajes.add((BigInt(ultimo) * BigInt(100)).toString());
  }
  const enteros = new Set<string>();
  const cosas = "(?:pagos|mensualidades|parcialidades|exhibiciones|amortizaciones|cuotas|abonos|meses|plazos)";
  for (const m of t.matchAll(new RegExp(`(\\d+)\\s*(?:\\([a-z ]+\\)\\s*)?(?:[a-z]+ ){0,2}${cosas}`, "g"))) {
    enteros.add(aCentavos(m[1]!, undefined));
  }
  for (const m of t.matchAll(new RegExp(`((?:[a-z]+ ){1,4})${cosas}`, "g"))) {
    const ultimo = valoresConLetra(m[1]!).at(-1);
    if (ultimo !== undefined) enteros.add((BigInt(ultimo) * BigInt(100)).toString());
  }
  const fechas = new Set<string>();
  const meses = new Set<string>();
  fechasDelTexto(t, fechas, meses);
  return { centavos, porcentajes, enteros, fechas, meses, plano: t.replace(/[^a-z0-9]/g, "") };
}

/** `"1275000.00"`, `"1275000"`, `"15"`, `"0.5"` → centavos; `null` si no es un decimal simple. */
export function centavosDe(valor: string): string | null {
  const m = /^(\d{1,16})(?:\.(\d{1,2}))?$/.exec(valor.trim());
  return m ? aCentavos(m[1]!, m[2]) : null;
}

/**
 * ¿El valor aparece en el documento? `texto`: nombres, etiquetas — se compara
 * sin acentos, espacios ni signos ("PH-2" encuentra "PH 2").
 */
export function respaldada(clase: ClaseDeCifra, valor: string, indice: IndiceDeCifras): boolean {
  switch (clase) {
    case "porcentaje": {
      const c = centavosDe(valor);
      return c !== null && indice.porcentajes.has(c);
    }
    case "entero": {
      const c = centavosDe(valor);
      return c !== null && indice.enteros.has(c);
    }
    case "monto": {
      const c = centavosDe(valor);
      return c !== null && indice.centavos.has(c);
    }
    case "fecha":
      return indice.fechas.has(valor.trim());
    case "mes":
      return indice.meses.has(valor.trim());
    case "texto": {
      const plano = normalizar(valor).replace(/[^a-z0-9]/g, "");
      return plano.length > 0 && indice.plano.includes(plano);
    }
  }
}

/**
 * Qué periodicidades menciona el documento — task 064. Sobre `plano` (sin
 * espacios ni acentos), así "cada tres meses" y "trimestrales" valen igual.
 * `cuatrimestral` se busca y se quita antes que `trimestral`, que es parte
 * de la palabra.
 */
export function periodicidadesDelTexto(plano: string): Set<string> {
  const encontradas = new Set<string>();
  let resto = plano;
  const buscar = (nombre: string, patrones: readonly string[]) => {
    for (const p of patrones) {
      if (resto.includes(p)) {
        encontradas.add(nombre);
        resto = resto.split(p).join("|");
      }
    }
  };
  buscar("cuatrimestral", ["cuatrimestral", "cadacuatromeses", "cada4meses"]);
  buscar("trimestral", ["trimestral", "cadatresmeses", "cada3meses"]);
  buscar("bimestral", ["bimestral", "cadadosmeses", "cada2meses"]);
  buscar("semestral", ["semestral", "cadaseismeses", "cada6meses"]);
  buscar("anual", ["anual", "cadaano"]);
  buscar("mensual", ["mensual", "cadames"]);
  return encontradas;
}
