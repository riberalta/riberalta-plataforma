import {
  CAPAS,
  ariaDeUnidad,
  aNumero,
  claseDeEstatus,
  estiloDeUnidad,
  type UnidadPintable,
} from "./fachada/capas.ts";
import { formatoPorcentajeTruncado, formatoMetros, formatoMoneda, formatoPorcentaje, GUION } from "./formato.ts";
import { arbolesDe, callesDe, sueloDe } from "./fachada/contexto-3d.ts";
import { resumenDeUnidad } from "./fachada/resumen-unidad.ts";
import { lugarDeUnidad, validarGeometria, type GeometriaFachada } from "./fachada/geometria.ts";
import {
  alturasDeNiveles,
  anchoAproximado,
  anchosPorM2,
  distribuirPorCuerpoYNivel,
  escenaDe,
  etiquetaDeNivel,
  medirEnM2,
  type UnidadUbicable,
} from "./fachada/vista.ts";

/**
 * Pruebas de la vista de la fachada (distribución, anchos, capas) — task 066, Fase 5.
 *
 *   npm run pruebas:fachada-vista
 *
 * Sin base y sin red. Fixtures SINTÉTICOS (cuerpos X/Y, claves X1, Y2…, m² inventados).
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
const cerca = (a: number, b: number) => Math.abs(a - b) < 1e-9;

const GEO: GeometriaFachada = {
  version: 1,
  niveles: [{ nivel: 1 }, { nivel: 2 }, { nivel: 3, etiqueta: "Ático" }],
  cuerpos: [
    { id: "X", nombre: "Cuerpo X", ancla: "izq", planta: { x: 10, z: 20, frente: 20, fondo: 10, giro: 90 } },
    { id: "Y", nombre: "Cuerpo Y", ancla: "der" },
  ],
  unidades: {
    X1: { cuerpo: "X", nivel: 1, orden: 0 },
    X2: { cuerpo: "X", nivel: 1, orden: 1, volado: "der" },
    X3: { cuerpo: "X", nivel: 2 },
    Y1: { cuerpo: "Y", nivel: 3 },
    Y2: { cuerpo: "Y", nivel: 2, volado: "izq" },
    "X 9": { cuerpo: "X", nivel: 3 },
  },
};

type U = UnidadUbicable & UnidadPintable & { id: string };
function unidad(clave: string | null, int: string | null, ext: string | null, estatus = "vendida", pct: string | null = null, geo = GEO): U {
  return {
    id: `id-${clave}`,
    clave,
    etiqueta: clave,
    estatus,
    pctCobrado: pct,
    m2Interior: int,
    m2Exterior: ext,
    lugar: clave === null ? null : lugarDeUnidad(geo, clave),
  };
}
const UNIDADES: U[] = [
  unidad("X1", "40", null),
  unidad("X2", "60", "10"),
  unidad("X3", "50", null, "apartada"),
  unidad("Y1", "100", null, "disponible"),
  unidad("Y2", "50", "20", "aportada"),
  unidad("x  9", "30", null), // la base trae otra capitalización: debe emparejar
  unidad("ZZ", "10", null), // sin lugar
  unidad(null, "10", null), // sin clave
];

console.log("\n== la geometría de prueba es válida ==");
afirmar("validarGeometria acepta el fixture", validarGeometria(GEO).ok);

console.log("\n== distribuir por cuerpo y nivel ==");
const dist = distribuirPorCuerpoYNivel(GEO, UNIDADES);
afirmar("un grupo por cuerpo, en el orden de la geometría", dist.map((c) => c.cuerpo.id).join() === "X,Y");
afirmar("niveles de arriba abajo", dist[0]!.filas.map((f) => f.nivel).join() === "3,2,1");
afirmar("X1 y X2 en X nivel 1, por orden", dist[0]!.filas[2]!.unidades.map((u) => u.clave).join() === "X1,X2");
afirmar("X3 en X nivel 2", dist[0]!.filas[1]!.unidades.map((u) => u.clave).join() === "X3");
afirmar("la clave con otra capitalización se empareja (x  9 → nivel 3)", dist[0]!.filas[0]!.unidades.map((u) => u.clave).join() === "x  9");
afirmar("Y2 en Y nivel 2, Y1 en nivel 3", dist[1]!.filas[1]!.unidades[0]!.clave === "Y2" && dist[1]!.filas[0]!.unidades[0]!.clave === "Y1");
const total = dist.flatMap((c) => c.filas).flatMap((f) => f.unidades).length;
afirmar("sin lugar y sin clave no se dibujan (6 de 8)", total === 6);
afirmar("etiqueta de nivel: la de la geometría o N#", etiquetaDeNivel(GEO, 3) === "Ático" && etiquetaDeNivel(GEO, 1) === "N1");
afirmar("etiqueta de sótano: S#", etiquetaDeNivel(GEO, -2) === "S2");

const repetida = distribuirPorCuerpoYNivel(GEO, [unidad("X1", "40", null), unidad("x1", "40", null)]);
afirmar("dos claves que chocan al normalizar: se dibuja una sola", repetida[0]!.filas.flatMap((f) => f.unidades).length === 1);

const orden = distribuirPorCuerpoYNivel(GEO, [unidad("X2", "60", null), unidad("X1", "40", null)]);
afirmar("`orden` manda sobre el orden de llegada", orden[0]!.filas[2]!.unidades.map((u) => u.clave).join() === "X1,X2");

const escalonada: GeometriaFachada = {
  version: 1,
  niveles: [{ nivel: -1 }, { nivel: 1 }, { nivel: 2 }],
  cuerpos: [
    { id: "A", nombre: "A", niveles: [-1, 1] },
    { id: "B", nombre: "B", niveles: [1, 2] },
  ],
  unidades: { A1: { cuerpo: "A", nivel: -1 }, B1: { cuerpo: "B", nivel: 2 } },
};
const esc = distribuirPorCuerpoYNivel(escalonada, [unidad("A1", "10", null, "vendida", null, escalonada), unidad("B1", "10", null, "vendida", null, escalonada)]);
afirmar("un cuerpo escalonado solo tiene sus niveles", esc[0]!.filas.map((f) => f.nivel).join() === "1,-1" && esc[1]!.filas.map((f) => f.nivel).join() === "2,1");
afirmar("el nivel bajo banqueta se llama S1", esc[0]!.filas[1]!.etiqueta === "S1");

console.log("\n== ancho por m² ==");
const medido = medirEnM2(dist);
const fila1 = medido[0]!.filas.find((f) => f.nivel === 1)!;
afirmar("el ancho es proporcional a los m² interiores (40 : 60)", cerca(fila1.celdas[0]!.w * 60, fila1.celdas[1]!.w * 40));
afirmar("las celdas de una fila son contiguas", cerca(fila1.celdas[0]!.x + fila1.celdas[0]!.w, fila1.celdas[1]!.x));
afirmar("el volado a la derecha arranca donde termina la unidad", cerca(fila1.celdas[1]!.vx, fila1.celdas[1]!.x + fila1.celdas[1]!.w) && cerca(fila1.celdas[1]!.vw, 10));
afirmar("sin volado: ancho de volado 0", fila1.celdas[0]!.vw === 0);
afirmar("ancla izq: la fila más angosta pega a la izquierda", cerca(medido[0]!.filas.find((f) => f.nivel === 2)!.celdas[0]!.x, 0));
const filaY2 = medido[1]!.filas.find((f) => f.nivel === 2)!;
afirmar("volado a la izquierda: queda pegado a su unidad", cerca(filaY2.celdas[0]!.vx + filaY2.celdas[0]!.vw, filaY2.celdas[0]!.x));
const soloY2 = medirEnM2(distribuirPorCuerpoYNivel(GEO, [unidad("Y2", "50", "20")]))[1]!;
const cY2 = soloY2.filas.find((f) => f.nivel === 2)!.celdas[0]!;
afirmar("un volado que sobresale a la izquierda desplaza el cuerpo: lo más a la izquierda es 0", cerca(cY2.vx, 0) && cerca(cY2.x, 20) && cerca(soloY2.ancho, 70));
afirmar("ancla der: la fila más angosta pega a la derecha del cuerpo", cerca(filaY2.celdas[0]!.x + filaY2.celdas[0]!.w, medido[1]!.ancho));

const px = anchosPorM2(dist, 300);
afirmar("el cuerpo más ancho ocupa exactamente el ancho dado", cerca(Math.max(...px.cuerpos.map((c) => c.ancho)), 300));
afirmar("una sola escala para todos los cuerpos", cerca(px.cuerpos[0]!.ancho / medido[0]!.ancho, px.cuerpos[1]!.ancho / medido[1]!.ancho));
afirmar("ninguna celda se sale del cuerpo", px.cuerpos.every((c) => c.filas.every((f) => f.celdas.every((x) => x.x >= -1e-9 && x.x + x.w <= c.ancho + 1e-9 && x.vx >= -1e-9 && x.vx + x.vw <= c.ancho + 1e-9))));

const sinM2 = anchosPorM2(distribuirPorCuerpoYNivel(GEO, [unidad("X1", null, null), unidad("X2", "0", "abc")]), 100);
const cs = sinM2.cuerpos[0]!.filas.find((f) => f.nivel === 1)!.celdas;
afirmar("sin m² (null, 0, basura): ancho igual para todas y finito", cs.length === 2 && cerca(cs[0]!.w, cs[1]!.w) && Number.isFinite(cs[0]!.w) && cs[0]!.w > 0);
afirmar("sin m² exteriores válidos: no hay volado", cs[1]!.vw === 0);
const nada = anchosPorM2(distribuirPorCuerpoYNivel(GEO, []), 100);
afirmar("sin unidades: cuerpos vacíos, sin NaN", nada.cuerpos.every((c) => c.ancho === 0 && c.filas.every((f) => f.celdas.length === 0)) && Number.isFinite(nada.escala));

afirmar("una unidad sin m² queda marcada como ancho aproximado", cs[0]!.aproximada && cs[1]!.aproximada && !fila1.celdas[0]!.aproximada);
afirmar("anchoAproximado: null, 0 y basura sí; un valor válido no", anchoAproximado(null) && anchoAproximado("0") && anchoAproximado("x") && !anchoAproximado("40"));

console.log("\n== porcentaje truncado ==");
const t = (n: number | null) => formatoPorcentajeTruncado(n);
afirmar("99.6 se muestra 99 % (nunca 100 %)", t(99.6) === "99 %");
afirmar("99.99 se muestra 99 %", t(99.99) === "99 %");
afirmar("100 se muestra 100 % y 0 se muestra 0 %", t(100) === "100 %" && t(0) === "0 %");
afirmar("130.25 (sobrepago) se muestra 130 %", t(130.25) === "130 %");
afirmar("null es guion, no 0 %", t(null) === "—");
afirmar("negativo trunca hacia cero: -0.5 es 0 % y -1.7 es -1 %", t(-0.5) === "0 %" && t(-1.7) === "-1 %");

console.log("\n== capas ==");
afirmar("dos capas: estatus y cobranza", CAPAS.map((c) => c.id).join() === "estatus,cobranza");
const clasesEstatus = new Set(["vendida", "apartada", "disponible", "aportada", "escriturada", "finiquitada", "cancelada"].map((e) => estiloDeUnidad("estatus", unidad("X1", "1", null, e)).clase));
afirmar("la leyenda de estatus dice exactamente las clases que se pintan", CAPAS[0]!.leyenda.map((l) => l.clase).sort().join() === [...clasesEstatus].sort().join());
const clasesCobranza = new Set([unidad("X1", "1", null, "vendida", "10"), unidad("X1", "1", null, "aportada"), unidad("X1", "1", null, "vendida")].map((u) => estiloDeUnidad("cobranza", u).clase));
afirmar("la leyenda de cobranza dice exactamente las clases que se pintan", CAPAS[1]!.leyenda.map((l) => l.clase).sort().join() === [...clasesCobranza].sort().join());
afirmar("vendida/escriturada/finiquitada comparten clase", ["vendida", "escriturada", "finiquitada"].every((e) => claseDeEstatus(e) === "vendida"));
afirmar("cancelada y desconocido se ven como disponible", claseDeEstatus("cancelada") === "disponible" && claseDeEstatus("xx") === "disponible" && claseDeEstatus(null) === "disponible");
afirmar("capa estatus: apartada", estiloDeUnidad("estatus", unidad("X1", "1", null, "apartada")).clase === "apartada");
afirmar("capa estatus: la palabra es el estatus real (escriturada)", estiloDeUnidad("estatus", unidad("X1", "1", null, "escriturada")).palabra === "escriturada");
const cob = estiloDeUnidad("cobranza", unidad("X1", "1", null, "vendida", "45.5"));
afirmar("cobranza con precio: clase cobro, pct tal cual y avance 0.455", cob.clase === "cobro" && cob.pct === 45.5 && cerca(cob.avance!, 0.455));
afirmar("cobranza 0 %: sigue siendo cobro (0 no es 'sin precio')", estiloDeUnidad("cobranza", unidad("X1", "1", null, "vendida", "0")).clase === "cobro");
afirmar("cobranza con sobrepago: el relleno se acota a 1 y el pct no se toca", (() => { const e = estiloDeUnidad("cobranza", unidad("X1", "1", null, "vendida", "130.25")); return e.avance === 1 && e.pct === 130.25; })());
afirmar("cobranza sin precio y aportada: permuta", estiloDeUnidad("cobranza", unidad("X1", "1", null, "aportada", null)).clase === "permuta");
afirmar("cobranza: aportada sin nada por cobrar ni cobrado (pct 0) es permuta, no un 0 % cobrado", estiloDeUnidad("cobranza", unidad("X1", "1", null, "aportada", "0")).clase === "permuta");
afirmar("cobranza: aportada con plan (por cobrar > 0) muestra su avance", (() => { const e = estiloDeUnidad("cobranza", { ...unidad("X1", "1", null, "aportada", "0"), porCobrar: "56000000" }); return e.clase === "cobro" && e.pct === 0 && e.avance === 0; })());
afirmar("cobranza: aportada con algo cobrado muestra su avance", estiloDeUnidad("cobranza", unidad("X1", "1", null, "aportada", "25")).clase === "cobro");
afirmar("cobranza sin precio: sin precio (no cero)", (() => { const e = estiloDeUnidad("cobranza", unidad("X1", "1", null, "vendida", null)); return e.clase === "sincontrato" && e.pct === null && e.avance === null; })());
afirmar("aNumero: vacío y basura son null, no 0", aNumero("") === null && aNumero("x") === null && aNumero(null) === null && aNumero("0") === 0);
const fmt = (p: number) => `${p} %`;
afirmar("aria: clave y estatus sin depender del color", ariaDeUnidad("estatus", unidad("X1", "1", null, "apartada"), fmt) === "Unidad X1, apartada");
afirmar("aria en cobranza: lleva el %", ariaDeUnidad("cobranza", unidad("X1", "1", null, "vendida", "45.5"), fmt) === "Unidad X1, vendida, 45.5 % cobrado");
afirmar("aria en cobranza sin precio: lo dice con palabras", ariaDeUnidad("cobranza", unidad("X1", "1", null, "vendida", null), fmt).endsWith("sin precio"));

console.log("\n== escena 3D ==");
const alt = alturasDeNiveles({ ...GEO, altura_nivel: 3 });
afirmar("alturas: N1 en 0, N2 en 3, N3 en 6", alt.get(1)!.base === 0 && alt.get(2)!.base === 3 && alt.get(3)!.base === 6);
const alt2 = alturasDeNiveles({ ...escalonada, niveles: [{ nivel: -2, altura: 2.5 }, { nivel: -1, altura: 2.5 }, { nivel: 1, altura: 3 }, { nivel: 2, npt: 4 }] });
afirmar("alturas bajo banqueta: S1 termina en 0 y S2 debajo", cerca(alt2.get(-1)!.base, -2.5) && cerca(alt2.get(-2)!.base, -5) && alt2.get(2)!.base === 4);
const cuerposEsc = escenaDe(GEO, dist);
const cX = cuerposEsc.find((c) => c.id === "X")!;
afirmar("con planta: el cuerpo usa su origen y giro", cX.origen[0] === 10 && cX.origen[1] === 20 && cX.giro === 90);
const caX1 = cX.cajas.find((c) => c.clave === "X1")!;
afirmar("ancho en metros = m² ÷ fondo (40 / 10 = 4)", cerca(caX1.x[1] - caX1.x[0], 4) && caX1.z[1] - caX1.z[0] === 10);
afirmar("la altura de la caja es la del nivel", caX1.y[0] === 0 && caX1.y[1] === 3);
const cY = cuerposEsc.find((c) => c.id === "Y")!;
afirmar("sin planta: el cuerpo se forma en fila, sin encimarse con el anterior", cY.origen[0] > 0);
const conCaja: GeometriaFachada = { ...GEO, unidades: { ...GEO.unidades, X1: { cuerpo: "X", nivel: 1, caja: { x: [0, 5], z: [0, 6] } } } };
const e2 = escenaDe(conCaja, distribuirPorCuerpoYNivel(conCaja, UNIDADES.map((u) => ({ ...u, lugar: u.clave ? lugarDeUnidad(conCaja, u.clave) : null }))));
const plano = e2.find((c) => c.id === "X:plano");
afirmar("una unidad con `caja` usa sus coordenadas del plano y origen 0", !!plano && plano.cajas[0]!.clave === "X1" && plano.origen[0] === 0 && plano.cajas[0]!.x[1] === 5);

console.log("\n== contexto 3D y tarjeta ==");
const hil = arbolesDe({ arbolado: { hilera: { z: 5, x0: 0, x1: 20, cada: 10 } } });
afirmar("hilera: 3 árboles (x 0, 10, 20), z alterna 5 / 8", hil.length === 3 && hil[0]!.z === 5 && hil[1]!.z === 8 && hil[2]!.z === 5 && hil[2]!.x === 20);
afirmar("hilera: alto 7+(i%3), radio 2.6+(i%2)*0.5", hil[0]!.alto === 7 && hil[1]!.alto === 8 && hil[2]!.alto === 9 && cerca(hil[0]!.radio, 2.6) && cerca(hil[1]!.radio, 3.1));
afirmar("hilera con `cada` 0 o negativo no cuelga ni dibuja", arbolesDe({ arbolado: { hilera: { z: 0, x0: 0, x1: 10, cada: 0 } } }).length === 0 && arbolesDe({ arbolado: { hilera: { z: 0, x0: 0, x1: 10, cada: -1 } } }).length === 0);
afirmar("puntos sueltos se suman a la hilera", arbolesDe({ arbolado: { puntos: [[1, 2], [3, 4]], hilera: { z: 0, x0: 0, x1: 0, cada: 1 } } }).length === 3);
afirmar("sin contexto: sin árboles ni calles", arbolesDe(undefined).length === 0 && callesDe(undefined).length === 0);
afirmar("hilera con x0 > x1: 0 árboles", arbolesDe({ arbolado: { hilera: { z: 0, x0: 10, x1: 0, cada: 1 } } }).length === 0);
afirmar("tope global: `cada` diminuto no pasa de 400, ni sumando puntos", (() => {
  const solo = arbolesDe({ arbolado: { hilera: { z: 0, x0: 0, x1: 1e6, cada: 0.001 } } });
  const mas = arbolesDe({ arbolado: { hilera: { z: 0, x0: 0, x1: 1e6, cada: 0.001 }, puntos: [[1, 1], [2, 2]] } });
  return solo.length === 400 && mas.length === 400;
})());
afirmar("predio con puntos no finitos: se descartan y cae al suelo neutro", sueloDe({ predio: [[0, 0], [Number.NaN, 1], [8, Number.POSITIVE_INFINITY], [8, 6]] }, { x0: 0, x1: 10, z0: 5, z1: 15 }).length === 4);
afirmar("calle con `en` inválido se descarta", callesDe({ calles: [{ nombre: "A", en: [Number.NaN, 1] }, { nombre: "B", en: [1] as unknown as [number, number] }, { nombre: "C", en: [1, 2] }] }).length === 1);
const lim = { x0: 0, x1: 10, z0: 5, z1: 15 };
const sinPredio = sueloDe({}, lim);
afirmar("sin predio: rectángulo con 2 m de margen", sinPredio.length === 4 && sinPredio[0]![0] === -2 && sinPredio[0]![1] === 3 && sinPredio[2]![0] === 12 && sinPredio[2]![1] === 17);
afirmar("con predio: se usa el predio tal cual", sueloDe({ predio: [[0, 0], [8, 0], [8, 6]] }, lim).length === 3);
afirmar("predio de menos de 3 puntos: cae al suelo neutro", sueloDe({ predio: [[0, 0], [8, 0]] }, lim).length === 4);
afirmar("sin predio ni límites: vacío", sueloDe(undefined, null).length === 0);
const calles = callesDe({ calles: [{ nombre: "Calle Uno", en: [3, 4], rumbo: 90 }, { nombre: "Calle Dos", en: [1, 2] }, { nombre: " ", en: [0, 0] }] });
afirmar("calles: posición, rumbo y 0 por omisión; sin nombre se descarta", calles.length === 2 && calles[0]!.x === 3 && calles[0]!.z === 4 && calles[0]!.rumbo === 90 && calles[1]!.rumbo === 0);

const ficha = { clave: "X1", etiqueta: "X-1", estatus: "vendida", precioLista: "1000000", porCobrar: "250000", pctCobrado: "75", m2Interior: "80", m2Exterior: null };
const res = resumenDeUnidad(ficha, "Cuerpo X · N1");
const fila = (e: string) => res.filas.find((f) => f.etiqueta.startsWith(e))?.valor;
afirmar("tarjeta: título y subtítulo con ubicación y estatus", res.titulo === "X-1" && res.subtitulo.startsWith("Cuerpo X · N1 · "));
afirmar("tarjeta: cada cifra sale de lib/formato tal cual", fila("Interior") === formatoMetros(80) && fila("Precio") === formatoMoneda(1000000) && fila("% cobrado") === formatoPorcentaje(75));
afirmar("tarjeta: null sale como guion, no como cero", fila("Exterior") === GUION);
afirmar("tarjeta: no trae cliente y termina con la invitación", !JSON.stringify(res).includes("cliente") && res.pie === "Clic para abrir la ficha");
const conCliente = resumenDeUnidad({ ...ficha, cliente: "Persona Prueba" } as typeof ficha, "Cuerpo X · N1");
afirmar("tarjeta: el cliente no aparece en ningún campo", !JSON.stringify(conCliente).includes("Persona Prueba"));
const sinDatos = resumenDeUnidad({ ...ficha, estatus: null, precioLista: null, porCobrar: null, pctCobrado: null, etiqueta: null }, "");
afirmar("tarjeta sin datos: título por clave, 'Sin estatus' y guiones", sinDatos.titulo === "X1" && sinDatos.subtitulo === "Sin estatus" && sinDatos.filas.filter((f) => f.valor === GUION).length >= 3);

console.log(fallas === 0 ? "\nTodas las pruebas pasaron." : `\n${fallas} prueba(s) fallaron.`);
if (fallas > 0) process.exit(1);
