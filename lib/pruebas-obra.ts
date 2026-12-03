/**
 * Pruebas de la composición del catálogo de Obra — task 020.
 *
 *   node --experimental-strip-types lib/pruebas-obra.ts
 *
 * `lib/obra.ts` es lógica pura y **la comparten la pantalla y el route handler
 * del CSV**. Las tres veces que esas dos se separaron en este proyecto
 * —inventario en el 005, egresos en el 007, trazabilidad en el 008— el síntoma
 * fue el mismo: filas que la pantalla mostraba y el archivo omitía, sin un solo
 * error.
 *
 * 🚨 **Aquí lo que se puede perder es el renglón sin beneficiario**, y eso no es
 * una fila de menos: es un CSV que suma $230,271,527.67, se reenvía por correo
 * sin el pie que lo explica, y afirma ser el total de egresos del proyecto
 * cuando el total es $254,076,484.16.
 */
import {
  catalogoDeObra,
  esSocioYProveedor,
  reconciliacionCierra,
} from "./obra.ts";
import type { RenglonDeProveedor } from "./queries/obra.ts";

const fallas: string[] = [];

function check(descripcion: string, obtenido: unknown, esperado: unknown) {
  if (obtenido !== esperado) {
    fallas.push(
      `${descripcion}\n    esperado: ${esperado}\n    obtenido: ${obtenido}`,
    );
  }
}

/**
 * Las cifras reales de Ahuehuetes, medidas contra producción el 13-ago-2026.
 * Se citan y no se redondean: si algún día dejan de cuadrar, esta prueba tiene
 * que romperse ruidosamente.
 */
const EGRESOS = 254076484.16;
const ATRIBUIDO = 230271527.67;
const SIN_BENEFICIARIO = 23804956.49;

function renglon(
  parcial: Partial<RenglonDeProveedor> & { tercero_id: string | null },
): RenglonDeProveedor {
  return {
    proyecto_id: "proyecto",
    beneficiario: parcial.tercero_id ?? null,
    rfc: null,
    es_socio: false,
    movimientos: 3,
    pagado: 1000,
    primer_pago: "2022-01-01",
    ultimo_pago: "2024-12-31",
    partidas: 1,
    pct_del_total: 10,
    // La ventana repite las tres iguales en todos los renglones del proyecto.
    egresos_proyecto: EGRESOS,
    atribuido_proyecto: ATRIBUIDO,
    sin_beneficiario_proyecto: SIN_BENEFICIARIO,
    ...parcial,
  };
}

// -- El bucket sin beneficiario se convierte en pie, no se tira ----------------

const conBucket = catalogoDeObra([
  renglon({ tercero_id: "orix", pagado: 76975674.1 }),
  renglon({ tercero_id: null, movimientos: 22, pagado: SIN_BENEFICIARIO }),
  renglon({ tercero_id: "tabique", pagado: 11890000 }),
]);

check(
  "🚨 el renglón sin beneficiario NO aparece como proveedor",
  conBucket.proveedores.length,
  2,
);
check(
  "🚨 pero su monto sí llega al pie: esconderlo sería el descuadre silencioso",
  conBucket.reconciliacion?.sin_beneficiario,
  SIN_BENEFICIARIO,
);
check(
  "y también cuántos movimientos lo componen",
  conBucket.reconciliacion?.movimientos_sin_beneficiario,
  22,
);
check(
  "el atribuido sale de la vista, no de sumar los renglones",
  conBucket.reconciliacion?.atribuido,
  ATRIBUIDO,
);
check(
  "🚨 y la reconciliación cierra al centavo contra el total de Ahuehuetes",
  reconciliacionCierra(conBucket.reconciliacion!),
  true,
);

// 🚨 La aserción que mata la mutación de "filtrar el bucket y ya".
//
// Si `catalogoDeObra` descartara el renglón nulo sin convertirlo en pie —que es
// la forma natural de escribirlo mal—, `proveedores.length` seguiría siendo 2 y
// las dos primeras aserciones pasarían igual. Esta es la que distingue
// "lo reparte" de "lo tira".
check(
  "🚨 el pie EXISTE aunque el bucket no sea el primer renglón ni el último",
  conBucket.reconciliacion !== null,
  true,
);

// -- Un proyecto totalmente atribuido: cero, no ausencia -----------------------

const sinBucket = catalogoDeObra([
  renglon({
    tercero_id: "unico",
    pagado: 999999,
    egresos_proyecto: 999999,
    atribuido_proyecto: 999999,
    sin_beneficiario_proyecto: 0,
  }),
]);

check(
  "un proyecto donde todos los gastos tienen beneficiario igual tiene pie",
  sinBucket.reconciliacion !== null,
  true,
);
check(
  "🚨 y su sin_beneficiario es 0, no null: es una afirmación verificada",
  sinBucket.reconciliacion?.sin_beneficiario,
  0,
);
check(
  "sin bucket, los movimientos sin beneficiario son cero y no undefined",
  sinBucket.reconciliacion?.movimientos_sin_beneficiario,
  0,
);
check(
  "y su reconciliación también cierra",
  reconciliacionCierra(sinBucket.reconciliacion!),
  true,
);

// -- Un proyecto sin un solo gasto: no se inventa un pie en ceros --------------

const vacio = catalogoDeObra([]);
check("un proyecto sin gastos no tiene proveedores", vacio.proveedores.length, 0);
check(
  "🚨 ni pie: un pie en ceros sería la aplicación afirmando cifras que la vista no dio",
  vacio.reconciliacion,
  null,
);

// -- La comprobación detecta de verdad cuando no cierra ------------------------
//
// Sin esto, `reconciliacionCierra` podría devolver `true` siempre y las cuatro
// aserciones de arriba pasarían igual. Es el centinela del centinela.
check(
  "🚨 y detecta cuando NO cierra: si no, no estaría comprobando nada",
  reconciliacionCierra({
    atribuido: 100,
    sin_beneficiario: 10,
    egresos: 200,
    movimientos_sin_beneficiario: 1,
  }),
  false,
);
// ⚠️ **Dos centavos, no uno, y el motivo es la coma flotante.**
//
// La primera versión de esta aserción usaba una diferencia de exactamente un
// centavo (110.01) contra un umbral de `<= 0.01`, y pasaba — pero por
// casualidad: el delta real es `0.010000000000005116`, cinco milbillonésimas por
// encima del umbral. Una prueba que se sostiene en el filo de la representación
// binaria no está midiendo lo que dice medir; el día que los números cambien de
// magnitud, se voltea sola.
//
// Ahora hay un caso claramente **dentro** y otro claramente **fuera**, y el
// umbral queda ejercido por los dos lados sin depender de la suerte.
check(
  "dos centavos de diferencia no cierran",
  reconciliacionCierra({
    atribuido: 100,
    sin_beneficiario: 10,
    egresos: 110.02,
    movimientos_sin_beneficiario: 1,
  }),
  false,
);
check(
  "🚨 y el ruido de coma flotante SÍ cierra: acumular numeric en JS es un " +
    "problema conocido de este repo, y la tolerancia existe para eso",
  reconciliacionCierra({
    atribuido: 230271527.67,
    sin_beneficiario: 23804956.49,
    // 🚨 Ocho milésimas por debajo del total real: **entre 0.005 y 0.01 a
    // propósito**. Ahí es donde la convención del proyecto (`abs(delta) <=
    // 0.01`) se distingue de cualquier umbral más estricto — sin un caso en esa
    // franja, volver la tolerancia a 0.005 no tumbaría ninguna aserción y la
    // convención no estaría probada por nada.
    egresos: 254076484.152,
    movimientos_sin_beneficiario: 22,
  }),
  true,
);

// -- El señalamiento de socio-y-proveedor -------------------------------------
//
// No fusiona ni esconde: solo marca. Es todo lo que esta pantalla puede hacer
// honestamente con los terceros duplicados del §14.
check(
  "un contratista que además es socio se señala",
  esSocioYProveedor(renglon({ tercero_id: "arozarena", es_socio: true })),
  true,
);
check(
  "uno que no lo es, no",
  esSocioYProveedor(renglon({ tercero_id: "orix", es_socio: false })),
  false,
);
check(
  "y el bucket sin beneficiario, cuyo es_socio llega null, tampoco",
  esSocioYProveedor(renglon({ tercero_id: null, es_socio: null })),
  false,
);

// -- No se muta la entrada -----------------------------------------------------

const original = [
  renglon({ tercero_id: "a" }),
  renglon({ tercero_id: null }),
];
catalogoDeObra(original);
check("catalogoDeObra no muta su entrada", original.length, 2);

if (fallas.length) {
  console.log(`\n  ${fallas.length} falla(s):\n`);
  for (const f of fallas) console.log(`  - ${f}\n`);
  process.exit(1);
}
console.log("\n  Todas las pruebas de obra pasan.\n");
