import Link from "next/link";
import { Boton } from "@/components/ui/boton";
import { hayFiltros, type FiltrosCobranza } from "@/lib/cobranza";
import { formatoMes } from "@/lib/formato";
import type { MesDeCobranzaDelProyecto } from "@/lib/queries/lectura";

/**
 * Los filtros de cobranza — task 006.
 *
 * `<form method="get">`, sin JavaScript de cliente, igual que los de
 * trazabilidad y por las mismas razones: el navegador ya sabe convertir un
 * formulario en query string, y hacerlo con `router.replace` agrega una copia
 * del estado que puede desincronizarse de la URL.
 *
 * Los meses del desplegable **salen del dato**, no de un rango generado: si un
 * mes no tuvo cobranza, no está — ofrecerlo llevaría a una tabla vacía que se
 * lee como "aquí no entró dinero" cuando lo correcto es "ese mes no existe en
 * este proyecto".
 */
export function FiltrosCobranzaControles({
  filtros,
  meses,
  ruta,
}: {
  filtros: FiltrosCobranza;
  /** Todos los del proyecto, sin filtrar: el desplegable no se acota a sí mismo. */
  meses: readonly MesDeCobranzaDelProyecto[];
  ruta: string;
}) {
  const claseCampo =
    "min-h-9 rounded-[6px] border bg-elevated px-2 text-dato text-foreground";

  return (
    <form
      method="get"
      action={ruta}
      className="flex flex-wrap items-end gap-2 rounded-card border bg-card px-4 py-3 shadow-[var(--shadow)]"
    >
      <label className="flex flex-col gap-1">
        <span className="text-micro uppercase tracking-wide text-muted-foreground">
          Mes
        </span>
        <select name="mes" defaultValue={filtros.mes ?? ""} className={claseCampo}>
          <option value="">Todos</option>
          {meses.map((mes) => (
            <option key={mes.mes} value={mes.mes}>
              {formatoMes(mes.mes)}
            </option>
          ))}
        </select>
      </label>

      <label className="flex flex-1 flex-col gap-1">
        <span className="text-micro uppercase tracking-wide text-muted-foreground">
          Unidad o cliente
        </span>
        <input
          type="search"
          name="q"
          defaultValue={filtros.busqueda}
          placeholder="P1-05, Peña…"
          className={`${claseCampo} min-w-40`}
        />
      </label>

      <Boton type="submit">Filtrar</Boton>

      {/*
        Limpiar es una liga a la ruta pelada y no un botón: lo que hay que
        limpiar es la URL, que es donde vive el filtro.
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
