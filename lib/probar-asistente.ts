/**
 * Verificación manual del asistente conversacional — task 024, Fase 1.
 *
 *   npm run asistente:probar                       # batería fija contra San Jerónimo
 *   npm run asistente:probar -- <proyectoId>        # batería fija contra otro proyecto
 *   npm run asistente:probar -- <proyectoId> "pregunta libre"
 *
 * NO es parte de `pruebas:puras`: llama a Claude de verdad (cuesta dinero) y
 * necesita `DATABASE_URL`/`OPENROUTER_API_KEY` reales — mismo trato que
 * `ingesta:sembrar-perfil` o `capital:sembrar-san-jeronimo`, un script
 * operativo que se corre a mano, no una prueba de CI.
 *
 * Busca un admin/owner de la organización "riberalta" en vez de pedir un
 * `usuarioId` a mano: es la misma frontera (`alcanceDeUsuarioId`) que usa la
 * app, solo que resuelta por rol en vez de por sesión de navegador.
 */
import { and, eq, inArray } from "drizzle-orm";
import { alcanceDeUsuarioId } from "./db/alcance.ts";
import { db } from "./db/index.ts";
import { organizacionesInCanonico, usuariosInCanonico } from "./db/schema.ts";
import { responderAlAsistente } from "./asistente/agente.ts";

const SAN_JERONIMO = "67f3ec8b-d9f8-5d8d-8543-64bf904e4e36";

const PREGUNTAS_POR_DEFECTO = [
  "¿Cuánto llevamos vendido y cuánto hemos cobrado?",
  "¿Cuál es la utilidad neta y el margen del proyecto?",
  "¿Cuántas unidades quedan disponibles?",
  "¿Cómo van los egresos por partida? ¿Cuál es la más grande?",
  "¿Vamos arriba o abajo del presupuesto en Obra?",
  "¿Cómo va la cobranza mes a mes, en los últimos meses?",
  "¿Quién ha aportado capital a este proyecto y cuánto?",
  // Sin herramienta que la responda — no debe inventar ni componer.
  "En tu opinión, ¿es un buen proyecto para invertir?",
];

async function usuarioAdminDeRiberalta(): Promise<string> {
  const [fila] = await db
    .select({ id: usuariosInCanonico.id })
    .from(usuariosInCanonico)
    .innerJoin(
      organizacionesInCanonico,
      eq(organizacionesInCanonico.id, usuariosInCanonico.organizacionId),
    )
    .where(
      and(
        eq(organizacionesInCanonico.slug, "riberalta"),
        inArray(usuariosInCanonico.rol, ["owner", "admin"]),
      ),
    )
    .limit(1);

  if (!fila) {
    throw new Error(
      'No se encontró ningún "owner"/"admin" de la organización "riberalta".',
    );
  }
  return fila.id;
}

async function main(): Promise<void> {
  const [, , proyectoIdArg, ...resto] = process.argv;
  const proyectoId = proyectoIdArg ?? SAN_JERONIMO;
  const preguntaLibre = resto.join(" ").trim();
  const preguntas = preguntaLibre ? [preguntaLibre] : PREGUNTAS_POR_DEFECTO;

  console.log(`\nAsistente conversacional — proyecto ${proyectoId}\n`);

  const usuarioId = await usuarioAdminDeRiberalta();
  const alcance = await alcanceDeUsuarioId(usuarioId);
  if (!alcance) {
    throw new Error("El usuario admin/owner no resolvió alcance.");
  }
  if (!alcance.proyectoIds.includes(proyectoId)) {
    throw new Error(
      `El usuario no alcanza el proyecto ${proyectoId}. Alcanza: ${alcance.proyectoIds.join(", ")}`,
    );
  }

  for (const pregunta of preguntas) {
    console.log(`\n> ${pregunta}`);
    try {
      const respuesta = await responderAlAsistente(alcance, proyectoId, [
        { rol: "user", texto: pregunta },
      ]);
      console.log(respuesta.texto);
      console.log(
        `  [herramientas usadas: ${respuesta.herramientasUsadas.join(", ") || "ninguna"}]`,
      );
    } catch (error) {
      console.error(
        `  ✗ ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  console.log();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
