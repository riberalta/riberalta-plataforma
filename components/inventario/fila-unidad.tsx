import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Td } from "@/components/ui/tabla";
import { etiquetaCanal, etiquetaEstatus, varianteEstatus } from "@/lib/etiquetas";
import {
  formatoMetros,
  formatoMoneda,
  formatoNumero,
  formatoPorCobrar,
  GUION,
} from "@/lib/formato";
import type { UnidadDeVenta } from "@/lib/queries/lectura";

/**
 * Un renglón del inventario: nueve columnas y, cuando toca, su sub-renglón.
 *
 * **La fila entera es el enlace.** El `<a>` vive en la celda de la etiqueta y
 * se estira sobre el renglón con `after:absolute after:inset-0`, en vez de
 * envolver el `<tr>` —que no es HTML válido— o de cablear un `onClick` con
 * `useRouter` —que convertiría toda la tabla en componente cliente y dejaría
 * sin destino visible a quien navegue por teclado—. Así hay un solo enlace por
 * fila, con su URL real, y el foco cae donde debe.
 */
export function FilaUnidad({
  unidad,
  href,
}: {
  unidad: UnidadDeVenta;
  href: string;
}) {
  const canal = etiquetaCanal(unidad.canal);
  const porCobrar = formatoPorCobrar(unidad.por_cobrar);
  const fusionada = unidad.unidades_fisicas > 1;

  return (
    // `whitespace-nowrap` en toda la fila, no solo en las cifras. Con las
    // columnas comprimidas, "154.39 m²" se partía en dos líneas y el `−` de
    // P1-05 quedaba en un renglón y "$7,249,469.00" en el siguiente: un signo
    // separado de su número es exactamente lo que la Decisión 5 quería evitar.
    // Las filas medían 57 px contra los 34-38 que promete el tema.
    //
    // La salida es la que el propio `ui/tabla.tsx` ya eligió: el contenedor se
    // desplaza en horizontal antes que comprimir columnas. Los nombres de
    // cliente entran en el mismo trato porque una fila de dos líneas rompe la
    // densidad igual, venga de una cifra o de un apellido largo.
    <tr className="relative whitespace-nowrap transition-colors hover:bg-elevated focus-within:bg-elevated">
      <Td className="font-medium">
        <Link
          href={href}
          className="after:absolute after:inset-0 after:content-['']"
        >
          {unidad.etiqueta}
        </Link>
        {fusionada && (
          <>
            {" "}
            <span
              title={`${unidad.unidades_fisicas} unidades físicas`}
              aria-hidden
            >
              ⧉
            </span>
            <span className="block text-micro text-muted-foreground">
              {unidad.unidades_fisicas} unidades físicas
            </span>
          </>
        )}
      </Td>

      <Td>
        {/*
          `leading-none` solo en la tabla. El badge mide 25 px por el
          interlineado de su texto, y con el `py-2` de la celda empujaba la fila
          a 42 px contra los 34-38 que promete el tema: era la celda más alta de
          las nueve y marcaba la altura de todas.

          Va como clase extra y no bajando el `py-2` de la celda porque `cn()`
          no resuelve utilidades en conflicto —no hay `tailwind-merge`, y está
          documentado en `lib/cn.ts`—, así que `py-1` y `py-2` juntos dependerían
          del orden del stylesheet. `leading-none` no choca con nada.
        */}
        <Badge
          texto={etiquetaEstatus(unidad.estatus)}
          variante={varianteEstatus(unidad.estatus)}
          className="leading-none"
        />
      </Td>

      <Td className={canal ? undefined : "text-muted-foreground"}>
        {canal ?? GUION}
      </Td>

      <Td className={unidad.cliente ? undefined : "text-muted-foreground"}>
        {unidad.cliente ?? GUION}
      </Td>

      <Td className="num text-right">{formatoMetros(unidad.m2_total)}</Td>

      <Td className="num text-right">{formatoMoneda(unidad.precio_lista)}</Td>

      <Td
        className={
          unidad.precio_m2 == null
            ? "num text-right text-muted-foreground"
            : "num text-right"
        }
      >
        {formatoNumero(unidad.precio_m2)}
      </Td>

      <Td className="num text-right">{formatoMoneda(unidad.cobrado)}</Td>

      {/*
        Un `por_cobrar` negativo es sobrepago, no deuda: se recibió más que el
        precio de lista. La convención `.neg → destructive` saldría al revés
        —aquí el rojo significa "se debe dinero"— y el verde sugeriría un asunto
        resuelto, que un sobrepago de siete millones no es. Va neutro, con el
        signo explícito y con la palabra al lado, porque el color solo no es
        dato auditable.
      */}
      <Td className={`num text-right ${porCobrar.clase}`}>
        {porCobrar.texto}
        {porCobrar.nota && (
          <span className="ml-1.5 font-sans text-micro">{porCobrar.nota}</span>
        )}
      </Td>
    </tr>
  );
}
