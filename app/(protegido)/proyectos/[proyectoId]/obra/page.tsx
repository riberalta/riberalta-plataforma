import { notFound } from "next/navigation";
import { AvancePorConcepto } from "@/components/obra/avance-por-concepto";
import { BandaObra } from "@/components/obra/banda-obra";
import { CurvaS } from "@/components/obra/curva-s";
import { SinContratos } from "@/components/obra/sin-contratos";
import { SinObra } from "@/components/obra/sin-obra";
import { TablaAvance } from "@/components/obra/tabla-avance";
import { TablaContratistas } from "@/components/obra/tabla-contratistas";
import { TablaContratos } from "@/components/obra/tabla-contratos";
import { catalogoDeObra, ultimoAvancePorConcepto } from "@/lib/obra";
import { puedeOperar } from "@/lib/permisos";
import {
  avanceDeObra,
  contratosDelProyecto,
  proveedoresDelProyecto,
  resumenDeContratos,
} from "@/lib/queries/obra";
import { proyectosVisibles } from "@/lib/queries/tenancy";
import { requiereSesion } from "@/lib/usuario";

/**
 * Obra: a quién se le ha pagado, cuánto se contrató, y cuánto falta.
 *
 * Server component de punta a punta. **La página no calcula nada:** el pagado
 * por contratista, la reconciliación completa, el saldo de cada contrato y el
 * porcentaje ejercido salen de `lectura.v_proveedores` y
 * `lectura.v_contratos_obra`.
 *
 * ---------------------------------------------------------------------------
 * Es la primera pantalla del producto que habla de COMPROMISOS
 * ---------------------------------------------------------------------------
 * Todo lo que existe hoy mira hacia atrás: cuánto se gastó, cuánto se cobró. Un
 * contrato es una promesa futura, y con él la plataforma empieza a poder decir
 * *"falta"* y no solo *"llevas"*.
 *
 * ---------------------------------------------------------------------------
 * ⚠️ El catálogo es GENERAL, no está filtrado a la partida Obra
 * ---------------------------------------------------------------------------
 * El §6 del task 020 decía *"la pantalla de Obra lo muestra filtrado a la
 * partida Obra"*, y **esa línea no se pudo ejecutar como estaba escrita**:
 * `v_proveedores` agrupa por proyecto y tercero, no por partida, así que no hay
 * columna por la que filtrar. Agregarla partiría a un contratista en un renglón
 * por partida y cambiaría el significado del pie de reconciliación.
 *
 * Se resolvió a favor del catálogo general, y las otras dos decisiones del
 * mismo task lo respaldan: la Decisión 2 puso el catálogo en Obra **para no
 * tener una sección "Proveedores" aparte** —o sea, para que los 107 se vean
 * aquí—, y el §14 exige un pie que reconcilie contra los $254,076,484.16 del
 * proyecto entero, que es imposible sobre un subconjunto de una partida.
 */
export default async function PaginaObra({
  params,
}: {
  params: Promise<{ proyectoId: string }>;
}) {
  const { proyectoId } = await params;
  const { perfil: usuario, alcance } = await requiereSesion();
  const proyectos = await proyectosVisibles(alcance);

  // Segunda de las tres capas: el menú solo lista lo que el usuario alcanza,
  // esto corta a quien pegue la URL, y la frontera de `lib/db/alcance.ts` corta
  // los datos. **404 y no "no tienes permiso"**: un 403 confirmaría que el
  // proyecto existe.
  const proyecto = proyectos.find((p) => p.id === proyectoId);
  if (!proyecto) notFound();

  // Las tres de una vez. `resumenDeContratos` va aparte de `contratosDelProyecto`
  // aunque parezca redundante: la banda necesita `sum(contratado)` y sumarlo
  // sobre las filas traídas sería la aplicación computando una métrica, que es
  // lo que la regla 2 prohíbe.
  const [renglones, contratos, resumen, cortesDeAvance] = await Promise.all([
    proveedoresDelProyecto(alcance, proyectoId),
    contratosDelProyecto(alcance, proyectoId),
    resumenDeContratos(alcance, proyectoId),
    avanceDeObra(alcance, proyectoId),
  ]);
  const avancePorConcepto = ultimoAvancePorConcepto(cortesDeAvance);

  const { proveedores, reconciliacion } = catalogoDeObra(renglones);
  const ruta = `/proyectos/${proyectoId}/obra`;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-seccion font-semibold">Obra</h1>
        <p className="text-nota text-muted-foreground">
          {proyecto.nombre} · a quién se le ha pagado, contra qué se contrató, y
          cuánto falta por ejercer.
        </p>
      </div>

      {/*
        🚨 La condición mira las DOS cosas: que no haya gastos **y** que no haya
        contratos.

        Dos errores distintos se evitan aquí, y los dos son el mismo error que el
        code review ya levantó una vez en Egresos —donde la condición miraba
        `partidas` en vez de `filas` y escondía el presupuesto entero—:

        1. `proveedores.length` no sirve: un proyecto cuyos gastos TODOS
           carecieran de beneficiario tiene cero proveedores y aun así $X de
           egresos que el pie debe declarar.
        2. `reconciliacion === null` **tampoco basta por sí solo**, y es lo que
           esta página tenía hasta el code review del 13-ago: un proyecto donde
           ya se capturaron contratos pero todavía no se carga el Excel de
           gastos habría dicho "todavía no hay gastos cargados" y **escondido
           los contratos**. Justo el caso que este task existe para hacer
           posible: el contrato es un compromiso que se registra ANTES de que
           empiece a ejercerse.
      */}
      {reconciliacion === null && contratos.length === 0 ? (
        <SinObra
          proyectoId={proyectoId}
          puedeCargar={puedeOperar(proyecto.rolProyecto, usuario.rol)}
        />
      ) : (
        <>
          <BandaObra
            contratistas={proveedores.length}
            atribuido={reconciliacion?.atribuido ?? null}
            contratos={resumen.contratos}
            contratado={resumen.contratado}
          />

          <section className="space-y-2">
            <h2 className="text-cuerpo font-semibold">Contratistas</h2>
            {reconciliacion === null ? (
              /*
                Hay contratos pero todavía no hay gastos. El catálogo se arma
                sobre los pagos, así que aquí no hay nada que listar — y decirlo
                es distinto de esconder la sección: sin esta frase, la pantalla
                mostraría contratos con "pagado $0.00" y nadie sabría si es que
                no se ha pagado o que no se ha cargado el archivo.
              */
              <div className="rounded-card border border-dashed bg-card p-6 text-center">
                <p className="text-nota text-muted-foreground">
                  Todavía no hay gastos cargados, así que no hay pagos que
                  atribuir. Los contratos de abajo ya están registrados: en
                  cuanto entre el archivo, el saldo de cada uno se calcula solo.
                </p>
              </div>
            ) : (
              <TablaContratistas
                proveedores={proveedores}
                reconciliacion={reconciliacion}
                movimientosSinBeneficiario={
                  reconciliacion.movimientos_sin_beneficiario
                }
                hrefBase={ruta}
              />
            )}
          </section>

          <section className="space-y-2">
            <h2 className="text-cuerpo font-semibold">Contratos</h2>
            {contratos.length === 0 ? (
              <SinContratos />
            ) : (
              <TablaContratos contratos={contratos} hrefBase={ruta} proyectoId={proyectoId} muestraDocumento={puedeOperar(proyecto.rolProyecto, usuario.rol)} />
            )}
          </section>

          {/*
            🚨 3-sep-2026: `canonico.avance_obra` dejó de estar siempre vacía
            (task 013, San Jerónimo) — el hueco declarado de abajo sigue
            siendo la verdad para cualquier proyecto que todavía no tenga
            estimaciones de obra (Ahuehuetes, hoy), pero ya no es la única
            posibilidad. La condición mira el dato, no asume que no existe.
          */}
          <section className="space-y-2">
            <h2 className="text-cuerpo font-semibold">Avance físico</h2>
            {avancePorConcepto.size === 0 ? (
              <div className="rounded-card border border-dashed bg-card p-6 text-center">
                <p className="text-nota text-muted-foreground">
                  Todavía no hay avance de obra registrado. Depende de un
                  insumo distinto al consolidado —las estimaciones de obra— y
                  no de este módulo.
                </p>
              </div>
            ) : (
              /*
                Task 027, Fase 2: la forma arriba, la cifra exacta abajo. Las
                dos gráficas pintan las mismas filas de `avance_obra` que la
                tabla — barras sobre el último corte por concepto, curva-S
                sobre todos los cortes — sin calcular nada nuevo; por eso la
                tabla se queda: es donde la cifra se copia y se audita.
              */
              <>
                <AvancePorConcepto avancePorConcepto={avancePorConcepto} />
                <CurvaS cortes={cortesDeAvance} />
                <TablaAvance avancePorConcepto={avancePorConcepto} />
              </>
            )}
          </section>

          <a
            href={`${ruta}/exportar`}
            className="inline-flex min-h-9 items-center rounded-[6px] border border-primary/35 bg-primary/10 px-3 text-dato font-medium text-primary transition-colors hover:bg-primary/18"
          >
            Exportar CSV
          </a>
        </>
      )}
    </div>
  );
}
