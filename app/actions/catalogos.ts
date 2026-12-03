"use server";

import { revalidatePath } from "next/cache";
import {
  agregarCuentaBancaria,
  cambiarActivaCuentaBancaria,
  cambiarActivoDeCuenta,
  cambiarActivoDePartida,
  crearAliasDeCuenta,
  crearCuenta,
  crearPartida,
  crearReglaRuteo,
  crearTercero,
  editarCuentaBancaria,
  editarPartida,
  editarTercero,
  eliminarReglaRuteo,
  reasignarAlias,
} from "@/lib/queries/catalogos";
import { puedeAdministrar } from "@/lib/permisos";
import { esUuid } from "@/lib/ids";
import { requiereSesion } from "@/lib/usuario";
import type { NaturalezaPartida } from "@/lib/queries/lectura";

/**
 * Catálogos — task 013 Fase 3. Cuentas y alias, partidas, terceros, reglas
 * de ruteo.
 *
 * Mismo candado que `app/actions/equipo.ts`: `puedeAdministrar()` a mano,
 * antes de escribir, porque ninguna de estas tablas es `TablaAcotable` y
 * por tanto ninguna pasa ya gateada por las seis puertas.
 */

export type ResultadoCatalogos = { ok: true } | { ok: false; mensaje: string };

function fallo(contexto: string, error: unknown): ResultadoCatalogos {
  console.error(`[catalogos] ${contexto}`, error);
  return {
    ok: false,
    mensaje: "No se pudo completar. Vuelve a intentarlo; si sigue, avísanos.",
  };
}

function comoTexto(valor: FormDataEntryValue | null): string {
  return typeof valor === "string" ? valor.trim() : "";
}

function comoTextoONull(valor: FormDataEntryValue | null): string | null {
  const texto = comoTexto(valor);
  return texto === "" ? null : texto;
}

/**
 * El alcance de quien llama, o `null` si su rol no administra.
 *
 * 🚨 No envuelve la llamada en un `try/catch`: `requiereSesion()` puede
 * redirigir de verdad (`sin-sesion`/`sin-perfil`), y Next.js implementa
 * `redirect()` lanzando un error especial que el framework atrapa río
 * arriba. Un `.catch()` aquí se lo tragaría y lo convertiría en "tu rol no
 * puede hacer esto" para alguien que ni sesión tiene — el redirect tiene
 * que propagarse tal cual.
 */
async function alcanceAdministrador() {
  const { alcance } = await requiereSesion();
  return puedeAdministrar(alcance.rolOrganizacion) ? alcance : null;
}

const RUTA = "/organizacion/catalogos";

// -----------------------------------------------------------------------------
// Cuentas y alias
// -----------------------------------------------------------------------------

const TIPOS_CUENTA = new Set(["bancaria", "efectivo", "fideicomiso", "terceros"]);

export async function crearCuentaAction(
  _previo: ResultadoCatalogos | null,
  formData: FormData,
): Promise<ResultadoCatalogos> {
  const { alcance } = await requiereSesion();
  if (!puedeAdministrar(alcance.rolOrganizacion)) {
    return { ok: false, mensaje: "Tu rol no puede crear cuentas." };
  }

  const nombre = comoTexto(formData.get("nombre"));
  const tipo = comoTexto(formData.get("tipo"));
  const moneda = comoTexto(formData.get("moneda")) || "MXN";

  if (!nombre) return { ok: false, mensaje: "Falta el nombre de la cuenta." };
  if (!TIPOS_CUENTA.has(tipo)) return { ok: false, mensaje: "Ese tipo de cuenta no existe." };
  if (moneda.length !== 3) return { ok: false, mensaje: "La moneda va en tres letras (MXN, USD…)." };

  try {
    await crearCuenta(alcance, {
      nombre,
      tipo: tipo as "bancaria" | "efectivo" | "fideicomiso" | "terceros",
      banco: comoTextoONull(formData.get("banco")),
      ultimosDigitos: comoTextoONull(formData.get("ultimosDigitos")),
      moneda: moneda.toUpperCase(),
    });
  } catch (error) {
    return fallo("crearCuentaAction", error);
  }

  revalidatePath(RUTA);
  return { ok: true };
}

export async function cambiarEstatusCuenta(
  _previo: ResultadoCatalogos | null,
  formData: FormData,
): Promise<ResultadoCatalogos> {
  const alcance = await alcanceAdministrador();
  if (!alcance) return { ok: false, mensaje: "Tu rol no puede cambiar el estatus de una cuenta." };

  const cuentaId = comoTexto(formData.get("cuentaId"));
  const activo = comoTexto(formData.get("activo")) === "true";
  if (!esUuid(cuentaId)) return { ok: false, mensaje: "Esa cuenta no es válida." };

  try {
    const filas = await cambiarActivoDeCuenta(alcance, cuentaId, activo);
    if (filas.length === 0) return { ok: false, mensaje: "Esa cuenta no es de tu organización." };
  } catch (error) {
    return fallo("cambiarEstatusCuenta", error);
  }

  revalidatePath(RUTA);
  return { ok: true };
}

export async function crearAliasAction(
  _previo: ResultadoCatalogos | null,
  formData: FormData,
): Promise<ResultadoCatalogos> {
  const alcance = await alcanceAdministrador();
  if (!alcance) return { ok: false, mensaje: "Tu rol no puede agregar alias." };

  const cuentaId = comoTexto(formData.get("cuentaId"));
  const alias = comoTexto(formData.get("alias"));
  if (!esUuid(cuentaId)) return { ok: false, mensaje: "Esa cuenta no es válida." };
  if (!alias) return { ok: false, mensaje: "Falta el texto del alias." };

  try {
    await crearAliasDeCuenta(alcance, cuentaId, alias);
  } catch (error) {
    return fallo("crearAliasAction", error);
  }

  revalidatePath(RUTA);
  return { ok: true };
}

export async function reasignarAliasAction(
  _previo: ResultadoCatalogos | null,
  formData: FormData,
): Promise<ResultadoCatalogos> {
  const alcance = await alcanceAdministrador();
  if (!alcance) return { ok: false, mensaje: "Tu rol no puede reasignar alias." };

  const aliasId = comoTexto(formData.get("aliasId"));
  const nuevaCuentaId = comoTexto(formData.get("nuevaCuentaId"));
  if (!esUuid(aliasId) || !esUuid(nuevaCuentaId)) {
    return { ok: false, mensaje: "Alias o cuenta inválidos." };
  }

  try {
    await reasignarAlias(alcance, aliasId, nuevaCuentaId);
  } catch (error) {
    return fallo("reasignarAliasAction", error);
  }

  revalidatePath(RUTA);
  return { ok: true };
}

// -----------------------------------------------------------------------------
// Partidas
// -----------------------------------------------------------------------------

const NATURALEZAS = new Set([
  "terreno",
  "costo_duro",
  "costo_blando",
  "comercializacion",
  "financiamiento",
  "operacion",
  "otro",
]);

export async function crearPartidaAction(
  _previo: ResultadoCatalogos | null,
  formData: FormData,
): Promise<ResultadoCatalogos> {
  const alcance = await alcanceAdministrador();
  if (!alcance) return { ok: false, mensaje: "Tu rol no puede crear partidas." };

  const nombre = comoTexto(formData.get("nombre"));
  const naturaleza = comoTexto(formData.get("naturaleza"));
  if (!nombre) return { ok: false, mensaje: "Falta el nombre de la partida." };
  if (!NATURALEZAS.has(naturaleza)) return { ok: false, mensaje: "Esa naturaleza no existe." };

  try {
    await crearPartida(alcance, { nombre, naturaleza: naturaleza as NaturalezaPartida });
  } catch (error) {
    return fallo("crearPartidaAction", error);
  }

  revalidatePath(RUTA);
  return { ok: true };
}

export async function editarPartidaAction(
  _previo: ResultadoCatalogos | null,
  formData: FormData,
): Promise<ResultadoCatalogos> {
  const alcance = await alcanceAdministrador();
  if (!alcance) return { ok: false, mensaje: "Tu rol no puede editar partidas." };

  const partidaId = comoTexto(formData.get("partidaId"));
  const nombre = comoTexto(formData.get("nombre"));
  const naturaleza = comoTexto(formData.get("naturaleza"));
  if (!esUuid(partidaId)) return { ok: false, mensaje: "Esa partida no es válida." };
  if (!nombre) return { ok: false, mensaje: "Falta el nombre de la partida." };
  if (!NATURALEZAS.has(naturaleza)) return { ok: false, mensaje: "Esa naturaleza no existe." };

  try {
    const filas = await editarPartida(alcance, partidaId, {
      nombre,
      naturaleza: naturaleza as NaturalezaPartida,
    });
    if (filas.length === 0) return { ok: false, mensaje: "Esa partida no es de tu organización." };
  } catch (error) {
    return fallo("editarPartidaAction", error);
  }

  revalidatePath(RUTA);
  return { ok: true };
}

export async function cambiarEstatusPartida(
  _previo: ResultadoCatalogos | null,
  formData: FormData,
): Promise<ResultadoCatalogos> {
  const alcance = await alcanceAdministrador();
  if (!alcance) return { ok: false, mensaje: "Tu rol no puede cambiar el estatus de una partida." };

  const partidaId = comoTexto(formData.get("partidaId"));
  const activo = comoTexto(formData.get("activo")) === "true";
  if (!esUuid(partidaId)) return { ok: false, mensaje: "Esa partida no es válida." };

  try {
    const filas = await cambiarActivoDePartida(alcance, partidaId, activo);
    if (filas.length === 0) return { ok: false, mensaje: "Esa partida no es de tu organización." };
  } catch (error) {
    return fallo("cambiarEstatusPartida", error);
  }

  revalidatePath(RUTA);
  return { ok: true };
}

// -----------------------------------------------------------------------------
// Terceros
// -----------------------------------------------------------------------------

function marcasDeTercero(formData: FormData) {
  return {
    esCliente: formData.get("esCliente") === "on",
    esProveedor: formData.get("esProveedor") === "on",
    esSocio: formData.get("esSocio") === "on",
    esBroker: formData.get("esBroker") === "on",
  };
}

export async function crearTerceroAction(
  _previo: ResultadoCatalogos | null,
  formData: FormData,
): Promise<ResultadoCatalogos> {
  const alcance = await alcanceAdministrador();
  if (!alcance) return { ok: false, mensaje: "Tu rol no puede crear terceros." };

  const nombre = comoTexto(formData.get("nombre"));
  if (!nombre) return { ok: false, mensaje: "Falta el nombre." };

  try {
    await crearTercero(alcance, {
      nombre,
      ...marcasDeTercero(formData),
      rfc: comoTextoONull(formData.get("rfc")),
      email: comoTextoONull(formData.get("email")),
      telefono: comoTextoONull(formData.get("telefono")),
    });
  } catch (error) {
    return fallo("crearTerceroAction", error);
  }

  revalidatePath(RUTA);
  return { ok: true };
}

export async function editarTerceroAction(
  _previo: ResultadoCatalogos | null,
  formData: FormData,
): Promise<ResultadoCatalogos> {
  const alcance = await alcanceAdministrador();
  if (!alcance) return { ok: false, mensaje: "Tu rol no puede editar terceros." };

  const terceroId = comoTexto(formData.get("terceroId"));
  const nombre = comoTexto(formData.get("nombre"));
  if (!esUuid(terceroId)) return { ok: false, mensaje: "Ese tercero no es válido." };
  if (!nombre) return { ok: false, mensaje: "Falta el nombre." };

  try {
    const filas = await editarTercero(alcance, terceroId, {
      nombre,
      ...marcasDeTercero(formData),
      rfc: comoTextoONull(formData.get("rfc")),
      email: comoTextoONull(formData.get("email")),
      telefono: comoTextoONull(formData.get("telefono")),
    });
    if (filas.length === 0) return { ok: false, mensaje: "Ese tercero no es de tu organización." };
  } catch (error) {
    return fallo("editarTerceroAction", error);
  }

  revalidatePath(RUTA);
  return { ok: true };
}

// -----------------------------------------------------------------------------
// Cuentas bancarias de proveedores — task 039 Fase 4
// -----------------------------------------------------------------------------

function datosDeCuentaBancaria(formData: FormData) {
  return {
    banco: comoTexto(formData.get("banco")),
    titular: comoTextoONull(formData.get("titular")),
    clabe: comoTextoONull(formData.get("clabe")),
    numeroCuenta: comoTextoONull(formData.get("numeroCuenta")),
    alias: comoTextoONull(formData.get("alias")),
  };
}

export async function agregarCuentaBancariaAction(
  _previo: ResultadoCatalogos | null,
  formData: FormData,
): Promise<ResultadoCatalogos> {
  const alcance = await alcanceAdministrador();
  if (!alcance) return { ok: false, mensaje: "Tu rol no puede agregar cuentas bancarias." };

  const terceroId = comoTexto(formData.get("terceroId"));
  if (!esUuid(terceroId)) return { ok: false, mensaje: "Ese proveedor no es válido." };

  const datos = datosDeCuentaBancaria(formData);
  if (!datos.banco) return { ok: false, mensaje: "Falta el banco." };

  try {
    const resultado = await agregarCuentaBancaria(alcance, terceroId, datos);
    if (!resultado.ok) return { ok: false, mensaje: "Ese proveedor no es de tu organización." };
  } catch (error) {
    return fallo("agregarCuentaBancariaAction", error);
  }

  revalidatePath(RUTA);
  return { ok: true };
}

export async function editarCuentaBancariaAction(
  _previo: ResultadoCatalogos | null,
  formData: FormData,
): Promise<ResultadoCatalogos> {
  const alcance = await alcanceAdministrador();
  if (!alcance) return { ok: false, mensaje: "Tu rol no puede editar cuentas bancarias." };

  const cuentaBancariaId = comoTexto(formData.get("cuentaBancariaId"));
  if (!esUuid(cuentaBancariaId)) return { ok: false, mensaje: "Esa cuenta no es válida." };

  const datos = datosDeCuentaBancaria(formData);
  if (!datos.banco) return { ok: false, mensaje: "Falta el banco." };

  try {
    const filas = await editarCuentaBancaria(alcance, cuentaBancariaId, datos);
    if (filas.length === 0) return { ok: false, mensaje: "Esa cuenta no es de tu organización." };
  } catch (error) {
    return fallo("editarCuentaBancariaAction", error);
  }

  revalidatePath(RUTA);
  return { ok: true };
}

export async function cambiarActivaCuentaBancariaAction(
  _previo: ResultadoCatalogos | null,
  formData: FormData,
): Promise<ResultadoCatalogos> {
  const alcance = await alcanceAdministrador();
  if (!alcance) return { ok: false, mensaje: "Tu rol no puede cambiar esta cuenta." };

  const cuentaBancariaId = comoTexto(formData.get("cuentaBancariaId"));
  const activa = comoTexto(formData.get("activa")) === "true";
  if (!esUuid(cuentaBancariaId)) return { ok: false, mensaje: "Esa cuenta no es válida." };

  try {
    const filas = await cambiarActivaCuentaBancaria(alcance, cuentaBancariaId, activa);
    if (filas.length === 0) return { ok: false, mensaje: "Esa cuenta no es de tu organización." };
  } catch (error) {
    return fallo("cambiarActivaCuentaBancariaAction", error);
  }

  revalidatePath(RUTA);
  return { ok: true };
}

// -----------------------------------------------------------------------------
// Reglas de ruteo
// -----------------------------------------------------------------------------

export async function crearReglaRuteoAction(
  _previo: ResultadoCatalogos | null,
  formData: FormData,
): Promise<ResultadoCatalogos> {
  const alcance = await alcanceAdministrador();
  if (!alcance) return { ok: false, mensaje: "Tu rol no puede crear reglas de ruteo." };

  const perfilId = comoTexto(formData.get("perfilId"));
  const hoja = comoTexto(formData.get("hoja"));
  const columna = comoTexto(formData.get("columna"));
  const valor = comoTexto(formData.get("valor"));
  const destino = comoTexto(formData.get("destino"));

  if (!esUuid(perfilId)) return { ok: false, mensaje: "Falta elegir el perfil." };
  if (!hoja || !columna || !valor || !destino) {
    return { ok: false, mensaje: "Faltan campos: hoja, columna, valor y destino son obligatorios." };
  }

  try {
    await crearReglaRuteo(alcance, {
      perfilId,
      hoja,
      columna,
      valor,
      destino,
      nota: comoTextoONull(formData.get("nota")),
    });
  } catch (error) {
    return fallo("crearReglaRuteoAction", error);
  }

  revalidatePath(RUTA);
  return { ok: true };
}

export async function eliminarReglaRuteoAction(
  _previo: ResultadoCatalogos | null,
  formData: FormData,
): Promise<ResultadoCatalogos> {
  const alcance = await alcanceAdministrador();
  if (!alcance) return { ok: false, mensaje: "Tu rol no puede eliminar reglas de ruteo." };

  const reglaId = comoTexto(formData.get("reglaId"));
  if (!esUuid(reglaId)) return { ok: false, mensaje: "Esa regla no es válida." };

  try {
    await eliminarReglaRuteo(alcance, reglaId);
  } catch (error) {
    return fallo("eliminarReglaRuteoAction", error);
  }

  revalidatePath(RUTA);
  return { ok: true };
}
