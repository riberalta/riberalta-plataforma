import { eq, sql } from "drizzle-orm";
import { db } from "./db/index.ts";
import { alcanceDeUsuarioId } from "./db/alcance.ts";
import { hayBaseline } from "./egresos.ts";
import {
  conVentaRegistrada,
  esSobrepago,
  hayPlanDePagos,
  reconciliar,
} from "./cobranza.ts";
import {
  leerFiltros,
  saltoDePagina,
  totalPaginas,
} from "./trazabilidad.ts";
import { proyectosInCanonico, usuariosInCanonico } from "./db/schema.ts";
import {
  cobranzaMensual,
  cobranzaPorUnidad,
  egresosPorPartida,
  inventarioDelProyecto,
  pylDelProyecto,
  paginaDelGasto,
  realVsPresupuesto,
  resumenDeTrazabilidad,
  totalMovimientos,
  trazabilidadDeGastos,
  unidadesDelProyecto,
  valorDelProyecto,
} from "./queries/lectura.ts";

/**
 * Comparación de transportes — task 019, Fases 1 y 3.
 *
 *   npm run pruebas:transporte
 *
 * ---------------------------------------------------------------------------
 * QUÉ PRUEBA, Y POR QUÉ ASÍ
 * ---------------------------------------------------------------------------
 * El task 019 promete que **ninguna cifra de ninguna pantalla cambia**: es una
 * migración de transporte, no de datos. Esto lo verifica contra **producción**
 * comparando fuentes que fallan de maneras distintas:
 *
 *   A. **Las cifras de control** del §6 del task, que son la verdad contractual
 *      y salen del modelo del cliente, no de nuestra base.
 *   B. **SQL crudo** sobre la vista, por la misma conexión pero sin pasar por el
 *      constructor de consultas ni por el mapeo de Drizzle. Si el `select` que
 *      arma Drizzle pide otra cosa, o si el mapeo se equivoca de columna, aquí
 *      se ve.
 *   C. **Las funciones portadas**, de punta a punta: `Alcance` real resuelto
 *      contra la base, `seleccionarDe()` con su frontera, y los convertidores.
 *
 * Que B y C coincidan descarta el ORM. Que las dos coincidan con A descarta que
 * nos hayamos equivocado los tres de la misma forma.
 *
 * ---------------------------------------------------------------------------
 * 🚨 LO QUE **NO** PRUEBA
 * ---------------------------------------------------------------------------
 * **Aislamiento.** Corre con el único usuario de producción, que es `owner` y
 * alcanza todo. Que un `usuario` no vea los proyectos ajenos es
 * `lib/pruebas-alcance.ts`, en desechable y con cuatro usuarios. Esta prueba
 * responde "¿el transporte miente?", no "¿la frontera aísla?".
 *
 * 🛑 **Solo lee.** No escribe, no crea usuarios y no toca `prueba_rls.sql`, que
 * nunca se corre contra producción.
 */

/** Ahuehuetes al 10-ago-2026 — §6 del task 019. */
const CONTROL = {
  proyecto: "Ahuehuetes",
  // Inventario
  unidades_venta: 30,
  unidades_fisicas: 32,
  disponibles: 4,
  apartadas: 0,
  aportadas: 0,
  vendidas: 26,
  pct_vendido: 86.67,
  m2_totales: 4068.3551,
  precio_m2_ponderado: 75971.36,
  // Valor y P&L
  valor_total: 309078486.12,
  egresos_totales: 254076484.16,
  utilidad_neta: 55002001.96,
  margen_pct: 17.7955,
  // Egresos
  partidas: 11,
  movimientos: 455,
  /** La partida del guion de la demo. Se nombra AQUÍ y solo aquí. */
  partida_del_guion: "Marketing y Comercialización",
  // Unidades — la mayor de las 5 con sobrepago. Negativo porque `por_cobrar`
  // menor que cero ES el sobrepago.
  sobrepago_mayor: -7249469.0,
  // Cobranza — task 006. `recibido_total` es MAYOR que `cobrado_aplicado`: la
  // diferencia es el pago del 21-feb-2024 que no está aplicado a ninguna unidad.
  recibido_total: 228393628.03,
  cobrado_aplicado: 227393628.03,
  sin_aplicar: 1000000.0,
  pagos: 284,
} as const;

let fallas = 0;

function comparar(
  campo: string,
  esperado: number | null,
  obtenido: number | null,
  tolerancia = 0,
): void {
  const igual =
    esperado === null || obtenido === null
      ? esperado === obtenido
      : Math.abs(esperado - obtenido) <= tolerancia;

  if (igual) {
    console.log(`  ✓ ${campo.padEnd(24)} ${obtenido}`);
    return;
  }

  fallas += 1;
  console.log(
    `  ✗ ${campo.padEnd(24)} esperado ${esperado}, obtenido ${obtenido}`,
  );
}

function afirmar(descripcion: string, condicion: boolean): void {
  if (condicion) {
    console.log(`  ✓ ${descripcion}`);
    return;
  }
  fallas += 1;
  console.log(`  ✗ ${descripcion}`);
}

async function main(): Promise<void> {
  console.log("\nTransporte: Drizzle vs. SQL crudo vs. cifras de control\n");

  // El único usuario de producción. Se busca por rol y no por id fijo para no
  // versionar un uuid que además es un dato de persona.
  const [usuario] = await db
    .select({ id: usuariosInCanonico.id })
    .from(usuariosInCanonico)
    .where(eq(usuariosInCanonico.rol, "owner"))
    .limit(1);

  if (!usuario) throw new Error("No hay usuario owner en la base.");

  const alcance = await alcanceDeUsuarioId(usuario.id);
  if (!alcance) throw new Error("El owner no resolvió alcance.");

  console.log(
    `  alcance: ${alcance.proyectoIds.length} proyecto(s), rol ${alcance.rolOrganizacion}\n`,
  );

  const [proyecto] = await db
    .select({ id: proyectosInCanonico.id })
    .from(proyectosInCanonico)
    .where(eq(proyectosInCanonico.nombre, CONTROL.proyecto))
    .limit(1);

  if (!proyecto) throw new Error(`No existe el proyecto ${CONTROL.proyecto}.`);
  const id = proyecto.id;

  // -------------------------------------------------------------------------
  // B — SQL crudo, sin constructor de consultas ni mapeo
  // -------------------------------------------------------------------------
  const crudo = await db.execute<Record<string, unknown>>(sql`
    select unidades_venta, unidades_fisicas, disponibles, apartadas, aportadas, vendidas,
           pct_vendido, m2_totales, precio_m2_ponderado
      from lectura.v_inventario
     where proyecto_id = ${id}
  `);

  const filaCruda = crudo[0];
  if (!filaCruda) throw new Error("v_inventario no devolvió fila por SQL crudo.");

  const inventario = await inventarioDelProyecto(alcance, id);
  if (!inventario) throw new Error("inventarioDelProyecto devolvió null.");

  console.log("  1. Drizzle vs. SQL crudo — mismo transporte, distinto camino");
  for (const campo of [
    "unidades_venta",
    "unidades_fisicas",
    "disponibles",
    "apartadas",
    "aportadas",
    "vendidas",
    "pct_vendido",
    "m2_totales",
    "precio_m2_ponderado",
  ] as const) {
    const crudoNum = filaCruda[campo] == null ? null : Number(filaCruda[campo]);
    comparar(campo, crudoNum, inventario[campo]);
  }

  console.log("\n  2. Inventario vs. cifras de control");
  comparar("unidades_venta", CONTROL.unidades_venta, inventario.unidades_venta);
  comparar(
    "unidades_fisicas",
    CONTROL.unidades_fisicas,
    inventario.unidades_fisicas,
  );
  comparar("disponibles", CONTROL.disponibles, inventario.disponibles);
  comparar("apartadas", CONTROL.apartadas, inventario.apartadas);
  // Migración 050: requiere la 050 aplicada; Ahuehuetes no tiene permutas.
  comparar("aportadas", CONTROL.aportadas, inventario.aportadas);
  comparar("vendidas", CONTROL.vendidas, inventario.vendidas);
  // Las tres siguientes se comparan con tolerancia al último decimal anotado en
  // el task; el valor de la vista trae más precisión.
  comparar("pct_vendido", CONTROL.pct_vendido, inventario.pct_vendido, 0.005);
  comparar("m2_totales", CONTROL.m2_totales, inventario.m2_totales, 0.0001);
  comparar(
    "precio_m2_ponderado",
    CONTROL.precio_m2_ponderado,
    inventario.precio_m2_ponderado,
    0.005,
  );

  // -------------------------------------------------------------------------
  // 3. Valor del proyecto
  // -------------------------------------------------------------------------
  console.log("\n  3. valorDelProyecto()");
  const valor = await valorDelProyecto(alcance, id);
  if (!valor) throw new Error("valorDelProyecto devolvió null.");
  comparar("valor_total", CONTROL.valor_total, valor.valor_total, 0.005);
  afirmar("cobrado no es null", valor.cobrado !== null);

  // -------------------------------------------------------------------------
  // 4. P&L — es la que más podía romperse
  //
  // Las tres columnas de costo van envueltas en `puede_ver_costos()`, que mira
  // `auth.uid()`. Con la conexión de Drizzle no hay JWT: si el rol dejara de
  // ser miembro de `service_role`, llegarían NULL en silencio y la pantalla
  // pintaría "—" sin un solo error. Esta es la prueba que lo detectaría.
  // -------------------------------------------------------------------------
  console.log("\n  4. pylDelProyecto() — la compuerta de costos");
  const pyl = await pylDelProyecto(alcance, id);
  if (!pyl) throw new Error("pylDelProyecto devolvió null.");
  afirmar(
    "egresos_totales NO llega null (la compuerta de costos se abre)",
    pyl.egresos_totales !== null,
  );
  comparar(
    "egresos_totales",
    CONTROL.egresos_totales,
    pyl.egresos_totales,
    0.005,
  );
  comparar("utilidad_neta", CONTROL.utilidad_neta, pyl.utilidad_neta, 0.005);
  comparar("margen_pct", CONTROL.margen_pct, pyl.margen_pct, 0.0001);

  // -------------------------------------------------------------------------
  // 5. Egresos, presupuesto y movimientos
  // -------------------------------------------------------------------------
  console.log("\n  5. Egresos");
  const partidas = await egresosPorPartida(alcance, id);
  comparar("partidas", CONTROL.partidas, partidas.length);
  afirmar(
    "vienen de mayor a menor erogado",
    partidas.every(
      (p, i) => i === 0 || partidas[i - 1]!.erogado >= p.erogado,
    ),
  );
  afirmar(
    "los porcentajes suman ~100",
    Math.abs(
      partidas.reduce((t, p) => t + (p.pct_del_total ?? 0), 0) - 100,
    ) < 0.05,
  );

  comparar(
    "totalMovimientos",
    CONTROL.movimientos,
    await totalMovimientos(alcance, id),
  );

  const presupuesto = await realVsPresupuesto(alcance, id);
  // ⚠️ Se compara el CONTENIDO y no `Array.isArray`, que era la aserción
  // anterior: `realVsPresupuesto` devuelve un arreglo siempre, así que aquella
  // **no podía fallar nunca** y encima nada verificaba lo que su propio texto
  // afirmaba.
  //
  // Y el texto era engañoso, cosa que solo se vio al escribir la aserción de
  // verdad y verla fallar contra producción. Dos correcciones:
  //
  // 1. `canonico.presupuesto` sí está vacía, pero la vista **devuelve las 11
  //    partidas igual** —`full outer join` sobre `v_egresos_por_partida`—. "Sin
  //    baseline" nunca fue "cero filas".
  // 2. Y no llegan en null, llegan en **cero**, porque la vista hace
  //    `coalesce(b.presupuestado, 0)` (`009_vistas_lectura.sql`).
  //
  // La segunda es la que importa, y es la razón de ser de `hayBaseline()`: si
  // "no hay baseline" se detectara por null, once ceros pasarían por baseline
  // cargado y la pantalla pintaría once partidas con 100 % de sobregiro — la
  // cifra falsa que el banner del task 007 existe para impedir. Por eso se
  // prueba **la función que la pantalla usa**, y no una reimplementación de su
  // criterio: si alguien "arregla" `hayBaseline()` para mirar nulls, esto cae.
  comparar("partidas con presupuesto", CONTROL.partidas, presupuesto.length);
  afirmar(
    "el baseline llega en 0 y no en null: es el coalesce de la vista",
    presupuesto.every((p) => p.presupuestado === 0),
  );
  afirmar(
    "y hayBaseline() no se deja engañar por esos ceros: dice que NO hay",
    !hayBaseline(presupuesto),
  );
  afirmar(
    "el erogado sí llega en todas, así que el cero de arriba es ausencia de " +
      "baseline y no la compuerta de costos cerrada",
    presupuesto.every((p) => p.erogado !== null),
  );

  // -------------------------------------------------------------------------
  // 6. Unidades — la vista con más columnas nulables
  // -------------------------------------------------------------------------
  console.log("\n  6. unidadesDelProyecto()");
  const unidades = await unidadesDelProyecto(alcance, id);
  comparar("unidades", CONTROL.unidades_venta, unidades.length);
  afirmar(
    "ordenadas por etiqueta",
    unidades.every((u, i) => i === 0 || unidades[i - 1]!.etiqueta <= u.etiqueta),
  );
  afirmar(
    "fecha_venta sigue en 0 de 30 — el hallazgo del task 005 no cambió",
    unidades.filter((u) => u.fecha_venta !== null).length === 0,
  );
  // La otra fecha del task 015, que se quedó sin aserción. Las dos son la
  // captura pendiente de Alex: cuando empiece a guardarlas, estas dos líneas
  // fallan **a propósito** y hay que actualizarlas con la fecha del cambio.
  afirmar(
    "fecha_escritura sigue en 0 de 30",
    unidades.filter((u) => u.fecha_escritura !== null).length === 0,
  );
  afirmar(
    "hay 5 unidades con por_cobrar negativo (sobrepago), como el 7-ago",
    unidades.filter((u) => (u.por_cobrar ?? 0) < 0).length === 5,
  );
  // ⚠️ Contar cinco no es verificar cuáles: el conteo pasaría igual si fueran
  // otras cinco unidades, o si la magnitud se moviera en millones. P1-05 es el
  // sobrepago mayor y su cifra es una de las de control.
  const mayorSobrepago = unidades
    .filter((u) => (u.por_cobrar ?? 0) < 0)
    .sort((a, b) => (a.por_cobrar ?? 0) - (b.por_cobrar ?? 0))[0];
  afirmar(
    `y la mayor sigue siendo P1-05 (obtenido: ${mayorSobrepago?.etiqueta})`,
    mayorSobrepago?.etiqueta === "P1-05",
  );
  comparar(
    "sobrepago de P1-05",
    CONTROL.sobrepago_mayor,
    mayorSobrepago?.por_cobrar ?? 0,
    0.005,
  );
  afirmar(
    "un null en precio_lista NO se volvió cero",
    unidades.every((u) => u.precio_lista === null || u.precio_lista > 0),
  );

  // -------------------------------------------------------------------------
  // 7. Trazabilidad — el encabezado y la paginación del task 008
  //
  // Es el criterio de aceptación del §4 del task, escrito como aserción: *"sin
  // filtros el encabezado dice 455 movimientos · $254,076,484.16, y filtrando
  // por Marketing y Comercialización dice 46 movimientos · $2,548,271.18. Las
  // dos cifras las produce SQL, no el componente."*
  //
  // Vale contra producción porque prueba lo único que no se puede probar en
  // desechable: que el `where` compartido por la tabla y el encabezado, sobre
  // los datos reales del cliente, reproduce las cifras del modelo del cliente.
  // -------------------------------------------------------------------------
  console.log("\n  7. Trazabilidad de gastos — task 008");

  const SIN_FILTROS = leerFiltros({});
  const resumen = await resumenDeTrazabilidad(alcance, id, SIN_FILTROS);
  comparar("movimientos sin filtros", CONTROL.movimientos, resumen.movimientos);
  comparar(
    "y su total es el de la compuerta",
    CONTROL.egresos_totales,
    resumen.total,
    0.005,
  );

  // La partida se busca por nombre AQUÍ y solo aquí: el catálogo lo construye el
  // ETL desde el Excel del cliente, así que ningún nombre de partida se escribe
  // en código de producto. Esta es una prueba contra los datos de ESTE cliente y
  // el nombre es parte de lo que verifica.
  const marketing = partidas.find((p) => p.partida === CONTROL.partida_del_guion);
  if (!marketing) {
    throw new Error(`No existe la partida ${CONTROL.partida_del_guion}.`);
  }

  const filtradoPorPartida = leerFiltros({ partida: marketing.partida_id });
  const resumenFiltrado = await resumenDeTrazabilidad(
    alcance,
    id,
    filtradoPorPartida,
  );
  comparar(
    "movimientos de la partida del guion",
    marketing.movimientos,
    resumenFiltrado.movimientos,
  );
  comparar(
    "🚨 y su total coincide con v_egresos_por_partida, que es OTRA vista",
    marketing.erogado,
    resumenFiltrado.total,
    0.005,
  );

  // 🚨 La paginación tiene que ser estable, y es la parte que más fácil se
  // rompe sin que nadie lo note: sin un desempate determinista en el `order by`,
  // dos gastos de la misma fecha pueden intercambiarse entre consultas y
  // entonces uno se repite en la página 2 mientras otro no aparece nunca. Una
  // auditoría a la que le falta un renglón es peor que una que no existe.
  const primera = await trazabilidadDeGastos(alcance, id, SIN_FILTROS, 0);
  const segunda = await trazabilidadDeGastos(alcance, id, SIN_FILTROS, 50);
  const ultima = await trazabilidadDeGastos(
    alcance,
    id,
    SIN_FILTROS,
    saltoDePagina(totalPaginas(resumen.movimientos), resumen.movimientos),
  );

  comparar("la primera página trae 50", 50, primera.length);
  comparar(
    "la última trae el resto",
    CONTROL.movimientos - (totalPaginas(CONTROL.movimientos) - 1) * 50,
    ultima.length,
  );

  comparar("la segunda también trae 50", 50, segunda.length);

  const idsPrimera = new Set(primera.map((m) => m.gasto_id));
  afirmar(
    "🚨 ningún movimiento se repite entre la página 1 y la 2",
    segunda.every((m) => !idsPrimera.has(m.gasto_id)),
  );
  afirmar(
    "ordenada de más reciente a más antigua",
    primera.every((m, i) => i === 0 || primera[i - 1]!.fecha >= m.fecha),
  );
  afirmar(
    "dos consultas idénticas devuelven el mismo orden, no uno cualquiera",
    (await trazabilidadDeGastos(alcance, id, SIN_FILTROS, 0))
      .map((m) => m.gasto_id)
      .join() === primera.map((m) => m.gasto_id).join(),
  );

  // 🚨 El orden completo, comprobado sobre las 455 filas y no sobre dos páginas.
  //
  // El desempate `asc(gastoId)` no tenía detector: dos `LIMIT/OFFSET` idénticos
  // devuelven el mismo empate en la práctica aunque el `order by` no lo fije, así
  // que las aserciones de arriba lo comprobaban por accidente. Esto lo comprueba
  // a propósito: si el desempate se cae, dos gastos de la misma fecha salen en el
  // orden del montón y esta aserción lo ve.
  const TODAS = await trazabilidadDeGastos(alcance, id, SIN_FILTROS, 0, 1000);
  comparar("las 455 en una sola consulta", CONTROL.movimientos, TODAS.length);

  afirmar(
    "🚨 el orden respeta fecha desc Y gasto_id asc en TODAS las filas",
    TODAS.every((m, i) => {
      if (i === 0) return true;
      const previa = TODAS[i - 1]!;
      if (previa.fecha !== m.fecha) return previa.fecha > m.fecha;
      return previa.gasto_id < m.gasto_id;
    }),
  );

  // Cuántos comparten fecha con otro: si fueran cero, el desempate no se estaría
  // ejerciendo y las dos aserciones de abajo no probarían nada.
  const conFechaRepetida = TODAS.filter(
    (m, i) =>
      (i > 0 && TODAS[i - 1]!.fecha === m.fecha) ||
      (i < TODAS.length - 1 && TODAS[i + 1]!.fecha === m.fecha),
  );
  afirmar(
    "y hay grupos de misma fecha de verdad, o el desempate no se ejercería",
    conFechaRepetida.length > 20,
  );

  // 🚨 Los grupos de misma fecha que **cruzan una frontera de página**.
  //
  // Son los únicos que detectan que el criterio de "antes que" de
  // `paginaDelGasto()` se desalinee del `order by`. Y esto se midió, no se
  // supuso: sondear movimientos "en el borde" o "de en medio" deja pasar la
  // mutación entera —invertir el criterio dentro de un grupo cambia el conteo,
  // pero solo cambia de PÁGINA si el grupo está partido entre dos—. Con las
  // sondas anteriores la mutación sobrevivía con cero aserciones caídas.
  //
  // Hoy hay dos grupos así: 2023-10-26 (índices 147-150) y 2022-07-26 (249-251).
  const porFecha = new Map<string, number[]>();
  TODAS.forEach((m, i) => porFecha.set(m.fecha, [...(porFecha.get(m.fecha) ?? []), i]));

  const cruzanFrontera = [...porFecha.values()].filter(
    (indices) =>
      Math.floor(indices[0]! / 50) !==
      Math.floor(indices[indices.length - 1]! / 50),
  );

  afirmar(
    "🚨 hay grupos de misma fecha partidos entre dos páginas — son los únicos " +
      "que ejercen el desempate de paginaDelGasto(), y sin ellos esta sección " +
      "no probaría lo que dice",
    cruzanFrontera.length > 0,
  );

  // 🚨 El recorrido de dos clics, que es la demo entera: el botón [trazar] de
  // egresos manda `?gasto=<id>` sin saber en qué página cae el movimiento.
  //
  // Con las 455 en la mano, la página esperada se calcula por el ÍNDICE y no se
  // acepta la que devuelva la función. Antes se comprobaba solo que el
  // movimiento estuviera en la página devuelta, y eso pasa igual con el criterio
  // de "antes que" desalineado del `order by` mientras el corrimiento no cruce
  // frontera de página. Las sondas incluyen movimientos con fecha repetida, que
  // son justo los que el desempate decide.
  const ultimaPagina = totalPaginas(resumen.movimientos);
  const SONDAS = [
    ["el primero de todos", TODAS[0]!, 1],
    ["el último de la primera página", TODAS[49]!, 1],
    ["el primero de la segunda", TODAS[50]!, 2],
    ["uno de en medio", TODAS[237]!, Math.floor(237 / 50) + 1],
    ["el último de todos", TODAS[TODAS.length - 1]!, ultimaPagina],
    // Los dos extremos de cada grupo partido: invertir el criterio los
    // intercambia de página, y las dos aserciones caen.
    ...cruzanFrontera.flatMap((indices) =>
      [indices[0]!, indices[indices.length - 1]!].map(
        (indice) =>
          [
            `${TODAS[indice]!.fecha}, grupo partido entre páginas (índice ${indice})`,
            TODAS[indice]!,
            Math.floor(indice / 50) + 1,
          ] as const,
      ),
    ),
  ] as const;

  for (const [etiqueta, movimiento, esperada] of SONDAS) {
    comparar(
      `[trazar] ubica ${etiqueta}`,
      esperada,
      await paginaDelGasto(alcance, id, SIN_FILTROS, movimiento.gasto_id),
    );
  }

  afirmar(
    "un gasto que no existe no ubica nada, y eso no es un error",
    (await paginaDelGasto(
      alcance,
      id,
      SIN_FILTROS,
      "00000000-0000-0000-0000-000000000000",
    )) === null,
  );

  // 🚨 El filtro de fechas, que no se probaba en NINGUNA capa.
  //
  // Cambiar `gte`/`lte` por `gt`/`lt` no tumbaba una sola aserción, y el efecto
  // es que los movimientos de los dos días del borde desaparecen — con el
  // encabezado, que sale del mismo `where`, confirmando la cifra equivocada. Se
  // prueba contra un día que existe y contando cuántos hay en él.
  const diaConGastos = TODAS[100]!.fecha;
  const esperadosEseDia = TODAS.filter((m) => m.fecha === diaConGastos).length;
  const soloEseDia = await resumenDeTrazabilidad(
    alcance,
    id,
    leerFiltros({ desde: diaConGastos, hasta: diaConGastos }),
  );
  comparar(
    `un rango de un solo día (${diaConGastos}) incluye AMBOS extremos`,
    esperadosEseDia,
    soloEseDia.movimientos,
  );

  const desdeEseDia = await resumenDeTrazabilidad(
    alcance,
    id,
    leerFiltros({ desde: diaConGastos }),
  );
  comparar(
    "y `desde` incluye su propio día",
    TODAS.filter((m) => m.fecha >= diaConGastos).length,
    desdeEseDia.movimientos,
  );

  // El bloque de origen del §4: el gasto tiene que poder decir de dónde salió.
  //
  // ⚠️ La cota inferior va PRIMERO, y no es ceremonia: `.every()` sobre un
  // arreglo vacío devuelve `true`. Si el `left join` a `ingesta.documentos` se
  // rompiera, las 455 filas llegarían sin archivo, `BloqueOrigen` pintaría
  // "capturado directamente" en todas —la trazabilidad entera dejaría de
  // existir— y las dos aserciones de abajo **seguirían verdes**. Lo levantó el
  // code review.
  const conArchivo = TODAS.filter((m) => m.nombre_archivo);
  afirmar(
    "🚨 la inmensa mayoría de los movimientos SÍ tiene archivo de origen",
    conArchivo.length > 400,
  );
  afirmar(
    "los movimientos con archivo traen hoja y fila, que es la promesa entera",
    conArchivo.every((m) => m.hoja !== null && m.fila !== null),
  );
  afirmar(
    "y el perfil de mapeo con su versión, que es lo que hace reproducible la carga",
    conArchivo.every((m) => m.perfil_mapeo !== null && m.perfil_version !== null),
  );

  // -------------------------------------------------------------------------
  // 8. Cobranza — task 006
  //
  // 🚨 Lo que se verifica aquí es la reconciliación del millón contra los datos
  // reales, que es la razón de ser de esa pantalla: si `recibido` dejara de
  // cuadrar con `aplicado + sin aplicar`, la página mostraría un descuadre sin
  // explicación — exactamente lo que existe para evitar.
  // -------------------------------------------------------------------------
  console.log("\n  8. Cobranza — task 006");

  const meses = await cobranzaMensual(alcance, id);
  const rec = reconciliar(meses);

  comparar("recibido total", CONTROL.recibido_total, rec.recibido, 0.005);
  comparar("aplicado a unidades", CONTROL.cobrado_aplicado, rec.aplicado, 0.005);
  comparar("sin aplicar", CONTROL.sin_aplicar, rec.sinAplicar, 0.005);
  comparar("pagos sin unidad", 1, rec.pagosSinUnidad);
  comparar("pagos registrados", CONTROL.pagos, rec.pagos);

  afirmar(
    "🚨 la reconciliación cuadra contra el dato: recibido = aplicado + sin aplicar",
    Math.abs(rec.recibido - (rec.aplicado + rec.sinAplicar)) < 0.005,
  );
  afirmar(
    "y el aplicado coincide con el cobrado del dashboard, que es la cifra que " +
      "el cliente va a comparar",
    Math.abs(rec.aplicado - valor.cobrado) < 0.005,
  );
  afirmar(
    "hoy NO hay plan de pagos, así que la tabla se colapsa a tres columnas",
    !hayPlanDePagos(meses),
  );

  const unidadesCobranza = await cobranzaPorUnidad(alcance, id);
  comparar("unidades en la vista", CONTROL.unidades_venta, unidadesCobranza.length);
  comparar(
    "con venta registrada, que son las que la tabla muestra",
    CONTROL.vendidas + CONTROL.apartadas,
    conVentaRegistrada(unidadesCobranza).length,
  );
  // ⚠️ Sobre `conVentaRegistrada(...)` y no sobre TODAS las unidades, que es lo
  // que hacía antes. El texto de esta aserción habla de "la tabla de abajo", y
  // la tabla de abajo muestra solo las que tienen venta — así que sumar las 30
  // verificaba algo distinto de lo que decía. Escenario que lo destaparía: un
  // pago aplicado a una unidad que sigue marcada `disponible`; la tabla sumaría
  // menos que `aplicado`, el pie culparía a los pagos sin unidad —falso— y la
  // aserción pasaría. Lo levantó el code review.
  const enLaTabla = conVentaRegistrada(unidadesCobranza);
  comparar(
    "🚨 la suma del cobrado de la TABLA es el aplicado — si no, la de abajo no " +
      "cuadraría con el pie de la de arriba",
    rec.aplicado,
    enLaTabla.reduce((t, u) => t + u.cobrado, 0),
    0.005,
  );
  comparar(
    "y las que quedan fuera no traen cobrado: si lo trajeran, ese dinero " +
      "desaparecería de la tabla sin que el pie lo explicara",
    0,
    unidadesCobranza
      .filter((u) => !enLaTabla.includes(u))
      .reduce((t, u) => t + u.cobrado, 0),
    0.005,
  );

  // Migración 050: Ahuehuetes no tiene pagos en especie.
  comparar(
    "cobrado_especie: ninguna unidad lo trae",
    0,
    unidadesCobranza.filter((u) => u.cobrado_especie !== 0).length,
  );
  const sobrepagos = unidadesCobranza.filter((u) => esSobrepago(u.por_cobrar));
  comparar("unidades con sobrepago", 5, sobrepagos.length);
  // ⚠️ `>= 100` y no `> 100`, y la diferencia enseña algo del dato:
  // **P1-08 pagó de más por $18** sobre un precio de $10,000,000, y
  // `round(100.00018, 2)` es `100.00`. El avance no se trunca —P1-05 va al
  // 191.10 %— pero sí se redondea, que es lo correcto: pintar "100.0018 %"
  // sería ruido. El sobrepago de esos $18 sigue siendo visible donde importa,
  // en `por_cobrar`, y por eso se afirma también abajo.
  afirmar(
    "🚨 el avance de un sobrepago nunca queda POR DEBAJO de 100",
    sobrepagos.every((u) => (u.avance_pct ?? 0) >= 100),
  );
  afirmar(
    "y el mayor no se trunca: P1-05 va muy por encima de 100",
    sobrepagos.some((u) => (u.avance_pct ?? 0) > 190),
  );
  // ⚠️ Se afirma el DATO de P1-08 y no que "todos los sobrepagos son
  // negativos", que era tautológico: `sobrepagos` se construyó filtrando por
  // eso mismo. El caso importa porque es el que el redondeo del avance no
  // alcanza a mostrar —sale 100.00 %— y por tanto el único indicio en pantalla
  // es esta columna. Lo levantó el code review.
  const p108 = unidadesCobranza.find((u) => u.etiqueta === "P1-08");
  comparar("🚨 P1-08 pagó de más por 18 pesos", -18, p108?.por_cobrar ?? 0, 0.005);
  comparar(
    "y su avance redondea a 100.00, así que por_cobrar es lo único que lo dice",
    100,
    p108?.avance_pct ?? 0,
    0.005,
  );
  // ⚠️ Esta aserción es vacuamente verdadera hoy —las 30 unidades tienen
  // precio— así que el `nullif(precio_lista, 0)` de la vista no se ejercita
  // aquí. Se conserva como centinela y se dice cuántas hay, para que el día que
  // aparezca una sin precio esto deje de ser decorativo. El caso real lo cubre
  // `pruebas:cobranza`, que sí controla el fixture.
  comparar(
    "unidades sin precio de lista (hoy ninguna: la aserción de abajo es centinela)",
    0,
    unidadesCobranza.filter((u) => u.precio_lista === null).length,
  );
  afirmar(
    "y ninguna sin precio inventa un avance de 0 %",
    unidadesCobranza.every(
      (u) => u.precio_lista !== null || u.avance_pct === null,
    ),
  );

  console.log(
    fallas === 0
      ? "\n  Todas las cifras coinciden. El transporte no miente.\n"
      : `\n  ${fallas} diferencia(s). El transporte SÍ cambia cifras.\n`,
  );

  if (fallas > 0) process.exitCode = 1;
}

await main();
// El pool queda abierto y el proceso no terminaría solo.
process.exit(process.exitCode ?? 0);
