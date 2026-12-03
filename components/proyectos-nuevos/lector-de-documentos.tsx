"use client";

import { useRouter } from "next/navigation";
import { useMemo, useRef, useState } from "react";
import {
  aplicarLecturaDeFicha,
  leerDocumentoParaFicha,
  registrarDocumentoDeFicha,
  type SeleccionDeFicha,
} from "@/app/actions/proyectos-nuevos";
import { Boton } from "@/components/ui/boton";
import { subirDirecto } from "@/lib/cliente/subida-directa";
import { ACEPTA_LIBRE, validarArchivoLibre } from "@/lib/documentos-libres/formatos";
import { mostrarValor } from "@/lib/proyectos-nuevos/ficha";
import { compararConFicha, type PropuestaDeCampo } from "@/lib/proyectos-nuevos/lectura";
import { camposDeSubida } from "@/lib/subida-directa";
import { claseCampo } from "./formulario-nuevo-proyecto";

/**
 * "Leer documentos" — task 065 §3.2 y §3.5. Mismo patrón que Subir documento
 * (062): lo que entendí → corrige o decide → así queda la ficha → guardar.
 *
 * Los archivos van directo a Storage con firma; cada documento se lee en su
 * propia llamada (un escaneo tarda alrededor de un minuto) y las propuestas
 * se comparan aquí contra la ficha vigente. **Nada se guarda hasta "Guardar
 * en la ficha"**, y ahí el servidor vuelve a pasar cada valor por el candado.
 */

type Documento = { id: string; nombreArchivo: string; subidoEn: string };
type Lectura = { documentoId: string; nombreArchivo: string; resumen: string; propuestas: PropuestaDeCampo[] };
type Eleccion = { marcado: boolean; opcion: number; valor: string };

async function huella(archivo: File): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", await archivo.arrayBuffer());
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

export function LectorDeDocumentos({
  proyectoId,
  documentos: iniciales,
  vigente,
}: {
  proyectoId: string;
  documentos: readonly Documento[];
  vigente: readonly [string, string | null][];
}) {
  const router = useRouter();
  const archivoRef = useRef<HTMLInputElement>(null);
  const [documentos, setDocumentos] = useState<Documento[]>([...iniciales]);
  const [marcados, setMarcados] = useState<Set<string>>(new Set());
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [errores, setErrores] = useState<string[]>([]);
  const [lecturas, setLecturas] = useState<Lectura[]>([]);
  const [elecciones, setElecciones] = useState<Record<string, Eleccion>>({});
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string } | null>(null);

  const mapaVigente = useMemo(() => new Map(vigente), [vigente]);
  const filas = useMemo(
    () => compararConFicha(lecturas.flatMap((l) => l.propuestas), mapaVigente),
    [lecturas, mapaVigente],
  );

  async function subir() {
    const archivos = Array.from(archivoRef.current?.files ?? []);
    if (archivos.length === 0) return;
    setErrores([]);
    setAviso(null);
    const nuevos: Documento[] = [];
    const fallas: string[] = [];
    for (const archivo of archivos) {
      setOcupado(`Subiendo ${archivo.name}…`);
      const validacion = validarArchivoLibre(archivo.name, archivo.size);
      if (!validacion.ok) {
        fallas.push(`${archivo.name}: ${validacion.mensaje}`);
        continue;
      }
      try {
        const [subida, hash] = await Promise.all([
          subirDirecto(archivo, { destino: "documento_libre", proyectoId, nombre: archivo.name }),
          huella(archivo),
        ]);
        if (!subida.ok) {
          fallas.push(`${archivo.name}: ${subida.mensaje}`);
          continue;
        }
        const registro = new FormData();
        registro.set("proyectoId", proyectoId);
        registro.set("subida_hash", hash);
        for (const [campo, valor] of Object.entries(camposDeSubida(subida.subida))) registro.set(campo, valor);
        const resultado = await registrarDocumentoDeFicha(registro);
        if (!resultado.ok) {
          fallas.push(`${archivo.name}: ${resultado.mensaje}`);
          continue;
        }
        nuevos.push({ id: resultado.documentoId, nombreArchivo: resultado.nombreArchivo, subidoEn: new Date().toISOString() });
      } catch {
        fallas.push(`${archivo.name}: no se pudo subir. Revisa tu conexión.`);
      }
    }
    setOcupado(null);
    setErrores(fallas);
    if (archivoRef.current) archivoRef.current.value = "";
    if (nuevos.length > 0) {
      setDocumentos((previos) => [...nuevos, ...previos.filter((p) => !nuevos.some((n) => n.id === p.id))]);
      setMarcados((previos) => new Set([...previos, ...nuevos.map((n) => n.id)]));
    }
  }

  async function leer() {
    const ids = documentos.filter((d) => marcados.has(d.id)).map((d) => d.id);
    if (ids.length === 0) return;
    setErrores([]);
    setAviso(null);
    const leidas: Lectura[] = [];
    const fallas: string[] = [];
    for (const [i, id] of ids.entries()) {
      const nombre = documentos.find((d) => d.id === id)?.nombreArchivo ?? "documento";
      setOcupado(`Leyendo ${nombre} (${i + 1} de ${ids.length})… un escaneo tarda alrededor de un minuto.`);
      try {
        const r = await leerDocumentoParaFicha(proyectoId, id);
        if (r.ok) leidas.push(r);
        else fallas.push(`${nombre}: ${r.mensaje}`);
      } catch {
        fallas.push(`${nombre}: la lectura se cortó. Vuelve a intentarlo.`);
      }
    }
    setOcupado(null);
    setErrores(fallas);
    setLecturas(leidas);
    const filasNuevas = compararConFicha(leidas.flatMap((l) => l.propuestas), mapaVigente);
    setElecciones(
      Object.fromEntries(
        filasNuevas.map((f) => {
          const indice = f.sugerida ? f.opciones.indexOf(f.sugerida) : 0;
          return [f.campo, { marcado: f.sugerida !== null, opcion: Math.max(indice, 0), valor: f.opciones[Math.max(indice, 0)]!.valor }];
        }),
      ),
    );
  }

  async function guardar() {
    const seleccion: SeleccionDeFicha[] = filas.flatMap((f) => {
      const e = elecciones[f.campo];
      if (!e?.marcado) return [];
      const opcion = f.opciones[e.opcion]!;
      return [{ campo: f.campo, valor: e.valor, documentoId: opcion.documentoId, pagina: opcion.pagina, cita: opcion.cita }];
    });
    if (seleccion.length === 0) {
      setAviso({ ok: false, texto: "Marca al menos un dato." });
      return;
    }
    setOcupado("Guardando en la ficha…");
    const r = await aplicarLecturaDeFicha(proyectoId, seleccion);
    setOcupado(null);
    setAviso({ ok: r.ok, texto: r.mensaje ?? (r.ok ? "Guardado." : "No se pudo guardar.") });
    if (r.ok) {
      setLecturas([]);
      setElecciones({});
      router.refresh();
    }
  }

  const cambiar = (campo: string, cambio: Partial<Eleccion>) =>
    setElecciones((previas) => ({ ...previas, [campo]: { ...previas[campo]!, ...cambio } }));

  return (
    <section aria-labelledby="leer" className="space-y-4 rounded-card border bg-card p-5">
      <div>
        <h2 id="leer" className="text-titulo font-semibold">
          Leer documentos
        </h2>
        <p className="text-nota text-muted-foreground">
          Presentación de inversionistas, proforma, term sheet, notas o ficha técnica, en PDF, escaneo, foto, Word o Excel.
          La plataforma propone los datos con la cita de dónde salió cada uno.{" "}
          <strong className="font-medium text-foreground">Nada se guarda hasta que lo confirmes.</strong> El Modelo Financiero
          de 14 pestañas no va aquí: súbelo en Carga.
        </p>
      </div>

      <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
        <input ref={archivoRef} type="file" multiple accept={ACEPTA_LIBRE} className={claseCampo} aria-label="Archivos del proyecto" />
        <Boton variante="secundario" onClick={subir} disabled={ocupado !== null}>
          Subir
        </Boton>
      </div>

      {documentos.length > 0 && (
        <div className="space-y-2">
          <ul className="divide-y rounded-[6px] border">
            {documentos.map((d) => (
              <li key={d.id}>
                <label className="flex cursor-pointer items-center gap-3 px-3 py-2">
                  <input
                    type="checkbox"
                    checked={marcados.has(d.id)}
                    onChange={(e) =>
                      setMarcados((previos) => {
                        const siguiente = new Set(previos);
                        if (e.target.checked) siguiente.add(d.id);
                        else siguiente.delete(d.id);
                        return siguiente;
                      })
                    }
                  />
                  <span className="min-w-0 flex-1 truncate">{d.nombreArchivo}</span>
                </label>
              </li>
            ))}
          </ul>
          <Boton onClick={leer} disabled={ocupado !== null || marcados.size === 0}>
            Leer y proponer datos
          </Boton>
        </div>
      )}

      {ocupado && (
        <p role="status" className="text-nota text-muted-foreground">
          {ocupado}
        </p>
      )}
      {errores.length > 0 && (
        <ul role="alert" className="space-y-1 text-nota text-destructive">
          {errores.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      )}

      {lecturas.length > 0 && (
        <div className="space-y-4">
          <div className="space-y-2">
            <h3 className="text-dato font-semibold">Lo que entendí</h3>
            {lecturas.map((l) => (
              <p key={l.documentoId} className="text-nota">
                <span className="font-medium">{l.nombreArchivo}:</span>{" "}
                <span className="text-muted-foreground">{l.resumen || "Sin resumen."}</span>
              </p>
            ))}
          </div>

          {filas.length === 0 ? (
            <p className="text-nota text-muted-foreground">Los documentos no traen datos de la ficha.</p>
          ) : (
            <div className="space-y-2">
              <h3 className="text-dato font-semibold">Corrige o decide · así queda la ficha</h3>
              <ul className="divide-y rounded-[6px] border">
                {filas.map((f) => {
                  const e = elecciones[f.campo];
                  if (!e) return null;
                  const opcion = f.opciones[e.opcion]!;
                  return (
                    <li key={f.campo} className="grid gap-2 px-3 py-3 sm:grid-cols-[auto_12rem_minmax(0,1fr)] sm:items-start">
                      <input
                        type="checkbox"
                        aria-label={`Guardar ${f.etiqueta}`}
                        checked={e.marcado}
                        onChange={(ev) => cambiar(f.campo, { marcado: ev.target.checked })}
                        className="mt-1"
                      />
                      <div>
                        <p className="font-medium">{f.etiqueta}</p>
                        <p className="text-micro text-muted-foreground">Hoy: {mostrarValor(f.campo, f.actual)}</p>
                      </div>
                      <div className="min-w-0 space-y-1">
                        {f.opciones.length > 1 && (
                          <select
                            value={e.opcion}
                            onChange={(ev) => {
                              const i = Number(ev.target.value);
                              cambiar(f.campo, { opcion: i, valor: f.opciones[i]!.valor });
                            }}
                            className={claseCampo}
                            aria-label={`Qué lectura usar para ${f.etiqueta}`}
                          >
                            {f.opciones.map((o, i) => (
                              <option key={`${o.documentoId}-${i}`} value={i}>
                                {mostrarValor(f.campo, o.valor)} — {o.nombreArchivo}
                              </option>
                            ))}
                          </select>
                        )}
                        <input
                          value={e.valor}
                          onChange={(ev) => cambiar(f.campo, { valor: ev.target.value })}
                          className={claseCampo}
                          aria-label={`Valor de ${f.etiqueta}`}
                        />
                        <p className="text-micro text-muted-foreground">
                          {opcion.nombreArchivo}
                          {opcion.pagina ? `, p. ${opcion.pagina}` : ""}
                          {opcion.cita ? ` — «${opcion.cita}»` : " — sin cita"}
                        </p>
                        {f.conflicto && (
                          <p className="text-micro text-warning">Los documentos no coinciden en este dato: elige cuál vale.</p>
                        )}
                        {opcion.duda && <p className="text-micro text-warning">{opcion.duda}</p>}
                      </div>
                    </li>
                  );
                })}
              </ul>
              <div className="flex flex-wrap items-center gap-3">
                <Boton onClick={guardar} disabled={ocupado !== null}>
                  Guardar en la ficha
                </Boton>
                <span className="text-micro text-muted-foreground">
                  Solo se guardan los datos marcados. Lo que corrijas a mano queda como captura manual.
                </span>
              </div>
            </div>
          )}
        </div>
      )}

      {aviso && (
        <p role={aviso.ok ? "status" : "alert"} className={`text-nota ${aviso.ok ? "text-success" : "text-destructive"}`}>
          {aviso.texto}
        </p>
      )}
    </section>
  );
}
