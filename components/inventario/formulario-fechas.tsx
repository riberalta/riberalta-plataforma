"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { guardarFechasDeUnidad, type ResultadoGuardado } from "@/app/actions/unidades";
import { escrituraBloqueada } from "@/lib/inventario";
import { Boton } from "@/components/ui/boton";

/**
 * Captura de las dos fechas de la unidad.
 *
 * Es el único punto de escritura de la aplicación. Las dos fechas son
 * independientes y las dos importan: la de venta dice cuándo se colocó, la de
 * escritura cuándo se formalizó, y hay uno o dos años entre ellas. No se
 * sustituye una por la otra ni se colapsan en un campo.
 *
 * El `max` de los inputs y el `pattern` del servidor dicen lo mismo a
 * propósito: el atributo es cortesía para quien teclea, la validación de la
 * Server Action es la que manda.
 */

const claseCampo =
  "min-h-9 rounded-[6px] border bg-elevated px-2 text-dato text-foreground";

function BotonGuardar() {
  // `useFormStatus` tiene que vivir en un hijo del `<form>`: leído desde el
  // mismo componente que lo renderiza, siempre devolvería `pending: false`.
  const { pending } = useFormStatus();

  return (
    <Boton type="submit" disabled={pending}>
      {pending ? "Guardando…" : "Guardar fechas"}
    </Boton>
  );
}

export function FormularioFechas({
  proyectoId,
  unidadVentaId,
  fechaVenta,
  fechaEscritura,
  estatus,
  hoy,
}: {
  proyectoId: string;
  /** Estatus de venta de la unidad: con `escriturada`/`finiquitada` se bloquea la escrituración. */
  estatus: string;
  unidadVentaId: string;
  fechaVenta: string | null;
  fechaEscritura: string | null;
  /** `YYYY-MM-DD` del servidor: el reloj de la máquina del usuario no manda. */
  hoy: string;
}) {
  const escriturada = escrituraBloqueada(estatus, fechaEscritura);
  const [resultado, accion] = useActionState<ResultadoGuardado | null, FormData>(
    guardarFechasDeUnidad,
    null,
  );

  return (
    <form action={accion} className="space-y-3">
      <input type="hidden" name="proyectoId" value={proyectoId} />
      <input type="hidden" name="unidadVentaId" value={unidadVentaId} />

      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1">
          <span className="text-nota text-muted-foreground">Fecha de venta</span>
          <input
            type="date"
            name="fecha_venta"
            className={claseCampo}
            defaultValue={fechaVenta ?? ""}
            max={hoy}
          />
        </label>

        <label className="flex flex-col gap-1">
          <span className="text-nota text-muted-foreground">
            Fecha de escrituración
          </span>
          {/*
            Task 044: una vez escriturada, la fecha no se cambia desde aquí.
            Sin `name` a propósito: el campo no viaja y la acción conserva la
            que ya está (y rechaza un cambio aunque alguien reponga el campo).
          */}
          <input
            type="date"
            name={escriturada ? undefined : "fecha_escritura"}
            className={claseCampo}
            defaultValue={fechaEscritura ?? ""}
            max={hoy}
            disabled={escriturada}
            aria-describedby={escriturada ? "aviso-escriturada" : undefined}
          />
        </label>

        <BotonGuardar />
      </div>

      {resultado?.ok === false && (
        <p className="text-nota text-destructive" role="alert">
          {resultado.mensaje}
        </p>
      )}
      {resultado?.ok === true && (
        <p className="text-nota text-success" role="status">
          Fechas guardadas.
        </p>
      )}

      {escriturada && (
        <p id="aviso-escriturada" className="text-nota text-muted-foreground">
          <strong className="font-medium text-foreground">Unidad escriturada.</strong>{" "}
          La escrituración no se captura ni se cambia desde aquí.
        </p>
      )}

      <p className="text-nota text-muted-foreground">
        {escriturada ? "Dejar vacía la fecha de venta la borra." : "Dejar un campo vacío borra la fecha."} Capturar la escrituración{" "}
        <strong className="font-medium">no</strong> cambia el estatus de la
        unidad: son dos hechos distintos y se registran por separado.
      </p>
    </form>
  );
}
