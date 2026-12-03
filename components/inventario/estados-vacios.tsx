import Link from "next/link";

/**
 * Los estados vacíos del inventario y del detalle (`wireframe.md:812-831`).
 *
 * Cada uno dice qué falta y qué hacer al respecto. La regla que los une es la
 * nota 4 del wireframe: **donde no hay dato va texto, no un símbolo que se lea
 * como cero.** Cuatro ceros alineados y un proyecto sin cargar se ven igual en
 * pantalla y no son lo mismo, y confundirlos es exactamente lo que destruye la
 * confianza que este producto viene a construir.
 */

function Marco({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-card border border-dashed bg-card p-8 text-center">
      {children}
    </div>
  );
}

function Titulo({ children }: { children: React.ReactNode }) {
  return <p className="text-cuerpo font-semibold">{children}</p>;
}

function Texto({ children }: { children: React.ReactNode }) {
  return (
    <p className="mx-auto mt-2 max-w-prose text-nota text-muted-foreground">
      {children}
    </p>
  );
}

/**
 * 1 · El proyecto no tiene ni una unidad de venta.
 *
 * El enlace a la zona de carga solo aparece para quien puede cargar. **No es
 * autorización** —eso vive en `lib/db/alcance.ts` y en la comprobación de la
 * página de carga—: es no ofrecerle a alguien una puerta que le van a cerrar.
 */
export function SinUnidades({
  proyectoId,
  puedeCargar,
}: {
  proyectoId: string;
  puedeCargar: boolean;
}) {
  return (
    <Marco>
      <Titulo>Todavía no subes la lista de precios</Titulo>
      <Texto>
        Sin inventario no hay valor de proyecto ni porcentaje de avance
        comercial. Es el primer archivo que conviene cargar.
      </Texto>
      {puedeCargar && (
        <Link
          href={`/proyectos/${proyectoId}/carga`}
          className="mt-4 inline-flex min-h-9 items-center rounded-[6px] border border-primary/35 bg-primary/10 px-3 text-dato font-medium text-primary transition-colors hover:bg-primary/18"
        >
          Ir a la zona de carga
        </Link>
      )}
    </Marco>
  );
}

/** 2 · Hay unidades, pero ninguna pasa el filtro o la búsqueda. */
export function SinCoincidencias({ href }: { href: string }) {
  return (
    <Marco>
      <Titulo>Ninguna unidad coincide</Titulo>
      <Texto>
        El proyecto sí tiene inventario cargado; lo que no hay es una unidad que
        cumpla con lo que estás filtrando.
      </Texto>
      <Link
        href={href}
        className="mt-4 inline-flex min-h-9 items-center rounded-[6px] border bg-elevated px-3 text-dato font-medium transition-colors hover:bg-muted"
      >
        Quitar los filtros
      </Link>
    </Marco>
  );
}

/** 3 · Unidad disponible: no hay venta que mostrar, y eso es lo normal. */
export function SinVenta() {
  return (
    <p className="text-nota text-muted-foreground">
      Sin venta registrada. La unidad está disponible: no tiene cliente, ni
      canal, ni precio pactado distinto del de lista.
    </p>
  );
}

/**
 * 4 · La unidad no tiene un solo pago aplicado.
 *
 * Distinto de "no hay plan de pagos": aquí lo que falta es el cobro, no el
 * contrato.
 */
export function SinCobranza() {
  return (
    <p className="text-nota text-muted-foreground">
      Sin pagos aplicados a esta unidad. Si esperabas ver alguno, puede que el
      cobro haya entrado sin unidad asignada.
    </p>
  );
}

/**
 * 5 · Hay pagos, pero ninguno trae archivo de origen.
 *
 * No debería pasar con la carga histórica —los 284 pagos vienen de un Excel—,
 * pero un pago capturado a mano en el futuro caerá justo aquí, y es preferible
 * que lo diga a que el bloque aparezca vacío y parezca roto.
 */
export function SinTrazabilidad() {
  return (
    <p className="text-nota text-muted-foreground">
      Ninguno de los pagos de esta unidad trae archivo de origen. Se capturaron
      directamente, sin pasar por una ingesta.
    </p>
  );
}
