import Link from "next/link";
import { cerrarSesion } from "@/app/actions/auth";
import { Boton } from "@/components/ui/boton";
import { requiereSesion } from "@/lib/usuario";

/**
 * Sesión válida, rol insuficiente para la pantalla que se pidió.
 *
 * Distinto de `/sin-perfil`: ahí la cuenta no tiene organización ni rol
 * todavía. Aquí sí los tiene —`requiereRol()` ya resolvió sesión y
 * alcance antes de redirigir— y lo que falta es el rol concreto que esa
 * pantalla exige (`owner`/`admin`, hoy solo `/organizacion/equipo` y
 * `/organizacion/catalogos`). Task 013, primer consumidor real de
 * `requiereRol()`.
 */
export default async function PaginaSinPermiso() {
  const { perfil } = await requiereSesion();

  return (
    <main className="flex min-h-screen items-center justify-center p-6">
      <section className="w-full max-w-sm rounded-card border bg-card p-6 shadow-[var(--shadow)]">
        <p className="text-micro font-semibold uppercase tracking-[.08em] text-primary">
          Riberalta
        </p>
        <h1 className="mt-2 text-seccion font-semibold">
          No tienes permiso para esta pantalla
        </h1>

        <p className="mt-3 text-nota text-muted-foreground">
          Entraste como{" "}
          <span className="font-medium text-foreground">{perfil.email}</span>,
          con rol{" "}
          <code className="font-mono text-foreground">{perfil.rol}</code>.
          Esta pantalla es de administración del tenant y solo la alcanzan
          quienes tienen rol <code className="font-mono">owner</code> o{" "}
          <code className="font-mono">admin</code>. Si crees que deberías
          tener ese rol, pídeselo a quien administra{" "}
          {perfil.organizacionNombre}.
        </p>

        <div className="mt-6 space-y-2">
          <Link
            href="/proyectos"
            className="inline-flex min-h-9 w-full items-center justify-center rounded-[6px] border border-primary/35 bg-primary/10 px-3 text-dato font-medium text-primary transition-colors hover:bg-primary/18"
          >
            Volver a mis proyectos
          </Link>
          <form action={cerrarSesion}>
            <Boton type="submit" variante="secundario" className="w-full">
              Cerrar sesión
            </Boton>
          </form>
        </div>
      </section>
    </main>
  );
}
