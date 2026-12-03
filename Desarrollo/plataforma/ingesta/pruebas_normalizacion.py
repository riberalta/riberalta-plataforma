"""Pruebas de las funciones que deciden si un peso entra bien o entra mal.

Se corren sin pytest para no agregar dependencia a un pipeline que hoy solo
necesita pandas:

    python3 ingesta/pruebas_normalizacion.py

Cada caso de NaN de aquí abajo corresponde a un bug real que se detectó en el
code review del task 001: `dinero()` devolvía `Decimal('NaN')` en vez de `None`
para una celda vacía, el valor pasaba el filtro `if monto is None` de quien
llamaba, y contaminaba la suma completa — porque cualquier operación con NaN da
NaN. La compuerta de validación tronaba con `InvalidOperation` sin decir qué
renglón lo causó.
"""

from __future__ import annotations

import datetime as dt
from decimal import Decimal

from normalizacion import (
    componentes_unidad,
    dinero,
    es_centinela_vacio,
    es_serial_de_fecha,
    fecha_serial,
    fecha_texto_iso,
    norm,
    porcentaje,
    texto,
    uid,
)

NAN = float("nan")
INF = float("inf")

fallas: list[str] = []


def check(descripcion: str, obtenido: object, esperado: object) -> None:
    if obtenido != esperado or type(obtenido) is not type(esperado):
        fallas.append(f"{descripcion}\n    esperado: {esperado!r}\n    obtenido: {obtenido!r}")


# -- dinero: el corazón de la corrección numérica ------------------------------

check("dinero de un entero", dinero(100), Decimal("100.00"))
check("dinero redondea half-up", dinero(1.005), Decimal("1.01"))
check("dinero conserva dos decimales", dinero("12685726.98"), Decimal("12685726.98"))
check("dinero a seis decimales", dinero("7509820.411179", 6), Decimal("7509820.411179"))

# Los cuatro que importan: ninguno debe producir un Decimal.
check("dinero de NaN es None", dinero(NAN), None)
check("dinero de infinito es None", dinero(INF), None)
check("dinero de -infinito es None", dinero(-INF), None)
check("dinero de texto no numérico es None", dinero("s/d"), None)
check("dinero de vacío es None", dinero(""), None)
check("dinero de None es None", dinero(None), None)

# La prueba de regresión del bug: un NaN colado envenena la suma entera.
montos = [dinero(100), dinero(NAN), dinero(50)]
limpios = [m for m in montos if m is not None]
check("un NaN no sobrevive al filtro de None", len(limpios), 2)
check("la suma queda limpia", sum(limpios), Decimal("150.00"))

check("porcentaje conserva precisión", porcentaje("0.15625"), Decimal("0.156250"))
check("porcentaje de NaN es None", porcentaje(NAN), None)


# -- norm y texto: tienen que coincidir sobre qué es vacío ---------------------

check("norm quita acentos", norm("Ivonne Zaga Charúa"), "ivonne zaga charua")
check("norm colapsa espacios", norm("  Josef   Schatz  "), "josef schatz")
check("norm del cero centinela", norm("0"), None)
check("norm de NaN de pandas", norm(NAN), None)
check("norm de vacío", norm("   "), None)

# La discrepancia entre estas dos funciones metió un tercero sin nombre a la
# base y reventó un not null. Tienen que estar de acuerdo siempre.
for valor in ["0", "nan", "  ", None, "n/a", "NULL", "Gretta Matienzo"]:
    check(
        f"norm y texto coinciden sobre {valor!r}",
        norm(valor) is None,
        texto(valor) is None,
    )

check("centinela reconoce el cero", es_centinela_vacio("0"), True)
check("centinela reconoce NaN", es_centinela_vacio(NAN), True)
check("un nombre real no es centinela", es_centinela_vacio("Jaime Kalb"), False)


# -- fechas --------------------------------------------------------------------

check("serial de Excel a fecha", fecha_serial(43342), dt.date(2018, 8, 30))
check("serial del último movimiento", fecha_serial(45688), dt.date(2025, 1, 31))
check("serial NaN es None", fecha_serial(NAN), None)
check("serial cero es None", fecha_serial(0), None)
check("fecha ya parseada pasa", fecha_serial(dt.date(2024, 1, 1)), dt.date(2024, 1, 1))

check("detecta serial donde va texto", es_serial_de_fecha(45105), True)
check("no confunde un año con serial", es_serial_de_fecha(2024), False)
check("texto no es serial", es_serial_de_fecha("Propia"), False)

# El Modelo Financiero AI (task 021) guarda fechas como texto, no como serial
# de Excel — 'Fecha Solicitud' y 'Fecha de Pago' llegan así en los 30 archivos
# sintéticos de San Jerónimo.
check("fecha texto ISO", fecha_texto_iso("2026-10-15"), dt.date(2026, 10, 15))
check("fecha texto ISO con espacios", fecha_texto_iso("  2027-01-31  "), dt.date(2027, 1, 31))
check("fecha texto ya parseada pasa", fecha_texto_iso(dt.date(2024, 1, 1)), dt.date(2024, 1, 1))
check(
    "fecha texto de datetime toma solo la fecha",
    fecha_texto_iso(dt.datetime(2024, 1, 1, 13, 30)),
    dt.date(2024, 1, 1),
)
check("fecha texto None es None", fecha_texto_iso(None), None)
check("fecha texto vacío es None", fecha_texto_iso(""), None)
check("fecha texto no ISO es None", fecha_texto_iso("15/10/2026"), None)
check("fecha texto NaN es None", fecha_texto_iso(NAN), None)


# -- unidades fusionadas -------------------------------------------------------

check("unidad simple", componentes_unidad("PB-01"), ["PB-01"])
check("fusión con prefijo repetido", componentes_unidad("PB-03 y PB-04"), ["PB-03", "PB-04"])
check("fusión de penthouse", componentes_unidad("PH-03 y PH-04"), ["PH-03", "PH-04"])
check("fusión sin repetir prefijo", componentes_unidad("PB-03 y 04"), ["PB-03", "PB-04"])


# -- llaves determinísticas ----------------------------------------------------

check("misma llave, mismo id", uid("gasto", "p1", "egresos:1"), uid("gasto", "p1", "egresos:1"))
check(
    "llaves distintas, ids distintos",
    uid("gasto", "p1", "egresos:1") != uid("gasto", "p1", "egresos:2"),
    True,
)
check(
    "el nombre normalizado fusiona variantes de captura",
    uid("tercero", "o1", "Ivonne Zaga Charúa"),
    uid("tercero", "o1", "ivonne zaga charua"),
)


# -- resultado -----------------------------------------------------------------

if fallas:
    print(f"\n  {len(fallas)} prueba(s) fallida(s):\n")
    for f in fallas:
        print(f"  - {f}\n")
    raise SystemExit(1)

print("\n  Todas las pruebas de normalización pasan.\n")
