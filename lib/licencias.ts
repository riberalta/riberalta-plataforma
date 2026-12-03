import type { LicenciaConAlerta } from "./queries/lectura.ts";

/**
 * Reglas de presentación de `/licencias` — task 060 (pedido de Alex, 13-oct:
 * "ponme las licencias que ya estén primero, y ponles un distintivo").
 *
 * Lógica pura; se prueba con `lib/pruebas-licencias.ts`. Ordenar y clasificar
 * sobre filas ya traídas es el cómputo que la regla 1 admite: aquí no se suma
 * ni se decide un vencimiento (eso lo hace `v_licencias_alerta`).
 */

export type EstadoDeLicencia = "obtenida" | "en_tramite" | "pendiente" | "no_aplica";

/** Obtenida = ya existe el permiso, venza cuando venza. */
export function estadoDeLicencia(l: Pick<LicenciaConAlerta, "estatus">): EstadoDeLicencia {
  switch (l.estatus) {
    case "vigente":
    case "por_vencer":
    case "vencida":
      return "obtenida";
    case "en_tramite":
      return "en_tramite";
    case "no_aplica":
      return "no_aplica";
    default:
      return "pendiente";
  }
}

const ORDEN: Record<EstadoDeLicencia, number> = { obtenida: 0, en_tramite: 1, pendiente: 2, no_aplica: 3 };

/**
 * Obtenidas primero (las que vencen antes arriba; sin fecha al final), luego
 * en trámite, luego pendientes; dentro de cada grupo por nombre. Devuelve una
 * copia: no muta la entrada.
 */
export function ordenarLicencias(licencias: readonly LicenciaConAlerta[]): LicenciaConAlerta[] {
  return [...licencias].sort((a, b) => {
    const ea = estadoDeLicencia(a);
    const eb = estadoDeLicencia(b);
    if (ORDEN[ea] !== ORDEN[eb]) return ORDEN[ea] - ORDEN[eb];
    if (ea === "obtenida") {
      const da = a.dias_restantes ?? Number.POSITIVE_INFINITY;
      const db = b.dias_restantes ?? Number.POSITIVE_INFINITY;
      if (da !== db) return da - db;
    }
    return a.nombre.localeCompare(b.nombre, "es");
  });
}
