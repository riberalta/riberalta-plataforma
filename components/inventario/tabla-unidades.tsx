import Link from "next/link";
import { FilaUnidad } from "@/components/inventario/fila-unidad";
import {
  CuerpoTabla,
  EncabezadoTabla,
  Tabla,
  Th,
} from "@/components/ui/tabla";
import {
  escribirFiltros,
  type ColumnaOrden,
  type FiltrosInventario,
} from "@/lib/inventario";
import type { UnidadDeVenta } from "@/lib/queries/lectura";

/**
 * Las nueve columnas, en el orden de la Decisión 7: identificación a la
 * izquierda, dinero a la derecha.
 *
 * Son nueve y no diez porque "Vendida" se cayó con la Decisión 3: `fecha_venta`
 * está en null en las 30 unidades, y una columna con cero información en una
 * tabla ya apretada de ancho no se gana su lugar. Vuelve el día que la vista
 * devuelva fechas reales, y el detalle mientras tanto sí las muestra.
 *
 * El ASCII del wireframe apila cuatro montos en cuatro renglones por unidad
 * porque no cabían de ancho; **son cuatro columnas en una fila**. Literal daría
 * filas de ~140 px y reventaría la densidad de 34-38 px que el tema promete.
 */
const COLUMNAS: readonly {
  clave: ColumnaOrden;
  texto: string;
  numerica: boolean;
}[] = [
  { clave: "etiqueta", texto: "Unidad", numerica: false },
  { clave: "estatus", texto: "Estatus", numerica: false },
  { clave: "canal", texto: "Canal", numerica: false },
  { clave: "cliente", texto: "Cliente", numerica: false },
  { clave: "m2_total", texto: "m²", numerica: true },
  { clave: "precio_lista", texto: "Precio lista", numerica: true },
  { clave: "precio_m2", texto: "Precio/m²", numerica: true },
  { clave: "cobrado", texto: "Cobrado", numerica: true },
  { clave: "por_cobrar", texto: "Por cobrar", numerica: true },
];

/**
 * El encabezado de una columna ordenable.
 *
 * Es un `<Link>`, no un botón: el orden vive en la URL como los filtros, así
 * que ordenar es navegar. Sale gratis que el orden se comparta con el enlace y
 * que el CSV baje ordenado igual que la pantalla.
 */
function EncabezadoOrdenable({
  columna,
  texto,
  numerica,
  filtros,
  ruta,
}: {
  columna: ColumnaOrden;
  texto: string;
  numerica: boolean;
  filtros: FiltrosInventario;
  ruta: string;
}) {
  const activa = filtros.orden === columna;
  const direccion = activa && filtros.direccion === "asc" ? "desc" : "asc";
  const query = escribirFiltros({ ...filtros, orden: columna, direccion });

  return (
    <Th
      className={numerica ? "text-right" : undefined}
      // `aria-sort` va en la celda de encabezado, no en el enlace: es una
      // propiedad de la columna, y un lector de pantalla la busca en el `th`.
      aria-sort={
        activa
          ? filtros.direccion === "asc"
            ? "ascending"
            : "descending"
          : "none"
      }
    >
      <Link
        href={query ? `${ruta}?${query}` : ruta}
        scroll={false}
        className={activa ? "text-primary" : "text-primary/70 hover:text-primary"}
      >
        {texto}
        {activa && (
          <span aria-hidden> {filtros.direccion === "asc" ? "↑" : "↓"}</span>
        )}
      </Link>
    </Th>
  );
}

export function TablaUnidades({
  unidades,
  filtros,
  ruta,
}: {
  unidades: readonly UnidadDeVenta[];
  filtros: FiltrosInventario;
  /** La ruta del inventario, para armar los enlaces de orden y de detalle. */
  ruta: string;
}) {
  return (
    <Tabla>
      <EncabezadoTabla>
        {/* Mismo trato que las filas: "Precio lista" partido en dos renglones
            desalinearía el encabezado de su columna. */}
        <tr className="whitespace-nowrap border-b">
          {COLUMNAS.map((columna) => (
            <EncabezadoOrdenable
              key={columna.clave}
              columna={columna.clave}
              texto={columna.texto}
              numerica={columna.numerica}
              filtros={filtros}
              ruta={ruta}
            />
          ))}
        </tr>
      </EncabezadoTabla>

      <CuerpoTabla>
        {unidades.map((unidad) => (
          <FilaUnidad
            key={unidad.unidad_venta_id}
            unidad={unidad}
            href={`${ruta}/${unidad.unidad_venta_id}`}
          />
        ))}
      </CuerpoTabla>
    </Tabla>
  );
}
