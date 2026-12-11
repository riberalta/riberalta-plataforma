/**
 * Geometría de la fachada de un proyecto — task 066, Fase 4.
 *
 * La fachada comercial dibuja cada unidad en su lugar (cuerpo, nivel, orden).
 * ESE "dónde va" es un dato del proyecto, no código: una geometría nueva es un
 * JSON nuevo (se guarda en `canonico.fachadas.geometria`, migración 051), no un
 * componente nuevo. Un solo modelo sirve a los tres prototipos:
 *
 *  - torres verticales de planta rectangular (Rubén Darío 71): `cuerpos` con
 *    `planta`, `ancla` y `azotea`; niveles 1…12; `contexto` con predio, calles y
 *    arbolado;
 *  - cuerpos escalonados sobre una barranca, con niveles bajo banqueta
 *    (Reforma 2360): `niveles` con negativos y N.P.T. por nivel, `cuerpos` que
 *    solo ocupan algunos niveles, `caja` 3D por unidad y por espacio común,
 *    `anexos` (terraza, roof) y `ejes`;
 *  - unidades en lotes o villas (Rancho Las Águilas): cuerpos sin torre real;
 *    todo lo 3D es opcional.
 *
 * 🚨 Sin datos comerciales. Nada de precios, estatus, clientes ni m² de
 * contrato: eso se lee de `lectura.v_fachada_unidades` (regla 2). El validador
 * rechaza esas claves a propósito, con un mensaje que lo explica, para que una
 * geometría no se vuelva una segunda fuente de cifras.
 *
 * Este archivo es puro (sin base, sin red): lo usan la lectura, el script de
 * subida y la pantalla. Corre con `node --experimental-strip-types`, así que
 * no usa `enum` ni propiedades de constructor.
 */

export const VERSION_GEOMETRIA = 1;

export type Punto = [number, number];
export type Rango = [number, number];

/** Un nivel del edificio. `nivel` admite negativos (sótanos, bajo banqueta). */
export type NivelGeo = {
  nivel: number;
  /** Entrepiso de este nivel en metros; si falta, `altura_nivel` del conjunto. */
  altura?: number;
  /** Nivel de piso terminado (N.P.T.) en metros; 0 = banqueta. */
  npt?: number;
  etiqueta?: string;
};

export type PlantaGeo = {
  x: number;
  z: number;
  frente: number;
  fondo: number;
  giro?: number;
};

/** Una torre o un cuerpo escalonado. */
export type CuerpoGeo = {
  id: string;
  nombre: string;
  planta?: PlantaGeo;
  /** Paño que queda a plomo: el lado opuesto a las terrazas. */
  ancla?: "izq" | "der";
  /** Texto de la azotea ("Roof top · amenidades"). */
  azotea?: string;
  /** Si viene, el cuerpo solo ocupa estos niveles (cuerpos escalonados). */
  niveles?: number[];
};

/** Caja 3D en las coordenadas del plano. `y` es opcional: la banda del cuerpo. */
export type CajaGeo = { x: Rango; y?: Rango; z: Rango };

export type RolAnexo = "terraza" | "roof" | "losa" | "piso" | "jardin" | "otro";

export type AnexoGeo = {
  rol: RolAnexo;
  x: Rango;
  y?: Rango;
  /** Rango de alturas, o una cota única (una losa delgada a esa altura). */
  z: Rango | number;
};

export type UnidadGeo = {
  cuerpo: string;
  nivel: number;
  /** Posición dentro del nivel (0 = izquierda). Por omisión 0. */
  orden?: number;
  /** Lado hacia el que vuela la terraza. */
  volado?: "izq" | "der";
  caja?: CajaGeo;
  anexos?: AnexoGeo[];
  /** Descriptor de plano ("Penthouse con roof top"). Texto, no cifras. */
  nota?: string;
};

export type TipoEspacio = "estacionamiento" | "amenidad" | "acceso" | "servicio" | "otro";

export type EspacioComunGeo = {
  id: string;
  nombre: string;
  cuerpo?: string;
  nivel: number;
  sub?: string;
  tipo?: TipoEspacio;
  caja?: CajaGeo;
  /** Desfase visual en el alzado (fracción de nivel). */
  desfase?: number;
};

export type CalleGeo = { nombre: string; en: Punto; rumbo?: number };

export type PerfilTerrenoGeo = { id: string; puntos: Punto[] };

export type ArboladoGeo = {
  /** Árboles puntuales. */
  puntos?: Punto[];
  /** O una hilera: a la cota `z`, de `x0` a `x1`, uno cada `cada` metros. */
  hilera?: { z: number; x0: number; x1: number; cada: number };
};

export type ContextoGeo = {
  predio?: Punto[];
  calles?: CalleGeo[];
  arbolado?: ArboladoGeo;
  /** Terreno natural a lo largo de una barda (barrancas). */
  perfiles?: PerfilTerrenoGeo[];
  /** Ejes del plano: nombre → coordenada en metros. */
  ejes?: Record<string, number>;
};

export type VistaGeo = {
  id: string;
  /**
   * Ruta RELATIVA a la carpeta del proyecto en Storage, siempre dentro de `fachada/` (`fachada/v1.jpg`). La
   * pantalla antepone `<proyecto_id>/` con `rutaDeMedioEnBucket`; una ruta cuyo
   * primer segmento parece un UUID (otro proyecto) se rechaza.
   */
  ruta: string;
  nivel?: number;
  cuerpos?: string[];
  hacia?: string;
  pie?: string;
};

export type MediosGeo = {
  portada?: string;
  galeria?: { ruta: string; pie?: string }[];
  vistas?: VistaGeo[];
};

export type GeometriaFachada = {
  version: 1;
  niveles: NivelGeo[];
  /** Entrepiso por omisión, en metros. */
  altura_nivel?: number;
  cuerpos: CuerpoGeo[];
  /** clave de la fachada (`fachada_clave` o la etiqueta) → su lugar. */
  unidades: Record<string, UnidadGeo>;
  espacios_comunes?: EspacioComunGeo[];
  contexto?: ContextoGeo;
  medios?: MediosGeo;
};

export type ResultadoGeometria =
  | { ok: true; geometria: GeometriaFachada }
  | { ok: false; errores: string[] };

// ---------------------------------------------------------------------------
// Validador
// ---------------------------------------------------------------------------

/**
 * Claves que sugieren un dato comercial. Si aparecen, el error explica que ese
 * dato vive en la base, en vez del genérico "clave desconocida".
 */
const CLAVES_COMERCIALES = new Set([
  "precio", "precio_lista", "precios", "estatus", "status", "cliente", "comprador",
  "cobrado", "por_cobrar", "pct_cobrado", "pagado", "saldo", "monto", "m2", "m2_int",
  "m2_ext", "m2int", "m2ext", "superficie", "contrato", "vendida", "vendido",
  "disponible", "apartada", "aportada", "lista_precio", "listaprecio", "costo",
]);

const MAX_CLAVE = 80;
const MAX_TEXTO = 300;

class Reporte {
  errores: string[] = [];
  agregar(ruta: string, mensaje: string): void {
    this.errores.push(`${ruta}: ${mensaje}`);
  }
}

function esObjeto(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function normalizar(clave: string): string {
  return clave.trim().toLowerCase().replace(/\s+/g, " ");
}

function soloClaves(
  r: Reporte,
  ruta: string,
  o: Record<string, unknown>,
  permitidas: readonly string[],
): void {
  for (const k of Object.keys(o)) {
    if (permitidas.includes(k)) continue;
    if (CLAVES_COMERCIALES.has(k.toLowerCase())) {
      r.agregar(
        `${ruta}.${k}`,
        "es un dato comercial y no va en la geometría: precio, estatus, cobranza, m² y cliente se leen de la base (v_fachada_unidades)",
      );
    } else {
      r.agregar(`${ruta}.${k}`, `clave desconocida (permitidas: ${permitidas.join(", ")})`);
    }
  }
}

function numero(r: Reporte, ruta: string, v: unknown): v is number {
  if (typeof v !== "number" || !Number.isFinite(v)) {
    r.agregar(ruta, `debe ser un número finito (llegó ${describir(v)})`);
    return false;
  }
  return true;
}

function entero(r: Reporte, ruta: string, v: unknown): v is number {
  if (!numero(r, ruta, v)) return false;
  if (!Number.isInteger(v)) {
    r.agregar(ruta, `debe ser un entero (llegó ${v})`);
    return false;
  }
  return true;
}

function positivo(r: Reporte, ruta: string, v: unknown): v is number {
  if (!numero(r, ruta, v)) return false;
  if (v <= 0) {
    r.agregar(ruta, `debe ser mayor que cero (llegó ${v})`);
    return false;
  }
  return true;
}

/**
 * Cifras en un texto libre: un `$`, cuatro o más dígitos seguidos, o un número
 * con separador de miles (`4,500,000`). Las cifras viven en la base, no aquí.
 */
export function tieneCifra(v: string): boolean {
  return /\$|\d{4,}|\d{1,3}(?:,\d{3})+/.test(v);
}

function texto(r: Reporte, ruta: string, v: unknown, max = MAX_TEXTO, libre = false): v is string {
  if (typeof v !== "string" || v.trim() === "") {
    r.agregar(ruta, `debe ser un texto no vacío (llegó ${describir(v)})`);
    return false;
  }
  if (v.length > max) {
    r.agregar(ruta, `es demasiado largo (${v.length} > ${max} caracteres)`);
    return false;
  }
  if (libre && tieneCifra(v)) {
    r.agregar(ruta, "no puede llevar cifras ($, números de 4 o más dígitos o con separador de miles): las cifras viven en la base");
    return false;
  }
  return true;
}

function describir(v: unknown): string {
  if (v === null) return "null";
  if (v === undefined) return "nada";
  if (typeof v === "number") return String(v);
  if (typeof v === "string") return JSON.stringify(v.length > 30 ? v.slice(0, 30) + "…" : v);
  if (Array.isArray(v)) return "una lista";
  return typeof v === "object" ? "un objeto" : typeof v;
}

function lista(r: Reporte, ruta: string, v: unknown): v is unknown[] {
  if (!Array.isArray(v)) {
    r.agregar(ruta, `debe ser una lista (llegó ${describir(v)})`);
    return false;
  }
  return true;
}

function rango(r: Reporte, ruta: string, v: unknown): void {
  if (!Array.isArray(v) || v.length !== 2) {
    r.agregar(ruta, "debe ser un par [desde, hasta]");
    return;
  }
  const a = numero(r, `${ruta}[0]`, v[0]);
  const b = numero(r, `${ruta}[1]`, v[1]);
  if (a && b && (v[0] as number) >= (v[1] as number)) {
    r.agregar(ruta, `desde (${v[0]}) debe ser menor que hasta (${v[1]})`);
  }
}

function punto(r: Reporte, ruta: string, v: unknown): void {
  if (!Array.isArray(v) || v.length !== 2) {
    r.agregar(ruta, "debe ser un par [x, z]");
    return;
  }
  numero(r, `${ruta}[0]`, v[0]);
  numero(r, `${ruta}[1]`, v[1]);
}

function puntos(r: Reporte, ruta: string, v: unknown, minimo: number): void {
  if (!lista(r, ruta, v)) return;
  if (v.length < minimo) r.agregar(ruta, `necesita al menos ${minimo} puntos (trae ${v.length})`);
  v.forEach((p, i) => punto(r, `${ruta}[${i}]`, p));
}

const PARECE_UUID = /^[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}$/i;

/**
 * La ruta final en el bucket de un medio de la geometría: `<proyecto_id>/<ruta>`.
 * Vuelve a validar la ruta (relativa, sin UUID al inicio, sin `..`) y el id del
 * proyecto; devuelve `null` si algo no cuadra, para que la pantalla no sirva nada.
 */
export function rutaDeMedioEnBucket(proyectoId: string, ruta: string): string | null {
  if (!PARECE_UUID.test(proyectoId) || proyectoId.includes("-") === false) return null;
  if (!esRutaDeMedio(ruta)) return null;
  return `${proyectoId.toLowerCase()}/${ruta}`;
}

/**
 * Ruta de medio del proyecto: relativa, dentro de `fachada/`, sin `..`, sin esquema ni `data:`.
 * (No es una URL externa: la pantalla la resuelve contra el bucket.)
 */
export function esRutaDeMedio(v: unknown): boolean {
  if (typeof v !== "string" || v.length === 0 || v.length > 300) return false;
  // Solo la carpeta de la fachada: no `proyecto/<doc>.pdf` ni ninguna otra del proyecto.
  if (!v.startsWith("fachada/")) return false;
  // Relativa al proyecto: un primer segmento con forma de UUID apunta a OTRA carpeta.
  if (PARECE_UUID.test(v.split("/")[0] ?? "")) return false;
  if (/^[a-z][a-z0-9+.-]*:/i.test(v)) return false; // http:, https:, data:, file:
  if (v.startsWith("/") || v.startsWith("\\") || v.includes("\\") || v.includes("//")) return false;
  const partes = v.split("/");
  return partes.every((p) => p !== "" && p !== "." && p !== ".." && /^[A-Za-z0-9._-]+$/.test(p));
}

function ruta(r: Reporte, rutaCampo: string, v: unknown): void {
  if (!esRutaDeMedio(v)) {
    r.agregar(
      rutaCampo,
      `debe ser una ruta de Storage del proyecto (relativa, sin "..", sin http:// ni data:); llegó ${describir(v)}`,
    );
  }
}

function caja(r: Reporte, rutaCampo: string, v: unknown): void {
  if (!esObjeto(v)) {
    r.agregar(rutaCampo, "debe ser un objeto { x, y?, z }");
    return;
  }
  soloClaves(r, rutaCampo, v, ["x", "y", "z"]);
  if ("x" in v) rango(r, `${rutaCampo}.x`, v.x);
  else r.agregar(`${rutaCampo}.x`, "falta");
  if ("y" in v && v.y !== undefined) rango(r, `${rutaCampo}.y`, v.y);
  if ("z" in v) rango(r, `${rutaCampo}.z`, v.z);
  else r.agregar(`${rutaCampo}.z`, "falta");
}

const ROLES_ANEXO: readonly string[] = ["terraza", "roof", "losa", "piso", "jardin", "otro"];
const TIPOS_ESPACIO: readonly string[] = ["estacionamiento", "amenidad", "acceso", "servicio", "otro"];

/**
 * Valida una geometría de fachada recibida como dato (JSON ya parseado).
 *
 * Estricto: una clave desconocida, un número que no es finito, una unidad que
 * apunta a un cuerpo o nivel inexistente, dos cosas con el mismo id y un campo
 * comercial son todos errores. Devuelve **todos** los errores a la vez, con la
 * ruta del campo, para corregir el archivo de una pasada.
 */
export function validarGeometria(entrada: unknown): ResultadoGeometria {
  const r = new Reporte();

  if (!esObjeto(entrada)) {
    return { ok: false, errores: ["(raíz): debe ser un objeto"] };
  }
  soloClaves(r, "(raíz)", entrada, [
    "version", "niveles", "altura_nivel", "cuerpos", "unidades",
    "espacios_comunes", "contexto", "medios",
  ]);

  if (entrada.version !== VERSION_GEOMETRIA) {
    r.agregar("version", `debe ser ${VERSION_GEOMETRIA} (llegó ${describir(entrada.version)})`);
  }

  if (entrada.altura_nivel !== undefined) positivo(r, "altura_nivel", entrada.altura_nivel);

  // --- niveles ------------------------------------------------------------
  const nivelesValidos = new Set<number>();
  if (lista(r, "niveles", entrada.niveles)) {
    if (entrada.niveles.length === 0) r.agregar("niveles", "no puede estar vacía");
    entrada.niveles.forEach((n, i) => {
      const p = `niveles[${i}]`;
      if (!esObjeto(n)) {
        r.agregar(p, "debe ser un objeto { nivel, altura?, npt?, etiqueta? }");
        return;
      }
      soloClaves(r, p, n, ["nivel", "altura", "npt", "etiqueta"]);
      if (entero(r, `${p}.nivel`, n.nivel)) {
        if (nivelesValidos.has(n.nivel)) r.agregar(`${p}.nivel`, `nivel duplicado (${n.nivel})`);
        nivelesValidos.add(n.nivel);
      }
      if (n.altura !== undefined) positivo(r, `${p}.altura`, n.altura);
      if (n.npt !== undefined) numero(r, `${p}.npt`, n.npt);
      if (n.etiqueta !== undefined) texto(r, `${p}.etiqueta`, n.etiqueta, 60, true);
    });
  }

  // --- cuerpos ------------------------------------------------------------
  const cuerposValidos = new Map<string, number[] | undefined>();
  if (lista(r, "cuerpos", entrada.cuerpos)) {
    if (entrada.cuerpos.length === 0) r.agregar("cuerpos", "no puede estar vacía");
    entrada.cuerpos.forEach((c, i) => {
      const p = `cuerpos[${i}]`;
      if (!esObjeto(c)) {
        r.agregar(p, "debe ser un objeto { id, nombre, … }");
        return;
      }
      soloClaves(r, p, c, ["id", "nombre", "planta", "ancla", "azotea", "niveles"]);
      let id: string | null = null;
      if (texto(r, `${p}.id`, c.id, 40)) {
        id = c.id as string;
        if (cuerposValidos.has(id)) r.agregar(`${p}.id`, `cuerpo duplicado ("${id}")`);
      }
      texto(r, `${p}.nombre`, c.nombre, 80, true);
      if (c.ancla !== undefined && c.ancla !== "izq" && c.ancla !== "der") {
        r.agregar(`${p}.ancla`, `debe ser "izq" o "der" (llegó ${describir(c.ancla)})`);
      }
      if (c.azotea !== undefined) texto(r, `${p}.azotea`, c.azotea, 120, true);
      if (c.planta !== undefined) {
        const pp = `${p}.planta`;
        if (!esObjeto(c.planta)) r.agregar(pp, "debe ser un objeto { x, z, frente, fondo, giro? }");
        else {
          soloClaves(r, pp, c.planta, ["x", "z", "frente", "fondo", "giro"]);
          numero(r, `${pp}.x`, c.planta.x);
          numero(r, `${pp}.z`, c.planta.z);
          positivo(r, `${pp}.frente`, c.planta.frente);
          positivo(r, `${pp}.fondo`, c.planta.fondo);
          if (c.planta.giro !== undefined) numero(r, `${pp}.giro`, c.planta.giro);
        }
      }
      let niveles: number[] | undefined;
      if (c.niveles !== undefined && lista(r, `${p}.niveles`, c.niveles)) {
        niveles = [];
        c.niveles.forEach((n, j) => {
          if (entero(r, `${p}.niveles[${j}]`, n)) {
            niveles!.push(n);
            if (nivelesValidos.size > 0 && !nivelesValidos.has(n)) {
              r.agregar(`${p}.niveles[${j}]`, `el nivel ${n} no existe en "niveles"`);
            }
          }
        });
      }
      if (id !== null) cuerposValidos.set(id, niveles);
    });
  }

  // --- unidades -----------------------------------------------------------
  const lugares = new Map<string, string>();
  const clavesNormalizadas = new Map<string, string>();
  if (!esObjeto(entrada.unidades)) {
    r.agregar("unidades", `debe ser un objeto clave → lugar (llegó ${describir(entrada.unidades)})`);
  } else {
    const claves = Object.keys(entrada.unidades);
    if (claves.length === 0) r.agregar("unidades", "no puede estar vacío");
    for (const clave of claves) {
      const p = `unidades["${clave}"]`;
      if (clave.trim() === "" || clave !== clave.trim() || clave.length > MAX_CLAVE) {
        r.agregar(p, `la clave debe ser un texto sin espacios en los extremos, de 1 a ${MAX_CLAVE} caracteres`);
      }
      const norm = normalizar(clave);
      const previa = clavesNormalizadas.get(norm);
      if (previa !== undefined) {
        r.agregar(p, `clave duplicada: "${clave}" y "${previa}" son la misma unidad (mayúsculas y espacios no cuentan)`);
      } else {
        clavesNormalizadas.set(norm, clave);
      }

      const u = entrada.unidades[clave];
      if (!esObjeto(u)) {
        r.agregar(p, "debe ser un objeto { cuerpo, nivel, orden?, volado?, caja?, anexos?, nota? }");
        continue;
      }
      soloClaves(r, p, u, ["cuerpo", "nivel", "orden", "volado", "caja", "anexos", "nota"]);

      let cuerpoOk = false;
      if (texto(r, `${p}.cuerpo`, u.cuerpo, 40)) {
        if (!cuerposValidos.has(u.cuerpo)) {
          r.agregar(`${p}.cuerpo`, `el cuerpo "${u.cuerpo}" no existe en "cuerpos"`);
        } else cuerpoOk = true;
      }
      let nivelOk = false;
      if (entero(r, `${p}.nivel`, u.nivel)) {
        if (!nivelesValidos.has(u.nivel)) {
          r.agregar(`${p}.nivel`, `el nivel ${u.nivel} no existe en "niveles"`);
        } else nivelOk = true;
      }
      if (cuerpoOk && nivelOk) {
        const niveles = cuerposValidos.get(u.cuerpo as string);
        if (niveles && !niveles.includes(u.nivel as number)) {
          r.agregar(`${p}.nivel`, `el cuerpo "${u.cuerpo}" no ocupa el nivel ${u.nivel}`);
        }
      }
      let orden = 0;
      if (u.orden !== undefined) {
        if (entero(r, `${p}.orden`, u.orden)) {
          if (u.orden < 0) r.agregar(`${p}.orden`, `no puede ser negativo (llegó ${u.orden})`);
          else orden = u.orden;
        }
      }
      if (cuerpoOk && nivelOk) {
        const lugar = `${u.cuerpo}|${u.nivel}|${orden}`;
        const otra = lugares.get(lugar);
        if (otra !== undefined) {
          r.agregar(p, `ocupa el mismo lugar que "${otra}" (cuerpo ${u.cuerpo}, nivel ${u.nivel}, orden ${orden})`);
        } else lugares.set(lugar, clave);
      }
      if (u.volado !== undefined && u.volado !== "izq" && u.volado !== "der") {
        r.agregar(`${p}.volado`, `debe ser "izq" o "der" (llegó ${describir(u.volado)})`);
      }
      if (u.caja !== undefined) caja(r, `${p}.caja`, u.caja);
      if (u.nota !== undefined) texto(r, `${p}.nota`, u.nota, MAX_TEXTO, true);
      if (u.anexos !== undefined && lista(r, `${p}.anexos`, u.anexos)) {
        u.anexos.forEach((a, j) => {
          const pa = `${p}.anexos[${j}]`;
          if (!esObjeto(a)) {
            r.agregar(pa, "debe ser un objeto { rol, x, y?, z }");
            return;
          }
          soloClaves(r, pa, a, ["rol", "x", "y", "z"]);
          if (typeof a.rol !== "string" || !ROLES_ANEXO.includes(a.rol)) {
            r.agregar(`${pa}.rol`, `debe ser uno de ${ROLES_ANEXO.join(", ")} (llegó ${describir(a.rol)})`);
          }
          if ("x" in a) rango(r, `${pa}.x`, a.x);
          else r.agregar(`${pa}.x`, "falta");
          if (a.y !== undefined) rango(r, `${pa}.y`, a.y);
          if (typeof a.z === "number") numero(r, `${pa}.z`, a.z);
          else if ("z" in a) rango(r, `${pa}.z`, a.z);
          else r.agregar(`${pa}.z`, "falta");
        });
      }
    }
  }

  // --- espacios comunes ---------------------------------------------------
  if (entrada.espacios_comunes !== undefined && lista(r, "espacios_comunes", entrada.espacios_comunes)) {
    const ids = new Set<string>();
    entrada.espacios_comunes.forEach((e, i) => {
      const p = `espacios_comunes[${i}]`;
      if (!esObjeto(e)) {
        r.agregar(p, "debe ser un objeto { id, nombre, nivel, … }");
        return;
      }
      soloClaves(r, p, e, ["id", "nombre", "cuerpo", "nivel", "sub", "tipo", "caja", "desfase"]);
      if (texto(r, `${p}.id`, e.id, 40)) {
        if (ids.has(e.id)) r.agregar(`${p}.id`, `espacio duplicado ("${e.id}")`);
        ids.add(e.id);
      }
      texto(r, `${p}.nombre`, e.nombre, 160, true);
      if (e.sub !== undefined) texto(r, `${p}.sub`, e.sub, 80, true);
      if (e.cuerpo !== undefined && texto(r, `${p}.cuerpo`, e.cuerpo, 40) && !cuerposValidos.has(e.cuerpo)) {
        r.agregar(`${p}.cuerpo`, `el cuerpo "${e.cuerpo}" no existe en "cuerpos"`);
      }
      if (entero(r, `${p}.nivel`, e.nivel) && !nivelesValidos.has(e.nivel)) {
        r.agregar(`${p}.nivel`, `el nivel ${e.nivel} no existe en "niveles"`);
      }
      if (e.tipo !== undefined && (typeof e.tipo !== "string" || !TIPOS_ESPACIO.includes(e.tipo))) {
        r.agregar(`${p}.tipo`, `debe ser uno de ${TIPOS_ESPACIO.join(", ")} (llegó ${describir(e.tipo)})`);
      }
      if (e.caja !== undefined) caja(r, `${p}.caja`, e.caja);
      if (e.desfase !== undefined) numero(r, `${p}.desfase`, e.desfase);
    });
  }

  // --- contexto -----------------------------------------------------------
  if (entrada.contexto !== undefined) {
    const c = entrada.contexto;
    if (!esObjeto(c)) r.agregar("contexto", "debe ser un objeto");
    else {
      soloClaves(r, "contexto", c, ["predio", "calles", "arbolado", "perfiles", "ejes"]);
      if (c.predio !== undefined) puntos(r, "contexto.predio", c.predio, 3);
      if (c.calles !== undefined && lista(r, "contexto.calles", c.calles)) {
        c.calles.forEach((k, i) => {
          const p = `contexto.calles[${i}]`;
          if (!esObjeto(k)) {
            r.agregar(p, "debe ser un objeto { nombre, en, rumbo? }");
            return;
          }
          soloClaves(r, p, k, ["nombre", "en", "rumbo"]);
          if (texto(r, `${p}.nombre`, k.nombre, 120) && /\$|\d{1,3}(?:,\d{3})+/.test(k.nombre)) {
            r.agregar(`${p}.nombre`, "no puede llevar $ ni números con separador de miles: las cifras viven en la base");
          }
          punto(r, `${p}.en`, k.en);
          if (k.rumbo !== undefined) numero(r, `${p}.rumbo`, k.rumbo);
        });
      }
      if (c.arbolado !== undefined) {
        const a = c.arbolado;
        if (!esObjeto(a)) r.agregar("contexto.arbolado", "debe ser un objeto { puntos?, hilera? }");
        else {
          soloClaves(r, "contexto.arbolado", a, ["puntos", "hilera"]);
          if (a.puntos !== undefined) puntos(r, "contexto.arbolado.puntos", a.puntos, 1);
          if (a.hilera !== undefined) {
            const h = a.hilera;
            if (!esObjeto(h)) r.agregar("contexto.arbolado.hilera", "debe ser un objeto { z, x0, x1, cada }");
            else {
              soloClaves(r, "contexto.arbolado.hilera", h, ["z", "x0", "x1", "cada"]);
              numero(r, "contexto.arbolado.hilera.z", h.z);
              numero(r, "contexto.arbolado.hilera.x0", h.x0);
              numero(r, "contexto.arbolado.hilera.x1", h.x1);
              positivo(r, "contexto.arbolado.hilera.cada", h.cada);
            }
          }
        }
      }
      if (c.perfiles !== undefined && lista(r, "contexto.perfiles", c.perfiles)) {
        const ids = new Set<string>();
        c.perfiles.forEach((pf, i) => {
          const p = `contexto.perfiles[${i}]`;
          if (!esObjeto(pf)) {
            r.agregar(p, "debe ser un objeto { id, puntos }");
            return;
          }
          soloClaves(r, p, pf, ["id", "puntos"]);
          if (texto(r, `${p}.id`, pf.id, 40)) {
            if (ids.has(pf.id)) r.agregar(`${p}.id`, `perfil duplicado ("${pf.id}")`);
            ids.add(pf.id);
          }
          puntos(r, `${p}.puntos`, pf.puntos, 2);
        });
      }
      if (c.ejes !== undefined) {
        if (!esObjeto(c.ejes)) r.agregar("contexto.ejes", "debe ser un objeto nombre → coordenada");
        else {
          for (const [k, v] of Object.entries(c.ejes)) {
            if (!/^[0-9A-Za-z']{1,6}$/.test(k)) {
              r.agregar(`contexto.ejes["${k}"]`, "el nombre del eje debe ser de 1 a 6 letras, dígitos o comillas simples (1, 10', A)");
            } else if (CLAVES_COMERCIALES.has(k.toLowerCase())) {
              r.agregar(`contexto.ejes["${k}"]`, "es un dato comercial y no va en la geometría");
            }
            numero(r, `contexto.ejes["${k}"]`, v);
          }
        }
      }
    }
  }

  // --- medios -------------------------------------------------------------
  if (entrada.medios !== undefined) {
    const m = entrada.medios;
    if (!esObjeto(m)) r.agregar("medios", "debe ser un objeto");
    else {
      soloClaves(r, "medios", m, ["portada", "galeria", "vistas"]);
      if (m.portada !== undefined) ruta(r, "medios.portada", m.portada);
      if (m.galeria !== undefined && lista(r, "medios.galeria", m.galeria)) {
        m.galeria.forEach((g, i) => {
          const p = `medios.galeria[${i}]`;
          if (!esObjeto(g)) {
            r.agregar(p, "debe ser un objeto { ruta, pie? }");
            return;
          }
          soloClaves(r, p, g, ["ruta", "pie"]);
          ruta(r, `${p}.ruta`, g.ruta);
          if (g.pie !== undefined) texto(r, `${p}.pie`, g.pie, 160, true);
        });
      }
      if (m.vistas !== undefined && lista(r, "medios.vistas", m.vistas)) {
        const ids = new Set<string>();
        m.vistas.forEach((v, i) => {
          const p = `medios.vistas[${i}]`;
          if (!esObjeto(v)) {
            r.agregar(p, "debe ser un objeto { id, ruta, nivel?, cuerpos?, hacia?, pie? }");
            return;
          }
          soloClaves(r, p, v, ["id", "ruta", "nivel", "cuerpos", "hacia", "pie"]);
          if (texto(r, `${p}.id`, v.id, 40)) {
            if (ids.has(v.id)) r.agregar(`${p}.id`, `vista duplicada ("${v.id}")`);
            ids.add(v.id);
          }
          ruta(r, `${p}.ruta`, v.ruta);
          if (v.nivel !== undefined && entero(r, `${p}.nivel`, v.nivel) && !nivelesValidos.has(v.nivel)) {
            r.agregar(`${p}.nivel`, `el nivel ${v.nivel} no existe en "niveles"`);
          }
          if (v.cuerpos !== undefined && lista(r, `${p}.cuerpos`, v.cuerpos)) {
            v.cuerpos.forEach((c, j) => {
              if (texto(r, `${p}.cuerpos[${j}]`, c, 40) && !cuerposValidos.has(c)) {
                r.agregar(`${p}.cuerpos[${j}]`, `el cuerpo "${c}" no existe en "cuerpos"`);
              }
            });
          }
          if (v.hacia !== undefined) texto(r, `${p}.hacia`, v.hacia, 120, true);
          if (v.pie !== undefined) texto(r, `${p}.pie`, v.pie, 160, true);
        });
      }
    }
  }

  if (r.errores.length > 0) return { ok: false, errores: r.errores };
  return { ok: true, geometria: entrada as unknown as GeometriaFachada };
}

// ---------------------------------------------------------------------------
// Claves: normalización y cruce con las unidades de la base
// ---------------------------------------------------------------------------

/**
 * La clave tal como se compara: sin mayúsculas ni espacios de más.
 * ⚠️ Debe coincidir con `canonico.vigilar_clave_fachada` (migración 051):
 * `lower(btrim(regexp_replace(x, '\\s+', ' ', 'g')))`. Cambian juntas.
 */
export function normalizarClave(clave: string): string {
  return normalizar(clave);
}

/** El lugar de una unidad en la geometría, comparando la clave normalizada. */
export function lugarDeUnidad(geometria: GeometriaFachada, clave: string): UnidadGeo | null {
  const buscada = normalizar(clave);
  for (const [k, lugar] of Object.entries(geometria.unidades)) {
    if (normalizar(k) === buscada) return lugar;
  }
  return null;
}

/**
 * Cruce entre la geometría y las unidades de la vista (`v_fachada_unidades`):
 * `sin_lugar` son las claves de la vista que la geometría no ubica;
 * `sin_unidad`, los lugares de la geometría sin unidad en la base. Comparación
 * normalizada, como el validador; devuelve las claves como vinieron.
 */
export function cruzarClaves(
  geometria: GeometriaFachada,
  filas: readonly { clave: string | null }[],
): { sin_lugar: string[]; sin_unidad: string[]; repetidas: string[] } {
  const enGeometria = new Set(Object.keys(geometria.unidades).map(normalizar));
  const enBase = new Set<string>();
  const repetidas: string[] = [];
  const sin_lugar: string[] = [];
  for (const f of filas) {
    if (f.clave === null) continue;
    const n = normalizar(f.clave);
    // Dos unidades de la base con la misma clave normalizada: el trigger de la 051
    // lo impide, pero el cruce lo reporta por si la base trae algo anterior.
    if (enBase.has(n)) repetidas.push(f.clave);
    enBase.add(n);
    if (!enGeometria.has(n)) sin_lugar.push(f.clave);
  }
  const sin_unidad = Object.keys(geometria.unidades).filter((k) => !enBase.has(normalizar(k)));
  return { sin_lugar, sin_unidad, repetidas };
}
