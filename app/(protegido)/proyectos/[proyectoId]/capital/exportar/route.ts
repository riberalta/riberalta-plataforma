import { numero, paraNombreDeArchivo, texto } from "@/lib/csv";
import { capitalDelProyecto } from "@/lib/queries/lectura";
import { proyectosVisibles } from "@/lib/queries/tenancy";
import { requiereSesion } from "@/lib/usuario";

/**
 * Exportación del cap table a CSV — task 032 Fase 3.
 *
 * Route handler y no un `Blob` en el navegador, mismo motivo que
 * `egresos/exportar` y el resto: con la sesión revalidada en el servidor, la
 * frontera de alcance aplica a la descarga igual que a la pantalla.
 *
 * 🚨 **Los nombres de socio son PII de personas físicas** (task 020 §14,
 * mismo riesgo que la trazabilidad de gastos) — de ahí `texto()` y no una
 * concatenación a mano: neutraliza la inyección de fórmulas de Excel antes de
 * que el archivo se reabra en el Excel de quien lo pidió.
 */
const ENCABEZADOS = [
  "socio",
  "capital_comprometido",
  "participacion_pct",
  "hurdle_anual_pct",
  "aportado",
  "distribuido",
  "moic",
] as const;

export async function GET(
  _peticion: Request,
  { params }: { params: Promise<{ proyectoId: string }> },
) {
  const { proyectoId } = await params;
  const { alcance } = await requiereSesion();
  const proyectos = await proyectosVisibles(alcance);

  const proyecto = proyectos.find((p) => p.id === proyectoId);
  if (!proyecto) {
    return new Response("No encontrado", { status: 404 });
  }

  const socios = await capitalDelProyecto(alcance, proyectoId);

  const cuerpo = [
    ENCABEZADOS.join(","),
    ...socios.map((socio) =>
      [
        texto(socio.socio),
        numero(socio.capital_comprometido),
        numero(socio.participacion_pct),
        numero(socio.hurdle_anual_pct),
        numero(socio.aportado),
        numero(socio.distribuido),
        numero(socio.moic),
      ].join(","),
    ),
  ].join("\r\n");

  // BOM al frente ("﻿"): sin él, Excel en Windows lee acentos mal. Mismo
  // motivo que el resto de las exportaciones de este proyecto.
  const csv = `\ufeff${cuerpo}\r\n`;

  const fecha = new Date().toISOString().slice(0, 10);
  const archivo = `capital-${paraNombreDeArchivo(proyecto.nombre)}-${fecha}.csv`;

  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${archivo}"`,
      // Trae nombres de socios: no se guarda en ninguna caché intermedia.
      "Cache-Control": "no-store",
    },
  });
}
