import Link from "next/link";

export const metadata = { title: "Aviso de privacidad · Riberalta" };

/**
 * `/aviso-de-privacidad` — task 013 Fase 4.1. Pública, sin sesión (ver
 * `PUBLICAS` en `lib/supabase/middleware.ts`). Enlazada desde `/login` y
 * desde `PieDeBarra`.
 *
 * Riberalta es el responsable del tratamiento; Agentik opera la
 * infraestructura como encargado. Cubre a compradores e inversionistas
 * porque `v_unidades.cliente` y las tablas de cobranza traen nombres reales,
 * hallazgo señalado en la Sección 14 del task doc.
 *
 * Texto borrador para revisión de Alberto antes de la junta de aceptación
 * (Task 4.3) — no sustituye asesoría legal.
 */
export default function PaginaAvisoDePrivacidad() {
  return (
    <main className="mx-auto min-h-screen max-w-2xl px-6 py-12">
      <p className="text-micro font-semibold uppercase tracking-[.08em] text-primary">
        Riberalta
      </p>
      <h1 className="mt-2 text-seccion font-semibold">
        Aviso de privacidad
      </h1>
      <p className="mt-1 text-nota text-muted-foreground">
        Última actualización: 2 de septiembre de 2026.
      </p>

      <div className="mt-8 space-y-8 text-cuerpo">
        <section className="space-y-2">
          <h2 className="text-titulo font-semibold">1. Responsable del tratamiento</h2>
          <p>
            <strong className="text-foreground">Riberalta</strong> es el
            responsable del tratamiento de los datos personales que se
            capturan y consultan en esta plataforma, en los términos de la
            Ley Federal de Protección de Datos Personales en Posesión de los
            Particulares (LFPDPPP) y su Reglamento.
          </p>
          <p>
            <strong className="text-foreground">Agentik</strong> construye,
            hospeda y opera la infraestructura de la plataforma (Supabase,
            Vercel) por encargo de Riberalta. Frente a la ley, Agentik actúa
            como <strong className="text-foreground">encargado</strong>: trata
            los datos únicamente conforme a las instrucciones de Riberalta,
            para los fines descritos en este aviso, y no los usa para sus
            propios fines ni los transfiere a terceros distintos de los
            proveedores de infraestructura ya mencionados.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-titulo font-semibold">2. Datos que se tratan</h2>
          <p>
            La plataforma administra el portafolio inmobiliario de Riberalta
            y, para eso, guarda datos personales de dos grupos de personas:
          </p>
          <ul className="ml-5 list-disc space-y-1">
            <li>
              <strong className="text-foreground">Compradores</strong> de
              unidades: nombre, y los datos de sus pagos, saldos y la unidad
              que adquirieron.
            </li>
            <li>
              <strong className="text-foreground">Inversionistas</strong> de
              los proyectos: nombre y su posición financiera dentro del
              proyecto (aportaciones, retornos).
            </li>
          </ul>
          <p>
            No se capturan datos sensibles en el sentido de la LFPDPPP (salud,
            origen étnico, creencias religiosas, y similares).
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-titulo font-semibold">3. Finalidad</h2>
          <p>
            Estos datos se usan exclusivamente para operar la plataforma:
            registrar y conciliar pagos, calcular avance de cobranza y
            márgenes por proyecto, dar seguimiento a la obra, y generar los
            reportes que Riberalta comparte con sus propios clientes e
            inversionistas. No se usan con fines de mercadotecnia ajenos a
            esta operación, ni se venden ni se comparten con terceros fuera de
            los proveedores de infraestructura del punto 1.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-titulo font-semibold">4. Acceso y resguardo</h2>
          <p>
            El acceso a la plataforma es por invitación: no existe registro
            abierto. Cada persona que entra ve solo la organización y los
            proyectos que se le asignaron explícitamente, y ese acceso queda
            registrado. Los datos corren sobre infraestructura de Supabase con
            control de acceso por roles.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-titulo font-semibold">5. Derechos ARCO</h2>
          <p>
            Todo comprador o inversionista cuyos datos trate esta plataforma
            puede ejercer sus derechos de acceso, rectificación, cancelación
            y oposición (derechos ARCO) directamente ante{" "}
            <strong className="text-foreground">Riberalta</strong>, como
            responsable del tratamiento, por los medios de contacto habituales
            con la dirección de la empresa.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-titulo font-semibold">6. Cambios a este aviso</h2>
          <p>
            Si este aviso cambia de forma sustancial, se actualizará la fecha
            de arriba y se avisará a los usuarios de la plataforma por el
            mismo medio con el que reciben sus invitaciones.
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
