/**
 * Distribución de las unidades en la fachada — task 066, Fase 5.
 *
 * Funciones puras que toman la geometría (dónde va cada clave) y las unidades
 * de `lectura.v_fachada_unidades` (qué es cada una) y devuelven POSICIONES: en
 * qué cuerpo y nivel va cada unidad y cuánto mide de ancho. La pantalla solo
 * dibuja lo que sale de aquí.
 *
 * 🚨 No hay cifras financieras en este archivo. Los m² de contrato se usan como
 * PROPORCIÓN para repartir el ancho de una fila (una unidad de 90 m² se dibuja
 * más ancha que una de 45); ninguno se muestra ni se suma para mostrarlo. Los
 * montos, el estatus y el % cobrado viajan intactos en las unidades.
 *
 * Archivo puro, sin enums: corre con `node --experimental-strip-types`.
 */

import { aNumero } from "./capas.ts";
import { normalizarClave } from "./geometria.ts";
import type { CuerpoGeo, GeometriaFachada, UnidadGeo } from "./geometria.ts";

/** Lo que se necesita de una unidad para ubicarla. El resto de sus campos viaja sin tocarse. */
export type UnidadUbicable = {
  clave: string | null;
  m2Interior: string | number | null;
  m2Exterior: string | number | null;
  /** Su lugar en la geometría (`fachadaConUnidades` lo empareja por clave normalizada). */
  lugar: UnidadGeo | null;
};

export type UnidadEnFila<T> = { unidad: T; clave: string; lugar: UnidadGeo };
export type FilaDeNivel<T> = { nivel: number; etiqueta: string; unidades: UnidadEnFila<T>[] };
export type CuerpoDistribuido<T> = { cuerpo: CuerpoGeo; filas: FilaDeNivel<T>[] };

/** "N3", "S1" (sótano) o la etiqueta que traiga la geometría. */
export function etiquetaDeNivel(geometria: GeometriaFachada, nivel: number): string {
  const n = geometria.niveles.find((x) => x.nivel === nivel);
  if (n?.etiqueta) return n.etiqueta;
  return nivel < 0 ? `S${-nivel}` : `N${nivel}`;
}

/**
 * Reparte las unidades por cuerpo y nivel. Los niveles van de arriba abajo (como
 * se lee un alzado) y, dentro del nivel, por `orden` y luego por clave.
 *
 *  - Una unidad sin clave o sin lugar no se dibuja (la pantalla la avisa con
 *    `cruzarClaves`).
 *  - Si dos unidades de la base chocan al normalizar su clave, se dibuja la
 *    primera: la segunda ocuparía el mismo lugar.
 *  - Un cuerpo con `niveles` solo tiene esas filas (cuerpos escalonados); sin
 *    `niveles` tiene todos los de la geometría.
 */
export function distribuirPorCuerpoYNivel<T extends UnidadUbicable>(
  geometria: GeometriaFachada,
  unidades: readonly T[],
): CuerpoDistribuido<T>[] {
  const vistas = new Set<string>();
  const porLugar = new Map<string, UnidadEnFila<T>[]>();
  for (const unidad of unidades) {
    if (unidad.clave === null || unidad.lugar === null) continue;
    const norm = normalizarClave(unidad.clave);
    if (vistas.has(norm)) continue;
    vistas.add(norm);
    const llave = `${unidad.lugar.cuerpo}|${unidad.lugar.nivel}`;
    const fila = porLugar.get(llave) ?? [];
    fila.push({ unidad, clave: unidad.clave, lugar: unidad.lugar });
    porLugar.set(llave, fila);
  }

  return geometria.cuerpos.map((cuerpo) => {
    const niveles = [...new Set(cuerpo.niveles ?? geometria.niveles.map((n) => n.nivel))].sort((a, b) => b - a);
    const filas = niveles.map((nivel) => {
      const en = (porLugar.get(`${cuerpo.id}|${nivel}`) ?? []).slice().sort(
        (a, b) => (a.lugar.orden ?? 0) - (b.lugar.orden ?? 0) || a.clave.localeCompare(b.clave, "es"),
      );
      return { nivel, etiqueta: etiquetaDeNivel(geometria, nivel), unidades: en };
    });
    return { cuerpo, filas };
  });
}

// ---------------------------------------------------------------------------
// Anchos por m²
// ---------------------------------------------------------------------------

export type CeldaMedida<T> = {
  unidad: T;
  /** Sin m² interiores registrados: su ancho es el promedio de las demás, no el suyo. */
  aproximada: boolean;
  clave: string;
  lugar: UnidadGeo;
  /** Posición y ancho del cuerpo de la unidad, y del volado (terraza). Mismas unidades que `escala`. */
  x: number;
  w: number;
  vx: number;
  vw: number;
};
export type FilaMedida<T> = { nivel: number; etiqueta: string; celdas: CeldaMedida<T>[] };
export type CuerpoMedido<T> = { cuerpo: CuerpoGeo; filas: FilaMedida<T>[]; ancho: number };

/** ¿La unidad no tiene m² interiores válidos (su ancho en el alzado es aproximado)? */
export function anchoAproximado(m2Interior: string | number | null): boolean {
  return positivo(m2Interior) === null;
}

/** El m² de contrato como proporción; null, vacío o ≤ 0 no es dato. */
function positivo(v: string | number | null): number | null {
  const n = aNumero(v);
  return n !== null && n > 0 ? n : null;
}

/**
 * Mide cada cuerpo en m² (interiores como ancho, exteriores como volado).
 * Una unidad sin m² toma el promedio de las que sí tienen; sin ninguna, 1 (todas iguales).
 * Alineación por `ancla`: "izq" y "der" pegan las filas a ese paño; sin ancla se centran.
 * Cada cuerpo queda desplazado para que su punto más a la izquierda (incluido un volado) sea 0.
 */
export function medirEnM2<T extends UnidadUbicable>(
  distribuido: readonly CuerpoDistribuido<T>[],
): CuerpoMedido<T>[] {
  const interiores: number[] = [];
  for (const c of distribuido) {
    for (const f of c.filas) {
      for (const u of f.unidades) {
        const m = positivo(u.unidad.m2Interior);
        if (m !== null) interiores.push(m);
      }
    }
  }
  const promedio = interiores.length > 0 ? interiores.reduce((a, b) => a + b, 0) / interiores.length : 1;

  return distribuido.map(({ cuerpo, filas }) => {
    const anchos = filas.map((f) => f.unidades.map((u) => positivo(u.unidad.m2Interior) ?? promedio));
    const base = Math.max(0, ...anchos.map((fila) => fila.reduce((a, b) => a + b, 0)));

    const medidas: FilaMedida<T>[] = filas.map((f, i) => {
      const fila = anchos[i]!;
      const total = fila.reduce((a, b) => a + b, 0);
      let x = cuerpo.ancla === "izq" ? 0 : cuerpo.ancla === "der" ? base - total : (base - total) / 2;
      const celdas = f.unidades.map((u, j) => {
        const w = fila[j]!;
        const vw = u.lugar.volado ? (positivo(u.unidad.m2Exterior) ?? 0) : 0;
        const vx = u.lugar.volado === "izq" ? x - vw : x + w;
        const celda: CeldaMedida<T> = {
          unidad: u.unidad,
          aproximada: anchoAproximado(u.unidad.m2Interior),
          clave: u.clave,
          lugar: u.lugar,
          x,
          w,
          vx,
          vw,
        };
        x += w;
        return celda;
      });
      return { nivel: f.nivel, etiqueta: f.etiqueta, celdas };
    });

    let min = Infinity;
    let max = -Infinity;
    for (const f of medidas) {
      for (const c of f.celdas) {
        min = Math.min(min, c.x, c.vw > 0 ? c.vx : c.x);
        max = Math.max(max, c.x + c.w, c.vw > 0 ? c.vx + c.vw : c.x + c.w);
      }
    }
    if (!Number.isFinite(min)) return { cuerpo, filas: medidas, ancho: 0 };
    for (const f of medidas) {
      for (const c of f.celdas) {
        c.x -= min;
        c.vx -= min;
      }
    }
    return { cuerpo, filas: medidas, ancho: max - min };
  });
}

/**
 * Lo mismo en píxeles, con UNA escala para todos los cuerpos (el más ancho ocupa
 * `anchoPx`): dos torres con unidades del mismo tamaño se ven igual de anchas.
 */
export function anchosPorM2<T extends UnidadUbicable>(
  distribuido: readonly CuerpoDistribuido<T>[],
  anchoPx: number,
): { escala: number; cuerpos: CuerpoMedido<T>[] } {
  const medidos = medirEnM2(distribuido);
  const mayor = Math.max(0, ...medidos.map((c) => c.ancho));
  const escala = mayor > 0 ? anchoPx / mayor : 1;
  const cuerpos = medidos.map((c) => ({
    cuerpo: c.cuerpo,
    ancho: c.ancho * escala,
    filas: c.filas.map((f) => ({
      nivel: f.nivel,
      etiqueta: f.etiqueta,
      celdas: f.celdas.map((x) => ({
        ...x,
        x: x.x * escala,
        w: x.w * escala,
        vx: x.vx * escala,
        vw: x.vw * escala,
      })),
    })),
  }));
  return { escala, cuerpos };
}

// ---------------------------------------------------------------------------
// Escena 3D
// ---------------------------------------------------------------------------

const ALTURA_POR_OMISION = 3;

/** Base y alto en metros de cada nivel. 0 = banqueta; los sótanos quedan en negativo. */
export function alturasDeNiveles(geometria: GeometriaFachada): Map<number, { base: number; alto: number }> {
  const alto = (n: { altura?: number }) => n.altura ?? geometria.altura_nivel ?? ALTURA_POR_OMISION;
  const orden = [...geometria.niveles].sort((a, b) => a.nivel - b.nivel);
  const res = new Map<number, { base: number; alto: number }>();

  // Hacia arriba desde el primer nivel ≥ 1 (o desde el más alto si todo es ≤ 0).
  const sobre = orden.filter((n) => n.nivel >= 1);
  let y = 0;
  for (const n of sobre) {
    const base = n.npt ?? y;
    res.set(n.nivel, { base, alto: alto(n) });
    y = base + alto(n);
  }
  // Hacia abajo desde la banqueta.
  y = sobre.length > 0 ? (res.get(sobre[0]!.nivel)?.base ?? 0) : 0;
  for (const n of orden.filter((x) => x.nivel < 1).reverse()) {
    const h = alto(n);
    const base = n.npt ?? y - h;
    res.set(n.nivel, { base, alto: h });
    y = base;
  }
  return res;
}

export type CajaEscena = {
  clave: string;
  x: [number, number];
  y: [number, number];
  z: [number, number];
};
/** Un cuerpo con su origen y giro en el plano; sus cajas van en coordenadas locales. */
export type CuerpoEscena = { id: string; nombre: string; origen: [number, number]; giro: number; cajas: CajaEscena[] };

const FONDO_POR_OMISION = 10;
const SEPARACION = 6;

/**
 * Las cajas 3D. Una unidad con `caja` en la geometría la usa tal cual (en el
 * plano, origen 0). Sin `caja`, y con `planta` en su cuerpo, se arma sobre la
 * planta: el ancho en metros es m² ÷ fondo (así ancho × fondo = m²) y ocupa todo
 * el fondo; `planta.x/z` es la esquina del cuerpo y `giro` va en grados.
 * Sin ninguno de los dos, los cuerpos se forman en fila.
 */
export function escenaDe<T extends UnidadUbicable>(
  geometria: GeometriaFachada,
  distribuido: readonly CuerpoDistribuido<T>[],
): CuerpoEscena[] {
  const alturas = alturasDeNiveles(geometria);
  const medidos = medirEnM2(distribuido);
  const salida: CuerpoEscena[] = [];
  // Los cuerpos sin planta se forman en fila a la derecha de los que sí la traen.
  let cursor = Math.max(
    0,
    ...geometria.cuerpos.flatMap((c) => (c.planta ? [Math.max(c.planta.x, c.planta.z) + Math.max(c.planta.frente, c.planta.fondo) + SEPARACION] : [])),
  );

  for (const m of medidos) {
    const { cuerpo } = m;
    const fondo = cuerpo.planta?.fondo ?? FONDO_POR_OMISION;
    const conPlanta = cuerpo.planta !== undefined;
    const origen: [number, number] = conPlanta ? [cuerpo.planta!.x, cuerpo.planta!.z] : [cursor, 0];
    const propias: CajaEscena[] = [];
    const derivadas: CajaEscena[] = [];
    for (const f of m.filas) {
      const nivel = alturas.get(f.nivel);
      if (!nivel) continue;
      for (const c of f.celdas) {
        const y: [number, number] = [nivel.base, nivel.base + nivel.alto];
        if (c.lugar.caja) {
          const cj = c.lugar.caja;
          propias.push({ clave: c.clave, x: cj.x, y: cj.y ?? y, z: cj.z });
        } else {
          derivadas.push({ clave: c.clave, x: [c.x / fondo, (c.x + c.w) / fondo], y, z: [0, fondo] });
        }
      }
    }
    if (propias.length > 0) {
      salida.push({ id: `${cuerpo.id}:plano`, nombre: cuerpo.nombre, origen: [0, 0], giro: 0, cajas: propias });
    }
    if (derivadas.length > 0) {
      salida.push({ id: cuerpo.id, nombre: cuerpo.nombre, origen, giro: cuerpo.planta?.giro ?? 0, cajas: derivadas });
      if (!conPlanta) cursor += m.ancho / fondo + SEPARACION;
    }
  }
  return salida;
}
