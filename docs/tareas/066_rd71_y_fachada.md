# Task 066 — Rubén Darío 71 y la Fachada como función de la plataforma

**Estado:** borrador · esperando aprobación de una persona (CLAUDE.md, "Cómo se trabaja aquí" §4)
**Rama:** `plan/066-rd71-fachada` (el plan) → una rama por fase (ver §5)
**Flujo de trabajo:** skill `flujo-por-fases` (`.claude/skills/flujo-por-fases/SKILL.md`)

---

## 1 · Qué

1. Dar de alta **Rubén Darío 71 (RD71)** en la plataforma, con inventario, plan de
   pagos, cobranza y Modelo Financiero, igual que Rancho Las Águilas.
2. Convertir la **Fachada** del prototipo "Riberalta mobile app rebuild" en una
   pantalla de la plataforma, `/proyectos/[id]/fachada`, que sirva para **cualquier
   proyecto** que tenga geometría cargada. RD71 es el primero.
3. Dejar el camino listo para Reforma 2360 y Águilas (task siguiente, mismo flujo).

## 2 · Por qué así

El prototipo funciona, pero no se puede copiar tal cual:

| En el prototipo | Problema | En la plataforma |
|---|---|---|
| `fachada-rd71.js`, `fachada-r2360.js`, `fachada-aguilas.js`: un archivo por proyecto | Tres copias del mismo componente | **Un** componente; la geometría es **dato** por proyecto (espíritu de la regla 8) |
| `cobrado`, `pendiente`, `% cobrado`, KPIs calculados en el navegador desde JSON/Excel | Reglas 1, 2 y 3 | Todo número sale de `lectura.*` (`v_unidades` ya trae `cobrado` y `por_cobrar`) |
| Datos en `rd71-data.json`, con nombres de compradores | Regla 7 | El JSON de alta vive en `Desarrollo/plataforma/salida/` (gitignorado) |
| three.js r128 desde cdnjs | Dependencia sin versión fija, fuera del build | `three` como dependencia de npm, cargada solo en el cliente |
| Sin autorización | Regla 5 | Lecturas por las puertas de `lib/db/alcance.ts` |

Lo que **sí** se conserva del prototipo: el contrato neutro
`{ meta, unidades: [{ clave, etiqueta, estatus, precio, … }] }`, la separación
GEOMETRÍA / CAPAS / COMPONENTE, las capas (estatus, precio, cobranza, áreas), el
alzado 2D por torre y la vista 3D, la ficha por unidad y la accesibilidad (cada
unidad es un botón con `aria-label`).

## 3 · Estado de partida (verificado el 3-dic-2026)

- Fuente: artifact "Riberalta mobile app rebuild", `project/app/`:
  `fachada-rd71.js` (725 líneas; una línea de 190 KB es imagen incrustada),
  `fachada-rd71.css`, `rd71-data.json` (37 unidades, plan de contrato, pagos,
  gastos y conciliación de ingresos al 31-oct-2026).
- Geometría RD71: 3 torres (A, B, C), 12 niveles, 3.6 m de entrepiso, 37 claves
  de unidad (`1A`, `2A-1`, `2A-2`, … `12C`), planta y predio del DWG.
- Estatus de RD71 que **no existen** en la plataforma: `aportada` (unidad dada en
  permuta) y pagos `especie` / `aportacion`. La plataforma hoy tiene
  `disponible · apartada · vendida · escriturada · finiquitada · cancelada`.
  → **Pregunta abierta P2.**
- Alta de proyectos: ya existe (`lib/sembrar-proyecto-desde-json.ts`,
  `lib/sembrar-complementos-desde-json.ts`, task 041/042 de Águilas).
- Mosaico sobre foto (043) y portada (042): la fachada sigue ese mismo patrón
  (dato descriptivo, servido después de comprobar el alcance).
- Migraciones reservadas: **050** (estatus `aportada`) y **051** (fachada) (048 está reservada para terrenos).
- Esta máquina **no tiene Python ni Docker**: `datos:validar` y la base
  desechable no corren aquí todavía. El CI sí aplica la serie completa y corre
  `pruebas:alcance`. → **Pregunta abierta P3.**

## 4 · Preguntas (contestadas por Alberto el 3-dic-2026)

- **P1. Fuente de verdad del Modelo Financiero:** *31-oct "COMITÉ sin proyección ni
  adicionales"*. La versión con proyección puede entrar después como escenario.
- **P2. Permutas y especie:** *estatus nuevo `aportada`* → la Fase 1 sí va.
- **P3. Herramientas:** *Alberto instala Python 3.12 y Docker Desktop* → la compuerta
  y el ciclo aplicar → revertir → aplicar corren localmente antes de cada PR.
- **P4. ¿RD71 en producción?** *No existe* → alta desde cero en la Fase 2.

## 5 · Fases

Cada fase: **Sonnet implementa → Opus revisa → se corrige → se marca hecha aquí.**
Una rama y un PR por fase (`fase-066-N-nombre`), salvo que la persona pida juntar.
Nada se aplica en producción sin aprobación explícita (CLAUDE.md, "Lo que nunca haces…").

### Fase 0 · Preparación — *la hace la sesión principal, no Sonnet*
- Respuestas a P1–P4 escritas en §4.
- Reservar en `NUMERACION.md` las migraciones 050 (Fase 1) y 051 (Fase 4) (P2 =
  estatus nuevo). Commit **solo de la reserva**.
- Copiar los archivos del artifact a `Desarrollo/plataforma/salida/rd71/`
  (gitignorado), nunca a una ruta versionada.
- **Hecho cuando:** reserva commiteada, `git status` no muestra nada de `salida/`.

### Fase 1 · RD71: estatus de permuta y especie
- Migración `050_estatus_aportada.sql` + rollback: valor nuevo en el estatus de
  venta y tipo de pago `especie`; las vistas `lectura.*` que agrupan estatus
  (`v_inventario`, `v_unidades`) deciden en qué cubeta cae.
- `lib/queries/lectura.ts` (`EstatusVenta`), `lib/etiquetas.ts`, mosaico.
- **Pruebas:** `pruebas:inventario`, `pruebas:cobranza`, `pruebas:alcance` (CI);
  ciclo aplicar → revertir → aplicar en desechable (o en CI si P3 = solo CI).
- **Hecho cuando:** una unidad `aportada` no cuenta como disponible ni como caja
  cobrada, y la prueba lo demuestra.
- **Orden de entrega:** El PR de la Fase 1 NO se fusiona hasta aplicar la 050 en producción (con aprobación y respaldo); el código lee `v_inventario.aportadas`.
- **Pruebas en base:** `Desarrollo/plataforma/db/pruebas/prueba_050_aportada.sql` (rollback al final) en la desechable.

### Fase 2 · RD71: alta del proyecto e inventario
- Script nuevo de conversión (sin cifras calculadas):
  `rd71-data.json` → `salida/onboarding_rd71.json` y `salida/complementos_rd71.json`,
  en el formato que ya leen `sembrar-proyecto-desde-json.ts` y
  `sembrar-complementos-desde-json.ts`. Cada fila con su `fuente_ref` (hoja y fila).
  Si el formato no alcanza, se amplía el lector, no se escribe otro.
- Corrida contra base de prueba. Producción: **solo con aprobación**.
- **Pruebas:** suite pura nueva `pruebas:onboarding-rd71` (conversión: 37 unidades,
  ninguna sin etiqueta, montos idénticos a la fuente) agregada a `pruebas:puras`.
- **Hecho cuando:** 37 unidades, plan de pagos y presupuesto cargados en la base de
  prueba; `/proyectos/[RD71]/inventario` y `/mosaico` las muestran.

**Implementación (rama `fase-066-2-alta-rd71`) y cómo se corre**

- Conversor genérico: `lib/convertir-tablero-a-onboarding.ts` (puro). El mapeo es
  dato: `Desarrollo/plataforma/ingesta/perfiles_tablero/rd71.json` (organización
  `riberalta`, slug `ruben_dario_71` — el lector exige `[a-z0-9_]`, no guiones —,
  estatus, partidas con su naturaleza, conceptos del plan).
- Entrada: `Desarrollo/plataforma/salida/rd71/rd71-data.json` (gitignorado). No se
  usó `data.json`/`conc.json`/`planes.json`: `rd71-data.json` trae todo lo de esta fase.
- Salida (gitignorada): `salida/rd71/onboarding_rd71.json` y `complementos_rd71.json`.
- Pasos, contra la base desechable (nunca `.env.local`; las URL van explícitas):
  ```
  npm run tablero:convertir -- Desarrollo/plataforma/ingesta/perfiles_tablero/rd71.json Desarrollo/plataforma/salida/rd71/rd71-data.json Desarrollo/plataforma/salida/rd71
  DATABASE_URL=postgres://postgres:desechable@localhost:55432/riberalta node --conditions=react-server --experimental-strip-types --no-warnings lib/sembrar-proyecto-desde-json.ts Desarrollo/plataforma/salida/rd71/onboarding_rd71.json
  DATABASE_URL=postgres://postgres:desechable@localhost:55432/riberalta node --conditions=react-server --experimental-strip-types --no-warnings lib/sembrar-complementos-desde-json.ts Desarrollo/plataforma/salida/rd71/complementos_rd71.json
  ```
  (son los comandos de `proyecto:sembrar` / `proyecto:complementar` sin `--env-file`).
  En producción: lo mismo con la URL de producción, **solo con aprobación y respaldo**.
- Suite: `npm run pruebas:onboarding-rd71` (en `pruebas:puras`), con el tablero
  sintético `lib/fixtures/tablero-sintetico.json`.
- Lector de complementos ampliado (con su validación): acepta todos los estatus
  (incl. `aportada`), `precio_lista` nulo, todos los `concepto_cobro`, apartada sin
  comprador, y `naturaleza` opcional en el presupuesto para crear la partida que no
  esté en el catálogo (con `ingesta._resolver_partida`, la misma de la ingesta).
- Decisiones de código (vuelta 1): `fuente_ref` de cada renglón del plan lleva
  `concepto_original`, `perfil` y, en USD, `tipo_cambio` con su origen
  (`Config.tipo_cambio`); unidades y presupuesto llevan `perfil`. `fila` = posición
  del renglón en la hoja del tablero + 1 de encabezado; `rd71-data.json` lo genera
  el prototipo a partir del Modelo del comité (corte 31-oct-2026), no es la fila del
  Excel original (`origen_tablero` en el perfil). `numero_pago` sale del concepto
  ("Pago re-proyectado N" → N; `saldo_inicial` → 0; escrituración → 1000, reglas en
  el perfil), así que la `business_key` no depende del orden de la fuente. Falla:
  USD sin `monto_original`, precio nulo en una unidad que no sea disponible/apartada
  (conversor y lector), partida existente con otra naturaleza que la del archivo. El
  lector valida en `lib/complementos-formato.ts` (puro, probado en la suite). El
  sembrador no usa transacción: `insertarEn`/`actualizarEn` usan el `db` global de
  `alcance.ts` y no aceptan un `tx`; las guardas de conteo por paso cubren las
  corridas a medias.
- Decisiones de Alberto (4-dic-2026):
  - **D1** "Pagado acumulado (estado de cuenta)" = `saldo_inicial`: valor nuevo de
    `concepto_cobro` dentro de la 050 (aún sin aplicar). Fuera de
    `v_cobranza`/`v_cobranza_mensual` (programado); dentro de `v_cobranza_unidad` y
    `v_estado_cuenta_unidad`. Probado en `prueba_050_aportada.sql`.
  - **D2** precio de lista = precio de flujo con adicionales del comité; **D3** USD
    a TC 19 (el `tipo_cambio` queda en la `fuente_ref`). Sin cambio de código.
  - **D4** Préstamos y desinversiones = `financiamiento`, Impuestos = `otro`,
    Decoración y equipamiento = `costo_duro` (ya así en el perfil).
  - **D5** Una unidad permutada con pago complementario se queda `aportada` con su plan.
- m² de diseño y torre no tienen columna → fuera; quedan en la fuente para la
  Fase 6 (capa Áreas). El plan cubre solo las unidades con contrato re-proyectado,
  no las 37. Montos en pesos tal cual; el original en USD va en
  `fuente_ref.monto_original`.

### Fase 3 · RD71: Modelo Financiero y cobranza
- Probar el Modelo Financiero de RD71 (versión P1) contra
  `modelo_financiero_ai_v1.json`. Si no encaja, **perfil nuevo** en
  `mapping_profiles/` (regla 8), no código.
- Carga por la pantalla `/carga` → staging → revisión humana → promover.
- Ligar pagos a unidad (`--solo-ligar`).
- **Cifras de control:** `Conciliacion_Ingresos` (pagado al 31-oct, por cobrar por
  unidad) contra `lectura.v_unidades`. Diferencia aceptada: **0.00**.
- **Pruebas:** `datos:validar` (regla 6), `pruebas:cifras-control`, `pruebas:alcance`.
- Revisar `v_resumen_proyecto` (utilidad_proyectada, margen, break-even, precio
  promedio por unidad) excluyendo las aportadas del ingreso, y agregar `forma_pago`
  a `v_trazabilidad_cobranza`. Decidir si `v_valor_proyecto.valor_total` incluye las
  aportadas en el P&L.
- **Ligado de pagos (Fase 3):** sale de `Pagos_Recibidos.unidad` del tablero (unidad
  explícita, vía perfil), NO del comprador. Hay compradores con varias unidades y
  `ligarPagos` los salta: varias unidades con plan quedarían en `cobrado` 0 y su
  `saldo_inicial` como atraso.
- **Orden de entrega:** la Fase 2 no va a producción sin la Fase 3 inmediatamente detrás:
  sin pagos, las unidades con plan salen en atraso igual a su `debia_a_hoy`.
- **D4 · `v_resumen_proyecto`:** las partidas de naturaleza `financiamiento` (en RD71,
  "Préstamos y desinversiones") **no restan** de `utilidad_proyectada`; `otro`
  (Impuestos) sí. ⚠️ Debe dejar idénticas las cifras de los proyectos existentes salvo
  los que tengan partidas `financiamiento`: verificar antes y después con md5 de la vista.
- **D5 · por_cobrar de aportadas:** aportada sin plan → `por_cobrar` 0; aportada con
  plan (permuta con pago complementario) → `pactado_total − (cobrado + especie)`.
  Hoy `v_unidades.por_cobrar` da 0 a toda aportada (050). Caso de prueba: una aportada
  con plan de 100, cobrado 30 y especie 20 → 50; sin plan → 0.
- **Recordatorio:** El PR de la Fase 1 NO se fusiona hasta aplicar la 050 en producción (con aprobación y respaldo); el código lee `v_inventario.aportadas`.
- **Hecho cuando:** la compuerta pasa y las cifras cuadran al centavo con la
  conciliación del comité.

**Implementación (rama `fase-066-3-modelo-cobranza`) y cómo se corre**

- **El Modelo del comité NO es del formato de `/carga`.** El libro no trae
  `Conglomerado de Gastos `, `Avance de Egresos` ni `BD_*`: `verificarLayout` (el mismo
  que usa la corrida) no lo reconoce con ninguno de los tres perfiles de
  `mapping_profiles/` ("Faltan las hojas: …"). Sus ingresos viven en
  `Conglomerado Ingresos 29 Oct 26` (nombre con fecha, y `Departamento` escrito de
  varias maneras: con y sin guion, con espacio) y sus egresos en una hoja sin forma
  de ledger. Un perfil nuevo no basta: el extractor
  tiene fijos los nombres `HOJAS_LEDGER` y el mapeo de ingresos deja
  `unidad_venta_id` en null (la unidad queda en `nota`). Escribir ese soporte es
  código nuevo en el extractor, no un perfil.
- **Camino elegido (el de menos código y el único que cuadra con el control):
  los pagos salen del tablero, por unidad explícita**, ampliando el paso de
  *complementos* con una sección opcional `pagos_recibidos`:
  `perfiles_tablero/rd71.json` (el mapeo, regla 8: `forma_pago`, `tipo` -> `especie`
  /`permuta`, concepto por prefijo de la referencia) -> `tablero:convertir` ->
  `proyecto:complementar` (nuevo paso; los pagos son idempotentes por **llaves**:
  `pago:<unidad>:<fecha>:<monto>:<concepto>:<n>`, que no dependen del orden; presupuesto y plan
  siguen con guarda de conteo). Cada pago lleva
  `fuente_ref` {archivo, hoja, fila, perfil, referencia_original, forma_pago_original,
  tipo_original}. **No hay perfil nuevo en `mapping_profiles/`** (decisión: ver arriba).
  El Modelo no se ingiere por staging: igual que el alta de la Fase 2, esto es un
  alta única por script contra la base de prueba; en producción la corre una persona
  con aprobación y respaldo. La promoción por `/carga` (regla 4) no aplica a este
  archivo.
- Pagos: el tablero trae cientos de renglones (caja, devoluciones y un pago en especie). Ninguno por comprador:
  `pagos_recibidos.unidad_venta_id` = la unidad del renglón. `tipo` especie -> `forma_pago =
  'especie'`; `aportacion` -> `'permuta'` (el tablero actual no trae ninguna).
  `Transferencia / Cheque` (3 renglones) no distingue el medio: `otro`. Las devoluciones
  de ventas canceladas entran con su signo negativo, concepto `otro`.
  `cliente_id`: regla del perfil (`pagos.cliente`): el comprador actual de la unidad solo si
  su estatus lo tiene (vendida, apartada, aportada) y la unidad no tiene devoluciones; si
  hay devolución el comprador pudo cambiar y el pago queda **sin cliente** (la cita lo dice).
- **Gastos: fuera de esta fase.** El Modelo no trae un control de egresos
  (`Conciliacion_Ingresos` solo cubre ingresos), el tablero trae cientos de renglones ya
  consolidados (algunos de "Préstamos y desinversiones", que D4 clasifica
  como financiamiento) y `Avance de Egresos` no existe en este libro. Cargarlos sin
  control sería cargar sin poder demostrarlo. **Decisión pendiente de Alberto**: de dónde sale el
  egreso real de RD71 (¿`RD 71-69` del Modelo, `Gastos` del tablero?) y contra qué
  control.
- **Migración 052** (`052_financiamiento_y_forma_pago.sql` + down): (a) D4 en
  `v_resumen_proyecto` (el presupuesto de seis columnas pasa a `presupuestado_pl`, sin
  partidas `financiamiento`); (b) `v_trazabilidad_cobranza.forma_pago` al final.
  **D5 va en la 050** (editada, aún sin aplicar): `v_unidades.por_cobrar` de una aportada
  con plan = `pactado_total − (cobrado + especie)`. Pruebas ejecutables:
  `prueba_050_aportada.sql` (proyecto D) y `prueba_052_financiamiento.sql`; el comparador
  de vistas `pruebas/md5_vistas_lectura.sql`.
- **Compuerta**: `salida/rd71/cifras_control_rd71.json` (fuera del repo; ejemplo sintético en
  `validacion/cifras_control_rd71.ejemplo.json`) y `validar_carga.py` ampliado: `pagado_unidades` y `por_cobrar_unidades`
  (sumas), y un bloque `por_unidad` que compara cada unidad **exacto (0.00)** contra la
  conciliación, con aritmética independiente de las vistas (lee tablas base; `plan_pagos`
  entra a `BITEMPORALES`). Sin `egresos_por_partida` (clave opcional ahora).

Comandos (todos contra la desechable; nunca `.env.local`):

```
DB=postgres://postgres:desechable@localhost:55432/riberalta
# base desde cero (necesita un psql en PATH; en Windows, el shim del scratchpad)
Desarrollo/plataforma/db/desechable.sh
npm run tablero:convertir -- Desarrollo/plataforma/ingesta/perfiles_tablero/rd71.json Desarrollo/plataforma/salida/rd71/rd71-data.json Desarrollo/plataforma/salida/rd71
N="node --conditions=react-server --experimental-strip-types --no-warnings"
DATABASE_URL=$DB $N lib/sembrar-proyecto-desde-json.ts Desarrollo/plataforma/salida/rd71/onboarding_rd71.json
DATABASE_URL=$DB $N lib/sembrar-complementos-desde-json.ts Desarrollo/plataforma/salida/rd71/complementos_rd71.json --simular   # no escribe: dice qué haría
DATABASE_URL=$DB $N lib/sembrar-complementos-desde-json.ts Desarrollo/plataforma/salida/rd71/complementos_rd71.json   # unidades, presupuesto, plan y pagos
SUPABASE_DB_URL=$DB PROYECTO_SLUG=ruben_dario_71 npm run datos:validar -- --controles Desarrollo/plataforma/salida/rd71/cifras_control_rd71.json
DATABASE_URL=$DB npm run pruebas:alcance
docker exec -i riberalta-desechable psql -U postgres -d riberalta -v ON_ERROR_STOP=1 < Desarrollo/plataforma/db/pruebas/prueba_050_aportada.sql
docker exec -i riberalta-desechable psql -U postgres -d riberalta -v ON_ERROR_STOP=1 < Desarrollo/plataforma/db/pruebas/prueba_052_financiamiento.sql
```

Verificación (4-dic-2026, desechable desde cero, serie 001–052):

| Control | Resultado |
|---|---|
| Unidades de venta / aportadas | igual al control |
| Σ precio de lista (D2), vendido, por vender | diferencia 0.00 |
| Pagos recibidos (renglones) | igual al control |
| Pagado al corte, total y partido caja / especie | diferencia 0.00 |
| Σ por cobrar por unidad (D5) | diferencia 0.00 |
| Pagado y por cobrar, todas las unidades una por una | diferencia 0.00 en cada una |

Las cifras reales de la conciliación viven **fuera del repo**, en
`Desarrollo/plataforma/salida/rd71/cifras_control_rd71.json` (gitignored, regla 7); el repo
trae solo `validacion/cifras_control_rd71.ejemplo.json`, con datos sintéticos.

⚠️ **Una diferencia de criterio, no de cifra.** La conciliación trae, de las aportadas
sin plan, un "por cobrar" igual a su precio (valor de la permuta). Por D5 su `por_cobrar` es 0
y así lo fija `por_unidad` (el valor de la conciliación queda en `valor_permuta_conciliacion`).
La aportada con plan cuadra con D5.

⚠️ **Contra el Modelo mismo (fuente de verdad, P1) hay diferencias de pesos, no de miles**
entre su ledger de ingresos y el tablero (el tablero redondea a pesos; una unidad en especie
solo existe en el tablero). El detalle unidad por unidad está en
`Desarrollo/plataforma/salida/rd71/diferencias_modelo_vs_tablero.md` (fuera del repo).
**Pendiente de Alberto:** ¿manda el centavo del Modelo o el peso del tablero/conciliación? La
base sigue el control (tablero) por instrucción de esta fase.

⚠️ **Resumen de RD71 con D4/D5**: las cifras (utilidad, margen, break-even, `pct_cobrado`) se
leen en la app o con la vista; no se copian aquí. Pendientes de decisión: (1)
`v_valor_proyecto.valor_total` sigue incluyendo las aportadas (decidir si el P&L las cuenta),
y con él `precio_promedio_unidad` y el break-even; (2) **resuelto en esta vuelta (I1):**
`v_valor_proyecto` ya no resta la caja ni la especie de las aportadas y suma el `por_cobrar` D5
de las que tienen plan; los proyectos sin aportadas dan md5 idéntico. La compuerta lo reproduce: `cobrado` y especie del control excluyen aportadas y `por_cobrar` suma el D5 de las aportadas con plan; los totales de la conciliación van en `caja_total`/`especie_total`. Borde: un proyecto solo con aportadas y disponibles ya no deja `por_cobrar` nulo (prueba_050, caso E). Borde de la 052 documentado y probado (caso J): `hay presupuesto` sigue siendo `presupuestado_total > 0`.

- **Trazabilidad del alta (I3):** el tablero se registra en `ingesta.documentos` (tipo `excel`,
  módulo `cobranza`, hash sha256, sin ruta en Storage; idempotente por hash) y todo lo que
  siembra el sembrador (unidades, presupuesto, plan, pagos) lleva `documento_id` y
  `origen = 'reconstruido'` (el perfil lo declara: son cifras reconstruidas desde un tablero
  derivado, no de un Excel de carga directo).
- **Excepción a la regla 4 (requiere aprobación escrita de Alberto antes de producción):** estos
  datos entran a `canonico` sin pasar por staging ni confirmación en `/carga`. En desechable
  es libre; en producción solo con esa aprobación por escrito, respaldo previo y la compuerta.
- **`--simular` y recuperación (I4):** `--simular` no escribe nada. Los pagos tienen guarda por
  llave (`pago:<unidad>:<fecha>:<monto>:<concepto>:<n>`): si en la base hay pagos del proyecto
  con una llave que el archivo no trae, la siembra **falla** (no mezcla); si solo faltan
  llaves (corrida cortada) completa las que faltan. Las unidades se actualizan por
  etiqueta; presupuesto y plan tienen guarda de conteo ("ya hay N filas, no se toca"): una
  corrida cortada ahí no se completa sola, se recupera como abajo. Recuperar de una corrida mala: restaurar el respaldo o
  borrar los pagos y el plan del proyecto por `documento_id` y volver a correr (con aprobación).
- **Gastos:** pospuestos (ver arriba); la compuerta no trae controles de egresos.
- **Migración 052 y San Jerónimo (decisión de Alberto):** la 052 **cambia `utilidad_proyectada`
  de San Jerónimo en producción**, porque sus partidas `financiamiento` dejan de restarse.
  Antes de aplicarla en producción: medir antes y después con una consulta de solo lectura
  y registrarlo en `NUMERACION.md`. El código lee `v_trazabilidad_cobranza.forma_pago`:
  **no se fusiona antes de aplicar la 052** y el down de la 052 exige desplegar antes el
  código anterior.
- **`forma_pago` en la UI (I5):** se muestra junto al concepto en el bloque de trazabilidad de
  cobranza de la unidad. No hay CSV de trazabilidad de cobranza (el de `/trazabilidad` es de
  gastos), así que no hay columna que agregar.

Pruebas: `pruebas:puras` en verde (la suite `pruebas:onboarding-rd71` ahora cubre pagos: unidad
explícita, signo, especie/permuta, llaves estables, falla en vez de adivinar, `validar()`);
`prueba_050_aportada.sql` 54 verificaciones; `prueba_052_financiamiento.sql` 20 (y falla contra la
041); md5 de 22 vistas idénticos con y sin la 052; `pruebas:alcance` 163/163 en una desechable
sin RD71. Con RD71 cargado fallan **7** de 163, todas por conteos fijos del montaje, no por
aislamiento: "proyectos en la base" (esperado 3, hay 4), "supervisor alcanza 2 / ve 2 filas / cuenta
2 / lista 2" (RD71 está en su misma organización: ahora son 3) y "sin frontera ven 3 filas" (4), y
"al reactivarlo vuelve a resolverlo" (mismo conteo). `pruebas:cifras-control` no aplica (sus
fixtures de San Jerónimo no están en este repo). `datos:pruebas-compuerta` requiere el proyecto
`ahuehuetes`, que no existe en la desechable.

### Fase 4 · Fachada: esquema y lectura
- Migración `051_fachada_proyecto.sql` + rollback:
  - `canonico.fachadas` (`id`, `organizacion_id`, `proyecto_id` único,
    `geometria jsonb`, `version`, `fuente_ref`, `creado_en`, `actualizado_en`) con RLS
    (defensa en profundidad) y un `check` mínimo de forma del JSON (objeto con
    `version`, `niveles`, `cuerpos`, `unidades`; `version` de la columna = la del JSON).
  - `canonico.unidades_venta.fachada_clave text` (la clave en la geometría; por
    omisión, la etiqueta; única por proyecto cuando existe).
  - Vista `lectura.v_fachada_unidades`: por unidad, `clave`, estatus, precio, cobrado,
    por cobrar, `cobrado_especie`, **`pct_cobrado` calculado en la vista** (regla 2;
    es `v_cobranza_unidad.avance_pct`: caja + especie sobre el precio, NULL sin precio),
    m² de contrato interior/exterior y cliente. Cuelga de `v_unidades` y
    `v_cobranza_unidad`, no recalcula.
- Geometría tipada en `lib/fachada/geometria.ts` + validador puro estricto
  (`validarGeometria`, `esRutaDeMedio`). Un mismo modelo para los tres prototipos:
  `niveles` (objetos `{nivel, altura?, npt?, etiqueta?}`, admite negativos), `cuerpos`
  (torres o cuerpos escalonados; `planta`, `ancla`, `azotea`, `niveles` ocupados),
  `unidades` por clave (`cuerpo`, `nivel`, `orden`, `volado`, `caja` 3D, `anexos`
  tipo terraza/roof, `nota`), `espacios_comunes`, `contexto` (predio, calles,
  arbolado, perfiles de terreno, ejes) y `medios` (rutas de Storage, nunca URLs).
  Sin datos comerciales: el validador rechaza `precio`, `estatus`, `cliente`, m²…
- `lib/queries/fachada.ts` (`fachadaDelProyecto`, `unidadesDeFachada`) por
  `seleccionarEn`/`seleccionarDe`: **no hizo falta puerta nueva**, así que la frontera
  no se amplía; aun así, **sección 22 nueva en `lib/pruebas-alcance.ts`**.
- `lib/db/schema.ts` editado a mano (tabla, columna, índice, checks y vista); el
  `npm run db:pull` posterior a aplicar en producción debe dar el mismo diff.
- **Pruebas:** `pruebas:alcance` (usuario de otro proyecto u organización no ve la
  fachada ni sus unidades), suite pura `pruebas:fachada-geometria` (en `pruebas:puras`),
  `db/pruebas/prueba_051_fachada.sql`.
- **Hecho cuando:** aplicar → revertir → aplicar limpio y alcance en verde en CI.

**Resultado (4-dic-2026, desechable recién creada con `desechable.sh`, sin RD71):**
serie 001–052 desde cero sin errores; `prueba_051_fachada.sql` 29 verificaciones en
verde (y `rollback` limpio); ciclo aplicar → revertir → aplicar; el down se niega con
una fachada cargada (guarda probada); md5 de las 22 vistas `lectura.*` existentes
idénticos con y sin la 051; `pruebas:alcance` 180/180 (163 anteriores + 17 de la
sección 22), dos corridas seguidas (idempotente); `pruebas:fachada-geometria` en verde.
**Vuelta 1 de correcciones (revisión de Opus, 4-dic-2026):**
- La clave efectiva `coalesce(fachada_clave, etiqueta)` es única por proyecto: trigger
  `t_unidades_venta_clave_fachada` (BEFORE INSERT/UPDATE de etiqueta, fachada_clave o
  proyecto; sin mayúsculas ni espacios de los extremos; universo = todas las filas de
  `unidades_venta` del proyecto, las mismas que expone `v_unidades`, con advisory lock por
  proyecto). Solo vigila filas que se tocan: una colisión previa no bloquea otras ediciones.
  El down lo quita. `prueba_051_fachada.sql`: 37 verificaciones (el caso de la revisión
  falla, una clave libre y la misma clave en otro proyecto pasan). La serie completa con
  la carga sintética y el montaje aplica sin chocar con el trigger.
- Las rutas de `medios` son **relativas** a la carpeta del proyecto: el validador rechaza
  un primer segmento con forma de UUID; `rutaDeMedioEnBucket(proyectoId, ruta)` arma
  `<proyecto_id>/<ruta>` y revalida (la usará la Fase 5).
- `contexto.ejes`: nombres `^[0-9A-Za-z']{1,6}$` y sin palabras comerciales. Textos libres
  (`nota`, `azotea`, `pie`, `hacia`, `sub`, etiquetas y nombres de cuerpo y espacio):
  sin `$`, sin 4+ dígitos seguidos ni números con separador de miles. Los nombres de
  calle quedan exentos (pueden llevar un número de domicilio).
- `cruzarClaves`, `lugarDeUnidad` y `fachadaConUnidades` (emparejamiento normalizado).
- Sección 22 de `pruebas:alcance` con limpieza en `try/finally` por ids sembrados: 182/182.
**Vuelta 2 (4-dic-2026):**
- El trigger normaliza como `normalizarClave` (minúsculas, extremos recortados, espacios internos y tabs colapsados); ambas definiciones llevan un comentario de que cambian juntas.
  **La 051 impide dar de alta etiquetas que solo difieren en mayúsculas o espacios dentro de un proyecto** ('A 2' / 'a  2'); se anota también en NUMERACION.
- `cruzarClaves` suma `repetidas` (claves de la base que chocan al normalizar).
- `prueba_051`: caso 'A 2' / 'A  2' / 'a<tab>2' y altas 'f1' / ' F1 ' que solo detecta el trigger (la etiqueta exacta ya la rechaza el unique de la 004).
- Las rutas de `medios` deben empezar por `fachada/` (nunca `proyecto/<doc>.pdf`).
- `contexto.calles`: regla débil, sin `$` ni miles pero con 4 dígitos ("Reforma 2360" pasa).
- **Deuda conocida:** `fachadas.organizacion_id` no se amarra a la organización del
  proyecto en la base (mismo patrón que las demás tablas de proyecto; lo impone
  `insertarEn` desde el alcance).

La 051 **no cambia ninguna cifra** de proyectos existentes (solo agrega objetos).

### Fase 5 · Fachada: componente y pantalla
- `components/proyectos/fachada/`: el componente del prototipo pasado a React
  (client component), en partes: `alzado-2d.tsx`, `escena-3d.tsx` (import
  dinámico de `three`, `ssr: false`), `capas.ts`, `ficha-unidad.tsx`, `leyenda.tsx`.
- **Funciones puras** (distribuir unidades por torre, ancho por m², estilo por capa)
  en `lib/fachada/` con su suite en `pruebas:puras`. El componente **no suma**: los
  KPIs vienen de `lectura.*` (`v_resumen_proyecto` / `v_inventario`).
- Página `app/(protegido)/proyectos/[proyectoId]/fachada/page.tsx`: lee alcance →
  geometría → unidades; si no hay geometría, enlaza al mosaico.
- Pestaña "Fachada" en la navegación del proyecto, solo si tiene geometría.
- CSS del prototipo traducido a Tailwind 4 / variables del tema.
- **Pruebas:** typecheck, lint, `pruebas:puras`, build; revisión visual en el
  navegador (claro/oscuro, móvil/escritorio, teclado).
- **Hecho cuando:** con datos de prueba, cada unidad aparece en su torre y nivel,
  cambia de color por capa, abre su ficha y enlaza a `/inventario/[unidad]`.

**Resultado de la Fase 5 (4-dic-2026):**
- `lib/fachada/capas.ts` y `lib/fachada/vista.ts`: funciones puras (capas y su leyenda, `distribuirPorCuerpoYNivel`, `medirEnM2`/`anchosPorM2`, `alturasDeNiveles`, `escenaDe`) con `pruebas:fachada-vista` (en `pruebas:puras`, fixtures sintéticos X/Y).
- `components/proyectos/fachada/`: `fachada-comercial.tsx` (orquestador), `alzado-2d.tsx` (SVG por cuerpo y nivel, sin WebGL), `ficha-unidad.tsx`, `leyenda.tsx`, `patrones.tsx`, `capas.ts` (estilos con colores del tema), `escena-3d.tsx` + `motor-3d.ts` (three).
- Página `proyectos/[proyectoId]/fachada` (+ `loading`, `error`), pestaña "Fachada" solo si hay geometría (`proyectosConFachada`, con sección nueva en `pruebas:alcance`: 3 aserciones, 185 en total sobre las 182 previas).
- **Decisiones y desviaciones:**
  - **3D como mejora opcional** detrás del botón "Ver en 3D" (import dinámico, `ssr: false`); el alzado 2D es la base y funciona sin WebGL. `three` 0.187.0 y `@types/three` 0.187.0 con versión fija. El chunk de `three` pesa ~570 KB (≈139 KB gzip) y no aparece en el manifiesto de ninguna página: solo se pide al pulsar el botón.
  - **Dos capas, no tres:** Estatus y Cobranza. La capa "Áreas" del prototipo necesita los m² de diseño, que no están en `v_fachada_unidades`. "Precio/m²" se descartó: sería una cifra nueva calculada fuera de `lectura.*` (regla 2); si se quiere, es una columna nueva de la vista. Por eso tampoco hay "rangos de leyenda": las dos capas son categóricas (más el relleno proporcional del % cobrado).
  - El % de la celda del alzado se redondea a entero solo para caber (`Math.round`); la ficha y el `aria-label` usan `formatoPorcentaje` (dos decimales). El relleno se acota a 0–1 (un sobrepago llena la celda).
  - Los m² de contrato solo reparten el ancho de la fila (proporción); ninguno se muestra ni se suma. Sin m², la unidad toma el promedio de las demás.
  - Los KPIs del encabezado son la `BandaTotales` del inventario (`v_inventario`), sin cálculo nuevo.
  - Medios: `rutaDeMedioEnBucket` + `firmarRutas` (`lib/firmas-de-imagen.ts`, firma en lote); sin medios no se pinta la sección.
  - `proyectosConFachada` usa `seleccionarEn` (trae la fila entera, JSON incluido; son pocas filas) y **nunca tumba el layout**: ante un error devuelve vacío y lo registra, esto es solo un cinturón: **no** autoriza a desplegar antes de la 051 (otras lecturas de fila completa de `unidades_venta` fallan con 42703 sin ella). El merge va solo tras aplicar 050, 051 y 052 en producción y `db:pull`. Remedio si pesara: una vista `lectura.*` con solo `proyecto_id`.
  - Accesibilidad: cada unidad es `role="button"`, `tabIndex=0`, `aria-pressed`, `aria-label` "Unidad X1, vendida, …", foco con el anillo `ring`, selección con contorno grueso; la leyenda lleva muestra y palabras, y cada clase se distingue además por trama o trazo. Móvil: el alzado se escala/desplaza y la ficha sube como panel inferior.
- **Verificación:** typecheck, lint (0 errores; 2 warnings anteriores en `app/actions/telegram.ts`), `pruebas:puras`, build con variables falsas de CI, `pruebas:alcance` contra la desechable (en verde) y revisión visual con una página de demostración temporal (no versionada): capas, selección, teclado, 3D, móvil y modo claro. La revisión con datos reales de RD71 queda para la Fase 6/8.
- **Hallazgo (Fase 4, no corregido aquí):** `pruebas:alcance` no es idempotente sobre una base ya usada: el `OTRA-1` que siembra queda en la base y la segunda corrida choca con el trigger `vigilar_clave_fachada` (el `insert … on conflict do nothing` dispara el trigger antes de resolver el conflicto). Con la desechable recién creada, o borrando ese renglón, pasa.

**Vuelta 1 de correcciones de la Fase 5 (4-dic-2026, revisión de Opus):**
- **051 editada** (aún sin aplicar en ningún lado real): el trigger `vigilar_clave_fachada` compara solo etiquetas que difieren (`o.etiqueta <> new.etiqueta`); el duplicado exacto lo resuelve el unique de la 004, así `insert … on conflict do nothing` funciona. `prueba_051`: casos 'f1', ' F1 ', 'A  2', clave contra etiqueta ajena siguen rechazándose + caso nuevo del `on conflict`. Ciclo aplicar → revertir → aplicar en la desechable.
- `pruebas:alcance` siembra `OTRA-1` con `insert … select … where not exists`; **dos corridas seguidas sin limpiar, ambas en verde**.
- Ficha: Escape la cierra; al abrir el foco va a su encabezado (`tabIndex=-1`); al cerrar (✕ o Escape) vuelve a la celda; `aria-live` anuncia solo "Unidad X, estatus".
- Porcentaje de la celda: `formatoPorcentajeTruncado` en `lib/formato.ts` (99.6 → 99 %), con prueba pura.
- `proyectosConFachada` solo traga `42P01` y relanza lo demás (el `catch` se quita cuando la 051 esté en producción); la aserción de alcance vacío exige además que el supervisor vea al menos uno.
- Geometría guardada inválida: `leerFachada` / `fachadaConUnidadesYEstado` distinguen "sin fachada" de "inválida"; la página dice "La geometría guardada no es válida" sin detalle (el detalle va al log).
- `soportaWebGL` suelta su contexto (`WEBGL_lose_context`); si `crearMotor3D` devuelve `null` se muestra el mismo aviso.
- Unidad sin m²: trazo punteado en su base, ancho aproximado (`aproximada` en la celda), entrada en la leyenda y nota en la ficha.
- **Pendiente para el task 067:** con nivel 0 a pie de calle y sótanos (R2360), la línea de suelo del alzado queda bajo el último sótano. No se cambia ahora.

**Cierre de la Fase 5 (4-dic-2026):** segunda revisión de Opus sin `bloquea` ni `importante` (confirmó en la desechable que el cambio al trigger no reabre claves duplicadas, incluido mover unidades entre proyectos, y que el `catch` detecta `42P01` vía `cause.code` con postgres-js). Los menores los cerró la sesión principal (112f642): porcentaje truncado hacia cero (`Math.trunc`), Escape respeta `defaultPrevented`, foco del encabezado sin salto de scroll, y aserción de alcance de `fachadaConUnidadesYEstado` (proyecto ajeno → `sin_fachada`). typecheck, lint, `pruebas:puras` y `pruebas:alcance` en verde. Pendiente para la Fase 8: probar teclado y la pantalla protegida en el navegador.

### Fase 6 · RD71: geometría y medios
- `Desarrollo/plataforma/salida/rd71/fachada/rd71.json`: la `GEOMETRIA_RD71` del prototipo como
  dato. **Sin datos comerciales ni de clientes**, y **fuera del repo** (decisión de la vuelta 2).
- Script `lib/subir-fachada.ts` (`npm run fachada:subir -- <json> <proyecto>`):
  valida con el validador de la Fase 4 y escribe por `insertarEn`/`actualizarEn`.
- Renders y vistas a Storage (bucket `expedientes`, carpeta del proyecto) con el
  patrón de `subir-imagen-de-proyecto.ts`; la imagen incrustada en base64 del
  prototipo se extrae a archivo.
- **Hecho cuando:** las 37 claves de la geometría casan con las 37 unidades; cero
  "sin lugar en la geometría".

**Implementación de la Fase 6 (rama `fase-066-6-geometria-rd71`, 4-dic-2026)**

- `Desarrollo/plataforma/salida/rd71/fachada/rd71.json` (no versionado desde la vuelta 2): la `GEOMETRIA_RD71` del prototipo traducida al modelo de `lib/fachada/geometria.ts` (3 cuerpos, 12 niveles, 37 unidades con su `volado`, predio, calles y arbolado como hilera, y 4 vistas de nivel como medios con su portada). Las claves son las etiquetas de las unidades, así que no se escribe `fachada_clave`. Del prototipo se descartó todo lo comercial (el adaptador de datos del tablero, cobranza, KPIs y capas de áreas) y un comentario con la superficie del predio; solo quedó geometría y rutas.
- Las 4 imágenes incrustadas en base64 se extrajeron a `Desarrollo/plataforma/salida/rd71/medios/fachada/vista-nivel-<n>.jpg` (no se versiona).
- `lib/subir-fachada.ts` y `npm run fachada:subir -- <json> <proyecto-slug|id> [--simular] [--medios <carpeta>] [--permitir-cruce] [--org <slug>] [--confirmar-produccion=<host>]`. Valida, resuelve el proyecto, cruza claves con `unidadesDeFachada` (falla si `sin_lugar`, `sin_unidad` o `repetidas` no están vacíos, salvo `--permitir-cruce`), sube los medios (bucket `expedientes`, `<proyecto_id>/fachada/…`, con `upsert`, validados con `rutaDeMedioEnBucket`) y hace el upsert por `proyecto_id` con `insertarEn`/`actualizarEn` y `fuente_ref` (archivo, sha256, medios). Solo toma `DATABASE_URL` explícita (no lee `.env.local`); si no es localhost exige `--confirmar-produccion=<host>` (desde la vuelta 1, también para `NEXT_PUBLIC_SUPABASE_URL` con `--medios`). Los imports de base son dinámicos para que la guarda corra antes de conectar. No amplía la lista de eslint: va por `sembrar-comun.ts` y las puertas.
- Prueba pura `lib/pruebas-fachadas.ts` (`pruebas:fachadas`, dentro de `pruebas:puras`; antes `pruebas-fachada-rd71`).
- Verificación (desechable): `--simular` y carga real con 37 claves contra 37 unidades, cero `sin_lugar`/`sin_unidad`/`repetidas`; `fachadaConUnidadesYEstado` da `ok` con 37 unidades con `lugar`; `v_fachada_unidades` da 37 filas; la compuerta sigue en 0.00; `pruebas:alcance` con RD71 cargado falla solo en conteos fijos del montaje (7 aserciones, igual que en la Fase 1) y pasa completa sobre la desechable sin RD71. La subida de medios a Storage no se probó (la desechable no trae Storage): solo `--simular`.

**Vuelta 1 de correcciones de la Fase 6 (4-dic-2026, revisión de Opus):**
- Lo puro de `fachada:subir` (argumentos, guardas, armado de la fila) vive en `lib/fachada/subida.ts` y se prueba en `lib/pruebas-fachada-subida.ts` (`pruebas:fachada-subida`, en `pruebas:puras`).
- Guardas antes de crear conexión o cliente: cada host remoto exige `--confirmar-produccion=<host>` (la base y, con `--medios` real, `NEXT_PUBLIC_SUPABASE_URL`); base local con Supabase remoto (o al revés) aborta por inconsistencia. Banderas desconocidas y `--bandera=valor` salen con exit 2.
- Alcance reducido al proyecto (`proyectoIds: [proyectoId]`). Con `--medios` solo sube lo que la geometría cita y avisa de los sobrantes; sin `--medios` avisa que la fila cita archivos que quizá no están en Storage y conserva `fuente_ref.medios`. `fuente_ref` lleva `fecha` ISO.
- `.gitattributes` (`*.json`, `*.sql`, `*.ts`, `*.md` con `eol=lf`): `git add --renormalize .` no generó ningún diff masivo (solo dos archivos míos que tenían CRLF).
- `rd71.json` no se tocó. Pendiente de Alberto: el polígono del predio.

**Vuelta 2 de la Fase 6 (5-dic-2026):**
- **Decisión (4-dic-2026, Alberto): la geometría real sale del repo; el polígono del predio permite reconstruir la superficie.** `rd71.json` pasó a `Desarrollo/plataforma/salida/rd71/fachada/rd71.json` (ignorado por `salida/`). `Desarrollo/plataforma/fachadas/` trae solo `ejemplo-torres.json` (sintético: cuerpos X/Y/Z, claves neutrales, calles inventadas, medios `fachada/ejemplo.jpg`) y un `README.md`.
- `pruebas:fachada-rd71` pasó a `pruebas:fachadas` (`lib/pruebas-fachadas.ts`): siempre revisa los JSON versionados; si existe la geometría real de RD71 corre además sus checks, y si no, la omite sin fallar (normal en CI).
- ⚠️ **Para la reescritura de historia de la Fase 8:** el commit `0e112d3` tiene `rd71.json` (con la geometría real) en la historia. Hay que sacarlo de la historia antes de publicar o fusionar.

**Cierre de la Fase 6 (5-dic-2026):** segunda revisión de Opus sin `bloquea`. La sesión principal cerró: `pruebas:fachadas` agregada a `pruebas:puras` (no estaba en la cadena), `fachadas/` solo admite `ejemplo-*.json`, comentario de idempotencia precisado, `*.sh text eol=lf` en `.gitattributes`. 🛑 **La rama no se publica** hasta la reescritura de historia de la Fase 8: los commits 0e112d3 y 5fa8424 contienen la geometría real de RD71; un push (aun para abrir PR o ver el ensayo de Vercel) la publicaría.

### Fase 7 · Integración con el resto de la plataforma
- Ficha de unidad (`/inventario/[unidad]`) → "ver en la fachada" (resalta la unidad).
- Resumen del proyecto y portafolio: miniatura del alzado.
- Asistente: herramienta tipada `ubicacion_de_unidad` (torre, nivel, orientación),
  **sin cifras**; su caso en `pruebas:asistente-protocolo`.
- **Hecho cuando:** los tres enlaces funcionan y las pruebas siguen en verde.

**Resultado de la Fase 7 (rama `fase-066-7-integracion`, 5-dic-2026):**
- **Ficha de unidad → fachada:** `claveEnFachadaDeUnidad` (`lib/queries/fachada.ts`) lee la unidad de `canonico.unidades_venta` por `seleccionarEn` (no la vista, que calcula la cobranza de todo el proyecto) y la fachada del proyecto; el enlace "Ver en la fachada" (`/fachada?unidad=<clave>`) solo sale si hay fachada y la clave tiene lugar. La página lee `?unidad=`, la normaliza con `normalizarClave`, la empareja con una unidad con lugar y se la pasa a `FachadaComercial` (`claveInicial`): llega seleccionada, con la ficha abierta y el foco en su celda. Clave inexistente: se ignora sin aviso.
- **Miniatura:** `MiniaturaFachada` (componente de servidor, solo colores de estatus, `aria-hidden`, enlace a la fachada) con `distribuirPorCuerpoYNivel`/`anchosPorM2`/`estiloDeUnidad`. **Decisión:** solo en el resumen del proyecto; **no en el portafolio**: pediría la geometría completa de N proyectos (`seleccionarEn` trae la fila entera con su JSON) por una tarjeta chica. Si se quiere después, hace falta una vista `lectura.*` ligera. Sin fachada no se muestra nada. Las lecturas nuevas de pantallas existentes (`fachadaParaMiniatura`, `claveEnFachadaDeUnidad`) llevan un `catch` de 42P01/42703 como cinturón (no como plan: el merge va solo tras aplicar 050, 051 y 052 en producción y `db:pull`, porque otras lecturas de fila completa de `unidades_venta` fallan sin la 051); llevan TODO para quitarlo.
- **Asistente:** `ubicacion_de_unidad` (novena herramienta). Es la primera con parámetro del modelo (`clave`, texto corto validado; el proyecto sigue cerrado en el catálogo): `DefinicionDeHerramienta.parametros` admite propiedades de texto, `ejecutar(args)` recibe los argumentos ya parseados (`agente.ts`, JSON roto = `{}`). Lógica pura en `lib/fachada/ubicacion.ts` (cuerpo, nivel, orden, terraza, vistas con su `hacia`, fuente "geometría de fachada del proyecto"); sin precio, estatus ni cobranza. Proyecto ajeno, sin fachada y clave sin lugar dan la misma respuesta `encontrada: false`.
- **Pruebas:** `pruebas:asistente-protocolo` (sección 4, geometría sintética X/Y; etiquetas = 9) y sección 22 de `pruebas:alcance` (enlace, miniatura y herramienta, con casos fuera de alcance).
- **No verificado:** el renderizado en navegador (miniatura, enlace, foco por `?unidad=`) y el uso real del modelo con la herramienta (`asistente:probar` requiere OpenRouter). Pendiente para la Fase 8.

**Vuelta 1 de correcciones de la Fase 7 (5-dic-2026, revisión de Opus):**
- **B1 (regla 1, candado de cifras):** `ubicacion_de_unidad` ya no devuelve nada que haya mandado el modelo (se quitó `clave` de "no encontrada"; en "encontrada" la llave sale de la geometría). Además, defensa de fondo: `DefinicionDeHerramienta.sinRespaldoDeCifras` y `respaldoDeLlamadas` (`verificar-cifras.ts`) excluyen sus resultados del respaldo; `agente.ts` guarda cada resultado con su bandera. Pruebas en `pruebas:verificar-cifras` (clave numérica inexistente, nivel/orden que igualan un monto, control con otra herramienta) y en `pruebas:asistente-protocolo`.
- **I1:** `ubicacionDeUnidad` atrapa 42P01/42703 (responde "no encontrada"); el error de una herramienta ya no llega crudo al modelo (texto genérico; el detalle a `console.error`).
- **I2 (deuda):** la miniatura sigue leyendo `v_fachada_unidades`. `v_unidades` no trae `fachada_clave` ni m² interior/exterior por separado (solo `m2_total`), así que no se puede pintar el mismo alzado sin una vista nueva (migración). Remedio futuro: una vista `lectura.*` ligera con clave, estatus y m².
- **M1:** los `catch` de 42P01/42703 llevan TODO de quitarse cuando la 051 esté en producción. **M2:** `pruebas:alcance` cubre el proyecto vecino fuera de alcance (contadora + `PROYECTO_AJENO`) para enlace, miniatura y herramienta, la clave/unidad de otro proyecto, y exige que la unidad de la aserción "sin lugar" exista.

**Cierre de la Fase 7 (5-dic-2026):** segunda revisión de Opus sin `bloquea` ni `importante`: B1 (la herramienta podía respaldar cifras con texto del modelo) resuelto en dos capas y verificado en todos los caminos del agente (HTTP, Telegram, segunda vuelta). La sesión principal cerró el menor m1 (sección 22 de alcance limpia `CLAVE-VECINA` sobrante y elige la unidad con `order by id`). Deuda: miniatura sobre `v_fachada_unidades` (vista ligera futura); `catch` 42P01/42703 a quitar tras aplicar la 051.

**Correcciones de la revisión final (Fase 8, 5-dic-2026):**
- **Aportadas con plan (D5) en la cobranza:** `conVentaRegistrada` excluye una aportada solo si `pactado_total` es null (sin plan en `v_cobranza_unidad`); `ESTATUS_SIN_VENTA` queda en disponible y cancelada. La tabla, el resumen y `cobranza_por_unidad` ya muestran la aportada con pago complementario. Textos corregidos (banda de totales, descripción de `inventario_del_proyecto`, comentarios). Capa cobranza de la fachada: una aportada sin cobrado ni por cobrar sigue como "permuta"; con por cobrar > 0 (o algo cobrado) muestra su avance (`UnidadPintable.porCobrar`, opcional). Pruebas: `pruebas-cobranza` (sin plan excluida, con plan incluida) y `pruebas-fachada-vista`. **Verificado en la desechable con RD71:** la suma de `por_cobrar` de las filas que deja el nuevo criterio coincide con `v_valor_proyecto.por_cobrar`; con el criterio anterior no coincidía.
- **Comentarios sobre desplegar antes de la 051:** corregidos. Los `catch` de 42P01/42703 son solo un cinturón; otras lecturas de fila completa de `unidades_venta` fallan con 42703 sin la 051, y `cobrado_especie`/`aportadas` exigen la 050. El merge va solo tras aplicar 050, 051 y 052 en producción y `db:pull`.
- **`sembrar-complementos-desde-json`:** `--simular` corre también la búsqueda y validación de partidas (`exigirNaturalezaCompatible`, naturaleza exigida en las nuevas) sin crear nada; `registrarDocumento` acota la búsqueda por hash al proyecto.

### Fase 8 · Evaluación final — *la hace la sesión principal*
- Rama integrada; correr: `typecheck`, `lint`, `pruebas:puras`, `build`,
  `pruebas:alcance` (CI), `datos:validar` (si P3 lo permite).
- Revisión de código de todo el diff (`/code-review high`).
- Prueba de la app en el navegador: login de un usuario con y sin alcance a RD71;
  las 8 pantallas del proyecto cargan sin errores de consola.
- Cifras de control: conciliación del comité contra la plataforma, al centavo.
- Informe: qué pasó, qué no se pudo verificar y por qué.

### Fase 9 · 3D: contexto y datos al pasar el cursor (pedido tras la vista previa local, 7-dic-2026)
- **Qué:** la vista 3D dibuja el `contexto` de la geometría como el prototipo
  (predio como terreno, nombres de calles sobre el suelo, arbolado en hilera o
  puntual). Si no hay predio, se dibuja un suelo neutro alrededor de los cuerpos.
  Al pasar el ratón sobre una unidad, se resalta y sale una tarjeta corta con sus
  datos. Al hacer clic se abre la ficha, ahora junto al 3D y no solo debajo del alzado.
- **Por qué:** en la vista previa faltaban el terreno y los árboles del prototipo,
  y en 3D no se veían los datos de la unidad.
- **Archivos:** `components/proyectos/fachada/motor-3d.ts`, `escena-3d.tsx`,
  `fachada-comercial.tsx`, helpers puros en `lib/fachada/` con sus pruebas en
  `lib/pruebas-fachada-vista.ts`.
- **Reglas:**
  - La tarjeta solo **formatea** datos de `lectura.v_fachada_unidades` con
    `lib/formato.ts`: no calcula $/m² ni nada más (regla 2).
  - La tarjeta no muestra al cliente.
  - No se versionan datos reales: las pruebas usan geometría sintética.
  - Todo objeto three.js nuevo se libera en `destruir()`.
- **Cómo se prueba:** `pruebas:puras`, typecheck, lint y build; luego, en la
  vista previa local con RD71, revisar el terreno, los árboles, la tarjeta al
  pasar el cursor y la ficha al hacer clic.

**Cierre de la Fase 9 (7-dic-2026):** Sonnet implementó (1c3f5b7). Opus aprobó con menores, sin `bloquea`, y la ronda de correcciones quedó en 17f05f2:
- terreno translúcido si hay niveles bajo banqueta (importa para la task 067);
- tope global de árboles;
- la tarjeta se mide y no se corta;
- se oculta al girar o hacer zoom;
- sin `setState` por cuadro;
- `aria-hidden`;
- pruebas de bordes y de que no sale el cliente.

En el navegador, con RD71 local, la sesión principal ajustó dos cosas (fdb9405):
- el encuadre, que ahora se calcula con las esquinas de la caja;
- los nombres de calle, que el mipmap borraba en la vista de conjunto: ahora llevan anisotropía, alfa premultiplicado y la tinta del texto principal.

Verificado en el navegador: terreno, árboles, calles, tarjeta al pasar el cursor y ficha al hacer clic.

No verificado:
- el modo claro;
- el giro de los textos de calle al rodear el modelo.

### Después (task 067, mismo flujo)
Reforma 2360 y Rancho Las Águilas: solo **Fase 2, 3 y 6** (datos + geometría). Ojo:
R2360 tiene geometría escalonada en cascada (cuerpos A/B sobre la barranca, niveles
negativos) — el esquema de la Fase 4 tiene que admitir niveles bajo banqueta y
cuerpos en vez de torres. Se diseña para eso desde la Fase 4.

## 6 · Archivos que cambian (resumen)

- `Desarrollo/plataforma/db/050_estatus_aportada.sql`, `051_fachada_proyecto.sql`, rollbacks, `NUMERACION.md`
- `lib/fachada/*`, `lib/queries/fachada.ts`, `lib/pruebas-fachada-*.ts`, `lib/pruebas-alcance.ts`
- `lib/subir-fachada.ts`, conversor de onboarding RD71
- `components/proyectos/fachada/*`, `app/(protegido)/proyectos/[proyectoId]/fachada/*`
- `lib/queries/lectura.ts`, `lib/etiquetas.ts` (si P2)
- `lib/asistente/herramientas.ts` (Fase 7)
- `Desarrollo/plataforma/fachadas/ejemplo-torres.json` (sintético), `Desarrollo/plataforma/fachadas/README.md`
- `package.json` (`three`, scripts nuevos)

## 7 · Bitácora de fases

| Fase | Rama / PR | Implementó | Revisión | Estado |
|---|---|---|---|---|
| 0 | `plan/066-rd71-fachada` (e9c16b0) | sesión principal | — | hecha 3-dic: reservas 050/051, datos en `salida/rd71/` |
| 1 | `fase-066-1-estatus-aportada` (a5a22c5…35872fa), sin PR | Sonnet (3 vueltas) | Opus: requiere cambios → aprobada con menores (N1, N2 cerrados) | hecha 4-dic en desechable; **falta aplicar 050 en prod + `db:pull` antes del merge** |
| 2 | `fase-066-2-alta-rd71` (87d797d…1979a9f), sin PR; incluye la edición `saldo_inicial` de la 050 | Sonnet (3 vueltas) | Opus: requiere cambios → aprobada con menores (cerrados) | hecha 4-dic en desechable (37 unidades, plan y presupuesto al centavo); decisiones D1–D5 de Alberto; **no va a prod sin la Fase 3 detrás** |
| 3 | `fase-066-3-modelo-cobranza` (c9b26d4…bc62129), sin PR; migración 052 | Sonnet (3 vueltas) | Opus: requiere cambios (B1 regla 7, I1–I5) → aprobada con menores (cerrados) | hecha 4-dic en desechable: compuerta RD71 en verde al centavo; decisiones de Alberto: manda el tablero, gastos pospuestos, aportadas en P&L, "Gasto Financiero" SJ = financiamiento, 9B sin cliente; **historial local con cifras: limpiar antes de push** |
| 4 | `fase-066-4-esquema-fachada`, sin PR; migración 051 | Sonnet | Opus | hecha 4-dic en desechable; **falta aplicar 051 en prod + `db:pull`** (revisión Opus pendiente) |
| 5 | `fase-066-5-componente-fachada` (desde f0d6302), sin PR; sin migración | Sonnet | Opus | hecha 4-dic; revisión Opus pendiente |
| 6 | | Sonnet | Opus | pendiente |
| 7 | `fase-066-7-integracion` (desde 09ed951), sin PR; sin migración | Sonnet | Opus | hecha 5-dic; revisión Opus pendiente; **la rama no se publica** (historia con geometría real, ver Fase 6) |
| 8 | | sesión principal | — | pendiente |

## Resultado de la Fase 8 · evaluación final (5-dic-2026, sesión principal)

- CI local sobre la rama integrada: `typecheck`, `lint`, `pruebas:puras` y `build` en verde (0 fallas).
- Revisión de código completa (`/code-review high`, 85 archivos): 5 hallazgos; 4 corregidos (aportadas con plan ocultas en cobranza, comentarios falsos sobre desplegar antes de la 051, `--simular` sin validar naturaleza, documento por hash sin acotar al proyecto) y 1 como deuda (el layout lee las geometrías completas).
- Compuerta de cifras de control de RD71 en la desechable: 37 unidades idénticas a la conciliación, delta 0.00. Suma de `por_cobrar` de la cobranza = `v_valor_proyecto.por_cobrar`.
- `pruebas:alcance`: verde sin RD71; con RD71 cargado, solo las 7 fallas de conteo fijo del montaje (no de aislamiento).
- Navegador (arnés temporal sin versionar, contra la desechable con RD71): 37/37 unidades dibujadas y cruce vacío; `?unidad=8a` abre 8A con su ficha; Escape cierra y devuelve el foco; capa Cobranza (la aportada con plan muestra su avance); 3D sin errores de consola; móvil correcto; usuario de otra organización → `sin_fachada`; `ubicacion_de_unidad` con clave numérica no la devuelve.
- No verificado: login real (requiere un Supabase de pruebas), subida de medios a Storage, asistente con el modelo real (OpenRouter).
- Historia: esta rama `task-066-rd71-fachada` es un solo commit sobre `origin/main` con el árbol final (sin la geometría real ni cifras de RD71 en ninguna versión). Las ramas `fase-066-*` conservan la historia completa **y no se publican**.
- Pendiente con aprobación de una persona: repo privado; aplicar 050/051/052 en producción con respaldo (medir antes la utilidad de San Jerónimo por la 052) y `db:pull`; cargar RD71 y su fachada en producción; luego PR → CI → ensayo de Vercel → merge.
