"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";
import { guardarCorreccionesDocumento } from "@/app/actions/documentos-libres";
import { Boton } from "@/components/ui/boton";
import { PERIODICIDADES } from "@/lib/documentos-libres/esquemas";
import type { CampoFicha, Interpretacion } from "@/lib/documentos-libres/interpretar";
import { dineroExacto } from "./formato";

/**
 * "Corrige o decide" — task 062 §3.6, bloque 3 (la mitad de corregir). Lo que
 * un humano tiene que decidir (unidad, fechas que el contrato no trae, qué
 * datos de la ficha se actualizan, descuadres) y los valores leídos, editables.
 *
 * Guardar no aplica nada: re-interpreta (sin volver a llamar al modelo) y la
 * página se vuelve a pintar con las dudas que queden. Aplicar es el botón del
 * bloque "Así cambia la base".
 */

const claseCampo = "min-h-9 w-full rounded-[6px] border bg-elevated px-2 text-dato text-foreground";
const claseEtiqueta = "block text-micro uppercase tracking-[.08em] text-muted-foreground";

const NOMBRE_FICHA: Record<CampoFicha, string> = {
  precio_lista: "Precio de lista",
  cliente: "Cliente",
  fecha_venta: "Fecha de venta",
  estatus: "Estatus",
};

function valorDeFicha(campo: CampoFicha, valor: string | null): string {
  if (!valor) return "vacío";
  return campo === "precio_lista" ? dineroExacto(valor.replace(/(\.\d{2})\d*$/, "$1")) : valor;
}

const ETIQUETA_ORIGEN: Record<string, string> = {
  apartado: "apartado",
  anticipo: "anticipo",
  mensualidad: "mensualidad",
  finiquito: "finiquito",
  escrituracion: "escrituración",
  otro: "pago",
};

export function FormularioCorrecciones({
  proyectoId,
  corridaId,
  interpretacion,
  unidades,
  partidas,
}: {
  proyectoId: string;
  corridaId: string;
  interpretacion: Interpretacion;
  unidades: readonly { id: string; etiqueta: string }[];
  partidas: readonly { id: string; nombre: string }[];
}) {
  const router = useRouter();
  const [pendiente, iniciar] = useTransition();
  const [mensaje, setMensaje] = useState<{ ok: boolean; texto: string } | null>(null);
  const d = interpretacion.decisiones;
  const codigos = new Set(interpretacion.dudas.map((x) => x.codigo));
  const sinRespaldo = interpretacion.dudas.some(
    (x) => x.codigo === "cifra_sin_respaldo" || x.codigo === "unidad_sin_respaldo" || x.codigo === "periodicidad_sin_respaldo",
  );
  const descuadre = codigos.has("plan_no_cuadra") || codigos.has("serie_no_cuadra") || codigos.has("precio_faltante");
  const pagosSinFecha = interpretacion.dudas.filter((x) => x.codigo === "fecha_por_definir" && x.referencia);
  const venta = interpretacion.tipo === "venta";
  const obra = interpretacion.tipo === "obra";

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const datos = new FormData(evento.currentTarget);
    setMensaje(null);
    iniciar(async () => {
      const r = await guardarCorreccionesDocumento(proyectoId, corridaId, datos);
      if (!r.ok) {
        setMensaje({ ok: false, texto: r.mensaje });
        return;
      }
      setMensaje({ ok: true, texto: "Guardado. Revisa otra vez lo que entendí y cómo cambia la base." });
      router.refresh();
    });
  }

  if (!venta && !obra) return null;

  return (
    <form onSubmit={enviar} className="space-y-4 rounded-card border bg-card p-4 shadow-[var(--shadow)]">
      <div>
        <h2 className="text-titulo font-semibold">Corrige o decide</h2>
        <p className="text-nota text-muted-foreground">
          Guardar no aplica nada: vuelve a revisar con tus cambios.
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        {venta && (
          <label className="block space-y-1">
            <span className={claseEtiqueta}>Unidad</span>
            <select name="unidadVentaId" className={claseCampo} defaultValue={interpretacion.unidadVentaId ?? ""}>
              <option value="">Elige la unidad</option>
              {unidades.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.etiqueta}
                </option>
              ))}
            </select>
          </label>
        )}
        {obra && (
          <label className="block space-y-1">
            <span className={claseEtiqueta}>Partida del presupuesto</span>
            <select name="partidaId" className={claseCampo} defaultValue={interpretacion.partidaId ?? ""}>
              <option value="">Elige la partida</option>
              {partidas.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nombre}
                </option>
              ))}
            </select>
          </label>
        )}
        {pagosSinFecha.map((duda) => {
          const indice = Number(duda.referencia!.split(":")[1]);
          const pago = interpretacion.extraccion.venta?.pagos[indice];
          return (
            <label key={duda.referencia} className="block space-y-1">
              <span className={claseEtiqueta}>
                Fecha del {ETIQUETA_ORIGEN[pago?.concepto ?? "otro"]} de {dineroExacto(pago?.monto.valor)}
              </span>
              <input
                type="date"
                name={`fecha:${duda.referencia}`}
                defaultValue={d.fechasAsignadas[duda.referencia!] ?? ""}
                className={claseCampo}
              />
            </label>
          );
        })}
        {/* Fechas ya puestas a mano que ya no son duda: se conservan al volver a guardar. */}
        {Object.entries(d.fechasAsignadas)
          .filter(([origen]) => !pagosSinFecha.some((x) => x.referencia === origen))
          .map(([origen, fecha]) => (
            <label key={origen} className="block space-y-1">
              <span className={claseEtiqueta}>Fecha puesta a mano ({origen})</span>
              <input type="date" name={`fecha:${origen}`} defaultValue={fecha} className={claseCampo} />
            </label>
          ))}
      </div>

      {obra && interpretacion.candidatosAReemplazar.length > 0 && (
        <fieldset className="space-y-1">
          <legend className={claseEtiqueta}>Ya hay un contrato vigente con este contratista</legend>
          {interpretacion.candidatosAReemplazar.map((c) => (
            <label key={c.id} className="flex items-center gap-2 text-dato">
              <input type="radio" name="contratoExistente" value={c.id} defaultChecked={d.contratoExistente === c.id} />
              Este reemplaza a {c.codigo ?? "el contrato"} de {dineroExacto(c.monto)} (la versión anterior queda en el historial)
            </label>
          ))}
          <label className="flex items-center gap-2 text-dato">
            <input type="radio" name="contratoExistente" value="nuevo" defaultChecked={d.contratoExistente === "nuevo"} />
            Es otro contrato, aparte
          </label>
        </fieldset>
      )}

      {interpretacion.cambiosDeFicha.length > 0 && (
        <fieldset className="space-y-1">
          <legend className={claseEtiqueta}>Actualizar la ficha de la unidad (solo lo que palomees)</legend>
          {interpretacion.cambiosDeFicha.map((c) => (
            <label key={c.campo} className="flex items-center gap-2 text-dato">
              <input type="checkbox" name="ficha" value={c.campo} defaultChecked={c.elegido} />
              {NOMBRE_FICHA[c.campo]}: {valorDeFicha(c.campo, c.actual)} →{" "}
              <strong>{valorDeFicha(c.campo, c.documento)}</strong>
            </label>
          ))}
        </fieldset>
      )}

      {descuadre && (
        <label className="flex items-center gap-2 text-dato">
          <input type="checkbox" name="aceptarDescuadre" value="si" defaultChecked={d.aceptarDescuadre} />
          Sé que los montos no cuadran (o el contrato no trae precio total) y el documento es así: aplicarlo igual.
        </label>
      )}
      {sinRespaldo && (
        <label className="flex items-center gap-2 text-dato">
          <input type="checkbox" name="confirmado" value="si" defaultChecked={d.confirmado} />
          Revisé contra el documento los valores marcados &quot;Revisar&quot; (la unidad y la periodicidad) y son correctos.
        </label>
      )}

      {interpretacion.campos.length > 0 && (
        <details className="rounded-[6px] border p-3">
          <summary className="cursor-pointer text-dato font-semibold">Editar los valores leídos</summary>
          <p className="mt-1 text-micro text-muted-foreground">
            Montos sin signos (350625.00), fechas AAAA-MM-DD, meses AAAA-MM. Un valor corregido que no aparezca tal
            cual en el documento pide tu confirmación.
          </p>
          <div className="mt-2 grid gap-3 sm:grid-cols-2">
            {interpretacion.campos.map((c) => (
              <label key={c.clave} className="block space-y-1">
                <span className={claseEtiqueta}>{c.etiqueta}</span>
                {c.clave.endsWith(":periodicidad") ? (
                  <select name={`c:${c.clave}`} defaultValue={c.valor} className={claseCampo}>
                    {PERIODICIDADES.map((p) => (
                      <option key={p} value={p}>
                        {p[0]!.toUpperCase() + p.slice(1)}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input name={`c:${c.clave}`} defaultValue={c.valor} className={claseCampo} />
                )}
              </label>
            ))}
          </div>
        </details>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <Boton type="submit" variante="secundario" disabled={pendiente}>
          {pendiente ? "Guardando…" : "Guardar correcciones"}
        </Boton>
        {mensaje && (
          <p role={mensaje.ok ? "status" : "alert"} className={`text-nota ${mensaje.ok ? "text-success" : "text-destructive"}`}>
            {mensaje.texto}
          </p>
        )}
      </div>
    </form>
  );
}
