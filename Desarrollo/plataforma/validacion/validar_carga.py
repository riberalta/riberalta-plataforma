"""Compuerta de validación de la migración de Ahuehuetes.

Recalcula las mismas métricas que el cliente reconoce en su P&L, y compara. La
lógica de agregación replica la de `db/009_vistas_lectura.sql`: si el resultado
cuadra aquí, cuadra en la base.

El contrato de Fase 1 fija una tolerancia de ±5%. Este script es más estricto:
exige coincidencia exacta en todo lo que debe cuadrar al centavo y reserva la
tolerancia para el único control donde el propio archivo del cliente se
contradice consigo mismo (el cobrado).

    python3 validacion/validar_carga.py                # lee la base (por omisión)
    python3 validacion/validar_carga.py --fuente csv   # lee salida/*.csv

Devuelve código de salida 1 si algún control crítico falla.

-------------------------------------------------------------------------------
🚨 DE DÓNDE LEE, Y POR QUÉ CAMBIÓ — task 009, decisión de Alex del 12-ago-2026
-------------------------------------------------------------------------------
Hasta hoy esta compuerta leía **solo** los CSV de `salida/`. Eso funcionaba
mientras el único camino a `canonico` fuera el ETL de esta carpeta, que los
escribe de paso. Con la ingesta convertida en servicio, ese camino deja de ser el
único, y entonces validar los CSV es validar un artefacto intermedio en vez del
producto: la compuerta daría verde leyendo archivos que nadie volvió a escribir.

Lo que cambió es **únicamente de dónde salen los diccionarios**. `calcular()`,
`egresos_por_partida()` y todo el formato quedaron intactos, a propósito: la
compuerta vale porque su aritmética es una **implementación independiente** de
las vistas de `lectura`, y esa independencia se pierde en cuanto alguien la
"moderniza" haciéndola consultar `lectura.v_*`. Por eso lee **tablas base**.

`--fuente csv` se conserva y no es nostalgia: es la prueba del cambio. Sobre los
mismos datos, los dos lectores tienen que dar las mismas catorce cifras y las
mismas once partidas. Y deja correr la compuerta sin credenciales.
"""

from __future__ import annotations

import argparse
import csv
import json
import os
import sys
from collections import defaultdict
from decimal import Decimal
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
SALIDA = RAIZ / "salida"
CONTROLES = RAIZ / "validacion" / "cifras_control.json"
ENV_PRODUCCION = Path.home() / ".config" / "riberalta" / ".env.produccion"

VERDE, ROJO, AMARILLO, GRIS, RESET = (
    "\033[32m", "\033[31m", "\033[33m", "\033[90m", "\033[0m"
)

# --------------------------------------------------------------------------- #
# Lectura
# --------------------------------------------------------------------------- #

# 🚨 Las únicas tablas bitemporales que esta compuerta lee. Verificado contra el
# esquema el 12-ago-2026, no contra los comentarios: de las ocho que consulta,
# **solo `gastos`** tiene `vigente_hasta` y `conocido_hasta`. Las bitemporales de
# la base son cuatro —`gastos`, `presupuesto`, `plan_pagos` y `supuestos`— y las
# otras tres no entran aquí.
#
# Sin este filtro, el día que el task 010 promueva la primera corrección de un
# gasto, la versión vieja y la nueva se suman las dos. **No revienta: cuenta de
# más**, que es el modo de falla que esta compuerta existe para atrapar.
#
# 066 (RD71, fase 3): `plan_pagos` entra a la lista porque la comparación por
# unidad lo lee (lo pactado de una aportada con plan). Solo se agrega una tabla
# que antes no se leía: ninguna cifra existente cambia.
BITEMPORALES = frozenset({"gastos", "plan_pagos"})

# `partidas` es catálogo de organización y **no tiene `proyecto_id`**. Acotarla
# por proyecto no sería defensa de más: sería una columna inexistente.
POR_ORGANIZACION = frozenset({"partidas"})

_FUENTE = "db"
_CONTEXTO_DB: dict | None = None
# Distinto proyecto, distintas cifras de control (task 021): San Jerónimo
# valida contra validacion/cifras_control_modelo_financiero_ai.json, no
# contra el de Ahuehuetes. Se fija en main() ANTES de calcular(), igual que
# _FUENTE — CONTROLES sigue siendo el default para no romper el uso de
# siempre sin --controles.
_CONTROLES_PATH = CONTROLES


def leer(tabla: str) -> list[dict]:
    """El único punto donde se decide de dónde salen los datos.

    Devuelve siempre `list[dict]` con **valores de texto**, exactamente como los
    entrega `csv.DictReader`. Esa equivalencia no es estética: `calcular()`
    compara `p.get("cancelado")` contra `("False", "false", "", None)`, así que
    un `False` de Postgres —booleano de verdad— **excluiría el pago en silencio**
    y el cobrado bajaría sin que nada fallara.
    """
    return leer_csv(tabla) if _FUENTE == "csv" else leer_db(tabla)


def leer_csv(tabla: str) -> list[dict]:
    ruta = SALIDA / f"{tabla}.csv"
    if not ruta.exists():
        return []
    with ruta.open(encoding="utf-8") as fh:
        return list(csv.DictReader(fh))


def como_csv(valor) -> str:
    """La misma representación que produciría `csv.DictReader`.

    `None` es cadena vacía —así lo escribe el ETL y así lo lee `dec()`—, y los
    booleanos van como `True`/`False`, que es lo que `str()` de Python produjo al
    escribir los CSV. Todo lo demás pasa por `str()`: `Decimal("6900.00")` da
    `"6900.00"`, una fecha da `"2018-08-30"` y un UUID su forma canónica.
    """
    if valor is None:
        return ""
    if isinstance(valor, bool):
        return "True" if valor else "False"
    return str(valor)


def contexto_db() -> dict:
    """Conexión de solo lectura y el proyecto sobre el que se valida.

    Se resuelve una vez. El `set_session(readonly=True)` no es adorno: esta
    herramienta corre contra **producción**, con PII real, y lo único que tiene
    permitido hacer es `select`. Que lo impida el driver y no la disciplina.
    """
    global _CONTEXTO_DB
    if _CONTEXTO_DB is not None:
        return _CONTEXTO_DB

    try:
        import psycopg2
        import psycopg2.extras
    except ImportError:  # pragma: no cover - depende del entorno
        sys.exit(
            "psycopg2 no está instalado. Instálalo, o corre la compuerta contra "
            "los CSV con --fuente csv."
        )

    url = os.environ.get("SUPABASE_DB_URL") or url_de_env_produccion()
    if not url:
        sys.exit(
            f"Falta SUPABASE_DB_URL. Se buscó en el entorno y en {ENV_PRODUCCION}. "
            f"Ojo: la variable es SUPABASE_DB_URL, no DATABASE_URL."
        )

    cfg = json.loads(_CONTROLES_PATH.read_text(encoding="utf-8"))
    slug = os.environ.get("PROYECTO_SLUG") or cfg["proyecto"]

    conexion = psycopg2.connect(url)
    conexion.set_session(readonly=True, autocommit=True)

    with conexion.cursor() as cur:
        cur.execute(
            "select id, organizacion_id from canonico.proyectos where slug = %s",
            (slug,),
        )
        filas = cur.fetchall()

    # 🚨 Cero y dos son fallas distintas y las dos son ruidosas a propósito.
    #
    # `proyectos` es único por `(organizacion_id, slug)`, no por `slug`: el día
    # que entre el segundo cliente con un proyecto llamado igual, esta consulta
    # devuelve dos filas. Quedarse con la primera validaría el proyecto de otro
    # inquilino y todos los controles darían números plausibles y ajenos.
    if not filas:
        sys.exit(f"No existe ningún proyecto con slug '{slug}'.")
    if len(filas) > 1:
        sys.exit(
            f"El slug '{slug}' existe en {len(filas)} organizaciones. Acota con "
            f"PROYECTO_SLUG o valida por organización: quedarse con el primero "
            f"validaría el proyecto de otro inquilino."
        )

    proyecto_id, organizacion_id = filas[0]
    _CONTEXTO_DB = {
        "conexion": conexion,
        "cursor_dict": psycopg2.extras.RealDictCursor,
        "proyecto_id": proyecto_id,
        "organizacion_id": organizacion_id,
        "slug": slug,
    }
    return _CONTEXTO_DB


def url_de_env_produccion() -> str | None:
    """`SUPABASE_DB_URL` de `~/.config/riberalta/.env.produccion`, si está."""
    if not ENV_PRODUCCION.exists():
        return None
    for linea in ENV_PRODUCCION.read_text(encoding="utf-8").splitlines():
        linea = linea.strip()
        if not linea or linea.startswith("#") or "=" not in linea:
            continue
        clave, _, valor = linea.partition("=")
        if clave.strip() == "SUPABASE_DB_URL":
            return valor.strip().strip('"').strip("'")
    return None


def leer_db(tabla: str) -> list[dict]:
    """La misma tabla que el CSV, leída de `canonico` y acotada.

    Dos filtros, y ninguno es opcional:

    - **`proyecto_id`** (u `organizacion_id` para el catálogo). El CSV era de un
      proyecto por construcción; la base es de todos. Sin esto, el segundo
      proyecto que se cargue infla los catorce controles a la vez.
    - **Vigencia**, solo donde existe. Ver `BITEMPORALES`.
    """
    ctx = contexto_db()

    if tabla in POR_ORGANIZACION:
        donde, parametros = "organizacion_id = %s", (ctx["organizacion_id"],)
    else:
        donde, parametros = "proyecto_id = %s", (ctx["proyecto_id"],)

    if tabla in BITEMPORALES:
        donde += " and vigente_hasta is null and conocido_hasta is null"

    # El nombre de tabla no puede ir parametrizado, así que se compone — y por
    # eso sale de las constantes de este archivo y nunca de una entrada.
    consulta = f"select * from canonico.{tabla} where {donde}"

    with ctx["conexion"].cursor(cursor_factory=ctx["cursor_dict"]) as cur:
        cur.execute(consulta, parametros)
        return [
            {clave: como_csv(valor) for clave, valor in fila.items()}
            for fila in cur.fetchall()
        ]


def dec(valor) -> Decimal:
    if valor in (None, ""):
        return Decimal(0)
    return Decimal(str(valor))


_POR_UNIDAD: dict[str, dict] | None = None


def por_unidad() -> dict[str, dict]:
    """Calcula una sola vez por corrida (`main` lo reinicia) y reparte el resultado."""
    global _POR_UNIDAD
    if _POR_UNIDAD is None:
        _POR_UNIDAD = _calcular_por_unidad()
    return _POR_UNIDAD


def _calcular_por_unidad() -> dict[str, dict]:
    """Pagado y por cobrar de cada unidad, desde las tablas base (066, fase 3).

    Implementación independiente de `lectura.v_unidades`, como el resto de este
    archivo. Reglas (050 + D5): `pagado` = caja + especie/permuta aplicados a la
    unidad; `por_cobrar` = precio − pagado; en una `aportada` es 0 sin plan de
    pagos y `pactado_total − pagado` con plan. `por_cobrar` es None si la
    unidad no tiene precio (mismo nulo que la vista).
    """
    unidades = leer("unidades_venta")
    pagos = leer("pagos_recibidos")
    plan = leer("plan_pagos")

    pagado: dict[str, Decimal] = defaultdict(Decimal)
    especie: dict[str, Decimal] = defaultdict(Decimal)
    for p in pagos:
        if p.get("unidad_venta_id") and p.get("cancelado") in ("False", "false", "", None):
            pagado[p["unidad_venta_id"]] += dec(p["monto"])
            if (p.get("forma_pago") or "") in ("especie", "permuta"):
                especie[p["unidad_venta_id"]] += dec(p["monto"])
    pactado: dict[str, Decimal] = defaultdict(Decimal)
    for pl in plan:
        if pl.get("unidad_venta_id"):
            pactado[pl["unidad_venta_id"]] += dec(pl["monto"])

    resultado: dict[str, dict] = {}
    for u in unidades:
        uid = u["id"]
        if u["estatus"] == "aportada":
            por_cobrar = pactado[uid] - pagado[uid] if uid in pactado else Decimal(0)
        elif u.get("precio_lista") in (None, ""):
            por_cobrar = None
        else:
            por_cobrar = dec(u["precio_lista"]) - pagado[uid]
        resultado[u["etiqueta"]] = {
            "estatus": u["estatus"],
            "pagado": pagado[uid],
            "pagado_caja": pagado[uid] - especie[uid],
            "pagado_especie": especie[uid],
            "por_cobrar": por_cobrar,
        }
    return resultado


def calcular() -> dict:
    """Reproduce lectura.v_pyl, v_valor_proyecto e v_inventario desde los CSV."""
    gastos = leer("gastos")
    unidades_venta = leer("unidades_venta")
    unidades = leer("unidades")
    pagos = leer("pagos_recibidos")
    capital = leer("movimientos_capital")
    traspasos = leer("traspasos_internos")
    inversionistas = leer("inversionistas")

    egresos = sum(dec(g["monto"]) for g in gastos)
    valor_total = sum(dec(u["precio_lista"]) for u in unidades_venta)
    # 050 (task 066): una unidad `aportada` (permuta) no es venta ni está a la
    # venta. v_valor_proyecto.vendido excluye disponible Y aportada; valor_total
    # la sigue incluyendo. Sin aportadas, la cifra es idéntica a la de antes.
    vendido = sum(
        dec(u["precio_lista"]) for u in unidades_venta
        if u["estatus"] not in ("disponible", "aportada")
    )
    aportadas = sum(1 for u in unidades_venta if u["estatus"] == "aportada")
    por_vender = sum(
        dec(u["precio_lista"]) for u in unidades_venta if u["estatus"] == "disponible"
    )
    # El cobrado solo cuenta pagos aplicados a una unidad, igual que v_unidades.
    # 050: y solo caja. forma_pago 'especie' / 'permuta' no es caja: va aparte
    # (cobrado_especie), que sí resta del por_cobrar pero no entra a cobrado.
    # I1: ni la caja ni la especie de una unidad `aportada` entran a esos dos.
    def _aplicado(p) -> bool:
        return bool(p.get("unidad_venta_id")) and p.get("cancelado") in (
            "False", "false", "", None,
        )

    def _es_especie(p) -> bool:
        return (p.get("forma_pago") or "") in ("especie", "permuta")

    # I1 (050): v_valor_proyecto.cobrado y la especie EXCLUYEN a las unidades
    # aportadas (lo que paga una aportada con plan no reduce el por cobrar de las
    # ventas). El total de caja con aportadas incluidas sigue disponible aparte
    # (`caja_total`, `especie_total`), que es lo que suma una conciliación por pagos.
    aportada_ids = {u["id"] for u in unidades_venta if u["estatus"] == "aportada"}

    def _de_aportada(p) -> bool:
        return p.get("unidad_venta_id") in aportada_ids

    caja_total = sum(dec(p["monto"]) for p in pagos if _aplicado(p) and not _es_especie(p))
    especie_total = sum(dec(p["monto"]) for p in pagos if _aplicado(p) and _es_especie(p))
    cobrado = sum(
        dec(p["monto"]) for p in pagos
        if _aplicado(p) and not _es_especie(p) and not _de_aportada(p)
    )
    cobrado_especie = sum(
        dec(p["monto"]) for p in pagos
        if _aplicado(p) and _es_especie(p) and not _de_aportada(p)
    )
    unidades_calculadas = por_unidad()
    por_cobrar_aportadas = sum(
        (u["por_cobrar"] or Decimal(0) for u in unidades_calculadas.values()
         if u["estatus"] == "aportada"),
        Decimal(0),
    )
    # Igual que v_valor_proyecto.por_cobrar (050): vendido − caja − especie (sin
    # aportadas) + lo que deben las aportadas con plan (D5: 0 sin plan).
    por_cobrar = vendido - cobrado - cobrado_especie + por_cobrar_aportadas
    utilidad = valor_total - egresos

    return {
        # 066 fase 3: sumas por unidad (ver `por_unidad`).
        "pagado_unidades": sum(
            (u["pagado"] for u in unidades_calculadas.values()), Decimal(0)
        ),
        "por_cobrar_unidades": sum(
            (u["por_cobrar"] or Decimal(0) for u in unidades_calculadas.values()),
            Decimal(0),
        ),
        "egresos_totales": egresos,
        "valor_total_proyecto": valor_total,
        "vendido": vendido,
        "por_vender": por_vender,
        "cobrado": cobrado,
        "cobrado_especie": cobrado_especie,
        "caja_total": caja_total,
        "especie_total": especie_total,
        "por_cobrar": por_cobrar,
        "aportadas": Decimal(aportadas),
        "utilidad_neta": utilidad,
        "margen_pct": (utilidad / valor_total * 100) if valor_total else Decimal(0),
        "unidades_venta": Decimal(len(unidades_venta)),
        "unidades_fisicas": Decimal(len(unidades)),
        "unidades_vendidas": Decimal(
            sum(1 for u in unidades_venta if u["estatus"] not in ("disponible", "aportada"))
        ),
        "capital_aportado": sum(
            dec(m["monto"]) for m in capital if m["tipo"] == "aportacion"
        ),
        "capital_distribuido": sum(
            dec(m["monto"]) for m in capital if m["tipo"] == "retorno_capital"
        ),
        "traspasos_internos": sum(dec(t["monto"]) for t in traspasos),
        "capital_comprometido": sum(
            dec(i["capital_comprometido"]) for i in inversionistas
        ),
        # Conteos simples, no cifras de dinero — sirven para perfiles como
        # modelo_financiero_ai_v1 (task 021) donde algunos controles
        # monetarios de siempre no aplican todavía (p.ej. unidades_venta
        # fuera de alcance) pero sigue valiendo verificar que el ETL no
        # perdió ni duplicó renglones.
        "gastos_renglones": Decimal(len(gastos)),
        "pagos_renglones": Decimal(len(pagos)),
    }


def egresos_por_partida() -> dict[str, Decimal]:
    partidas = {p["id"]: p["nombre"] for p in leer("partidas")}
    acum: dict[str, Decimal] = defaultdict(Decimal)
    for g in leer("gastos"):
        acum[partidas.get(g["partida_id"], "?")] += dec(g["monto"])
    return dict(acum)


def fmt(v: Decimal, unidad: str | None = None) -> str:
    if unidad == "porcentaje":
        return f"{v:.4f}%"
    if v == v.to_integral_value() and abs(v) < 10000:
        return f"{int(v)}"
    return f"{v:,.2f}"


def dentro_de_tolerancia(control: dict, esperado: Decimal, obtenido: Decimal) -> bool:
    """La regla de "cuadra" de esta compuerta, en un solo lugar.

    Se extrajo de `main()` el 12-ago-2026 para que `pruebas/prueba_compuerta_lector.py`
    la use tal cual en vez de reinventarla. Dos definiciones de "cuadra" que
    empiezan idénticas y se separan después es el bug recurrente de este
    proyecto; y la que se habría escrito en la prueba —igualdad exacta— ya falló
    una vez contra `valor_total_proyecto`, por las millonésimas que arrastran los
    precios de lista de seis decimales.

    Tolerancia absoluta: "cuadra al centavo" significa `|delta| <= 0.01`, no
    igualdad binaria. La porcentual queda para el único control donde el archivo
    del cliente se contradice consigo mismo.
    """
    delta = obtenido - esperado
    delta_pct = (abs(delta) / abs(esperado) * 100) if esperado else Decimal(0)
    tol_pct = Decimal(str(control.get("tolerancia_pct", 0)))
    tol_abs = Decimal(str(control.get("tolerancia_abs", "0.01")))
    return abs(delta) <= tol_abs or delta_pct <= tol_pct


def main(argv: list[str] | None = None) -> int:
    global _FUENTE, _CONTROLES_PATH, _POR_UNIDAD
    _POR_UNIDAD = None

    parser = argparse.ArgumentParser(
        description="Compuerta de validación de la carga contra el P&L del cliente.",
    )
    parser.add_argument(
        "--fuente",
        choices=("db", "csv"),
        default="db",
        help=(
            "db: lee las tablas base de canonico (por omisión). "
            "csv: lee salida/*.csv, el artefacto del ETL de referencia."
        ),
    )
    parser.add_argument(
        "--controles",
        default=str(CONTROLES),
        help=(
            "Ruta al JSON de cifras de control (por omisión, el de Ahuehuetes). "
            "Cada proyecto/perfil tiene el suyo — task 021 agregó "
            "validacion/cifras_control_modelo_financiero_ai.json para San Jerónimo."
        ),
    )
    args = parser.parse_args(argv)

    # Se fijan ANTES de `calcular()`/`contexto_db()`, que son quienes las usan.
    _FUENTE = args.fuente
    _CONTROLES_PATH = Path(args.controles).expanduser()

    cfg = json.loads(_CONTROLES_PATH.read_text(encoding="utf-8"))
    calc = calcular()
    fallas_criticas = 0
    avisos = 0

    print(f"\n  Validación de la migración · proyecto {cfg['proyecto']}")
    print(f"  Contra: {cfg['fuente']}")
    # De dónde salieron los números se imprime siempre. Una compuerta que no dice
    # qué leyó puede estar dando verde sobre un artefacto que nadie reescribió.
    if _FUENTE == "csv":
        print(f"  Fuente de datos: {GRIS}CSV de salida/{RESET}")
    else:
        ctx = contexto_db()
        print(f"  Fuente de datos: base, proyecto_id {ctx['proyecto_id']}")
    print(f"  Tolerancia contractual: ±{cfg['tolerancia_contractual_pct']}%\n")
    print(f"  {'control':26s} {'esperado':>20s} {'canónico':>20s} {'delta':>16s}   ")
    print("  " + "-" * 88)

    for c in cfg["controles"]:
        clave = c["clave"]
        esperado = Decimal(str(c["esperado"]))
        obtenido = calc.get(clave)
        if obtenido is None:
            print(f"  {clave:26s} {GRIS}sin cálculo definido{RESET}")
            continue

        delta = obtenido - esperado
        ok = dentro_de_tolerancia(c, esperado, obtenido)

        if ok:
            marca, color = "ok", VERDE
        elif c.get("critico"):
            marca, color = "FALLA", ROJO
            fallas_criticas += 1
        else:
            marca, color = "aviso", AMARILLO
            avisos += 1

        u = c.get("unidad")
        print(
            f"  {clave:26s} {fmt(esperado, u):>20s} {fmt(obtenido, u):>20s} "
            f"{fmt(delta, u):>16s}   {color}{marca}{RESET}"
        )
        if not ok and c.get("nota"):
            print(f"  {GRIS}{'':26s} {c['nota']}{RESET}")

    # -- egresos partida por partida -----------------------------------------
    print(f"\n  Egresos por partida\n  " + "-" * 88)
    reales = egresos_por_partida()
    desalineadas = 0
    for nombre, esperado_f in cfg.get("egresos_por_partida", {}).items():
        esperado = Decimal(str(esperado_f))
        obtenido = reales.get(nombre, Decimal(0))
        delta = obtenido - esperado
        ok = abs(delta) < Decimal("0.005")
        if not ok:
            desalineadas += 1
            fallas_criticas += 1
        print(
            f"  {nombre:32s} {fmt(esperado):>18s} {fmt(obtenido):>18s} "
            f"{fmt(delta):>14s}   {(VERDE + 'ok') if ok else (ROJO + 'FALLA')}{RESET}"
        )
    sobrantes = set(reales) - set(cfg.get("egresos_por_partida", {}))
    for s in sorted(sobrantes):
        print(f"  {AMARILLO}{s:32s} partida no esperada por {fmt(reales[s])}{RESET}")
        avisos += 1

    # -- pagado y por cobrar, unidad por unidad (066 fase 3) ------------------
    #
    # La conciliación del comité dice, de cada unidad, cuánto se pagó al corte y
    # cuánto falta. Un total que cuadra puede esconder dos unidades que se
    # compensan: aquí se compara cada una, EXACTA (diferencia aceptada 0.00).
    esperadas = cfg.get("por_unidad")
    if "por_unidad" in cfg and not esperadas:
        # Un control que declara la clave pero la trae vacía no compara nada y
        # daría verde en silencio: eso es una falla, no un "no aplica".
        print(f"\n  {ROJO}por_unidad está declarado pero vacío: no se comparó ninguna unidad   FALLA{RESET}")
        fallas_criticas += 1
    if esperadas:
        print("\n  Pagado y por cobrar por unidad\n  " + "-" * 88)
        reales_u = por_unidad()
        malas = 0
        for e in esperadas:
            r = reales_u.get(e["unidad"])
            if r is None:
                print(f"  {ROJO}{e['unidad']:8s} no existe en la base{RESET}")
                malas += 1
                continue
            d_pagado = r["pagado"] - Decimal(str(e["pagado"]))
            esperado_pc = Decimal(str(e["por_cobrar"]))
            d_pc = (r["por_cobrar"] if r["por_cobrar"] is not None else Decimal("NaN")) - esperado_pc
            d_caja = (r["pagado_caja"] - Decimal(str(e["pagado_caja"]))) if "pagado_caja" in e else Decimal(0)
            d_esp = (r["pagado_especie"] - Decimal(str(e["pagado_especie"]))) if "pagado_especie" in e else Decimal(0)
            estatus_mal = e.get("estatus") is not None and e["estatus"] != r["estatus"]
            ok = d_pagado == 0 and d_pc == 0 and d_caja == 0 and d_esp == 0 and not estatus_mal
            if not ok:
                malas += 1
                print(
                    f"  {e['unidad']:8s} {e['estatus']:11s} pagado {fmt(Decimal(str(e['pagado']))):>16s} "
                    f"vs {fmt(r['pagado']):>16s}  por_cobrar {fmt(esperado_pc):>16s} "
                    f"vs {fmt(r['por_cobrar']) if r['por_cobrar'] is not None else 'sin precio':>16s}   {ROJO}FALLA{RESET}"
                )
                if estatus_mal:
                    print(f"           estatus esperado {e['estatus']}, en la base {r['estatus']}")
                if d_caja != 0 or d_esp != 0:
                    print(f"           caja delta {fmt(d_caja)}, especie/permuta delta {fmt(d_esp)}")
        sobrantes_u = set(reales_u) - {e["unidad"] for e in esperadas}
        for s_u in sorted(sobrantes_u):
            print(f"  {AMARILLO}{s_u:8s} unidad no esperada por la conciliación{RESET}")
            avisos += 1
        if malas:
            fallas_criticas += malas
        else:
            print(f"  {len(esperadas)} unidades: pagado y por cobrar idénticos a la conciliación (delta 0.00)   {VERDE}ok{RESET}")

    # -- cobranza sin unidad asignada ----------------------------------------
    #
    # 🚨 El Task 1.7 del task 006 lo pedía y se había quedado sin hacer; lo
    # levantó el code review.
    #
    # Hay un pago de $1,000,000.00 que no está aplicado a ninguna unidad, y es la
    # razón de que el dashboard diga $227.4M de cobrado y la cobranza $228.4M.
    # **La compuerta no lo reprueba —es 0.44 % y cabe de sobra en el ±5 %— pero
    # tiene que decirlo**: un descuadre que pasa la compuerta sin dejar rastro es
    # justo el que nadie descubre hasta que el cliente lo señala.
    #
    # No es una falla crítica: es dinero real que entró y está registrado. Lo que
    # falta es a qué unidad pertenece, y eso lo contesta la contadora, no el ETL.
    pagos = leer("pagos_recibidos")
    sin_unidad = [p for p in pagos if not p.get("unidad_venta_id")]
    if sin_unidad:
        monto = sum(dec(p["monto"]) for p in sin_unidad)
        total = sum(dec(p["monto"]) for p in pagos)
        pct = (monto / total * 100) if total else Decimal(0)
        print(f"\n  {AMARILLO}Cobranza sin unidad asignada: {len(sin_unidad)} "
              f"pago(s) por {fmt(monto)} ({pct:.2f} % de lo recibido){RESET}")
        print(f"  {GRIS}Aparece en la pantalla de cobranza como renglón propio y "
              f"en su pie de reconciliación. Se resuelve preguntando a qué unidad "
              f"pertenece, no en el código.{RESET}")
        avisos += 1

    # -- renglones que quedaron en duda --------------------------------------
    dudas_path = SALIDA / "dudas.json"
    if dudas_path.exists():
        dudas = json.loads(dudas_path.read_text(encoding="utf-8"))
        if dudas:
            print(f"\n  Renglones marcados para revisión humana: {len(dudas)}\n  " + "-" * 88)
            por_motivo: dict[str, int] = defaultdict(int)
            for d in dudas:
                por_motivo[d["motivo"]] += 1
            for motivo, n in sorted(por_motivo.items(), key=lambda x: -x[1]):
                ejemplo = next(d for d in dudas if d["motivo"] == motivo)
                print(f"  {motivo:32s} {n:3d}   {GRIS}p.ej. {ejemplo['hoja']} fila "
                      f"{ejemplo['fila']}: {ejemplo['detalle']}{RESET}")

    print()
    if fallas_criticas:
        print(f"  {ROJO}RESULTADO: {fallas_criticas} control(es) crítico(s) fuera de "
              f"tolerancia. La migración no pasa.{RESET}\n")
        return 1
    print(f"  {VERDE}RESULTADO: la carga reproduce el modelo del cliente dentro de "
          f"tolerancia.{RESET}")
    if avisos:
        print(f"  {AMARILLO}{avisos} aviso(s) no crítico(s) para revisar con el "
              f"cliente.{RESET}")
    print()
    return 0


if __name__ == "__main__":
    sys.exit(main())
