import Link from "next/link";
import { ETIQUETA_ESTADO_TARJETA, VARIANTE_ESTADO_TARJETA } from "@/components/carga/estado-tarjeta";
import { Badge } from "@/components/ui/badge";
import { estadoDeTarjeta } from "@/lib/carga";
import { formatoFechaHora } from "@/lib/formato";
import type { CorridaConDocumento } from "@/lib/queries/ingesta";

const ETIQUETA_TIPO: Record<string, string> = {
  venta: "Contrato de venta",
  obra: "Contrato de obra",
  terreno: "Terreno",
  otro: "Otro documento",
};

function tipoDe(corrida: CorridaConDocumento): string | null {
  const tipo = (corrida.interpretacion as { tipo?: unknown } | null)?.tipo;
  return typeof tipo === "string" ? (ETIQUETA_TIPO[tipo] ?? null) : null;
}

/** Las lecturas de documentos del proyecto — task 062. Server Component. */
export function LecturasRecientes({
  proyectoId,
  corridas,
}: {
  proyectoId: string;
  corridas: readonly CorridaConDocumento[];
}) {
  if (corridas.length === 0) return null;
  return (
    <ul className="divide-y rounded-card border bg-card">
      {corridas.map((c) => {
        const estado = estadoDeTarjeta(c);
        const tipo = tipoDe(c);
        return (
          <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2">
            <div className="min-w-0">
              <Link
                href={`/proyectos/${proyectoId}/carga/${c.id}`}
                className="block truncate text-dato text-primary underline underline-offset-2 hover:no-underline"
                title={c.nombreArchivo}
              >
                {c.nombreArchivo}
              </Link>
              <span className="text-micro text-muted-foreground">
                {tipo ? `${tipo} · ` : ""}
                {formatoFechaHora(c.iniciadaEn)}
              </span>
            </div>
            <Badge texto={ETIQUETA_ESTADO_TARJETA[estado]} variante={VARIANTE_ESTADO_TARJETA[estado]} />
          </li>
        );
      })}
    </ul>
  );
}
