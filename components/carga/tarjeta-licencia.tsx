"use client";

import { useRouter } from "next/navigation";
import { useActionState, useCallback, useEffect, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { guardarLicencia, type ResultadoDocumento } from "@/app/actions/documentos";
import { Boton } from "@/components/ui/boton";
import { useEnvioConSubida } from "@/lib/cliente/subida-directa";
import type { LicenciaConAlerta } from "@/lib/queries/lectura";
import type { UsuarioDeOrganizacion } from "@/lib/queries/tenancy";
import type { DestinoDeSubida } from "@/lib/subida-directa";

/**
 * Tarjeta "Licencia / permiso" de la sección Documentos — task 060 §3.2 (2).
 *
 * Dos modos: ligar el PDF a una licencia que ya existe, o capturar una nueva
 * con sus datos (los campos de `canonico.licencias`) y el PDF. Aquí el archivo
 * es obligatorio —lo exige la tarjeta, no la acción, para que el formulario
 * de `/licencias` pueda capturar sin PDF (decisión 1 de §5).
 */

const claseCampo =
  "min-h-9 w-full rounded-[6px] border bg-elevated px-2 text-dato text-foreground";
const claseEtiqueta =
  "block text-micro uppercase tracking-[.08em] text-muted-foreground";
const ACEPTA = ".pdf,.jpg,.jpeg,.png,.webp";
const RECORDATORIO_DEFAULT = 30;

const ESTATUS: readonly { valor: string; etiqueta: string }[] = [
  { valor: "no_iniciado", etiqueta: "No iniciado" },
  { valor: "en_tramite", etiqueta: "En trámite" },
  { valor: "vigente", etiqueta: "Vigente" },
  { valor: "por_vencer", etiqueta: "Por vencer" },
  { valor: "vencida", etiqueta: "Vencida" },
  { valor: "no_aplica", etiqueta: "No aplica" },
];

type Modo = "existente" | "nueva";

function BotonSubir({ subiendo }: { subiendo: boolean }) {
  // Con `onSubmit`, `pending` solo cubre la transición de la acción; la
  // subida a Storage viene por prop.
  const { pending } = useFormStatus();
  return (
    <Boton type="submit" disabled={subiendo || pending}>
      {subiendo ? "Subiendo…" : pending ? "Guardando…" : "Guardar licencia"}
    </Boton>
  );
}

function Mensaje({
  resultado,
  subiendo,
  errorSubida,
}: {
  resultado: ResultadoDocumento | null;
  subiendo: boolean;
  errorSubida: string | null;
}) {
  const { pending } = useFormStatus();
  if (errorSubida) {
    return (
      <p role="alert" className="text-nota text-destructive">
        {errorSubida}
      </p>
    );
  }
  if (subiendo || pending || !resultado) return null;
  if (!resultado.ok) {
    return (
      <p role="alert" className="text-nota text-destructive">
        {resultado.mensaje}
      </p>
    );
  }
  return <p className="text-nota text-success">Licencia guardada con su archivo.</p>;
}

/** Valor del select que significa "no está en la lista, escribo el nombre". */
const OTRA = "__otra__";

function CamposLicenciaNueva({ usuarios }: { usuarios: readonly UsuarioDeOrganizacion[] }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="space-y-1 sm:col-span-2">
        <span className={claseEtiqueta}>Nombre</span>
        <input type="text" name="nombre" required className={claseCampo} placeholder="Licencia de construcción" />
      </label>
      <label className="space-y-1">
        <span className={claseEtiqueta}>Dependencia</span>
        <input type="text" name="dependencia" className={claseCampo} placeholder="opcional" />
      </label>
      <label className="space-y-1">
        <span className={claseEtiqueta}>Folio</span>
        <input type="text" name="folio" className={claseCampo} placeholder="opcional" />
      </label>
      <label className="space-y-1">
        <span className={claseEtiqueta}>Estatus</span>
        <select name="estatus" defaultValue="en_tramite" className={claseCampo}>
          {ESTATUS.map((e) => (
            <option key={e.valor} value={e.valor}>
              {e.etiqueta}
            </option>
          ))}
        </select>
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
        <span className={claseEtiqueta}>Fecha de solicitud</span>
        <input type="date" name="fecha_solicitud" className={claseCampo} />
      </label>
      <label className="space-y-1">
        <span className={claseEtiqueta}>Fecha de obtención</span>
        <input type="date" name="fecha_obtencion" className={claseCampo} />
      </label>
      <label className="space-y-1">
        <span className={claseEtiqueta}>Vencimiento</span>
        <input type="date" name="fecha_vencimiento" className={claseCampo} />
      </label>
      <label className="space-y-1">
        <span className={claseEtiqueta}>Recordatorio (días antes)</span>
        <input
          type="number"
          name="recordatorio_dias"
          min={0}
          max={365}
          defaultValue={RECORDATORIO_DEFAULT}
          className={`${claseCampo} num`}
        />
      </label>
      <label className="space-y-1 sm:col-span-2">
        <span className={claseEtiqueta}>Nota</span>
        <input type="text" name="nota" className={claseCampo} placeholder="opcional" />
      </label>
    </div>
  );
}

export function TarjetaLicencia({
  proyectoId,
  licencias,
  usuarios,
  puedeOperar,
}: {
  proyectoId: string;
  licencias: readonly LicenciaConAlerta[];
  /** Usuarios activos de la organización, para "Responsable". */
  usuarios: readonly UsuarioDeOrganizacion[];
  puedeOperar: boolean;
}) {
  const router = useRouter();
  const archivoRef = useRef<HTMLInputElement>(null);
  const hayExistentes = licencias.length > 0;
  const [modo, setModo] = useState<Modo>(hayExistentes ? "existente" : "nueva");
  const [eleccion, setEleccion] = useState("");
  const esOtra = eleccion === OTRA;
  const [resultado, accion] = useActionState<ResultadoDocumento | null, FormData>(
    guardarLicencia,
    null,
  );
  // El PDF va directo a Storage (Vercel corta el cuerpo de la acción en 4.5 MB);
  // la acción recibe los campos `subida_*` en lugar del archivo.
  const destinoDe = useCallback(
    (): DestinoDeSubida => ({ destino: "proyecto", proyectoId }),
    [proyectoId],
  );
  const { enviar, subiendo, errorSubida } = useEnvioConSubida(accion, destinoDe);

  useEffect(() => {
    if (!resultado?.ok) return;
    if (archivoRef.current) archivoRef.current.value = "";
    router.refresh();
  }, [resultado, router]);

  return (
    <article
      className={`tarjeta-premium elevable flex flex-col gap-3 rounded-card border bg-card p-4 shadow-[var(--shadow)]${puedeOperar ? "" : " opacity-70"}`}
    >
      <h3 className="text-titulo font-semibold">Licencia / permiso</h3>
      <p className="text-nota text-muted-foreground">
        Alimenta el semáforo de vencimientos de Licencias. El aviso un mes antes
        llega después (task 061).
      </p>

      {!puedeOperar ? (
        <p className="text-micro text-muted-foreground">Tu rol es de solo lectura.</p>
      ) : (
        <form onSubmit={enviar} className="space-y-3">
          <input type="hidden" name="proyectoId" value={proyectoId} />
          <input type="hidden" name="origen" value="carga" />

          {hayExistentes && (
            <fieldset className="flex flex-wrap gap-4">
              <legend className={claseEtiqueta}>Licencia</legend>
              {(["existente", "nueva"] as const).map((valor) => (
                <label key={valor} className="inline-flex items-center gap-2 text-dato">
                  <input
                    type="radio"
                    name="modo"
                    value={valor}
                    checked={modo === valor}
                    onChange={() => setModo(valor)}
                  />
                  {valor === "existente" ? "Existente" : "Nueva"}
                </label>
              ))}
            </fieldset>
          )}

          {/*
            Solo se monta el modo activo: así `licenciaId` no viaja cuando se
            captura una nueva, y la acción no tiene que adivinar cuál manda.
          */}
          {modo === "existente" ? (
            <>
              <label className="block space-y-1">
                <span className={claseEtiqueta}>Licencia</span>
                {/*
                  "Otra" (pedido de Alex, 13-oct): el select deja de mandar
                  `licenciaId` y aparece el nombre; la acción crea la licencia
                  con ese nombre (estatus `no_iniciado`) y le liga el PDF.
                */}
                <select
                  name={esOtra ? undefined : "licenciaId"}
                  required
                  value={eleccion}
                  onChange={(e) => setEleccion(e.target.value)}
                  className={claseCampo}
                >
                  <option value="" disabled>
                    Elige la licencia
                  </option>
                  {licencias.map((l) => (
                    <option key={l.licencia_id} value={l.licencia_id}>
                      {l.nombre}
                      {l.documento_id ? " · ya tiene PDF" : ""}
                    </option>
                  ))}
                  <option value={OTRA}>Otra… (escribir el nombre)</option>
                </select>
              </label>
              {esOtra && (
                <label className="block space-y-1">
                  <span className={claseEtiqueta}>Nombre de la licencia o permiso</span>
                  <input type="text" name="nombre" required className={claseCampo} placeholder="Licencia de anuncios" />
                </label>
              )}
            </>
          ) : (
            <CamposLicenciaNueva usuarios={usuarios} />
          )}

          <label className="block space-y-1">
            <span className={claseEtiqueta}>Archivo</span>
            <input
              ref={archivoRef}
              type="file"
              name="archivo"
              accept={ACEPTA}
              required
              className={claseCampo}
            />
            <span className="block text-micro text-muted-foreground">
              PDF o imagen, máximo 50 MB (se sube directo a Storage)
            </span>
          </label>

          <div className="flex flex-wrap items-center gap-3">
            <BotonSubir subiendo={subiendo} />
            <Mensaje resultado={resultado} subiendo={subiendo} errorSubida={errorSubida} />
          </div>
        </form>
      )}
    </article>
  );
}
