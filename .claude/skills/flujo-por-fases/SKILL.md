---
name: flujo-por-fases
description: Flujo obligatorio para cualquier cambio de código en la Plataforma Riberalta (feature nueva, proyecto nuevo, fix de más de un archivo, migración). Plan maestro por fases en docs/tareas, Sonnet implementa cada fase, Opus revisa cada fase, y la sesión principal hace la evaluación final. Úsalo siempre que el usuario pida cambios, agregar algo o integrar algo a la plataforma.
---

# Flujo por fases — Plataforma Riberalta

Este es el flujo que Alberto pidió (3-dic-2026) para **todo cambio**. CLAUDE.md
sigue mandando: si algo aquí choca con CLAUDE.md, gana CLAUDE.md.

Cambios triviales (un archivo, una línea, un typo) se hacen directo, sin fases,
pero igual en rama y con las pruebas de CLAUDE.md §"Cómo se trabaja aquí" 3.

## Paso 0 · Entender y preguntar

1. Leer CLAUDE.md, el código que se toca y la fuente (artifact, Excel, issue).
2. Juntar **todas** las dudas que cambian el plan y hacerlas en **una** ronda
   (AskUserQuestion, máximo 4). Lo que tiene un default razonable no se pregunta:
   se decide y se anota en el plan.

## Paso 1 · Plan maestro

1. Rama `plan/NNN-nombre` (nunca `main`).
2. `docs/tareas/NNN_nombre.md` (NNN = siguiente número de task; buscar el mayor
   "task 0NN" citado en el código). Secciones:
   1. Qué · 2. Por qué así · 3. Estado de partida (verificado, con fecha) ·
   4. Preguntas abiertas · 5. Fases · 6. Archivos que cambian · 7. Bitácora.
3. Cada fase lleva: objetivo, archivos, reglas de CLAUDE.md que toca, **pruebas
   exactas** y **"Hecho cuando"** verificable. Fases chicas: una fase = un PR
   revisable en una sentada.
4. Fase 0 (preparación: reservas de migración en `NUMERACION.md`, datos a
   `salida/`) y la fase final (evaluación) las hace la sesión principal.
5. **Una persona aprueba el plan antes de la Fase 1.** Sin aprobación, no hay código.

## Paso 2 · Por cada fase: Sonnet implementa

Lanzar con la herramienta Agent, `model: "sonnet"`, `subagent_type: "general-purpose"`.
Una fase a la vez (las fases suelen depender unas de otras). El brief incluye:

- Ruta del plan y número de fase; copiar su objetivo, archivos y "Hecho cuando".
- Rama de la fase: `fase-NNN-N-nombre`, creada desde la rama anterior.
- Recordatorios duros: leer CLAUDE.md completo; no importar `@/lib/db` fuera de
  la lista; toda lectura por `lib/db/alcance.ts`; ninguna cifra calculada fuera
  de `lectura.*`; nada de datos de clientes en archivos versionados; no tocar
  producción, no push a `main`, no merge; no desactivar pruebas ni reglas de lint.
- Antes de terminar: `npm run typecheck && npm run lint && npm run pruebas:puras
  && npm run build` + las pruebas propias de la fase; commits en español
  (`tipo: descripción`) con la línea de coautoría de la sesión.
- Debe devolver: commits hechos, pruebas corridas con su resultado, lo que no
  pudo verificar y por qué, y desviaciones del plan.

## Paso 3 · Por cada fase: Opus revisa

Lanzar Agent con `model: "opus"`, `subagent_type: "general-purpose"`, **solo
lectura** (el brief lo dice: no edita archivos, no hace commits). Revisa
`git diff <base-de-la-fase>..HEAD` contra:

1. El "Hecho cuando" de la fase, punto por punto.
2. Las 8 reglas duras de CLAUDE.md (en especial 1, 2, 5 y 7).
3. Correctitud: bordes (nulos, proyecto sin datos, unidad sin geometría),
   tipos, accesibilidad, errores silenciosos.
4. Que las pruebas prueben algo (una prueba que no puede fallar no cuenta).

Devuelve hallazgos con archivo:línea, severidad (`bloquea` / `importante` /
`menor`) y escenario de falla concreto.

**Ciclo:** hallazgos `bloquea` o `importante` → de vuelta a Sonnet (mismo agente
por SendMessage) → Opus revisa de nuevo. Máximo **2 vueltas**; si sigue
habiendo bloqueos, parar y preguntarle a la persona.

## Paso 4 · Cerrar la fase

- Actualizar la bitácora (§7 del plan): rama, PR, resultado de la revisión.
- Abrir el PR de la fase **solo si la persona lo pidió** o ya aprobó ese paso;
  nunca merge.
- Avisar a la persona en 2–3 líneas y seguir con la siguiente fase, salvo que
  la fase toque producción (eso siempre espera un "sí" explícito).

## Paso 5 · Evaluación final (sesión principal, no subagente)

1. Rama integrada con todas las fases.
2. `npm run typecheck`, `lint`, `pruebas:puras`, `build`; `pruebas:alcance` y
   `datos:validar` donde se puedan correr (si no, decir dónde corren: CI).
3. `/code-review high` sobre el diff completo.
4. Probar la app de verdad (skill `run` / navegador): las pantallas nuevas y
   las que se tocaron, sin errores de consola, con un usuario con alcance y
   otro sin alcance.
5. Cifras de control de la fuente contra la plataforma, al centavo, si hay dinero.
6. Informe: qué funciona, qué no se pudo verificar y por qué, qué sigue.

## Nunca, en ningún paso

Lo de CLAUDE.md §"Lo que nunca haces…": aplicar SQL o correr `sembrar-*`/`subir-*`
en producción, push a `main`, merge, tocar variables de Vercel o llaves de
Supabase, apagar pruebas o lint. Un subagente tampoco.
