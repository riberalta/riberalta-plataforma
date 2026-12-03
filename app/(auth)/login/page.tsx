"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useActionState } from "react";
import { iniciarSesion } from "@/app/actions/auth";
import { Marca } from "@/components/chrome/marca";
import { Boton } from "@/components/ui/boton";

const CLASE_CAMPO =
  "mt-1.5 block w-full rounded-[8px] border border-white/10 bg-black/40 px-3.5 py-2.5 text-dato text-white placeholder:text-white/30 transition-colors focus:border-primary/60";

function Formulario() {
  const [estado, accion, enviando] = useActionState(iniciarSesion, {});
  const parametros = useSearchParams();
  const siguiente = parametros.get("siguiente") ?? "/";
  const expirado = parametros.get("error") === "enlace_invalido";

  return (
    <form action={accion} className="mt-6 space-y-4">
      {/* A dónde iba antes de que el middleware lo mandara aquí. */}
      <input type="hidden" name="siguiente" value={siguiente} />

      <label className="block text-nota font-medium uppercase tracking-[.16em] text-white/70" htmlFor="email">
        Correo
        <input
          id="email"
          name="email"
          type="email"
          required
          autoComplete="email"
          // Los teclados de iOS y macOS capitalizan la primera letra y aplican
          // autocorrección. La acción también normaliza, pero conviene no
          // pelearse con el teclado desde el principio.
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          className={CLASE_CAMPO}
        />
      </label>

      <label className="block text-nota font-medium uppercase tracking-[.16em] text-white/70" htmlFor="contrasena">
        Contraseña
        <input
          id="contrasena"
          name="contrasena"
          type="password"
          required
          autoComplete="current-password"
          className={CLASE_CAMPO}
        />
      </label>

      {expirado && !estado.error && (
        <p className="text-nota text-muted-foreground">
          Ese enlace ya no es válido. Entra con tu contraseña.
        </p>
      )}

      {estado.error && (
        <p className="text-nota text-destructive">{estado.error}</p>
      )}

      <Boton type="submit" disabled={enviando} className="w-full !bg-primary py-2.5 font-semibold tracking-[.08em] !text-primary-foreground transition-[filter] hover:brightness-110">
        {enviando ? "Entrando…" : "Entrar"}
      </Boton>

      <p className="text-center text-nota">
        <Link href="/recuperar" className="text-primary hover:underline">
          Olvidé mi contraseña
        </Link>
      </p>
    </form>
  );
}

export default function PaginaLogin() {
  // Task 053: fotografía de arquitectura (Higgsfield, `public/texturas/
  // acceso.webp`) con el mismo degradado que el hero de riberalta.com.mx, y el
  // logotipo del cliente. El formulario no cambió.
  return (
    <main data-mode="dark" className="fondo-acceso-pagina relative isolate flex min-h-screen overflow-hidden bg-[#0b0b0b] text-white">
      <div aria-hidden className="fondo-acceso fondo-acceso-movimiento absolute inset-0 -z-10" />

      <div className="flex w-full flex-col justify-between px-6 py-8 sm:px-12 lg:w-[46%] lg:px-16 lg:py-12">
        <Marca tamano="acceso" />

        <section className="vidrio entrada-acceso my-10 w-full max-w-sm rounded-2xl p-7 shadow-2xl">
          <h1 className="font-display text-[2rem] font-medium leading-tight">
            Bienvenido
          </h1>
          <p className="mt-1 text-nota text-white/60">
            Acceso por invitación. Si no tienes cuenta, pídesela a la dirección.
          </p>

          {/* `useSearchParams` obliga a un límite de Suspense en el prerender. */}
          <Suspense fallback={<div className="mt-6 h-52" />}>
            <Formulario />
          </Suspense>
        </section>

        <p className="text-micro text-white/45">
          Al entrar aceptas los{" "}
          <Link href="/terminos" className="text-primary hover:underline">
            términos
          </Link>{" "}
          y el{" "}
          <Link href="/aviso-de-privacidad" className="text-primary hover:underline">
            aviso de privacidad
          </Link>
          . · Desarrollo residencial AAA en CDMX
        </p>
      </div>
    </main>
  );
}
