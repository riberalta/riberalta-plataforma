/**
 * Pruebas del filtro, la búsqueda y el orden del inventario.
 *
 *   node --experimental-strip-types lib/pruebas-inventario.ts
 *
 * `lib/inventario.ts` es lógica pura y **la comparten dos rutas**: la página de
 * inventario y el route handler que exporta el CSV. Que las dos llamen a las
 * mismas funciones es lo que hace cierta la promesa de que el archivo trae lo
 * que la pantalla mostró, así que un cambio ahí puede desincronizarlas sin que
 * nada reviente. De ahí estas pruebas.
 *
 * La primera cubre el bug que encontró el code review del task 005: los nulos
 * se iban al frente al invertir la columna, porque el centinela que los
 * empujaba al final se multiplicaba por el signo de la dirección. En una tabla
 * de dinero eso pone las unidades sin dato encabezando el listado.
 */
import {
  aplicarFiltros,
  escrituraBloqueada,
  escribirFiltros,
  FILTROS_INICIALES,
  hayFiltrosActivos,
  leerFiltros,
  SIN_CANAL,
  type FiltrosInventario,
} from "./inventario.ts";
import { etiquetaEstatus, varianteEstatus } from "./etiquetas.ts";
import type { UnidadDeVenta } from "./queries/lectura.ts";

const fallas: string[] = [];

function check(descripcion: string, obtenido: unknown, esperado: unknown) {
  if (obtenido !== esperado) {
    fallas.push(`${descripcion}\n    esperado: ${esperado}\n    obtenido: ${obtenido}`);
  }
}

/** Una unidad con lo mínimo, para poder variar solo lo que cada prueba mira. */
function unidad(parcial: Partial<UnidadDeVenta> & { etiqueta: string }): UnidadDeVenta {
  return {
    unidad_venta_id: parcial.etiqueta,
    proyecto_id: "proyecto",
    estatus: "disponible",
    canal: null,
    fecha_venta: null,
    fecha_escritura: null,
    cliente: null,
    precio_lista: 100,
    m2_total: 10,
    precio_m2: 10,
    unidades_fisicas: 1,
    cobrado: 0,
    por_cobrar: 0,
    ...parcial,
  };
}

function con(cambios: Partial<FiltrosInventario>): FiltrosInventario {
  return { ...FILTROS_INICIALES, ...cambios };
}

function etiquetas(unidades: readonly UnidadDeVenta[]): string {
  return unidades.map((u) => u.etiqueta).join(",");
}

// -- Orden: los nulos van al final en las dos direcciones ---------------------
// Es el bug del code review. Un null es "no hay dato", y no hay dato no es ni
// el mayor ni el menor: no puede viajar con el orden.
const conNulo = [
  unidad({ etiqueta: "A", por_cobrar: 100 }),
  unidad({ etiqueta: "B", por_cobrar: null }),
  unidad({ etiqueta: "C", por_cobrar: 50 }),
];

check(
  "ascendente: menor, mayor, y el nulo al final",
  etiquetas(aplicarFiltros(conNulo, con({ orden: "por_cobrar", direccion: "asc" }))),
  "C,A,B",
);
check(
  "descendente: mayor, menor, y el nulo SIGUE al final",
  etiquetas(aplicarFiltros(conNulo, con({ orden: "por_cobrar", direccion: "desc" }))),
  "A,C,B",
);

// Varios nulos se ordenan entre sí por etiqueta, no en un orden arbitrario que
// cambie entre renders.
const variosNulos = [
  unidad({ etiqueta: "Z", precio_m2: null }),
  unidad({ etiqueta: "M", precio_m2: null }),
  unidad({ etiqueta: "A", precio_m2: 5 }),
];
check(
  "los nulos entre sí van por etiqueta",
  etiquetas(aplicarFiltros(variosNulos, con({ orden: "precio_m2", direccion: "desc" }))),
  "A,M,Z",
);

// -- Orden: desempate estable --------------------------------------------------
const mismoEstatus = [
  unidad({ etiqueta: "PB-10", estatus: "vendida" }),
  unidad({ etiqueta: "PB-02", estatus: "vendida" }),
];
check(
  "columnas con valores repetidos desempatan por etiqueta",
  etiquetas(aplicarFiltros(mismoEstatus, con({ orden: "estatus" }))),
  "PB-02,PB-10",
);

// `numeric: true`: sin él, "PB-10" ordena antes que "PB-2".
check(
  "la etiqueta ordena por número, no por texto",
  etiquetas(
    aplicarFiltros(
      [unidad({ etiqueta: "PB-10" }), unidad({ etiqueta: "PB-2" })],
      con({}),
    ),
  ),
  "PB-2,PB-10",
);

// -- El arreglo de entrada no se muta -----------------------------------------
// La banda de totales y la tabla leen la misma consulta; ordenar en su lugar
// reordenaría lo que ve el otro.
const original = [unidad({ etiqueta: "B" }), unidad({ etiqueta: "A" })];
aplicarFiltros(original, con({ orden: "etiqueta", direccion: "desc" }));
check("aplicarFiltros no muta su entrada", etiquetas(original), "B,A");

// -- Búsqueda ------------------------------------------------------------------
const compradores = [
  unidad({ etiqueta: "PB-08", cliente: "Cristina Álvarez Mendez" }),
  unidad({ etiqueta: "PH-01", cliente: null }),
];

check(
  "buscar sin acentos encuentra al cliente con acento",
  etiquetas(aplicarFiltros(compradores, con({ busqueda: "alvarez" }))),
  "PB-08",
);
check(
  "la búsqueda no distingue mayúsculas",
  etiquetas(aplicarFiltros(compradores, con({ busqueda: "CRISTINA" }))),
  "PB-08",
);
check(
  "también busca por etiqueta",
  etiquetas(aplicarFiltros(compradores, con({ busqueda: "ph-01" }))),
  "PH-01",
);
check(
  "una unidad sin cliente no revienta la búsqueda",
  aplicarFiltros(compradores, con({ busqueda: "zzz" })).length,
  0,
);
check(
  "búsqueda vacía devuelve todo",
  aplicarFiltros(compradores, con({ busqueda: "" })).length,
  2,
);

// -- Filtros -------------------------------------------------------------------
const canales = [
  unidad({ etiqueta: "A", canal: "propia" }),
  unidad({ etiqueta: "B", canal: "broker" }),
  unidad({ etiqueta: "C", canal: null }),
];

check("filtro por canal", etiquetas(aplicarFiltros(canales, con({ canal: "propia" }))), "A");
check(
  "filtro de las que no traen canal",
  etiquetas(aplicarFiltros(canales, con({ canal: SIN_CANAL }))),
  "C",
);
check(
  "filtro por estatus",
  etiquetas(
    aplicarFiltros(
      [unidad({ etiqueta: "A", estatus: "vendida" }), unidad({ etiqueta: "B" })],
      con({ estatus: "vendida" }),
    ),
  ),
  "A",
);

// -- Lectura de la URL ---------------------------------------------------------
// La URL la teclea cualquiera. Un valor que no se reconoce cae al default: la
// tabla completa, nunca una pantalla de error.
check("estatus desconocido cae a null", leerFiltros({ estatus: "<script>" }).estatus, null);
check("canal desconocido cae a null", leerFiltros({ canal: "directo" }).canal, null);
check(
  "columna de orden desconocida cae al default",
  leerFiltros({ orden: "inventada" }).orden,
  FILTROS_INICIALES.orden,
);
check("dirección inválida cae a ascendente", leerFiltros({ dir: "arriba" }).direccion, "asc");
check("la búsqueda se recorta", leerFiltros({ q: "  hola  " }).busqueda, "hola");
check("sin parámetros, los filtros iniciales", leerFiltros({}).estatus, null);

// **Un parámetro repetido toma el primero.** Es el contrato que el route handler
// del CSV tiene que reproducir: `Object.fromEntries` se quedaba con el último y
// hacía que la pantalla y el archivo filtraran por cosas distintas.
check(
  "parámetro repetido: gana el primero",
  leerFiltros({ estatus: ["vendida", "disponible"] }).estatus,
  "vendida",
);

// -- Ida y vuelta de la URL ----------------------------------------------------
// Lo que se escribe se tiene que poder volver a leer, o el enlace compartido y
// el botón de exportar dejarían de coincidir con la pantalla.
const filtrosCompletos = con({
  estatus: "escriturada",
  canal: "broker",
  busqueda: "galvez",
  orden: "por_cobrar",
  direccion: "desc",
});
const deVuelta = leerFiltros(
  Object.fromEntries(new URLSearchParams(escribirFiltros(filtrosCompletos))),
);
check("ida y vuelta: estatus", deVuelta.estatus, filtrosCompletos.estatus);
check("ida y vuelta: canal", deVuelta.canal, filtrosCompletos.canal);
check("ida y vuelta: búsqueda", deVuelta.busqueda, filtrosCompletos.busqueda);
check("ida y vuelta: orden", deVuelta.orden, filtrosCompletos.orden);
check("ida y vuelta: dirección", deVuelta.direccion, filtrosCompletos.direccion);

// Lo que está en su default no ensucia la URL.
check("los filtros iniciales no escriben query string", escribirFiltros(FILTROS_INICIALES), "");

// -- Filtros activos -----------------------------------------------------------
check("sin filtros, nada que limpiar", hayFiltrosActivos(FILTROS_INICIALES), false);
check("con búsqueda sí hay", hayFiltrosActivos(con({ busqueda: "a" })), true);
check(
  "el orden solo no cuenta: no esconde renglones",
  hayFiltrosActivos(con({ orden: "cobrado", direccion: "desc" })),
  false,
);

// -- Escrituración bloqueada (task 044) ---------------------------------------
check("vendida sin fecha: se puede capturar", escrituraBloqueada("vendida", null), false);
check("vendida con fecha: bloqueada", escrituraBloqueada("vendida", "2027-12-15"), true);
check("escriturada sin fecha: bloqueada", escrituraBloqueada("escriturada", null), true);
check("finiquitada sin fecha: bloqueada", escrituraBloqueada("finiquitada", null), true);
check("disponible: se puede capturar", escrituraBloqueada("disponible", null), false);

// -- Aportada (permuta, migración 050 / task 066) -----------------------------
// Una unidad dada en permuta no está a la venta: ni disponible, ni vendida. Si
// alguien la mapea a la cubeta de disponible, el mosaico la ofrece a la venta.
check("aportada: no se pinta como disponible", varianteEstatus("aportada") === varianteEstatus("disponible"), false);
check("aportada: no se pinta como vendida", varianteEstatus("aportada") === varianteEstatus("vendida"), false);
check("aportada: etiqueta legible", etiquetaEstatus("aportada"), "aportada (permuta)");
check("aportada: no bloquea la escrituración por estatus", escrituraBloqueada("aportada", null), false);

const conAportada = [
  unidad({ etiqueta: "D", estatus: "disponible" }),
  unidad({ etiqueta: "P", estatus: "aportada" }),
  unidad({ etiqueta: "V", estatus: "vendida" }),
];
check(
  "filtrar por estatus aportada deja solo las aportadas",
  etiquetas(aplicarFiltros(conAportada, con({ estatus: "aportada" }))),
  "P",
);
check(
  "filtrar por disponible no arrastra a las aportadas",
  etiquetas(aplicarFiltros(conAportada, con({ estatus: "disponible" }))),
  "D",
);
check(
  "el estatus aportada hace ida y vuelta por la URL",
  leerFiltros({ estatus: "aportada" }).estatus,
  "aportada",
);

if (fallas.length) {
  console.log(`\n  ${fallas.length} falla(s):\n`);
  for (const f of fallas) console.log(`  - ${f}\n`);
  process.exit(1);
}
console.log("\n  Todas las pruebas de inventario pasan.\n");
