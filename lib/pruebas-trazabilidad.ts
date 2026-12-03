import {
  COLUMNAS_CSV,
  POR_PAGINA,
  csvDeTrazabilidad,
  enlaceDeVista,
  escribirFiltros,
  esFechaIso,
  hayFiltros,
  leerFiltros,
  leerGastoPedido,
  leerOrigenAbierto,
  leerPagina,
  nombreDelCsv,
  saltoDePagina,
  totalPaginas,
} from "./trazabilidad.ts";

/**
 * Pruebas de los filtros y la paginación de trazabilidad — task 008.
 *
 *   npm run pruebas:trazabilidad
 *
 * ---------------------------------------------------------------------------
 * Qué se está protegiendo aquí
 * ---------------------------------------------------------------------------
 * A diferencia de los filtros del inventario, **estos viajan a la base**. Un
 * valor que no se descarta aquí no produce "cero resultados": produce un error
 * de Postgres que revienta la página. Así que la mitad de este archivo son
 * entradas basura, y esa mitad es la que importa.
 *
 * La otra mitad es el ida y vuelta: lo que `escribirFiltros` produce tiene que
 * volver a leerse igual, porque de eso depende que un renglón se pueda compartir
 * por liga — que es la mitad del valor de auditoría de la página.
 *
 * Sin base y sin navegador.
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

function igual(descripcion: string, esperado: unknown, obtenido: unknown): void {
  if (JSON.stringify(esperado) === JSON.stringify(obtenido)) {
    console.log(`  ✓ ${descripcion}`);
    return;
  }
  fallas += 1;
  console.log(
    `  ✗ ${descripcion}\n      esperado ${JSON.stringify(esperado)}\n      obtenido ${JSON.stringify(obtenido)}`,
  );
}

const PARTIDA = "3f2504e0-4f89-41d3-9a0c-0305e82c3301";

console.log("\nFiltros y paginación de trazabilidad — task 008\n");

// ---------------------------------------------------------------------------
console.log("  Fechas");
// ---------------------------------------------------------------------------

afirmar("una fecha ISO normal", esFechaIso("2018-08-30"));
afirmar("un año bisiesto de verdad", esFechaIso("2024-02-29"));
afirmar(
  "🚨 el 31 de febrero tiene la FORMA correcta y no existe: Postgres lo " +
    "rechaza con 22008, así que aquí tiene que caer",
  !esFechaIso("2026-02-31"),
);
afirmar("el 29 de febrero de un año que no es bisiesto", !esFechaIso("2025-02-29"));
afirmar("mes 13", !esFechaIso("2026-13-01"));
afirmar("formato mexicano, que es el que un humano teclearía", !esFechaIso("30/08/2018"));
afirmar("texto", !esFechaIso("ayer"));
afirmar("vacío", !esFechaIso(""));
afirmar("con hora pegada", !esFechaIso("2018-08-30T00:00:00"));

// ---------------------------------------------------------------------------
console.log("\n  Lo que la URL puede traer, y no puede llegar a la base");
// ---------------------------------------------------------------------------

igual(
  "una partida que no es uuid se descarta: iría a eq(uuid) y daría 22P02",
  null,
  leerFiltros({ partida: "Marketing y Comercialización" }).partidaId,
);
igual(
  "una partida que sí lo es, pasa",
  PARTIDA,
  leerFiltros({ partida: PARTIDA }).partidaId,
);
igual(
  "una fecha inválida se descarta en vez de reventar la consulta",
  null,
  leerFiltros({ desde: "ayer" }).desde,
);
igual(
  "la búsqueda se recorta",
  "publicidad",
  leerFiltros({ q: "  publicidad  " }).busqueda,
);
igual(
  "un arreglo repetido en la URL toma el primero, no revienta",
  PARTIDA,
  leerFiltros({ partida: [PARTIDA, "otra"] }).partidaId,
);
igual(
  "sin parámetros, los filtros iniciales",
  { partidaId: null, desde: null, hasta: null, busqueda: "" },
  leerFiltros({}),
);

// ---------------------------------------------------------------------------
console.log("\n  El rango al revés");
// ---------------------------------------------------------------------------

const alReves = leerFiltros({ desde: "2026-01-01", hasta: "2020-01-01" });
igual(
  "🚨 un rango imposible se descarta ENTERO: media pantalla vacía se lee " +
    "como 'este proyecto no tiene movimientos'",
  { desde: null, hasta: null },
  { desde: alReves.desde, hasta: alReves.hasta },
);

const rangoBueno = leerFiltros({ desde: "2018-01-01", hasta: "2018-12-31" });
igual(
  "un rango normal sobrevive completo",
  { desde: "2018-01-01", hasta: "2018-12-31" },
  { desde: rangoBueno.desde, hasta: rangoBueno.hasta },
);
igual(
  "el mismo día en los dos extremos es un rango válido, no uno al revés",
  { desde: "2018-08-30", hasta: "2018-08-30" },
  (({ desde, hasta }) => ({ desde, hasta }))(
    leerFiltros({ desde: "2018-08-30", hasta: "2018-08-30" }),
  ),
);
igual(
  "si solo una de las dos es válida, la otra no arrastra a la buena",
  { desde: "2018-01-01", hasta: null },
  (({ desde, hasta }) => ({ desde, hasta }))(
    leerFiltros({ desde: "2018-01-01", hasta: "no-es-fecha" }),
  ),
);

// ---------------------------------------------------------------------------
console.log("\n  Ida y vuelta por la URL");
// ---------------------------------------------------------------------------

const CONFILTROS = leerFiltros({
  partida: PARTIDA,
  desde: "2018-01-01",
  hasta: "2018-12-31",
  q: "publicidad",
});

igual(
  "lo que se escribe se vuelve a leer igual: de esto depende compartir un " +
    "renglón por liga",
  CONFILTROS,
  leerFiltros(
    Object.fromEntries(new URLSearchParams(escribirFiltros(CONFILTROS))),
  ),
);
igual(
  "los filtros vacíos no ensucian la URL",
  "",
  escribirFiltros(leerFiltros({})),
);
afirmar("hayFiltros() los ve", hayFiltros(CONFILTROS));
afirmar("y no ve los que no hay", !hayFiltros(leerFiltros({})));

// ⚠️ Uno por término. Con los cuatro puestos basta que uno funcione para que el
// `||` sea verdadero, así que quitar `busqueda` no tumbaba nada — y si se cayera,
// buscar "notario" sin resultados diría "este proyecto no tiene gastos
// cargados" (el vacío equivocado) y además desaparecería el enlace "Limpiar",
// dejando a la contadora sin salida obvia del filtro.
afirmar("ve la partida sola", hayFiltros(leerFiltros({ partida: PARTIDA })));
afirmar("ve `desde` sola", hayFiltros(leerFiltros({ desde: "2018-01-01" })));
afirmar("ve `hasta` sola", hayFiltros(leerFiltros({ hasta: "2018-12-31" })));
afirmar("ve la búsqueda sola", hayFiltros(leerFiltros({ q: "notario" })));
afirmar(
  "la página no cuenta como filtro: no esconde renglones",
  !hayFiltros(leerFiltros({ pagina: "3" })),
);

// ---------------------------------------------------------------------------
console.log("\n  Paginación");
// ---------------------------------------------------------------------------

igual("sin parámetro, la primera", 1, leerPagina({}));
igual("una página normal", 3, leerPagina({ pagina: "3" }));
igual("texto cae a la primera", 1, leerPagina({ pagina: "abc" }));
igual(
  "🚨 la página 0 cae a la 1: pasaría a un offset NEGATIVO y Postgres lanza",
  1,
  leerPagina({ pagina: "0" }),
);
igual("una negativa también", 1, leerPagina({ pagina: "-4" }));
igual("un decimal no se redondea, se descarta", 1, leerPagina({ pagina: "2.5" }));

igual("455 movimientos son 10 páginas de 50", 10, totalPaginas(455));
igual("500 son exactamente 10, no 11", 10, totalPaginas(500));
igual("501 son 11", 11, totalPaginas(501));
igual(
  "cero movimientos es UNA página, la vacía: cero páginas no se puede pintar",
  1,
  totalPaginas(0),
);

igual("la primera página no salta nada", 0, saltoDePagina(1, 455));
igual("la segunda salta 50", POR_PAGINA, saltoDePagina(2, 455));
igual("la última de 455 salta 450", 450, saltoDePagina(10, 455));
igual(
  "🚨 quien pega ?pagina=999 aterriza en la última CON renglones, no en una " +
    "vacía que se leería como 'no hay movimientos'",
  450,
  saltoDePagina(999, 455),
);
igual("sin movimientos, no hay nada que saltar", 0, saltoDePagina(999, 0));

// ---------------------------------------------------------------------------
console.log("\n  Las ligas de la pantalla");
// ---------------------------------------------------------------------------

igual(
  "sin filtros ni página, la liga es la ruta pelada: no ensucia lo que se comparte",
  "",
  enlaceDeVista(leerFiltros({})),
);
igual(
  "la página 1 no se escribe, que es su default",
  "",
  enlaceDeVista(leerFiltros({}), { pagina: 1 }),
);
igual(
  "la página 2 sí",
  "?pagina=2",
  enlaceDeVista(leerFiltros({}), { pagina: 2 }),
);

// 🚨 Con los CUATRO filtros y no con dos. Antes eran `partida` y `q`, así que
// `enlaceDeVista` podía tirar `desde`/`hasta` y la batería quedaba verde — y eso
// significa: filtras por rango, das "Siguiente", y aterrizas en los 455. Lo
// encontró el análisis de mutación del code review.
const CONPARTIDA = CONFILTROS;

// ⚠️ Se comparan los VALORES y no `.has(clave)`, que era la versión anterior:
// una liga que escribiera `partida=` (vacía) pasaba esas dos aserciones —las
// que este archivo pone al frente como su defensa— sin arrastrar nada.
igual(
  "🚨 la liga del paginador ARRASTRA los cuatro filtros con su valor — " +
    "olvidarlos devolvería los 455 movimientos sin avisar, y la pantalla se " +
    "vería perfectamente bien",
  {
    partida: PARTIDA,
    desde: "2018-01-01",
    hasta: "2018-12-31",
    q: "publicidad",
    pagina: "3",
  },
  Object.fromEntries(
    new URLSearchParams(enlaceDeVista(CONPARTIDA, { pagina: 3 }).slice(1)),
  ),
);
igual(
  "🚨 y la de expandir un renglón también, además del origen",
  {
    partida: PARTIDA,
    desde: "2018-01-01",
    hasta: "2018-12-31",
    q: "publicidad",
    origen: PARTIDA,
  },
  Object.fromEntries(
    new URLSearchParams(
      enlaceDeVista(CONPARTIDA, { pagina: 1, origen: PARTIDA }).slice(1),
    ),
  ),
);
igual(
  "cerrar el renglón abierto quita el origen y conserva lo demás",
  false,
  new URLSearchParams(
    enlaceDeVista(CONPARTIDA, { pagina: 2, origen: null }).slice(1),
  ).has("origen"),
);

igual(
  "lo que produce la liga se vuelve a leer como los mismos filtros",
  CONPARTIDA,
  leerFiltros(
    Object.fromEntries(
      new URLSearchParams(
        enlaceDeVista(CONPARTIDA, { pagina: 4, origen: PARTIDA }).slice(1),
      ),
    ),
  ),
);

igual(
  "un origen que no es uuid se descarta: iría a eq(uuid) si alguien lo usara " +
    "para consultar, y de todos modos no es un renglón",
  null,
  leerOrigenAbierto({ origen: "abc" }),
);
igual(
  "uno que sí lo es, pasa",
  PARTIDA,
  leerOrigenAbierto({ origen: PARTIDA }),
);
igual("sin parámetro, ninguno abierto", null, leerOrigenAbierto({}));

// ⚠️ `leerGastoPedido` no tenía NINGUNA prueba, y es la función por la que entra
// el botón `[trazar]`. Verificado por el code review: quitarle la validación de
// uuid no tumbaba nada, y con eso `?gasto=abc` llega a `paginaDelGasto` →
// `eq(gastoId,'abc')` → 22P02 → error.tsx.
igual(
  "🚨 un gasto que no es uuid se descarta antes de tocar la base",
  null,
  leerGastoPedido({ gasto: "abc" }),
);
igual("uno válido pasa", PARTIDA, leerGastoPedido({ gasto: PARTIDA }));
igual("sin parámetro, ninguno pedido", null, leerGastoPedido({}));
igual(
  "🚨 lee `gasto` y NO `origen`: son dos parámetros distintos a propósito — " +
    "uno dice 'llévame a este movimiento esté donde esté' y el otro 'este " +
    "renglón, que ya está a la vista, va abierto'",
  null,
  leerGastoPedido({ origen: PARTIDA }),
);

// ---------------------------------------------------------------------------
console.log("\n  El CSV: el archivo con el que se concilia");
// ---------------------------------------------------------------------------

const MOVIMIENTO = {
  gasto_id: "11111111-1111-4111-8111-111111111111",
  fecha: "2018-08-30",
  concepto: "Publicidad",
  monto: 6900,
  beneficiario: "Proveedor, S.A.",
  origen: "excel",
  nombre_archivo: "Ahuehuetes AI.xlsx",
  hoja: "BD_Egresos",
  fila: "2",
  business_key: "egresos:1",
  partida_id: PARTIDA,
  partida: "Marketing y Comercialización",
  perfil_mapeo: "riberalta_consolidado_proyecto",
  perfil_version: 1,
};

const CSV = csvDeTrazabilidad([MOVIMIENTO]);
const RENGLONES = CSV.split("\r\n");

afirmar(
  "arranca con el BOM, sin el cual Excel en Windows rompe los acentos",
  CSV.startsWith("\ufeff"),
);
igual(
  "el encabezado son las columnas declaradas, en orden",
  COLUMNAS_CSV.join(","),
  RENGLONES[0]!.replace("\ufeff", ""),
);
igual(
  "un movimiento produce encabezado + un renglón + el salto final",
  3,
  RENGLONES.length,
);
// El renglón entero y no un `slice`: partirlo por comas se rompe justamente
// con el campo entrecomillado, que es el que hay que vigilar.
igual(
  "el renglón trae las doce columnas, con el bloque de origen COMPLETO — que " +
    "es por lo que se abre el archivo",
  '2018-08-30,Publicidad,Marketing y Comercialización,"Proveedor, S.A.",6900,' +
    "excel,Ahuehuetes AI.xlsx,BD_Egresos,2,riberalta_consolidado_proyecto,1,egresos:1",
  RENGLONES[1],
);
afirmar(
  "el tercero con coma va envuelto, o correría las columnas de la derecha",
  RENGLONES[1]!.includes('"Proveedor, S.A."'),
);
afirmar(
  "el monto va crudo, sin moneda ni separador: el CSV existe para sumarlo",
  RENGLONES[1]!.includes(",6900,"),
);
igual(
  "sin movimientos queda el encabezado solo, no un archivo vacío que se leería " +
    "como una descarga fallida",
  2,
  csvDeTrazabilidad([]).split("\r\n").length,
);

const SIN_ORIGEN = { ...MOVIMIENTO, nombre_archivo: null, hoja: null, fila: null, perfil_mapeo: null, perfil_version: null };
igual(
  "un gasto capturado a mano deja esas cinco celdas vacías, no la palabra null",
  '2018-08-30,Publicidad,Marketing y Comercialización,"Proveedor, S.A.",6900,' +
    "excel,,,,,,egresos:1",
  csvDeTrazabilidad([SIN_ORIGEN]).split("\r\n")[1],
);

// ---------------------------------------------------------------------------
console.log("\n  El nombre del archivo");
// ---------------------------------------------------------------------------

igual(
  "sin filtros, proyecto y fecha",
  "trazabilidad-ahuehuetes-2026-08-11.csv",
  nombreDelCsv("Ahuehuetes", leerFiltros({}), null, "2026-08-11"),
);
igual(
  "🚨 con filtros, los lleva DENTRO: dos exportaciones del mismo día se " +
    "distinguían solo por el (1) que les pone el navegador, sobre documentos " +
    "de conciliación de 455 y de 46 renglones",
  "trazabilidad-ahuehuetes-marketing-y-comercializacion-2018-01-01-2018-12-31-publicidad-2026-08-11.csv",
  nombreDelCsv(
    "Ahuehuetes",
    leerFiltros({ desde: "2018-01-01", hasta: "2018-12-31", q: "publicidad" }),
    "Marketing y Comercialización",
    "2026-08-11",
  ),
);
igual(
  "🚨 la búsqueda se sanea: va a un Content-Disposition, y una comilla ahí es " +
    "inyección de cabecera",
  "trazabilidad-ahuehuetes-a-b-2026-08-11.csv",
  nombreDelCsv("Ahuehuetes", leerFiltros({ q: 'a"\nb' }), null, "2026-08-11"),
);

console.log(
  fallas === 0
    ? "\n  Todas las pruebas de trazabilidad pasan.\n"
    : `\n  ${fallas} falla(s).\n`,
);

if (fallas > 0) process.exitCode = 1;
