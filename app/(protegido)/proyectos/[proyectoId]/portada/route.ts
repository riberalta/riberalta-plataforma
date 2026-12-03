import { servirImagenDeProyecto } from "@/lib/imagen-de-proyecto";

/** La portada del proyecto — task 046, migración 042. La puerta vive en `lib/imagen-de-proyecto.ts`. */
export async function GET(
  _peticion: Request,
  { params }: { params: Promise<{ proyectoId: string }> },
) {
  const { proyectoId } = await params;
  return servirImagenDeProyecto(proyectoId, (p) => p.portadaRuta);
}
