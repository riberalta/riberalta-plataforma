import type { MovimientoTrazable } from "@/lib/queries/lectura";

/**
 * De dónde salió este número — task 008.
 *
 * ---------------------------------------------------------------------------
 * Es el componente que gana la reunión
 * ---------------------------------------------------------------------------
 * El riesgo real de este proyecto no es técnico, es de confianza: la contadora
 * lleva años con su Excel y sabe dónde está cada número, y el socio del cliente
 * construye en Lovable y sabe lo fácil que es que una pantalla enseñe una cifra
 * bonita que no significa nada. A los dos, "confía en el sistema" no les sirve.
 * Esto es la respuesta alterna: el archivo, la hoja, la fila, el perfil de mapeo
 * con su versión y la llave de idempotencia.
 *
 * Server component. No hay estado que guardar: es un hecho, ya consultado.
 *
 * ---------------------------------------------------------------------------
 * La ausencia de origen TAMBIÉN es dato de auditoría
 * ---------------------------------------------------------------------------
 * Un gasto sin `documento_id` se capturó a mano, y decirlo es más honesto que
 * dejar el bloque en blanco — un blanco se lee como "falta el dato" o, peor,
 * como que la pantalla no supo. *"Capturado directamente"* es una respuesta.
 */

function Dato({
  etiqueta,
  children,
  ancho = false,
}: {
  etiqueta: string;
  children: React.ReactNode;
  ancho?: boolean;
}) {
  return (
    <div className={ancho ? "sm:col-span-2" : undefined}>
      <dt className="text-micro uppercase tracking-wide text-muted-foreground">
        {etiqueta}
      </dt>
      <dd className="mt-0.5 text-dato">{children}</dd>
    </div>
  );
}

export function BloqueOrigen({
  movimiento,
}: {
  movimiento: MovimientoTrazable;
}) {
  if (!movimiento.nombre_archivo) {
    return (
      <div className="px-4 py-3">
        <p className="text-nota text-muted-foreground">
          <span className="font-medium text-foreground">
            Capturado directamente.
          </span>{" "}
          Este movimiento no vino de un archivo: se registró en el sistema, así
          que no hay hoja ni fila a la cual llegar.
        </p>
        <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-4">
          <Dato etiqueta="Origen">
            <span className="num">{movimiento.origen}</span>
          </Dato>
          <Dato etiqueta="Llave de negocio" ancho>
            <span className="num break-all">{movimiento.business_key}</span>
          </Dato>
        </dl>
      </div>
    );
  }

  return (
    <div className="px-4 py-3">
      <dl className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-4">
        <Dato etiqueta="Archivo" ancho>
          {/*
            `break-all` y no truncado: el nombre del archivo es la mitad de la
            respuesta, y un "Ahuehuetes AI…" con puntos suspensivos obliga a
            preguntar otra vez, que es justo lo que esta pantalla existe para
            evitar.
          */}
          <span className="num break-all">{movimiento.nombre_archivo}</span>
        </Dato>
        <Dato etiqueta="Hoja">
          <span className="num">{movimiento.hoja ?? "—"}</span>
        </Dato>
        <Dato etiqueta="Fila">
          {/*
            `hoja` y `fila` salen de `fuente_ref ->> …`, así que son `text` y no
            números. Se pintan tal cual: convertirlos a número aquí sería
            inventar un tipo que la base no afirma.
          */}
          <span className="num">{movimiento.fila ?? "—"}</span>
        </Dato>
        <Dato etiqueta="Origen">
          <span className="num">{movimiento.origen}</span>
        </Dato>
        <Dato etiqueta="Perfil de mapeo">
          <span className="num">
            {movimiento.perfil_mapeo ?? "—"}
            {movimiento.perfil_version !== null && (
              <span className="text-muted-foreground">
                {" "}
                v{movimiento.perfil_version}
              </span>
            )}
          </span>
        </Dato>
        <Dato etiqueta="Llave de negocio" ancho>
          {/*
            `business_key` es la llave de idempotencia de la ingesta, y a partir
            de este task es superficie visible. No es sensible —no lleva PII—
            pero conviene saber que se enseña: es lo que permite decir "este
            renglón y aquel son el mismo hecho" cuando se recargue el archivo.
          */}
          <span className="num break-all">{movimiento.business_key}</span>
        </Dato>
      </dl>
    </div>
  );
}
