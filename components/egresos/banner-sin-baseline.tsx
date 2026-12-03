import { Alerta } from "@/components/ui/alerta";

/**
 * El insumo que falta, dicho en la pantalla.
 *
 * `canonico.presupuesto` está vacío, así que `v_real_vs_presupuesto` devuelve
 * las once partidas con `presupuestado` en cero. **La tabla de comparación no
 * se renderiza**, y la regla es dura: pintarla produciría 100 % de sobregiro en
 * las once partidas y una variación negativa por el total erogado. Una cartera
 * entera en rojo por un dato que nadie ha entregado.
 *
 * El banner es persistente a propósito. Convierte un hueco de datos en una
 * petición concreta al cliente, y los días que tarde en entregarlo **pausan el
 * conteo de los 45 días** (carta §09). Es la mejor herramienta de cobranza de
 * insumos que hay en el producto, y por eso se ve en vez de esconderse.
 */
export function BannerSinBaseline({ puedeCargar }: { puedeCargar: boolean }) {
  return (
    <Alerta
      variante="warn"
      titulo="Sin presupuesto baseline"
      texto={
        <>
          Se ve el erogado real y su reparto por partida, pero no la comparación
          contra lo presupuestado: <strong className="font-medium">nadie ha
          cargado el baseline</strong>, así que no hay contra qué comparar.
          Mostrar la columna en cero diría que las once partidas están 100 %
          sobregiradas, que es falso.
          {puedeCargar && (
            <>
              {" "}
              El módulo de carga de presupuesto todavía no existe; llega con la
              zona de ingesta. Mientras tanto, el archivo se entrega por el canal
              de siempre.
            </>
          )}
        </>
      }
    />
  );
}
