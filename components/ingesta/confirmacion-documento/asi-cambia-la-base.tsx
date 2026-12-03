import { Alerta } from "@/components/ui/alerta";
import { formatoFecha } from "@/lib/formato";
import { dineroExacto } from "./formato";
import type { ResultadoSimulacion } from "@/lib/ingesta/promocion";

/**
 * "Así cambia la base" — task 062 §3.6, bloque 2. Lo que la simulación
 * (`ingesta.simular_corrida`, migración 047) midió dentro de una transacción
 * que siempre revierte: filas nuevas, versiones que se cierran y campos que
 * cambian. **Todos los totales vienen sumados de SQL**; aquí solo se
 * formatean (regla 1: ninguna suma de dinero en el navegador).
 */

const NOMBRE_CAMPO: Record<string, string> = {
  precio_lista: "precio de lista",
  cliente: "cliente",
  fecha_venta: "fecha de venta",
  estatus: "estatus",
};

const dinero = dineroExacto;

function valorDeCampo(campo: string, valor: string | null): string {
  if (valor === null || valor === "") return "vacío";
  if (campo === "precio_lista") return dinero(valor);
  if (campo === "fecha_venta") return formatoFecha(valor);
  return valor;
}

/** Una línea para el diálogo de confirmación: conteos, no montos calculados aquí. */
export function resumenDeAplicacion(s: ResultadoSimulacion): string {
  const partes: string[] = [];
  for (const p of s.diff.planesNuevos) partes.push(`Se agregarán ${p.pagos} pagos pactados a ${p.unidad}`);
  for (const p of s.diff.planesCerrados) partes.push(`se cerrará el plan anterior de ${p.unidad} (${p.pagos} pagos)`);
  if (s.diff.unidadesCambios.length > 0) partes.push(`se actualizarán ${s.diff.unidadesCambios.length} dato(s) de la ficha`);
  for (const c of s.diff.contratosNuevos) partes.push(`se registrará el contrato de ${c.contratista}`);
  for (const c of s.diff.contratosCerrados) partes.push(`se cerrará la versión anterior del contrato ${c.codigo ?? ""}`.trim());
  if (s.proveedoresNuevos.length > 0) partes.push(`se darán de alta ${s.proveedoresNuevos.length} persona(s) o empresa(s) nuevas`);
  return partes.length > 0 ? `${partes.join("; ")}.` : "No hay cambios que aplicar.";
}

function Linea({ signo, clase, children }: { signo: string; clase: string; children: React.ReactNode }) {
  return (
    <li className="flex gap-2">
      <span className={`w-4 shrink-0 text-center font-semibold ${clase}`} aria-hidden>
        {signo}
      </span>
      <span>{children}</span>
    </li>
  );
}

export function AsiCambiaLaBase({ simulacion }: { simulacion: ResultadoSimulacion }) {
  const d = simulacion.diff;
  const vacio =
    d.planesNuevos.length + d.planesCerrados.length + d.unidadesCambios.length + d.contratosNuevos.length + d.contratosCerrados.length === 0;

  return (
    <div className="space-y-3">
      {vacio ? (
        <p className="text-nota text-muted-foreground">Esta lectura no cambia ninguna fila.</p>
      ) : (
        <ul className="space-y-1.5 text-dato">
          {d.planesNuevos.map((p) => (
            <Linea key={`pn-${p.unidad}`} signo="+" clase="text-success">
              <strong>{p.pagos} pagos pactados para {p.unidad}</strong> · total {dinero(p.total)} · del{" "}
              {formatoFecha(p.primera)} al {formatoFecha(p.ultima)}
              {p.cliente ? ` · a nombre de ${p.cliente}` : ""}
            </Linea>
          ))}
          {d.planesCerrados.map((p) => (
            <Linea key={`pc-${p.unidad}`} signo="×" clase="text-destructive">
              Se cierra el plan vigente de {p.unidad} ({p.pagos} pagos · total {dinero(p.total)}). No se borra: queda en
              el historial.
            </Linea>
          ))}
          {d.unidadesCambios.map((c) => (
            <Linea key={`uc-${c.unidad}-${c.campo}`} signo="~" clase="text-warning">
              {c.unidad}: {NOMBRE_CAMPO[c.campo] ?? c.campo} {valorDeCampo(c.campo, c.antes)} →{" "}
              <strong>{valorDeCampo(c.campo, c.despues)}</strong>
            </Linea>
          ))}
          {d.contratosNuevos.map((c) => (
            <Linea key={`cn-${c.contratista}-${c.codigo ?? ""}`} signo="+" clase="text-success">
              <strong>Contrato de obra con {c.contratista}</strong> · {c.partida} · {dinero(c.monto)}
              {c.codigo ? ` · ${c.codigo}` : ""}
            </Linea>
          ))}
          {d.contratosCerrados.map((c) => (
            <Linea key={`cc-${c.codigo ?? ""}-${c.monto}`} signo="×" clase="text-destructive">
              Se cierra la versión vigente del contrato {c.codigo ?? ""} ({dinero(c.monto)}). Queda en el historial.
            </Linea>
          ))}
          {d.gastosReligados > 0 && (
            <Linea signo="~" clase="text-warning">
              {d.gastosReligados} pago(s) ya registrados pasan del contrato anterior al nuevo.
            </Linea>
          )}
          {simulacion.proveedoresNuevos.map((t) => (
            <Linea key={`tn-${t.id}`} signo="+" clase="text-success">
              Nuevo en el catálogo: {t.nombre}
            </Linea>
          ))}
        </ul>
      )}

      {d.planesNuevos
        .filter((p) => !p.cuadra)
        .map((p) => (
          <Alerta
            key={`aviso-${p.unidad}`}
            variante="warn"
            titulo={`El plan de ${p.unidad} no suma su precio de lista`}
            texto={`Plan ${dinero(p.total)} contra precio de lista ${dinero(p.precio_lista)}. Si el contrato manda, palomea "Actualizar el precio de lista" en las correcciones.`}
          />
        ))}
      {d.planesCerrados
        .filter((p) => p.de_hoja)
        .map((p) => (
          <Alerta
            key={`hoja-${p.unidad}`}
            variante="warn"
            titulo={`El plan actual de ${p.unidad} viene de la hoja de cobranza`}
            texto="Ese calendario suele reflejar cómo se está pagando de verdad. Si aplicas este contrato, se reemplaza por los términos del contrato (el anterior queda en el historial). Si la hoja está al día, descarta esta lectura."
          />
        ))}
      {d.advertencias.map((a) => (
        <Alerta
          key={`adv-${a.unidad}`}
          variante="warn"
          titulo={`${a.unidad} está a nombre de otra persona`}
          texto={`En la base: ${a.en_base}. En el documento: ${a.en_documento}. Si el contrato es correcto, palomea "Actualizar el cliente" en las correcciones.`}
        />
      ))}
    </div>
  );
}
