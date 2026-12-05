"""Prueba pura de `por_unidad()` y de las cifras de v_valor_proyecto en la compuerta.

Sin base de datos: sustituye `leer` por tablas sintéticas. Se corre sin pytest:

    python3 validacion/pruebas_por_unidad.py
"""

from __future__ import annotations

import sys
from decimal import Decimal
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import validar_carga as v  # noqa: E402

D = Decimal
fallas = 0


def afirmar(descripcion: str, condicion: bool) -> None:
    global fallas
    print(("  ok  " if condicion else "  FALLA  ") + descripcion)
    if not condicion:
        fallas += 1


def tablas(unidades, pagos, plan):
    datos = {"unidades_venta": unidades, "pagos_recibidos": pagos, "plan_pagos": plan}
    v.leer = lambda t: datos.get(t, [])  # type: ignore[assignment]
    v._POR_UNIDAD = None


def u(i, et, precio, estatus):
    return {"id": i, "etiqueta": et, "precio_lista": precio, "estatus": estatus}


def p(unidad, monto, forma="transferencia", cancelado="False"):
    return {"unidad_venta_id": unidad, "monto": monto, "forma_pago": forma, "cancelado": cancelado}


UNIDADES = [
    u("a", "X1", "1000", "vendida"),
    u("b", "X2", "5000", "aportada"),   # aportada CON plan
    u("c", "X3", "5000", "aportada"),   # aportada SIN plan
    u("d", "X4", "700", "disponible"),
]
PAGOS = [
    p("a", "300"), p("a", "50", "especie"),
    p("b", "30"), p("b", "20", "permuta"),
    p("a", "999", cancelado="True"),            # cancelado: no cuenta
    p("", "77"),                                 # sin unidad: no cuenta
]
PLAN = [{"unidad_venta_id": "b", "monto": "100"}]

print("por_unidad() de la compuerta")
tablas(UNIDADES, PAGOS, PLAN)
r = v.por_unidad()
afirmar("vendida: pagado = caja + especie, por_cobrar = precio - pagado", r["X1"]["pagado"] == D(350) and r["X1"]["por_cobrar"] == D(650))
afirmar("vendida: se parte en caja y especie", r["X1"]["pagado_caja"] == D(300) and r["X1"]["pagado_especie"] == D(50))
afirmar("aportada con plan: pactado - pagado (D5)", r["X2"]["por_cobrar"] == D(50) and r["X2"]["pagado"] == D(50))
afirmar("aportada con plan: caja 30 y especie 20", r["X2"]["pagado_caja"] == D(30) and r["X2"]["pagado_especie"] == D(20))
afirmar("aportada sin plan: por_cobrar 0", r["X3"]["por_cobrar"] == D(0))
afirmar("disponible: por_cobrar = precio", r["X4"]["por_cobrar"] == D(700) and r["X4"]["pagado"] == D(0))
afirmar("se calcula una sola vez por corrida (misma referencia)", v.por_unidad() is r)

print("calcular(): cifras de v_valor_proyecto tras I1")
tablas(UNIDADES, PAGOS, PLAN)
c = v.calcular()
afirmar("cobrado excluye las aportadas (300, no 330)", c["cobrado"] == D(300))
afirmar("la especie excluye las aportadas (50, no 70)", c["cobrado_especie"] == D(50))
afirmar("caja_total y especie_total sí las incluyen", c["caja_total"] == D(330) and c["especie_total"] == D(70))
afirmar("por_cobrar = 1000 - 300 - 50 + 50 (D5 de la aportada con plan)", c["por_cobrar"] == D(700))

print("proyecto sin aportadas: la fórmula de siempre")
tablas([u("a", "X1", "1000", "vendida"), u("d", "X4", "700", "disponible")], [p("a", "300"), p("a", "50", "especie")], [])
c = v.calcular()
afirmar("por_cobrar = vendido - caja - especie, caja_total = cobrado", c["por_cobrar"] == D(650) and c["caja_total"] == c["cobrado"] == D(300))

print()
if fallas:
    print(f"{fallas} falla(s).")
    sys.exit(1)
print("Todo en verde.")
