"use client";

import Link from "next/link";
import { useActionState } from "react";
import { enviarRecuperacion } from "@/app/actions/auth";
import { Boton } from "@/components/ui/boton";

export default function PaginaRecuperar() {
  const [estado, accion, enviando] = useActionState(enviarRecuperacion, {});

  return (
    <main className="flex min-h-screen items-center justify-center p-6">
      <section className="w-full max-w-sm rounded-card border bg-card p-6 shadow-[var(--shadow)]">
        <p className="text-micro font-semibold uppercase tracking-[.08em] text-primary">
          Riberalta
        </p>
        <h1 className="mt-2 text-seccion font-semibold">Recuperar contraseña</h1>

        {estado.enviado ? (
          <>
            <div className="mt-6 rounded-[6px] border border-success/30 bg-success/10 p-4 text-dato text-success">
              Si ese correo tiene cuenta, te mandamos un enlace para poner una
              contraseña nueva. Expira en una hora.
            </div>
            <p className="mt-4 text-center text-nota">
              <Link href="/login" className="text-primary hover:underline">
                Volver al acceso
              </Link>
            </p>
          </>
        ) : (
          <form action={accion} className="mt-6 space-y-4">
            <p className="text-nota text-muted-foreground">
              Te mandamos un enlace para ponerte una contraseña nueva.
            </p>

            <label className="block text-dato font-medium" htmlFor="email">
              Correo
              <input
                id="email"
                name="email"
                type="email"
                required
                autoComplete="email"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                className="mt-1 block w-full rounded-[6px] border border-input bg-background px-3 py-2 text-dato"
              />
            </label>

            {estado.error && (
              <p className="text-nota text-destructive">{estado.error}</p>
            )}

            <Boton type="submit" disabled={enviando} className="w-full">
              {enviando ? "Enviando…" : "Enviar enlace"}
            </Boton>

            <p className="text-center text-nota">
              <Link href="/login" className="text-primary hover:underline">
                Volver al acceso
              </Link>
            </p>
          </form>
        )}
      </section>
    </main>
  );
}
