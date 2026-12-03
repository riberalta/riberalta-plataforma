import { FormularioInstruccionesAsistente } from "@/components/organizacion/formulario-instrucciones-asistente";
import {
  historialDeInstrucciones,
  instruccionesVigentes,
} from "@/lib/queries/asistente-instrucciones";
import { formatoFechaHora } from "@/lib/formato";
import { requiereRol } from "@/lib/usuario";

/**
 * `/organizacion/asistente-instrucciones` — task 038 Fase 3.
 *
 * Gateada igual que `/organizacion/equipo` y `/organizacion/catalogos`:
 * `requiereRol("owner", "admin")`. La lectura de las instrucciones vigentes
 * (transparencia, task 038 §0) es aparte, en el bloque colapsable de
 * `/proyectos/[proyectoId]/asistente` — cualquiera con sesión, sin este
 * candado.
 */
export default async function PaginaInstruccionesAsistente() {
  const { perfil, alcance } = await requiereRol("owner", "admin");

  const [vigentes, historial] = await Promise.all([
    instruccionesVigentes(alcance.organizacionId),
    historialDeInstrucciones(alcance.organizacionId),
  ]);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-seccion font-semibold">Instrucciones del asistente</h1>
        <p className="text-nota text-muted-foreground">
          {perfil.organizacionNombre} · tono y reglas de negocio del
          asistente conversacional. Esto se agrega DESPUÉS de las reglas de
          seguridad del asistente — nunca las reemplaza.
        </p>
      </div>

      <section className="rounded-card border bg-card p-4 shadow-[var(--shadow)]">
        <FormularioInstruccionesAsistente valorActual={vigentes ?? ""} />
      </section>

      <section className="space-y-2">
        <h2 className="text-micro font-semibold uppercase tracking-[.08em] text-muted-foreground">
          Historial de versiones
        </h2>

        {historial.length === 0 ? (
          <p className="text-nota text-muted-foreground">
            Todavía no se ha guardado ninguna instrucción.
          </p>
        ) : (
          <ul className="space-y-2">
            {historial.map((version, indice) => (
              <li
                key={version.id}
                className="rounded-card border bg-card p-3 shadow-[var(--shadow)]"
              >
                <p className="whitespace-pre-wrap text-dato text-foreground">
                  {version.texto}
                </p>
                <p className="mt-2 text-nota text-muted-foreground">
                  {indice === 0 && (
                    <span className="font-medium text-primary">Vigente · </span>
                  )}
                  {version.creadoPorNombre ?? "alguien que ya no está en el equipo"}
                  {" · "}
                  {formatoFechaHora(version.creadoEn)}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
