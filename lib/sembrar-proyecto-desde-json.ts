import "server-only";

import { readFileSync } from "node:fs";
import { and, eq, inArray } from "drizzle-orm";

import { alcanceDeUsuarioId, insertarEn, seleccionarEn } from "./db/alcance.ts";
import { db } from "./db/index.ts";
import {
  organizacionesInCanonico,
  proyectosInCanonico,
  unidadesInCanonico,
  unidadesVentaInCanonico,
  unidadVentaComponenteInCanonico,
  usuariosInCanonico,
} from "./db/schema.ts";
import { idDeComprador } from "./sembrar-comun.ts";

/**
 * Da de alta un proyecto nuevo y su inventario de unidades desde un JSON de
 * onboarding — task 041, 12-oct-2026 (Rancho Las Águilas).
 *
 *   npm run proyecto:sembrar -- Desarrollo/plataforma/salida/onboarding_<proyecto>.json
 *
 * El JSON vive en `salida/` (gitignorado, regla 7): trae nombres de
 * compradores. Este archivo no sabe nada de ningún cliente; el formato es el
 * de `ArchivoOnboarding` y cada unidad carga su propio `fuente_ref` (regla 3).
 *
 * Por unidad escribe las tres filas del modelo: `unidades` (lo físico),
 * `unidades_venta` (lo que se vende) y el puente `unidad_venta_componente`.
 * Si el comprador no existe como tercero de la organización, lo crea con
 * `es_cliente`.
 *
 * Idempotente a medias, a propósito: si el proyecto ya existe lo reusa, y si
 * ya tiene unidades de venta se detiene sin tocar nada — no hay `eliminarEn()`.
 */

const ESTATUS = ["disponible", "apartada", "vendida", "escriturada", "finiquitada", "cancelada", "aportada"] as const;
const TIPOS_PROYECTO = ["residencial", "oficinas", "hotel", "comercial", "industrial", "usos_mixtos"] as const;
const FASES = ["preinversion", "desarrollo", "comercializacion", "estabilizado", "cerrado"] as const;
const DECIMAL = /^\d+(\.\d+)?$/;
const FECHA = /^\d{4}-\d{2}-\d{2}$/;

type UnidadOnboarding = {
  etiqueta: string;
  nivel: string | null;
  m2_interior: string;
  m2_exterior: string;
  precio_lista: string | null;
  estatus: (typeof ESTATUS)[number];
  cliente: string | null;
  fecha_venta: string | null;
  nota_legal: string | null;
  fuente_ref: Record<string, unknown>;
};

type ArchivoOnboarding = {
  organizacion_slug: string;
  proyecto: {
    slug: string;
    nombre: string;
    tipo: (typeof TIPOS_PROYECTO)[number];
    fase: (typeof FASES)[number];
    ubicacion: string | null;
    tour_virtual_url: string | null;
  };
  unidades: UnidadOnboarding[];
};

function exigir(condicion: boolean, mensaje: string): asserts condicion {
  if (!condicion) throw new Error(`JSON de onboarding inválido: ${mensaje}`);
}

function textoONulo(valor: unknown): valor is string | null {
  return valor === null || typeof valor === "string";
}

/** Falla rápido y con el renglón exacto; nada se escribe si algo no cuadra. */
function validar(crudo: unknown): ArchivoOnboarding {
  const a = crudo as ArchivoOnboarding;
  exigir(typeof a?.organizacion_slug === "string", "falta organizacion_slug");
  const p = a.proyecto;
  exigir(typeof p?.slug === "string" && /^[a-z0-9_]+$/.test(p.slug), "proyecto.slug debe ser [a-z0-9_]");
  exigir(typeof p.nombre === "string" && p.nombre.trim() !== "", "proyecto.nombre vacío");
  exigir(TIPOS_PROYECTO.includes(p.tipo), `proyecto.tipo "${p.tipo}" no existe`);
  exigir(FASES.includes(p.fase), `proyecto.fase "${p.fase}" no existe`);
  exigir(textoONulo(p.ubicacion), "proyecto.ubicacion");
  exigir(
    p.tour_virtual_url === null || (typeof p.tour_virtual_url === "string" && /^https:\/\/\S+$/.test(p.tour_virtual_url)),
    "proyecto.tour_virtual_url debe ser https://",
  );
  exigir(Array.isArray(a.unidades) && a.unidades.length > 0, "sin unidades");

  const vistas = new Set<string>();
  a.unidades.forEach((u, i) => {
    const donde = `unidades[${i}]`;
    exigir(typeof u.etiqueta === "string" && u.etiqueta.trim() !== "", `${donde}.etiqueta`);
    exigir(!vistas.has(u.etiqueta), `${donde}.etiqueta "${u.etiqueta}" repetida`);
    vistas.add(u.etiqueta);
    exigir(textoONulo(u.nivel), `${donde}.nivel`);
    exigir(DECIMAL.test(u.m2_interior) && DECIMAL.test(u.m2_exterior), `${donde} m² no decimal`);
    exigir(u.precio_lista === null || DECIMAL.test(u.precio_lista), `${donde}.precio_lista no decimal`);
    exigir(ESTATUS.includes(u.estatus), `${donde}.estatus "${u.estatus}"`);
    exigir(textoONulo(u.cliente) && textoONulo(u.nota_legal), `${donde} cliente/nota`);
    exigir(u.fecha_venta === null || FECHA.test(u.fecha_venta), `${donde}.fecha_venta`);
    exigir(typeof u.fuente_ref === "object" && u.fuente_ref !== null, `${donde}.fuente_ref obligatorio (regla 3)`);
  });
  return a;
}

async function main(): Promise<void> {
  const ruta = process.argv[2];
  if (!ruta) throw new Error("Uso: npm run proyecto:sembrar -- <ruta al JSON de onboarding>");
  const archivo = validar(JSON.parse(readFileSync(ruta, "utf-8")));
  const { proyecto: datos } = archivo;

  const [org] = await db
    .select({ id: organizacionesInCanonico.id })
    .from(organizacionesInCanonico)
    .where(eq(organizacionesInCanonico.slug, archivo.organizacion_slug))
    .limit(1);
  if (!org) throw new Error(`No existe la organización "${archivo.organizacion_slug}".`);

  // `proyectos` tampoco es `TablaAcotable` — es la raíz que define el alcance.
  const [existente] = await db
    .select({ id: proyectosInCanonico.id })
    .from(proyectosInCanonico)
    .where(and(eq(proyectosInCanonico.organizacionId, org.id), eq(proyectosInCanonico.slug, datos.slug)))
    .limit(1);
  const proyectoId =
    existente?.id ??
    (
      await db
        .insert(proyectosInCanonico)
        .values({
          organizacionId: org.id,
          slug: datos.slug,
          nombre: datos.nombre,
          tipo: datos.tipo,
          fase: datos.fase,
          ubicacion: datos.ubicacion,
          tourVirtualUrl: datos.tour_virtual_url,
        })
        .returning({ id: proyectosInCanonico.id })
    )[0]!.id;
  console.log(`${existente ? "Proyecto existente" : "Proyecto creado"}: ${datos.nombre} (${proyectoId})`);

  // Mismo criterio que los demás `sembrar-*`: owner o admin activo, que ya
  // alcanza el proyecto recién creado sin fila en `proyecto_acceso`.
  const [operador] = await db
    .select({ id: usuariosInCanonico.id, email: usuariosInCanonico.email })
    .from(usuariosInCanonico)
    .where(
      and(
        eq(usuariosInCanonico.organizacionId, org.id),
        inArray(usuariosInCanonico.rol, ["owner", "admin"]),
        eq(usuariosInCanonico.activo, true),
      ),
    )
    .limit(1);
  if (!operador) throw new Error(`No hay owner/admin activo en "${archivo.organizacion_slug}".`);
  const alcance = await alcanceDeUsuarioId(operador.id);
  if (!alcance?.proyectoIds.includes(proyectoId)) {
    throw new Error(`${operador.email} no alcanza el proyecto "${datos.slug}".`);
  }

  const yaHay = await seleccionarEn(alcance, unidadesVentaInCanonico, eq(unidadesVentaInCanonico.proyectoId, proyectoId));
  if (yaHay.length > 0) {
    console.log(`Ya hay ${yaHay.length} unidades de venta; no se toca nada.`);
    return;
  }

  // Los compradores se resuelven todos ANTES de la primera unidad: si uno
  // falla, no queda inventario a medias (el script no corre en transacción y
  // la guarda de arriba no deja re-sembrar sobre unidades ya escritas).
  const clientes = new Map<string, string>();
  for (const nombre of new Set(archivo.unidades.flatMap((u) => (u.cliente ? [u.cliente] : [])))) {
    clientes.set(nombre, await idDeComprador(org.id, nombre));
  }

  for (const u of archivo.unidades) {
    const clienteId = u.cliente ? clientes.get(u.cliente)! : null;

    const [fisica] = await insertarEn(alcance, unidadesInCanonico, proyectoId, {
      etiqueta: u.etiqueta,
      tipo: "departamento",
      nivel: u.nivel,
      m2Interior: u.m2_interior,
      m2Exterior: u.m2_exterior,
    });
    const [venta] = await insertarEn(alcance, unidadesVentaInCanonico, proyectoId, {
      etiqueta: u.etiqueta,
      clienteId,
      precioLista: u.precio_lista,
      estatus: u.estatus,
      fechaVenta: u.fecha_venta,
      notaLegal: u.nota_legal,
      origen: "manual",
      fuenteRef: u.fuente_ref,
    });
    // El puente no tiene organizacion_id/proyecto_id propios: sus dos lados
    // ya pasaron por la frontera en las dos líneas de arriba.
    await db.insert(unidadVentaComponenteInCanonico).values({
      unidadVentaId: venta!.id as string,
      unidadId: fisica!.id as string,
    });
    console.log(`  ${u.etiqueta.padEnd(6)} ${u.estatus.padEnd(10)} ${u.precio_lista ?? "sin precio"}`);
  }
  console.log(`\nSembradas ${archivo.unidades.length} unidades en "${datos.nombre}".`);
}

main()
  .then(() => process.exit(0))
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
