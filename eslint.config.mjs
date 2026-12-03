import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

/**
 * 🚨 El tercer candado de la frontera de alcance — task 019 §8.
 *
 * Los otros dos —la marca privada de `Alcance` y que `seleccionarDe()` ponga el
 * `where` por dentro— viven en los tipos. Este vive aquí porque TypeScript no
 * tiene visibilidad por módulo: no hay forma de decir "exportado, pero solo para
 * mis vecinos". `npx eslint app components lib` está en la batería, así que
 * falla igual que un error de compilación.
 *
 * ---------------------------------------------------------------------------
 * ⚠️ POR QUÉ ESTO SE COMPONE Y NO SE ESCRIBE EN DOS BLOQUES
 * ---------------------------------------------------------------------------
 * En flat config, **volver a declarar una regla la reemplaza; no se suman las
 * opciones.** La versión anterior tenía las dos restricciones en dos bloques,
 * y cuando el segundo pasó de `app/**` a `**​/*.ts` **borró el candado del
 * cliente crudo en todo el repo** — sin un solo error de lint que lo delatara.
 * Lo detectó `eslint --print-config`, no la lectura del archivo.
 *
 * De ahí que las restricciones sean constantes que cada bloque compone entera.
 * Un bloque que necesita relajar una tiene que volver a listar la otra.
 */

/**
 * El cliente crudo de Drizzle conecta con el rol `postgres`, que tiene
 * `rolbypassrls`: un `db.select()` a secas no lo filtra nadie y devuelve todas
 * las organizaciones.
 *
 * ⚠️ Va con `regex` y no con `group`. `group` usa semántica tipo gitignore, así
 * que un glob de dos asteriscos sobre `lib/db` también atrapa
 * `@/lib/db/alcance` y `@/lib/db/schema`, que son justamente los dos que hay
 * que permitir — y la negación no los vuelve a incluir.
 *
 * El regex cubre las tres formas del mismo import, y las tres se colaron en
 * alguna versión de esta regla:
 *
 *   `@/lib/db`        la del alias
 *   `../db`           la relativa, sin la palabra `lib`, así que anclar en
 *                     `lib/db$` no la agarraba
 *   `../db/index.ts`  la relativa con extensión, que es la que obliga el arnés
 *                     de node
 */
const CLIENTE_CRUDO = {
  regex: "(^|/)(lib/)?db(/index(\\.ts)?)?$",
  message:
    "El cliente crudo de Drizzle evita RLS. Usa seleccionarDe() o contarEn() " +
    "de @/lib/db/alcance, que aplican la frontera de organización y proyecto. " +
    "Ver task 019 §8.",
};

/**
 * `alcanceDeUsuarioId(id)` deriva el alcance de la base, así que no puede
 * conceder de más; lo que sí permite es preguntar por OTRO usuario. Donde el id
 * pueda venir de una petición, eso es suplantación.
 */
const ALCANCE_POR_ID = {
  name: "@/lib/db/alcance",
  importNames: ["alcanceDeUsuarioId"],
  message:
    "El alcance sale de la sesión, no de un id suelto: usa requiereSesion() " +
    "de @/lib/usuario. Ver task 019 §8.",
};

/** Arma la opción de la regla con las restricciones que se le pasen. */
function restringir({ clienteCrudo = true, alcancePorId = true } = {}) {
  return [
    "error",
    {
      paths: alcancePorId ? [ALCANCE_POR_ID] : [],
      patterns: clienteCrudo ? [CLIENTE_CRUDO] : [],
    },
  ];
}

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Artefactos derivados de `npm run db:pull` (task 019). No se editan a
    // mano, así que lintarlos solo produce avisos que nadie puede atender sin
    // romper la regla de que el esquema se regenera, no se corrige.
    "lib/db/schema.ts",
    "lib/db/relations.ts",
    // 🚨 `Desarrollo/` no es código de este proyecto y lintarlo rompía el
    // candado.
    //
    // `ref_repos/` (clones de referencia, ya no vienen en este repo) traían sus
    // propios `import { db } from "@/lib/drizzle/db"`, que esta misma regla
    // marca como error. Resultado: `npm run lint` salía con **122 errores
    // ajenos**, todos permanentes y ninguno atendible.
    //
    // Y ese era el problema real, no el ruido: el tercer candado de la frontera
    // (task 019 §8) vale porque `npm run lint` falla. Con el comando rojo de
    // base, un `import { db }` nuevo en `app/` se pierde entre 122 errores
    // preexistentes y los tres candados se saltan a la vez. `tsconfig.json` ya
    // excluía `Desarrollo/`; esto lo alinea.
    "Desarrollo/**",
  ]),

  // Lo normal: las dos restricciones puestas.
  {
    files: ["**/*.ts", "**/*.tsx"],
    rules: { "no-restricted-imports": restringir() },
  },

  //
  // Lo que sigue es la lista COMPLETA de módulos autorizados a hablar con la
  // base sin pasar por la frontera. Agregarle uno tiene que ser un diff visible
  // en este archivo, que es justamente el punto.
  //
  // `seleccionarDe()` solo cubre las vistas de `lectura`, que son las únicas con
  // `proyecto_id`. Una consulta a una tabla de `canonico` tiene que escribir su
  // propio filtro, y por eso pasa por revisión en vez de por un helper.
  //

  // La frontera misma y el cliente que envuelve.
  {
    files: ["lib/db/**/*.ts"],
    rules: { "no-restricted-imports": restringir({ clienteCrudo: false }) },
  },

  // Lee `canonico.usuarios` por el id que YA validó el JWT, y es el único sitio
  // del producto que puede llamar a `alcanceDeUsuarioId`.
  {
    files: ["lib/usuario.ts"],
    rules: { "no-restricted-imports": "off" },
  },

  // Lee `canonico.proyectos` acotado por `alcance.proyectoIds`. Necesita el
  // cliente crudo, pero NO puede resolver alcances por id. Task 013 Fase 1/2
  // lo extendió con el roster de usuarios y las escrituras de equipo —mismo
  // motivo, `canonico.usuarios`/`proyecto_acceso` tampoco son `TablaAcotable`.
  {
    files: ["lib/queries/tenancy.ts"],
    rules: { "no-restricted-imports": restringir({ clienteCrudo: false }) },
  },

  // Los catálogos del tenant (task 013 Fase 3) — `cuentas`/`cuenta_alias`/
  // `partidas`/`terceros`/`ingesta.reglas_ruteo` — tienen `organizacion_id`
  // y no `proyecto_id`: son del tenant, no de un proyecto. Ninguno es
  // `TablaAcotable`, mismo motivo y mismo patrón que `tenancy.ts`.
  {
    files: ["lib/queries/catalogos.ts"],
    rules: { "no-restricted-imports": restringir({ clienteCrudo: false }) },
  },

  // `canonico.telegram_vinculaciones`/`telegram_consultas` (task 037,
  // migración 035) — identidad/auditoría, no `TablaAcotable`: sin
  // `proyectoId` la primera, y la segunda lo guarda como dato en vez de
  // acotar por él. Nunca resuelve un `Alcance` aquí, por eso no necesita
  // `alcancePorId: false` — mismo patrón que `tenancy.ts`/`catalogos.ts`.
  {
    files: ["lib/queries/telegram.ts"],
    rules: { "no-restricted-imports": restringir({ clienteCrudo: false }) },
  },

  // `canonico.asistente_instrucciones` (task 038, migración 036) — el
  // bloque de tono editable, por organización. No es `TablaAcotable`
  // (organización, no proyecto), mismo patrón que `telegram.ts` arriba.
  {
    files: ["lib/queries/asistente-instrucciones.ts"],
    rules: { "no-restricted-imports": restringir({ clienteCrudo: false }) },
  },

  // Task 065: crear un proyecto y cambiarle el estatus tocan `canonico.proyectos`,
  // la raíz del alcance, que no es `TablaAcotable`. La frontera a mano está
  // documentada en el encabezado del archivo (rol owner/admin, organización del
  // alcance, `where` por id y organización).
  {
    files: ["lib/queries/proyectos-nuevos.ts"],
    rules: { "no-restricted-imports": restringir({ clienteCrudo: false }) },
  },

  // Los arneses consultan sin frontera a propósito: es como miden que la
  // frontera hace algo (ver el bloque 7 de `pruebas-alcance.ts`).
  {
    files: ["lib/pruebas-*.ts"],
    rules: { "no-restricted-imports": "off" },
  },

  // Sembrar un perfil de mapeo (task 009 Task 2.3, task 022 Fase A) escribe
  // `ingesta.perfiles_mapeo`, que no tiene `proyecto_id` y por eso no es
  // `TablaAcotable`: ninguna de las seis puertas la puede escribir. Es trabajo
  // de operador de confianza fuera del ciclo petición-respuesta —el mismo tipo
  // de herramienta que `db/aplicar.sh`—, no una Server Action de cara al
  // usuario. Ver el encabezado de `lib/sembrar-perfil-mapeo.ts`.
  {
    files: ["lib/sembrar-perfil-mapeo.ts"],
    rules: { "no-restricted-imports": "off" },
  },

  // Sembrar la foto inicial de un proyecto (task 023 A.2) SÍ es
  // `TablaAcotable` (`proforma_parametrico` tiene `proyecto_id`), así que
  // escribe por `seleccionarEn()`/`insertarEn()` normales — no necesita el
  // cliente crudo para eso. Lo que sí necesita, igual que
  // `alcance-de-corrida.ts`, es `alcanceDeUsuarioId()`: es un script de
  // operador sin sesión HTTP, y resuelve el alcance de un id que él mismo
  // busca (el owner/admin activo de la organización), no de una petición.
  // El cliente crudo solo se usa antes de tener ese `Alcance` — para
  // encontrar la organización, el proyecto y el operador por sus slugs/rol.
  {
    files: ["lib/sembrar-proforma.ts"],
    rules: {
      "no-restricted-imports": restringir({
        clienteCrudo: false,
        alcancePorId: false,
      }),
    },
  },

  // Sembrar el inventario de unidades de San Jerónimo (task 013 Fase 6,
  // 3-sep-2026) — mismo trato que `sembrar-proforma.ts`: `unidades` y
  // `unidades_venta` SÍ son `TablaAcotable`, así que se escriben por
  // `insertarEn()` normal. El cliente crudo solo hace falta antes de tener
  // el `Alcance` (buscar organización/proyecto/operador por slug/rol) y para
  // dos tablas que no son `TablaAcotable`: `terceros` (solo tiene
  // `organizacion_id`, no `proyecto_id` — mismo motivo que en
  // `catalogos.ts`) y `unidad_venta_componente` (tabla puente, sin columnas
  // propias de organización/proyecto).
  // Sembrar los datos complementarios de San Jerónimo (presupuesto, plan de
  // pagos, contrato de obra, avance de obra, licencias — task 013 Fase 6,
  // 3-sep-2026) — mismo trato: las cinco tablas destino SÍ son
  // `TablaAcotable`, escriben por `insertarEn()`. El cliente crudo solo
  // hace falta antes de tener el `Alcance` (organización/proyecto/operador
  // por slug) y para `partidas`/`terceros`, catálogos sin `proyecto_id`.
  {
    files: ["lib/sembrar-datos-complementarios-san-jeronimo.ts"],
    rules: {
      "no-restricted-imports": restringir({
        clienteCrudo: false,
        alcancePorId: false,
      }),
    },
  },

  {
    files: ["lib/sembrar-inventario-san-jeronimo.ts"],
    rules: {
      "no-restricted-imports": restringir({
        clienteCrudo: false,
        alcancePorId: false,
      }),
    },
  },

  // Alta de un proyecto nuevo desde un JSON de onboarding (task 041,
  // 12-oct-2026). Las unidades se escriben por `insertarEn()`; el cliente
  // crudo solo hace falta para lo que no es `TablaAcotable`: resolver la
  // organización y el operador, crear la fila de `proyectos` (la raíz del
  // alcance), los terceros compradores y el puente `unidad_venta_componente`.
  // Task 042 suma los complementos (presupuesto, plan de pagos, ligar pagos;
  // `partidas` es catálogo de organización) y el módulo común de ambos.
  {
    files: [
      "lib/sembrar-proyecto-desde-json.ts",
      "lib/sembrar-complementos-desde-json.ts",
      "lib/sembrar-comun.ts",
      "lib/subir-expediente-desde-manifiesto.ts",
      "lib/subir-documentos-desde-manifiesto.ts",
      "lib/subir-portada.ts",
      "lib/subir-mosaico.ts",
      "lib/subir-imagen-de-proyecto.ts",
      // Task 054: corrige cuentas de Águilas en una transacción con SQL acotado
      // a mano por organización y proyecto (cerrar_version + insert con
      // reemplaza_a, igual que ingesta.aplicar_corrida); las puertas no abren
      // transacciones.
      "lib/corregir-caja-aguilas.ts",
      // Task 057: carga el calendario pactado completo en una transacción
      // (cerrar_version de lo vigente + insert), mismo patrón que el de arriba.
      "lib/cargar-pactado-desde-hoja.ts",
    ],
    rules: {
      "no-restricted-imports": restringir({
        clienteCrudo: false,
        alcancePorId: false,
      }),
    },
  },

  // Sembrar el cap table de San Jerónimo (task 032 Fase 2, 5-sep-2026) —
  // mismo trato: `inversionistas` SÍ es `TablaAcotable`, se escribe por
  // `insertarEn()`. El cliente crudo solo hace falta antes de tener el
  // `Alcance` (organización/proyecto/operador por slug/rol) y para crear los
  // ocho terceros nuevos del roster: `terceros` no tiene `proyecto_id`, mismo
  // motivo que en `sembrar-datos-complementarios-san-jeronimo.ts`.
  {
    files: ["lib/sembrar-capital-san-jeronimo.ts"],
    rules: {
      "no-restricted-imports": restringir({
        clienteCrudo: false,
        alcancePorId: false,
      }),
    },
  },

  // Verificar el asistente conversacional (task 024, Fase 1) — mismo trato
  // que `sembrar-proforma.ts`: es un script de operador sin sesión HTTP, y
  // el cliente crudo solo se usa para encontrar un owner/admin de
  // "riberalta" por rol, antes de resolver su `Alcance` de verdad con
  // `alcanceDeUsuarioId()`. No escribe nada — solo lee, vía las mismas
  // funciones de `lectura.ts` que usa el catálogo de herramientas.
  {
    files: ["lib/probar-asistente.ts"],
    rules: {
      "no-restricted-imports": restringir({
        clienteCrudo: false,
        alcancePorId: false,
      }),
    },
  },

  // El orquestador de la corrida (task 022 Fase A) necesita el cliente crudo
  // en dos puntos concretos, cada uno con su propia justificación escrita en
  // el archivo: (1) leer `ingesta.perfiles_mapeo`, que no es `TablaAcotable`
  // (mismo motivo que `sembrar-perfil-mapeo.ts`); (2) marcar una corrida como
  // `error` cuando `alcanceDeCorrida()` no pudo resolver un `Alcance` — no
  // hay a nombre de quién escribir, y es telemetría de proceso, no un hecho
  // financiero, igual que el barrido de `pg_cron` (task 009 §8); y (3) borrar
  // los renglones de un reintento — brecha conocida y señalada en el código:
  // no existe una puerta `eliminarEn()` todavía. Todo lo demás en este
  // archivo SÍ pasa por `seleccionarEn()`/`insertarEn()`/`actualizarEn()`.
  {
    files: ["lib/ingesta/extractor.ts"],
    rules: { "no-restricted-imports": restringir({ clienteCrudo: false }) },
  },

  // El barrido de `pg_cron` (task 009 §8) corre sin sesión de usuario y sin
  // `Alcance` — es la excepción que el propio task sanciona: "mientras solo
  // reencole... no escribe hechos y puede vivir sin Alcance". Ver el
  // encabezado de `lib/ingesta/barrido.ts`.
  {
    files: ["lib/ingesta/barrido.ts"],
    rules: { "no-restricted-imports": restringir({ clienteCrudo: false }) },
  },

  // El worker de ingesta resuelve el Alcance de quien subió el archivo, no de
  // una sesión — task 009 §8, task 022 Fase A. Necesita el cliente crudo
  // (leer `documentos.subido_por` ANTES de tener un Alcance que pasarle a
  // `seleccionarEn()`) y necesita `alcanceDeUsuarioId()`: el worker no tiene
  // sesión, así que `requiereSesion()` no le sirve, y este es el único otro
  // sitio del producto donde derivar un alcance por id no es suplantación —
  // el id sale de la fila del documento, nunca de la petición que dispara la
  // corrida.
  {
    files: ["lib/ingesta/alcance-de-corrida.ts"],
    rules: {
      "no-restricted-imports": restringir({
        clienteCrudo: false,
        alcancePorId: false,
      }),
    },
  },

  // El webhook de Telegram (task 037, Fase 3) no tiene sesión HTTP —
  // Telegram llama directo, sin cookies — así que resuelve identidad desde
  // el `chat_id` (`vinculacionDeChatId()`) y de ahí deriva el `Alcance` con
  // `alcanceDeUsuarioId()`, igual que `alcance-de-corrida.ts`. Sí necesita el
  // candado del cliente crudo (`clienteCrudo: true`, el default): esta ruta
  // nunca importa `@/lib/db` directo, todo el acceso a base pasa por
  // `lib/queries/telegram.ts`, que ya tiene su propio override.
  {
    files: ["app/api/telegram/webhook/route.ts"],
    rules: { "no-restricted-imports": restringir({ alcancePorId: false }) },
  },

  // `perfilDeCorrida()` (task 022 Fase D.1) lee `ingesta.perfiles_mapeo`
  // solo para mostrar nombre y versión en el encabezado de la corrida — esa
  // tabla no tiene `proyecto_id` (mismo motivo que `sembrar-perfil-mapeo.ts`),
  // así que ninguna de las seis puertas la alcanza. Acotada a mano por
  // `organizacion_id = alcance.organizacionId`, y el `perfilId` que recibe
  // siempre sale de una corrida que `corridaPorId()` ya verificó en el
  // alcance del llamador, nunca de un parámetro de ruta.
  {
    files: ["lib/queries/ingesta.ts"],
    rules: { "no-restricted-imports": restringir({ clienteCrudo: false }) },
  },

  // `simularCorrida()`/`promoverCorrida()` (task 022 Fase C/D) llaman a las
  // funciones SQL `ingesta.simular_corrida`/`promover_corrida` — no son
  // lecturas ni escrituras de una `TablaAcotable`, son funciones, así que
  // ninguna de las seis puertas aplica. El candado real vive en la Server
  // Action que las llama (`app/actions/ingesta.ts`): verifica con
  // `corridaPorId()` (que sí pasa por `seleccionarEn()`) que la corrida está
  // en el alcance del usuario ANTES de llamar aquí — este módulo confía en el
  // `corridaId` que recibe, exactamente como `insertarEn()` confía en el
  // `Alcance` ya resuelto. Ver el encabezado de `db/026_promocion_y_
  // simulacion.sql` para por qué estas funciones no pueden autenticar por sí
  // solas (`auth.uid()` es siempre null bajo esta conexión).
  {
    files: ["lib/ingesta/promocion.ts"],
    rules: { "no-restricted-imports": restringir({ clienteCrudo: false }) },
  },

  // La carga libre de documentos (task 062) reemplaza los renglones de su
  // corrida al leer y al "Guardar correcciones": el mismo borrado crudo que
  // `extractor.ts` (sin puerta `eliminarEn()`, brecha documentada allá),
  // acotado por corrida Y organización. Todo lo demás pasa por las puertas.
  {
    files: ["lib/documentos-libres/procesar.ts"],
    rules: { "no-restricted-imports": restringir({ clienteCrudo: false }) },
  },
]);

export default eslintConfig;
