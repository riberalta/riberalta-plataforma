import Link from "next/link";
import { cerrarSesion } from "@/app/actions/auth";
import { RolDeProyecto } from "@/components/chrome/rol-de-proyecto";
import { Boton } from "@/components/ui/boton";
import type { RolProyecto } from "@/lib/permisos";
import type { RolOrganizacion } from "@/lib/usuario";

export function PieDeBarra({
  nombre,
  rolOrganizacion,
  rolProyecto,
  rolPorProyecto,
}: {
  nombre: string;
  rolOrganizacion: RolOrganizacion;
  /** Ausente cuando el usuario no tiene ningún proyecto visible. */
  rolProyecto?: RolProyecto;
  /** Task 050: rol en cada proyecto visible; se muestra el de la URL viva. */
  rolPorProyecto?: Record<string, RolProyecto>;
}) {
  return (
    <footer className="space-y-2 border-t bg-card px-4 py-3 text-nota text-muted-foreground">
      <div className="flex items-center justify-between gap-4">
        <p>
          <span className="text-foreground">{nombre}</span> · {rolOrganizacion}
          <RolDeProyecto rolDelLayout={rolProyecto} rolPorProyecto={rolPorProyecto} />
        </p>
        <form action={cerrarSesion}>
          <Boton type="submit" variante="fantasma">
            Salir
          </Boton>
        </form>
      </div>
      {/* Task 013 Fase 4.3: avisos legales, accesibles con y sin sesión. */}
      <p className="text-micro">
        <Link href="/terminos" className="hover:underline">
          Términos
        </Link>
        {" · "}
        <Link href="/aviso-de-privacidad" className="hover:underline">
          Aviso de privacidad
        </Link>
      </p>
    </footer>
  );
}
