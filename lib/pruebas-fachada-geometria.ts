import {
  cruzarClaves,
  esRutaDeMedio,
  lugarDeUnidad,
  rutaDeMedioEnBucket,
  tieneCifra,
  validarGeometria,
  type GeometriaFachada,
} from "./fachada/geometria.ts";

/**
 * Pruebas del validador de la geometría de fachada — task 066, Fase 4.
 *
 *   npm run pruebas:fachada-geometria
 *
 * Sin base y sin red. Los fixtures son SINTÉTICOS (cuerpos X/Y, coordenadas
 * inventadas): no se copian de los prototipos de ningún proyecto.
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

type Obj = Record<string, unknown>;

/** Copia profunda para mutar un fixture sin tocar el original. */
function clon<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

/** Torres verticales, niveles 1…4, con contexto. */
const TORRES: Obj = {
  version: 1,
  altura_nivel: 3.2,
  niveles: [{ nivel: 1 }, { nivel: 2 }, { nivel: 3 }, { nivel: 4, altura: 3.5, etiqueta: "Último" }],
  cuerpos: [
    { id: "X", nombre: "Torre X", ancla: "der", azotea: "Azotea de prueba", planta: { x: 1, z: 0, frente: 10, fondo: 20, giro: 0 } },
    { id: "Y", nombre: "Torre Y", ancla: "izq", planta: { x: 12, z: 0, frente: 10, fondo: 20 } },
  ],
  unidades: {
    "X1": { cuerpo: "X", nivel: 1, orden: 0, volado: "izq" },
    "X2-1": { cuerpo: "X", nivel: 2, orden: 0, volado: "izq" },
    "X2-2": { cuerpo: "X", nivel: 2, orden: 1, volado: "der" },
    "Y1": { cuerpo: "Y", nivel: 1 },
    "Y4": { cuerpo: "Y", nivel: 4, volado: "der", nota: "Penthouse de prueba" },
  },
  contexto: {
    predio: [[0, 0], [30, 0], [30, 25], [0, 25]],
    calles: [{ nombre: "CALLE DE PRUEBA", en: [15, 30], rumbo: 0 }],
    arbolado: { hilera: { z: 35, x0: -5, x1: 35, cada: 8 }, puntos: [[2, 3]] },
  },
  medios: {
    portada: "fachada/portada.jpg",
    galeria: [{ ruta: "fachada/vista-1.jpg", pie: "Vista de prueba" }],
    vistas: [{ id: "v1", ruta: "fachada/v1.jpg", nivel: 2, cuerpos: ["X"], hacia: "Parque de prueba" }],
  },
};

/** Cuerpos escalonados con niveles negativos, N.P.T., cajas 3D y ejes. */
const ESCALONADO: Obj = {
  version: 1,
  niveles: [
    { nivel: 2, npt: 7.6 },
    { nivel: 1, npt: 3.6 },
    { nivel: 0, npt: 0 },
    { nivel: -1, npt: -3.6 },
    { nivel: -2, npt: -7.4 },
    { nivel: -3, npt: -11.2 },
  ],
  cuerpos: [
    { id: "A", nombre: "Cuerpo A", niveles: [1, 0, -1] },
    { id: "B", nombre: "Cuerpo B", niveles: [-2, -3] },
  ],
  unidades: {
    "U 1": {
      cuerpo: "A", nivel: 1, nota: "Con azotea de prueba",
      caja: { x: [-40, -3], y: [-50, -28], z: [3.6, 7.6] },
      anexos: [
        { rol: "terraza", x: [-3, 6], y: [-51, -28], z: 3.6 },
        { rol: "roof", x: [-37, -24], y: [-48, -30], z: [7.6, 10.8] },
        { rol: "losa", x: [-24, -15], z: [10.5, 10.8] },
      ],
    },
    "U 2": { cuerpo: "A", nivel: 0, caja: { x: [-38, 1], z: [0, 3.6] } },
    "U 3": { cuerpo: "A", nivel: -1 },
    "U 4": { cuerpo: "B", nivel: -2, volado: "der" },
    "U 5": { cuerpo: "B", nivel: -3 },
  },
  espacios_comunes: [
    { id: "lobby", nombre: "Lobby", cuerpo: "A", nivel: 0, tipo: "acceso" },
    { id: "est1", nombre: "Estacionamiento", sub: "cajones de prueba", cuerpo: "A", nivel: -1, tipo: "estacionamiento", caja: { x: [-64, -30], y: [-54, -18], z: [-3.6, -0.3] } },
    { id: "am", nombre: "Amenidades", cuerpo: "B", nivel: -3, tipo: "amenidad", desfase: 0.35 },
  ],
  contexto: {
    ejes: { "1": -68.1, "2": -59.6, "10'": 2.6 },
    predio: [[-68, -54], [62, -58], [62, -21], [-68, -17]],
    perfiles: [{ id: "oeste", puntos: [[-110, 0.4], [-68, 0.3], [-54, -0.6]] }],
    arbolado: { puntos: [[-65, -47], [-66, -52]] },
  },
};

function errores(g: unknown): string[] {
  const r = validarGeometria(g);
  return r.ok ? [] : r.errores;
}

function falla(descripcion: string, g: unknown, fragmento: string): void {
  const e = errores(g);
  afirmar(
    `${descripcion} → error con "${fragmento}"${e.length ? "" : " (NO falló)"}`,
    e.some((x) => x.includes(fragmento)),
  );
}

console.log("\nGeometría de fachada (task 066 Fase 4)\n");

// ---------------------------------------------------------------------------
console.log("  Geometrías válidas");
// ---------------------------------------------------------------------------
{
  const r = validarGeometria(TORRES);
  afirmar("torres verticales sintéticas pasan" + (r.ok ? "" : ` (${r.errores.join("; ")})`), r.ok);
  const e = validarGeometria(ESCALONADO);
  afirmar("cuerpos escalonados con niveles negativos pasan" + (e.ok ? "" : ` (${e.errores.join("; ")})`), e.ok);
  afirmar(
    "el mínimo: un nivel, un cuerpo, una unidad",
    validarGeometria({
      version: 1,
      niveles: [{ nivel: 0 }],
      cuerpos: [{ id: "P", nombre: "Planta baja" }],
      unidades: { L1: { cuerpo: "P", nivel: 0 } },
    }).ok,
  );
  afirmar("la validación devuelve el mismo objeto (sin copiar ni mutar)", (() => {
    const g = clon(TORRES);
    const r2 = validarGeometria(g);
    return r2.ok && r2.geometria === (g as unknown);
  })());
}

// ---------------------------------------------------------------------------
console.log("\n  Referencias rotas");
// ---------------------------------------------------------------------------
{
  const g = clon(TORRES) as { unidades: Record<string, Obj> };
  g.unidades["X1"]!.cuerpo = "Z";
  falla("unidad que apunta a un cuerpo inexistente", g, 'el cuerpo "Z" no existe');
}
{
  const g = clon(TORRES) as { unidades: Record<string, Obj> };
  g.unidades["X1"]!.nivel = 9;
  falla("unidad que apunta a un nivel inexistente", g, "el nivel 9 no existe");
}
{
  const g = clon(ESCALONADO) as { unidades: Record<string, Obj> };
  g.unidades["U 4"]!.nivel = 0; // el cuerpo B solo ocupa -2 y -3
  falla("unidad en un nivel que su cuerpo no ocupa", g, 'el cuerpo "B" no ocupa el nivel 0');
}
{
  const g = clon(ESCALONADO) as { espacios_comunes: Obj[] };
  g.espacios_comunes[0]!.nivel = 77;
  falla("espacio común en un nivel inexistente", g, "el nivel 77 no existe");
}
{
  const g = clon(TORRES) as { medios: { vistas: Obj[] } };
  g.medios.vistas[0]!.cuerpos = ["Q"];
  falla("vista que cita un cuerpo inexistente", g, 'el cuerpo "Q" no existe');
}
{
  const g = clon(ESCALONADO) as { cuerpos: Obj[] };
  g.cuerpos[0]!.niveles = [1, 0, 55];
  falla("cuerpo con un nivel que no está en la lista", g, "el nivel 55 no existe");
}

// ---------------------------------------------------------------------------
console.log("\n  Duplicados");
// ---------------------------------------------------------------------------
{
  const g = clon(TORRES) as { unidades: Record<string, Obj> };
  g.unidades[" x1"] = { cuerpo: "X", nivel: 3 };
  const e = errores(g);
  afirmar("clave repetida salvo mayúsculas y espacios → error de clave duplicada", e.some((x) => x.includes("clave duplicada")));
}
{
  const g = clon(TORRES) as { unidades: Record<string, Obj> };
  g.unidades["X1-bis"] = { cuerpo: "X", nivel: 1, orden: 0 };
  falla("dos unidades en el mismo lugar", g, "ocupa el mismo lugar");
}
{
  const g = clon(TORRES) as { niveles: Obj[] };
  g.niveles.push({ nivel: 2 });
  falla("nivel repetido", g, "nivel duplicado");
}
{
  const g = clon(TORRES) as { cuerpos: Obj[] };
  g.cuerpos.push({ id: "X", nombre: "Otra" });
  falla("id de cuerpo repetido", g, "cuerpo duplicado");
}
{
  const g = clon(ESCALONADO) as { espacios_comunes: Obj[] };
  g.espacios_comunes.push({ id: "lobby", nombre: "Otro lobby", nivel: 0 });
  falla("id de espacio repetido", g, "espacio duplicado");
}

// ---------------------------------------------------------------------------
console.log("\n  Números");
// ---------------------------------------------------------------------------
for (const [nombre, valor] of [["NaN", NaN], ["Infinity", Infinity], ["-Infinity", -Infinity]] as const) {
  const g = clon(TORRES) as { contexto: { predio: number[][] } };
  g.contexto.predio[1]![0] = valor;
  falla(`${nombre} en el predio`, g, "número finito");
}
{
  const g = clon(TORRES) as { niveles: Obj[] };
  g.niveles[0]!.nivel = 1.5;
  falla("nivel no entero", g, "debe ser un entero");
}
{
  const g = clon(TORRES) as { niveles: Obj[] };
  g.niveles[0]!.altura = -3;
  falla("altura negativa", g, "mayor que cero");
}
{
  const g = clon(ESCALONADO) as { unidades: Record<string, { caja: { x: number[] } }> };
  g.unidades["U 1"]!.caja.x = [5, 1];
  falla("rango al revés en una caja 3D", g, "debe ser menor que hasta");
}
{
  const g = clon(TORRES) as { unidades: Record<string, Obj> };
  g.unidades["X1"]!.orden = -1;
  falla("orden negativo", g, "no puede ser negativo");
}
{
  const g = clon(TORRES) as { unidades: Record<string, Obj> };
  g.unidades["X1"]!.orden = "0";
  falla("orden como texto", g, "número finito");
}

// ---------------------------------------------------------------------------
console.log("\n  Claves desconocidas y datos comerciales");
// ---------------------------------------------------------------------------
{
  const g = clon(TORRES) as Obj;
  g.sorpresa = 1;
  falla("clave desconocida en la raíz", g, "clave desconocida");
}
{
  const g = clon(TORRES) as { unidades: Record<string, Obj> };
  g.unidades["X1"]!.colorfavorito = "rojo";
  falla("clave desconocida en una unidad", g, "clave desconocida");
}
{
  const g = clon(TORRES) as { cuerpos: Obj[] };
  g.cuerpos[0]!.planta = { x: 0, z: 0, frente: 10, fondo: 10, altura: 3 };
  falla("clave desconocida dentro de la planta", g, "clave desconocida");
}
for (const campo of ["precio", "estatus", "cliente", "cobrado", "m2", "m2_int", "precio_lista"]) {
  const g = clon(TORRES) as { unidades: Record<string, Obj> };
  g.unidades["X1"]![campo] = campo === "estatus" || campo === "cliente" ? "x" : 123;
  falla(`campo comercial colado: ${campo}`, g, "dato comercial");
}
{
  const g = clon(TORRES) as Obj;
  g.precios = { X1: 1 };
  falla("campo comercial en la raíz", g, "dato comercial");
}

// ---------------------------------------------------------------------------
console.log("\n  Forma general");
// ---------------------------------------------------------------------------
afirmar("null no pasa", !validarGeometria(null).ok);
afirmar("una lista no pasa", !validarGeometria([]).ok);
afirmar("un texto no pasa", !validarGeometria("{}").ok);
{
  const g = clon(TORRES) as Obj;
  g.version = 2;
  falla("versión no soportada", g, "version");
}
{
  const g = clon(TORRES) as Obj;
  delete g.unidades;
  falla("sin unidades", g, "unidades");
}
{
  const g = clon(TORRES) as Obj;
  g.niveles = [];
  falla("lista de niveles vacía", g, "no puede estar vacía");
}
{
  const g = clon(TORRES) as Obj;
  g.unidades = {};
  falla("unidades vacío", g, "no puede estar vacío");
}
{
  const g = clon(TORRES) as { unidades: Record<string, Obj> };
  g.unidades["X1"]!.volado = "arriba";
  falla("volado fuera de izq/der", g, '"izq" o "der"');
}
{
  const g = clon(ESCALONADO) as { unidades: Record<string, { anexos: Obj[] }> };
  g.unidades["U 1"]!.anexos[0]!.rol = "helipuerto";
  falla("rol de anexo desconocido", g, "debe ser uno de");
}
{
  const g = clon(TORRES) as Obj;
  g.unidades = { "X1": { cuerpo: "X", nivel: 1 }, "": { cuerpo: "X", nivel: 2 } };
  falla("clave de unidad vacía", g, "la clave debe ser un texto");
}
{
  const e = errores({ version: 1, niveles: "no", cuerpos: 3, unidades: [] });
  afirmar("varios errores se devuelven a la vez (no se corta en el primero)", e.length >= 3);
}

// ---------------------------------------------------------------------------
console.log("\n  Medios: rutas de Storage, no URLs");
// ---------------------------------------------------------------------------
for (const mala of [
  "https://ejemplo.com/foto.jpg",
  "http://ejemplo.com/foto.jpg",
  "data:image/jpeg;base64,AAAA",
  "file:///etc/passwd",
  "/absoluta/foto.jpg",
  "../otro/foto.jpg",
  "a/../b.jpg",
  "a//b.jpg",
  "a\\b.jpg",
  "",
  "proyecto/x.pdf",
  "renders/x.jpg",
  "11111111-2222-4333-8444-555555555555/fachada/portada.jpg",
  "11111111222243338444555555555555/portada.jpg",
]) {
  afirmar(`ruta rechazada: ${JSON.stringify(mala)}`, !esRutaDeMedio(mala));
  const g = clon(TORRES) as { medios: Obj };
  g.medios.portada = mala;
  afirmar(`  y la geometría con esa portada no pasa`, !validarGeometria(g).ok);
}
afirmar("ruta relativa válida", esRutaDeMedio("fachada/portada.jpg"));
afirmar("un nombre con forma de UUID dentro de fachada/ sí vale", esRutaDeMedio("fachada/11111111-2222-4333-8444-555555555555.jpg"));
{
  const PID = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
  afirmar("rutaDeMedioEnBucket antepone el proyecto", rutaDeMedioEnBucket(PID, "fachada/portada.jpg") === `${PID}/fachada/portada.jpg`);
  afirmar("rutaDeMedioEnBucket rechaza una ruta con otro UUID", rutaDeMedioEnBucket(PID, "11111111-2222-4333-8444-555555555555/x.jpg") === null);
  afirmar("rutaDeMedioEnBucket rechaza la carpeta de documentos", rutaDeMedioEnBucket(PID, "proyecto/x.pdf") === null);
  afirmar("rutaDeMedioEnBucket rechaza ..", rutaDeMedioEnBucket(PID, "../x.jpg") === null);
  afirmar("rutaDeMedioEnBucket rechaza un proyecto que no es UUID", rutaDeMedioEnBucket("../otro", "x.jpg") === null);
}

// ---------------------------------------------------------------------------
console.log("\n  Ejes y textos libres: sin cifras");
// ---------------------------------------------------------------------------
for (const ok of ["1", "10'", "A", "B2"]) {
  const g = clon(ESCALONADO) as { contexto: { ejes: Record<string, number> } };
  g.contexto.ejes = { [ok]: 1.5 };
  afirmar(`eje válido ${JSON.stringify(ok)}`, validarGeometria(g).ok);
}
for (const mal of ["precio", "eje demasiado largo", "A B", "4500000", "m2", "$1"]) {
  const g = clon(ESCALONADO) as { contexto: { ejes: Record<string, number> } };
  g.contexto.ejes = { [mal]: 1 };
  afirmar(`eje rechazado ${JSON.stringify(mal)}`, !validarGeometria(g).ok);
}
for (const [txt, malo] of [
  ["Penthouse con terraza", false], ["Torre 12", false], ["Nivel +3.60", false], ["Año 2026", true],
  ["Vale $5", true], ["4500000", true], ["Precio 4,500,000", true], ["1,200", true], ["Hasta 999", false],
] as const) {
  afirmar(`tieneCifra(${JSON.stringify(txt)}) = ${malo}`, tieneCifra(txt) === malo);
}
for (const [donde, poner] of [
  ["nota de unidad", (g: Obj) => { ((g.unidades as Record<string, Obj>)["X1"] as Obj).nota = "Vale 4,500,000"; }],
  ["azotea", (g: Obj) => { ((g.cuerpos as Obj[])[0] as Obj).azotea = "Roof de $2000000"; }],
  ["nombre de cuerpo", (g: Obj) => { ((g.cuerpos as Obj[])[0] as Obj).nombre = "Torre 12345"; }],
  ["pie de galería", (g: Obj) => { (((g.medios as Obj).galeria as Obj[])[0] as Obj).pie = "Costó 4500000"; }],
  ["hacia de vista", (g: Obj) => { (((g.medios as Obj).vistas as Obj[])[0] as Obj).hacia = "Parque $"; }],
  ["etiqueta de nivel", (g: Obj) => { ((g.niveles as Obj[])[0] as Obj).etiqueta = "PB 10,000"; }],
] as const) {
  const g = clon(TORRES) as Obj;
  poner(g);
  falla(`cifra en ${donde}`, g, "las cifras viven en la base");
}

// ---------------------------------------------------------------------------
console.log("\n  Cruce de claves con la base");
// ---------------------------------------------------------------------------
{
  const geo = (validarGeometria(TORRES) as { ok: true; geometria: GeometriaFachada }).geometria;
  const todas = Object.keys(geo.unidades).map((clave) => ({ clave }));
  const c0 = cruzarClaves(geo, todas);
  afirmar("cruce exacto: nada sobra ni falta", c0.sin_lugar.length === 0 && c0.sin_unidad.length === 0);
  const c1 = cruzarClaves(geo, [...todas.filter((f) => f.clave !== "Y4"), { clave: "Z9" }]);
  afirmar("unidad de la base sin lugar en la geometría", JSON.stringify(c1.sin_lugar) === '["Z9"]');
  afirmar("lugar de la geometría sin unidad en la base", JSON.stringify(c1.sin_unidad) === '["Y4"]');
  const c2 = cruzarClaves(geo, [{ clave: " x1 " }, { clave: "x2-1" }, { clave: "X2-2" }, { clave: "y1" }, { clave: "Y4" }]);
  afirmar("el cruce ignora mayúsculas y espacios", c2.sin_lugar.length === 0 && c2.sin_unidad.length === 0);
  afirmar("filas con clave nula no cuentan", cruzarClaves(geo, [{ clave: null }]).sin_unidad.length === Object.keys(geo.unidades).length);
  afirmar("lugarDeUnidad empareja normalizado", lugarDeUnidad(geo, " y4 ")?.nivel === 4 && lugarDeUnidad(geo, "nada") === null);
}


{
  const g = clon(TORRES) as { contexto: { calles: Obj[] } };
  g.contexto.calles = [{ nombre: "PASEO DE LA REFORMA 2360", en: [1, 2] }];
  afirmar("calle con número de domicilio de 4 dígitos pasa", validarGeometria(g).ok);
  g.contexto.calles = [{ nombre: "Calle $4,500,000", en: [1, 2] }];
  falla("calle con $ y miles", g, "las cifras viven en la base");
  g.contexto.calles = [{ nombre: "Calle 4,500,000", en: [1, 2] }];
  falla("calle con miles sin $", g, "las cifras viven en la base");
}
{
  const geo = (validarGeometria(TORRES) as { ok: true; geometria: GeometriaFachada }).geometria;
  const r = cruzarClaves(geo, [{ clave: "X1" }, { clave: "x1 " }, { clave: "Y1" }]);
  afirmar("cruzarClaves reporta las claves de la base repetidas al normalizar", JSON.stringify(r.repetidas) === '["x1 "]');
  afirmar("sin repetidas, el campo viene vacío", cruzarClaves(geo, [{ clave: "X1" }]).repetidas.length === 0);
  afirmar("normalizar colapsa espacios internos y tabs", lugarDeUnidad({ ...geo, unidades: { "A  2": { cuerpo: "X", nivel: 1 } } }, "a\t2") !== null);
}

console.log(
  fallas === 0
    ? "\n  Todas las pruebas de la geometría de fachada pasan.\n"
    : `\n  ${fallas} falla(s).\n`,
);

if (fallas > 0) process.exitCode = 1;
