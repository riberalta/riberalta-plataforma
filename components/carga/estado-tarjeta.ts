import type { VarianteBadge } from "@/components/ui/badge";
import type { EstadoTarjeta } from "@/lib/carga";

/**
 * Cómo se pinta cada `EstadoTarjeta` — compartido por `TarjetaModulo` y
 * `TablaCorridasRecientes`.
 *
 * 🚨 Code review de B.3-B.5 (hallazgo MEDIUM): antes vivía copiado, byte por
 * byte, en los dos componentes. Es exactamente "el bug recurrente" que este
 * mismo repo se ha comprometido a evitar (ver `lib/ingesta/libro.ts` y el
 * docstring de `lib/carga.ts`) — dos definiciones que empiezan idénticas y
 * se separan después sin que nada avise.
 *
 * Vive en `components/carga/` y no en `lib/carga.ts` a propósito: depende de
 * `VarianteBadge`, un tipo de un componente de presentación
 * (`components/ui/badge.tsx`), y `lib/` es donde vive la lógica de dominio
 * sin dependencias de UI.
 */

export const ETIQUETA_ESTADO_TARJETA: Record<EstadoTarjeta, string> = {
  sin_cargar: "Sin cargar",
  en_proceso: "En proceso",
  en_revision: "En revisión",
  promovida: "Promovida",
  rechazada: "Descartada",
  error: "Error",
};

export const VARIANTE_ESTADO_TARJETA: Record<EstadoTarjeta, VarianteBadge> = {
  sin_cargar: "disponible",
  en_proceso: "apartada",
  en_revision: "revision",
  promovida: "vendida",
  rechazada: "disponible",
  error: "vencida",
};
