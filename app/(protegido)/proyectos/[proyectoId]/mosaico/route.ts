import { servirImagenDeProyecto } from "@/lib/imagen-de-proyecto";

/** La foto del mosaico de unidades — task 047, migración 043. La puerta vive en `lib/imagen-de-proyecto.ts`. */
export async function GET(
  _peticion: Request,
  { params }: { params: Promise<{ proyectoId: string }> },
) {
  const { proyectoId } = await params;
  return servirImagenDeProyecto(proyectoId, (p) => p.mosaicoRuta);
}
