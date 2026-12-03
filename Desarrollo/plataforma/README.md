# Plataforma Riberalta · esquema canónico e ingesta

Implementación del modelo canónico de `Desarrollo/modelo-canonico/`, instanciado
y validado originalmente contra el proyecto histórico **Ahuehuetes** (2018–2025,
30 unidades, $309M de valor).

Estado: el esquema aplica limpio en Postgres 15, la migración carga, las vistas
reproducen el P&L del cliente y el aislamiento por rol está probado.

🚨 **1-sep-2026 — el perfil de mapeo nuevo ya existe y la compuerta pasa.**
`ingesta/mapping_profiles/ahuehuetes_v1.json` (contra `BD_Egresos/Ingresos/Unidades`)
quedó **legado** el 19-ago-2026: el cliente estandarizó a un formato nuevo de
14 pestañas, y el 27-ago-2026 retiró Ahuehuetes como proyecto de validación
en favor de **San Jerónimo**, sintético. El perfil activo es
`ingesta/mapping_profiles/modelo_financiero_ai_v1.json`, construido y probado
el 1-sep-2026 contra los 30 archivos mensuales sintéticos de San Jerónimo —
`Ejercido a la Fecha` de `Avance de Egresos` reconcilia al centavo contra
`canonico.gastos` en los meses 1, 6, 15 y 30. Detalle completo, incluida la
tensión sin resolver con la validación contractual contra Ahuehuetes (±5%,
carta firmada), en
`Desarrollo/ai_docs/tasks/021_perfil_mapeo_modelo_financiero_ai.md`.

Todavía sin resolver: quién es la fuente de `unidades_venta` para este
formato (§11 del task 021) — mientras tanto, `pagos_recibidos.unidad_venta_id`
queda `null` a propósito en toda carga con este perfil.

---

## Qué hay aquí

```
db/                    esquema SQL, en orden de migración
  000_shim_auth_pruebas.sql   simula auth de Supabase (solo pruebas locales)
  001_extensiones.sql         extensiones, esquemas, funciones base
  002_tenancy.sql             organizaciones, usuarios, acceso por proyecto
  003_catalogos.sql           partidas, cuentas y alias, terceros
  004_proyectos_inventario.sql  proyectos, supuestos, unidades, obra, licencias
  005_ingesta_provenance.sql  documentos, perfiles de mapeo, staging
  006_dinero.sql              gastos, presupuesto, cobranza, comisiones
  007_capital.sql             socios, aportaciones, traspasos, préstamos
  008_rls.sql                 Row Level Security
  009_vistas_lectura.sql      la capa de lectura: toda métrica se computa aquí
  010_grants.sql              privilegios por rol de Supabase
  rollback/                   reverso de cada migración + ciclo completo
  pruebas/                    verificación y prueba de aislamiento por rol
  aplicar.sh                  aplica todo contra una URL de Postgres

ingesta/
  mapping_profiles/
    ahuehuetes_v1.json               perfil LEGADO (BD_Egresos/Ingresos/Unidades)
    modelo_financiero_ai_v1.json     perfil ACTIVO (Conglomerado de Gastos/Ingresos)
  pruebas_fixtures/
    san_jeronimo_sintetico/            30 meses sintéticos, Mes 01..30.xlsx
    generar_san_jeronimo_sintetico.py  el generador, para reproducir o ajustar
  etl_consolidado.py            ahuehuetes_v1 — Excel -> CSV canónicos (legado)
  etl_modelo_financiero_ai.py   modelo_financiero_ai_v1 — Excel -> CSV canónicos (activo)
  normalizacion.py               llaves determinísticas y saneamiento
  pruebas_normalizacion.py       pruebas de las funciones que manejan dinero

validacion/
  cifras_control.json                          Ahuehuetes — cifras que el cliente reconoce
  cifras_control_modelo_financiero_ai.json      San Jerónimo — consistencia interna, no contractual (ver nota en el archivo)
  validar_carga.py       compuerta: recalcula y compara contra las cifras de control (--controles elige cuáles)

pruebas/
  prueba_compuerta_lector.py   que los filtros del lector de base estén vivos

docs/
  hallazgos-modelo-ahuehuetes.md   perfilado del archivo y preguntas abiertas

salida/                  CSV generados por el ETL (no se versionan: llevan PII)
```

---

## Cómo correrlo

```bash
# 1. Excel del cliente -> CSV canónicos + carga.sql
python3 ingesta/etl_consolidado.py --archivo "~/Downloads/Ahuehuetes AI.xlsx"

# 2. Pruebas de las funciones críticas
python3 ingesta/pruebas_normalizacion.py

# 3. Compuerta de validación
#
# 🚨 Desde el 12-ago-2026 lee la BASE por omisión, no los CSV (task 009).
# Es solo lectura y necesita SUPABASE_DB_URL, que saca de
# ~/.config/riberalta/.env.produccion si no está en el entorno.
python3 validacion/validar_carga.py

# El lector viejo se conserva, y sirve para correrla sin credenciales:
python3 validacion/validar_carga.py --fuente csv

# 3b. Prueba del lector de base — necesita la desechable arriba, porque contra
#     producción sus dos mutaciones sobreviven: hay un solo proyecto y cero
#     gastos cerrados, así que los filtros no se pueden falsificar ahí.
./db/desechable.sh && python3 pruebas/prueba_compuerta_lector.py
./db/desechable.sh --tirar     # SIEMPRE: trae PII real

# 4. Esquema + carga + verificación contra una base real
./db/aplicar.sh --url "postgres://postgres:pass@localhost:5432/riberalta" \
                --con-shim --cargar --probar
```

### El perfil nuevo (modelo_financiero_ai_v1, task 021)

```bash
# 1. Excel del cliente -> CSV canónicos + carga.sql
python3 ingesta/etl_modelo_financiero_ai.py \
  --archivo "ingesta/pruebas_fixtures/san_jeronimo_sintetico/San Jeronimo Sintetico - Mes 30.xlsx" \
  --proyecto san_jeronimo --org riberalta

# 2. Compuerta, contra las cifras de control de San Jerónimo (no las de Ahuehuetes)
python3 validacion/validar_carga.py --fuente csv \
  --controles validacion/cifras_control_modelo_financiero_ai.json
```

🚨 **Este entorno tenía pandas roto** (numpy 2.x contra `numexpr`/`bottleneck`
compilados para numpy 1.x) — `import pandas` tronaba con `ImportError:
_ARRAY_API not found`, lo que también habría bloqueado `etl_consolidado.py`.
Se corrigió el 1-sep-2026 con
`pip3 install -U --force-reinstall numexpr bottleneck`, que de paso subió
`numpy` a 2.5.2 en el `base` de Anaconda — **entorno compartido con otros
proyectos**, no exclusivo de este repo. `pip` avisó conflictos con paquetes
no relacionados (`gensim`, `scipy`, `numba`, `contourpy`, `rapidocr-onnxruntime`,
`unstructured`, todos piden `numpy<2`). No se investigó más porque no es
scope de este task; si algo de eso truena, es el origen probable.

`--con-shim` es **solo para bases de prueba desechables**: aplica un `auth.uid()`
simulado. Contra un Supabase real se omite — ese esquema ya existe ahí, y
sobrescribirlo rompería el RLS de todas las aplicaciones de la instancia. Por eso
el shim es opt-in y no el default.

Requiere Postgres 15 o superior. Las vistas usan `security_invoker`, que no
existe antes de 15; sin él una vista sería un túnel para saltarse el aislamiento
entre organizaciones.

---

## Resultado de la validación — San Jerónimo (modelo_financiero_ai_v1, activo)

🚨 Esto **no** es una validación contra la palabra del cliente — San Jerónimo
es sintético a propósito (task 021 §2.2). Reconcilia dos cálculos
independientes dentro del mismo archivo: el ledger (`Conglomerado de Gastos`)
contra el rollup de `Avance de Egresos`. Cifras de Mes 30, el estado final de
los 30 meses; verificado también en los meses 1, 6 y 15.

| Control | Avance de Egresos | Canónico | Delta |
|---|---:|---:|---:|
| Egresos totales | 810,389,633.41 | 810,389,633.41 | 0.00 |
| Renglones de gastos | 188 | 188 | 0 |
| Renglones de pagos | 1,630 | 1,630 | 0 |

Las nueve partidas de egreso cuadran una por una al centavo. `cobrado` no se
valida todavía: `unidad_venta_id` queda `null` a propósito en este perfil
(§11 del task 021), así que no hay contra qué reconciliarlo.

```
python3 validacion/validar_carga.py --fuente csv \
  --controles validacion/cifras_control_modelo_financiero_ai.json
```

---

## Resultado de la validación — Ahuehuetes (ahuehuetes_v1, legado)

La compuerta compara lo que el modelo canónico calcula contra las cifras que el
cliente reconoce en su P&L. El contrato de Fase 1 fija ±5%.

| Control | Cliente | Canónico | Delta |
|---|---:|---:|---:|
| Total egresos | 254,076,484.16 | 254,076,484.16 | 0.00 |
| Valor del proyecto | 309,078,486.12 | 309,078,486.12 | 0.00 |
| Vendido | 261,009,565.62 | 261,009,565.62 | 0.00 |
| Por vender | 48,068,920.50 | 48,068,920.50 | 0.00 |
| Utilidad neta | 55,002,001.96 | 55,002,001.96 | 0.00 |
| Margen | 17.7955% | 17.7955% | 0.0000% |
| Unidades vendidas | 26 | 26 | 0 |
| Capital aportado | 77,795,200.00 | 77,795,200.00 | 0.00 |
| Cobrado | 228,140,031.59 | 227,393,628.03 | −746,403.56 |

Las once partidas de egreso cuadran una por una al centavo.

El único delta es el cobrado, y no es ruido: el P&L lo toma de una columna
capturada a mano en `BD_Unidades`, mientras que el canónico lo suma de los
cobros individuales. La diferencia está concentrada **íntegramente en una
unidad, P1-02**. Las otras 27 unidades con cobros cuadran al centavo. Es una
pregunta para el cliente, no un error de migración: 0.33% sobre el cobrado,
contra un margen contractual del 5%.

---

## Las tres decisiones que hacen que los números cuadren

**1. El capital no es gasto.**
`BD_Egresos` mezcla partidas de costo con aportaciones de socios, retornos y
traspasos entre cuentas propias. Sumar la columna completa da $415,532,373.30
contra un P&L de $254,076,484.16. La diferencia es exactamente
$161,455,889.14 = aportaciones ($77,795,200) + retornos ($48,518,692.04) +
traspasos ($35,141,997.10). Separarlos en `movimientos_capital` y
`traspasos_internos` reconstruye el resultado con delta cero. No es un error de
la contadora: para tesorería sí son salidas de dinero. Pero no consumen
utilidad, y mezclarlas rompe el margen.

**2. Los préstamos no son venta.**
$8.9M entraron capturados como ingreso sin unidad asignada, bajo
"General"/"Averiguar". Son la deuda que se levantó para pagar la salida
anticipada de un socio. Van a `prestamo_movimientos`.

**3. La unidad física no es la unidad de venta.**
"PB-03 y PB-04" es un renglón de venta sobre dos departamentos. Son 30 renglones
sobre 32 unidades físicas. Con una sola tabla, o se pierden los m2 o se duplica
el contrato.

Ninguna de las tres se resuelve limpiando el archivo a mano cada mes. Las tres
están declaradas en el perfil de mapeo, que es dato versionado: la contadora
sigue capturando como quiera y el ruteo lo hace el sistema.

---

## Aislamiento por rol, probado

> **Nota del 6-ago-2026.** La tabla de abajo es el **registro de la prueba
> corrida sobre el modelo de roles anterior**, cuando existía el rol
> `inversionista`. Ese rol se retiró del producto de Fase 1 (ver
> `ai_docs/tasks/016_simplificacion_del_modelo_de_roles.md`): hoy hay dos
> roles, `supervisor` y `usuario`, y los dos ven costos dentro de su alcance.
>
> Se conserva porque documenta que el mecanismo funcionó y cómo se verificó.
> **Lo que la prueba tiene que verificar ahora es otra cosa:** que un `usuario`
> asignado a un proyecto no alcance los demás. Y hoy no lo verifica —
> `prueba_rls.sql:55` siembra un usuario con el rol retirado, y como el archivo
> corre con `ON_ERROR_STOP off`, cuando ese valor desaparezca del enum el INSERT
> fallará en silencio y la prueba seguirá reportando verde midiendo otra cosa.
> Rediseñarla es parte del task 016, Fase 1.

> 🚨 **Actualización del 10-ago-2026 (task 019): esta sección describe el mundo
> anterior.** `prueba_rls.sql` se retiró. Quien verifica el aislamiento hoy es
> `npm run pruebas:alcance`, y lo verifica contra la frontera de
> `lib/db/alcance.ts`, no contra RLS: la aplicación conecta con el rol
> `postgres` (`rolbypassrls`), así que las políticas ya no la filtran. Lo que
> queda de aquel archivo es su montaje, en `db/pruebas/montaje_aislamiento.sql`,
> que **solo inserta fixtures**. Lo de abajo se conserva porque documenta cómo se
> verificó el mecanismo mientras estuvo vigente.

`db/pruebas/montaje_aislamiento.sql` monta dos organizaciones y cuatro usuarios.
La prueba que los usaba consultaba con el rol `authenticated` —el de la
aplicación y el del asistente—, no con superusuario: un superusuario evita RLS y
haría pasar cualquier prueba.

| | Editor interno | Inversionista | Tenant ajeno |
|---|---:|---:|---:|
| Gastos | 455 | 0 | 0 |
| Movimientos de capital | visibles | 0 | 0 |
| Comisiones | visibles | 0 | 0 |
| Cuentas de tesorería | 11 | 0 | 0 |
| Terceros | 158 | 24 | 0 |
| Unidades | 30 | 30 | 0 |
| Cobros | 284 | 284 | 0 |
| Margen en `v_pyl` | 17.7955% | null | — |

En aquella corrida el inversionista veía inventario y cobranza —su retorno— y ni
un peso de costo o capital; del catálogo de compradores alcanzaba a los 24
ligados a su proyecto, no a los 158 del tenant.

**La tesis que sobrevive al cambio de modelo:** la restricción vive en la base,
no en el prompt. Un modelo de lenguaje no puede filtrar lo que su conexión no
puede leer. Eso es lo que permite exponer un asistente conversacional sin
construir un segundo sistema — y sigue siendo cierto para el aislamiento por
organización y por proyecto, que es el que queda.

Dos detalles que importan más de lo que parecen:

**Un margen oculto es `null`, no cero.** Si las vistas dejaran los egresos en
cero —que es lo que RLS produce naturalmente— el margen saldría 100%. La vista
sería segura y aun así estaría entregando una cifra falsa. Ocultar no es lo
mismo que mentir. El principio sobrevivió al retiro del rol que lo originó, y el
code review del task 004 encontró su reverso en la aplicación: `sum()` sobre
cero filas devuelve `NULL`, y `Number(null)` en TypeScript es `0`.

**La prueba verifica intentos de escritura, no solo lecturas.** Un admin que
intenta auto-promoverse a owner, un borrado del RBAC de otro tenant, y una
llamada a `cerrar_version()` sobre un hecho ajeno. Los tres son rechazados.

---

## Qué falta

**Insumos pendientes del cliente** (bloquean módulos, no el esquema):

- Presupuesto baseline por partida. Sin él, `v_real_vs_presupuesto` queda a
  medias y es el corazón del valor prometido.
- Plan de pagos pactado por contrato, para poblar `plan_pagos` y que la vista de
  cobranza compare contra algo.
- Formato de licencias con vigencias, responsable y dependencia.
- Catálogo bancario oficial: los alias de `Pago_en` están agrupados por
  hipótesis (últimos dígitos), falta confirmarlos.

**Preguntas abiertas**: ver `docs/hallazgos-modelo-ahuehuetes.md`, sección 8.
Las de mayor impacto son el significado de las columnas FTE y PDA —si alguna es
un folio estable, se vuelve la llave de idempotencia de la ingesta— y la
diferencia de $746,403.56 en P1-02.

**Fuera de alcance de Fase 1, diseñado pero no construido**: deuda bancaria
(crédito puente, disposiciones, servicio de deuda) y el módulo de activo
estabilizado (rentas, NOI, cap rate). El esquema los admite por configuración,
sin reconstrucción.

---

## Nota de operación

`salida/` contiene datos con PII de clientes e inversionistas y no se versiona.
El `.gitignore` la excluye. El archivo fuente `.xlsb` tampoco va al repo.
