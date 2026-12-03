"""
Fixture del formato semanal de gastos (task 040), a partir del archivo de
muestra que Manuel mando el 17-sep-2026 ('Archivo de gastos.xlsx', datos
sinteticos).

El archivo de muestra NO pasa tal cual por el perfil gastos_semanal_v1, y
eso es correcto: no trae 'Folio', sus 44 fechas de pago estan en el futuro
y 'Datos Bancarios' dice 'Cuenta del proyecto' en todos. Este generador le
aplica lo que Manuel contesto el 28-sep-2026, para tener algo que el perfil
si reconozca:

  - columna 'Folio' (SJ14-0001...), al final del encabezado: el perfil lee
    por nombre, la posicion no importa;
  - fechas corridas un anio hacia atras (solo pagos realizados);
  - 'Datos Bancarios' con cuentas reales del catalogo;
  - un pago con 'Fuente de Pago' = 'Prestamo Ahuehuetes' (prestamo de otro
    proyecto, task 040 §3.7-3).

Salen tres semanas, cada una con TODO el historico (Manuel, 28-sep-2026):

  semana_1: los primeros 40 pagos.
  semana_2: los 44 -> 4 folios nuevos, y el folio SJ14-0002 corregido
            (IVA mal capturado en la semana 1).
  semana_3: la semana 2 sin el folio SJ14-0007 -> "folio ausente", la
            corrida no debe promoverse sin confirmar la baja (§3.7-1).

'Flujo Mensual' se recalcula desde el conglomerado de cada semana, con
valores literales (openpyxl no recalcula formulas al guardar).

Uso:  python3 generar_gastos_semanal.py [ruta al Archivo de gastos.xlsx]
"""
import sys
from collections import defaultdict
from datetime import datetime
from decimal import Decimal
from pathlib import Path

import openpyxl

AQUI = Path(__file__).resolve().parent
MUESTRA = Path(sys.argv[1]) if len(sys.argv) > 1 else Path.home() / "Downloads/Archivo de gastos.xlsx"
SALIDA = AQUI / "gastos_semanal"

HOJA = "Conglomerado de Gastos "
FILA_ENCABEZADO = 4  # 1-based en openpyxl
FOLIO_CORREGIDO = "SJ14-0002"
FOLIO_QUE_DESAPARECE = "SJ14-0007"
FOLIO_CON_PRESTAMO = "SJ14-0010"


def anio_antes(fecha):
    return fecha.replace(year=fecha.year - 1) if isinstance(fecha, datetime) else fecha


def columnas(ws):
    return {c.value: c.column for c in ws[FILA_ENCABEZADO] if c.value is not None}


def leer_renglones(ws):
    col = columnas(ws)
    renglones = []
    for fila in range(FILA_ENCABEZADO + 1, ws.max_row + 1):
        n = ws.cell(fila, col["N°"]).value
        if not isinstance(n, int):
            continue
        renglones.append({k: ws.cell(fila, c).value for k, c in col.items()})
    return renglones


def ajustar(renglones):
    for i, r in enumerate(renglones, start=1):
        r["Folio"] = f"SJ14-{i:04d}"
        r["Fecha de Pago"] = anio_antes(r["Fecha de Pago"])
        r["Fecha"] = anio_antes(r["Fecha"])
        r["Datos Bancarios"] = "Efectivo" if r["Forma de Pago"] == "Efectivo" else "Fideicomiso 10395"
        if r["Folio"] == FOLIO_CON_PRESTAMO:
            r["Fuente de Pago"] = "Préstamo Ahuehuetes"
    return renglones


def escribir_conglomerado(ws, renglones):
    col = columnas(ws)
    col_folio = max(col.values()) + 1
    ws.cell(FILA_ENCABEZADO, col_folio, "Folio")
    col["Folio"] = col_folio
    for fila in range(FILA_ENCABEZADO + 1, ws.max_row + 1):
        for c in range(1, col_folio + 1):
            ws.cell(fila, c).value = None
    for i, r in enumerate(renglones):
        fila = FILA_ENCABEZADO + 1 + i
        for nombre, c in col.items():
            ws.cell(fila, c, r.get(nombre))
        ws.cell(fila, col["N°"], i + 1)


def escribir_flujo(ws, renglones):
    """Recalcula el pivote: Total y cada mes, por subpartida, subtotal y GRAN TOTAL."""
    fila_enc = next(f for f in range(1, 11) if ws.cell(f, 2).value == "Partida Presupuestal")
    meses = {}
    for c in range(5, ws.max_column + 1):
        v = ws.cell(fila_enc, c).value
        if isinstance(v, datetime):
            nuevo = anio_antes(v)
            ws.cell(fila_enc, c, nuevo)
            meses[(nuevo.year, nuevo.month)] = c

    por_sub = defaultdict(Decimal)
    por_sub_mes = defaultdict(Decimal)
    for r in renglones:
        llave = (r["Partida Presupuestal"], r["Sub Partida"])
        monto = Decimal(str(r["Total Pago"]))
        por_sub[llave] += monto
        f = r["Fecha de Pago"]
        por_sub_mes[(llave, (f.year, f.month))] += monto

    def poner(fila, total, por_mes):
        ws.cell(fila, 4, float(total))
        for ym, c in meses.items():
            ws.cell(fila, c, float(por_mes(ym)))

    gran = Decimal(0)
    for fila in range(fila_enc + 1, ws.max_row + 1):
        partida, sub = ws.cell(fila, 2).value, ws.cell(fila, 3).value
        if partida == "GRAN TOTAL":
            gran = sum(por_sub.values(), Decimal(0))
            poner(fila, gran, lambda ym: sum(v for (k, m), v in por_sub_mes.items() if m == ym))
        elif isinstance(sub, str) and sub.startswith("Total "):
            poner(fila, sum(v for (p, _), v in por_sub.items() if p == partida),
                  lambda ym, p=partida: sum(v for ((pp, _), m), v in por_sub_mes.items() if pp == p and m == ym))
        elif partida and sub:
            poner(fila, por_sub[(partida, sub)],
                  lambda ym, k=(partida, sub): por_sub_mes[(k, ym)])
        elif isinstance(partida, str) and partida.startswith("Diferencia"):
            poner(fila, Decimal(0), lambda ym: Decimal(0))
        elif partida == "Acumulado":
            acumulado = Decimal(0)
            for ym in sorted(meses):
                acumulado += sum(v for (k, m), v in por_sub_mes.items() if m == ym)
                ws.cell(fila, meses[ym], float(acumulado))
    return gran


def generar(nombre, renglones):
    wb = openpyxl.load_workbook(MUESTRA, data_only=True)
    escribir_conglomerado(wb[HOJA], renglones)
    gran = escribir_flujo(wb["Flujo Mensual"], renglones)
    ruta = SALIDA / nombre
    wb.save(ruta)
    print(f"  {nombre}: {len(renglones)} renglones, ${gran:,.2f}")


def main():
    SALIDA.mkdir(exist_ok=True)
    base = ajustar(leer_renglones(openpyxl.load_workbook(MUESTRA, data_only=True)[HOJA]))
    assert len(base) == 44, f"se esperaban 44 renglones en la muestra, hay {len(base)}"

    semana_1 = [dict(r) for r in base[:40]]
    for r in semana_1:
        if r["Folio"] == FOLIO_CORREGIDO:  # IVA mal capturado: 100,000 de menos
            r["IVA"] = r["IVA"] - 100000
            r["Total Pago"] = r["Total Pago"] - 100000

    semana_2 = [dict(r) for r in base]
    semana_3 = [dict(r) for r in base if r["Folio"] != FOLIO_QUE_DESAPARECE]

    generar("Gastos Semanal - Semana 1.xlsx", semana_1)
    generar("Gastos Semanal - Semana 2.xlsx", semana_2)
    generar("Gastos Semanal - Semana 3.xlsx", semana_3)


if __name__ == "__main__":
    main()
