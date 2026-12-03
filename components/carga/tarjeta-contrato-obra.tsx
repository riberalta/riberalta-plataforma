"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useCallback, useEffect, useRef } from "react";
import { useFormStatus } from "react-dom";
import { ligarDocumentoAContratoDeObra, type ResultadoDocumento } from "@/app/actions/documentos";
import { Boton } from "@/components/ui/boton";
import { useEnvioConSubida } from "@/lib/cliente/subida-directa";
import { formatoMoneda } from "@/lib/formato";
import type { ContratoDeObra } from "@/lib/queries/obra";
import type { DestinoDeSubida } from "@/lib/subida-directa";

/**
 * Tarjeta "Contrato de obra" de la sección Documentos — task 060 §3.2 (3).
 *
 * Solo liga: el contrato (contratista, partida, monto) se captura en Obra con
 * `FormularioContrato`, porque el monto queda fijo ahí y una orden de cambio
 * es otra versión. El PDF es el soporte; no se lee nada del archivo.
 */

const claseCampo =
  "min-h-9 w-full rounded-[6px] border bg-elevated px-2 text-dato text-foreground";
const claseEtiqueta =
  "block text-micro uppercase tracking-[.08em] text-muted-foreground";
const ACEPTA = ".pdf,.jpg,.jpeg,.png,.webp";

function etiquetaDeContrato(c: ContratoDeObra): string {
  const partes = [c.contratista, c.partida, c.codigo, formatoMoneda(c.contratado)].filter(
    (p): p is string => typeof p === "string" && p.length > 0,
  );
  return `${partes.join(" · ")}${c.documento_id ? " · ya tiene PDF" : ""}`;
}

function BotonSubir({ subiendo }: { subiendo: boolean }) {
  // Con `onSubmit`, `pending` solo cubre la transición de la acción; la
  // subida a Storage viene por prop.
  const { pending } = useFormStatus();
  return (
    <Boton type="submit" disabled={subiendo || pending}>
      {subiendo ? "Subiendo…" : pending ? "Ligando…" : "Ligar al contrato"}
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
  return <p className="text-nota text-success">PDF ligado al contrato.</p>;
}

export function TarjetaContratoObra({
  proyectoId,
  contratos,
  puedeOperar,
}: {
  proyectoId: string;
  contratos: readonly ContratoDeObra[];
  puedeOperar: boolean;
}) {
  const router = useRouter();
  const archivoRef = useRef<HTMLInputElement>(null);
  const [resultado, accion] = useActionState<ResultadoDocumento | null, FormData>(
    ligarDocumentoAContratoDeObra,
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
      <h3 className="text-titulo font-semibold">Contrato de obra</h3>
      <p className="text-nota text-muted-foreground">
        El PDF se liga al contrato ya capturado en Obra (contratista, partida y
        monto). No se lee nada del archivo.
      </p>

      {!puedeOperar ? (
        <p className="text-micro text-muted-foreground">Tu rol es de solo lectura.</p>
      ) : contratos.length === 0 ? (
        <p className="text-nota text-muted-foreground">
          Primero captura el contrato en{" "}
          <Link
            href={`/proyectos/${proyectoId}/obra`}
            className="text-primary underline underline-offset-2 hover:no-underline"
          >
            Obra
          </Link>
          .
        </p>
      ) : (
        <form onSubmit={enviar} className="space-y-3">
          <input type="hidden" name="proyectoId" value={proyectoId} />
          <input type="hidden" name="origen" value="carga" />

          <label className="block space-y-1">
            <span className={claseEtiqueta}>Contrato</span>
            <select name="contratoId" required defaultValue="" className={claseCampo}>
              <option value="" disabled>
                Elige el contrato
              </option>
              {contratos.map((c) => (
                <option key={c.contrato_id} value={c.contrato_id}>
                  {etiquetaDeContrato(c)}
                </option>
              ))}
            </select>
          </label>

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
