"""
Mes 31 de San Jeronimo, para el demo en vivo con Manuel y Alberto (9-sep-2026).

Parte del `San Jeronimo Sintetico - Mes 30.xlsx` ya cargado en produccion y
le agrega UN mes de actividad. Nada de lo que ya existia se toca: la
plataforma no borra ni edita cobros ya promovidos (pagos_recibidos es
insert-only por business_key), asi que una cancelacion se registra como lo
haria contabilidad -- un renglon nuevo de DEVOLUCION con importe negativo --
no borrando renglones.

Escenario (decidido con Alex, 9-sep-2026):
  1. Cinco ventas canceladas, se regresa todo lo pagado:
       - 1 por falta de pago: unidad 99 (una de las dos con saldo pendiente
         al Mes 30; nunca se puso al corriente). La otra, la 100, SI se pone
         al corriente en este mes -> un cobro positivo, para que el mes no
         sea solo devoluciones.
       - 4 por desistimiento/negociacion antes de escriturar: cuatro de las
         unidades que ya venian con mensualidad atrasada en el generador
         original (pagadores flojos).
  2. Lo que cuesta cancelar (gastos nuevos, todos sobre partidas que ya
     estaban al 100% del presupuesto -> salen en rojo en Avance de Egresos):
       - Gestion Inmobiliaria: un mes mas de administracion.
       - Gastos Legales y Notariales: rescision de 5 contratos.
       - Publicidad: recomercializacion de las 5 unidades.
  3. Avance de Egresos actualizado al centavo (la plataforma compara la suma
     de Conglomerado de Gastos contra 'Ejercido a la Fecha' al procesar).

Solo se tocan las 3 hojas vivas, igual que el generador original.
"""
import random
import shutil
import sys
from pathlib import Path

import openpyxl

AQUI = Path(__file__).resolve().parent
BASE = AQUI / "san_jeronimo_sintetico" / "San Jeronimo Sintetico - Mes 30.xlsx"
TEMPLATE = Path("/Users/alexrojas/Downloads/Modelo Financiero Riberalta.xlsx")
OUT_DIR = AQUI / "san_jeronimo_demo"
OUT = OUT_DIR / "San Jeronimo Sintetico - Mes 31.xlsx"

MES = 31
FECHA = "2029-04-15"  # mes 31 del modelo: abr-2029 (mes 1 = oct-2026)

# Las 7 unidades con mensualidad atrasada del generador original (misma semilla).
random.seed(42)
UNIDADES_CON_ATRASO = sorted(random.sample(range(1, 101), 7))

CANCELADAS_FALTA_DE_PAGO = [99]
CANCELADAS_DESISTIMIENTO = [u for u in UNIDADES_CON_ATRASO if u not in CANCELADAS_FALTA_DE_PAGO][:4]
CANCELADAS = CANCELADAS_FALTA_DE_PAGO + CANCELADAS_DESISTIMIENTO

# Gastos nuevos: (partida, concepto, proveedor, monto)
PRESUPUESTO_ADMIN = 37879758.0
GASTOS_NUEVOS = [
    ("Gestion Inmobiliaria", "Gastos de Administración", "Gestión Riberalta SC",
     round(PRESUPUESTO_ADMIN / 30, 2)),                       # 1,262,658.60 — un mes más
    ("Gastos Legales y Notariales", "Gastos Legales y Notariales", "Notaría 12",
     5 * 45000.0),                                            # 225,000.00 — rescisión de 5 contratos
    ("MarketingyComerzialización", "Publicidad", "Agencia Publicidad Norte",
     350000.0),                                               # 350,000.00 — recomercializar 5 unidades
]

FILA_AVANCE = {
    ("MarketingyComerzialización", "Publicidad"): 18,
    ("Gestion Inmobiliaria", "Gastos de Administración"): 22,
    ("Gastos Legales y Notariales", "Gastos Legales y Notariales"): 23,
}
FILA_TOTAL_AVANCE = 24
FILAS_AVANCE_DATOS = range(7, 24)


def leer_precios():
    wb = openpyxl.load_workbook(TEMPLATE, data_only=True, read_only=True)
    ws = wb["Lista de Precios"]
    precios = {}
    for row in ws.iter_rows(min_row=5, values_only=True):
        if row[1] is not None:
            break
        if row[2] is None:
            continue
        precios[row[2]] = row[12] or row[10]
    wb.close()
    return precios


def leer_ingresos(ws):
    """Filas ya existentes de Conglomerado Ingresos: (fila_excel, N, cliente, depto, importe, tipo, fecha)."""
    filas = []
    ultima_fila = 4
    for r in range(5, ws.max_row + 1):
        n = ws.cell(row=r, column=2).value
        if n is None:
            continue
        ultima_fila = r
        filas.append((r, n, ws.cell(row=r, column=3).value, ws.cell(row=r, column=4).value,
                      ws.cell(row=r, column=5).value, ws.cell(row=r, column=6).value,
                      ws.cell(row=r, column=9).value))
    return filas, ultima_fila


def leer_gastos(ws):
    ultima_fila = 4
    ultimo_id = 0
    for r in range(5, ws.max_row + 1):
        sid = ws.cell(row=r, column=2).value
        if sid is None:
            continue
        ultima_fila = r
        ultimo_id = max(ultimo_id, int(sid))
    return ultima_fila, ultimo_id


def main():
    if not BASE.exists():
        sys.exit(f"No existe la base: {BASE}")
    if not TEMPLATE.exists():
        sys.exit(f"No existe la plantilla con precios: {TEMPLATE}")

    precios = leer_precios()
    wb = openpyxl.load_workbook(BASE, data_only=False)

    # ---------------- Ingresos ----------------
    ws_i = wb["Conglomerado Ingresos"]
    filas, ultima = leer_ingresos(ws_i)
    ultimo_n = max(int(f[1]) for f in filas)
    cobrado = {}
    for _, _, _, depto, importe, _, _ in filas:
        cobrado[depto] = cobrado.get(depto, 0.0) + float(importe or 0)

    nuevos_ingresos = []  # (cliente, depto, importe, tipo)
    # a) Pagos atrasados que sí llegan: unidades con saldo pendiente que NO se cancelan.
    for u, precio in precios.items():
        saldo = round(precio - cobrado.get(u, 0.0), 2)
        if saldo > 1 and u not in CANCELADAS:
            nuevos_ingresos.append((f"Cliente Unidad {u}", u, saldo, "Mensualidad"))  # se pone al corriente
    # b) Devoluciones: se regresa todo lo cobrado de las 5 unidades canceladas.
    for u in CANCELADAS:
        monto = round(cobrado.get(u, 0.0), 2)
        nuevos_ingresos.append((f"Cliente Unidad {u}", u, -monto, "Devolución"))

    r = ultima + 1
    for i, (cliente, depto, importe, tipo) in enumerate(nuevos_ingresos, start=1):
        ws_i.cell(row=r, column=2, value=ultimo_n + i)
        ws_i.cell(row=r, column=3, value=cliente)
        ws_i.cell(row=r, column=4, value=depto)
        ws_i.cell(row=r, column=5, value=importe)
        ws_i.cell(row=r, column=6, value=tipo)
        ws_i.cell(row=r, column=7, value="Transferencia")
        ws_i.cell(row=r, column=8, value="Propia")
        ws_i.cell(row=r, column=9, value=FECHA)
        r += 1

    # ---------------- Gastos ----------------
    ws_g = wb["Conglomerado de Gastos "]
    ultima_g, ultimo_id = leer_gastos(ws_g)
    r = ultima_g + 1
    for i, (partida, concepto, proveedor, monto) in enumerate(GASTOS_NUEVOS, start=1):
        ws_g.cell(row=r, column=2, value=ultimo_id + i)
        ws_g.cell(row=r, column=3, value=1)
        ws_g.cell(row=r, column=4, value=partida)
        ws_g.cell(row=r, column=5, value=partida)
        ws_g.cell(row=r, column=6, value=concepto)
        ws_g.cell(row=r, column=7, value=proveedor)
        ws_g.cell(row=r, column=8, value=monto)
        ws_g.cell(row=r, column=9, value=0)
        ws_g.cell(row=r, column=10, value=monto)
        ws_g.cell(row=r, column=11, value=FECHA)
        ws_g.cell(row=r, column=12, value="Transferencia")
        ws_g.cell(row=r, column=13, value="Fideicomiso 10395")
        r += 1

    # ---------------- Avance de Egresos ----------------
    ws_a = wb["Avance de Egresos"]
    ws_a.cell(row=3, column=4, value=MES)
    extra_por_fila = {}
    for partida, concepto, _, monto in GASTOS_NUEVOS:
        fila = FILA_AVANCE[(partida, concepto)]
        extra_por_fila[fila] = extra_por_fila.get(fila, 0.0) + monto

    total_presupuesto = total_ejercido = total_sobrecosto = 0.0
    for fila in FILAS_AVANCE_DATOS:
        presupuesto = float(ws_a.cell(row=fila, column=4).value or 0)
        ejercido = round(float(ws_a.cell(row=fila, column=5).value or 0) + extra_por_fila.get(fila, 0.0), 2)
        por_ejercer = round(max(presupuesto - ejercido, 0), 2)
        sobrecosto = round(min(presupuesto - ejercido, 0), 2)
        if fila in extra_por_fila:
            ws_a.cell(row=fila, column=5, value=ejercido)
            ws_a.cell(row=fila, column=6, value=round(ejercido / presupuesto, 6) if presupuesto else None)
            ws_a.cell(row=fila, column=7, value=por_ejercer)
            ws_a.cell(row=fila, column=8, value=sobrecosto)
        total_presupuesto += presupuesto
        total_ejercido += ejercido
        total_sobrecosto += sobrecosto
    total_ejercido = round(total_ejercido, 2)
    ws_a.cell(row=FILA_TOTAL_AVANCE, column=4, value=round(total_presupuesto, 2))
    ws_a.cell(row=FILA_TOTAL_AVANCE, column=5, value=total_ejercido)
    ws_a.cell(row=FILA_TOTAL_AVANCE, column=6, value=round(total_ejercido / total_presupuesto, 6))
    ws_a.cell(row=FILA_TOTAL_AVANCE, column=7, value=round(max(total_presupuesto - total_ejercido, 0), 2))
    ws_a.cell(row=FILA_TOTAL_AVANCE, column=8, value=round(total_sobrecosto, 2))

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    wb.save(OUT)
    wb.close()

    # ---------------- Resumen para el guion ----------------
    devoluciones = [x for x in nuevos_ingresos if x[3] == "Devolución"]
    atrasados = [x for x in nuevos_ingresos if x[3] != "Devolución"]
    suma_dev = round(sum(x[2] for x in devoluciones), 2)
    suma_atr = round(sum(x[2] for x in atrasados), 2)
    suma_gastos = round(sum(g[3] for g in GASTOS_NUEVOS), 2)
    print(f"Archivo: {OUT}")
    print(f"Unidades canceladas: falta de pago {CANCELADAS_FALTA_DE_PAGO}, desistimiento {CANCELADAS_DESISTIMIENTO}")
    for c, d, m, t in nuevos_ingresos:
        print(f"  ingreso  N°{ultimo_n + nuevos_ingresos.index((c, d, m, t)) + 1:<5} {t:<12} depto {d:<4} {m:>16,.2f}")
    print(f"Devoluciones: {len(devoluciones)} renglones, {suma_dev:,.2f}")
    print(f"Pagos atrasados que llegan: {len(atrasados)} renglones, {suma_atr:,.2f}")
    print(f"Neto de ingresos del mes: {suma_dev + suma_atr:,.2f}")
    for p, c, prov, m in GASTOS_NUEVOS:
        print(f"  gasto    {c:<28} {prov:<28} {m:>14,.2f}")
    print(f"Gastos nuevos: {suma_gastos:,.2f}")
    print(f"Ejercido total Mes 31 (Avance de Egresos): {total_ejercido:,.2f}")
    print(f"Sobrecosto total: {total_sobrecosto:,.2f}")


if __name__ == "__main__":
    main()
