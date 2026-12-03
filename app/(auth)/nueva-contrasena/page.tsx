"use client";

import Link from "next/link";
import { useActionState } from "react";
import { cambiarContrasena } from "@/app/actions/auth";
import { Boton } from "@/components/ui/boton";

const CLASE_CAMPO =
  "mt-1 block w-full rounded-[6px] border border-input bg-background px-3 py-2 text-dato";

/**
 * Donde aterriza el enlace de recuperación.
 *
 * Al llegar aquí el usuario ya trae sesión —la dejó `verifyOtp` en el callback—
 * así que el cambio se hace con su propia conexión y no hace falta credencial
 * de servicio.
 */
export default function PaginaNuevaContrasena() {
  const [estado, accion, enviando] = useActionState(cambiarContrasena, {});

  return (
    <main className="flex min-h-screen items-center justify-center p-6">
      <section className="w-full max-w-sm rounded-card border bg-card p-6 shadow-[var(--shadow)]">
        <p className="text-micro font-semibold uppercase tracking-[.08em] text-primary">
          Riberalta
        </p>
        <h1 className="mt-2 text-seccion font-semibold">Nueva contraseña</h1>
        <p className="mt-1 text-nota text-muted-foreground">
          Al guardarla entras directo a la plataforma.
        </p>

        <form action={accion} className="mt-6 space-y-4">
          <label className="block text-dato font-medium" htmlFor="contrasena">
            Contraseña
            <input
              id="contrasena"
              name="contrasena"
              type="password"
              required
              minLength={6}
              autoComplete="new-password"
              className={CLASE_CAMPO}
            />
          </label>

          <label className="block text-dato font-medium" htmlFor="confirmacion">
            Repítela
            <input
              id="confirmacion"
              name="confirmacion"
              type="password"
              required
              minLength={6}
              autoComplete="new-password"
              className={CLASE_CAMPO}
            />
          </label>

          {estado.error && (
            <p className="text-nota text-destructive">{estado.error}</p>
          )}

          <Boton type="submit" disabled={enviando} className="w-full">
            {enviando ? "Guardando…" : "Guardar y entrar"}
          </Boton>

          <p className="text-center text-nota">
            <Link href="/login" className="text-primary hover:underline">
              Volver al acceso
            </Link>
          </p>
        </form>
      </section>
    </main>
  );
}
