import Link from "next/link";
import { formatoEntero } from "@/lib/formato";
import {
  POR_PAGINA,
  enlaceDeVista,
  type FiltrosTrazabilidad,
} from "@/lib/trazabilidad";

/**
 * El paginador — task 008, §9.
 *
 * **Ligas, no botones con estado.** Cada página es una URL, así que se puede
 * compartir, abrir en otra pestaña, y el botón "atrás" del navegador funciona.
 * Un paginador con `useState` no tiene ninguna de las tres.
 *
 * ⚠️ Arrastra los filtros con `enlaceDeVista()` y no los reconstruye: si esta
 * liga los olvidara, filtrar y pasar a la página 2 devolvería los 455
 * movimientos sin avisar. Es el error más fácil de cometer aquí y el más difícil
 * de notar, porque la pantalla se ve perfectamente bien.
 *
 * **No arrastra `origen`**: el renglón abierto es de esta página y en la
 * siguiente no existe, así que abrirla con un `?origen=` de otra dejaría el
 * parámetro apuntando a un movimiento que no está en la tabla.
 */
export function Paginador({
  filtros,
  pagina,
  paginas,
  movimientos,
  ruta,
}: {
  filtros: FiltrosTrazabilidad;
  pagina: number;
  paginas: number;
  /** Cuántos movimientos hay en total, para decir "1–50 de 455". */
  movimientos: number;
  ruta: string;
}) {
  if (paginas <= 1) return null;

  // De `lib/trazabilidad.ts`, no un 50 escrito aquí: el día que cambie el
  // tamaño de página, este rótulo diría "1–50 de 455" sobre una tabla de 100.
  const primero = (pagina - 1) * POR_PAGINA + 1;
  const ultimo = Math.min(pagina * POR_PAGINA, movimientos);

  const claseLiga =
    "min-h-9 rounded-[6px] border px-3 py-1.5 text-dato hover:border-primary hover:text-primary";
  const claseInerte =
    "min-h-9 rounded-[6px] border px-3 py-1.5 text-dato text-muted-foreground opacity-50";

  return (
    <nav
      aria-label="Paginación de movimientos"
      className="flex flex-wrap items-center justify-between gap-2"
    >
      {/*
        "1–50 de 455" y no solo "página 1 de 10": la contadora audita, y el
        número de renglón es lo que puede decir por teléfono.
      */}
      <p className="text-nota text-muted-foreground">
        <span className="num">{formatoEntero(primero)}</span>–
        <span className="num">{formatoEntero(ultimo)}</span> de{" "}
        <span className="num">{formatoEntero(movimientos)}</span>
      </p>

      <div className="flex items-center gap-2">
        {pagina > 1 ? (
          <Link
            href={`${ruta}${enlaceDeVista(filtros, { pagina: pagina - 1 })}`}
            className={claseLiga}
            rel="prev"
          >
            Anterior
          </Link>
        ) : (
          // Un `<span>` y no una liga deshabilitada: una liga que no lleva a
          // ningún lado es una promesa rota para quien navega con teclado.
          <span className={claseInerte}>Anterior</span>
        )}

        <span className="text-nota text-muted-foreground">
          Página <span className="num">{formatoEntero(pagina)}</span> de{" "}
          <span className="num">{formatoEntero(paginas)}</span>
        </span>

        {pagina < paginas ? (
          <Link
            href={`${ruta}${enlaceDeVista(filtros, { pagina: pagina + 1 })}`}
            className={claseLiga}
            rel="next"
          >
            Siguiente
          </Link>
        ) : (
          <span className={claseInerte}>Siguiente</span>
        )}
      </div>
    </nav>
  );
}
