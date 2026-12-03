import { centavosDe, indexarCifras, respaldada } from "./documentos-libres/candado-cifras.ts";
import { aplicarCorrecciones, decisionesDelFormulario } from "./documentos-libres/correcciones.ts";
import { ExtraccionInvalida, validarExtraccion, type Extraccion } from "./documentos-libres/esquemas.ts";
import { expandirPlan, fechaDeSerie } from "./documentos-libres/expandir.ts";
import { esSha256, esTipoElegible, TAMANIO_MAX_LIBRE, validarArchivoLibre } from "./documentos-libres/formatos.ts";
import { DECISIONES_VACIAS, interpretar, type Contexto, type Decisiones } from "./documentos-libres/interpretar.ts";

/**
 * Casos límite de "Subir documento" — task 062, sin conexión ni modelo.
 *
 *   npm run pruebas:documentos-libres-bordes
 *
 * Complementa `pruebas:candado-cifras-extraccion` y `pruebas:expandir-plan`
 * con lo raro: nombres de archivo tramposos, cifras escritas de formas poco
 * comunes, respuestas del modelo rotas, correcciones fuera de rango y
 * decisiones del formulario manipuladas.
 *
 * `hallazgo()` no cuenta como falla: documenta un comportamiento que se
 * reportó a Alex y que no se ha decidido corregir. Si alguien lo corrige, el
 * hallazgo cambia de texto y hay que moverlo a `igual()`.
 *
 * Los casos de la base (aplicar, fronteras, carreras) viven en
 * `Desarrollo/plataforma/db/pruebas/prueba_documentos_libres_bordes.sql`.
 */

let fallas = 0;
let hallazgos = 0;

function igual(descripcion: string, esperado: unknown, real: unknown): void {
  if (JSON.stringify(esperado) === JSON.stringify(real)) {
    console.log(`  ✓ ${descripcion}`);
    return;
  }
  fallas += 1;
  console.log(`  ✗ ${descripcion}`);
  console.log(`      esperado ${JSON.stringify(esperado)}, real ${JSON.stringify(real)}`);
}

function afirmar(descripcion: string, condicion: boolean): void {
  igual(descripcion, true, condicion);
}

function hallazgo(descripcion: string, real: unknown): void {
  hallazgos += 1;
  console.log(`  ⚠ ${descripcion} → ${JSON.stringify(real)}`);
}

const UNIDAD_PH2 = "11111111-1111-4111-8111-111111111111";
const UNIDAD_PH3 = "22222222-2222-4222-8222-222222222222";
const PARTIDA = "33333333-3333-4333-8333-333333333333";
const CONTRATO_VIGENTE = "44444444-4444-4444-8444-444444444444";
const CONTRATO_DE_OTRO = "55555555-5555-4555-8555-555555555555";

const CONTEXTO: Contexto = {
  documentoId: "99999999-9999-4999-8999-999999999999",
  unidades: [
    { id: UNIDAD_PH2, etiqueta: "PH-02", precioLista: "1000000.000000", estatus: "disponible", clienteId: null, clienteNombre: null, fechaVenta: null },
    { id: UNIDAD_PH3, etiqueta: "PH-03", precioLista: "1000000.000000", estatus: "vendida", clienteId: "66666666-6666-4666-8666-666666666666", clienteNombre: "Juan Otro Comprador", fechaVenta: "2026-01-10" },
  ],
  partidas: [{ id: PARTIDA, nombre: "Obra negra", codigo: "02" }],
  contratos: [
    { id: CONTRATO_VIGENTE, contratista: "Constructora Uno", partidaId: PARTIDA, codigo: "C-1", monto: "500000.00", businessKey: "contrato:c1" },
    { id: CONTRATO_DE_OTRO, contratista: "Constructora Dos", partidaId: PARTIDA, codigo: "C-2", monto: "100.00", businessKey: "contrato:c2" },
  ],
};

const c = (valor: string, cita: string | null = null) => ({ valor, pagina: 1, cita });

function extraccionVenta(venta: Record<string, unknown>): Extraccion {
  return validarExtraccion({
    tipo: "venta",
    resumen: "",
    venta: { unidad: null, compradores: [], precio: null, fechaFirma: null, pagos: [], series: [], ...venta },
    obra: null,
  });
}

function extraccionObra(obra: Record<string, unknown>): Extraccion {
  return validarExtraccion({
    tipo: "obra",
    resumen: "",
    venta: null,
    obra: {
      contratista: null, objeto: null, codigo: null, monto: null, anticipoPct: null, retencionPct: null,
      fechaFirma: null, fechaInicio: null, fechaFin: null, partidaSugerida: null, ...obra,
    },
  });
}

const decide = (d: Partial<Decisiones>): Decisiones => ({ ...DECISIONES_VACIAS, ...d });
const codigos = (r: ReturnType<typeof interpretar>) => r.interpretacion.dudas.filter((d) => !d.resuelta).map((d) => d.codigo);

console.log("\nCasos límite de Subir documento (task 062)\n");

// -----------------------------------------------------------------------------
console.log("  1. Archivos");
// -----------------------------------------------------------------------------
igual("extensión en mayúsculas (CONTRATO.PDF) se acepta", true, validarArchivoLibre("CONTRATO.PDF", 10).ok);
igual("espacio al final del nombre se acepta", true, validarArchivoLibre("contrato.pdf  ", 10).ok);
igual("con acentos y espacios (Contrato de compraventa ñ.docx)", true, validarArchivoLibre("Contrato de compraventa ñ.docx", 10).ok);
igual("🚨 doble extensión .pdf.exe se rechaza", false, validarArchivoLibre("contrato.pdf.exe", 10).ok);
igual("🚨 sin extensión se rechaza", false, validarArchivoLibre("contrato", 10).ok);
igual("🚨 .heic (foto de iPhone sin convertir) se rechaza", false, validarArchivoLibre("foto.HEIC", 10).ok);
afirmar(
  ".doc viejo: se rechaza con el mensaje de guardarlo como .docx",
  (() => {
    const v = validarArchivoLibre("contrato.DOC", 10);
    return !v.ok && v.mensaje.includes(".docx");
  })(),
);
igual("🚨 0 bytes: vacío", false, validarArchivoLibre("a.pdf", 0).ok);
igual("🚨 bytes negativos o fraccionarios o NaN: vacío", [false, false, false], [-1, 1.5, Number.NaN].map((b) => validarArchivoLibre("a.pdf", b).ok));
igual("exactamente 50 MB se acepta", true, validarArchivoLibre("a.pdf", TAMANIO_MAX_LIBRE).ok);
igual("🚨 un byte más de 50 MB se rechaza", false, validarArchivoLibre("a.pdf", TAMANIO_MAX_LIBRE + 1).ok);
{
  const v = validarArchivoLibre("a.pdf", TAMANIO_MAX_LIBRE + 100_000);
  const mensaje = v.ok ? "" : v.mensaje;
  if (/pesa 50 MB/.test(mensaje)) {
    hallazgo("un archivo de 50.1 MB dice que pesa 50 MB y que el máximo son 50 MB (redondeo)", mensaje);
  } else {
    afirmar("el mensaje de tamaño no dice el mismo número que el máximo", true);
  }
}
igual("tipo elegido: solo auto/venta/obra/terreno", [true, true, false, false, false], ["auto", "terreno", "__proto__", "VENTA", ""].map(esTipoElegible));
igual("sha256: 64 hex minúsculas y nada más", [true, false, false], ["a".repeat(64), "A".repeat(64), "a".repeat(63)].map(esSha256));

// -----------------------------------------------------------------------------
console.log("  2. Candado de cifras: formas raras de escribir lo mismo");
// -----------------------------------------------------------------------------
{
  const t = indexarCifras(
    "Precio $1.275.000,00. Anticipo de 12,5 % y retención del cinco por ciento. " +
      "Pagos de $ 350,625.5 cada uno. 24 (veinticuatro) pagos mensuales. " +
      "Firmado el 1 de diciembre de dos mil veinticinco. Entrega 2026-06-30.",
  );
  igual("monto europeo 1.275.000,00", true, respaldada("monto", "1275000.00", t));
  igual("monto con un solo decimal 350,625.5 = 350625.50", true, respaldada("monto", "350625.50", t));
  igual("porcentaje con coma decimal 12,5 %", true, respaldada("porcentaje", "12.5", t));
  igual("porcentaje con letra (cinco por ciento)", true, respaldada("porcentaje", "5", t));
  igual("24 (veinticuatro) pagos", true, respaldada("entero", "24", t));
  igual("fecha con año en letra", true, respaldada("fecha", "2025-12-01", t));
  igual("fecha ISO", true, respaldada("fecha", "2026-06-30", t));
  igual("🚨 un centavo de diferencia no pasa", false, respaldada("monto", "1275000.01", t));
  igual("🚨 un porcentaje inventado (30) no pasa por el 30 de la fecha", false, respaldada("porcentaje", "30", t));
  igual("🚨 12 pagos inventados no pasan por el 12 de diciembre", false, respaldada("entero", "12", t));
  igual("🚨 texto vacío nunca está respaldado", false, respaldada("texto", "  ", t));
  igual("🚨 monto con signo o notación científica no se lee", [null, null, null], ["-5", "1e6", "12.345"].map(centavosDe));
  igual("🚨 17 dígitos no se lee (tope de numeric)", null, centavosDe("12345678901234567"));
}
{
  const ordinal = indexarCifras("Firmado el 1o. de diciembre de 2025 y el 1° de enero de 2026.");
  const lee = [respaldada("fecha", "2025-12-01", ordinal), respaldada("fecha", "2026-01-01", ordinal)];
  if (lee.includes(false)) {
    hallazgo("\"1o. de diciembre\" / \"1° de enero\" (ordinal mexicano) no se reconocen como fecha: salen en ámbar y hay que confirmarlas", lee);
  } else {
    afirmar("el ordinal 1o./1° se reconoce como fecha", true);
  }
}
{
  const invalida = indexarCifras("Vence el 31/02/2026 y el 29/02/2027.");
  igual("🚨 fechas que no existen (31 feb, 29 feb no bisiesto) no se indexan", [false, false],
    [respaldada("fecha", "2026-03-03", invalida), respaldada("fecha", "2027-03-01", invalida)]);
}

// -----------------------------------------------------------------------------
console.log("  3. Calendario de pagos");
// -----------------------------------------------------------------------------
const serie = (s: Record<string, unknown>) => ({
  concepto: "mensualidad", numero: c("3"), montoCada: c("100.00"), montoTotal: null, primerMes: c("2026-01"), dia: "ultimo", diaFijo: null, ...s,
});
igual("🚨 0 pagos: ilegible", ["numero_ilegible", "sin_pagos"], expandirPlan(extraccionVenta({ series: [serie({ numero: c("0") })] }).venta!).problemas.map((p) => p.tipo));
igual("🚨 601 pagos (más de 50 años): ilegible", "numero_ilegible", expandirPlan(extraccionVenta({ series: [serie({ numero: c("601") })] }).venta!).problemas[0]?.tipo);
igual("600 pagos sí se expanden", 600, expandirPlan(extraccionVenta({ series: [serie({ numero: c("600") })] }).venta!).pagos.length);
igual("🚨 \"24.5\" pagos: ilegible", "numero_ilegible", expandirPlan(extraccionVenta({ series: [serie({ numero: c("24.5") })] }).venta!).problemas[0]?.tipo);
{
  const mes13 = expandirPlan(extraccionVenta({ series: [serie({ primerMes: c("2025-13") })] }).venta!);
  if (mes13.problemas.some((p) => p.tipo === "mes_ilegible")) {
    afirmar("🚨 mes 13 es ilegible", true);
  } else {
    hallazgo("primer mes \"2025-13\" no se marca ilegible: el calendario arranca en enero de 2026 (lo frena el candado de cifras, salvo que el usuario confirme)", mes13.pagos[0]?.fecha);
  }
  const mes00 = expandirPlan(extraccionVenta({ series: [serie({ primerMes: c("2026-00") })] }).venta!);
  if (!mes00.problemas.some((p) => p.tipo === "mes_ilegible")) {
    hallazgo("primer mes \"2026-00\" tampoco: arranca en diciembre de 2025", mes00.pagos[0]?.fecha);
  }
}
{
  const ceros = expandirPlan(extraccionVenta({ series: [serie({ montoCada: c("0.00") })] }).venta!);
  if (ceros.problemas.length === 0) {
    hallazgo("una serie de pagos de $0.00 no levanta ningún problema si el documento no trae precio", ceros.pagos.map((p) => p.monto));
  } else {
    afirmar("una serie de $0.00 levanta un problema", true);
  }
  const reparto = expandirPlan(extraccionVenta({ series: [serie({ montoCada: null, montoTotal: c("0.02") })] }).venta!);
  igual("total de $0.02 entre 3: el reparto suma exacto", "0.02", reparto.total);
  if (reparto.pagos.some((p) => p.monto === "0.00")) hallazgo("y genera pagos de $0.00", reparto.pagos.map((p) => p.monto));
}
igual("día fijo 31 en meses de 30 y en febrero bisiesto", ["2028-01-31", "2028-02-29", "2028-03-31", "2028-04-30"],
  [0, 1, 2, 3].map((i) => fechaDeSerie("2028-01", i, "fijo", 31)));
igual("último hábil cuando el mes acaba en domingo (ago-2026)", "2026-08-31", fechaDeSerie("2026-08", 0, "ultimo_habil", null));
igual("último hábil cuando el mes acaba en sábado (oct-2026 → vie 30)", "2026-10-30", fechaDeSerie("2026-10", 0, "ultimo_habil", null));
{
  const r = expandirPlan(extraccionVenta({
    fechaFirma: c("2026-02-30"),
    pagos: [{ concepto: "anticipo", monto: c("100.00"), fecha: null, evento: "firma" }],
  }).venta!);
  igual("🚨 pago \"a la firma\" con fecha de firma imposible: queda por definir", ["fecha_por_definir"], r.problemas.map((p) => p.tipo));
}
{
  const r = expandirPlan(extraccionVenta({
    pagos: [{ concepto: "anticipo", monto: c("100.00"), fecha: c("2026-05-01"), evento: null }],
  }).venta!, { "pago:0": "2026-06-15", "pago:99": "2026-07-01" });
  igual("la fecha que pone el usuario manda; una fecha para un pago que no existe se ignora", ["2026-06-15"], r.pagos.map((p) => p.fecha));
}

// -----------------------------------------------------------------------------
console.log("  4. Respuestas rotas del modelo");
// -----------------------------------------------------------------------------
for (const [nombre, crudo] of [["null", null], ["arreglo", []], ["texto", "hola"], ["número", 3]] as const) {
  let lanzo = false;
  try {
    validarExtraccion(crudo);
  } catch (e) {
    lanzo = e instanceof ExtraccionInvalida;
  }
  igual(`🚨 respuesta ${nombre}: ExtraccionInvalida`, true, lanzo);
}
igual("tipo en mayúsculas (VENTA) cae a \"otro\"", "otro", validarExtraccion({ tipo: "VENTA" }).tipo);
igual("tipo venta sin bloque de venta: no se inventa uno", null, validarExtraccion({ tipo: "venta", venta: "x" }).venta);
igual("resumen gigante se corta a 1,200", 1200, validarExtraccion({ tipo: "otro", resumen: "a".repeat(5000) }).resumen.length);
{
  const v = extraccionVenta({
    precio: { valor: 1275000, pagina: 0, cita: "" },
    compradores: [null, { valor: "  " }, { valor: "Ana" }, "Beto"],
    pagos: [{ concepto: "regalo", monto: { valor: "100.00" }, fecha: null, evento: "cuando quiera" }, { concepto: "anticipo" }],
    series: [{ numero: c("3"), primerMes: c("2026-01"), dia: "fijo", diaFijo: 0 }],
  }).venta!;
  igual("precio numérico se vuelve texto; página 0 y cita vacía quedan en null", { valor: "1275000", pagina: null, cita: null }, v.precio);
  igual("compradores vacíos o mal formados se descartan", ["Ana"], v.compradores.map((x) => x.valor));
  igual("concepto y evento desconocidos caen a \"otro\"; un pago sin monto se descarta", [["otro", "otro"]], v.pagos.map((p) => [p.concepto, p.evento]));
  igual("día \"fijo\" sin día válido cae a \"ultimo\"", ["ultimo", null], [v.series[0]!.dia, v.series[0]!.diaFijo]);
}

// -----------------------------------------------------------------------------
console.log("  5. Correcciones a mano");
// -----------------------------------------------------------------------------
{
  const base = extraccionVenta({
    precio: c("1000.00"),
    fechaFirma: c("2026-01-10"),
    pagos: [{ concepto: "anticipo", monto: c("1000.00"), fecha: c("2026-01-10"), evento: null }],
    series: [{ concepto: "mensualidad", numero: c("3"), montoCada: c("10.00"), montoTotal: null, primerMes: c("2026-02"), dia: "ultimo", diaFijo: null }],
  });
  const corrige = (valores: Record<string, string>) => aplicarCorrecciones(base, valores);
  const precio = (r: ReturnType<typeof corrige>) => (r.ok ? r.extraccion.venta!.precio : null);

  igual("\"$1,275,000.50\" se limpia a 1275000.50 y se marca a mano", { valor: "1275000.50", pagina: 1, cita: "Corregido a mano" }, precio(corrige({ precio: "$1,275,000.50" })));
  igual("🚨 monto europeo 1.275.000,00 se rechaza (no se adivina)", false, corrige({ precio: "1.275.000,00" }).ok);
  igual("🚨 monto negativo se rechaza", false, corrige({ precio: "-100" }).ok);
  igual("🚨 monto con tres decimales se rechaza", false, corrige({ precio: "100.005" }).ok);
  igual("🚨 fecha 2026-02-29 (no bisiesto) se rechaza", false, corrige({ fechaFirma: "2026-02-29" }).ok);
  igual("2028-02-29 sí", true, corrige({ fechaFirma: "2028-02-29" }).ok);
  igual("🚨 mes 2026-13 se rechaza", false, corrige({ "serie:0:primerMes": "2026-13" }).ok);
  igual("🚨 0 pagos se rechaza", false, corrige({ "serie:0:numero": "0" }).ok);
  igual("🚨 texto de 301 caracteres se rechaza", false, corrige({ unidad: "x".repeat(301) }).ok);
  igual("escribir el mismo valor no lo marca como corregido a mano", c("1000.00"), precio(corrige({ precio: "1000.00" })));
  igual("una clave que no existe se ignora", true, corrige({ "pago:7:monto": "1.00", inventada: "x" }).ok);
  {
    const r = corrige({ "pago:0:monto": "" });
    if (r.ok && r.extraccion.venta!.pagos.length === 0) {
      hallazgo("borrar el monto de un pago lo quita del plan (el descuadre contra el precio sí se avisa)", r.extraccion.venta!.pagos.length);
    }
  }
}
{
  // Corregir a mano NO es un atajo para saltarse el candado.
  const texto = indexarCifras("Precio $1,000.00. Anticipo de $1,000.00 el 10/01/2026. Unidad PH-02.");
  const corregida = aplicarCorrecciones(
    extraccionVenta({ unidad: c("PH-02"), precio: c("1000.00"), pagos: [{ concepto: "anticipo", monto: c("1000.00"), fecha: c("2026-01-10"), evento: null }] }),
    { precio: "999.00", "pago:0:monto": "999.00" },
  );
  const r = interpretar(corregida.ok ? corregida.extraccion : extraccionVenta({}), texto, CONTEXTO);
  igual("🚨 una cifra corregida que no está en el texto vuelve a salir en ámbar", true, codigos(r).includes("cifra_sin_respaldo"));
  igual("🚨 y no está lista para aplicar", false, r.listo);
}

// -----------------------------------------------------------------------------
console.log("  6. El formulario de decisiones (lo que manda el navegador)");
// -----------------------------------------------------------------------------
{
  const f = new FormData();
  f.set("unidadVentaId", "'; drop table canonico.plan_pagos; --");
  f.set("partidaId", PARTIDA.toUpperCase());
  f.set("contratoExistente", "cualquiera");
  f.append("ficha", "estatus");
  f.append("ficha", "proyecto_id");
  f.set("confirmado", "true");
  f.set("aceptarDescuadre", "si");
  f.set("fecha:pago:0", "  ");
  const d = decisionesDelFormulario(f);
  igual("🚨 un id que no es UUID se vuelve null", null, d.ok ? d.decisiones.unidadVentaId : "error");
  igual("un UUID en mayúsculas se acepta", PARTIDA.toUpperCase(), d.ok ? d.decisiones.partidaId : "error");
  igual("🚨 contratoExistente basura se vuelve null", null, d.ok ? d.decisiones.contratoExistente : "error");
  igual("🚨 campos de ficha fuera de la lista se ignoran", ["estatus"], d.ok ? d.decisiones.actualizarFicha : "error");
  igual("🚨 \"confirmado\" solo con \"si\", no con \"true\"", false, d.ok ? d.decisiones.confirmado : "error");
  igual("una fecha en blanco se ignora", {}, d.ok ? d.decisiones.fechasAsignadas : "error");
  const mala = new FormData();
  mala.set("fecha:pago:0", "31/12/2026");
  igual("🚨 una fecha dd/mm/aaaa se rechaza con mensaje", false, decisionesDelFormulario(mala).ok);
}

// -----------------------------------------------------------------------------
console.log("  7. Interpretación completa: unidades y contratos");
// -----------------------------------------------------------------------------
{
  const texto = indexarCifras("Unidad PH-2. Precio $1,000,000.00. Anticipo de $1,000,000.00 el 10/01/2026.");
  const venta = (unidad: string) =>
    extraccionVenta({ unidad: c(unidad), precio: c("1000000.00"), pagos: [{ concepto: "anticipo", monto: c("1000000.00"), fecha: c("2026-01-10"), evento: null }] });

  const ok = interpretar(venta("PH-2"), texto, CONTEXTO);
  igual("\"PH-2\" encuentra \"PH-02\" y queda lista", [UNIDAD_PH2, true], [ok.interpretacion.unidadVentaId, ok.listo]);

  const ocrMal = interpretar(venta("PH-3"), texto, CONTEXTO);
  igual("🚨 el modelo dice PH-3 pero el texto dice PH-2: no se aplica sin confirmar", [true, false],
    [codigos(ocrMal).includes("unidad_sin_respaldo"), ocrMal.listo]);

  const ambigua = interpretar(venta("PH-2"), texto, { ...CONTEXTO, unidades: [...CONTEXTO.unidades, { ...CONTEXTO.unidades[0]!, id: "77777777-7777-4777-8777-777777777777", etiqueta: "PH 2" }] });
  igual("🚨 dos unidades que se llaman igual (PH-02 y PH 2): hay que elegir", true, codigos(ambigua).includes("unidad_sin_match"));

  const ajena = interpretar(venta("PH-2"), texto, CONTEXTO, decide({ unidadVentaId: "88888888-8888-4888-8888-888888888888" }));
  igual("🚨 el navegador manda una unidad que no está en el proyecto: no se resuelve", [null, false], [ajena.interpretacion.unidadVentaId, ajena.listo]);

  const textoPh3 = indexarCifras("Unidad PH-03. Comprador María Nueva Persona. Precio $1,000,000.00. Anticipo de $1,000,000.00 el 10/01/2026.");
  const vendida = interpretar(
    extraccionVenta({ unidad: c("PH-03"), compradores: [c("María Nueva Persona")], precio: c("1000000.00"), pagos: [{ concepto: "anticipo", monto: c("1000000.00"), fecha: c("2026-01-10"), evento: null }] }),
    textoPh3,
    CONTEXTO,
  );
  if (vendida.listo) {
    hallazgo(
      "un contrato para una unidad YA VENDIDA a otra persona queda listo sin duda que bloquee; solo la simulación lo avisa (\"cliente_distinto\") y el cliente nuevo no se liga si no se palomea",
      vendida.interpretacion.cambiosDeFicha.map((x) => x.campo),
    );
  } else {
    afirmar("una unidad vendida a otra persona bloquea", true);
  }
}
{
  const texto = indexarCifras("Constructora Uno. Monto $600,000.00. Anticipo 150 %. Firma 01/02/2026.");
  const obra = (o: Record<string, unknown>) => extraccionObra({ contratista: c("Constructora Uno"), monto: c("600000.00"), partidaSugerida: "Obra negra", ...o });

  const sinDecidir = interpretar(obra({}), texto, CONTEXTO);
  igual("🚨 ya hay contrato vigente con ese contratista: hay que decidir", [true, false], [codigos(sinDecidir).includes("contrato_existente"), sinDecidir.listo]);

  const reemplazaOtro = interpretar(obra({}), texto, CONTEXTO, decide({ contratoExistente: CONTRATO_DE_OTRO }));
  igual("🚨 \"reemplaza\" a un contrato de OTRO contratista: no cuenta como decisión", false, reemplazaOtro.listo);

  const reemplaza = interpretar(obra({}), texto, CONTEXTO, decide({ contratoExistente: CONTRATO_VIGENTE }));
  igual("reemplaza al suyo: hereda su llave de negocio", ["contrato:c1", CONTRATO_VIGENTE],
    [reemplaza.renglones[0]?.businessKey, (reemplaza.renglones[0]?.propuesta as { reemplazaA?: string } | undefined)?.reemplazaA]);

  const nuevo = interpretar(obra({}), texto, CONTEXTO, decide({ contratoExistente: "nuevo" }));
  igual("\"es otro contrato\": llave nueva por documento", "contrato:doc:99999999-9999-4999-8999-999999999999", nuevo.renglones[0]?.businessKey);

  const pct = interpretar(obra({ anticipoPct: c("150") }), texto, CONTEXTO, decide({ contratoExistente: "nuevo" }));
  const anticipo = (pct.renglones[0]?.propuesta as { anticipoPct?: string } | undefined)?.anticipoPct;
  if (anticipo === "150") {
    hallazgo("un anticipo de 150 % (literal en el documento) llega a la propuesta sin aviso; la base también lo acepta", anticipo);
  } else {
    afirmar("un anticipo mayor a 100 % no pasa", true);
  }

  const montoRaro = interpretar(obra({ monto: c("seiscientos mil") }), texto, CONTEXTO, decide({ contratoExistente: "nuevo" }));
  igual("🚨 monto que no es número: duda y sin renglón", [true, 0], [codigos(montoRaro).includes("monto_faltante"), montoRaro.renglones.length]);
}
{
  const terreno = interpretar(validarExtraccion({ tipo: "terreno", resumen: "Term sheet" }), indexarCifras(""), CONTEXTO);
  igual("terreno: se lee pero nunca queda listo", [false, 0], [terreno.listo, terreno.renglones.length]);
}

console.log(
  fallas === 0
    ? `\n  Casos límite de Subir documento: todo pasa (${hallazgos} hallazgo(s) reportados).\n`
    : `\n  ${fallas} falla(s) en casos límite de Subir documento.\n`,
);
if (fallas > 0) process.exitCode = 1;
