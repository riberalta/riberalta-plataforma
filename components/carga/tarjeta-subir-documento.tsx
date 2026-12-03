"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { registrarDocumentoLibre } from "@/app/actions/documentos-libres";
import { Boton } from "@/components/ui/boton";
import { subirDirecto } from "@/lib/cliente/subida-directa";
import { ACEPTA_LIBRE, validarArchivoLibre } from "@/lib/documentos-libres/formatos";
import { camposDeSubida } from "@/lib/subida-directa";

/**
 * "Subir documento" — task 062 §3.7. Cualquier archivo (PDF o escaneo, foto,
 * Word, Excel); el agente lo lee y propone; nada se aplica sin que alguien
 * confirme en la pantalla de la lectura.
 *
 * El archivo va directo a Storage con firma (Vercel corta las Server Actions
 * en 4.5 MB y un contrato escaneado pesa 4–6 MB). La huella SHA-256 se calcula
 * aquí y el servidor la vuelve a comprobar contra los bytes al leer.
 */

const claseCampo = "min-h-9 w-full rounded-[6px] border bg-elevated px-2 text-dato text-foreground";
const claseEtiqueta = "block text-micro uppercase tracking-[.08em] text-muted-foreground";

async function huella(archivo: File): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", await archivo.arrayBuffer());
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

type Aviso =
  | { tipo: "error"; texto: string }
  | { tipo: "duplicado"; nombre: string; corridaId: string | null };

export function TarjetaSubirDocumento({ proyectoId, puedeOperar }: { proyectoId: string; puedeOperar: boolean }) {
  const router = useRouter();
  const archivoRef = useRef<HTMLInputElement>(null);
  const [ocupado, setOcupado] = useState<null | "subiendo" | "registrando">(null);
  const [aviso, setAviso] = useState<Aviso | null>(null);

  async function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const datos = new FormData(evento.currentTarget);
    const archivo = datos.get("archivo");
    setAviso(null);
    if (!(archivo instanceof File) || archivo.size === 0) {
      setAviso({ tipo: "error", texto: "Elige un archivo." });
      return;
    }
    // Cortesía: el servidor vuelve a validar todo.
    const validacion = validarArchivoLibre(archivo.name, archivo.size);
    if (!validacion.ok) {
      setAviso({ tipo: "error", texto: validacion.mensaje });
      return;
    }

    setOcupado("subiendo");
    try {
      const [subida, hash] = await Promise.all([
        subirDirecto(archivo, { destino: "documento_libre", proyectoId, nombre: archivo.name }),
        huella(archivo),
      ]);
      if (!subida.ok) {
        setAviso({ tipo: "error", texto: subida.mensaje });
        return;
      }
      setOcupado("registrando");
      const registro = new FormData();
      registro.set("proyectoId", proyectoId);
      registro.set("tipoElegido", String(datos.get("tipoElegido") ?? "auto"));
      registro.set("subida_hash", hash);
      for (const [campo, valor] of Object.entries(camposDeSubida(subida.subida))) registro.set(campo, valor);

      const resultado = await registrarDocumentoLibre(null, registro);
      if (!resultado.ok) {
        setAviso({ tipo: "error", texto: resultado.mensaje });
        return;
      }
      if (resultado.duplicado) {
        setAviso({ tipo: "duplicado", nombre: resultado.nombreArchivo, corridaId: resultado.corridaId });
        return;
      }
      if (archivoRef.current) archivoRef.current.value = "";
      router.push(`/proyectos/${proyectoId}/carga/${resultado.corridaId}`);
    } catch {
      setAviso({ tipo: "error", texto: "No se pudo subir. Revisa tu conexión y vuelve a intentarlo." });
    } finally {
      setOcupado(null);
    }
  }

  return (
    <article
      className={`tarjeta-premium elevable flex flex-col gap-3 rounded-card border bg-card p-4 shadow-[var(--shadow)]${puedeOperar ? "" : " opacity-70"}`}
    >
      <div>
        <h3 className="text-titulo font-semibold">Subir documento</h3>
        <p className="text-nota text-muted-foreground">
          Contrato de venta, contrato de obra o documento de terreno, en el formato que lo tengas
          (PDF, escaneo, foto, Word o Excel). El agente lo lee y te muestra lo que entendió y cómo
          cambiaría la base. <strong className="font-medium text-foreground">Nada se aplica hasta que lo confirmes.</strong>
        </p>
      </div>

      {!puedeOperar ? (
        <p className="text-micro text-muted-foreground">Tu rol es de solo lectura.</p>
      ) : (
        <form onSubmit={enviar} className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)_auto] sm:items-end">
          <label className="block space-y-1">
            <span className={claseEtiqueta}>¿Qué es?</span>
            <select name="tipoElegido" className={claseCampo} defaultValue="auto">
              <option value="auto">Que lo detecte el agente</option>
              <option value="venta">Contrato de venta / plan de pagos</option>
              <option value="obra">Contrato de obra o proveedor</option>
              <option value="terreno">Terreno</option>
            </select>
          </label>
          <label className="block space-y-1">
            <span className={claseEtiqueta}>Archivo</span>
            <input ref={archivoRef} type="file" name="archivo" accept={ACEPTA_LIBRE} required className={claseCampo} />
          </label>
          <Boton type="submit" disabled={ocupado !== null}>
            {ocupado === "subiendo" ? "Subiendo…" : ocupado === "registrando" ? "Registrando…" : "Subir y leer"}
          </Boton>
          <p className="text-micro text-muted-foreground sm:col-span-3">
            Hasta 50 MB. La lectura de un escaneo tarda alrededor de un minuto.
          </p>
        </form>
      )}

      {aviso?.tipo === "error" && (
        <p role="alert" className="text-nota text-destructive">
          {aviso.texto}
        </p>
      )}
      {aviso?.tipo === "duplicado" && (
        <p role="status" className="text-nota text-warning">
          Ese archivo ya se había subido ({aviso.nombre}).{" "}
          {aviso.corridaId ? (
            <Link
              href={`/proyectos/${proyectoId}/carga/${aviso.corridaId}`}
              className="text-primary underline underline-offset-2 hover:no-underline"
            >
              Ver su lectura
            </Link>
          ) : (
            "Está en otro proyecto de la organización."
          )}
        </p>
      )}
    </article>
  );
}
