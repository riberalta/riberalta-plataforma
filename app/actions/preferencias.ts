"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";

export type Modo = "dark" | "light";

/** Un año. La preferencia es del usuario, no de la sesión. */
const UN_ANIO_EN_SEGUNDOS = 31_536_000;

const opcionesDeCookie = {
  path: "/",
  maxAge: UN_ANIO_EN_SEGUNDOS,
  sameSite: "lax",
  // El modo lo lee el layout del servidor y también lo escribe el botón en el
  // cliente para responder al instante, así que no puede ser httpOnly.
  httpOnly: false,
  secure: process.env.NODE_ENV === "production",
} as const;

export async function alternarModo(modo: Modo): Promise<void> {
  if (modo !== "dark" && modo !== "light") {
    throw new Error(`Modo no válido: ${modo}`);
  }

  const almacen = await cookies();
  almacen.set("modo", modo, opcionesDeCookie);

  revalidatePath("/", "layout");
}

/**
 * Recuerda qué proyecto está viendo el usuario.
 *
 * Va en cookie y no en la URL porque el layout protegido es quien arma el menú,
 * y un layout de Next no recibe `searchParams`.
 *
 * **Aquí no se valida el permiso, y es deliberado.** Esta cookie es una
 * preferencia, no una credencial: el layout la contrasta contra la lista que
 * devolvió `proyectosVisibles(alcance)` y la ignora si el proyecto no está ahí.
 * Escribir un id ajeno en la cookie no abre nada.
 */
export async function seleccionarProyecto(proyectoId: string): Promise<void> {
  if (!proyectoId) throw new Error("Falta el proyecto");

  const almacen = await cookies();
  almacen.set("proyecto", proyectoId, opcionesDeCookie);

  revalidatePath("/", "layout");
}
