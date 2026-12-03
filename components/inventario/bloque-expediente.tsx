"use client";

import { useActionState, useCallback } from "react";
import { useFormStatus } from "react-dom";
import {
  quitarDelExpediente,
  subirAlExpediente,
  type ResultadoExpediente,
} from "@/app/actions/expediente";
import { useEnvioConSubida } from "@/lib/cliente/subida-directa";
import { Boton } from "@/components/ui/boton";
import { GaleriaPdf } from "@/components/inventario/galeria-pdf";
import { GaleriaRenders } from "@/components/inventario/galeria-renders";
import {
  agruparPorCategoria,
  esImagenGuardada,
  esPdfGuardado,
  ETIQUETA_CATEGORIA,
  TIPOS_PERMITIDOS,
  type CategoriaMedio,
} from "@/lib/expediente";
import type { ArchivoDelExpediente } from "@/lib/queries/expediente";

/**
 * El expediente de la unidad: renders, fotos, planos y documentos — task 017.
 *
 * Las cuatro secciones se pintan **siempre**, incluidas las vacías. Una sección
 * que desaparece cuando no tiene nada es una sección que nadie puede llenar, y
 * `agruparPorCategoria()` las devuelve todas justamente por eso.
 *
 * Los tipos aceptados por sección salen de `TIPOS_PERMITIDOS`, la **misma
 * constante** que valida la Server Action. El `accept` del input es cortesía
 * para quien elige el archivo; la validación del servidor es la que manda. Que
 * las dos lean de un solo sitio es lo que impide que digan cosas distintas — el
 * bug que este proyecto ya cometió dos veces con una pantalla y su CSV.
 */

/** Los MIME que acepta cada sección, para el `accept` del input. */
function aceptaDe(categoria: CategoriaMedio): string {
  return Object.entries(TIPOS_PERMITIDOS)
    .filter(([, categorias]) => categorias.includes(categoria))
    .map(([tipo]) => tipo)
    .join(",");
}

function BotonSubir({ etiqueta, subiendo }: { etiqueta: string; subiendo: boolean }) {
  // `useFormStatus` cubre la transición de la acción; la subida directa a
  // Storage ocurre antes y llega por prop.
  const { pending } = useFormStatus();
  return (
    <Boton type="submit" disabled={subiendo || pending}>
      {subiendo || pending ? "Subiendo…" : etiqueta}
    </Boton>
  );
}

function BotonQuitar() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="text-micro text-muted-foreground underline underline-offset-2 hover:text-foreground disabled:opacity-50"
    >
      {pending ? "Quitando…" : "Quitar"}
    </button>
  );
}

function FormularioSubir({
  proyectoId,
  unidadVentaId,
  categoria,
  puedeEditar,
}: {
  proyectoId: string;
  unidadVentaId: string;
  categoria: CategoriaMedio;
  puedeEditar: boolean;
}) {
  const [resultado, accion] = useActionState<
    ResultadoExpediente | null,
    FormData
  >(subirAlExpediente, null);
  // El archivo va directo a Storage (Vercel corta el cuerpo de la acción en
  // 4.5 MB); la acción recibe los campos `subida_*` en su lugar.
  const { enviar, subiendo, errorSubida } = useEnvioConSubida(
    accion,
    useCallback(
      () => ({ destino: "expediente" as const, proyectoId, unidadVentaId, categoria }),
      [proyectoId, unidadVentaId, categoria],
    ),
  );

  if (!puedeEditar) return null;

  return (
    <form onSubmit={enviar} className="mt-2 flex flex-wrap items-center gap-2">
      <input type="hidden" name="proyectoId" value={proyectoId} />
      <input type="hidden" name="unidadVentaId" value={unidadVentaId} />
      <input type="hidden" name="categoria" value={categoria} />
      <input
        type="file"
        name="archivo"
        required
        accept={aceptaDe(categoria)}
        className="max-w-[18rem] text-micro text-muted-foreground file:mr-2 file:rounded-[6px] file:border file:bg-elevated file:px-2 file:py-1 file:text-micro file:text-foreground"
      />
      <BotonSubir etiqueta="Subir" subiendo={subiendo} />

      {errorSubida && (
        <p role="alert" className="w-full text-micro text-danger">
          {errorSubida}
        </p>
      )}
      {resultado && !resultado.ok && (
        <p role="alert" className="w-full text-micro text-danger">
          {resultado.mensaje}
        </p>
      )}
    </form>
  );
}

function FormularioQuitar({
  proyectoId,
  unidadVentaId,
  documentoId,
}: {
  proyectoId: string;
  unidadVentaId: string;
  documentoId: string;
}) {
  const [resultado, accion] = useActionState<
    ResultadoExpediente | null,
    FormData
  >(quitarDelExpediente, null);

  return (
    <form action={accion} className="inline">
      <input type="hidden" name="proyectoId" value={proyectoId} />
      <input type="hidden" name="unidadVentaId" value={unidadVentaId} />
      <input type="hidden" name="documentoId" value={documentoId} />
      <BotonQuitar />
      {resultado && !resultado.ok && (
        <span role="alert" className="ml-2 text-micro text-danger">
          {resultado.mensaje}
        </span>
      )}
    </form>
  );
}

export function BloqueExpediente({
  proyectoId,
  unidadVentaId,
  archivos,
  puedeEditar,
}: {
  proyectoId: string;
  unidadVentaId: string;
  archivos: ArchivoDelExpediente[];
  puedeEditar: boolean;
}) {
  const grupos = agruparPorCategoria(archivos);

  return (
    <div className="space-y-4">
      {!puedeEditar && (
        <p className="text-micro text-muted-foreground">
          Tu rol en la organización es de solo lectura, así que no puedes subir
          ni quitar archivos del expediente desde aquí.
        </p>
      )}

      {grupos.map(({ categoria, archivos: deLaCategoria }) => {
        // Task 042: la galería se decide por archivo, no por sección — Planos
        // mezcla el PDF del arquitecto (enlace) con su recorte en JPG (miniatura).
        const imagenes = deLaCategoria.filter((a) =>
          esImagenGuardada(a.ruta_storage),
        );
        // Task 059: los PDF (contratos, planos del arquitecto) van a su
        // propia galería con visor; lo que no sea imagen ni PDF, a la lista.
        const pdfs = deLaCategoria.filter((a) => esPdfGuardado(a.ruta_storage));
        const otros = deLaCategoria.filter(
          (a) => !esImagenGuardada(a.ruta_storage) && !esPdfGuardado(a.ruta_storage),
        );
        return (
          <section key={categoria}>
            <h3 className="text-micro font-semibold uppercase tracking-[.06em] text-muted-foreground">
              {ETIQUETA_CATEGORIA[categoria]}
              {deLaCategoria.length > 0 && (
                <span className="ml-2 font-normal">
                  ({deLaCategoria.length})
                </span>
              )}
            </h3>

            {deLaCategoria.length === 0 ? (
              <p className="mt-1 text-dato text-muted-foreground">
                Sin {ETIQUETA_CATEGORIA[categoria].toLowerCase()}.
              </p>
            ) : (
              <>
                {imagenes.length > 0 && (
                  // Imágenes: miniaturas. El porqué de `<img>` —y cómo evita el
                  // problema de firmas de un minuto que llevó al 017 a usar
                  // enlaces— está en el encabezado de `galeria-renders.tsx`.
                  <GaleriaRenders
                    proyectoId={proyectoId}
                    unidadVentaId={unidadVentaId}
                    archivos={imagenes}
                    acciones={
                      puedeEditar
                        ? (archivo) => (
                            <FormularioQuitar
                              proyectoId={proyectoId}
                              unidadVentaId={unidadVentaId}
                              documentoId={archivo.id}
                            />
                          )
                        : undefined
                    }
                  />
                )}
                {pdfs.length > 0 && (
                  <GaleriaPdf
                    proyectoId={proyectoId}
                    unidadVentaId={unidadVentaId}
                    archivos={pdfs}
                    acciones={
                      puedeEditar
                        ? (archivo) => (
                            <FormularioQuitar
                              proyectoId={proyectoId}
                              unidadVentaId={unidadVentaId}
                              documentoId={archivo.id}
                            />
                          )
                        : undefined
                    }
                  />
                )}
                {otros.length > 0 && (
                  <ul className="mt-2 space-y-1">
                    {otros.map((archivo) => (
                      <li
                        key={archivo.id}
                        className="flex items-center justify-between gap-2 rounded-[6px] border bg-elevated px-2 py-1"
                      >
                        {/*
                    Lo que no es imagen ni PDF (hoy, nada: la lista blanca
                    solo admite esos): enlace de descarga, como en el 017.
                  */}
                        <a
                          href={`/proyectos/${proyectoId}/inventario/${unidadVentaId}/archivo/${archivo.id}`}
                          className="truncate text-dato text-foreground underline underline-offset-2"
                          title={archivo.nombre_archivo}
                        >
                          {archivo.nombre_archivo}
                        </a>
                        <span className="shrink-0 text-micro text-muted-foreground">
                          {archivo.bytes === null
                            ? "—"
                            : `${Math.max(1, Math.round(archivo.bytes / 1024))} KB`}
                        </span>
                        {puedeEditar && (
                          <FormularioQuitar
                            proyectoId={proyectoId}
                            unidadVentaId={unidadVentaId}
                            documentoId={archivo.id}
                          />
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </>
            )}

            <FormularioSubir
              proyectoId={proyectoId}
              unidadVentaId={unidadVentaId}
              categoria={categoria}
              puedeEditar={puedeEditar}
            />
          </section>
        );
      })}
    </div>
  );
}
