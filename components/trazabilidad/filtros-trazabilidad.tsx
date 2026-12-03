import Link from "next/link";
import { Boton } from "@/components/ui/boton";
import type { PartidaDeEgreso } from "@/lib/queries/lectura";
import { hayFiltros, type FiltrosTrazabilidad } from "@/lib/trazabilidad";

/**
 * Los filtros de la trazabilidad — task 008, §9.
 *
 * ---------------------------------------------------------------------------
 * 🚨 `<form method="get">`, y por eso NO es un componente cliente
 * ---------------------------------------------------------------------------
 * Los filtros del inventario son un componente cliente que escribe en la URL con
 * `router.replace`. Aquí no hace falta y sería peor: el navegador ya sabe
 * convertir un formulario en query string, y hacerlo con JavaScript solo agrega
 * una copia del estado que puede desincronizarse de la URL —que fue exactamente
 * el bug que el code review del 7-ago encontró en aquel componente, comparando
 * una prop contra un estado que ya se había movido de forma optimista—.
 *
 * Sin JavaScript de cliente: los `name` de los campos son los mismos que lee
 * `leerFiltros()`, así que al enviar, el navegador produce la URL que el server
 * component ya sabe interpretar. Funciona con teclado, con el botón "atrás", y
 * con JavaScript deshabilitado.
 *
 * ⚠️ **El `pagina` no se conserva a propósito.** Cambiar un filtro y quedarse en
 * la página 7 es aterrizar en un vacío que se lee como "no hay resultados". Al
 * filtrar se vuelve a la primera, y por eso este formulario no lleva un campo
 * oculto con la página — el `<form method="get">` reemplaza el query string
 * entero, que aquí es justo lo que se quiere.
 */

const claseCampo =
  "min-h-9 rounded-[6px] border bg-elevated px-2 text-dato text-foreground";

export function FiltrosTrazabilidadControles({
  filtros,
  partidas,
  ruta,
}: {
  filtros: FiltrosTrazabilidad;
  /** Las partidas del proyecto. El catálogo lo construye el ETL: nunca literales. */
  partidas: readonly PartidaDeEgreso[];
  ruta: string;
}) {
  return (
    <form
      method="get"
      action={ruta}
      className="flex flex-wrap items-end gap-2 rounded-card border bg-card px-4 py-3 shadow-[var(--shadow)]"
    >
      <label className="flex flex-col gap-1">
        <span className="text-micro uppercase tracking-wide text-muted-foreground">
          Partida
        </span>
        <select
          name="partida"
          defaultValue={filtros.partidaId ?? ""}
          className={claseCampo}
        >
          <option value="">Todas</option>
          {partidas.map((partida) => (
            <option key={partida.partida_id} value={partida.partida_id}>
              {partida.partida}
            </option>
          ))}
        </select>
      </label>

      <label className="flex flex-col gap-1">
        <span className="text-micro uppercase tracking-wide text-muted-foreground">
          Desde
        </span>
        <input
          type="date"
          name="desde"
          defaultValue={filtros.desde ?? ""}
          className={`${claseCampo} num`}
        />
      </label>

      <label className="flex flex-col gap-1">
        <span className="text-micro uppercase tracking-wide text-muted-foreground">
          Hasta
        </span>
        <input
          type="date"
          name="hasta"
          defaultValue={filtros.hasta ?? ""}
          className={`${claseCampo} num`}
        />
      </label>

      <label className="flex flex-1 flex-col gap-1">
        <span className="text-micro uppercase tracking-wide text-muted-foreground">
          Concepto o tercero
        </span>
        <input
          type="search"
          name="q"
          defaultValue={filtros.busqueda}
          placeholder="publicidad, notario…"
          className={`${claseCampo} min-w-40`}
        />
      </label>

      <Boton type="submit">Filtrar</Boton>

      {/*
        Limpiar es una liga a la ruta pelada y no un botón que borre los campos:
        lo que hay que limpiar es la URL, que es donde vive el filtro. Un botón
        de JavaScript dejaría los campos vacíos y la pantalla filtrada.
      */}
      {hayFiltros(filtros) && (
        <Link
          href={ruta}
          className="min-h-9 px-2 py-2 text-dato text-muted-foreground hover:text-primary"
        >
          Limpiar
        </Link>
      )}
    </form>
  );
}
