import "server-only";

import { and, eq } from "drizzle-orm";

import { alcanceDeUsuarioId, insertarEn, seleccionarEn } from "./db/alcance.ts";
import { db } from "./db/index.ts";
import {
  inversionistasInCanonico,
  organizacionesInCanonico,
  proyectosInCanonico,
  tercerosInCanonico,
  usuariosInCanonico,
} from "./db/schema.ts";

/**
 * Siembra el cap table de San Jerónimo — task 032, Fase 2, 5-sep-2026.
 *
 *   npm run capital:sembrar-san-jeronimo
 *
 * ---------------------------------------------------------------------------
 * POR QUÉ ES SINTÉTICO, Y CON QUÉ PERMISO
 * ---------------------------------------------------------------------------
 * `canonico.inversionistas` y `canonico.movimientos_capital` no tienen ni una
 * fila para San Jerónimo (verificado el 5-sep-2026 contra producción). El
 * Modelo Financiero AI es un modelo financiero, no un cap table: no trae
 * roster de socios, montos por socio ni fechas de aportación. Mismo permiso
 * explícito y mismo tratamiento que el resto de los sembradores de este
 * proyecto (`lib/sembrar-inventario-san-jeronimo.ts`,
 * `lib/sembrar-datos-complementarios-san-jeronimo.ts`): los ocho nombres, los
 * montos por socio y las participaciones de abajo son **inventados por
 * nosotros**, documentado así y no presentado como dato del cliente.
 *
 * ---------------------------------------------------------------------------
 * La cifra que SÍ es real: el ancla del capital comprometido total
 * ---------------------------------------------------------------------------
 * El modelo trae `Setup!D128` (`LTC` = 0) — el proyecto está modelado con
 * financiamiento 100% capital, cero deuda (`LTV` en 0.7 es solo un techo
 * regulatorio que nunca se usa porque `LTC` ya es cero). Eso da la única
 * cifra que hace falta: **el capital comprometido total tiene que cubrir el
 * costo total del desarrollo**, sin margen — no hay banco de respaldo.
 *
 * Ese costo total es `Inputs Live!D111` ("Total Development Budget") de
 * `Modelo Financiero Riberalta.xlsx` (la plantilla real de Manuel, la misma
 * que usa `lib/sembrar-proforma.ts`), leído y sumado a mano el 5-sep-2026:
 *
 *   Costo Terreno Real (Live, Setup!D76)      $150,000,000.00
 *   Costo de Fusión                              $1,500,000.00
 *   Escrituración / Impuestos                    $9,930,000.00
 *   Gastos del Fideicomiso                      $16,143,000.00
 *   Gastos Generales del Terreno                   $750,000.00
 *   Costo Directo de Construcción              $463,463,457.79
 *   Dirección y Gestión de Obra                 $13,903,903.73
 *   Licencias y Servicios                       $33,070,455.00
 *   Comisiones de venta                         $37,879,758.00
 *   Publicidad                                  $10,822,788.00
 *   Proyecto Ejecutivo                          $21,645,576.00
 *   Imprevistos                                 $37,879,758.00
 *   Gastos de Administración                    $37,879,758.00
 *   Gastos Legales y Notariales                 $10,000,000.00
 *   ─────────────────────────────────────────────────────────
 *   Total (= Inputs Live!D111)                 $844,868,454.52
 *
 * 🚨 A propósito NO se usa el total ya sembrado en
 * `canonico.proforma_parametrico.development_budget` ($780,800,780.17) — ese
 * número sale de la columna "Proforma" (`Setup!C76` = $100,000,000 de
 * terreno) del mismo archivo, no de la columna "Live" que el task 032 §2 pide
 * ancla explícitamente (`Setup!B76`, Live: $150,000,000). Son dos fotos
 * distintas del mismo modelo — la Proforma es el plan original, la Live es el
 * seguimiento real — y mezclar una columna de cada una habría dado un ancla
 * que no cuadra con ninguna de las dos.
 *
 * ---------------------------------------------------------------------------
 * El roster — inventado, sin relación con el de Ahuehuetes
 * ---------------------------------------------------------------------------
 * Ocho socios nuevos (dos entidades + seis personas), sin ligar con ningún
 * tercero de Ahuehuetes — dos proyectos, dos cap tables independientes, task
 * 032 §2. El `hurdle_anual_pct` (11%) reutiliza el mismo valor que ya usa
 * Ahuehuetes en los nueve renglones de su cap table: no hay un hurdle propio
 * de San Jerónimo del que partir, y es un supuesto razonable, no un hecho —
 * mismo criterio que el anticipo/retención de
 * `sembrar-datos-complementarios-san-jeronimo.ts`. `fecha_compromiso` ancla
 * en `Setup!D20` ("Fecha Inicio del Modelo", Live: 1-oct-2026), el mismo mes 1
 * relativo que usan los demás sembradores de este proyecto.
 *
 * Los montos están calculados para sumar EXACTO el ancla de arriba —
 * verificado abajo con una suma en centavos antes de escribir una sola fila.
 *
 * ---------------------------------------------------------------------------
 * Lo que a propósito NO siembra: `movimientos_capital`
 * ---------------------------------------------------------------------------
 * El task 032 §2 solo pide el roster y el capital COMPROMETIDO — no un
 * calendario de llamadas de capital. Inventar cuándo y cuánto aportó cada
 * socio sería una capa de dato sintético que nadie pidió, encima de la que ya
 * se pidió. `lectura.v_capital` va a mostrar `aportado`/`distribuido` en $0.00
 * y MOIC en "—" para los ocho, que es una afirmación correcta ("no hay
 * movimientos capturados todavía"), no una omisión.
 *
 * ---------------------------------------------------------------------------
 * Idempotente
 * ---------------------------------------------------------------------------
 * Si ya hay inversionistas para este proyecto, no se toca — mismo patrón que
 * el resto de los sembradores de San Jerónimo.
 */

/** `Inputs Live!D111` de "Modelo Financiero Riberalta.xlsx" — ver el encabezado. */
const CAPITAL_COMPROMETIDO_TOTAL = 844_868_454.52;

/** 1-oct-2026 — `Setup!D20`, mes 1 relativo del modelo Live. */
const FECHA_COMPROMISO = "2026-10-01";

/** Mismo hurdle que ya usan los nueve socios de Ahuehuetes — supuesto, no dato propio. */
const HURDLE_ANUAL_PCT = "0.110000";

type Socio = {
  readonly nombre: string;
  readonly participacionPct: number;
};

/** Participaciones inventadas — suman exactamente 1.00 (verificado abajo). */
const ROSTER: readonly Socio[] = [
  { nombre: "Riberalta Desarrollos SJ", participacionPct: 0.35 },
  { nombre: "Fondo Inmobiliario Altair", participacionPct: 0.25 },
  { nombre: "Mauricio Elizondo Vega", participacionPct: 0.1 },
  { nombre: "Renata Suarez Bracamontes", participacionPct: 0.08 },
  { nombre: "Pablo Iker Villalba Nuño", participacionPct: 0.07 },
  { nombre: "Cecilia Montemayor Riestra", participacionPct: 0.06 },
  { nombre: "Diego Fernando Casillas Uribe", participacionPct: 0.05 },
  { nombre: "Alina Gomez Treviño", participacionPct: 0.04 },
];

function comoMoneda(numero: number): string {
  return numero.toFixed(2);
}

/**
 * `capital_comprometido` por socio, en centavos exactos, con el último
 * renglón absorbiendo el residuo de redondeo — así la suma da EXACTO
 * `CAPITAL_COMPROMETIDO_TOTAL`, no una aproximación por acumulación de
 * centavos. Mismo problema y misma solución que `sumarDecimales()` en
 * `lib/ingesta/dinero.ts`, hecho a mano aquí porque son ocho renglones fijos,
 * no una lista dinámica.
 */
function comprometidoPorSocio(): ReadonlyMap<string, number> {
  const totalCentavos = Math.round(CAPITAL_COMPROMETIDO_TOTAL * 100);
  let acumuladoCentavos = 0;
  const porSocio = new Map<string, number>();

  ROSTER.forEach((socio, indice) => {
    const esUltimo = indice === ROSTER.length - 1;
    const centavos = esUltimo
      ? totalCentavos - acumuladoCentavos
      : Math.round(CAPITAL_COMPROMETIDO_TOTAL * socio.participacionPct * 100);
    acumuladoCentavos += centavos;
    porSocio.set(socio.nombre, centavos / 100);
  });

  return porSocio;
}

async function main(): Promise<void> {
  const proyectoSlug = process.argv[2] ?? "san_jeronimo";
  const orgSlug = process.argv[3] ?? "riberalta";

  const sumaParticipaciones = ROSTER.reduce((suma, s) => suma + s.participacionPct, 0);
  if (Math.abs(sumaParticipaciones - 1) > 1e-9) {
    throw new Error(
      `Las participaciones del roster suman ${sumaParticipaciones}, no 1.00 — corrige ROSTER antes de sembrar.`,
    );
  }

  const [org] = await db
    .select({ id: organizacionesInCanonico.id })
    .from(organizacionesInCanonico)
    .where(eq(organizacionesInCanonico.slug, orgSlug))
    .limit(1);
  if (!org) throw new Error(`No existe ninguna organización con slug "${orgSlug}".`);

  const [proyecto] = await db
    .select({ id: proyectosInCanonico.id })
    .from(proyectosInCanonico)
    .where(
      and(
        eq(proyectosInCanonico.organizacionId, org.id),
        eq(proyectosInCanonico.slug, proyectoSlug),
      ),
    )
    .limit(1);
  if (!proyecto) throw new Error(`No existe ningún proyecto "${proyectoSlug}" en "${orgSlug}".`);

  const [operador] = await db
    .select({ id: usuariosInCanonico.id, email: usuariosInCanonico.email })
    .from(usuariosInCanonico)
    .where(and(eq(usuariosInCanonico.organizacionId, org.id), eq(usuariosInCanonico.activo, true)))
    .limit(1);
  if (!operador) throw new Error(`No hay ningún usuario activo en "${orgSlug}".`);

  const alcance = await alcanceDeUsuarioId(operador.id);
  if (!alcance || !alcance.proyectoIds.includes(proyecto.id)) {
    throw new Error(`${operador.email} no alcanza el proyecto "${proyectoSlug}".`);
  }

  const yaExiste = await seleccionarEn(
    alcance,
    inversionistasInCanonico,
    eq(inversionistasInCanonico.proyectoId, proyecto.id),
  );
  if (yaExiste.length > 0) {
    console.log(
      `Capital: ya hay ${yaExiste.length} inversionista(s) para "${proyectoSlug}" — no se toca.`,
    );
    return;
  }

  const comprometido = comprometidoPorSocio();
  const nota =
    "Roster sintético con permiso explícito (task 032, 5-sep-2026) — nombres, montos y " +
    "participaciones inventados, sin dato del cliente del que partir. capital_comprometido " +
    "ancla en el Development Budget Live del modelo financiero (Inputs Live!D111 de " +
    "\"Modelo Financiero Riberalta.xlsx\" = $844,868,454.52, LTC = 0% ⇒ 100% financiado con " +
    "capital de socios). Ver lib/sembrar-capital-san-jeronimo.ts.";

  let sumaEscrita = 0;
  for (const socio of ROSTER) {
    const monto = comprometido.get(socio.nombre)!;
    sumaEscrita += monto;

    // `terceros` no tiene `proyecto_id` — es catálogo de la organización, no
    // de un proyecto — así que no es `TablaAcotable` y se escribe con el
    // cliente crudo, mismo motivo documentado en `sembrar-perfil-mapeo.ts` y
    // en la excepción de `eslint.config.mjs` para este archivo.
    const [tercero] = await db
      .insert(tercerosInCanonico)
      .values({ organizacionId: org.id, nombre: socio.nombre, esSocio: true })
      .onConflictDoNothing({
        target: [tercerosInCanonico.organizacionId, tercerosInCanonico.nombreNorm],
      })
      .returning({ id: tercerosInCanonico.id });

    const terceroId =
      tercero?.id ??
      (
        await db
          .select({ id: tercerosInCanonico.id })
          .from(tercerosInCanonico)
          .where(
            and(
              eq(tercerosInCanonico.organizacionId, org.id),
              eq(tercerosInCanonico.nombre, socio.nombre),
            ),
          )
          .limit(1)
      )[0]?.id;
    if (!terceroId) {
      throw new Error(`No se pudo crear ni encontrar el tercero "${socio.nombre}".`);
    }

    await insertarEn(alcance, inversionistasInCanonico, proyecto.id, {
      terceroId,
      capitalComprometido: comoMoneda(monto),
      participacionPct: socio.participacionPct.toFixed(6),
      hurdleAnualPct: HURDLE_ANUAL_PCT,
      fechaCompromiso: FECHA_COMPROMISO,
      nota,
    });

    console.log(`  ${socio.nombre.padEnd(30)} ${comoMoneda(monto).padStart(16)}`);
  }

  console.log(
    `Capital: ${ROSTER.length} inversionistas sembrados para "${proyectoSlug}". ` +
      `Suma comprometida: ${comoMoneda(sumaEscrita)} (ancla: ${comoMoneda(CAPITAL_COMPROMETIDO_TOTAL)}).`,
  );
}

main()
  .then(() => process.exit(0))
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
