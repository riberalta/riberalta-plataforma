import { MarcoGrafica } from "@/components/graficas/marco";
import { dominioDe, escalaLineal, acotar } from "@/lib/graficas/escala";
import { colorDeSerie, type Serie } from "@/lib/graficas/series";

export type ValorDeBarra = {
  /** Ya calculado por la vista. `null` es "sin dato", no cero. */
  valor: number | null;
  serie: Serie;
  /** Texto que se escribe junto a la barra. Default: `formato(valor)`. */
  texto?: string;
};

export type FilaDeBarras = {
  etiqueta: string;
  /** Una barra por valor: una sola (avance por concepto) o dos pareadas (real vs presupuesto). */
  valores: readonly ValorDeBarra[];
  /** Renglón secundario bajo la etiqueta (p. ej. "84 % ejercido"). */
  nota?: string;
};

/**
 * Barras horizontales, una o varias por renglón — task 027.
 *
 * Todas las barras comparten un solo eje: el máximo de todos los valores
 * (`dominioDe`, con el cero incluido). Un valor negativo (notas de crédito
 * por encima de los cargos) se pinta en cero de ancho y su número conserva
 * el signo — la barra pierde precisión, el dato no. Un valor `null` deja
 * la pista vacía y escribe "—" (lo que devuelva `formato(null)`).
 *
 * `dominioFijo` sirve para porcentajes: `[0, 100]` hace que un avance del
 * 40 % ocupe el 40 % de la pista, no el 100 % por ser el mayor.
 */
export function BarrasHorizontales({
  titulo,
  descripcion,
  filas,
  formato,
  leyenda,
  dominioFijo,
  className,
}: {
  titulo: string;
  descripcion?: string;
  filas: readonly FilaDeBarras[];
  formato: (valor: number | null) => string;
  leyenda?: readonly { etiqueta: string; serie: Serie }[];
  dominioFijo?: readonly [number, number];
  className?: string;
}) {
  const dominio =
    dominioFijo ?? dominioDe(filas.flatMap((f) => f.valores.map((v) => v.valor)));
  const sinDato =
    filas.length === 0 || dominio === null ? "Sin dato para esta gráfica todavía." : null;
  const escala = dominio ? escalaLineal([0, Math.max(dominio[1], 0)], [0, 100]) : null;

  return (
    <MarcoGrafica
      titulo={titulo}
      descripcion={descripcion}
      leyenda={leyenda}
      sinDato={sinDato}
      className={className}
    >
      <ul className="space-y-2.5">
        {filas.map((fila) => (
          <li
            key={fila.etiqueta}
            // En móvil la etiqueta va arriba de la barra: con 9 rem de etiqueta
            // y 6 rem de número, a 320 px la pista quedaba de unos pocos píxeles.
            className="grid gap-x-3 gap-y-1 sm:grid-cols-[minmax(0,9rem)_1fr] sm:items-center"
          >
            <div className="min-w-0">
              <p className="truncate text-dato text-foreground" title={fila.etiqueta}>
                {fila.etiqueta}
              </p>
              {fila.nota && <p className="text-micro text-muted-foreground">{fila.nota}</p>}
            </div>
            <div className="space-y-1">
              {fila.valores.map((v, i) => {
                const ancho =
                  v.valor == null || !escala ? 0 : acotar(escala(v.valor), 0, 100);
                return (
                  <div key={i} className="flex items-center gap-2">
                    <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted" aria-hidden>
                      {ancho > 0 && (
                        <div
                          className="h-full rounded-full"
                          style={{ width: `${ancho}%`, background: colorDeSerie(v.serie) }}
                        />
                      )}
                    </div>
                    <span className="num w-24 shrink-0 text-right text-nota text-foreground">
                      {v.texto ?? formato(v.valor)}
                    </span>
                  </div>
                );
              })}
            </div>
          </li>
        ))}
      </ul>
    </MarcoGrafica>
  );
}
