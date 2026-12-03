import { cerrarSesion } from "@/app/actions/auth";
import { Boton } from "@/components/ui/boton";
import { crearClienteServidor } from "@/lib/supabase/server";

/**
 * Cuenta sin perfil: existe en `auth.users` y no en `canonico.usuarios`.
 *
 * Es el estado de todo invitado hasta que la dirección le asigna organización
 * y rol. Antes esta pantalla no existía y el caso terminaba en un bucle de
 * redirección; ahora dice qué pasa y a quién pedírselo.
 */
export default async function PaginaSinPerfil() {
  const supabase = await crearClienteServidor();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  return (
    <main className="flex min-h-screen items-center justify-center p-6">
      <section className="w-full max-w-sm rounded-card border bg-card p-6 shadow-[var(--shadow)]">
        <p className="text-micro font-semibold uppercase tracking-[.08em] text-primary">
          Riberalta
        </p>
        <h1 className="mt-2 text-seccion font-semibold">
          Tu cuenta todavía no tiene acceso
        </h1>

        <p className="mt-3 text-nota text-muted-foreground">
          Entraste correctamente
          {user?.email ? (
            <>
              {" como "}
              <span className="font-medium text-foreground">{user.email}</span>
            </>
          ) : null}
          , pero tu cuenta aún no está asignada a una organización ni a un
          proyecto. Pídele a la dirección que te dé de alta; en cuanto lo haga,
          vuelve a entrar y verás tus proyectos.
        </p>

        <form action={cerrarSesion} className="mt-6">
          <Boton type="submit" variante="secundario" className="w-full">
            Cerrar sesión
          </Boton>
        </form>
      </section>
    </main>
  );
}
