import { notFound } from "next/navigation";
import { BLOQUE_FIJO } from "@/lib/asistente/agente";
import { ChatAsistente } from "@/components/asistente/chat-asistente";
import { InstruccionesDelAsistente } from "@/components/asistente/instrucciones-del-asistente";
import { VinculacionTelegram } from "@/components/asistente/vinculacion-telegram";
import { puedeAdministrar } from "@/lib/permisos";
import { instruccionesVigentes } from "@/lib/queries/asistente-instrucciones";
import { vinculacionDeUsuario } from "@/lib/queries/telegram";
import { proyectosVisibles } from "@/lib/queries/tenancy";
import { requiereSesion } from "@/lib/usuario";

/**
 * El asistente del proyecto, superficie completa — task 024, Fase 2
 * (carta §03.6). La segunda superficie, embebida, vive al fondo del
 * resumen (`components/proyectos/resumen-proyecto.tsx`).
 *
 * La página no consulta datos financieros: el chat los pide por la ruta
 * `/api/asistente`, que resuelve sesión y `Alcance` por su cuenta. Aquí solo
 * se confirma que el proyecto existe para este usuario — misma tercera capa
 * que el resto de las pantallas del proyecto: 404, no "no tienes permiso".
 *
 * Debajo del chat, el bloque de vinculación con Telegram — task 037 Fase 2:
 * el mismo asistente, con Telegram como transporte adicional. Al fondo, el
 * bloque de transparencia del task 038 Fase 3: cualquiera con sesión puede
 * leer el `BLOQUE_FIJO` (agente.ts) y las instrucciones vigentes de la
 * organización; solo `owner`/`admin` ven el enlace a la pantalla de edición.
 */
export default async function PaginaAsistente({
  params,
}: {
  params: Promise<{ proyectoId: string }>;
}) {
  const { proyectoId } = await params;
  const { alcance } = await requiereSesion();
  const proyectos = await proyectosVisibles(alcance);

  const proyecto = proyectos.find((p) => p.id === proyectoId);
  if (!proyecto) notFound();

  // `canonico.telegram_vinculaciones` no es `TablaAcotable` (task 037): se
  // consulta directo con el `usuarioId` del alcance, mismo trato que
  // `canonico.usuarios`. Se pasa como prop al cliente en vez de que
  // `VinculacionTelegram` la vuelva a pedir — evita una consulta redundante,
  // igual que `proyecto` ya resuelto arriba.
  const vinculacion = await vinculacionDeUsuario(alcance.usuarioId);

  // `canonico.asistente_instrucciones` tampoco es `TablaAcotable` (task
  // 038, misma nota que `telegram_vinculaciones` arriba): se consulta
  // directo con el `organizacionId` del alcance.
  const instrucciones = await instruccionesVigentes(alcance.organizacionId);
  const puedeEditar = puedeAdministrar(alcance.rolOrganizacion);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-seccion font-semibold">Asistente</h1>
        <p className="text-nota text-muted-foreground">
          {proyecto.nombre} · pregunta en lenguaje natural; cada cifra sale de
          una consulta a la base, no la calcula el modelo.
        </p>
      </div>

      <ChatAsistente
        proyectoId={proyecto.id}
        nombreProyecto={proyecto.nombre}
        variante="completo"
      />

      <VinculacionTelegram proyectoId={proyecto.id} vinculacionInicial={vinculacion} />

      <InstruccionesDelAsistente
        bloqueFijo={BLOQUE_FIJO}
        instruccionesOrganizacion={instrucciones}
        puedeEditar={puedeEditar}
      />
    </div>
  );
}
