# 068 · Pasar Rubén Darío 71 y su fachada a producción

**Estado:** en curso. Pasos 0, 1 y 2 hechos el 14-dic-2026 (§9). Faltan el merge (paso 3) y los datos (pasos 4 y 5).
**Escrito:** 11-dic-2026, a pedido de Alberto ("súbelo al real").
**Depende de:** task 066 (rama `task-066-rd71-fachada`, terminada y probada en local).

> 🛑 Regla 7: este documento no lleva cifras de RD71. Los montos esperados de cada
> verificación están en `Desarrollo/plataforma/salida/rd71/068_cifras_esperadas.md`
> (no versionado). Las medidas reales de producción se anotan ahí, no aquí.

---

## 1 · Qué

Dejar en producción lo que hoy solo existe en la vista previa local:

- las migraciones **050, 051 y 052** (estatus de permuta, fachada, financiamiento);
- el **código** de la task 066 (fachada 2D/3D, RD71 en todas las pantallas, lector de la proforma del comité);
- los **datos de RD71**: proyecto, 37 unidades, plan de pagos y pagos recibidos, presupuesto, fachada con sus imágenes, los 875 egresos y la proforma del comité.

## 2 · Por qué así

- Cada paso que toca producción se para y espera el **sí** de una persona: es una operación sobre datos reales de compradores, y varias cosas no se deshacen solas.
- Primero el esquema, después el código, al final los datos. El código nuevo lee columnas que solo existen con las migraciones; y si RD71 aparece antes que el código nuevo, la versión vieja mostraría unidades `aportada` que no sabe interpretar.
- Todo lo que entra a producción ya pasó por la base local, con las mismas cifras (§6).

## 3 · Lo que bloquea hoy (antes del paso 1)

| # | Bloqueo | Quién lo resuelve |
|---|---|---|
| B1 | **El repo es público.** Se acordó no publicar ninguna rama hasta que sea privado. | Alberto: GitHub → Settings → *Change visibility* → Private. |
| B2 | **No hay acceso a la base de producción desde esta máquina.** `.env.local` solo trae `VERCEL_OIDC_TOKEN`. | Quien administra Supabase: compartir la URL del *session pooler* y las llaves. Van en un archivo **fuera del repo** (ej. `~/.config/riberalta/prod.env`, permisos 600), no en `.env.local`, para que ningún `npm run` las tome por accidente. |
| B3 | **El lector de la proforma no tiene commit.** `lib/sembrar-proforma.ts` (`--version comite`) está modificado sin commit en `task-066-rd71-fachada`. | Sesión principal, con el OK de Alberto. |
| B4 | **Variables de Vercel del ensayo.** Hay que saber si la versión de ensayo (*preview*) apunta a la base de producción o a otra. Si apunta a producción, el ensayo ya ve RD71 con datos reales. | Alberto: revisar en Vercel → Settings → Environment Variables. |

## 4 · Pasos

Cada paso termina con una verificación. **Si una verificación falla, se para y no se sigue.**

### Paso 0 · Lectura de producción (solo lectura)

No cambia nada. Sirve para saber de dónde se parte:

```sql
-- ¿Qué migraciones ya están? (debe llegar hasta la 049)
select to_regclass('canonico.fachadas');                 -- espera: null (051 no aplicada)
select enum_range(null::canonico.estatus_venta);         -- espera: sin 'aportada' (050 no aplicada)
-- ¿RD71 ya existe? (espera: 0 filas)
select id, slug from canonico.proyectos where slug = 'ruben_dario_71';
-- ¿El perfil de mapeo está activo y aprobado?
select nombre, version, activo, aprobado_por is not null from ingesta.perfiles_mapeo;
-- Medida de San Jerónimo ANTES de la 052 (se guarda la salida)
select proyecto_id, costo_total, utilidad_proyectada, margen_proyectado_pct
from lectura.v_resumen_proyecto where proyecto_id = '67f3ec8b-d9f8-5d8d-8543-64bf904e4e36';
```

También se corre la compuerta (`npm run datos:validar`) contra producción, para tener la línea base.

### Paso 1 · Respaldo

```bash
# esquema (sin datos personales)
pg_dump "$SESSION_POOLER_URL" --schema-only -n canonico -n ingesta -n lectura \
  -f ~/respaldos/riberalta-esquema-$(date +%F-%H%M).sql
# datos (trae PII: fuera del repo, permisos 600)
pg_dump "$SESSION_POOLER_URL" --schema=canonico --schema=ingesta --data-only -Fc \
  -f ~/respaldos/riberalta-datos-$(date +%F-%H%M).dump
```

**Verificación:** los dos archivos existen, pesan más de 0, y `pg_restore --list` lee el `.dump`.
Además, anotar la hora del último respaldo automático (Supabase → Database → Backups).

### Paso 2 · Migraciones 050 → 051 → 052

Una por una, con `ON_ERROR_STOP`. **Cada migración pide su propio OK**, con el resumen de `rollback/PROTOCOLO.md` §7:

```
Migración:            050_estatus_aportada / 051_fachada_proyecto / 052_financiamiento_y_forma_pago
Aplicada en la base:  NO (confirmado en el paso 0)
Tiene rollback:       SÍ (db/rollback/05N_*_down.sql)
Migraciones después:  ninguna fuera de esta serie
Respaldo tomado:      (ruta y hora del paso 1)
Ciclo probado:        aplicar → revertir → aplicar, en desechable (4-dic-2026, NUMERACION.md)
Qué se pierde:        nada (no borran datos; el down de 050/051 se niega a correr si hay filas que dependen de ellas)
Cómo se verifica:     prueba_05N_*.sql y md5_vistas_lectura.sql (abajo)
```

```bash
psql "$SESSION_POOLER_URL" -v ON_ERROR_STOP=1 -f Desarrollo/plataforma/db/050_estatus_aportada.sql
psql "$SESSION_POOLER_URL" -v ON_ERROR_STOP=1 -f Desarrollo/plataforma/db/051_fachada_proyecto.sql
psql "$SESSION_POOLER_URL" -v ON_ERROR_STOP=1 -f Desarrollo/plataforma/db/052_financiamiento_y_forma_pago.sql
```

**Verificación:**
- `md5_vistas_lectura.sql` antes y después de 050 y de 051: idénticos para los proyectos existentes.
- ✅ *Corrección del 14-dic-2026: en producción ningún presupuesto tiene partidas `financiamiento`, así que la 052 no movió ninguna cifra. Lo que sigue era la suposición del plan.*
- ⚠️ **052 cambia la utilidad proyectada de San Jerónimo**: su "Gasto Financiero" deja de restarse (decisión D4 de Alberto). Se repite la consulta del paso 0 y se anota la diferencia aquí. Si la diferencia no es exactamente el monto de las partidas `financiamiento` de San Jerónimo, se para.
- La compuerta (`npm run datos:validar`) da lo mismo que en el paso 0.
- La app de producción (código viejo) sigue abriendo Resumen, Inventario y Cobranza de San Jerónimo sin errores.

**Después:** `db:pull` contra producción (con las variables del archivo de B2, no `.env.local`). El diff de `lib/db/schema.ts` debe ser **vacío o cosmético**, porque se parchó a mano igual que las migraciones. Marcar 050/051/052 como aplicadas en `NUMERACION.md` y hacer commit.

**Si sale mal:** los `_down.sql` en orden inverso (052 → 051 → 050), y luego la verificación de `PROTOCOLO.md` §6.

### Paso 3 · Código: PR → CI → ensayo → merge

1. Commit del lector de la proforma (B3) y del `NUMERACION.md` del paso 2.
2. `git push -u origin task-066-rd71-fachada` (solo con el repo privado, B1). Es un único commit sobre `origin/main` sin geometría real; **las ramas `fase-066-*` no se publican nunca**.
3. Abrir el PR. CI en verde: typecheck, lint, pruebas puras, build, alcance.
4. Revisar el ensayo de Vercel: San Jerónimo se ve igual que en producción (salvo la utilidad de la 052), y no hay errores.
5. **Merge: lo hace Alberto.** Vercel publica solo.

**Verificación:** producción abre la página Fachada de San Jerónimo ("sin fachada", sin error) y el resto de pantallas como antes.

**Si sale mal:** *Revert* del merge en GitHub; las migraciones pueden quedarse, porque el código viejo funciona con ellas (paso 2).

### Paso 4 · Datos de RD71

Desde esta máquina, con las variables de producción **pasadas a mano**, no con `npm run` (todos esos scripts usan `--env-file=.env.local`). Los archivos vienen de `Desarrollo/plataforma/salida/rd71/` (no versionados). Cada sub-paso pide su OK.

| | Qué | Comando | Verificación |
|---|---|---|---|
| 4a | Proyecto, 37 unidades, presupuesto | `lib/sembrar-proyecto-desde-json.ts onboarding_rd71.json` | 37 unidades; `v_inventario` igual a la local |
| 4b | Plan de pagos y pagos recibidos | `lib/sembrar-complementos-desde-json.ts complementos_rd71.json` | Cobrado igual que en local (cifra esperada A); "Siguen sin unidad: 0" |
| 4c | Compuerta de RD71 | `SUPABASE_DB_URL=… PROYECTO_SLUG=ruben_dario_71 npm run datos:validar -- --controles Desarrollo/plataforma/salida/rd71/cifras_control_rd71.json` | Delta 0.00 en las 37 unidades |
| 4d | Fachada e imágenes | `lib/subir-fachada.ts fachada/rd71.json ruben_dario_71 --medios medios` | "sin_unidad 0, repetidas 0"; 4 imágenes en el bucket `expedientes` |
| 4e | Proforma del comité | `lib/sembrar-proforma.ts "<Modelo RD71>.xlsx" ruben_dario_71 riberalta --version comite` | Ingresos, egresos, utilidad y margen iguales a los de local (cifras esperadas B) |

**Si sale mal:** RD71 es un proyecto nuevo. Si un sub-paso falla, se borra el proyecto completo (sus filas cuelgan de él con `on delete cascade`, salvo lo que la 051 protege) y se repite desde 4a. **Ese borrado también pide OK.**

### Paso 5 · Egresos de RD71 (desde la pantalla de producción)

Igual que en local, pero en producción y con una cuenta real:

1. Si el paso 0 mostró que el perfil `modelo_financiero_ai` no está activo y aprobado en producción, se siembra antes (`lib/sembrar-perfil-mapeo.ts`).
2. Alberto entra a producción → RD71 → **Carga → Archivos de datos** y sube `RD71 Modelo estandar egresos (29 Oct 26).xlsx`.
3. Lectura esperada: **875 renglones, 853 bien, 22 dudosos** y el aviso de control contra la PROFORMA (ver §5, decisión 2).
4. Las 22 correcciones, todas de forma de pago y las mismas que en local: 17 "Cheque" → cheque; 4 "Cib 3712" → transferencia; 1 "45890" → efectivo.
5. **Ver impacto** → Egresos de $0 a la cifra esperada C → **Confirmar promoción** (Alberto).

**Verificación:** 875 gastos en 9 partidas, total igual a la cifra esperada C; forma de pago: efectivo 533, transferencia 325, cheque 17. Las pantallas Egresos y Proforma de RD71 muestran lo mismo que en local.

## 5 · Decisiones abiertas (contestar antes del paso 4)

1. **Los 206 proveedores nuevos.** Algunos no son proveedores, sino conceptos o nombres de otros proyectos (la lista está en el panel de impacto). ¿Se cargan así y se limpian después, o se limpia antes el Excel estándar?
2. **La diferencia sin desglose.** El libro mayor suma menos que lo erogado según la PROFORMA (monto en el archivo de cifras esperadas). La diferencia está en "Préstamos y desinversiones" y no hay desglose. ¿Se promueve con el aviso, como en local, o se espera el desglose de quien lleva el libro?
3. **"Cheque" en el perfil.** Si se agrega `"Cheque": "cheque"` al catálogo de forma de pago del perfil (es dato, regla 8), los 17 cheques ya no salen dudosos. Pero es una versión nueva del perfil, con su propia aprobación. ¿Se hace antes, o se corrigen a mano como en local?
4. **Ingresos.** Solo se cargan egresos. El perfil todavía no liga el pago de un Departamento a su unidad, así que la carga mensual de ingresos de RD71 queda pendiente para otra tarea.
5. **El escenario de la proforma.** Se usa el escenario principal del comité (E9/E11, C53:C65). Más abajo, la pestaña tiene otro con ajustes "reducir". ¿Es el correcto?

## 6 · Ensayo en local (ya hecho, 11-dic-2026)

Base local (Supabase en Docker) reconstruida desde cero con la serie 000–052. RD71 cargado con los pasos 4a–4e y 5:

- 37 unidades, fachada con 4 imágenes, cobrado = cifra esperada A.
- Egresos: corrida de 875 renglones (853/22), 22 correcciones, promoción → 875 gastos, total = cifra esperada C.
- Proforma = cifras esperadas B.
- `typecheck`, `lint` y `pruebas:puras` en verde con el lector nuevo.

**No probado en local:** `db:pull` contra producción, el ensayo de Vercel, y la compuerta de RD71 después de la carga de egresos.

## 7 · Archivos que cambian

- `lib/sembrar-proforma.ts` (lector `--version comite`; ya escrito, sin commit)
- `Desarrollo/plataforma/db/NUMERACION.md` (050/051/052 → aplicadas)
- `lib/db/schema.ts`, `lib/db/relations.ts` (solo si el `db:pull` da diferencias)
- Este documento, con las medidas reales de cada paso anotadas al correrlo

## 8 · Aprobaciones

| Paso | Qué se aprueba | Quién | Fecha |
|---|---|---|---|
| — | Este plan | Alberto | |
| B1–B4 | Bloqueos resueltos | Alberto | |
| 1 | Respaldo tomado | Alberto | |
| 2 | 050 · 051 · 052 (una por una) | Alberto / Alex | |
| 3 | Merge del PR | Alberto | |
| 4a–4e | Datos de RD71 | Alberto | |
| 5 | Promoción de egresos | Alberto | |

## 9 · Bitácora de producción

**14-dic-2026 — pasos 0, 1 y 2, con el sí de Alberto en el chat.** La confirmación de Alex que pide `PROTOCOLO.md` §5 no consta aquí.

- **Antes:** el proyecto de Supabase estaba pausado; Alberto lo reactivó. Producción corre Postgres 17.12, y las migraciones solo se habían probado en 15.
- **Ensayo en Postgres 17 desechable:** serie completa, revertir y reaplicar 050–052, sus tres pruebas y `pruebas:alcance` (198) en verde.
- **Paso 0:** 050–052 sin aplicar, RD71 no existe, perfil `modelo_financiero_ai` activo y aprobado, buckets `expedientes` e `ingesta` presentes.
- **Paso 1:** tres volcados (esquema, datos y completo) en `~/respaldos/`, fuera del repo. El completo se restauró en una base desechable: 38 tablas con los mismos conteos y 22 vistas idénticas a producción. La copia se borró al terminar. No incluye `auth` ni los archivos de Storage.
- **Paso 2:** 050, 051 y 052 aplicadas una por una. Después de cada una, las 22 vistas `lectura.*` dieron las mismas cifras (sin contar las columnas nuevas) y la página de login siguió respondiendo. No se probaron las pantallas con sesión iniciada.
- **`db:pull`:** mismas columnas y vistas que el `schema.ts` editado a mano. Cambian el orden, la escritura de algunas expresiones, las relaciones de `fachadas` y el check de `pagos_recibidos.forma_pago`, que estaba atrasado.
- **Ensayo de Vercel (B4):** el entorno *Preview* no tiene `DATABASE_URL`, así que su build falla; no apunta a producción.
