"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  escribirFiltros,
  hayFiltrosActivos,
  leerFiltros,
  parametrosDe,
  SIN_CANAL,
  type FiltrosInventario,
} from "@/lib/inventario";
import type { CanalVenta, EstatusVenta } from "@/lib/queries/lectura";

/**
 * Los filtros del inventario. **La URL es la fuente de verdad.**
 *
 * Este es el único componente cliente de la página, y lo único que hace es
 * escribir en la URL: no guarda una copia de las unidades, no filtra y no
 * decide qué se ve. Quien filtra es el server component, leyendo el mismo query
 * string. De ahí salen tres cosas gratis: el enlace se comparte tal cual, el
 * botón de exportar apunta a los mismos parámetros —así que el CSV no puede
 * discrepar de la pantalla—, y el botón "atrás" del navegador funciona.
 *
 * `replace` y no `push`: teclear ocho letras en la búsqueda no debe dejar ocho
 * entradas en el historial que haya que deshacer una por una.
 */

const OPCIONES_ESTATUS: readonly { valor: EstatusVenta; texto: string }[] = [
  { valor: "disponible", texto: "Disponible" },
  { valor: "apartada", texto: "Apartada" },
  { valor: "vendida", texto: "Vendida" },
  { valor: "escriturada", texto: "Escriturada" },
  { valor: "finiquitada", texto: "Finiquitada" },
  { valor: "cancelada", texto: "Cancelada" },
  { valor: "aportada", texto: "Aportada (permuta)" },
];

const OPCIONES_CANAL: readonly { valor: CanalVenta; texto: string }[] = [
  { valor: "propia", texto: "Propia" },
  { valor: "broker", texto: "Broker" },
];

const ESPERA_MS = 300;

const claseCampo =
  "min-h-9 rounded-[6px] border bg-elevated px-2 text-dato text-foreground";

export function FiltrosInventarioControles({
  filtros,
  resultados,
  total,
}: {
  filtros: FiltrosInventario;
  /** Cuántas unidades quedaron después de filtrar. */
  resultados: number;
  /** Cuántas hay en el proyecto. */
  total: number;
}) {
  const router = useRouter();
  const ruta = usePathname();

  // Lo que se ve en el campo, que va por delante de la URL mientras se teclea.
  const [busqueda, setBusqueda] = useState(filtros.busqueda);

  // La prop que vimos en el render anterior. **Se compara prop contra prop**,
  // nunca prop contra estado.
  //
  // > **Corregido el 7-ago-2026 por el code review.** La versión anterior
  // > comparaba `filtros.busqueda` contra un estado que `navegar()` ya había
  // > movido de forma optimista. Como `router.replace` tarda un viaje de ida y
  // > vuelta, el render intermedio veía la prop vieja junto al estado nuevo,
  // > lo interpretaba como un cambio venido de fuera y **borraba lo tecleado**:
  // > escribir en el buscador y tocar un select antes de los 300 ms vaciaba el
  // > campo, aunque la URL sí llevara el texto. Comparar prop contra prop no
  // > tiene ese hueco, porque la prop solo cambia cuando la URL de verdad
  // > cambió.
  const [propAnterior, setPropAnterior] = useState(filtros.busqueda);

  // El temporizador del debounce, en una referencia y no en un efecto.
  //
  // Con el efecto había una carrera que el propio debounce creaba: teclear
  // arma el temporizador, y si antes de que dispare alguien toca un select, la
  // navegación del select sale con lo tecleado —bien— pero **el temporizador
  // sigue armado con los filtros de un render anterior**, así que al disparar
  // deshacía el select. Teniéndolo aquí se puede cancelar desde el propio
  // manejador, que es donde se sabe que ya no hace falta.
  const temporizador = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Ajuste de estado durante el render, que es el patrón que React documenta
  // para esto y no un efecto: un `useEffect` que llama a `setState` provoca un
  // segundo render en cascada.
  if (filtros.busqueda !== propAnterior) {
    setPropAnterior(filtros.busqueda);
    setBusqueda(filtros.busqueda);
  }

  function cancelarPendiente() {
    if (temporizador.current === null) return;
    clearTimeout(temporizador.current);
    temporizador.current = null;
  }

  function navegarA(siguientes: FiltrosInventario) {
    const query = escribirFiltros(siguientes);
    router.replace(query ? `${ruta}?${query}` : ruta, { scroll: false });
  }

  /**
   * Los filtros **según la barra de direcciones**, no según la prop.
   *
   * `router.replace` actualiza la URL de inmediato, pero la prop no llega hasta
   * que responde el servidor. El temporizador dispara en esa ventana, así que
   * si compusiera sobre `filtros` estaría componiendo sobre algo ya viejo y
   * borraría el filtro que se acaba de elegir. La URL siempre está al día.
   */
  function filtrosDeLaUrl(): FiltrosInventario {
    return leerFiltros(parametrosDe(new URLSearchParams(window.location.search)));
  }

  function alTeclear(valor: string) {
    setBusqueda(valor);
    cancelarPendiente();
    temporizador.current = setTimeout(() => {
      temporizador.current = null;
      navegarA({ ...filtrosDeLaUrl(), busqueda: valor });
    }, ESPERA_MS);
  }

  function navegar(cambios: Partial<FiltrosInventario>) {
    // Lo tecleado viaja en esta misma navegación, así que el temporizador ya no
    // tiene nada que hacer. Sin cancelarlo, dispararía después y desharía esto.
    cancelarPendiente();
    navegarA({ ...filtros, busqueda, ...cambios });
  }

  // Lo único que queda en un efecto: no dejar un temporizador vivo apuntando a
  // un componente que ya no está.
  useEffect(() => cancelarPendiente, []);

  const query = escribirFiltros(filtros);
  const hrefExportar = query
    ? `${ruta}/exportar?${query}`
    : `${ruta}/exportar`;

  return (
    <div className="flex flex-wrap items-center gap-2">
      <label className="flex items-center gap-2">
        <span className="text-nota text-muted-foreground">Estatus</span>
        <select
          className={claseCampo}
          value={filtros.estatus ?? ""}
          onChange={(evento) =>
            navegar({
              estatus: (evento.target.value || null) as EstatusVenta | null,
            })
          }
        >
          <option value="">Todos</option>
          {OPCIONES_ESTATUS.map((opcion) => (
            <option key={opcion.valor} value={opcion.valor}>
              {opcion.texto}
            </option>
          ))}
        </select>
      </label>

      <label className="flex items-center gap-2">
        <span className="text-nota text-muted-foreground">Canal</span>
        <select
          className={claseCampo}
          value={filtros.canal ?? ""}
          onChange={(evento) =>
            navegar({
              canal: (evento.target.value || null) as
                | CanalVenta
                | typeof SIN_CANAL
                | null,
            })
          }
        >
          <option value="">Todos</option>
          {OPCIONES_CANAL.map((opcion) => (
            <option key={opcion.valor} value={opcion.valor}>
              {opcion.texto}
            </option>
          ))}
          <option value={SIN_CANAL}>Sin canal</option>
        </select>
      </label>

      <input
        type="search"
        className={`${claseCampo} min-w-52 flex-1`}
        placeholder="Buscar unidad o cliente…"
        value={busqueda}
        onChange={(evento) => alTeclear(evento.target.value)}
        aria-label="Buscar unidad o cliente"
      />

      {hayFiltrosActivos(filtros) && (
        <>
          <span className="num text-nota text-muted-foreground">
            {resultados} de {total}
          </span>
          <button
            type="button"
            className="min-h-9 rounded-[6px] border border-transparent bg-transparent px-3 text-dato font-medium text-muted-foreground transition-colors hover:bg-elevated hover:text-foreground"
            onClick={() =>
              navegar({ estatus: null, canal: null, busqueda: "" })
            }
          >
            Limpiar
          </button>
        </>
      )}

      {/*
        Un `<a>` y no un botón: el route handler responde con
        `Content-Disposition: attachment`, así que la descarga la hace el
        navegador. Un botón obligaría a traerse el CSV a memoria y fabricar un
        `Blob`, y entonces el navegador no vería un archivo, vería JavaScript.
      */}
      <a
        href={hrefExportar}
        className="ml-auto inline-flex min-h-9 items-center rounded-[6px] border border-primary/35 bg-primary/10 px-3 text-dato font-medium text-primary transition-colors hover:bg-primary/18"
      >
        Exportar CSV
      </a>
    </div>
  );
}
