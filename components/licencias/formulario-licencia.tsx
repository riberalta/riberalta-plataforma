"use client";

import { useRouter } from "next/navigation";
import { useActionState, useCallback, useState } from "react";
import { useFormStatus } from "react-dom";
import { guardarLicencia, type ResultadoDocumento } from "@/app/actions/documentos";
import { useEnvioConSubida } from "@/lib/cliente/subida-directa";
import { Boton } from "@/components/ui/boton";
import { Dialogo } from "@/components/ui/dialogo";

/**
 * Captura de una licencia desde `/licencias` — task 060 §3.4, la primera de
 * las dos puertas que decidió Alex (la otra es la tarjeta de la zona de carga).
 *
 * Los datos viajan en el `FormData` a `guardarLicencia()`; el PDF **no**: se
 * sube directo a Storage desde el navegador (`useEnvioConSubida`, porque
 * Vercel corta el cuerpo de una Server Action en 4.5 MB) y la acción recibe
 * los campos `subida_*`. El archivo es opcional porque una licencia "en
 * trámite" todavía no tiene documento que mostrar. La validación que manda es la del servidor: aquí
 * solo hay `required`, `min`/`max` y `accept` como cortesía para quien teclea.
 */

const claseCampo =
  "min-h-9 w-full rounded-[6px] border bg-elevated px-2 text-dato text-foreground";

const claseEtiqueta =
  "block text-micro uppercase tracking-[.08em] text-muted-foreground";

const RECORDATORIO_DIAS_DEFAULT = 30;
const RECORDATORIO_DIAS_MAX = 365;

/** Los seis valores de `canonico.estatus_licencia`, con su etiqueta. */
const ESTATUS_LICENCIA = [
  { valor: "no_iniciado", texto: "No iniciado" },
  { valor: "en_tramite", texto: "En trámite" },
  { valor: "vigente", texto: "Vigente" },
  { valor: "por_vencer", texto: "Por vencer" },
  { valor: "vencida", texto: "Vencida" },
  { valor: "no_aplica", texto: "No aplica" },
] as const;

export type UsuarioResponsable = { id: string; nombre: string };

function BotonGuardar({ subiendo }: { subiendo: boolean }) {
  // `useFormStatus` tiene que vivir en un hijo del `<form>`; cubre la
  // transición de la acción. La subida a Storage ocurre antes, por eso
  // `subiendo` llega por prop.
  const { pending } = useFormStatus();
  return (
    <Boton type="submit" disabled={subiendo || pending}>
      {subiendo ? "Subiendo…" : pending ? "Guardando…" : "Guardar licencia"}
    </Boton>
  );
}

export function FormularioLicencia({
  proyectoId,
  usuarios,
}: {
  proyectoId: string;
  /** Usuarios activos de la organización, candidatos a responsable. */
  usuarios: readonly UsuarioResponsable[];
}) {
  const router = useRouter();
  const [abierto, setAbierto] = useState(false);
  // Cerrar y refrescar viven en la acción misma, no en un efecto: el
  // resultado `ok` es un evento (se guardó), no un estado que sincronizar.
  const [resultado, accion] = useActionState<ResultadoDocumento | null, FormData>(
    async (previo, datos) => {
      const r = await guardarLicencia(previo, datos);
      if (r.ok) {
        setAbierto(false);
        router.refresh();
      }
      return r;
    },
    null,
  );
  const { enviar, subiendo, errorSubida } = useEnvioConSubida(
    accion,
    useCallback(() => ({ destino: "proyecto" as const, proyectoId }), [proyectoId]),
  );

  return (
    <>
      <Boton onClick={() => setAbierto(true)}>Nueva licencia</Boton>

      <Dialogo
        abierto={abierto}
        onCerrar={() => setAbierto(false)}
        titulo="Nueva licencia"
        tamano="grande"
      >
        <form onSubmit={enviar} className="space-y-3">
          <input type="hidden" name="proyectoId" value={proyectoId} />
          <input type="hidden" name="origen" value="formulario" />

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <label className="space-y-1 sm:col-span-2 lg:col-span-3">
              <span className={claseEtiqueta}>Nombre</span>
              <input
                type="text"
                name="nombre"
                required
                placeholder="Licencia de construcción"
                className={claseCampo}
              />
            </label>

            <label className="space-y-1">
              <span className={claseEtiqueta}>Dependencia</span>
              <input
                type="text"
                name="dependencia"
                placeholder="opcional"
                className={claseCampo}
              />
            </label>

            <label className="space-y-1">
              <span className={claseEtiqueta}>Folio</span>
              <input
                type="text"
                name="folio"
                placeholder="opcional"
                className={claseCampo}
              />
            </label>

            <label className="space-y-1">
              <span className={claseEtiqueta}>Estatus</span>
              <select name="estatus" defaultValue="en_tramite" className={claseCampo}>
                {ESTATUS_LICENCIA.map((e) => (
                  <option key={e.valor} value={e.valor}>
                    {e.texto}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1">
              <span className={claseEtiqueta}>Fecha de solicitud</span>
              <input type="date" name="fecha_solicitud" className={claseCampo} />
            </label>

            <label className="space-y-1">
              <span className={claseEtiqueta}>Fecha de obtención</span>
              <input type="date" name="fecha_obtencion" className={claseCampo} />
            </label>

            <label className="space-y-1">
              <span className={claseEtiqueta}>Fecha de vencimiento</span>
              <input type="date" name="fecha_vencimiento" className={claseCampo} />
            </label>

            <label className="space-y-1">
              <span className={claseEtiqueta}>Responsable</span>
              <select name="responsable_id" defaultValue="" className={claseCampo}>
                <option value="">Sin responsable</option>
                {usuarios.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.nombre}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1">
              <span className={claseEtiqueta}>Recordatorio (días)</span>
              <input
                type="number"
                name="recordatorio_dias"
                min={0}
                max={RECORDATORIO_DIAS_MAX}
                step={1}
                defaultValue={RECORDATORIO_DIAS_DEFAULT}
                className={`${claseCampo} num`}
              />
              <span className="block text-micro text-muted-foreground">
                Días antes del vencimiento para avisar.
              </span>
            </label>
          </div>

          <label className="block space-y-1">
            <span className={claseEtiqueta}>Nota</span>
            <textarea
              name="nota"
              rows={2}
              placeholder="opcional"
              className={`${claseCampo} py-2`}
            />
          </label>

          <label className="block space-y-1">
            <span className={claseEtiqueta}>Documento</span>
            <input
              type="file"
              name="archivo"
              accept=".pdf,.jpg,.jpeg,.png,.webp"
              className="block w-full text-dato text-foreground file:mr-3 file:rounded-[6px] file:border file:border-border file:bg-elevated file:px-3 file:py-1.5 file:text-dato file:text-foreground"
            />
            <span className="block text-micro text-muted-foreground">
              PDF o foto, opcional, máximo 50 MB (se sube directo a Storage).
            </span>
          </label>

          <div className="flex items-center gap-3">
            <BotonGuardar subiendo={subiendo} />
            {/* El mensaje de la subida o el del servidor, no uno inventado en el cliente. */}
            {errorSubida && (
              <span role="alert" className="text-nota text-destructive">
                {errorSubida}
              </span>
            )}
            {resultado && !resultado.ok && (
              <span role="alert" className="text-nota text-destructive">
                {resultado.mensaje}
              </span>
            )}
          </div>
        </form>
      </Dialogo>
    </>
  );
}
