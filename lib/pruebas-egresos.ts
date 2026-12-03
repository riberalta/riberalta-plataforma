/**
 * Pruebas de la composición de renglones de la página de egresos.
 *
 *   node --experimental-strip-types lib/pruebas-egresos.ts
 *
 * `lib/egresos.ts` es lógica pura y **la comparten la pantalla y el route
 * handler del CSV**. Existe justamente porque ya falló: el arreglo que hizo
 * aparecer las partidas presupuestadas sin movimientos se aplicó solo a la
 * tabla, y el archivo de la contadora siguió omitiéndolas. Estas aserciones son
 * lo que impide que vuelvan a separarse.
 */
import {
  filasDeEgresos,
  hayBaseline,
  type FilaDePartida,
} from "./egresos.ts";
import type {
  PartidaContraPresupuesto,
  PartidaDeEgreso,
} from "./queries/lectura.ts";

const fallas: string[] = [];

function check(descripcion: string, obtenido: unknown, esperado: unknown) {
  if (obtenido !== esperado) {
    fallas.push(`${descripcion}\n    esperado: ${esperado}\n    obtenido: ${obtenido}`);
  }
}

function partida(parcial: Partial<PartidaDeEgreso> & { partida_id: string }): PartidaDeEgreso {
  return {
    proyecto_id: "proyecto",
    codigo: "C",
    partida: parcial.partida_id,
    naturaleza: "costo_duro",
    movimientos: 3,
    erogado: 1000,
    pct_del_total: 50,
    ...parcial,
  };
}

function presupuestada(
  parcial: Partial<PartidaContraPresupuesto> & { partida_id: string },
): PartidaContraPresupuesto {
  return {
    partida: parcial.partida_id,
    presupuestado: 5000,
    erogado: 0,
    variacion: 5000,
    pct_ejercido: 0,
    ...parcial,
  };
}

function ids(filas: readonly FilaDePartida[]): string {
  return filas.map((f) => f.partida_id).join(",");
}

// -- Sin baseline: la tabla es exactamente lo que trae la vista de egresos -----
const sinBaseline = [presupuestada({ partida_id: "A", presupuestado: 0, variacion: 0, pct_ejercido: null })];

check("sin baseline, hayBaseline es falso", hayBaseline(sinBaseline), false);
check(
  "sin baseline no se inventan renglones",
  ids(filasDeEgresos([partida({ partida_id: "A" })], sinBaseline)),
  "A",
);
check("presupuesto vacío tampoco", hayBaseline([]), false);

// -- Con baseline: las partidas solo presupuestadas SÍ salen -------------------
// Es el bug que el code review encontró dos veces: primero en la tabla, después
// en el CSV. Una partida con dinero apartado y cero ejercido no puede ser
// invisible.
const conBaseline = [
  presupuestada({ partida_id: "A" }),
  presupuestada({ partida_id: "SOLO-PRESUPUESTO" }),
];

check("con baseline, hayBaseline es verdadero", hayBaseline(conBaseline), true);

const filas = filasDeEgresos([partida({ partida_id: "A" })], conBaseline);
check("la partida sin movimientos aparece", ids(filas), "A,SOLO-PRESUPUESTO");
check("y va al final, después de las que sí tienen gastos", filas[1]?.partida_id, "SOLO-PRESUPUESTO");

const soloPresupuesto = filas[1];
check("sin movimientos, cero movimientos", soloPresupuesto?.movimientos, 0);
check("su erogado se lee de la vista, no se asume", soloPresupuesto?.erogado, 0);

// **Las dos que el code review pidió explícitamente.**
check(
  "naturaleza en null, NO en 'otro' — 'otro' acusaría de venir sin partida",
  soloPresupuesto?.naturaleza,
  null,
);
check(
  "pct_del_total en null, NO en 0 — la aplicación no produce cifras",
  soloPresupuesto?.pct_del_total,
  null,
);

// -- Una partida presupuestada que además tiene gastos no se duplica -----------
const conAmbos = filasDeEgresos(
  [partida({ partida_id: "A" }), partida({ partida_id: "B" })],
  [presupuestada({ partida_id: "A" }), presupuestada({ partida_id: "B" })],
);
check("no se duplica lo que ya venía con gastos", ids(conAmbos), "A,B");

// -- Un proyecto con presupuesto y CERO gastos ---------------------------------
// El caso que escondía la página entera: `partidas` vacío hacía caer el estado
// vacío de "todavía no hay gastos cargados" y con él desaparecía el presupuesto.
const soloPresupuestoTodo = filasDeEgresos([], conBaseline);
check(
  "un proyecto con baseline y sin un solo gasto NO se queda sin renglones",
  ids(soloPresupuestoTodo),
  "A,SOLO-PRESUPUESTO",
);

// -- Un proyecto sin nada sí está vacío ---------------------------------------
check("sin gastos y sin baseline no hay nada que pintar", filasDeEgresos([], []).length, 0);

// -- El presupuesto anulado por permisos no cuenta como baseline --------------
// `presupuestado` llega en null cuando `puede_ver_costos` lo anula. Eso es "no
// disponible para tu alcance", no un presupuesto de cero, y sobre todo no es un
// baseline que se pueda pintar.
check(
  "presupuestado en null no dispara la forma con baseline",
  hayBaseline([presupuestada({ partida_id: "A", presupuestado: null })]),
  false,
);

// -- No se muta la entrada -----------------------------------------------------
const original = [partida({ partida_id: "A" })];
filasDeEgresos(original, conBaseline);
check("filasDeEgresos no muta su entrada", original.length, 1);

if (fallas.length) {
  console.log(`\n  ${fallas.length} falla(s):\n`);
  for (const f of fallas) console.log(`  - ${f}\n`);
  process.exit(1);
}
console.log("\n  Todas las pruebas de egresos pasan.\n");
