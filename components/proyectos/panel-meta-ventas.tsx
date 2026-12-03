import { MarcoGrafica } from "@/components/graficas/marco";
import { Mini } from "@/components/ui/mini";
import { formatoMoneda, formatoMonedaKpi, formatoPorcentaje } from "@/lib/formato";
import { proporcionPct } from "@/lib/graficas/escala";
import { colorDeSerie, type Serie } from "@/lib/graficas/series";
import type { ResumenProyecto, ValorProyecto } from "@/lib/queries/lectura";

// Colores de segmento: mismo mapa de acentos que el task 033 §3.1 propone
// para "ingreso firme" (chart-5, verde-azul). Apartado y disponible no están
// en esa lista explícita; se eligen dos series distintas del set de siete
// para que la barra distinga los tres segmentos de un vistazo.
const SERIE_FIRME: Serie = 5;
const SERIE_APARTADO: Serie = 4;
const SERIE_DISPONIBLE: Serie = 7;

/**
 * "Avance hacia meta de ventas" — task 033 §1 fila 12, §5. Minis + barra de
 * 3 segmentos + párrafo narrativo de dos ramas, al estilo Águilas.
 *
 * Toda cifra llega ya calculada de `lectura.v_resumen_proyecto` (migración
 * 034): esta pieza solo compara (`>=`, `===`), formatea y decide cuántos
 * píxeles ocupa cada segmento (`proporcionPct`). Cero sumas nuevas.
 */
export function PanelMetaVentas({
  resumen,
  valor,
}: {
  resumen: ResumenProyecto;
  valor: ValorProyecto;
}) {
  const titulo = "Avance hacia meta de ventas";

  if (resumen.meta_ventas == null) {
    return (
      <MarcoGrafica
        titulo={titulo}
        sinDato="Sin proforma cargada: la meta de ventas sale de ahí."
      />
    );
  }

  const metaVentas = resumen.meta_ventas;

  // Ancho de referencia de la barra: el mayor entre la meta y el inventario
  // completo a precio de lista. Es traducir dos números ya conocidos a un
  // rango de píxeles (como hace `marcas()`/`escalaLineal()` en toda gráfica
  // de este proyecto), no una métrica de negocio nueva.
  const totalReferencia =
    valor.valor_total != null
      ? Math.max(metaVentas, valor.valor_total)
      : metaVentas;

  const segmentos: { etiqueta: string; valor: number; serie: Serie }[] = [
    { etiqueta: "Vendido firme", valor: resumen.ingreso_firme, serie: SERIE_FIRME },
    { etiqueta: "Apartado", valor: resumen.ingreso_apartado, serie: SERIE_APARTADO },
    {
      etiqueta: "Disponible (lista)",
      valor: resumen.ingreso_disponible,
      serie: SERIE_DISPONIBLE,
    },
  ];

  // El inventario cubre la meta cuando la vista ya lo dice de dos formas
  // equivalentes: `faltante_para_meta` en cero, o el saldo contra la meta en
  // no-negativo. Es un `>=`/`===`, no un cálculo.
  const cubreLaMeta =
    resumen.faltante_para_meta === 0 ||
    (resumen.inventario_vs_meta != null && resumen.inventario_vs_meta >= 0);

  const inventarioVsMetaTexto =
    resumen.inventario_vs_meta == null
      ? "—"
      : `${resumen.inventario_vs_meta > 0 ? "+" : ""}${formatoMoneda(resumen.inventario_vs_meta)}`;

  const acentoInventarioVsMeta =
    resumen.inventario_vs_meta == null
      ? undefined
      : resumen.inventario_vs_meta >= 0
        ? ("success" as const)
        : ("destructive" as const);

  return (
    <MarcoGrafica
      titulo={`${titulo} · ${formatoMonedaKpi(metaVentas)} (proforma)`}
    >
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <Mini
          etiqueta="Vendido firme"
          valor={formatoMoneda(resumen.ingreso_firme)}
          acento={SERIE_FIRME}
        />
        <Mini
          etiqueta="Apartado"
          valor={formatoMoneda(resumen.ingreso_apartado)}
          acento={SERIE_APARTADO}
        />
        {/*
          Sin acento de texto a propósito (code review, task 033 Fase 5):
          `--chart-7` en tema claro da 3.51:1 contra el fondo, por debajo del
          mínimo AA de 4.5:1 para texto de 17px. El segmento de la barra de
          abajo sí usa `SERIE_DISPONIBLE` como relleno — ahí es un color de
          superficie, no texto pequeño, y el número real va escrito al lado
          en `text-foreground` de cualquier forma.
        */}
        <Mini
          etiqueta="Disponible (lista)"
          valor={formatoMoneda(resumen.ingreso_disponible)}
        />
        <Mini
          etiqueta="Inventario vs. meta"
          valor={inventarioVsMetaTexto}
          acento={acentoInventarioVsMeta}
        />
      </div>

      <div
        className="mt-4 flex h-3 w-full overflow-hidden rounded-full bg-muted"
        role="img"
        aria-label={`Avance hacia la meta de ventas de ${formatoMoneda(metaVentas)}: ${segmentos
          .map((s) => `${s.etiqueta} ${formatoMoneda(s.valor)}`)
          .join(", ")}.`}
      >
        {segmentos.map((s) => {
          const pct = proporcionPct(s.valor, totalReferencia);
          if (pct == null || pct === 0) return null;
          return (
            <div
              key={s.etiqueta}
              className="h-full"
              style={{ width: `${pct}%`, background: colorDeSerie(s.serie) }}
              title={`${s.etiqueta}: ${formatoMoneda(s.valor)}`}
            />
          );
        })}
      </div>

      <p className="mt-2 text-nota text-muted-foreground">
        {formatoPorcentaje(resumen.pct_firme_sobre_meta)} vendido firme sobre la meta
      </p>

      <p className="mt-3 text-cuerpo text-foreground">
        {cubreLaMeta ? (
          <>
            El inventario completo a precio de lista suma{" "}
            <span className="num font-semibold text-primary">
              {formatoMonedaKpi(valor.valor_total)}
            </span>
            , que cubre la meta.
          </>
        ) : (
          <>
            Faltan{" "}
            <span className="num font-semibold text-primary">
              {formatoMonedaKpi(resumen.faltante_para_meta)}
            </span>{" "}
            para alcanzar la meta de{" "}
            <span className="num font-semibold text-primary">
              {formatoMonedaKpi(metaVentas)}
            </span>
            .
          </>
        )}
      </p>
    </MarcoGrafica>
  );
}
