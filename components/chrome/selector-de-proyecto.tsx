"use client";

import { usePathname, useRouter } from "next/navigation";
import { useProyectoDeLaUrl } from "@/lib/cliente/proyecto-de-la-url";
import { useEffect, useRef, useTransition } from "react";
import { seleccionarProyecto } from "@/app/actions/preferencias";
import type { ProyectoVisible } from "@/lib/queries/tenancy";

/**
 * Un solo módulo después del id: `/proyectos/<uuid>/egresos`,
 * `/proyectos/<uuid>/tesoreria`, o el propio `/proyectos/<uuid>`. Deja fuera
 * a propósito las rutas con un segundo id (`/inventario/<unidadVentaId>`,
 * `/carga/<corridaId>`, `/obra/<contratistaId>`) — ese id es del proyecto
 * viejo y no significa nada en el nuevo.
 */
const RUTA_MODULO_DE_PROYECTO =
  /^\/proyectos\/[0-9a-fA-F-]{36}(\/[a-z-]+)?\/?$/;

/** Cualquier ruta con un proyecto en la URL — con o sin módulo/id de más. */
const RUTA_DE_PROYECTO = /^\/proyectos\/[0-9a-fA-F-]{36}(\/|$)/;

/**
 * Cambia el proyecto activo.
 *
 * 🚨 Corregido el 3-sep-2026 — el selector no navegaba a ningún lado.
 *
 * Guardaba la elección en una cookie mediante una Server Action y esperaba a
 * que el layout la recogiera. Eso funcionó mientras la cookie mandaba, pero
 * el fix del 2-sep-2026 (task 022) invirtió la prioridad para resolver un bug
 * distinto: ahora **la URL manda sobre la cookie** (`app/(protegido)/
 * layout.tsx`), porque una sesión sin cookie mostraba el encabezado del
 * primer proyecto visible en vez del que la URL pedía. Ese fix dejó a este
 * selector sin efecto en cualquier pantalla con proyecto en la URL —que es
 * casi toda la aplicación—: cambiar de proyecto aquí escribía la cookie, la
 * URL seguía apuntando al proyecto viejo, y esa URL ganaba. El encabezado,
 * el menú lateral y los datos de la pantalla se quedaban en el proyecto de
 * origen sin ningún aviso — reportado por Alex, viéndolo en producción.
 *
 * Ahora navega de verdad, y solo cuando hace falta:
 * - Si la ruta actual es un solo módulo de proyecto (ver
 *   `RUTA_MODULO_DE_PROYECTO`), se queda en el mismo módulo del proyecto
 *   nuevo.
 * - Si tiene proyecto en la URL pero con un id de más —una unidad, una
 *   corrida, un contratista específico de OTRO proyecto—, cae al resumen
 *   del proyecto nuevo en vez de arrastrar un id ajeno.
 * - Si la página **no tiene proyecto en la URL** (`/proyectos`,
 *   `/organizacion/equipo`, `/organizacion/catalogos`), **no navega**: solo
 *   escribe la cookie y deja que el layout se revalide donde ya está. Es el
 *   caso para el que el diseño original sí bastaba — la primera versión de
 *   este fix navegaba también aquí, sacando a alguien de Equipo o Catálogos
 *   sin necesidad; corregido en la misma revisión antes de desplegar.
 */
export function SelectorProyecto({
  proyectos,
  proyectoActual,
}: {
  proyectos: ProyectoVisible[];
  proyectoActual?: string;
}) {
  const [pendiente, iniciar] = useTransition();
  const router = useRouter();
  const pathname = usePathname();
  // Task 050: la URL viva manda sobre lo que el layout traía de la primera carga.
  const proyectoDeLaUrl = useProyectoDeLaUrl();
  const proyectoVisto = proyectoDeLaUrl ?? proyectoActual;

  // Y la preferencia guardada la sigue: si se entró a otro proyecto por un
  // enlace, la cookie se pone al día en segundo plano — así las páginas sin
  // proyecto en la URL (Equipo, Catálogos) tampoco se quedan con el anterior.
  // Una sola vez por proyecto: la ref evita repetirlo mientras revalida.
  const sincronizado = useRef<string | null>(null);
  useEffect(() => {
    if (!proyectoDeLaUrl) return;
    if (proyectoDeLaUrl === proyectoActual) {
      // Ya coinciden: se olvida la marca, para poder sincronizar otra vez si
      // se vuelve a otro proyecto (A → B → A → B).
      sincronizado.current = null;
      return;
    }
    if (sincronizado.current === proyectoDeLaUrl) return;
    if (!proyectos.some((p) => p.id === proyectoDeLaUrl)) return;
    sincronizado.current = proyectoDeLaUrl;
    seleccionarProyecto(proyectoDeLaUrl).catch((error: unknown) => {
      console.error("[selector] no se pudo recordar el proyecto", error);
    });
  }, [proyectoDeLaUrl, proyectoActual, proyectos]);

  function cambiar(proyectoId: string) {
    if (!proyectoId || proyectoId === proyectoVisto) return;
    // Esta ruta ya guarda la cookie: el efecto de arriba no debe repetirlo.
    sincronizado.current = proyectoId;
    iniciar(async () => {
      await seleccionarProyecto(proyectoId);

      // Sin proyecto en la URL: la cookie ya escribió, y el layout se
      // revalida solo. No hay ruta de proyecto a la que navegar sin
      // sacar a alguien de donde está.
      if (!RUTA_DE_PROYECTO.test(pathname)) return;

      const coincide = pathname.match(RUTA_MODULO_DE_PROYECTO);
      const destino = coincide
        ? `/proyectos/${proyectoId}${coincide[1] ?? ""}`
        : `/proyectos/${proyectoId}`;
      router.push(destino);
    });
  }

  return (
    <label className="block">
      <span className="sr-only">Proyecto activo</span>
      <select
        value={proyectoVisto ?? ""}
        disabled={pendiente}
        onChange={(evento) => cambiar(evento.target.value)}
        className="max-w-60 rounded-[6px] border border-input bg-card px-3 py-2 text-dato disabled:opacity-60"
      >
        {proyectos.map((proyecto) => (
          <option key={proyecto.id} value={proyecto.id}>
            {proyecto.nombre}
          </option>
        ))}
      </select>
    </label>
  );
}
