import { notFound } from "next/navigation";
import { ProformaProyecto } from "@/components/proforma/proforma-proyecto";
import { comparacionDelProyecto } from "@/lib/queries/proforma";
import { proyectosVisibles } from "@/lib/queries/tenancy";
import { requiereSesion } from "@/lib/usuario";

export default async function PaginaProforma({
  params,
}: {
  params: Promise<{ proyectoId: string }>;
}) {
  const { proyectoId } = await params;
  const { alcance } = await requiereSesion();
  const proyectos = await proyectosVisibles(alcance);

  // Segunda de las tres capas — igual que Obra: el menú solo lista lo que el
  // usuario alcanza, esto corta a quien pegue la URL, y la frontera de
  // `lib/db/alcance.ts` corta los datos. 404 y no "no tienes permiso".
  const proyecto = proyectos.find((p) => p.id === proyectoId);
  if (!proyecto) notFound();

  const comparacion = await comparacionDelProyecto(alcance, proyectoId);

  return <ProformaProyecto proyecto={proyecto} comparacion={comparacion} />;
}
