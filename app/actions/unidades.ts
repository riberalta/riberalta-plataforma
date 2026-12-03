"use server";

import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { actualizarEn, seleccionarEn } from "@/lib/db/alcance";
import { unidadesVentaInCanonico } from "@/lib/db/schema";
import { hoyIso } from "@/lib/formato";
import { escrituraBloqueada } from "@/lib/inventario";
import { todosUuid } from "@/lib/ids";
import { requiereSesion } from "@/lib/usuario";

/**
 * La primera escritura de la aplicación.
 *
 * Todo lo construido hasta este task lee. Aquí se captura a mano la fecha de
 * venta y la de escrituración de una unidad, que hoy están en null en las 30 de
 * Ahuehuetes —incluidas las 12 que ya figuran como `escriturada`—: una unidad se
 * vende un día y se escritura uno o dos años después, y el cliente tiene que
 * poder decir "ya se escrituró esta" sin esperar a que llegue un Excel.
 *
 * **Server Action y no route handler porque muta.** La exportación a CSV es lo
 * contrario —una lectura— y por eso vive en un route handler. Cada una en la
 * puerta que le toca.
 *
 * ---------------------------------------------------------------------------
 * La frontera, después del task 019
 * ---------------------------------------------------------------------------
 * **Ya no es RLS.** Antes esto corría con la cookie de sesión —clave anónima y
 * JWT— y la política `unidades_venta_actualizacion` de la migración 011 exigía
 * dos cosas: `proyecto_id in (proyectos_visibles())` y un rol de organización
 * que escriba. Ahora la conexión evita RLS, así que las dos las aplica
 * `actualizarEn()`, que es la única puerta de escritura a una tabla de proyecto.
 *
 * Lo que **no** cambió es cómo se lee el resultado: un `usuario` que apunte a
 * una unidad fuera de su alcance no recibe un error, recibe **cero filas**,
 * porque el `where` sencillamente no empata. De ahí que el resultado se mida
 * contando lo devuelto y no confiando en la ausencia de error. Con RLS eso era
 * una consecuencia de la cláusula `using`; ahora es una consecuencia del `and`.
 * El código que lo maneja es el mismo, y esa continuidad es deliberada.
 *
 * 🚨 **Un `where` incompleto aquí no devuelve de más: escribe de más.** Es la
 * razón de que la frontera de escritura no admita que el llamador la aporte.
 */

export type ResultadoGuardado =
  | { ok: true }
  | { ok: false; mensaje: string };

/** Un `date` de Postgres: día del calendario, sin hora y sin zona. */
const ISO = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Normaliza lo que llega del formulario.
 *
 * Un campo vacío es `null` y no una cadena vacía: **vaciar una fecha tiene que
 * poder hacerse.** Una fecha mal tecleada se corrige borrándola, y `null` es
 * además el estado normal de las 30 unidades de hoy.
 */
function comoFecha(valor: FormDataEntryValue | null): string | null | false {
  if (valor == null) return null;
  if (typeof valor !== "string") return false;

  const limpio = valor.trim();
  if (!limpio) return null;

  if (!ISO.test(limpio)) return false;

  // `2026-02-31` pasa el patrón y no existe. `Date.UTC` lo desborda a marzo, así
  // que se compara el resultado contra lo que entró.
  const [anio, mes, dia] = limpio.split("-").map(Number);
  const fecha = new Date(Date.UTC(anio, mes - 1, dia));
  const redondea =
    fecha.getUTCFullYear() === anio &&
    fecha.getUTCMonth() === mes - 1 &&
    fecha.getUTCDate() === dia;

  return redondea ? limpio : false;
}

/**
 * Guarda las dos fechas de una unidad de venta.
 *
 * Escribe **solo** esas dos columnas y `actualizado_por`. No toca `origen`
 * —documenta de dónde salió el precio de lista, y sobrescribirlo porque alguien
 * capturó una fecha borraría esa procedencia— ni `estatus`, que no se deriva de
 * una fecha. `actualizado_en` lo mantiene el trigger de la 004.
 */
export async function guardarFechasDeUnidad(
  _estadoPrevio: ResultadoGuardado | null,
  datos: FormData,
): Promise<ResultadoGuardado> {
  const { perfil: usuario, alcance } = await requiereSesion();

  const proyectoId = String(datos.get("proyectoId") ?? "");
  const unidadVentaId = String(datos.get("unidadVentaId") ?? "");

  if (!proyectoId || !unidadVentaId) {
    return { ok: false, mensaje: "Falta la unidad que se va a guardar." };
  }
  // Antes de tocar la base. Un id malformado en `eq(columna_uuid, valor)` no
  // devuelve cero filas: lanza `22P02`, y el `catch` de abajo se lo enseñaba al
  // usuario como "No se pudo guardar: invalid input syntax for type uuid".
  if (!todosUuid(proyectoId, unidadVentaId)) {
    return {
      ok: false,
      mensaje:
        "No se guardó nada: esta unidad no está dentro de los proyectos que alcanzas.",
    };
  }

  const fechaVenta = comoFecha(datos.get("fecha_venta"));
  const fechaEscrituraPedida = comoFecha(datos.get("fecha_escritura"));

  if (fechaVenta === false || fechaEscrituraPedida === false) {
    return { ok: false, mensaje: "Alguna de las fechas no existe en el calendario." };
  }

  // Task 044: una unidad que ya tiene fecha de escrituración está escriturada
  // y esa fecha no se cambia desde aquí. El formulario ya no manda el campo;
  // si llega de todos modos con otro valor (formulario manipulado), se
  // rechaza. Leer la fila pasa por la misma frontera que la escritura.
  let actual: { fechaEscritura: string | null; estatus: string } | undefined;
  try {
    [actual] = await seleccionarEn(
      alcance,
      unidadesVentaInCanonico,
      and(
        eq(unidadesVentaInCanonico.id, unidadVentaId),
        eq(unidadesVentaInCanonico.proyectoId, proyectoId),
      ),
    );
  } catch (error) {
    console.error(`[unidades] leer unidad ${unidadVentaId}`, error);
    return { ok: false, mensaje: "No se pudo guardar. Vuelve a intentarlo; si sigue, avísanos." };
  }
  if (!actual) {
    return {
      ok: false,
      mensaje: "No se guardó nada: esta unidad no está dentro de los proyectos que alcanzas.",
    };
  }
  const escriturada = escrituraBloqueada(actual.estatus, actual.fechaEscritura);
  if (escriturada && datos.has("fecha_escritura") && fechaEscrituraPedida !== actual.fechaEscritura) {
    return {
      ok: false,
      mensaje: "La unidad ya está escriturada: su fecha de escrituración no se cambia desde aquí.",
    };
  }
  const fechaEscritura = escriturada ? actual.fechaEscritura : fechaEscrituraPedida;

  // Las tres validaciones viven aquí y no solo en el `<input type="date">`
  // porque un input es una sugerencia: se le puede quitar el atributo desde el
  // navegador, y esta acción es alcanzable sin pasar por el formulario. La
  // frontera de las reglas de negocio es el servidor.
  // Se compara texto contra texto: las dos cadenas son ISO, y ISO ordena.
  const limite = hoyIso();

  if (fechaVenta && fechaVenta > limite) {
    return { ok: false, mensaje: "La fecha de venta no puede estar en el futuro." };
  }
  // Bloqueada: la fecha guardada no se valida como captura nueva — una
  // escrituración ya registrada no debe impedir corregir la fecha de venta.
  if (!escriturada && fechaEscritura && fechaEscritura > limite) {
    return {
      ok: false,
      mensaje: "La fecha de escrituración no puede estar en el futuro.",
    };
  }
  if (fechaVenta && fechaEscritura && fechaEscritura < fechaVenta) {
    return {
      ok: false,
      mensaje: "La escrituración no puede ser anterior a la venta.",
    };
  }

  // El `eq(proyectoId)` NO es la frontera —esa la pone `actualizarEn()` con el
  // alcance—: es lo que impide escribir una unidad del proyecto B desde la
  // pantalla del A para quien alcanza los dos. Misma razón que en las lecturas.
  let escritas: { id: unknown }[];
  try {
    escritas = await actualizarEn(
      alcance,
      unidadesVentaInCanonico,
      {
        fechaVenta,
        // Bloqueada: la columna ni se toca (sin ventana leer-luego-escribir).
        ...(escriturada ? {} : { fechaEscritura }),
        actualizadoPor: usuario.id,
      },
      and(
        eq(unidadesVentaInCanonico.id, unidadVentaId),
        eq(unidadesVentaInCanonico.proyectoId, proyectoId),
      ),
    );
  } catch (error) {
    // El detalle al log, no al navegador: el mensaje de `exigirRolQueEscribe()`
    // está escrito para quien programa ("revisa la guarda de la pantalla") y el
    // de Postgres trae nombres de columna. Ninguno le sirve a la contadora.
    console.error(`[unidades] guardar fechas de ${unidadVentaId}`, error);
    return {
      ok: false,
      mensaje: "No se pudo guardar. Vuelve a intentarlo; si sigue, avísanos.",
    };
  }

  // Cero filas es el caso importante: sin error, sin cambio. O el id no existe,
  // o el proyecto está fuera del alcance de quien pulsó el botón. Devolver
  // "guardado" aquí sería la peor clase de mentira, porque el usuario recargaría
  // y vería su captura desaparecida.
  if (escritas.length === 0) {
    return {
      ok: false,
      mensaje:
        "No se guardó nada: esta unidad no está dentro de los proyectos que alcanzas.",
    };
  }

  // El detalle y la tabla leen las mismas columnas; sin esto las dos seguirían
  // mostrando el valor viejo hasta la próxima navegación completa.
  revalidatePath(`/proyectos/${proyectoId}/inventario`);
  revalidatePath(`/proyectos/${proyectoId}/inventario/${unidadVentaId}`);

  return { ok: true };
}
