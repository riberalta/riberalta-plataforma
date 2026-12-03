"""
Generador de 30 meses sinteticos para San Jeronimo, sobre la plantilla que mando Manuel.

Supuestos confirmados por Manuel el 1-sep-2026 (WhatsApp), via task 021 SS2.3:
  - Margen objetivo ~17% sobre ingresos (piso, no cifra exacta forzada -- ver nota abajo)
  - 30 meses totales: 6 preliminares + 24 obra
  - Ventas: 30% preventa (meses 1-6), 70% resto durante la obra (meses 7-30)
  - Obra real = 90% del presupuesto parametrico (ahorro del 10%)
  - Contratos de obra entran entre el mes 3 y el mes 6
  - Sin deuda -- 100% aportacion
  - Ruido a proposito: pagos atrasados + un renglon sobre presupuesto
  - Las 100 unidades de Lista de Precios: sin ajustar

Alcance de esta primera pasada (decision de escritura, no confirmada con Alex
palabra por palabra -- reportar claro): solo se animan mes a mes las 3 hojas
que task 021 necesita para probar el mapeo y la compuerta:
  Conglomerado de Gastos, Conglomerado Ingresos, Avance de Egresos.
El resto de las hojas (Contratos, Resumen de Ingresos, Egresos/Ingresos Por
Fecha, Summary, Flujo Real vs Proy, Setup, Proyecto, Lista de Precios,
Presupuesto de Obra, Inputs Proforma/Live) se copian tal cual de la plantilla
-- son la foto congelada del Proforma o quedan fuera del alcance de este
mapeo. Construirlas "vivas" es una segunda pasada si hace falta.
"""
import random
import openpyxl

random.seed(42)

TEMPLATE = "/Users/alexrojas/Downloads/Modelo Financiero Riberalta.xlsx"
OUT_DIR = "/private/tmp/claude-501/-Users-alexrojas/8293b755-7c0c-4fb1-b87a-b20a157c8a4c/scratchpad/san_jeronimo_sintetico"

N_MESES = 30

# ---------------------------------------------------------------------------
# 1. Presupuesto por partida-concepto (de Avance de Egresos, columna Presupuesto)
#    Se excluyen las 3 lineas en $0 (Costo Terreno en Mensualidades/Aportaciones,
#    Gasto financiero) -- sin deuda confirmado, no hay nada que generar ahi.
# ---------------------------------------------------------------------------
PRESUPUESTO = [
    ("Terreno", "Costo Terreno Real", 150000000.0),
    ("Terreno", "Costo de Fusión", 1500000.0),
    ("Terreno", "Escrituración / Impuestos", 9930000.0),
    ("Terreno", "Gastos del Fideicomiso", 16143000.0),
    ("Terreno", "Gastos Generales del Terreno", 750000.0),
    ("Obra", "Total Costo Directo Construcción", 463463457.79),
    ("Obra", "Total Dirección y Gestión de Obra", 13903903.73),
    ("TramitesyLicencias", "Licencias y Servicios", 33070455.0),
    ("MarketingyComerzialización", "Publicidad", 10822788.0),
    ("EstudiosyProyectos", "Proyecto Ejecutivo", 21645576.0),
    ("Imprevistos", "Imprevistos", 37879758.0),
    ("Gestion Inmobiliaria", "Gastos de Administración", 37879758.0),
    ("Gastos Legales y Notariales", "Gastos Legales y Notariales", 10000000.0),
]
# Comisiones de venta se calcula aparte, proporcional a ventas reales (3.5%,
# la misma tasa que Manuel describio en la llamada del 27-ago) -- no se
# distribuye como un monto fijo en el tiempo.
TASA_COMISION = 37879758.00000001 / 1082278800.0  # == 3.5% exacto en el archivo de Manuel
PRESUPUESTO_COMISIONES = 37879758.00000001

# Ventana de ejecucion, remapeada a la estructura confirmada (6 preliminares +
# 24 obra). Los meses del archivo de Manuel (obra 9-38, legal 39) no caben en
# 30 meses -- son numeros sueltos de cuando armo la plantilla rapido, no la
# estructura que el mismo confirmo por Whatsapp.
VENTANA = {
    ("Terreno", "Costo Terreno Real"): (1, 1),
    ("Terreno", "Costo de Fusión"): (2, 2),
    ("Terreno", "Escrituración / Impuestos"): (2, 2),
    ("Terreno", "Gastos del Fideicomiso"): (1, 2),
    ("Terreno", "Gastos Generales del Terreno"): (1, 6),
    ("Obra", "Total Costo Directo Construcción"): (6, 30),
    ("Obra", "Total Dirección y Gestión de Obra"): (6, 30),
    ("TramitesyLicencias", "Licencias y Servicios"): (1, 6),
    ("MarketingyComerzialización", "Publicidad"): (1, 28),
    ("EstudiosyProyectos", "Proyecto Ejecutivo"): (2, 6),
    ("Imprevistos", "Imprevistos"): (6, 30),
    ("Gestion Inmobiliaria", "Gastos de Administración"): (1, 30),
    ("Gastos Legales y Notariales", "Gastos Legales y Notariales"): (28, 30),
}

# Factor real vs presupuestado. Obra confirmado -10%. El "ruido a proposito"
# (renglon sobre presupuesto) se pone en Imprevistos -- es tematicamente donde
# deberia vivir un sobrecosto, y 35% es creible (no absurdo como forzar el
# margen exacto hubiera requerido en otra partida -- ver nota de margen abajo).
FACTOR_REAL = {
    "Obra": 0.90,
    "Imprevistos": 1.35,
}

PROVEEDORES = {
    "Terreno": "Fideicomiso 10395",
    "Obra": "Constructora Obra Real SA de CV",
    "TramitesyLicencias": "Municipio / Gestoría Urbana",
    "MarketingyComerzialización": "Agencia Publicidad Norte",
    "EstudiosyProyectos": "Despacho Ingenierías Asociadas",
    "Imprevistos": "Varios",
    "Gestion Inmobiliaria": "Gestión Riberalta SC",
    "Gastos Legales y Notariales": "Notaría 12",
    "Ventas": "Broker Comisiones SC",
}


MES_ARRANQUE_ANIO = 2026
MES_ARRANQUE_MES = 10  # el archivo de Manuel arranca en oct-2026


def mes_a_fecha(mes_relativo):
    """mes_relativo=1 -> oct-2026 (arranque del modelo), avanza mes a mes sin
    envolverse en 12 -- el bug que tenia antes reciclaba 2026 pasado el mes 12."""
    total = (MES_ARRANQUE_MES - 1) + (mes_relativo - 1)
    anio = MES_ARRANQUE_ANIO + total // 12
    mes = total % 12 + 1
    return f"{anio}-{mes:02d}-15"


def distribuir(monto, mes_ini, mes_fin, n_meses_total):
    """Reparte un monto en partes iguales entre mes_ini y mes_fin, acotado a
    n_meses_total. Devuelve {mes: monto_del_mes}."""
    mes_fin = min(mes_fin, n_meses_total)
    mes_ini = min(mes_ini, mes_fin)
    n = mes_fin - mes_ini + 1
    parte = monto / n
    return {m: parte for m in range(mes_ini, mes_fin + 1)}


def generar_gastos():
    """Devuelve lista de dicts: {mes, partida, concepto, monto, proveedor}."""
    gastos = []
    gasto_id = 1
    for partida, concepto, presupuesto in PRESUPUESTO:
        factor = FACTOR_REAL.get(partida, 1.0)
        monto_real_total = presupuesto * factor
        mes_ini, mes_fin = VENTANA[(partida, concepto)]
        por_mes = distribuir(monto_real_total, mes_ini, mes_fin, N_MESES)
        for mes, monto in por_mes.items():
            gastos.append({
                "id": gasto_id,
                "mes": mes,
                "partida": partida,
                "concepto": concepto,
                "monto": round(monto, 2),
                "proveedor": PROVEEDORES.get(partida, "Proveedor"),
            })
            gasto_id += 1
    return gastos


def generar_plan_ventas():
    """100 unidades: 30 en preventa (meses 1-6), 70 durante la obra (meses 7-30).
    Devuelve lista de dicts por unidad: {unidad_no, mes_venta}."""
    plan = []
    # Preventa: 30 unidades, 5 por mes durante 6 meses
    idx = 1
    for mes in range(1, 7):
        for _ in range(5):
            plan.append({"unidad_no": idx, "mes_venta": mes})
            idx += 1
    # Resto: 70 unidades distribuidas parejo en 24 meses de obra (mes 7-30)
    for i in range(70):
        mes = 7 + (i * 24) // 70
        plan.append({"unidad_no": idx, "mes_venta": mes})
        idx += 1
    assert len(plan) == 100
    return plan


def generar_ingresos(lista_precios, plan_ventas):
    """Genera pagos (anticipo/mensualidad/finiquito) por unidad, con ~7% de
    unidades con una mensualidad atrasada 2 meses (paga tarde, no se pierde)."""
    precio_por_unidad = {r["unidad_no"]: r["precio"] for r in lista_precios}
    ingresos = []
    pago_id = 1

    unidades_con_atraso = set(random.sample(range(1, 101), 7))

    for venta in plan_ventas:
        unidad = venta["unidad_no"]
        mes_venta = venta["mes_venta"]
        precio = precio_por_unidad[unidad]

        anticipo = precio * 0.20
        finiquito = precio * 0.20
        mensual_total = precio * 0.60

        # Mensualidades: desde mes_venta+1 hasta 2 meses antes del cierre (mes 28),
        # o al menos 3 mensualidades si la venta es muy tardia.
        mes_ini_mensual = mes_venta + 1
        mes_fin_mensual = max(mes_ini_mensual + 2, 28)
        mes_fin_mensual = min(mes_fin_mensual, N_MESES - 1)
        n_mensualidades = max(1, mes_fin_mensual - mes_ini_mensual + 1)
        monto_mensualidad = mensual_total / n_mensualidades

        # Anticipo, al mes de venta
        ingresos.append({
            "id": pago_id, "mes": mes_venta, "unidad_no": unidad,
            "tipo": "Anticipo", "monto": round(anticipo, 2),
        })
        pago_id += 1

        # Mensualidades
        for i in range(n_mensualidades):
            mes_pago = mes_ini_mensual + i
            if unidad in unidades_con_atraso and i == n_mensualidades // 2:
                # Esta mensualidad se paga 2 meses tarde -- simula el atraso
                # que Alex describio en la llamada del 27-ago ("este esta en deuda").
                mes_pago = min(mes_pago + 2, N_MESES)
            if mes_pago > N_MESES:
                continue
            ingresos.append({
                "id": pago_id, "mes": mes_pago, "unidad_no": unidad,
                "tipo": "Mensualidad", "monto": round(monto_mensualidad, 2),
            })
            pago_id += 1

        # Finiquito, al cierre (mes 30) si la unidad ya esta vendida para entonces
        mes_finiquito = min(N_MESES, mes_venta + 26)
        ingresos.append({
            "id": pago_id, "mes": mes_finiquito, "unidad_no": unidad,
            "tipo": "Finiquito", "monto": round(finiquito, 2),
        })
        pago_id += 1

    return ingresos


def generar_comisiones(ingresos_anticipo_por_mes):
    """3.5% del valor de cada unidad vendida (anticipo), reconocido el mes de venta."""
    comisiones = []
    cid = 1
    for mes, monto_ventas_del_mes in ingresos_anticipo_por_mes.items():
        # el "anticipo" es 20% del precio -> reconstruir el precio de venta total
        valor_vendido = monto_ventas_del_mes / 0.20
        comision = valor_vendido * TASA_COMISION
        comisiones.append({
            "mes": mes, "partida": "Ventas", "concepto": "Comisiones de venta",
            "monto": round(comision, 2), "proveedor": PROVEEDORES["Ventas"],
        })
        cid += 1
    return comisiones


# ---------------------------------------------------------------------------
# Mapa de fila en 'Avance de Egresos' -- orden real de la hoja, filas 7-23.
# Se necesita para escribir Ejercido/%Avance/PorEjercer/Sobrecosto en el
# renglon correcto de cada concepto.
# ---------------------------------------------------------------------------
FILA_AVANCE = {
    ("Terreno", "Costo Terreno Real"): 7,
    ("Terreno", "Costo Terreno en Mensualidades"): 8,
    ("Terreno", "Costo del Terreno en Aportaciones"): 9,
    ("Terreno", "Costo de Fusión"): 10,
    ("Terreno", "Escrituración / Impuestos"): 11,
    ("Terreno", "Gastos del Fideicomiso"): 12,
    ("Terreno", "Gastos Generales del Terreno"): 13,
    ("Obra", "Total Costo Directo Construcción"): 14,
    ("Obra", "Total Dirección y Gestión de Obra"): 15,
    ("TramitesyLicencias", "Licencias y Servicios"): 16,
    ("Ventas", "Comisiones de venta"): 17,
    ("MarketingyComerzialización", "Publicidad"): 18,
    ("Gasto financiero", "Total Gasto Financiero"): 19,
    ("EstudiosyProyectos", "Proyecto Ejecutivo"): 20,
    ("Imprevistos", "Imprevistos"): 21,
    ("Gestion Inmobiliaria", "Gastos de Administración"): 22,
    ("Gastos Legales y Notariales", "Gastos Legales y Notariales"): 23,
}
FILA_TOTAL_AVANCE = 24

MAX_FILA_LIMPIAR_GASTOS = 300
MAX_FILA_LIMPIAR_INGRESOS = 200


def escribir_mes(wb, mes, gastos_a_la_fecha, ingresos_a_la_fecha, presupuesto_por_concepto):
    """Sobrescribe Conglomerado de Gastos, Conglomerado Ingresos y Avance de
    Egresos con los datos acumulados al mes indicado. El resto del libro
    (Setup, Proyecto, Lista de Precios, Presupuesto de Obra, Inputs
    Proforma/Live, Contratos, Resumen de Ingresos, Egresos/Ingresos Por
    Fecha, Summary, Flujo Real vs Proy) queda tal cual la plantilla -- no
    forman parte de este lote sintetico."""

    ws_g = wb["Conglomerado de Gastos "]
    for r in range(5, MAX_FILA_LIMPIAR_GASTOS):
        for c in range(2, 17):
            ws_g.cell(row=r, column=c).value = None
    for i, g in enumerate(gastos_a_la_fecha):
        r = 5 + i
        ws_g.cell(row=r, column=2, value=g["id"])          # Solicitud de Recursos
        ws_g.cell(row=r, column=3, value=1)                # Estimación
        ws_g.cell(row=r, column=4, value=g["partida"])      # Concepto
        ws_g.cell(row=r, column=5, value=g["partida"])      # Partida Presupuestal
        ws_g.cell(row=r, column=6, value=g["concepto"])     # Sub Partida
        ws_g.cell(row=r, column=7, value=g["proveedor"])    # Proveedor o Destinatario
        ws_g.cell(row=r, column=8, value=g["monto"])        # Monto
        ws_g.cell(row=r, column=9, value=0)                 # IVA
        ws_g.cell(row=r, column=10, value=g["monto"])       # Total Pago
        ws_g.cell(row=r, column=11, value=mes_a_fecha(g["mes"]))  # Fecha Solicitud (aproximada)
        ws_g.cell(row=r, column=12, value="Transferencia")  # Forma de Pago
        ws_g.cell(row=r, column=13, value="Fideicomiso 10395")  # Datos Bancarios

    ws_i = wb["Conglomerado Ingresos"]
    for r in range(5, MAX_FILA_LIMPIAR_INGRESOS):
        for c in range(2, 11):
            ws_i.cell(row=r, column=c).value = None
    for i, p in enumerate(ingresos_a_la_fecha):
        r = 5 + i
        ws_i.cell(row=r, column=2, value=p["id"])                     # N°
        ws_i.cell(row=r, column=3, value=f"Cliente Unidad {p['unidad_no']}")  # Cliente
        ws_i.cell(row=r, column=4, value=p["unidad_no"])              # Departamento
        ws_i.cell(row=r, column=5, value=p["monto"])                  # Importe
        ws_i.cell(row=r, column=6, value=p["tipo"])                   # Tipo de Pago
        ws_i.cell(row=r, column=7, value="Transferencia")             # Tipo de Ingreso
        ws_i.cell(row=r, column=8, value="Propia")                    # Tipo de Venta
        ws_i.cell(row=r, column=9, value=mes_a_fecha(p["mes"]))  # Fecha de Pago

    ws_a = wb["Avance de Egresos"]
    ws_a.cell(row=3, column=4, value=mes)  # "Mes de corte de egresos"

    ejercido_por_concepto = {}
    for g in gastos_a_la_fecha:
        key = None
        for k in FILA_AVANCE:
            if k[0] == g["partida"] and k[1] == g["concepto"]:
                key = k
                break
        if key is None:
            continue
        ejercido_por_concepto[key] = ejercido_por_concepto.get(key, 0.0) + g["monto"]

    total_presupuesto = total_ejercido = total_sobrecosto = 0.0
    for key, fila in FILA_AVANCE.items():
        presupuesto = presupuesto_por_concepto.get(key, 0.0)
        ejercido = ejercido_por_concepto.get(key, 0.0)
        por_ejercer = max(presupuesto - ejercido, 0)
        sobrecosto = min(presupuesto - ejercido, 0)
        pct_avance = (ejercido / presupuesto) if presupuesto else None

        ws_a.cell(row=fila, column=4, value=round(presupuesto, 2))
        ws_a.cell(row=fila, column=5, value=round(ejercido, 2))
        ws_a.cell(row=fila, column=6, value=round(pct_avance, 6) if pct_avance is not None else None)
        ws_a.cell(row=fila, column=7, value=round(por_ejercer, 2))
        ws_a.cell(row=fila, column=8, value=round(sobrecosto, 2))

        total_presupuesto += presupuesto
        total_ejercido += ejercido
        total_sobrecosto += sobrecosto

    total_por_ejercer = max(total_presupuesto - total_ejercido, 0)
    ws_a.cell(row=FILA_TOTAL_AVANCE, column=4, value=round(total_presupuesto, 2))
    ws_a.cell(row=FILA_TOTAL_AVANCE, column=5, value=round(total_ejercido, 2))
    ws_a.cell(row=FILA_TOTAL_AVANCE, column=6, value=round(total_ejercido / total_presupuesto, 6))
    ws_a.cell(row=FILA_TOTAL_AVANCE, column=7, value=round(total_por_ejercer, 2))
    ws_a.cell(row=FILA_TOTAL_AVANCE, column=8, value=round(total_sobrecosto, 2))


if __name__ == "__main__":
    wb = openpyxl.load_workbook(TEMPLATE, data_only=True, read_only=True)
    ws = wb["Lista de Precios"]
    lista_precios = []
    for row in ws.iter_rows(min_row=5, values_only=True):
        if row[1] is not None:
            # Fila de totales ("Unidades" en la col B) -- se detiene aqui,
            # no es una unidad mas. Sin este corte, su "Total Deptos"==100
            # se confunde con la unidad 100 y su Precio (la suma total) se
            # duplica sobre el total real.
            break
        if row[2] is None:
            continue
        lista_precios.append({"unidad_no": row[2], "precio": row[12] or row[10]})
    wb.close()
    print(f"Unidades leidas de Lista de Precios: {len(lista_precios)}")

    gastos = generar_gastos()
    plan_ventas = generar_plan_ventas()
    ingresos = generar_ingresos(lista_precios, plan_ventas)

    anticipos_por_mes = {}
    for i in ingresos:
        if i["tipo"] == "Anticipo":
            anticipos_por_mes[i["mes"]] = anticipos_por_mes.get(i["mes"], 0) + i["monto"]
    comisiones = generar_comisiones(anticipos_por_mes)
    gastos += comisiones
    for nuevo_id, g in enumerate(gastos, start=1):
        g["id"] = nuevo_id

    total_ingresos = sum(r["precio"] for r in lista_precios)
    total_gastos = sum(g["monto"] for g in gastos)
    utilidad = total_ingresos - total_gastos
    margen = utilidad / total_ingresos

    print(f"Total ingresos (Lista de Precios): {total_ingresos:,.2f}")
    print(f"Total gastos reales (30 meses):    {total_gastos:,.2f}")
    print(f"Utilidad neta:                     {utilidad:,.2f}")
    print(f"Margen sobre ingresos:             {margen*100:.2f}%")
    print(f"N gastos generados: {len(gastos)}  N pagos generados: {len(ingresos)}")

    # Reconciliacion de gastos por partida vs presupuesto
    from collections import defaultdict
    real_por_partida = defaultdict(float)
    for g in gastos:
        real_por_partida[g["partida"]] += g["monto"]
    presu_por_partida = defaultdict(float)
    for p, c, m in PRESUPUESTO:
        presu_por_partida[p] += m
    presu_por_partida["Ventas"] = PRESUPUESTO_COMISIONES
    print("\nReal vs presupuesto por partida:")
    for p in sorted(presu_por_partida):
        r = real_por_partida.get(p, 0)
        b = presu_por_partida[p]
        print(f"  {p:32s} presu={b:>16,.2f}  real={r:>16,.2f}  ({r/b*100:5.1f}%)" if b else f"  {p}: presu=0 real={r:,.2f}")

    # -----------------------------------------------------------------
    # Presupuesto por concepto (para Avance de Egresos), incluye los 3
    # renglones en $0 (sin deuda) y Comisiones de venta aparte.
    # -----------------------------------------------------------------
    presupuesto_por_concepto = {k: v for _, k, v in
                                 [(p, (p, c), m) for p, c, m in PRESUPUESTO]}
    presupuesto_por_concepto[("Terreno", "Costo Terreno en Mensualidades")] = 0.0
    presupuesto_por_concepto[("Terreno", "Costo del Terreno en Aportaciones")] = 0.0
    presupuesto_por_concepto[("Gasto financiero", "Total Gasto Financiero")] = 0.0
    presupuesto_por_concepto[("Ventas", "Comisiones de venta")] = PRESUPUESTO_COMISIONES

    import os
    os.makedirs(OUT_DIR, exist_ok=True)

    for mes in range(1, N_MESES + 1):
        gastos_a_la_fecha = [g for g in gastos if g["mes"] <= mes]
        ingresos_a_la_fecha = [p for p in ingresos if p["mes"] <= mes]

        wb_out = openpyxl.load_workbook(TEMPLATE, data_only=False)
        escribir_mes(wb_out, mes, gastos_a_la_fecha, ingresos_a_la_fecha, presupuesto_por_concepto)

        nombre = f"San Jeronimo Sintetico - Mes {mes:02d}.xlsx"
        wb_out.save(f"{OUT_DIR}/{nombre}")
        wb_out.close()
        if mes in (1, 6, 15, 30):
            print(f"  guardado: {nombre}  ({len(gastos_a_la_fecha)} gastos, {len(ingresos_a_la_fecha)} pagos acumulados)")

    print(f"\n30 archivos guardados en: {OUT_DIR}")
