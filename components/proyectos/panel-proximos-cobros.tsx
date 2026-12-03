import Link from "next/link";
import { Mini } from "@/components/ui/mini";
import { formatoMes, formatoMoneda, formatoMonedaKpi, hoyIso } from "@/lib/formato";
import type {
  CapitalDeSocio,
  MesDeCobranzaDelProyecto,
  ResumenProyecto,
} from "@/lib/queries/lectura";

/**
 * Panel "Próximos cobros pactados" del resumen del proyecto — task 033 §5,
 * inventario §1 fila 16 ("Calendario de pagos pendientes" de Águilas).
 *
 * A propósito **sin total**: sumar los tres renglones sería el `reduce()`
 * que la regla 2 de `CLAUDE.md` prohíbe en un componente. Si algún día hace
 * falta el total de "por cobrar en los próximos 3 meses", es la columna
 * opcional `por_cobrar_3_meses` que el task doc deja anotada en
 * `v_resumen_proyecto` (§4.2) — no una suma aquí.
 */
export function PanelProximosCobros({
  cobranzaMensual,
  capital,
  resumen,
  proyectoId,
}: {
  cobranzaMensual: readonly MesDeCobranzaDelProyecto[];
  capital: readonly CapitalDeSocio[];
  resumen: ResumenProyecto;
  proyectoId: string;
}) {
  // `hoyIso()` lee la fecha del sistema en la zona de México y la devuelve
  // como texto `YYYY-MM-DD` — leer el reloj no es la aritmética que la regla
  // 2 prohíbe. `slice` arma el primer día del mes en curso sobre ese texto,
  // sin sumar ni restar nada, para comparar contra `mes` (`YYYY-MM-01`) tal
  // como lo entrega `cobranzaMensual()`.
  const mesActual = `${hoyIso().slice(0, 7)}-01`;

  // `cobranzaMensual()` viene descendente (del mes más reciente al más
  // antiguo); filtrar a los meses futuros/actual, ordenar ascendente y
  // tomar los primeros tres es leer y acotar la lista, no sumarla.
  const proximos = cobranzaMensual
    .filter((m) => m.mes >= mesActual)
    .sort((a, b) => a.mes.localeCompare(b.mes))
    .slice(0, 3);

  // Decisión: `capital_aportado` (lo que ya entró en efectivo) sobre
  // `capital_comprometido` (el compromiso total, incluya o no lo ya
  // aportado) — es el criterio de "capital propio" que Águilas muestra en
  // este mismo panel. Sin cap table, `capital_aportado` es `null` y
  // `formatoMonedaKpi` lo pinta como GUION, nunca como `$0`.
  //
  // 🚨 Ya NO se cae a `capital_comprometido` (revisión pre-entrega, task 034,
  // 7-sep-2026): un compromiso y un aporte en efectivo son categorías
  // distintas, y cambiar de una a otra bajo la misma etiqueta según qué
  // columna venga vacía habría mostrado $844.9M "propios" que nadie ha
  // desembolsado. Si Alex decide que aquí va lo comprometido, se cambia la
  // columna y la etiqueta juntas — no se mezclan.
  const capitalPropio = resumen.capital_aportado;

  return (
    <section>
      <h2 className="text-micro font-semibold uppercase tracking-[.08em] text-primary">
        Próximos cobros pactados
      </h2>

      <div className="mt-3">
        {proximos.length === 0 ? (
          <p className="text-nota text-muted-foreground">
            Sin cobranza programada para los próximos meses.
          </p>
        ) : (
          <div className="space-y-1">
            <div className="grid grid-cols-3 gap-2 text-micro font-semibold uppercase tracking-[.08em] text-muted-foreground">
              <span>Mes</span>
              <span className="text-right">Programado</span>
              <span className="text-right">Recibido</span>
            </div>
            {proximos.map((m) => (
              <div
                key={m.mes}
                className="grid grid-cols-3 gap-2 border-t border-border/60 py-1.5 text-dato"
              >
                <span>{formatoMes(m.mes)}</span>
                <span className="num text-right">{formatoMoneda(m.programado)}</span>
                <span className="num text-right">{formatoMoneda(m.recibido)}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="mt-4 flex flex-wrap items-end gap-6 border-t border-border/60 pt-3">
        <Mini etiqueta="Capital propio" valor={formatoMonedaKpi(capitalPropio)} />
        <Mini etiqueta="Socios" valor={String(capital.length)} />
      </div>

      <Link
        href={`/proyectos/${proyectoId}/capital`}
        className="mt-3 inline-block text-nota font-medium text-primary underline-offset-4 hover:underline"
      >
        Ver capital
      </Link>
    </section>
  );
}
