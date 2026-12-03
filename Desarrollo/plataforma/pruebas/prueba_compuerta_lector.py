"""Prueba del lector de base de la compuerta — task 009, Fase 0.

Verifica que `validar_carga.py --fuente db` reproduce las cifras del cliente
**estando la base contaminada a propósito**, y que sus dos filtros están vivos.

    ./db/desechable.sh
    python3 pruebas/prueba_compuerta_lector.py
    ./db/desechable.sh --tirar          # SIEMPRE: trae PII real

-------------------------------------------------------------------------------
🚨 POR QUÉ ESTA PRUEBA NO PUEDE CORRER CONTRA PRODUCCIÓN
-------------------------------------------------------------------------------
No es solo que escriba. Es que **ahí no mediría nada**: producción tiene una sola
organización, un solo proyecto y cero gastos cerrados (medido el 12-ago-2026), y
con esos datos las dos mutaciones del lector **sobreviven la batería entera**.

    quitar el filtro de proyecto_id   → mismo resultado, porque solo hay uno
    quitar el filtro de vigencia      → mismo resultado, porque no hay versiones

Un filtro que no se puede falsificar no es una defensa: es una línea de código
que nadie sabe si funciona. De ahí la base desechable, que sí tiene dos
proyectos, y de ahí el gasto cerrado que este archivo siembra.

-------------------------------------------------------------------------------
Qué contamina, y qué debería pasar si un filtro se cae
-------------------------------------------------------------------------------
| Contaminación                        | De dónde sale        | Si el filtro se cae |
|--------------------------------------|----------------------|---------------------|
| gasto de 999,999.00 en `proyecto-b`  | montaje_aislamiento  | egresos +999,999.00 |
| unidad de 1,000,000 en `proyecto-b`  | montaje_aislamiento  | valor +1,000,000    |
| gasto CERRADO de 7,777,777.77        | este archivo         | egresos +7,777,777.77 |

Los dos proyectos son de la **misma** organización, a propósito: es el error
realista —acotar por inquilino y creer que eso acota por proyecto— y es
exactamente lo que la mutación de `POR_ORGANIZACION` reproduce.
"""

from __future__ import annotations

import os
import sys
from decimal import Decimal
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RAIZ / "validacion"))

import validar_carga as compuerta  # noqa: E402

# La misma que arma `db/desechable.sh`. La base se llama `riberalta`, no
# `postgres`: conectarse a la equivocada da un esquema vacío y una prueba que
# "pasa" sin haber leído nada.
URL_DESECHABLE = "postgres://postgres:desechable@localhost:55432/riberalta"

# El gasto cerrado que el montaje de aislamiento no trae. Monto reconocible a
# simple vista en una salida: si aparece sumado, se ve de inmediato de dónde vino.
GASTO_CERRADO = Decimal("7777777.77")
BUSINESS_KEY_CERRADO = "prueba:gasto-cerrado"

VERDE, ROJO, GRIS, RESET = "\033[32m", "\033[31m", "\033[90m", "\033[0m"

fallas = 0


def afirmar(condicion: bool, descripcion: str, detalle: str = "") -> None:
    global fallas
    if condicion:
        print(f"  {VERDE}✓{RESET} {descripcion}")
    else:
        fallas += 1
        print(f"  {ROJO}✗ {descripcion}{RESET}")
        if detalle:
            print(f"    {GRIS}{detalle}{RESET}")


def exigir_desechable(url: str) -> None:
    """Sin esto, un `SUPABASE_DB_URL` heredado del entorno escribe en producción."""
    if not any(h in url for h in ("127.0.0.1", "localhost")):
        sys.exit(
            "Esta prueba ESCRIBE. Solo corre contra la base desechable en "
            "127.0.0.1. Levántala con ./db/desechable.sh"
        )


def sembrar_gasto_cerrado(conexion, proyecto_id, organizacion_id) -> None:
    """Un gasto con `vigente_hasta` puesto: la versión que el lector debe ignorar.

    🚨 **La idempotencia va con `not exists` y NO con `on conflict do nothing`**,
    y la diferencia se midió: `gastos_vigente_uk` es un índice **parcial**
    —`where conocido_hasta is null and vigente_hasta is null`—, así que un gasto
    con `vigente_hasta` puesto **no está cubierto por ningún índice único** y el
    `on conflict` nunca dispara. La primera versión de esta función lo usaba y
    decía en su docstring que era idempotente: la segunda corrida sembró el gasto
    dos veces y la contaminación pasó de 7,777,777.77 a 15,555,555.54.

    La prueba siguió en verde porque mide contra la contaminación real y no
    contra una constante — o sea que el defecto no la rompió, solo la fue
    inflando. Ese es exactamente el tipo de falla callada que este proyecto
    persigue, y apareció dentro de la prueba que existe para perseguirla.
    """
    with conexion.cursor() as cur:
        cur.execute(
            """
            insert into canonico.gastos
              (organizacion_id, proyecto_id, partida_id, monto, fecha,
               business_key, vigente_hasta)
            select %s, %s, p.id, %s, current_date, %s, current_date
            from canonico.partidas p
            where p.organizacion_id = %s
              and not exists (
                select 1 from canonico.gastos
                where proyecto_id = %s and business_key = %s
              )
            limit 1
            """,
            (organizacion_id, proyecto_id, GASTO_CERRADO,
             BUSINESS_KEY_CERRADO, organizacion_id,
             proyecto_id, BUSINESS_KEY_CERRADO),
        )


def main() -> int:
    url = os.environ.get("SUPABASE_DB_URL", URL_DESECHABLE)
    exigir_desechable(url)
    os.environ["SUPABASE_DB_URL"] = url

    # La compuerta abre su conexión en solo lectura, así que la siembra va por
    # una conexión propia. Que sean dos no es descuido: es lo que permite que la
    # compuerta siga sin poder escribir ni por accidente.
    import psycopg2

    compuerta._FUENTE = "db"
    ctx = compuerta.contexto_db()
    proyecto_id, organizacion_id = ctx["proyecto_id"], ctx["organizacion_id"]

    escritura = psycopg2.connect(url)
    escritura.autocommit = True
    sembrar_gasto_cerrado(escritura, proyecto_id, organizacion_id)

    print("\n  Prueba del lector de base de la compuerta · task 009 Fase 0\n")

    # -- 1. El fixture está contaminado ---------------------------------------
    #
    # Va primero y aborta si falla. Una prueba de aislamiento sobre un fixture
    # sin contaminar da verde por vacío: es el defecto que documenta el propio
    # desechable.sh, y el que hizo que prueba_rls.sql reportara verde midiendo
    # otra cosa.
    with escritura.cursor() as cur:
        cur.execute(
            "select count(*), coalesce(sum(monto), 0) from canonico.gastos "
            "where proyecto_id <> %s", (proyecto_id,))
        ajenos, monto_ajeno = cur.fetchone()
        cur.execute(
            "select count(*), coalesce(sum(monto), 0) from canonico.gastos "
            "where proyecto_id = %s and (vigente_hasta is not null "
            "or conocido_hasta is not null)", (proyecto_id,))
        cerrados, monto_cerrado = cur.fetchone()

    print(f"  {GRIS}Contaminación: {ajenos} gasto(s) de otro proyecto por "
          f"{monto_ajeno}, {cerrados} cerrado(s) por {monto_cerrado}{RESET}\n")

    if not ajenos or not cerrados:
        print(f"  {ROJO}El fixture no está contaminado: esta prueba no mediría "
              f"nada.{RESET}")
        print(f"  {GRIS}¿Corriste ./db/desechable.sh, que aplica el montaje de "
              f"aislamiento?{RESET}\n")
        return 1

    # -- 2. Con la base contaminada, las cifras siguen siendo las del cliente --
    controles = {
        c["clave"]: c
        for c in compuerta.json.loads(
            compuerta.CONTROLES.read_text(encoding="utf-8"))["controles"]
    }
    esperados = {
        clave: Decimal(str(c["esperado"])) for clave, c in controles.items()
    }
    limpio = compuerta.calcular()

    def cuadra(clave: str, valores: dict) -> bool:
        """La MISMA regla que usa la compuerta, no una copia estricta.

        Escribir aquí `==` fue el primer intento y falló contra
        `valor_total_proyecto` por una millonésima de peso: los precios de lista
        son `numeric(18,6)` y al sumar treinta arrastran ese resto. La compuerta
        ya define qué es "cuadra"; la prueba pregunta, no vuelve a decidir.
        """
        return compuerta.dentro_de_tolerancia(
            controles[clave], esperados[clave], valores[clave])

    for clave, que_prueba in [
        ("egresos_totales", "ignora el gasto ajeno y el cerrado"),
        ("valor_total_proyecto", "ignora la unidad del proyecto ajeno"),
        ("unidades_venta", "no cuenta la unidad del proyecto ajeno"),
    ]:
        afirmar(
            cuadra(clave, limpio),
            f"{clave} {que_prueba}",
            f"esperado {esperados[clave]}, obtenido {limpio[clave]}",
        )

    # -- 3. Mutación A: acotar por organización en vez de por proyecto --------
    #
    # El error realista, y el que no revienta. Los dos proyectos son del mismo
    # inquilino, así que el filtro de organización se cumple y no filtra nada.
    original_org = compuerta.POR_ORGANIZACION
    try:
        compuerta.POR_ORGANIZACION = frozenset(
            {"gastos", "unidades_venta", "unidades", "pagos_recibidos",
             "movimientos_capital", "traspasos_internos", "inversionistas",
             "partidas"}
        )
        mutado = compuerta.calcular()
    finally:
        compuerta.POR_ORGANIZACION = original_org

    # `not cuadra(...)` y no `!=`: matar la mutación significa que **la compuerta
    # reprobaría**, no que el número cambió. Un cambio por debajo del centavo no
    # la haría fallar, así que tampoco cuenta como muerta.
    afirmar(
        not cuadra("egresos_totales", mutado),
        "MUTACIÓN sin filtro de proyecto: egresos_totales se rompe",
        "el filtro de proyecto_id no está haciendo nada; la prueba no lo cubre",
    )
    afirmar(
        mutado["egresos_totales"] - limpio["egresos_totales"] == monto_ajeno,
        f"…y se rompe por exactamente el gasto ajeno ({monto_ajeno})",
        f"diferencia obtenida {mutado['egresos_totales'] - limpio['egresos_totales']}",
    )

    # -- 4. Mutación B: olvidar el filtro de vigencia -------------------------
    original_bi = compuerta.BITEMPORALES
    try:
        compuerta.BITEMPORALES = frozenset()
        mutado = compuerta.calcular()
    finally:
        compuerta.BITEMPORALES = original_bi

    afirmar(
        not cuadra("egresos_totales", mutado),
        "MUTACIÓN sin filtro de vigencia: egresos_totales se rompe",
        "el filtro bitemporal no está haciendo nada; el doble conteo del task "
        "010 pasaría sin que nadie se entere",
    )
    afirmar(
        mutado["egresos_totales"] - limpio["egresos_totales"] == monto_cerrado,
        f"…y se rompe por exactamente el gasto cerrado ({monto_cerrado})",
        f"diferencia obtenida {mutado['egresos_totales'] - limpio['egresos_totales']}",
    )

    # -- 5. El lector no puede escribir --------------------------------------
    #
    # `set_session(readonly=True)` es una promesa del docstring de contexto_db();
    # esto la vuelve una aserción.
    try:
        with ctx["conexion"].cursor() as cur:
            cur.execute("update canonico.gastos set nota = 'no' where false")
        pudo_escribir = True
    except psycopg2.Error:
        pudo_escribir = False

    afirmar(
        not pudo_escribir,
        "la conexión de la compuerta rechaza escrituras",
        "set_session(readonly=True) no está puesto: la compuerta puede tocar "
        "los datos que valida",
    )

    print()
    if fallas:
        print(f"  {ROJO}{fallas} aserción(es) fallida(s).{RESET}\n")
        return 1
    print(f"  {VERDE}Las dos mutaciones mueren y las cifras se sostienen.{RESET}")
    print(f"  {GRIS}No olvides ./db/desechable.sh --tirar: trae PII real.{RESET}\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())
