import Link from "next/link";

export const metadata = { title: "Términos · Riberalta" };

/**
 * `/terminos` — task 013 Fase 4.2. Pública, sin sesión (ver `PUBLICAS` en
 * `lib/supabase/middleware.ts`). Enlazada desde `/login` y desde
 * `PieDeBarra`.
 *
 * Alineado a la carta de alcances §09 — cada sección de abajo cita el renglón de la carta del
 * que sale, sin inventar condiciones nuevas que la carta firmada no
 * respalde.
 *
 * Texto borrador para revisión de Alberto antes de la junta de aceptación
 * (Task 4.3) — no sustituye asesoría legal.
 */
export default function PaginaTerminos() {
  return (
    <main className="mx-auto min-h-screen max-w-2xl px-6 py-12">
      <p className="text-micro font-semibold uppercase tracking-[.08em] text-primary">
        Riberalta
      </p>
      <h1 className="mt-2 text-seccion font-semibold">Términos de uso</h1>
      <p className="mt-1 text-nota text-muted-foreground">
        Última actualización: 2 de septiembre de 2026.
      </p>

      <div className="mt-8 space-y-8 text-cuerpo">
        <section className="space-y-2">
          <h2 className="text-titulo font-semibold">1. Acceso</h2>
          <p>
            Esta plataforma no tiene registro abierto: el acceso es solo por
            invitación de la dirección de Riberalta. Cada cuenta es personal
            e intransferible; quien la recibe es responsable de mantener su
            contraseña confidencial y de las acciones que se hagan con su
            sesión.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-titulo font-semibold">
            2. Propiedad y portabilidad de los datos
          </h2>
          <p>
            La información que Riberalta captura y opera en la plataforma es
            propiedad de Riberalta, es confidencial, y Riberalta puede
            exportarla en cualquier momento.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-titulo font-semibold">3. Operación del sistema</h2>
          <p>
            Agentik construye, hospeda y opera la infraestructura de la
            plataforma (Supabase, Vercel, GitHub) y da el mantenimiento
            continuo. Riberalta provee la cuenta de API de Anthropic que usa
            la capa de inteligencia. La infraestructura fija la absorbe
            Agentik; el consumo de IA corre a costo directo de Riberalta.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-titulo font-semibold">
            4. Propiedad intelectual y licencia de uso
          </h2>
          <p>
            El software (código, arquitectura, modelo canónico y motor de
            ingesta) es propiedad de Agentik. Riberalta recibe una licencia de
            uso no exclusiva sobre su propia instancia, y conserva en todo
            momento la propiedad de sus datos. Agentik puede reutilizar la
            tecnología con otros clientes — nunca los datos de Riberalta.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-titulo font-semibold">5. Límite de responsabilidad</h2>
          <p>
            La responsabilidad de Agentik derivada de este proyecto se limita
            al monto efectivamente pagado por la fase contratada. Las
            decisiones de negocio que Riberalta o sus usuarios tomen con la
            información que la plataforma presenta son responsabilidad de
            quien las toma.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-titulo font-semibold">
            6. Si el proyecto se interrumpe
          </h2>
          <p>
            Si por cualquier causa el trabajo se detuviera antes de la
            entrega, se liquida el trabajo efectivamente realizado a la
            fecha, Riberalta conserva y exporta sus datos, y Agentik conserva
            su software.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-titulo font-semibold">7. Cambios a estos términos</h2>
          <p>
            Todo lo que se salga del alcance contratado se documenta y cotiza
            como anexo antes de ejecutarse — no se cambia el alcance de la
            plataforma sobre la marcha. Si estos términos cambian de forma
            sustancial, se actualizará la fecha de arriba y se avisará a los
            usuarios de la plataforma.
          </p>
        </section>
      </div>

      <p className="mt-10 text-nota">
        <Link href="/login" className="text-primary hover:underline">
          Volver a entrar
        </Link>
      </p>
    </main>
  );
}
