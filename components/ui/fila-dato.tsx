/**
 * Un renglón etiqueta-a-la-izquierda / cifra-a-la-derecha.
 *
 * Vive en `ui/` y no dentro de un bloque porque INVENTARIO y VALOR DEL
 * PROYECTO se renderizan lado a lado en la misma fila del grid: si cada uno
 * llevara su propia copia, cualquier deriva de espaciado o tipografía entre
 * las dos quedaría a la vista del usuario.
 */
export function FilaDato({
  etiqueta,
  valor,
}: {
  etiqueta: string;
  /** Ya formateado. Esta fila no calcula ni redondea. */
  valor: string;
}) {
  return (
    <div className="flex items-center justify-between py-1.5">
      <dt className="text-dato text-muted-foreground">{etiqueta}</dt>
      <dd className="num text-dato font-medium">{valor}</dd>
    </div>
  );
}
