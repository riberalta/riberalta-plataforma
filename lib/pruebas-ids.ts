import { esUuid, todosUuid } from "./ids.ts";

/**
 * Pruebas de la validación de identificadores — code review del 11-ago-2026.
 *
 *   npm run pruebas:ids
 *
 * `lib/ids.ts` decide qué entra a un `eq(columna_uuid, valor)`. Lo que está en
 * juego no es una validación cosmética: sin ella, un id malformado no producía
 * "no encontrado" sino `22P02` de Postgres, que en la ruta de descarga salía
 * como **500** —distinguible del 404 por quien esté probando ids— y en una
 * Server Action llegaba al navegador como texto crudo.
 *
 * Sin base y sin navegador. Corre en menos de un segundo.
 */

let fallas = 0;

function afirmar(descripcion: string, condicion: boolean): void {
  if (condicion) {
    console.log(`  ✓ ${descripcion}`);
    return;
  }
  fallas += 1;
  console.log(`  ✗ ${descripcion}`);
}

console.log("\nValidación de identificadores\n");

// ---------------------------------------------------------------------------
console.log("  Lo que la base acepta");
// ---------------------------------------------------------------------------

afirmar(
  "un uuid v4 como los que genera crypto.randomUUID()",
  esUuid("3f2504e0-4f89-41d3-9a0c-0305e82c3301"),
);
afirmar(
  "mayúsculas: Postgres las acepta y las normaliza, así que aquí también",
  esUuid("3F2504E0-4F89-41D3-9A0C-0305E82C3301"),
);
afirmar(
  "un uuid v1: no se comprueba la versión, porque la base tampoco",
  esUuid("c232ab00-9414-11ec-b3c8-9f6bdeced846"),
);
afirmar(
  "el uuid cero, que es un valor legítimo aunque no lo genere nadie",
  esUuid("00000000-0000-0000-0000-000000000000"),
);

// ---------------------------------------------------------------------------
console.log("\n  Lo que hacía lanzar a Postgres");
// ---------------------------------------------------------------------------

afirmar("la cadena vacía", !esUuid(""));
afirmar("un id de juguete como el del reporte de review", !esUuid("abc"));
afirmar(
  "los grupos correctos pero sin guiones",
  !esUuid("3f2504e04f8941d39a0c0305e82c3301"),
);
afirmar(
  "un carácter no hexadecimal en medio",
  !esUuid("3f2504e0-4f89-41d3-9a0c-0305e82c33g1"),
);
afirmar("un grupo corto", !esUuid("3f2504e0-4f89-41d3-9a0c-0305e82c330"));
afirmar("un grupo largo", !esUuid("3f2504e0-4f89-41d3-9a0c-0305e82c33011"));
afirmar(
  "espacio alrededor: no se recorta, porque recortar es adivinar",
  !esUuid(" 3f2504e0-4f89-41d3-9a0c-0305e82c3301 "),
);

// ---------------------------------------------------------------------------
console.log("\n  Lo que además importa por venir de la petición");
// ---------------------------------------------------------------------------

afirmar(
  "un uuid válido seguido de SQL: el ancla del final es lo que lo corta",
  !esUuid("3f2504e0-4f89-41d3-9a0c-0305e82c3301; drop table canonico.gastos"),
);
afirmar(
  "un salto de línea al final, que sin el ancla `$` pasaría",
  !esUuid("3f2504e0-4f89-41d3-9a0c-0305e82c3301\n"),
);
afirmar(
  "recorrido de rutas disfrazado de id",
  !esUuid("../../otro-proyecto/expediente"),
);

// ---------------------------------------------------------------------------
console.log("\n  Varios a la vez");
// ---------------------------------------------------------------------------

afirmar(
  "los tres de la ruta de descarga, todos válidos",
  todosUuid(
    "3f2504e0-4f89-41d3-9a0c-0305e82c3301",
    "c232ab00-9414-11ec-b3c8-9f6bdeced846",
    "00000000-0000-0000-0000-000000000000",
  ),
);
afirmar(
  "uno malo entre buenos tumba el conjunto",
  !todosUuid("3f2504e0-4f89-41d3-9a0c-0305e82c3301", "abc"),
);
afirmar(
  "sin argumentos es verdadero: 'ninguno mal formado' — que falte un id lo " +
    "comprueba quien llama, porque el mensaje al usuario no es el mismo",
  todosUuid(),
);

console.log(
  fallas === 0
    ? "\n  Todas las pruebas de identificadores pasan.\n"
    : `\n  ${fallas} falla(s).\n`,
);

if (fallas > 0) process.exitCode = 1;
