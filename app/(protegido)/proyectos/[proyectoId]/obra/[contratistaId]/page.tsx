import Link from "next/link";
import { notFound } from "next/navigation";
import { FormularioContrato } from "@/components/obra/formulario-contrato";
import { TablaContratos } from "@/components/obra/tabla-contratos";
import { TablaPagos } from "@/components/obra/tabla-pagos";
import {
  formatoEntero,
  formatoFecha,
  formatoMoneda,
  formatoPorcentaje,
} from "@/lib/formato";
import { esUuid } from "@/lib/ids";
import { esSocioYProveedor } from "@/lib/obra";
import { puedeOperar } from "@/lib/permisos";
import { egresosPorPartida } from "@/lib/queries/lectura";
import {
  contratosDeContratista,
  pagosDeContratista,
  proveedor,
} from "@/lib/queries/obra";
import { proyectosVisibles } from "@/lib/queries/tenancy";
import { requiereSesion } from "@/lib/usuario";

/**
 * La ficha de un contratista — task 020, §9.
 *
 * Sus contratos con las condiciones pactadas, el saldo por ejercer, y **la lista
 * de pagos que lo componen**, cada uno con su hoja y su fila de origen.
 *
 * ---------------------------------------------------------------------------
 * 🚨 Todo aquí se filtra por `beneficiario_id`, jamás por nombre
 * ---------------------------------------------------------------------------
 * Es la razón de existir de la migración 025, y está medido: `Honorarios CI
 * Banco`, `Honorarios CI Banco 3122` y `Honorarios CI Banco 3123` son tres
 * terceros distintos con gastos propios, y un filtro por prefijo sumaría
 * $5,073,925.80 donde el catálogo dice $1,988,325.80 — esta pantalla
 * contradiciendo a la anterior por 2.5×.
 *
 * (El par `Jorge Arozarena Meldahl` ←→ `Jorge Manuel Arozarena Meldahl` sí son
 * la misma persona y explican el descuadre de `lectura.v_capital`, pero hoy no
 * se fusionarían por nombre: solo uno de los dos tiene gastos.)
 */
export default async function PaginaContratista({
  params,
}: {
  params: Promise<{ proyectoId: string; contratistaId: string }>;
}) {
  const { proyectoId, contratistaId } = await params;

  // `esUuid` antes de consultar: un id malformado le da a Postgres un `22P02` y
  // el error 500 resultante contradice el 404 que esta página promete.
  if (!esUuid(contratistaId)) notFound();

  const { perfil: usuario, alcance } = await requiereSesion();
  const proyectos = await proyectosVisibles(alcance);

  const proyecto = proyectos.find((p) => p.id === proyectoId);
  if (!proyecto) notFound();

  // Las cuatro de una vez. `proveedor()` decide el 404, pero se piden juntas: en
  // serie serían cuatro viajes y la ficha es la pantalla más lenta del módulo.
  const [ficha, contratos, pagos, partidas] = await Promise.all([
    proveedor(alcance, proyectoId, contratistaId),
    contratosDeContratista(alcance, proyectoId, contratistaId),
    pagosDeContratista(alcance, proyectoId, contratistaId),
    egresosPorPartida(alcance, proyectoId),
  ]);

  // 404 y no una ficha vacía. Un tercero que existe en la organización pero no
  // cobró nada en este proyecto no tiene ficha **aquí**, y decir "0 pagos" sería
  // afirmar que se le contrató y no se le pagó.
  if (!ficha) notFound();

  const ruta = `/proyectos/${proyectoId}/obra`;

  return (
    <div className="space-y-4">
      <div>
        <Link
          href={ruta}
          className="text-nota text-muted-foreground underline-offset-2 hover:underline"
        >
          ← Obra
        </Link>
        <h1 className="text-seccion font-semibold">{ficha.beneficiario}</h1>
        <p className="text-nota text-muted-foreground">
          {proyecto.nombre}
          {ficha.rfc && <> · RFC {ficha.rfc}</>}
          {/*
            🚨 El señalamiento del §14. Es la pantalla donde por fin se ve que
            este contratista también está dado de alta como socio — que es donde
            viven los terceros duplicados que descuadran `lectura.v_capital`.
            No se fusiona ni se esconde: fusionar toca capital, cobranza y gastos
            a la vez y merece su propio task.
          */}
          {esSocioYProveedor(ficha) && (
            <>
              {" "}
              ·{" "}
              <span className="text-warning">
                también está dado de alta como socio
              </span>
            </>
          )}
        </p>
      </div>

      <div className="rounded-card border bg-card p-4 shadow-[var(--shadow)]">
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-5">
          <div>
            <p className="text-micro uppercase tracking-[.08em] text-muted-foreground">
              Pagado
            </p>
            <p className="num text-seccion font-semibold">
              {formatoMoneda(ficha.pagado)}
            </p>
          </div>
          <div>
            <p className="text-micro uppercase tracking-[.08em] text-muted-foreground">
              % del proyecto
            </p>
            <p className="num text-seccion font-semibold">
              {formatoPorcentaje(ficha.pct_del_total)}
            </p>
          </div>
          <div>
            <p className="text-micro uppercase tracking-[.08em] text-muted-foreground">
              Movimientos
            </p>
            <p className="num text-seccion font-semibold">
              {formatoEntero(ficha.movimientos)}
            </p>
          </div>
          <div>
            <p className="text-micro uppercase tracking-[.08em] text-muted-foreground">
              Primer pago
            </p>
            <p className="num text-cuerpo font-semibold">
              {formatoFecha(ficha.primer_pago)}
            </p>
          </div>
          <div>
            <p className="text-micro uppercase tracking-[.08em] text-muted-foreground">
              Último pago
            </p>
            <p className="num text-cuerpo font-semibold">
              {formatoFecha(ficha.ultimo_pago)}
            </p>
          </div>
        </div>
      </div>

      <section className="space-y-2">
        <h2 className="text-cuerpo font-semibold">Contratos</h2>
        {contratos.length === 0 ? (
          <div className="rounded-card border border-dashed bg-card p-6 text-center">
            <p className="text-nota text-muted-foreground">
              Este contratista no tiene contratos capturados. Lo pagado ya se ve
              arriba; lo que falta para poder decir <strong>cuánto falta</strong>{" "}
              es el monto contratado.
            </p>
          </div>
        ) : (
          <TablaContratos contratos={contratos} hrefBase={ruta} proyectoId={proyectoId} muestraDocumento={puedeOperar(proyecto.rolProyecto, usuario.rol)} />
        )}
      </section>

      {/*
        El formulario solo para quien opera. No es la frontera —esa la aplica
        `insertarEn()` por dentro, y lanza si el rol no escribe— sino cortesía:
        ofrecer un botón que va a fallar es peor que no ofrecerlo.
      */}
      {puedeOperar(proyecto.rolProyecto, usuario.rol) && (
        <section className="space-y-2">
          <h2 className="text-cuerpo font-semibold">Capturar un contrato</h2>
          <div className="rounded-card border bg-card p-4 shadow-[var(--shadow)]">
            <FormularioContrato
              proyectoId={proyectoId}
              terceroId={contratistaId}
              contratista={ficha.beneficiario ?? ""}
              partidas={partidas}
            />
          </div>
        </section>
      )}

      <section className="space-y-2">
        <h2 className="text-cuerpo font-semibold">Pagos</h2>
        <TablaPagos pagos={pagos} totalPagado={ficha.pagado} />
      </section>
    </div>
  );
}
