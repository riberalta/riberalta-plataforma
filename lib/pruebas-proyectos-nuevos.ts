import { indexarCifras } from "./documentos-libres/candado-cifras.ts";
import { CAMPOS_FICHA, mostrarValor, normalizarValor } from "./proyectos-nuevos/ficha.ts";
import { compararConFicha, propuestasDeDocumento, type PropuestaDeCampo } from "./proyectos-nuevos/lectura.ts";
import { loQueFalta } from "./proyectos-nuevos/lo-que-falta.ts";
import { slugDeNombre, slugDisponible, validarCambioDeEstatus } from "./proyectos-nuevos/pipeline.ts";

/**
 * Pruebas del alta de proyectos — task 065.
 *
 *   npm run pruebas:proyectos-nuevos
 *
 * Sin base y sin modelo: normalización de la ficha, el candado de cifras
 * aplicado a lo que el modelo propone, la comparación contra la ficha
 * vigente, los cambios de estatus y "lo que falta".
 */

let fallas = 0;

function afirmar(descripcion: string, condicion: boolean): void {
  if (condicion) {
    console.log(`  ✓ ${descripcion}`);
    return;
  }
  fallas += 1;
  console.log(`  ✗ ${descripcion}`);
}

console.log("\nAlta de proyectos (task 065)\n");

// ---------------------------------------------------------------------------
console.log("  La lista de campos es la del check de la migración 049");
// ---------------------------------------------------------------------------
const DEL_CHECK = [
  "direccion", "colonia", "municipio", "estado",
  "superficie_terreno_m2", "m2_construibles", "m2_vendibles", "niveles", "numero_unidades",
  "precio_m2", "costo_terreno", "forma_adquisicion", "presupuesto_obra",
  "fecha_compra_terreno", "fecha_inicio_obra", "fecha_entrega",
  "arquitecto", "socios", "margen_objetivo_pct", "notas",
];
afirmar(
  "mismos 20 campos, ni uno más ni uno menos",
  CAMPOS_FICHA.length === DEL_CHECK.length && CAMPOS_FICHA.every((c) => DEL_CHECK.includes(c.campo)),
);

// ---------------------------------------------------------------------------
console.log("  Normalizar lo que se escribe");
// ---------------------------------------------------------------------------
const n = (campo: string, v: string) => normalizarValor(campo, v);
afirmar("monto con signo y comas", JSON.stringify(n("costo_terreno", "$30,000,000.00")) === JSON.stringify({ ok: true, valor: "30000000.00" }));
afirmar("superficie con decimales", JSON.stringify(n("superficie_terreno_m2", "2,450.5")) === JSON.stringify({ ok: true, valor: "2450.5" }));
afirmar("entero con coma", JSON.stringify(n("numero_unidades", "1,200")) === JSON.stringify({ ok: true, valor: "1200" }));
afirmar("entero con decimales se rechaza", !n("numero_unidades", "40.5").ok);
afirmar("porcentaje con %", JSON.stringify(n("margen_objetivo_pct", "22 %")) === JSON.stringify({ ok: true, valor: "22" }));
afirmar("porcentaje mayor a 100 se rechaza", !n("margen_objetivo_pct", "140").ok);
afirmar("fecha válida", n("fecha_entrega", "2027-11-30").ok);
afirmar("fecha que no existe se rechaza", !n("fecha_entrega", "2027-02-30").ok);
afirmar("fecha en otro formato se rechaza", !n("fecha_entrega", "30/11/2027").ok);
afirmar("opción en mayúsculas se acepta", JSON.stringify(n("forma_adquisicion", "Aportacion")) === JSON.stringify({ ok: true, valor: "aportacion" }));
afirmar("opción que no existe se rechaza", !n("forma_adquisicion", "permuta").ok);
afirmar("vacío se rechaza", !n("arquitecto", "   ").ok);
afirmar("campo inventado se rechaza", !n("tir", "18").ok);
afirmar("monto con letras se rechaza", !n("presupuesto_obra", "cien millones").ok);
afirmar("se muestra un monto en pesos", mostrarValor("costo_terreno", "30000000.00").includes("30,000,000"));
afirmar("se muestra la superficie con su unidad", mostrarValor("superficie_terreno_m2", "2450.5") === "2,450.5 m²");

// ---------------------------------------------------------------------------
console.log("  El candado: el modelo transcribe, no calcula");
// ---------------------------------------------------------------------------
const textoDoc = [
  "=== PÁGINA 1 ===",
  "Proyecto Bosque Real · Presentación a inversionistas",
  "Terreno de 2,450 m² en la colonia Lomas Altas, Huixquilucan.",
  "Costo del terreno: $30,000,000.00. 48 departamentos en 12 niveles.",
  "Margen objetivo del 22%. Entrega estimada el 30 de noviembre de 2027.",
].join("\n");
const documento = { documentoId: "d1", nombreArchivo: "presentacion.pdf", indice: indexarCifras(textoDoc) };
const crudo = {
  resumen: "Presentación del proyecto Bosque Real.",
  campos: {
    superficie_terreno_m2: { valor: "2450", pagina: 1, cita: "Terreno de 2,450 m²" },
    costo_terreno: { valor: "30000000.00", pagina: 1, cita: "Costo del terreno: $30,000,000.00" },
    numero_unidades: { valor: "48", pagina: 1, cita: "48 departamentos" },
    niveles: { valor: "12", pagina: 1, cita: "12 niveles" },
    margen_objetivo_pct: { valor: "22", pagina: 1, cita: "Margen objetivo del 22%" },
    colonia: { valor: "Lomas Altas", pagina: 1, cita: "colonia Lomas Altas" },
    fecha_entrega: { valor: "2027-11-30", pagina: 1, cita: "30 de noviembre de 2027" },
    // Calculado: 30,000,000 / 2,450 ≈ 12,244.90. No está en el texto.
    precio_m2: { valor: "12244.90", pagina: 1, cita: "" },
    // Inventado.
    arquitecto: { valor: "Taller Fantasma", pagina: 1, cita: "" },
    // Fuera de la lista: se ignora.
    tir: { valor: "18", pagina: 1, cita: "" },
    // Vacío: "no lo dice".
    presupuesto_obra: { valor: "", pagina: 0, cita: "" },
    // Formato imposible de guardar.
    fecha_inicio_obra: { valor: "Q1 2026", pagina: 1, cita: "" },
  },
};
const { propuestas, resumen } = propuestasDeDocumento(crudo, documento);
const de = (c: string) => propuestas.find((p) => p.campo === c);
afirmar("trae el resumen", resumen === "Presentación del proyecto Bosque Real.");
afirmar("superficie respaldada (2,450 en el texto)", de("superficie_terreno_m2")?.respaldada === true);
afirmar("costo del terreno respaldado", de("costo_terreno")?.respaldada === true);
afirmar("48 unidades respaldadas", de("numero_unidades")?.respaldada === true);
afirmar("margen 22 % respaldado", de("margen_objetivo_pct")?.respaldada === true);
afirmar("colonia respaldada", de("colonia")?.respaldada === true);
afirmar("fecha con letra respaldada", de("fecha_entrega")?.respaldada === true);
afirmar("precio por m² CALCULADO queda como duda", de("precio_m2")?.respaldada === false && de("precio_m2")?.duda !== null);
afirmar("arquitecto inventado queda como duda", de("arquitecto")?.respaldada === false);
afirmar("un campo fuera de la lista se ignora", !propuestas.some((p) => (p.campo as string) === "tir"));
afirmar("un campo vacío no se propone", de("presupuesto_obra") === undefined);
afirmar("un valor sin formato se muestra como duda, sin inventarle forma", de("fecha_inicio_obra")?.respaldada === false && de("fecha_inicio_obra")?.valor === "Q1 2026");
afirmar("respuesta basura no revienta", propuestasDeDocumento("no soy json", documento).propuestas.length === 0);
afirmar("campos como lista no revienta", propuestasDeDocumento({ campos: [1, 2] }, documento).propuestas.length === 0);

// ---------------------------------------------------------------------------
console.log("  Comparar contra la ficha vigente");
// ---------------------------------------------------------------------------
const otra = (campo: PropuestaDeCampo["campo"], valor: string, respaldadaP = true): PropuestaDeCampo => ({
  campo, valor, documentoId: "d2", nombreArchivo: "proforma.xlsx", pagina: 1, cita: null, respaldada: respaldadaP, duda: null,
});
const vigente = new Map<string, string | null>([["superficie_terreno_m2", "2450"], ["niveles", "10"]]);
const filas = compararConFicha([...propuestas, otra("numero_unidades", "50")], vigente);
const fila = (c: string) => filas.find((f) => f.campo === c);
afirmar("igual a lo vigente: no se sugiere cambio", fila("superficie_terreno_m2")?.sugerida === null);
afirmar("distinto y respaldado: se sugiere el cambio", fila("niveles")?.sugerida?.valor === "12" && fila("niveles")?.actual === "10");
afirmar("dos documentos no coinciden: conflicto, sin sugerencia", fila("numero_unidades")?.conflicto === true && fila("numero_unidades")?.sugerida === null);
afirmar("una duda nunca va sugerida", fila("precio_m2")?.sugerida === null);
afirmar("campo nuevo respaldado: se sugiere", fila("costo_terreno")?.sugerida?.valor === "30000000.00" && fila("costo_terreno")?.actual === null);

// ---------------------------------------------------------------------------
console.log("  Estatus de pipeline");
// ---------------------------------------------------------------------------
afirmar("descartar sin motivo se rechaza", !validarCambioDeEstatus("prospecto", "descartado", "  ").ok);
afirmar("descartar con motivo pasa", validarCambioDeEstatus("prospecto", "descartado", "El terreno subió de precio").ok);
afirmar("revivir un descartado pasa sin motivo", validarCambioDeEstatus("descartado", "prospecto", "").ok);
afirmar("mismo estatus se rechaza", !validarCambioDeEstatus("activo", "activo", "").ok);
afirmar("estatus inventado se rechaza", !validarCambioDeEstatus("activo", "vendido", "").ok);
afirmar("motivo vacío queda null", (() => { const r = validarCambioDeEstatus("prospecto", "en_pausa", " "); return r.ok && r.motivo === null; })());

// ---------------------------------------------------------------------------
console.log("  Slug");
// ---------------------------------------------------------------------------
afirmar("acentos y espacios", slugDeNombre("Rancho Las Águilas") === "rancho_las_aguilas");
afirmar("signos raros", slugDeNombre("  Torre #3 — Polanco!! ") === "torre_3_polanco");
afirmar("nombre sin letras usa 'proyecto'", slugDeNombre("—") === "proyecto");
afirmar("ocupado agrega sufijo", slugDisponible("torre", new Set(["torre", "torre_2"])) === "torre_3");
afirmar("libre se queda", slugDisponible("torre", new Set()) === "torre");

// ---------------------------------------------------------------------------
console.log("  Lo que falta");
// ---------------------------------------------------------------------------
const vacio = loQueFalta({ hayModeloFinanciero: false, hayUnidades: false, hayPortada: false, camposDeFicha: new Set() });
afirmar("proyecto vacío: cinco pendientes", vacio.length === 5);
afirmar("la portada es opcional", vacio.find((p) => p.clave === "portada")?.opcional === true);
const completo = loQueFalta({
  hayModeloFinanciero: true,
  hayUnidades: true,
  hayPortada: true,
  camposDeFicha: new Set(["municipio", "superficie_terreno_m2", "numero_unidades", "presupuesto_obra"]),
});
afirmar("proyecto completo: nada pendiente", completo.length === 0);

// ---------------------------------------------------------------------------
console.log("  Candado estricto (review del 065)");
// ---------------------------------------------------------------------------
{
  const texto = "=== PÁGINA 1 ===\nPágina 3 de 12. Plazo de 12 meses. Edificio de 3 niveles con 40 departamentos. Ubicado en México. Socios: Grupo Alfa aporta el terreno y Beta el capital.";
  const indice = indexarCifras(texto);
  const leer = (campos: Record<string, unknown>) =>
    propuestasDeDocumento({ resumen: "", campos }, { documentoId: "d", nombreArchivo: "x.pdf", indice }).propuestas;
  const [doce] = leer({ niveles: { valor: "12", pagina: 1, cita: "" } });
  afirmar("un '12' suelto (página, plazo) NO respalda 12 niveles", doce?.respaldada === false);
  const [tres] = leer({ niveles: { valor: "3", pagina: 1, cita: "3 niveles" } });
  afirmar("'3 niveles' sí respalda niveles = 3", tres?.respaldada === true);
  const [cuarenta] = leer({ numero_unidades: { valor: "40", pagina: 1, cita: "" } });
  afirmar("'40 departamentos' respalda 40 unidades", cuarenta?.respaldada === true);
  const [corto] = leer({ estado: { valor: "Mex", pagina: 1, cita: "" } });
  afirmar("un texto corto ('Mex') no se respalda por aparecer en cualquier parte", corto?.respaldada === false);
  const [sociosBien] = leer({ socios: { valor: "Grupo Alfa (terreno), Beta (capital)", pagina: 1, cita: "Grupo Alfa aporta el terreno y Beta el capital" } });
  afirmar("socios con cita que sí está en el texto: respaldado", sociosBien?.respaldada === true);
  const [sociosMal] = leer({ socios: { valor: "Grupo Gamma", pagina: 1, cita: "Grupo Gamma aporta todo" } });
  afirmar("socios con cita inventada: duda", sociosMal?.respaldada === false);
  const [formaSinCita] = leer({ forma_adquisicion: { valor: "coinversion", pagina: 1, cita: "" } });
  afirmar("forma de adquisición sin cita: duda", formaSinCita?.respaldada === false);
}

console.log(fallas === 0 ? "\n  Todo en verde.\n" : `\n  ${fallas} falla(s).\n`);
if (fallas > 0) process.exit(1);
