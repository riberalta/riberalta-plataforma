"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { crearContrato, type ResultadoObra } from "@/app/actions/obra";
import { Boton } from "@/components/ui/boton";

/**
 * Captura de un contrato de obra.
 *
 * Vive en la ficha del contratista y no en una pantalla aparte, y eso quita la
 * mitad del formulario: **el contratista ya se sabe**. Lo que queda es contra
 * qué partida corre el contrato y sus condiciones.
 *
 * ---------------------------------------------------------------------------
 * 🚨 El monto NO se puede editar después, y es a propósito
 * ---------------------------------------------------------------------------
 * Una orden de cambio que sube un contrato de $70M a $77M **no es un `update`**:
 * es cerrar la versión y abrir otra, que es para lo que `contratos_obra` nació
 * bitemporal. Por eso este formulario solo crea, y lo único que
 * `actualizarContrato()` deja tocar después es el estatus y la nota.
 *
 * El aviso está escrito en pantalla y no solo en el código: quien captura tiene
 * que saber que ese número se está fijando, no anotando.
 *
 * ---------------------------------------------------------------------------
 * El `pattern` de los inputs y la validación del servidor dicen lo mismo
 * ---------------------------------------------------------------------------
 * A propósito, y el que manda es el servidor. El atributo es cortesía para quien
 * teclea; un `pattern` se quita desde el navegador en dos clics.
 */

const claseCampo =
  "min-h-9 w-full rounded-[6px] border bg-elevated px-2 text-dato text-foreground";

const claseEtiqueta =
  "block text-micro uppercase tracking-[.08em] text-muted-foreground";

function BotonGuardar() {
  // `useFormStatus` tiene que vivir en un hijo del `<form>`: leído desde el
  // mismo componente que lo renderiza, siempre devolvería `pending: false`.
  const { pending } = useFormStatus();

  return (
    <Boton type="submit" disabled={pending}>
      {pending ? "Guardando…" : "Guardar contrato"}
    </Boton>
  );
}

export function FormularioContrato({
  proyectoId,
  terceroId,
  contratista,
  partidas,
}: {
  proyectoId: string;
  terceroId: string;
  contratista: string;
  /** Las partidas del proyecto, de la vista. Nunca escritas en el código. */
  partidas: readonly { partida_id: string; partida: string }[];
}) {
  const [resultado, accion] = useActionState<ResultadoObra | null, FormData>(
    crearContrato,
    null,
  );

  return (
    <form action={accion} className="space-y-3">
      <input type="hidden" name="proyectoId" value={proyectoId} />
      <input type="hidden" name="tercero_id" value={terceroId} />

      <p className="text-nota text-muted-foreground">
        Lo contratado con <strong>{contratista}</strong>. El monto queda fijo: una
        orden de cambio se captura como un contrato nuevo, para que siga
        pudiéndose contestar contra qué monto se medía antes.
      </p>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <label className="space-y-1">
          <span className={claseEtiqueta}>Partida</span>
          <select name="partida_id" required className={claseCampo}>
            {/*
              Las partidas salen de la vista, no de una lista escrita aquí: el
              catálogo lo construye el ETL desde el Excel del cliente, así que
              ningún nombre de partida se escribe nunca en el código — un
              `"Obra"` literal revienta con el cliente dos.
            */}
            {partidas.map((p) => (
              <option key={p.partida_id} value={p.partida_id}>
                {p.partida}
              </option>
            ))}
          </select>
        </label>

        <label className="space-y-1">
          <span className={claseEtiqueta}>Monto contratado</span>
          <input
            type="text"
            inputMode="decimal"
            name="monto_contratado"
            required
            pattern="\d{1,16}(\.\d{1,2})?"
            placeholder="76975674.10"
            className={`${claseCampo} num`}
          />
        </label>

        <label className="space-y-1">
          <span className={claseEtiqueta}>Folio del contrato</span>
          <input
            type="text"
            name="codigo"
            placeholder="opcional"
            className={claseCampo}
          />
        </label>

        <label className="space-y-1">
          <span className={claseEtiqueta}>Anticipo %</span>
          <input
            type="text"
            inputMode="decimal"
            name="anticipo_pct"
            pattern="\d{1,3}(\.\d{1,2})?"
            placeholder="30"
            className={`${claseCampo} num`}
          />
        </label>

        <label className="space-y-1">
          <span className={claseEtiqueta}>Retención %</span>
          <input
            type="text"
            inputMode="decimal"
            name="retencion_pct"
            pattern="\d{1,3}(\.\d{1,2})?"
            placeholder="5"
            className={`${claseCampo} num`}
          />
        </label>

        <label className="space-y-1">
          <span className={claseEtiqueta}>Estatus</span>
          <select name="estatus" defaultValue="vigente" className={claseCampo}>
            {/*
              Declarado, nunca derivado de fechas: un contrato vencido pero no
              finiquitado sigue vigente, y uno cancelado no revive porque su
              fecha de fin sea futura.
            */}
            <option value="vigente">Vigente</option>
            <option value="terminado">Terminado</option>
            <option value="cancelado">Cancelado</option>
          </select>
        </label>

        <label className="space-y-1">
          <span className={claseEtiqueta}>Fecha de firma</span>
          <input type="date" name="fecha_firma" className={claseCampo} />
        </label>

        <label className="space-y-1">
          <span className={claseEtiqueta}>Inicio</span>
          <input type="date" name="fecha_inicio" className={claseCampo} />
        </label>

        <label className="space-y-1">
          <span className={claseEtiqueta}>Fin pactado</span>
          <input type="date" name="fecha_fin_pactada" className={claseCampo} />
        </label>
      </div>

      <label className="block space-y-1">
        <span className={claseEtiqueta}>Alcance</span>
        <input
          type="text"
          name="descripcion"
          placeholder="Obra civil, acabados, instalaciones…"
          className={claseCampo}
        />
      </label>

      <div className="flex items-center gap-3">
        <BotonGuardar />
        {/*
          El mensaje del servidor, no uno inventado en el cliente. Cero filas
          escritas y un error son cosas distintas y la Server Action ya las
          distingue; repetir esa lógica aquí sería tenerla en dos sitios.
        */}
        {resultado && !resultado.ok && (
          <span className="text-nota text-destructive">{resultado.mensaje}</span>
        )}
        {resultado?.ok && (
          <span className="text-nota text-success">Contrato guardado.</span>
        )}
      </div>
    </form>
  );
}
