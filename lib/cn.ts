/**
 * Une clases, descartando lo falso.
 *
 * Deliberadamente no resuelve utilidades en conflicto: no se instaló
 * `tailwind-merge` porque todavía no hay componente que sobrescriba una utilidad
 * ya aplicada. El día que lo haya, se trae la dependencia y se cambia aquí.
 */
export function cn(...entradas: (string | boolean | null | undefined)[]): string {
  return entradas.filter(Boolean).join(" ");
}
