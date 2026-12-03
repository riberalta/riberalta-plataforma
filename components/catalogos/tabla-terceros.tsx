"use client";

import { useState } from "react";
import { Boton } from "@/components/ui/boton";
import { CuerpoTabla, EncabezadoTabla, Tabla, Td, Th } from "@/components/ui/tabla";
import { GUION } from "@/lib/formato";
import type { Tercero } from "@/lib/queries/catalogos";
import { DialogoCuentasBancarias } from "./dialogo-cuentas-bancarias";
import { DialogoTercero } from "./dialogo-tercero";

function marcas(t: Tercero): string {
  const etiquetas: string[] = [];
  if (t.esCliente) etiquetas.push("Cliente");
  if (t.esProveedor) etiquetas.push("Proveedor");
  if (t.esSocio) etiquetas.push("Socio");
  if (t.esBroker) etiquetas.push("Broker");
  return etiquetas.length > 0 ? etiquetas.join(", ") : GUION;
}

/**
 * Terceros — task 013 Fase 3, Task 3.2.
 *
 * 🚨 **Sin fusión de duplicados, a propósito.** El diseño original de este
 * task la pedía, pero `terceros.id` es llave foránea de nueve tablas
 * distintas (`gastos.beneficiario_id`, `pagos_recibidos.cliente_id`,
 * `contratos_obra.tercero_id`, `unidades_venta.cliente_id`,
 * `movimientos_capital`, `inversionistas`…) y `canonico.terceros` no tiene
 * `activo` para desactivar en vez de borrar. Fusionar de verdad —reasignar
 * las nueve FK y luego decidir qué pasa con la fila vieja— es una operación
 * de alto riesgo sobre hechos financieros que merece su propio task, probada
 * a fondo contra una desechable antes de tocar producción, no una función
 * más dentro de esta pantalla bajo presión de tiempo. Alta y edición sí
 * entran aquí; la fusión queda anotada como deuda explícita para cuando
 * haga falta de verdad (San Jerónimo no tiene hoy el problema de duplicados
 * que sí tuvo Ahuehuetes con "Honorarios CI Banco").
 */
export function TablaTerceros({ terceros }: { terceros: readonly Tercero[] }) {
  const [crearAbierto, setCrearAbierto] = useState(false);
  const [editandoId, setEditandoId] = useState<string | null>(null);
  const [busqueda, setBusqueda] = useState("");
  const editando = terceros.find((t) => t.id === editandoId);

  // Solo el id, no la fila — mismo motivo que `gestionandoId` en
  // `TablaCuentas`: `revalidatePath()` refresca `terceros` después de
  // agregar/editar una cuenta bancaria, y buscarla de nuevo en cada render
  // es lo que mantiene el diálogo al día sin cerrarlo.
  const [cuentasBancariasId, setCuentasBancariasId] = useState<string | null>(null);
  const cuentasBancariasDe = terceros.find((t) => t.id === cuentasBancariasId) ?? null;

  // Filtro en el cliente, sin ida y vuelta al servidor: San Jerónimo/
  // Ahuehuetes ya traen 267 terceros y sin esto la pestaña es una lista sin
  // fin que hay que recorrer a ojo. No es una consulta nueva —los terceros
  // ya llegaron todos de `tercerosDeLaOrganizacion()`—, solo se esconden los
  // que no calzan.
  const filtro = busqueda.trim().toLowerCase();
  const visibles = filtro
    ? terceros.filter(
        (t) =>
          t.nombre.toLowerCase().includes(filtro) ||
          t.rfc?.toLowerCase().includes(filtro) ||
          t.email?.toLowerCase().includes(filtro),
      )
    : terceros;

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <input
          type="text"
          value={busqueda}
          onChange={(e) => setBusqueda(e.target.value)}
          placeholder={`Buscar entre ${terceros.length} terceros — nombre, RFC o correo…`}
          className="min-h-9 w-full max-w-sm rounded-[6px] border bg-elevated px-2 text-dato text-foreground"
        />
        <Boton onClick={() => setCrearAbierto(true)} className="shrink-0">
          Nuevo tercero
        </Boton>
      </div>

      {filtro && (
        <p className="text-nota text-muted-foreground">
          {visibles.length} de {terceros.length}
        </p>
      )}

      <Tabla className="min-w-[960px]">
        <EncabezadoTabla>
          <tr className="whitespace-nowrap border-b">
            <Th>Nombre</Th>
            <Th>Es</Th>
            <Th>RFC</Th>
            <Th>Correo</Th>
            <Th>Teléfono</Th>
            <Th>Datos bancarios</Th>
            <Th className="text-right">Acciones</Th>
          </tr>
        </EncabezadoTabla>

        <CuerpoTabla>
          {visibles.map((t) => (
            <tr key={t.id} className="whitespace-nowrap">
              <Td className="font-medium">{t.nombre}</Td>
              <Td className="text-muted-foreground">{marcas(t)}</Td>
              <Td className="text-muted-foreground">{t.rfc ?? GUION}</Td>
              <Td className="text-muted-foreground">{t.email ?? GUION}</Td>
              <Td className="text-muted-foreground">{t.telefono ?? GUION}</Td>
              <Td>
                <button
                  type="button"
                  onClick={() => setCuentasBancariasId(t.id)}
                  className="text-primary underline-offset-2 hover:underline"
                >
                  {t.cuentasBancarias.length === 0
                    ? "Sin cuenta"
                    : `${t.cuentasBancarias.length} cuenta${t.cuentasBancarias.length === 1 ? "" : "s"}`}
                </button>
              </Td>
              <Td className="text-right">
                <Boton type="button" variante="fantasma" onClick={() => setEditandoId(t.id)}>
                  Editar
                </Boton>
              </Td>
            </tr>
          ))}
        </CuerpoTabla>
      </Tabla>

      <DialogoTercero abierto={crearAbierto} onCerrar={() => setCrearAbierto(false)} />

      {editando && (
        <DialogoTercero abierto onCerrar={() => setEditandoId(null)} tercero={editando} />
      )}

      {cuentasBancariasDe && (
        <DialogoCuentasBancarias
          abierto
          onCerrar={() => setCuentasBancariasId(null)}
          tercero={cuentasBancariasDe}
        />
      )}
    </div>
  );
}
