import {
  ETIQUETAS_DE_HERRAMIENTAS,
  MAXIMO_DE_CARACTERES,
  MAXIMO_DE_MENSAJES,
  etiquetaDeHerramienta,
  extraerEventos,
  serializarEvento,
  validarHistorial,
  type EventoDelAsistente,
} from "./asistente/protocolo.ts";
import type { GeometriaFachada } from "./fachada/geometria.ts";
import { FUENTE_UBICACION, ubicacionDeClave } from "./fachada/ubicacion.ts";

/**
 * Pruebas del protocolo del chat — task 024, Fase 2.
 *
 *   npm run pruebas:asistente-protocolo
 *
 * Sin conexión y sin modelo: es la validación de la frontera (qué acepta la
 * ruta) y el parser del cable (qué entiende el cliente). Lo que sí llama a
 * Claude sigue siendo `npm run asistente:probar`, a mano.
 */

let fallas = 0;

function afirmar(descripcion: string, condicion: boolean, detalle = ""): void {
  if (condicion) {
    console.log(`  ✓ ${descripcion}`);
    return;
  }
  fallas += 1;
  console.log(`  ✗ ${descripcion}`);
  if (detalle) console.log(`      ${detalle}`);
}

console.log("\nEl protocolo del asistente — lógica pura\n");

// ---------------------------------------------------------------------------
console.log("  1. validarHistorial()");
// ---------------------------------------------------------------------------
{
  const ok = validarHistorial([{ rol: "user", texto: "  ¿Cuánto llevamos cobrado?  " }]);
  afirmar("acepta una pregunta y recorta espacios", ok.ok && ok.historial[0].texto === "¿Cuánto llevamos cobrado?");

  const conExtra = validarHistorial([
    { rol: "user", texto: "hola", proyectoId: "ajeno", alcance: {} },
  ]);
  afirmar(
    "devuelve una copia con solo rol y texto (nada extra sigue viaje)",
    conExtra.ok && Object.keys(conExtra.historial[0]).sort().join(",") === "rol,texto",
  );

  afirmar("rechaza vacío", !validarHistorial([]).ok);
  afirmar("rechaza lo que no es arreglo", !validarHistorial({ rol: "user", texto: "x" }).ok);
  afirmar("rechaza un rol inventado", !validarHistorial([{ rol: "system", texto: "x" }]).ok);
  afirmar("rechaza texto que no es string", !validarHistorial([{ rol: "user", texto: 5 }]).ok);
  afirmar(
    "rechaza si el último mensaje es del asistente",
    !validarHistorial([
      { rol: "user", texto: "a" },
      { rol: "assistant", texto: "b" },
    ]).ok,
  );
  afirmar("rechaza una pregunta en blanco", !validarHistorial([{ rol: "user", texto: "   " }]).ok);

  const largo = "x".repeat(MAXIMO_DE_CARACTERES + 1);
  afirmar("rechaza un mensaje por encima del máximo de caracteres", !validarHistorial([{ rol: "user", texto: largo }]).ok);
  const justo = "x".repeat(MAXIMO_DE_CARACTERES);
  afirmar("acepta un mensaje justo en el máximo", validarHistorial([{ rol: "user", texto: justo }]).ok);

  const muchos = Array.from({ length: MAXIMO_DE_MENSAJES + 1 }, (_, i) => ({
    rol: i % 2 === 0 ? "user" : "assistant",
    texto: "m",
  }));
  afirmar("rechaza un historial por encima del máximo de mensajes", !validarHistorial(muchos).ok);
}

// ---------------------------------------------------------------------------
console.log("  2. serializarEvento() / extraerEventos()");
// ---------------------------------------------------------------------------
{
  const eventos: EventoDelAsistente[] = [
    { tipo: "herramienta", nombre: "valor_del_proyecto" },
    { tipo: "texto", delta: "Llevamos " },
    { tipo: "texto", delta: "$1,059,432,959.95\ncobrados." },
    { tipo: "fin", herramientasUsadas: ["valor_del_proyecto"] },
  ];
  const cable = eventos.map(serializarEvento).join("");

  const entero = extraerEventos(cable);
  afirmar("un cable completo devuelve todos los eventos y resto vacío", entero.eventos.length === 4 && entero.resto === "");
  afirmar(
    "un salto de línea dentro del texto sobrevive (va escapado en JSON)",
    entero.eventos[2].tipo === "texto" && entero.eventos[2].delta.includes("\n"),
  );

  // El cuerpo llega partido en fragmentos arbitrarios: se reconstruye igual.
  const corte = Math.floor(cable.length / 3);
  const a = extraerEventos(cable.slice(0, corte));
  const b = extraerEventos(a.resto + cable.slice(corte, corte * 2));
  const c = extraerEventos(b.resto + cable.slice(corte * 2));
  const total = a.eventos.length + b.eventos.length + c.eventos.length;
  afirmar("partido en tres fragmentos reconstruye los mismos cuatro eventos", total === 4 && c.resto === "", `total=${total} resto=${JSON.stringify(c.resto)}`);

  const roto = extraerEventos("{esto no es json}\n");
  afirmar("una línea que no parsea se vuelve evento de error, no excepción", roto.eventos.length === 1 && roto.eventos[0].tipo === "error");

  const desconocido = extraerEventos(`${JSON.stringify({ tipo: "otro" })}\n`);
  afirmar("un tipo desconocido se vuelve evento de error", desconocido.eventos[0].tipo === "error");

  const finMalo = extraerEventos(`${JSON.stringify({ tipo: "fin", herramientasUsadas: [1] })}\n`);
  afirmar("un 'fin' con herramientas que no son texto se rechaza", finMalo.eventos[0].tipo === "error");

  const vacias = extraerEventos("\n\n");
  afirmar("líneas vacías se ignoran", vacias.eventos.length === 0);
}

// ---------------------------------------------------------------------------
console.log("  3. etiquetaDeHerramienta()");
// ---------------------------------------------------------------------------
{
  afirmar("una herramienta conocida tiene etiqueta legible", etiquetaDeHerramienta("inventario_del_proyecto") === "Inventario");
  afirmar("una desconocida cae a su nombre técnico", etiquetaDeHerramienta("otra_cosa") === "otra_cosa");
  afirmar("el catálogo tiene nueve etiquetas (ocho de la Fase 1 + ubicacion_de_unidad)", Object.keys(ETIQUETAS_DE_HERRAMIENTAS).length === 9);
  afirmar("ubicacion_de_unidad tiene etiqueta legible", etiquetaDeHerramienta("ubicacion_de_unidad") === "Ubicación en la fachada");
}

// ---------------------------------------------------------------------------
console.log("  4. ubicacion_de_unidad (task 066 Fase 7) — la parte pura");
// ---------------------------------------------------------------------------
{
  // Geometría SINTÉTICA (cuerpos X/Y): no es de ningún proyecto real.
  const geo: GeometriaFachada = {
    version: 1,
    niveles: [{ nivel: -1 }, { nivel: 1 }, { nivel: 2, etiqueta: "Alto" }],
    cuerpos: [
      { id: "X", nombre: "Torre X" },
      { id: "Y", nombre: "Torre Y" },
    ],
    unidades: {
      "X-201": { cuerpo: "X", nivel: 2, orden: 1, volado: "der", nota: "Penthouse de prueba" },
      "Y-101": { cuerpo: "Y", nivel: 1 },
      "Y-S1": { cuerpo: "Y", nivel: -1 },
    },
    medios: {
      vistas: [
        { id: "v-norte", ruta: "fachada/n.jpg", hacia: "norte", cuerpos: ["X"], pie: "Vista de prueba" },
        { id: "v-nivel1", ruta: "fachada/n1.jpg", nivel: 1 },
        { id: "v-otra-torre", ruta: "fachada/y.jpg", cuerpos: ["Y"], nivel: 2 },
      ],
    },
  };

  const u = ubicacionDeClave(geo, "  x-201 ");
  afirmar(
    "encuentra la unidad con clave en otras mayúsculas y espacios",
    u !== null && u.cuerpo.id === "X" && u.cuerpo.nombre === "Torre X" && u.nivel === 2 && u.nivel_etiqueta === "Alto" && u.orden === 1,
  );
  afirmar("trae hacia dónde vuela la terraza y la nota de plano", u?.terraza_hacia === "der" && u?.nota === "Penthouse de prueba");
  afirmar(
    "solo las vistas que cubren su cuerpo y nivel, con su orientación",
    u !== null && u.vistas.length === 1 && u.vistas[0]!.id === "v-norte" && u.vistas[0]!.hacia === "norte",
  );
  afirmar("cita la fuente: geometría de fachada del proyecto", u?.fuente === FUENTE_UBICACION && FUENTE_UBICACION === "geometría de fachada del proyecto");

  const y = ubicacionDeClave(geo, "Y-101");
  afirmar("una vista sin cuerpos pero con nivel cubre a la del nivel", y !== null && y.vistas.map((v) => v.id).join() === "v-nivel1");
  afirmar("un nivel negativo se etiqueta S1", ubicacionDeClave(geo, "Y-S1")?.nivel_etiqueta === "S1");
  afirmar("una clave sin lugar da null (no inventa)", ubicacionDeClave(geo, "NO-EXISTE") === null);

  // La llave sale de la geometría, no del texto de quien pregunta.
  afirmar("la clave devuelta es la de la geometría, no la que se escribió", u?.clave === "X-201" && ubicacionDeClave(geo, "4850000") === null);

  // Sin cifras: el resultado no trae ningún campo de dinero.
  const campos = Object.keys(u ?? {}).join(",");
  afirmar("la respuesta no trae precio, estatus ni cobranza", !/precio|estatus|cobrado|por_cobrar|monto|pct/.test(campos), campos);
}

console.log(fallas === 0 ? "\n  Todo en verde.\n" : `\n  ${fallas} falla(s).\n`);
process.exit(fallas === 0 ? 0 : 1);
