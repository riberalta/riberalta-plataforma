import { eq, sql } from "drizzle-orm";
import { alcanceDeUsuarioId } from "./db/alcance.ts";
import { db } from "./db/index.ts";
import { organizacionesInCanonico, proyectosInCanonico } from "./db/schema.ts";
import {
  cambiarEstatus,
  crearProyecto,
  estatusDeProyecto,
  fichaVigente,
  historialDeEstatus,
  registrarFicha,
  SinPermiso,
} from "./queries/proyectos-nuevos.ts";

/**
 * Alta de proyectos contra Postgres real — task 065.
 *
 *   DATABASE_URL=postgres://…desechable… npm run pruebas:proyectos-nuevos-base
 *
 * Necesita la serie completa aplicada CON el shim de `auth` (`aplicar.sh
 * --con-shim`). Monta dos organizaciones propias, prueba y las borra al
 * final (en cascada). Se niega a correr contra Supabase gestionado.
 *
 * Lo que importa aquí es la frontera escrita a mano en
 * `lib/queries/proyectos-nuevos.ts` (la raíz `proyectos` no pasa por las
 * puertas): rol para crear y mover estatus, organización del alcance, y que
 * otra organización no lea ni escriba la ficha.
 */

const url = process.env.DATABASE_URL ?? "";
if (/supabase\.(co|com|net)|pooler\.supabase/.test(url)) {
  console.error("🛑 DATABASE_URL apunta a Supabase gestionado. Esta prueba escribe usuarios: usa una desechable.");
  process.exit(1);
}

let fallas = 0;
function afirmar(descripcion: string, condicion: boolean): void {
  console.log(`  ${condicion ? "✓" : "✗"} ${descripcion}`);
  if (!condicion) fallas += 1;
}
async function lanza(fn: () => Promise<unknown>, clase?: new (...a: never[]) => Error): Promise<boolean> {
  try {
    await fn();
    return false;
  } catch (error) {
    return clase ? error instanceof clase : true;
  }
}

const sufijo = Math.random().toString(36).slice(2, 8);
const ids = {
  orgA: crypto.randomUUID(),
  orgB: crypto.randomUUID(),
  ownerA: crypto.randomUUID(),
  editorA: crypto.randomUUID(),
  viewerA: crypto.randomUUID(),
  ownerB: crypto.randomUUID(),
};

async function montar(): Promise<void> {
  await db.execute(sql`insert into canonico.organizaciones (id, nombre, slug) values
    (${ids.orgA}, 'Prueba 065 A', ${`p065a_${sufijo}`}), (${ids.orgB}, 'Prueba 065 B', ${`p065b_${sufijo}`})`);
  const usuarios: [string, string, string][] = [
    [ids.ownerA, ids.orgA, "owner"],
    [ids.editorA, ids.orgA, "editor"],
    [ids.viewerA, ids.orgA, "viewer"],
    [ids.ownerB, ids.orgB, "owner"],
  ];
  for (const [id, org, rol] of usuarios) {
    await db.execute(sql`insert into auth.users (id, email) values (${id}, ${`${rol}.${id.slice(0, 6)}@p065.test`})`);
    await db.execute(sql`insert into canonico.usuarios (id, organizacion_id, nombre, email, rol)
      values (${id}, ${org}, ${rol}, ${`${rol}.${id.slice(0, 6)}@p065.test`}, ${rol}::canonico.rol_organizacion)`);
  }
}

async function desmontar(): Promise<void> {
  // Primero los usuarios (`auth.users` → `canonico.usuarios` en cascada): la
  // organización no se borra mientras la referencien.
  for (const id of Object.values(ids)) await db.execute(sql`delete from auth.users where id = ${id}`);
  await db.delete(organizacionesInCanonico).where(eq(organizacionesInCanonico.id, ids.orgA));
  await db.delete(organizacionesInCanonico).where(eq(organizacionesInCanonico.id, ids.orgB));
}

async function main(): Promise<void> {
  console.log("\nAlta de proyectos contra Postgres (task 065)\n");
  await montar();
  try {
    const ownerA = (await alcanceDeUsuarioId(ids.ownerA))!;
    const editorA = (await alcanceDeUsuarioId(ids.editorA))!;
    const ownerB = (await alcanceDeUsuarioId(ids.ownerB))!;

    console.log("  Crear");
    const proyectoId = await crearProyecto(ownerA, {
      nombre: "Torre Lomas Altas",
      tipo: "residencial",
      estatus: "prospecto",
      ubicacion: "Huixquilucan",
      motivo: null,
      ficha: [
        { campo: "superficie_terreno_m2", valor: "2450", origen: "manual", documentoId: null, pagina: null, cita: null },
        { campo: "numero_unidades", valor: "48", origen: "manual", documentoId: null, pagina: null, cita: null },
      ],
    });
    const [fila] = await db.select().from(proyectosInCanonico).where(eq(proyectosInCanonico.id, proyectoId));
    afirmar("queda en la organización del alcance", fila?.organizacionId === ids.orgA);
    afirmar("nace como prospecto en preinversión", fila?.estatusPipeline === "prospecto" && fila?.fase === "preinversion");
    afirmar("slug derivado del nombre", fila?.slug === "torre_lomas_altas");
    const segundo = await crearProyecto(ownerA, { nombre: "Torre Lomas Altas", tipo: "residencial", estatus: "activo", ubicacion: null, motivo: null, ficha: [] });
    const [fila2] = await db.select().from(proyectosInCanonico).where(eq(proyectosInCanonico.id, segundo));
    afirmar("mismo nombre: slug con sufijo, no choca", fila2?.slug === "torre_lomas_altas_2");
    afirmar("un editor no da de alta proyectos", await lanza(() => crearProyecto(editorA, { nombre: "X", tipo: "residencial", estatus: "activo", ubicacion: null, motivo: null, ficha: [] }), SinPermiso));

    console.log("  Alcance después del alta");
    const ownerA2 = (await alcanceDeUsuarioId(ids.ownerA))!;
    const viewerA = (await alcanceDeUsuarioId(ids.viewerA))!;
    afirmar("el owner alcanza el proyecto nuevo", ownerA2.proyectoIds.includes(proyectoId));
    afirmar("un viewer sin acceso asignado no lo alcanza", !viewerA.proyectoIds.includes(proyectoId));
    afirmar("la otra organización no lo alcanza", !ownerB.proyectoIds.includes(proyectoId));

    console.log("  Ficha");
    let ficha = await fichaVigente(ownerA2, proyectoId);
    afirmar("la ficha del alta se lee", ficha.length === 2);
    await registrarFicha(ownerA2, proyectoId, [
      { campo: "numero_unidades", valor: "50", origen: "manual", documentoId: null, pagina: null, cita: null },
    ]);
    ficha = await fichaVigente(ownerA2, proyectoId);
    afirmar("corregir deja el valor más reciente como vigente", ficha.find((d) => d.campo === "numero_unidades")?.valor === "50");
    const [{ total }] = (await db.execute(sql`select count(*)::int as total from canonico.proyecto_ficha where proyecto_id = ${proyectoId}`)) as unknown as [{ total: number }];
    afirmar("y la historia se conserva (append-only)", total === 3);
    afirmar("otra organización lee la ficha vacía", (await fichaVigente(ownerB, proyectoId)).length === 0);
    afirmar("otra organización no escribe en la ficha", await lanza(() => registrarFicha(ownerB, proyectoId, [
      { campo: "notas", valor: "intrusión", origen: "manual", documentoId: null, pagina: null, cita: null },
    ])));
    afirmar("un viewer no escribe en la ficha", await lanza(() => registrarFicha(viewerA, proyectoId, [
      { campo: "notas", valor: "x", origen: "manual", documentoId: null, pagina: null, cita: null },
    ])));

    console.log("  Estatus");
    afirmar("otra organización no ve el estatus", (await estatusDeProyecto(ownerB, proyectoId)) === null);
    afirmar("otra organización no lo mueve", !(await cambiarEstatus(ownerB, proyectoId, "prospecto", "descartado", "x")));
    afirmar("un editor no lo mueve", await lanza(() => cambiarEstatus(editorA, proyectoId, "prospecto", "en_pausa", null), SinPermiso));
    afirmar("descartar sin motivo lo rechaza la base", await lanza(() => cambiarEstatus(ownerA2, proyectoId, "prospecto", "descartado", null)));
    afirmar("descartar con motivo", await cambiarEstatus(ownerA2, proyectoId, "prospecto", "descartado", "El terreno subió de precio"));
    afirmar("con el estatus anterior ya viejo no se pisa", !(await cambiarEstatus(ownerA2, proyectoId, "prospecto", "en_pausa", null)));
    afirmar("revivir y activar", await cambiarEstatus(ownerA2, proyectoId, "descartado", "activo", "Bajó el precio"));
    const [activado] = await db.select().from(proyectosInCanonico).where(eq(proyectosInCanonico.id, proyectoId));
    afirmar("al activarse sale de preinversión", activado?.fase === "desarrollo" && activado?.estatusPipeline === "activo");
    const historial = await historialDeEstatus(ownerA2, proyectoId);
    afirmar("la bitácora tiene alta + 2 cambios", historial.length === 3 && historial[0]?.a === "activo" && historial.at(-1)?.de === null);
    afirmar("otra organización no lee la bitácora", (await historialDeEstatus(ownerB, proyectoId)).length === 0);
    const ficha2 = await fichaVigente(ownerA2, proyectoId);
    afirmar("revivir no pierde la ficha", ficha2.length === 2);
  } finally {
    await desmontar();
  }
  console.log(fallas === 0 ? "\n  Todo en verde.\n" : `\n  ${fallas} falla(s).\n`);
  process.exit(fallas === 0 ? 0 : 1);
}

main().catch(async (error) => {
  console.error(error);
  await desmontar().catch(() => undefined);
  process.exit(1);
});
