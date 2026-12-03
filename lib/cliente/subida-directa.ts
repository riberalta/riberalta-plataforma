"use client";

import { startTransition, useCallback, useState, type FormEvent } from "react";
import { prepararSubida } from "@/app/actions/subida-directa";
import { BUCKET_DOCUMENTOS, camposDeSubida, type DestinoDeSubida, type Subida } from "@/lib/subida-directa";
import { crearClienteNavegador } from "@/lib/supabase/client";

/**
 * Lado navegador de la subida directa (ver `lib/subida-directa.ts`): pide la
 * firma, sube a Storage y devuelve los campos `subida_*` para el formulario.
 */
export async function subirDirecto(
  archivo: File,
  destino: DestinoDeSubida,
): Promise<{ ok: true; subida: Subida } | { ok: false; mensaje: string }> {
  const preparacion = await prepararSubida({ ...destino, tipo: archivo.type, bytes: archivo.size });
  if (!preparacion.ok) return preparacion;

  const tipo = preparacion.tipoContenido ?? archivo.type;
  const supabase = crearClienteNavegador();
  const { error } = await supabase.storage
    .from(BUCKET_DOCUMENTOS)
    .uploadToSignedUrl(preparacion.ruta, preparacion.token, archivo, { contentType: tipo, upsert: false });
  if (error) return { ok: false, mensaje: `No se pudo subir el archivo: ${error.message}` };

  return {
    ok: true,
    subida: {
      documentoId: preparacion.documentoId,
      ruta: preparacion.ruta,
      tipo,
      bytes: archivo.size,
      nombre: archivo.name,
    },
  };
}

type Resultado = { ok: true } | { ok: false; mensaje: string };

/**
 * Envío de un formulario que puede traer un archivo: si lo trae, primero lo
 * sube directo y lo sustituye por los campos `subida_*`; después llama a la
 * Server Action de siempre (la de `useActionState`) con el `FormData`.
 *
 *   const { enviar, subiendo, errorSubida } = useEnvioConSubida(accion, (fd) => destino);
 *   <form onSubmit={enviar}> …
 *
 * `destinoDe` lee del `FormData` lo que haga falta (la unidad elegida, etc.).
 * Sin archivo, el formulario se manda tal cual.
 */
export function useEnvioConSubida<T extends Resultado>(
  accion: (datos: FormData) => void | Promise<T>,
  destinoDe: (datos: FormData) => DestinoDeSubida,
  campoArchivo = "archivo",
) {
  const [subiendo, setSubiendo] = useState(false);
  const [errorSubida, setErrorSubida] = useState<string | null>(null);

  const enviar = useCallback(
    async (evento: FormEvent<HTMLFormElement>) => {
      evento.preventDefault();
      const formulario = evento.currentTarget;
      const datos = new FormData(formulario);
      const archivo = datos.get(campoArchivo);
      setErrorSubida(null);

      if (archivo instanceof File && archivo.size > 0) {
        setSubiendo(true);
        try {
          const subida = await subirDirecto(archivo, destinoDe(datos));
          if (!subida.ok) {
            setErrorSubida(subida.mensaje);
            return;
          }
          datos.delete(campoArchivo);
          for (const [campo, valor] of Object.entries(camposDeSubida(subida.subida))) datos.set(campo, valor);
        } finally {
          setSubiendo(false);
        }
      } else {
        datos.delete(campoArchivo);
      }

      startTransition(() => {
        void accion(datos);
      });
    },
    [accion, destinoDe, campoArchivo],
  );

  return { enviar, subiendo, errorSubida };
}
