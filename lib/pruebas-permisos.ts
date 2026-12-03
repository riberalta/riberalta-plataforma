/**
 * Pruebas de las reglas de permiso.
 *
 *   node --experimental-strip-types lib/pruebas-permisos.ts
 *
 * Cubren el bug que el code review del Task 003 encontró: `rol as RolProyecto`
 * hacía que nadie —ni el owner— calificara como operativo, sin un error visible.
 */
import {
  interpretarRolProyecto,
  puedeAdministrar,
  puedeOperar,
  type RolProyecto,
} from "./permisos.ts";
import type { RolOrganizacion } from "./usuario.ts";

const fallas: string[] = [];

function check(descripcion: string, obtenido: unknown, esperado: unknown) {
  if (obtenido !== esperado) {
    fallas.push(`${descripcion}\n    esperado: ${esperado}\n    obtenido: ${obtenido}`);
  }
}

// -- Traducción del vocabulario de la base ------------------------------------
// Desde la 011 el rol de proyecto es membresía: un solo valor. Las dos entradas
// de compatibilidad cubren la ventana en que una instancia todavía no la aplica.
check("miembro (011 aplicada)", interpretarRolProyecto("miembro", "p1"), "miembro");
check("editor (previo a 011)", interpretarRolProyecto("editor", "p1"), "miembro");
check("viewer (previo a 011)", interpretarRolProyecto("viewer", "p1"), "miembro");

let lanzo = false;
try {
  interpretarRolProyecto("inversionista", "p1");
} catch {
  lanzo = true;
}
check("un rol retirado revienta en vez de degradarse", lanzo, true);

// Un valor jamás visto tampoco puede degradarse en silencio: es la forma del
// bug del Task 003, donde un cast afirmaba algo falso y nadie calificaba como
// operativo sin un solo error visible.
let lanzoDesconocido = false;
try {
  interpretarRolProyecto("supervisor", "p1");
} catch {
  lanzoDesconocido = true;
}
check(
  "un rol de ORGANIZACIÓN usado como rol de proyecto revienta",
  lanzoDesconocido,
  true,
);

// -- La regresión del code review ---------------------------------------------
// Alex es owner y su fila de acceso dice 'editor'. Antes esto daba false.
const membresiaDeAlex = interpretarRolProyecto("editor", "ahuehuetes");
check("EL BUG: owner con acceso a un proyecto sí opera", puedeOperar(membresiaDeAlex, "owner"), true);

// -- Quién opera, ahora que la membresía no gradúa ----------------------------
// La membresía es condición previa —sin ella el proyecto ni se lista— así que
// lo único que decide es el rol de organización.
const casos: [RolProyecto, RolOrganizacion, boolean][] = [
  ["miembro", "owner", true],
  ["miembro", "admin", true],
  ["miembro", "editor", true],
  ["miembro", "viewer", false],  // alcanza el proyecto, pero no escribe
  ["miembro", "agente", false],  // identidad no humana: solo lectura
];
for (const [membresia, organizacion, esperado] of casos) {
  check(`opera(${membresia}, ${organizacion})`, puedeOperar(membresia, organizacion), esperado);
}

// -- Administración de la organización ----------------------------------------
check("owner administra", puedeAdministrar("owner"), true);
check("admin administra", puedeAdministrar("admin"), true);
check("editor no administra", puedeAdministrar("editor"), false);
check("viewer no administra", puedeAdministrar("viewer"), false);

if (fallas.length) {
  console.log(`\n  ${fallas.length} falla(s):\n`);
  for (const f of fallas) console.log(`  - ${f}\n`);
  process.exit(1);
}
console.log("\n  Todas las pruebas de permisos pasan.\n");
