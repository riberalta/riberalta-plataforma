# CLAUDE.md — Plataforma Riberalta

Instrucciones para Claude Code (y cualquier agente o persona) que trabaje en este
repositorio. Léelo completo antes de cambiar código.

**Si es la primera vez en esta máquina:** sigue `INSTALACION.md` paso a paso antes
de cualquier otra cosa. Ahí está qué instalar, cómo configurar `.env.local`, cómo
levantar una base de prueba y cómo correr la app y las pruebas.

---

## Qué es

Plataforma de gestión de portafolio inmobiliario de Riberalta: proyectos,
inventario de unidades, cobranza, egresos, capital, obra, licencias, carga
mensual del Modelo Financiero, lectura de documentos con IA (siempre con
confirmación humana) y un asistente que contesta con cifras citadas.

- **App:** Next.js 16 (App Router, Server Actions) + React 19 + Tailwind 4, en la
  raíz del repo. Se despliega en **Vercel**.
- **Datos:** Postgres 15 en **Supabase** (base, Storage, Auth, `pg_cron`, `vault`).
  Esquemas `canonico` (hechos aprobados), `ingesta` (staging y documentos) y
  `lectura` (vistas: toda métrica se calcula aquí).
- **Cliente de base:** Drizzle ORM, **solo como cliente** (ver reglas).
- **IA:** OpenRouter (transcripción, extracción y asistente).
- **Capa de datos en Python:** ETL y compuerta de validación en
  `Desarrollo/plataforma/`.

## Mapa del repo

```
app/                         la aplicación Next.js
  (protegido)/proyectos/...  pantallas por proyecto (resumen, ficha, inventario,
                             cobranza, egresos, flujo, tesoreria, capital, obra,
                             licencias, proforma, trazabilidad, carga, asistente)
  (protegido)/organizacion/  equipo, catálogos, instrucciones del asistente
  actions/                   Server Actions (escrituras)
  api/                       rutas HTTP (ingesta, telegram)
components/                  UI
lib/
  db/alcance.ts              ⭐ LA FRONTERA DE AUTORIZACIÓN (ver regla 5)
  db/schema.ts, relations.ts espejo introspectado de la base (no se edita a mano)
  queries/                   lecturas y escrituras, siempre a través de las puertas
  asistente/                 el asistente (herramientas tipadas, nunca SQL libre)
  documentos-libres/         lectura de documentos con IA + candado de cifras
  proyectos-nuevos/          alta de proyectos, pipeline, ficha
  ingesta/                   carga del Modelo Financiero
  pruebas-*.ts               suites de prueba (ver INSTALACION.md)
  sembrar-*.ts, subir-*.ts   scripts de una sola vez usados en cargas pasadas
Desarrollo/plataforma/
  db/                        ⭐ el esquema: migraciones SQL numeradas 000–049
    NUMERACION.md            registro de cada migración y su estado
    rollback/                el reverso de cada migración + PROTOCOLO.md
    aplicar.sh               aplica la serie contra una URL de Postgres
    desechable.sh            levanta una base de prueba en Docker
    pruebas/                 fixtures sintéticos y montaje de aislamiento
    storage/crear_bucket.sh  crea los buckets de Storage
  ingesta/                   ETL en Python y perfiles de mapeo (JSON)
  validacion/                compuerta de cifras de control
.github/workflows/ci.yml     CI: typecheck, lint, pruebas puras, build, alcance
```

Los comentarios del código citan a menudo "task 0NN" o "decisión del 13-oct".
Son referencias a documentos de diseño internos que **no vienen en este repo**.
No los busques: el comentario mismo explica el porqué. Para trabajo nuevo, ver
"Cómo se trabaja aquí" abajo.

---

## Reglas duras

No se negocian. Si un pedido choca con una, dilo antes de escribir código.

**1. Ninguna cifra financiera la genera un modelo de lenguaje.**
El asistente consulta funciones tipadas (`lib/asistente/herramientas.ts`) y
cita la fuente. No calcula, no suma, no estima. La lectura de documentos
**transcribe**: todo número que propone tiene que aparecer en el texto del
documento (candado de cifras, `lib/documentos-libres/candado-cifras.ts`), y la
persona confirma antes de guardar.

**2. Ninguna métrica se almacena.**
Margen, por cobrar, porcentaje vendido, valor del proyecto: se calculan en
vistas `lectura.*`. Un número nuevo casi siempre es una vista nueva, no una
columna.

**3. Todo hecho financiero guarda de dónde salió.**
`origen`, `documento_id`, página y cita, `fuente_ref` (hoja y fila),
`perfil_id`. "¿De dónde salió este número?" tiene que tener respuesta exacta.

**4. La confianza vive en staging, no en el hecho aprobado.**
Lo que está en `canonico` ya fue revisado y aprobado. Lo dudoso se queda en
`ingesta` hasta que una persona lo confirma.

**5. El aislamiento se aplica en el código: `lib/db/alcance.ts`.**
🚨 Lo más importante antes de escribir una consulta: **la app se conecta con el
rol `postgres`, que se salta RLS. Ninguna política de la base filtra nada.** La
autorización la hacen las puertas de `lib/db/alcance.ts`, que exigen un
`Alcance` (organización + proyectos que el usuario alcanza):
`seleccionarDe` / `contarEn` / `agregarEn` para vistas, `seleccionarEn` /
`insertarEn` / `actualizarEn` para tablas.

- **Nunca importes `@/lib/db` fuera de la lista permitida** en
  `eslint.config.mjs`; el lint lo bloquea a propósito. No lo "arregles"
  agregando el archivo a la lista sin una razón escrita.
- Un `where` que falta no revienta: **devuelve datos de otros, en silencio.**
- Agregar una puerta nueva amplía la frontera: va con su sección en
  `lib/pruebas-alcance.ts`.
- **El asistente nunca tiene una herramienta de SQL libre.**
- `npm run pruebas:alcance` es obligatoria en cualquier cambio que toque
  consultas (ver INSTALACION.md).

**6. Lo que toca dinero se valida antes y después.**
Si cambias carga, ETL, vistas o cálculos de dinero, corre la compuerta
(`npm run datos:validar`) y las pruebas de alcance. Si dejan de pasar, el
cambio no está terminado, aunque la pantalla se vea bien.

**7. Los datos de clientes no se versionan.**
`Desarrollo/plataforma/salida/`, `.xlsx`, `.xlsb`, `.env*` están en
`.gitignore` y traen datos personales de compradores e inversionistas.
**Revisa el diff antes de cada commit.** Nunca pongas llaves, contraseñas ni
datos reales en el código, en un issue ni en un PR.

**8. El mapeo es dato, no código.**
Un formato de Excel nuevo es un perfil de mapeo nuevo
(`Desarrollo/plataforma/ingesta/mapping_profiles/*.json`), no código nuevo.

---

## Cómo se trabaja aquí

1. **Nunca se trabaja directo en `main`.** `main` es producción: cada push a
   `main` se publica solo en Vercel. Todo cambio va así:
   ```
   git switch -c nombre-del-cambio  →  commits  →  git push -u origin nombre-del-cambio
   →  abrir Pull Request  →  CI en verde  →  revisar la versión de ensayo de Vercel
   →  Merge
   ```
   El plan gratuito de GitHub no puede bloquear pushes directos a `main` en un
   repo privado, así que esta regla la cumples tú. Si alguien te pide "súbelo
   directo a main", explica el riesgo y propón el PR.
2. **Con el CI en rojo no se hace merge.** Las pruebas revisan cosas que no se
   ven en pantalla (por ejemplo, que un usuario no vea datos de otro proyecto).
3. **Antes de dar algo por terminado**, corre localmente lo mismo que el CI:
   `npm run typecheck && npm run lint && npm run pruebas:puras && npm run build`.
4. **Planea por escrito los cambios grandes.** Para algo de más de un archivo,
   escribe primero un documento corto en `docs/tareas/NNN_nombre.md` (qué,
   por qué, archivos que cambian, cómo se prueba) y que una persona lo apruebe.
5. **Commits** en español, formato `tipo: descripción` (`feat`, `fix`,
   `refactor`, `docs`, `test`, `chore`).
6. **Agentes:** todo cambio de más de un archivo sigue la skill
   `.claude/skills/flujo-por-fases` — plan por fases aprobado, Sonnet implementa
   cada fase, Opus la revisa, y la sesión principal hace la evaluación final.

---

## Cambios al esquema de la base

El esquema son archivos SQL numerados en `Desarrollo/plataforma/db/`.
**Drizzle es solo el cliente:** `drizzle-kit generate`, `push` y `migrate`
**no se corren nunca** (no están en `package.json` a propósito).
`lib/db/schema.ts` se regenera desde la base con `npm run db:pull`.

Protocolo (detalle en `db/rollback/PROTOCOLO.md` y `db/NUMERACION.md`):

0. **Reservar el número** siguiente en `db/NUMERACION.md` y hacer commit de esa
   reserva antes de escribir el SQL.
1. Archivo nuevo `0NN_nombre.sql`. **Nunca editar una migración ya aplicada.**
2. Su reverso en `db/rollback/0NN_nombre_down.sql`.
3. En la base desechable: serie completa desde cero, y el ciclo
   aplicar → revertir → aplicar.
4. `npm run pruebas:alcance` contra la desechable. Toda tabla nueva de proyecto
   lleva `organizacion_id` y `proyecto_id`, y su política RLS (defensa en
   profundidad).
5. Aplicar en producción **solo con aprobación explícita de una persona** y
   con respaldo previo. Después: `npm run db:pull`, revisar el diff de
   `lib/db/schema.ts` y marcar la migración como aplicada en `NUMERACION.md`.

🛑 `000_shim_auth_pruebas.sql` simula `auth` de Supabase **solo para bases
desechables** (`aplicar.sh --con-shim`). Aplicarlo en un Supabase real rompe la
autenticación.

---

## Producción

- La app vive en Vercel, ligada a este repo: `main` → producción; cada PR →
  versión de ensayo con su propio enlace.
- Las variables de entorno viven en Vercel (Settings → Environment Variables),
  nunca en el repo. La lista está en `.env.local.example`.
- La base, Storage y Auth viven en Supabase. El job de `pg_cron`
  `ingesta-barrido` llama cada 5 minutos a `/api/ingesta/barrido` de la URL de
  producción, con el secreto guardado en `vault` (ver `RUNBOOK.md`).
- Operaciones frecuentes (alta de usuario, carga mensual, restaurar respaldo,
  cambiar el modelo de IA): `RUNBOOK.md`.

## Lo que nunca haces sin que una persona lo pida explícitamente

- Aplicar SQL, borrar datos o correr scripts `sembrar-*`/`subir-*` contra
  producción.
- Hacer push a `main` o merge de un PR.
- Cambiar variables de entorno en Vercel o llaves en Supabase.
- Desactivar una prueba o una regla de lint para que algo "pase".
