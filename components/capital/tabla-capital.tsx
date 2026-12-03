import { CuerpoTabla, EncabezadoTabla, Tabla, Td, Th } from "@/components/ui/tabla";
import { formatoMoneda, formatoMultiplo, formatoPorcentaje } from "@/lib/formato";
import type { CapitalDeSocio } from "@/lib/queries/lectura";

/** `participacion_pct`/`hurdle_anual_pct` llegan como fracción (0.35), igual
 * que `tir_proyecto` en `KpisInformativosProforma` — mismo motivo. */
function comoPorcentaje(fraccion: number | null): number | null {
  return fraccion == null ? null : fraccion * 100;
}

/**
 * El cap table del proyecto — task 032 Fase 3. Solo lectura, mismo patrón
 * exacto que `TablaCaja`: sin filtros, sin edición, sin movimientos de
 * capital detallados (eso queda para una fase posterior, o para expandir la
 * fila — decidido en implementación que no hacía falta todavía con los
 * proyectos de hoy).
 *
 * MOIC en `null` se muestra como "—", nunca como 0 — regla de presentación
 * de este proyecto (misma que Egresos/Tesorería): "sin aportación registrada
 * todavía" y "el múltiplo es cero" son afirmaciones distintas.
 */
export function TablaCapital({ socios }: { socios: readonly CapitalDeSocio[] }) {
  return (
    <Tabla className="min-w-[860px]">
      <EncabezadoTabla>
        <tr className="whitespace-nowrap border-b">
          <Th>Socio</Th>
          <Th className="text-right">Comprometido</Th>
          <Th className="text-right">Participación</Th>
          <Th className="text-right">Hurdle anual</Th>
          <Th className="text-right">Aportado</Th>
          <Th className="text-right">Distribuido</Th>
          <Th className="text-right">MOIC</Th>
        </tr>
      </EncabezadoTabla>

      <CuerpoTabla>
        {socios.map((socio) => (
          <tr key={socio.tercero_id} className="whitespace-nowrap">
            <Td className="font-medium">{socio.socio}</Td>
            <Td className="num text-right">
              {formatoMoneda(socio.capital_comprometido)}
            </Td>
            <Td className="num text-right text-muted-foreground">
              {formatoPorcentaje(comoPorcentaje(socio.participacion_pct))}
            </Td>
            <Td className="num text-right text-muted-foreground">
              {formatoPorcentaje(comoPorcentaje(socio.hurdle_anual_pct))}
            </Td>
            <Td className="num text-right">{formatoMoneda(socio.aportado)}</Td>
            <Td className="num text-right">{formatoMoneda(socio.distribuido)}</Td>
            <Td className="num text-right font-medium">
              {formatoMultiplo(socio.moic)}
            </Td>
          </tr>
        ))}
      </CuerpoTabla>
    </Tabla>
  );
}
