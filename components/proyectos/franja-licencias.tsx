import { Badge } from "@/components/ui/badge";
import type { LicenciaConAlerta } from "@/lib/queries/lectura";

/**
 * Semáforo de licencias de la tarjeta de portafolio (task 013, Fase 6).
 *
 * `lectura.v_licencias_alerta` ya tiene filas para San Jerónimo —dejó de
 * estar vacía el 3-sep-2026—, así que esta franja dejó de ser un texto fijo.
 * El conteo de "cuántas vencidas" es sobre el arreglo que ya llegó acotado al
 * proyecto (como máximo un puñado de licencias): no es la aritmética
 * financiera que la regla 2 prohíbe, es el mismo `.filter().length` que ya
 * hacen `catalogoDeObra()` y `ultimoAvancePorConcepto()` sobre listas cortas
 * ya autorizadas.
 *
 * Prioridad del semáforo: una sola vencida pinta rojo aunque el resto esté
 * vigente — "ausencia de licencias no es ausencia de riesgo" sigue siendo el
 * criterio, y aquí se extiende a "una vencida no se diluye entre las que sí
 * están al día".
 */
export function FranjaLicencias({
  licencias,
}: {
  licencias: readonly LicenciaConAlerta[];
}) {
  if (licencias.length === 0) {
    return <Badge texto="Licencias sin registrar" variante="disponible" />;
  }

  const vencidas = licencias.filter((l) => l.alerta === "vencida").length;
  if (vencidas > 0) {
    return (
      <Badge
        texto={`${vencidas} licencia${vencidas > 1 ? "s" : ""} vencida${vencidas > 1 ? "s" : ""}`}
        variante="vencida"
      />
    );
  }

  const porVencer = licencias.filter((l) => l.alerta === "por_vencer").length;
  if (porVencer > 0) {
    return (
      <Badge
        texto={`${porVencer} por vencer`}
        variante="por_vencer"
      />
    );
  }

  return <Badge texto="Licencias al día" variante="vigente" />;
}
