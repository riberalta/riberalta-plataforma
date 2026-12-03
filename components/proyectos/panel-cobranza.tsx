import Link from "next/link";
import { EnlaceUnidad } from "@/components/ui/enlace-unidad";
import { Mini } from "@/components/ui/mini";
import { CuerpoTabla, EncabezadoTabla, Tabla, Td, Th } from "@/components/ui/tabla";
import { conVentaRegistrada } from "@/lib/cobranza";
import { cn } from "@/lib/cn";
import {
  formatoEntero,
  formatoMoneda,
  formatoMonedaKpi,
  formatoPorcentaje,
  GUION,
} from "@/lib/formato";
import { proporcionPct } from "@/lib/graficas/escala";
import type { UnidadDeCobranza, ValorProyecto } from "@/lib/queries/lectura";

/** Cuántas filas se muestran antes de mandar a `/cobranza` — task 033 §1 #14. */
const TOPE_FILAS = 10;

/**
 * "Cobranza · cobrado vs. por cobrar" (task 033 §1 #14): minis, barra y una
 * tabla por unidad con las que tienen saldo primero. Componente puro de
 * presentación — `valor` y `cobranza` ya vienen calculados por
 * `lectura.v_valor_proyecto` y `lectura.v_cobranza_unidad`; aquí solo se
 * filtra, ordena y formatea (regla 2 de CLAUDE.md).
 */
export function PanelCobranza({
  valor,
  cobranza,
  proyectoId,
  pctCobrado,
}: {
  valor: ValorProyecto;
  /** `cobranzaPorUnidad()` sin filtrar — el filtro de venta registrada va aquí. */
  cobranza: UnidadDeCobranza[];
  proyectoId: string;
  /** `ResumenProyecto.pct_cobrado`, ya calculado por la vista. */
  pctCobrado: number | null;
}) {
  // `cobranzaPorUnidad()` trae las 100 unidades del proyecto, disponibles
  // incluidas — su comentario en `lib/queries/lectura.ts` es explícito: filtrar
  // por venta registrada es responsabilidad de quien pinta, no de la vista,
  // porque una unidad disponible muestra su precio de lista entero como "por
  // cobrar" y aquí se leería como cartera vencida. Se reutiliza
  // `conVentaRegistrada()` de `lib/cobranza.ts` en vez de reescribir el
  // filtro: es la misma regla que ya usa `/cobranza` y el CSV, y las tres
  // pantallas no se pueden dar el lujo de decidirlo distinto.
  const conVenta = conVentaRegistrada(cobranza);

  // Primero las que tienen saldo pendiente, de mayor a menor; luego el resto
  // (liquidadas, sobrepagadas o sin precio de lista) en el orden que ya trae
  // la consulta (por etiqueta). Ordenar y particionar es lo que la regla 2
  // permite explícitamente — ninguna suma ni promedio.
  const conSaldo = conVenta
    .filter((u) => u.por_cobrar != null && u.por_cobrar > 0)
    .sort((a, b) => (b.por_cobrar ?? 0) - (a.por_cobrar ?? 0));
  const sinSaldoPendiente = conVenta.filter(
    (u) => u.por_cobrar == null || u.por_cobrar <= 0,
  );
  const ordenadas = [...conSaldo, ...sinSaldoPendiente];
  const visibles = ordenadas.slice(0, TOPE_FILAS);
  const hayMas = ordenadas.length > TOPE_FILAS;

  const anchoBarra = proporcionPct(valor.cobrado, valor.vendido);

  return (
    <section className="rounded-card border bg-card p-4 shadow-[var(--shadow)]">
      <p className="mb-3 text-micro font-semibold uppercase tracking-[.08em] text-muted-foreground">
        Cobranza · cobrado vs. por cobrar
      </p>

      <div className="flex flex-wrap gap-x-6 gap-y-3">
        <Mini
          etiqueta="Cobrado a hoy"
          valor={formatoMonedaKpi(valor.cobrado)}
          exacto={formatoMoneda(valor.cobrado)}
          acento="success"
        />
        <Mini
          // "Por cobrar", sin "(pactado)": `v_valor_proyecto.por_cobrar` es precio
          // de lista menos cobrado sobre las unidades con venta, no sale del plan
          // de pagos (`canonico.plan_pagos`). Revisión pre-entrega, task 034.
          etiqueta="Por cobrar"
          valor={
            valor.por_cobrar == null
              ? GUION
              : formatoMonedaKpi(valor.por_cobrar)
          }
          exacto={
            valor.por_cobrar == null ? undefined : formatoMoneda(valor.por_cobrar)
          }
        />
        <Mini
          etiqueta="% cobrado"
          valor={pctCobrado == null ? GUION : formatoPorcentaje(pctCobrado)}
        />
      </div>

      <div className="mt-4">
        {/*
          Mismo patrón que `components/egresos/barra-porcentaje.tsx`: la barra
          es decorativa (`aria-hidden`) y el color nunca es el único portador
          del dato — el número real, ya calculado por la vista
          (`resumen.pct_cobrado`), va escrito al lado, no derivado del ancho.
        */}
        <div className="flex items-center gap-3">
          <div
            className="h-2 flex-1 overflow-hidden rounded-full bg-muted"
            aria-hidden
          >
            <div
              className="h-full rounded-full bg-success"
              style={{ width: `${anchoBarra ?? 0}%` }}
            />
          </div>
          <span className="num shrink-0 text-dato font-medium">
            {pctCobrado == null ? GUION : formatoPorcentaje(pctCobrado)}
          </span>
        </div>
        <p className="mt-1.5 text-nota text-muted-foreground">
          {pctCobrado == null ? "Sin dato de avance de cobro" : "de lo vendido"}
        </p>
      </div>

      <div className="mt-4">
        {visibles.length === 0 ? (
          <p className="text-nota text-muted-foreground">
            Todavía no hay unidades con venta registrada.
          </p>
        ) : (
          <Tabla className="min-w-[640px]">
            <EncabezadoTabla>
              <tr className="whitespace-nowrap border-b">
                <Th>Unidad / cliente</Th>
                <Th className="text-right">Precio</Th>
                <Th className="text-right">Cobrado</Th>
                <Th className="text-right">Saldo</Th>
              </tr>
            </EncabezadoTabla>
            <CuerpoTabla>
              {visibles.map((unidad) => (
                <FilaUnidad
                  key={unidad.unidad_venta_id}
                  unidad={unidad}
                  proyectoId={proyectoId}
                />
              ))}
            </CuerpoTabla>
          </Tabla>
        )}
      </div>

      <div className="mt-3 flex items-center justify-between gap-3 text-nota">
        {hayMas && (
          <p className="text-muted-foreground">
            Mostrando {formatoEntero(TOPE_FILAS)} de{" "}
            {formatoEntero(ordenadas.length)} unidades con venta registrada.
          </p>
        )}
        <Link
          href={`/proyectos/${proyectoId}/cobranza`}
          className="ml-auto font-medium text-primary underline-offset-4 hover:underline"
        >
          Ver cobranza
        </Link>
      </div>
    </section>
  );
}

function FilaUnidad({
  unidad,
  proyectoId,
}: {
  unidad: UnidadDeCobranza;
  proyectoId: string;
}) {
  // La regla exacta del "✓ Liquidado": `por_cobrar <= 0` cubre tanto el
  // saldo en cero (liquidada) como el sobrepago (pagó de más, por_cobrar
  // negativo) — en las dos, no queda nada pendiente por cobrar, que es lo
  // que esta columna compacta necesita decir. `null` es distinto a propósito
  // y NO se pinta como liquidado: una unidad con venta registrada pero sin
  // `precio_lista` capturado no tiene saldo que se pueda afirmar en cero, y
  // "usa un GUION, nunca inventes un cero" es la regla del resto de la
  // aplicación (`lib/formato.ts`). El detalle completo con la palabra
  // "sobrepago" vive en `/cobranza`, que sí distingue los dos casos.
  const liquidada = unidad.por_cobrar != null && unidad.por_cobrar <= 0;
  const saldoTexto =
    unidad.por_cobrar == null
      ? GUION
      : liquidada
        ? "✓ Liquidado"
        : formatoMoneda(unidad.por_cobrar);
  const colorSaldo =
    unidad.por_cobrar == null
      ? "text-muted-foreground"
      : liquidada
        ? "text-success"
        : "text-foreground";

  return (
    <tr className="whitespace-nowrap">
      <Td>
        {/* Task 043: unidad y cliente en un solo enlace al detalle de la
            unidad — no hay página de cliente, y dos enlaces al mismo destino
            en la misma celda serían dos paradas de tabulador para nada. */}
        <EnlaceUnidad
          proyectoId={proyectoId}
          unidadVentaId={unidad.unidad_venta_id}
        >
          <span className="font-medium">{unidad.etiqueta}</span>
          {unidad.cliente && (
            <span className="text-muted-foreground"> · {unidad.cliente}</span>
          )}
        </EnlaceUnidad>
      </Td>
      <Td className="num text-right">{formatoMoneda(unidad.precio_lista)}</Td>
      <Td className="num text-right">{formatoMoneda(unidad.cobrado)}</Td>
      <Td className={cn("num text-right font-medium", colorSaldo)}>
        {saldoTexto}
      </Td>
    </tr>
  );
}
