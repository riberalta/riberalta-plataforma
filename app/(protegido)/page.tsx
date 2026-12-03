import { redirect } from "next/navigation";
import { proyectosVisibles } from "@/lib/queries/tenancy";
import { requiereSesion } from "@/lib/usuario";

/**
 * `/` no es una pantalla: siempre redirige.
 *
 * Con exactamente un proyecto visible entra directo a su dashboard — mejora
 * la demo y es una condición dinámica, no algo que haya que revertir cuando
 * exista un segundo proyecto. Con cero o más de uno, cae al portafolio.
 */
export default async function PaginaRaiz() {
  const { alcance } = await requiereSesion();
  // Task 065: solo lo activo cuenta para entrar directo; un prospecto no es "el proyecto".
  const proyectos = (await proyectosVisibles(alcance)).filter((p) => p.estatusPipeline === "activo");

  if (proyectos.length === 1) {
    redirect(`/proyectos/${proyectos[0].id}`);
  }

  redirect("/proyectos");
}
