import "server-only";

import { readFileSync } from "node:fs";
import { and, eq, inArray, isNull, like } from "drizzle-orm";
import XLSX from "xlsx";

import { alcanceDeUsuarioId, actualizarEn, insertarEn, seleccionarEn } from "./db/alcance.ts";
import { db } from "./db/index.ts";
import {
  organizacionesInCanonico,
  pagosRecibidosInCanonico,
  proyectosInCanonico,
  tercerosInCanonico,
  unidadesInCanonico,
  unidadesVentaInCanonico,
  unidadVentaComponenteInCanonico,
  usuariosInCanonico,
} from "./db/schema.ts";

/**
 * Siembra el inventario de unidades de San Jerónimo — task 013 Fase 6,
 * 3-sep-2026.
 *
 *   npm run inventario:sembrar-san-jeronimo
 *
 * ---------------------------------------------------------------------------
 * De dónde sale cada cosa, y qué es reconstruido — decisión de Alex, 3-sep-2026
 * ---------------------------------------------------------------------------
 * `canonico.unidades_venta` de San Jerónimo tenía 0 filas: nunca se cargó una
 * lista de precios. Al investigar por qué, resultó que SÍ existe el dato real:
 * la plantilla que mandó Manuel (`Modelo Financiero Riberalta.xlsx`, la que
 * generó los 30 archivos sintéticos — ver `pruebas_fixtures/
 * generar_san_jeronimo_sintetico.py`) trae 100 unidades con precio real de
 * lista en la hoja "Lista de Precios" ($1,082,278,800.00 en total). Ese
 * generador YA tenía un plan de ventas aprobado por Manuel por WhatsApp
 * (100% vendido al mes 30: 30 unidades en preventa meses 1-6, 70 repartidas
 * parejo en los meses 7-30) y, al escribir los pagos, nombró a cada cliente
 * literalmente "Cliente Unidad {N}" — esos 100 terceros YA están en
 * producción, ligados a los 1,630 pagos reales que ya reconcilian al centavo.
 *
 * Lo que este script hace es **leer esos tres datos ya reales** (precio de
 * la plantilla, m² de la plantilla, terceros ya cargados) y tender el puente
 * que nunca se construyó: crear la unidad física, la unidad de venta, y
 * ligar cada pago existente a su unidad por el nombre del cliente.
 *
 * **`origen = 'reconstruido'`, no 'excel'.** El precio y los m² sí son
 * literales de la plantilla — pero la liga "Cliente Unidad N" → unidad N es
 * una convención de nombres que fijó el generador, no una celda que diga
 * "unidad X le pertenece a Y". Es la misma clase de decisión que ya tiene
 * precedente en `unidades_venta.origen` (`check` permite 'reconstruido')
 * y en el $22,000/m² del proforma (`lib/sembrar-proforma.ts`) — un número
 * real, aplicado con un criterio explícito, documentado en `fuente_ref`.
 *
 * `canal` se deja en 'propia' para las 100: ninguna fuente (ni la plantilla
 * ni el generador) distingue broker de venta directa para San Jerónimo.
 *
 * ---------------------------------------------------------------------------
 * Idempotente por `unique(proyecto_id, etiqueta)`
 * ---------------------------------------------------------------------------
 * Igual que `sembrar-proforma.ts`: si ya existe una unidad de venta para este
 * proyecto, el script se detiene sin tocar nada.
 */

const TEMPLATE =
  "/Users/alexrojas/Downloads/Modelo Financiero Riberalta.xlsx";

/** Fila de totales de "Lista de Precios": columna B ("Unidades") deja de ser null ahí. */
function esFilaDeTotales(fila: unknown[]): boolean {
  return fila[1] != null;
}

type UnidadDeLista = {
  numero: number;
  m2Interior: number;
  m2Exterior: number;
  precio: number;
};

/** Misma lectura que `generar_san_jeronimo_sintetico.py::__main__` — incluido el corte en la fila de totales. */
function leerListaDePrecios(rutaArchivo: string): UnidadDeLista[] {
  const libro = XLSX.read(readFileSync(rutaArchivo), { type: "buffer" });
  const hoja = libro.Sheets["Lista de Precios"];
  if (!hoja) {
    throw new Error(`"${rutaArchivo}" no tiene la hoja "Lista de Precios".`);
  }

  const filas = XLSX.utils.sheet_to_json(hoja, {
    header: 1,
    raw: true,
    defval: null,
  }) as unknown[][];

  const unidades: UnidadDeLista[] = [];
  // Datos desde la fila 5 (índice 4) — igual que `min_row=5` del generador.
  for (let i = 4; i < filas.length; i++) {
    const fila = filas[i]!;
    if (esFilaDeTotales(fila)) break;
    const numero = fila[2];
    if (numero == null) continue;
    const precio = fila[12] ?? fila[10];
    if (typeof numero !== "number" || typeof precio !== "number") {
      throw new Error(
        `Fila ${i} de "Lista de Precios" trae unidad ${JSON.stringify(numero)} ` +
          `sin precio numérico (col M "Precio con Descuento" ni col K "Precio").`,
      );
    }
    unidades.push({
      numero,
      m2Interior: typeof fila[3] === "number" ? fila[3] : 0,
      m2Exterior: typeof fila[4] === "number" ? fila[4] : 0,
      precio,
    });
  }
  return unidades;
}

async function main(): Promise<void> {
  const proyectoSlug = process.argv[2] ?? "san_jeronimo";
  const orgSlug = process.argv[3] ?? "riberalta";

  const [org] = await db
    .select({ id: organizacionesInCanonico.id })
    .from(organizacionesInCanonico)
    .where(eq(organizacionesInCanonico.slug, orgSlug))
    .limit(1);
  if (!org) throw new Error(`No existe ninguna organización con slug "${orgSlug}".`);

  const [proyecto] = await db
    .select({ id: proyectosInCanonico.id })
    .from(proyectosInCanonico)
    .where(
      and(
        eq(proyectosInCanonico.organizacionId, org.id),
        eq(proyectosInCanonico.slug, proyectoSlug),
      ),
    )
    .limit(1);
  if (!proyecto) throw new Error(`No existe ningún proyecto "${proyectoSlug}" en "${orgSlug}".`);

  // Mismo criterio que `sembrar-proforma.ts`: owner o admin, activo.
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
  if (!operador) {
    throw new Error(`No hay ningún usuario "owner"/"admin" activo en "${orgSlug}".`);
  }

  const alcance = await alcanceDeUsuarioId(operador.id);
  if (!alcance || !alcance.proyectoIds.includes(proyecto.id)) {
    throw new Error(`${operador.email} no alcanza el proyecto "${proyectoSlug}".`);
  }

  const yaExiste = await seleccionarEn(
    alcance,
    unidadesVentaInCanonico,
    eq(unidadesVentaInCanonico.proyectoId, proyecto.id),
  );
  if (yaExiste.length > 0) {
    console.log(
      `Ya hay ${yaExiste.length} unidades de venta para "${proyectoSlug}". ` +
        "No se toca — no hay eliminarEn(), borra a mano si quieres resembrar.",
    );
    return;
  }

  const unidadesDeLista = leerListaDePrecios(TEMPLATE);
  console.log(`Unidades leídas de "Lista de Precios": ${unidadesDeLista.length}`);
  const sumaPrecio = unidadesDeLista.reduce((acc, u) => acc + u.precio, 0);
  console.log(`  suma de precio de lista: ${sumaPrecio.toFixed(2)}`);

  // Los 100 terceros "Cliente Unidad N" que el ETL ya creó al cargar
  // Conglomerado Ingresos — acotado a mano, `terceros` no es `TablaAcotable`
  // (solo tiene organizacion_id, no proyecto_id).
  const terceros = await db
    .select({ id: tercerosInCanonico.id, nombre: tercerosInCanonico.nombre })
    .from(tercerosInCanonico)
    .where(
      and(
        eq(tercerosInCanonico.organizacionId, org.id),
        like(tercerosInCanonico.nombre, "Cliente Unidad %"),
      ),
    );
  const tercerosPorNombre = new Map(terceros.map((t) => [t.nombre, t.id]));
  console.log(`Terceros "Cliente Unidad N" encontrados: ${terceros.length}`);

  // Fecha del primer pago real de cada cliente — no se recalcula el plan de
  // ventas del generador, se lee el dato que ya está cargado y reconciliado.
  // `pagos_recibidos` SÍ es `TablaAcotable`, así que se lee por la puerta
  // normal, no por el cliente crudo.
  const pagos = await seleccionarEn(
    alcance,
    pagosRecibidosInCanonico,
    eq(pagosRecibidosInCanonico.proyectoId, proyecto.id),
  );
  const primerPagoPorCliente = new Map<string, string>();
  for (const pago of pagos) {
    if (!pago.clienteId) continue;
    const actual = primerPagoPorCliente.get(pago.clienteId);
    if (!actual || pago.fechaRecibido < actual) {
      primerPagoPorCliente.set(pago.clienteId, pago.fechaRecibido);
    }
  }

  let creadas = 0;
  let pagosLigados = 0;

  for (const unidad of unidadesDeLista) {
    const etiqueta = `Unidad ${unidad.numero}`;
    const nombreCliente = `Cliente Unidad ${unidad.numero}`;
    const clienteId = tercerosPorNombre.get(nombreCliente);
    if (!clienteId) {
      throw new Error(
        `No existe el tercero "${nombreCliente}" — ¿se cargó Conglomerado ` +
          "Ingresos completo? Sin este tercero no hay a quién ligar la unidad.",
      );
    }
    const fechaVenta = primerPagoPorCliente.get(clienteId);
    if (!fechaVenta) {
      throw new Error(
        `"${nombreCliente}" no tiene ningún pago cargado en pagos_recibidos.`,
      );
    }

    const [unidadCreada] = await insertarEn(alcance, unidadesInCanonico, proyecto.id, {
      etiqueta,
      tipo: "departamento",
      m2Interior: unidad.m2Interior.toFixed(4),
      m2Exterior: unidad.m2Exterior.toFixed(4),
    });

    const [ventaCreada] = await insertarEn(alcance, unidadesVentaInCanonico, proyecto.id, {
      etiqueta,
      clienteId,
      precioLista: unidad.precio.toFixed(6),
      estatus: "vendida",
      canal: "propia",
      fechaVenta,
      origen: "reconstruido",
      fuenteRef: {
        precio_lista: `Lista de Precios!fila de la unidad ${unidad.numero}, "${TEMPLATE}"`,
        liga_cliente: `Convención del generador: tercero "${nombreCliente}" ↔ unidad ${unidad.numero} — sembrar-inventario-san-jeronimo.ts, 3-sep-2026`,
        fecha_venta: "MIN(pagos_recibidos.fecha_recibido) del cliente ligado — dato real, no recalculado del plan de ventas.",
      },
    });

    // `unidad_venta_componente` no es `TablaAcotable` (sin organizacion_id/
    // proyecto_id propios) — acotado a mano, mismo trato que `terceros`.
    await db.insert(unidadVentaComponenteInCanonico).values({
      unidadVentaId: ventaCreada!.id as string,
      unidadId: unidadCreada!.id as string,
    });

    const ligados = await actualizarEn(
      alcance,
      pagosRecibidosInCanonico,
      { unidadVentaId: ventaCreada!.id as string },
      eq(pagosRecibidosInCanonico.clienteId, clienteId),
      eq(pagosRecibidosInCanonico.proyectoId, proyecto.id),
      isNull(pagosRecibidosInCanonico.unidadVentaId),
    );
    pagosLigados += ligados.length;
    creadas++;
  }

  console.log(`\nSembradas ${creadas} unidades de venta para "${proyectoSlug}".`);
  console.log(`Pagos ligados a su unidad: ${pagosLigados}`);
}

main()
  .then(() => process.exit(0))
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
