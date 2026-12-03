import { centavosDe, indexarCifras, respaldada, valoresConLetra, normalizar } from "./documentos-libres/candado-cifras.ts";
import { validarExtraccion } from "./documentos-libres/esquemas.ts";
import { DECISIONES_VACIAS, claveDeEtiqueta, interpretar, mismaPersona, type Contexto } from "./documentos-libres/interpretar.ts";

/**
 * Pruebas del candado de cifras de la carga libre de documentos — task 062 §3.2.
 *
 *   npm run pruebas:candado-cifras-extraccion
 *
 * Sin conexión ni modelo. El texto imita la redacción de un contrato de
 * promesa de compraventa real (cifras con `´`, montos con letra, "a partir de
 * diciembre del 2025"), con nombres inventados: aquí no entra un dato del
 * cliente.
 *
 * Lo que tiene que morder: una cifra que el modelo calculó (y por eso no está
 * en el texto) bloquea la aplicación hasta que un humano la confirma.
 */

let fallas = 0;

function igual(descripcion: string, esperado: unknown, real: unknown): void {
  if (JSON.stringify(esperado) === JSON.stringify(real)) {
    console.log(`  ✓ ${descripcion}`);
    return;
  }
  fallas += 1;
  console.log(`  ✗ ${descripcion}`);
  console.log(`      esperado ${JSON.stringify(esperado)}, real ${JSON.stringify(real)}`);
}

const CONTRATO = `
=== PÁGINA 1 ===
CONTRATO DE PROMESA DE COMPRAVENTA que celebran por una parte Fulano De Tal Pérez, y por la otra
María Ejemplo Gómez, respecto del departamento identificado como PH 2 de Rancho de Prueba.
Firmado en la Ciudad de México el 15 de noviembre de 2025.
=== PÁGINA 2 ===
SEGUNDA. PRECIO; FORMA DE PAGO. El precio es la cantidad de $12,175,000.00 (doce millones ciento
setenta y cinco mil pesos 00/100, moneda nacional), que se pagará:
(i) $1´275,000.00 (un millón doscientos setenta y cinco mil pesos 00/100, moneda nacional), simultáneamente a la firma;
(ii) $8'415,000.00 (ocho millones cuatrocientos quince mil pesos 00/100), que serán cubiertos en 24
(veinticuatro) pagos iguales de $350,625.00 (trescientos cincuenta mil seiscientos veinticinco pesos 00/100
moneda nacional) cada uno, a cubrirse el último día hábil de cada mes a partir de diciembre del 2025; y,
(iii) $2´485,000.00 (dos millones cuatrocientos ochenta y cinco mil pesos 00/100) contra la escrituración.
La pena convencional será del 15% (quince por ciento). Fecha de entrega: 30/06/2027.
`;

const indice = indexarCifras(CONTRATO);

console.log("\nCandado de cifras de la extracción (task 062)\n");

console.log("  1. Cifras con número");
igual("$12,175,000.00", true, respaldada("monto", "12175000.00", indice));
igual("$1´275,000.00 (acento agudo como separador de millones)", true, respaldada("monto", "1275000.00", indice));
igual("$8'415,000.00 (apóstrofo)", true, respaldada("monto", "8415000", indice));
igual("$350,625.00", true, respaldada("monto", "350625.00", indice));
igual("24 pagos (entero)", true, respaldada("entero", "24", indice));
igual("15% (porcentaje)", true, respaldada("porcentaje", "15", indice));

console.log("  2. 🚨 Lo que el modelo calculó NO está en el texto");
igual("24 × $350,625 = $8,415,000 sí está (el contrato lo dice)", true, respaldada("monto", "8415000.00", indice));
igual("pero un total inventado no: $12,175,001.00", false, respaldada("monto", "12175001.00", indice));
igual("ni la suma de (i)+(iii) = $3,760,000.00", false, respaldada("monto", "3760000.00", indice));
igual("ni un pago redondeado: $350,600.00", false, respaldada("monto", "350600.00", indice));
igual("ni 30% de pena", false, respaldada("porcentaje", "30", indice));

console.log("  3. Cifras con letra");
igual("valoresConLetra: un millón doscientos setenta y cinco mil", [1275000], valoresConLetra(normalizar("un millón doscientos setenta y cinco mil")));
igual("valoresConLetra: doce millones ciento setenta y cinco mil", [12175000], valoresConLetra(normalizar("doce millones ciento setenta y cinco mil")));
igual("valoresConLetra: trescientos cincuenta mil seiscientos veinticinco", [350625], valoresConLetra("trescientos cincuenta mil seiscientos veinticinco"));
const soloLetra = indexarCifras("la cantidad de dos millones cuatrocientos ochenta y cinco mil pesos");
igual("un monto escrito solo con letra respalda la cifra", true, respaldada("monto", "2485000.00", soloLetra));
igual("y no respalda otra", false, respaldada("monto", "2485001.00", soloLetra));

console.log("  4. Fechas y meses");
igual("15 de noviembre de 2025", true, respaldada("fecha", "2025-11-15", indice));
igual("30/06/2027 (día primero)", true, respaldada("fecha", "2027-06-30", indice));
igual("una fecha que no está", false, respaldada("fecha", "2025-11-16", indice));
igual("diciembre del 2025 (mes)", true, respaldada("mes", "2025-12", indice));
igual("enero del 2026 no está como mes de inicio", false, respaldada("mes", "2026-01", indice));
igual("fecha con año en letra", true, respaldada("fecha", "2025-12-01", indexarCifras("el primero de diciembre de dos mil veinticinco")));

console.log("  5. Textos y etiquetas");
igual("PH-2 encuentra 'PH 2'", true, respaldada("texto", "PH-2", indice));
igual("nombre con acentos", true, respaldada("texto", "María Ejemplo Gómez", indice));
igual("claveDeEtiqueta: PH-02 = ph 2 = PH2", ["PH2", "PH2", "PH2"], ["PH-02", "ph 2", "PH2"].map(claveDeEtiqueta));
igual("claveDeEtiqueta: 201 no pierde ceros internos", "201", claveDeEtiqueta("201"));
igual("mismaPersona: mismo nombre con otro orden", true, mismaPersona("Gómez María Ejemplo", "MARIA EJEMPLO GOMEZ"));
igual("mismaPersona: comparten solo un apellido", false, mismaPersona("María Gómez", "Pedro Gómez"));
igual("centavosDe rechaza notación científica", null, centavosDe("1e6"));

console.log("  6. 🚨 interpretar(): una cifra sin respaldo bloquea hasta que un humano confirma");
const ctx: Contexto = {
  documentoId: "00000000-0000-4000-8000-000000000062",
  unidades: [
    { id: "u-ph02", etiqueta: "PH-02", precioLista: "12175000.000000", estatus: "vendida", clienteId: "t-1", clienteNombre: "María Ejemplo Gómez", fechaVenta: "2025-11-15" },
    { id: "u-ph03", etiqueta: "PH-03", precioLista: "9000000.000000", estatus: "disponible", clienteId: null, clienteNombre: null, fechaVenta: null },
  ],
  partidas: [],
  contratos: [],
};
const cifra = (valor: string, pagina = 2) => ({ valor, pagina, cita: null });
const extraccion = validarExtraccion({
  tipo: "venta",
  resumen: "Promesa de compraventa del PH 2.",
  venta: {
    unidad: cifra("PH 2", 1),
    compradores: [cifra("María Ejemplo Gómez", 1)],
    precio: cifra("12175000.00"),
    fechaFirma: cifra("2025-11-15", 1),
    pagos: [
      { concepto: "anticipo", monto: cifra("1275000.00"), fecha: null, evento: "firma" },
      { concepto: "escrituracion", monto: cifra("2485000.00"), fecha: null, evento: "escritura" },
    ],
    series: [
      { concepto: "mensualidad", numero: cifra("24"), montoCada: cifra("350625.00"), montoTotal: cifra("8415000.00"), primerMes: cifra("2025-12"), dia: "ultimo_habil", diaFijo: null },
    ],
  },
  obra: null,
});

const primera = interpretar(extraccion, indice, ctx);
igual("la unidad 'PH 2' se resuelve a PH-02", "u-ph02", primera.interpretacion.unidadVentaId);
igual("todas las cifras tienen respaldo", [], primera.interpretacion.campos.filter((c) => !c.respaldo).map((c) => c.clave));
igual("la escrituración no tiene fecha: única duda abierta", ["fecha_por_definir"], primera.interpretacion.dudas.filter((d) => !d.resuelta).map((d) => d.codigo));
igual("sin fecha no hay renglones", 0, primera.renglones.length);

const conFecha = interpretar(extraccion, indice, ctx, { ...DECISIONES_VACIAS, fechasAsignadas: { "pago:1": "2027-06-30" } });
igual("con la fecha puesta queda listo", true, conFecha.listo);
igual("26 pagos", 26, conFecha.renglones.length);
igual("el plan suma el precio", "12175000.00", conFecha.interpretacion.plan?.total);
igual("el anticipo toma la fecha de firma", "2025-11-15", conFecha.renglones[0]?.propuesta.fechaProgramada);
igual("business_key plan:PH-02:1", "plan:PH-02:1", conFecha.renglones[0]?.businessKey);
igual("el cliente es el de la unidad (misma persona), no uno nuevo", ["t-1", null], [conFecha.renglones[0]?.propuesta.clienteId, conFecha.renglones[0]?.propuesta.clienteNombre]);
igual("sin cambios de ficha (todo coincide)", [], conFecha.interpretacion.cambiosDeFicha);

const inventada = validarExtraccion({
  ...JSON.parse(JSON.stringify(extraccion)),
  venta: { ...JSON.parse(JSON.stringify(extraccion.venta)), precio: cifra("12175001.00") },
});
const conInventada = interpretar(inventada, indice, ctx, { ...DECISIONES_VACIAS, fechasAsignadas: { "pago:1": "2027-06-30" }, aceptarDescuadre: true });
igual("🚨 precio inventado: duda cifra_sin_respaldo abierta", ["cifra_sin_respaldo"], conInventada.interpretacion.dudas.filter((d) => !d.resuelta).map((d) => d.codigo));
igual("🚨 y NO queda listo", false, conInventada.listo);
const confirmada = interpretar(inventada, indice, ctx, { ...DECISIONES_VACIAS, fechasAsignadas: { "pago:1": "2027-06-30" }, aceptarDescuadre: true, confirmado: true });
igual("con confirmación humana explícita, sí", true, confirmada.listo);

const otraUnidad = validarExtraccion({ ...JSON.parse(JSON.stringify(extraccion)), venta: { ...JSON.parse(JSON.stringify(extraccion.venta)), unidad: cifra("PH-9") } });
const sinUnidad = interpretar(otraUnidad, indice, ctx, { ...DECISIONES_VACIAS, fechasAsignadas: { "pago:1": "2027-06-30" } });
igual("unidad inexistente: duda y cero renglones", ["unidad_sin_match", 0], [sinUnidad.interpretacion.dudas[0]?.codigo, sinUnidad.renglones.length]);
const elegida = interpretar(otraUnidad, indice, ctx, { ...DECISIONES_VACIAS, unidadVentaId: "u-ph03", fechasAsignadas: { "pago:1": "2027-06-30" }, actualizarFicha: ["precio_lista", "estatus"] });
igual("elegida a mano: PH-03, con cambio de precio y estatus solo porque se palomearon", { precio_lista: "12175000.00", estatus: "vendida" }, elegida.renglones.at(-1)?.propuesta.cambios);
igual("y el comprador es cliente nuevo (PH-03 no tenía)", "María Ejemplo Gómez", elegida.renglones[0]?.propuesta.clienteNombre);

console.log("  7. 🚨 Casos de la code review");
igual("número de pagos: 24 está pegado a 'pagos'", true, respaldada("entero", "24", indice));
igual("número de pagos inventado: 12 aparece en 12,175,000 pero no junto a 'pagos'", false, respaldada("entero", "12", indice));
igual("con letra: 'dieciocho mensualidades'", true, respaldada("entero", "18", indexarCifras("en dieciocho mensualidades iguales")));
const unidadMal = validarExtraccion({ ...JSON.parse(JSON.stringify(extraccion)), venta: { ...JSON.parse(JSON.stringify(extraccion.venta)), unidad: cifra("PH 3") } });
const ctxConPh3: Contexto = { ...ctx, unidades: [...ctx.unidades] };
const conUnidadMal = interpretar(unidadMal, indice, ctxConPh3, { ...DECISIONES_VACIAS, fechasAsignadas: { "pago:1": "2027-06-30" } });
igual("🚨 el OCR dice PH 3 pero el texto dice PH 2: duda y no queda listo", [true, false], [
  conUnidadMal.interpretacion.dudas.some((d) => d.codigo === "unidad_sin_respaldo" && !d.resuelta),
  conUnidadMal.listo,
]);
const sinPrecio = validarExtraccion({ ...JSON.parse(JSON.stringify(extraccion)), venta: { ...JSON.parse(JSON.stringify(extraccion.venta)), precio: null } });
const conSinPrecio = interpretar(sinPrecio, indice, ctx, { ...DECISIONES_VACIAS, fechasAsignadas: { "pago:1": "2027-06-30" } });
igual("🚨 sin precio total: duda precio_faltante y no queda listo", [true, false], [
  conSinPrecio.interpretacion.dudas.some((d) => d.codigo === "precio_faltante" && !d.resuelta),
  conSinPrecio.listo,
]);

console.log("  8. Tipos que no se aplican");
const terreno = interpretar(validarExtraccion({ tipo: "terreno", resumen: "Term sheet", venta: null, obra: null }), indice, ctx);
igual("terreno: sin renglones y bloqueado", [0, false, "tipo_sin_aplicacion"], [terreno.renglones.length, terreno.listo, terreno.interpretacion.dudas[0]?.codigo]);

console.log("  8. Periodicidad (task 064): el candado en las dos direcciones");
{
  const { periodicidadesDelTexto } = await import("./documentos-libres/candado-cifras.ts");
  const p = (t: string) => [...periodicidadesDelTexto(normalizar(t).replace(/[^a-z0-9]/g, ""))].sort();
  igual("'ocho pagos trimestrales'", ["trimestral"], p("ocho pagos trimestrales el último día hábil"));
  igual("'cada tres meses'", ["trimestral"], p("pagará cada tres meses"));
  igual("'cuatrimestral' no se lee también como trimestral", ["cuatrimestral"], p("pagos cuatrimestrales"));
  igual("mensualidades", ["mensual"], p("24 mensualidades"));
  const textoTrimestral = "=== PÁGINA 2 ===\nEl saldo se cubrirá en ocho pagos trimestrales de $500,000.00 (quinientos mil pesos) cada uno, el último día hábil de febrero, mayo, agosto y noviembre, a partir de febrero de 2026. Precio $4,000,000.00.";
  const indiceT = indexarCifras(textoTrimestral);
  const serieDe = (periodicidad: string) => validarExtraccion({
    tipo: "venta", resumen: "Promesa", obra: null,
    venta: {
      unidad: cifra("PH 2", 1), compradores: [], precio: cifra("4000000.00"), fechaFirma: null, pagos: [],
      series: [{ concepto: "mensualidad", numero: cifra("8"), montoCada: cifra("500000.00"), montoTotal: cifra(""), primerMes: cifra("2026-02"), dia: "ultimo_habil", diaFijo: 0, periodicidad }],
    },
  });
  const comoMensual = interpretar(serieDe("mensual"), indiceT, ctx);
  igual("🚨 el texto dice trimestral y el modelo dijo mensual: duda (el caso de Águilas)", true, comoMensual.interpretacion.dudas.some((d) => d.codigo === "periodicidad_sin_respaldo" && !d.resuelta));
  const comoTrimestral = interpretar(serieDe("trimestral"), indiceT, ctx);
  igual("leído trimestral: sin duda de periodicidad", false, comoTrimestral.interpretacion.dudas.some((d) => d.codigo === "periodicidad_sin_respaldo"));
  igual("y el calendario es trimestral", "2026-05-29", comoTrimestral.interpretacion.plan?.pagos[1]?.fecha);
  const inventada = interpretar(serieDe("semestral"), indiceT, ctx);
  igual("el modelo dice semestral y el texto no: duda", true, inventada.interpretacion.dudas.some((d) => d.codigo === "periodicidad_sin_respaldo"));
  const conTasa = interpretar(extraccion, indexarCifras("24 mensualidades. Intereses moratorios a una tasa anual del 12%."), ctx);
  igual("'tasa anual' no levanta duda contra una serie mensual", false, conTasa.interpretacion.dudas.some((d) => d.codigo === "periodicidad_sin_respaldo"));
  const { aplicarCorrecciones } = await import("./documentos-libres/correcciones.ts");
  const corregida = aplicarCorrecciones(serieDe("mensual"), { "serie:0:periodicidad": "trimestral" });
  igual("la periodicidad se corrige a mano", "trimestral", corregida.ok ? corregida.extraccion.venta?.series[0]?.periodicidad : null);
  igual("una periodicidad que no existe se rechaza", false, aplicarCorrecciones(serieDe("mensual"), { "serie:0:periodicidad": "quincenal" }).ok);
}

console.log(fallas === 0 ? "\n  Todo en verde.\n" : `\n  ${fallas} falla(s).\n`);
process.exit(fallas === 0 ? 0 : 1);
