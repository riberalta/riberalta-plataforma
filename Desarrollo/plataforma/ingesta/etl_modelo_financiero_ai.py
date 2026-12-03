"""ETL del Modelo Financiero AI (14 pestañas) al modelo canónico.

Reemplaza a `etl_consolidado.py` para el formato que el cliente estandarizó el
19-ago-2026. Construido y probado contra los 30 archivos mensuales sintéticos
de San Jerónimo (`ingesta/pruebas_fixtures/san_jeronimo_sintetico/`), ver
`Desarrollo/ai_docs/tasks/021_perfil_mapeo_modelo_financiero_ai.md`.

Uso:
    python3 ingesta/etl_modelo_financiero_ai.py \
        --archivo "ingesta/pruebas_fixtures/san_jeronimo_sintetico/San Jeronimo Sintetico - Mes 30.xlsx" \
        --proyecto san_jeronimo \
        --org riberalta

Decisiones que este ETL implementa:

  · 'Total Pago', no 'Monto', es el monto que se importa a canonico.gastos: es
    el que reconcilia al centavo con 'Ejercido a la Fecha' de Avance de
    Egresos. 'Monto' (antes de IVA) e 'IVA' quedan sin importar — trazables
    en fuente_ref si hace falta desglosarlos.
  · A diferencia de ahuehuetes_v1, aquí NO hay un total fijo contra el que
    validar: cada archivo mensual trae una cifra distinta (es la mecánica de
    actualización mes a mes que este perfil existe para probar). Por eso este
    módulo también sabe leer 'Avance de Egresos' del MISMO archivo y derivar
    ahí la cifra de control de la corrida — ver `extraer_cifras_control()`.
  · 'Departamento' de Conglomerado Ingresos es un número de unidad (1-100),
    no una etiqueta. Quién es la fuente de unidades_venta para este formato
    sigue sin decidirse (task 021 §11), así que unidad_venta_id se deja en
    null a propósito en este perfil v1; el número crudo se conserva en 'nota'
    para no perder el dato.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import warnings
from collections import defaultdict
from decimal import Decimal
from pathlib import Path

warnings.filterwarnings("ignore", category=UserWarning, module="openpyxl")

import openpyxl  # noqa: E402
import pandas as pd  # noqa: E402

from etl_consolidado import (  # noqa: E402
    Contexto,
    EntradaInvalida,
    escribir_carga_sql,
    escribir_csv,
    ref,
    verificar_id_unico,
    verificar_layout,
)
from normalizacion import (  # noqa: E402
    dinero,
    fecha_texto_iso,
    norm,
    texto,
    uid,
)

RAIZ = Path(__file__).resolve().parent.parent
PERFIL = RAIZ / "ingesta" / "mapping_profiles" / "modelo_financiero_ai_v1.json"
SALIDA = RAIZ / "salida"

HOJA_GASTOS = "Conglomerado de Gastos "
HOJA_INGRESOS = "Conglomerado Ingresos"
HOJA_AVANCE = "Avance de Egresos"

FILA_ENCABEZADO_LEDGER = 3  # base 0 para pandas: fila 4 del Excel

# -----------------------------------------------------------------------------
# Clasificación de partidas — distinta de ahuehuetes_v1 (naturaleza_de en
# etl_consolidado.py): los nombres de partida de este formato no llevan
# espacios en varios casos ('TramitesyLicencias'), así que no comparten mapa.
# -----------------------------------------------------------------------------
NATURALEZA_POR_PARTIDA = {
    "terreno": "terreno",
    "obra": "costo_duro",
    "tramitesylicencias": "costo_blando",
    "marketingycomerzializacion": "comercializacion",  # norm() quita el acento de "í"
    "estudiosyproyectos": "costo_blando",
    "imprevistos": "costo_blando",
    "gestion inmobiliaria": "costo_blando",
    "gastos legales y notariales": "costo_blando",
    "ventas": "comercializacion",
    "gasto financiero": "financiamiento",
}


def naturaleza_de(partida_norm: str) -> str:
    return NATURALEZA_POR_PARTIDA.get(partida_norm, "otro")


def partida(ctx: Contexto, nombre: object) -> str | None:
    """Como `Contexto.partida()`, pero con la naturaleza de este formato.

    No se usa `ctx.partida()` porque esa llama a la `naturaleza_de` de
    `etl_consolidado.py`, calibrada para los nombres de partida de
    ahuehuetes_v1 (con espacios). Reescribir el diccionario en vez de
    parametrizar `Contexto` evita tocar el script legado para sumar un caso
    que solo le sirve a este perfil.
    """
    n = norm(nombre)
    if not n:
        return None
    if n not in ctx.partidas:
        ctx.partidas[n] = {
            "id": uid("partida", ctx.org_id, n),
            "organizacion_id": ctx.org_id,
            "codigo": n.replace(" ", "_")[:40],
            "nombre": texto(nombre),
            "naturaleza": naturaleza_de(n),
            "ambito": "registro",
        }
    return ctx.partidas[n]["id"]


# -----------------------------------------------------------------------------
# Hojas del ledger
# -----------------------------------------------------------------------------

def cargar_gastos(df: pd.DataFrame, ctx: Contexto, perfil: dict) -> None:
    """Conglomerado de Gastos -> canonico.gastos."""
    hoja = HOJA_GASTOS
    formas = perfil["catalogos"]["forma_pago"]

    for i, r in df.iterrows():
        fila = int(i) + 2 + FILA_ENCABEZADO_LEDGER  # +1 encabezado, +1 base 1, +offset del título
        solicitud = r["Solicitud de Recursos"]
        estimacion = r["Estimación "]
        total_pago = dinero(r["Total Pago"])
        fecha = fecha_texto_iso(r["Fecha Solicitud"])
        partida_nombre = r["Partida Presupuestal"]

        if pd.isna(solicitud) and total_pago is None:
            # Renglón vacío del template, no un dato incompleto: el generador
            # deja hasta 300 filas en blanco por debajo de la última con datos
            # (task 021, generar_san_jeronimo_sintetico.py). Sin este filtro,
            # los meses tempranos —con pocos gastos reales— llenan dudas.json
            # de "incompletos" que no son ninguna anomalía.
            continue
        if (
            total_pago is None or fecha is None or not norm(partida_nombre)
            or pd.isna(solicitud)
        ):
            ctx.duda(hoja, fila, "renglon_incompleto",
                     f"total_pago={r['Total Pago']} fecha={r['Fecha Solicitud']} "
                     f"partida={partida_nombre!r} solicitud={r['Solicitud de Recursos']!r}")
            continue

        bk = f"gastos:{int(solicitud)}:{int(estimacion) if pd.notna(estimacion) else 0}"
        cuenta_id = ctx.cuenta(r["Datos Bancarios"])
        if r["Datos Bancarios"] is not None and pd.notna(r["Datos Bancarios"]) and cuenta_id is None:
            ctx.duda(hoja, fila, "cuenta_no_reconocida", texto(r["Datos Bancarios"]))

        ctx.agregar("gastos", {
            "id": uid("gasto", ctx.proyecto_id, bk),
            "organizacion_id": ctx.org_id,
            "proyecto_id": ctx.proyecto_id,
            "partida_id": partida(ctx, partida_nombre),
            "cuenta_id": cuenta_id,
            "beneficiario_id": ctx.tercero(
                r["Proveedor o Destinatario"], hoja=hoja, fila=fila, es_proveedor=True,
            ),
            "concepto": texto(r["Sub Partida"]),
            "monto": total_pago,
            "fecha": fecha,
            "forma_pago": formas.get(texto(r["Froma de Pago"])),
            "folio": f"SR-{int(solicitud)}/EST-{int(estimacion)}" if pd.notna(estimacion) else f"SR-{int(solicitud)}",
            "origen": "excel",
            "documento_id": ctx.documento_id,
            "perfil_id": ctx.perfil_id,
            "fuente_ref": ref(hoja, fila),
            "business_key": bk,
        })


def cargar_ingresos(df: pd.DataFrame, ctx: Contexto, perfil: dict) -> None:
    """Conglomerado Ingresos -> canonico.pagos_recibidos.

    unidad_venta_id queda null en todo este perfil v1: la fuente de
    unidades_venta para este formato no está decidida (task 021 §11). El
    número de unidad se conserva en `nota` para no perder trazabilidad.

    cuenta_id (task 031, 5-sep-2026): la hoja no trae columna de banco por
    renglón -- a diferencia de Conglomerado de Gastos, que sí la trae y usa
    ctx.cuenta() arriba. Se resuelve una sola vez contra `cuenta_default` de
    la hoja en el perfil (asunción de negocio documentada ahí, no un hecho
    verificado con el cliente -- ver `pendientes_de_confirmar`).
    """
    hoja = HOJA_INGRESOS
    formas = perfil["catalogos"]["forma_pago"]
    conceptos = perfil["catalogos"]["concepto_cobro"]
    canales = perfil["catalogos"]["canal_venta"]
    especificacion = next(h for h in perfil["hojas"] if h["hoja"] == hoja)
    cuenta_default = especificacion.get("cuenta_default")
    cuenta_id = ctx.cuenta(cuenta_default) if cuenta_default else None

    for i, r in df.iterrows():
        fila = int(i) + 2 + FILA_ENCABEZADO_LEDGER
        n = r["N°"]
        monto = dinero(r["Importe"])
        fecha = fecha_texto_iso(r["Fecha de Pago"])
        if pd.isna(n) and monto is None:
            # Renglón vacío del template — ver la misma nota en cargar_gastos.
            # Aquí importa más: el panel "Resumen de Ingresos" a la derecha
            # del ledger (columnas N-Q) mantiene el rango usado de la hoja
            # más ancho que los datos reales, así que sin este filtro los
            # meses tempranos generan cientos de dudas falsas.
            continue
        if monto is None or fecha is None or pd.isna(n):
            ctx.duda(hoja, fila, "renglon_incompleto",
                     f"importe={r['Importe']} n={n!r}")
            continue

        bk = f"ingresos:{int(n)}"
        depto = r["Departamento"]
        nota = f"Depto {texto(depto)} — sin resolver a unidad_venta_id" if pd.notna(depto) else None

        ctx.agregar("pagos_recibidos", {
            "id": uid("pago", ctx.proyecto_id, bk),
            "organizacion_id": ctx.org_id,
            "proyecto_id": ctx.proyecto_id,
            "unidad_venta_id": None,
            "cliente_id": ctx.tercero(r["Cliente"], hoja=hoja, fila=fila, es_cliente=True),
            "plan_pago_id": None,
            "concepto": conceptos.get(texto(r["Tipo de Pago"]), "otro"),
            "monto": monto,
            "fecha_recibido": fecha,
            "forma_pago": formas.get(texto(r["Tipo de Ingreso"])),
            "cuenta_id": cuenta_id,
            "canal": canales.get(texto(r["Tipo de Venta"])),
            "cancelado": False,
            "nota": nota,
            "origen": "excel",
            "documento_id": ctx.documento_id,
            "perfil_id": ctx.perfil_id,
            "fuente_ref": ref(hoja, fila),
            "business_key": bk,
        })


# -----------------------------------------------------------------------------
# Avance de Egresos -> cifras de control de la corrida
# -----------------------------------------------------------------------------

_REF_FORMULA = re.compile(
    r"^='(?P<hoja1>[^']+)'!(?P<celda1>[A-Z]+\d+)$|^=(?P<hoja2>[A-Za-z0-9_]+)!(?P<celda2>[A-Z]+\d+)$"
)

FILA_INICIO_AVANCE = 7  # primera fila de datos de 'Avance de Egresos' (fila 6 es el encabezado)
TOPE_FILAS_AVANCE = 100  # tope de seguridad: esta hoja no debería tener cientos de renglones


def _resolver_texto(
    wb_valores: openpyxl.Workbook, wb_formulas: openpyxl.Workbook, hoja: str, celda: str,
) -> object:
    """Valor de una celda de texto que puede venir cacheado o, si el archivo se
    re-guardó con openpyxl sin abrir Excel (ver nota_formulas del perfil),
    como una fórmula de referencia a otra hoja. Sigue la referencia una vez.
    """
    valor = wb_valores[hoja][celda].value
    if valor is not None:
        return valor
    formula = wb_formulas[hoja][celda].value
    if not isinstance(formula, str) or not formula.startswith("="):
        return None
    m = _REF_FORMULA.match(formula)
    if not m:
        return None
    hoja_ref = m.group("hoja1") or m.group("hoja2")
    celda_ref = m.group("celda1") or m.group("celda2")
    return wb_valores[hoja_ref][celda_ref].value


def extraer_cifras_control(ruta: Path) -> dict:
    """Lee 'Avance de Egresos' y devuelve las cifras de control de ESTA
    corrida: total ejercido y el desglose por partida. Reemplaza a la hoja
    P&L que usaba ahuehuetes_v1, que este formato no trae (task 021 §7).
    """
    wb_valores = openpyxl.load_workbook(ruta, data_only=True, read_only=True)
    wb_formulas = openpyxl.load_workbook(ruta, data_only=False, read_only=True)
    hoja = HOJA_AVANCE
    ws_v = wb_valores[hoja]

    por_partida: dict[str, Decimal] = defaultdict(Decimal)
    total_presupuesto: Decimal | None = None
    total_ejercido: Decimal | None = None

    fila = FILA_INICIO_AVANCE
    tope = fila + TOPE_FILAS_AVANCE
    while fila < tope:
        n = ws_v.cell(row=fila, column=1).value
        concepto_modelo = ws_v.cell(row=fila, column=3).value
        if concepto_modelo == "TOTAL":
            total_presupuesto = dinero(ws_v.cell(row=fila, column=4).value) or Decimal(0)
            total_ejercido = dinero(ws_v.cell(row=fila, column=5).value) or Decimal(0)
            break
        if n is None:
            fila += 1
            continue
        partida_nombre = _resolver_texto(wb_valores, wb_formulas, hoja, f"B{fila}")
        ejercido = dinero(ws_v.cell(row=fila, column=5).value) or Decimal(0)
        if partida_nombre:
            por_partida[texto(partida_nombre)] += ejercido
        fila += 1

    if total_ejercido is None:
        raise EntradaInvalida(
            f"'{hoja}' no trae una fila 'TOTAL' en las primeras {tope - 7} filas "
            "de datos. No hay contra qué validar la corrida."
        )

    return {
        "egresos_totales": float(total_ejercido),
        "presupuesto_total": float(total_presupuesto),
        "egresos_por_partida": {k: float(v) for k, v in por_partida.items() if v != 0},
    }


# -----------------------------------------------------------------------------
# Orquestación
# -----------------------------------------------------------------------------

def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--archivo", required=True)
    ap.add_argument("--proyecto", default="san_jeronimo")
    ap.add_argument("--org", default="riberalta")
    ap.add_argument("--salida", default=str(SALIDA))
    args = ap.parse_args()

    perfil = json.loads(PERFIL.read_text(encoding="utf-8"))
    ruta = Path(args.archivo).expanduser()
    xl = pd.ExcelFile(ruta)

    verificar_layout(xl, perfil)
    df_gastos = xl.parse(HOJA_GASTOS, header=FILA_ENCABEZADO_LEDGER)
    df_ingresos = xl.parse(HOJA_INGRESOS, header=FILA_ENCABEZADO_LEDGER)
    verificar_id_unico(df_gastos, HOJA_GASTOS, columna="Solicitud de Recursos")
    verificar_id_unico(df_ingresos, HOJA_INGRESOS, columna="N°")

    org_id = uid("org", args.org)
    proyecto_id = uid("proyecto", org_id, args.proyecto)
    documento_id = uid("documento", org_id, ruta.name)
    perfil_id = uid("perfil", org_id, perfil["nombre"], str(perfil["version"]))

    ctx = Contexto(org_id, proyecto_id, documento_id, perfil_id)
    ctx.registrar_cuentas(perfil["alias_cuentas"])

    ctx.agregar("organizaciones", {"id": org_id, "nombre": "Riberalta", "slug": args.org})
    ctx.agregar("proyectos", {
        "id": proyecto_id, "organizacion_id": org_id,
        "nombre": args.proyecto.replace("_", " ").title(), "slug": args.proyecto,
        "tipo": "residencial", "fase": "comercializacion", "moneda": "MXN",
    })
    ctx.agregar("documentos", {
        "id": documento_id, "organizacion_id": org_id, "proyecto_id": proyecto_id,
        "tipo": "excel", "nombre_archivo": ruta.name,
        "hash_sha256": hashlib.sha256(ruta.read_bytes()).hexdigest(),
        "bytes": ruta.stat().st_size,
    })
    ctx.agregar("perfiles_mapeo", {
        "id": perfil_id, "organizacion_id": org_id, "nombre": perfil["nombre"],
        "tipo_fuente": "excel", "version": perfil["version"],
        "definicion": json.dumps(perfil, ensure_ascii=False),
    })

    cargar_gastos(df_gastos, ctx, perfil)
    cargar_ingresos(df_ingresos, ctx, perfil)

    for t in ctx.terceros.values():
        ctx.agregar("terceros", t)
    for c in ctx.cuentas.values():
        ctx.agregar("cuentas", c)
    for alias, cid in ctx.alias_cuenta.items():
        ctx.agregar("cuenta_alias", {
            "id": uid("alias", org_id, alias), "organizacion_id": org_id,
            "cuenta_id": cid, "alias": alias,
        })
    for p in ctx.partidas.values():
        ctx.agregar("partidas", p)

    destino = Path(args.salida).expanduser()
    conteos = escribir_csv(ctx, destino)
    escribir_carga_sql(conteos, destino)

    cifras_corrida = extraer_cifras_control(ruta)
    (destino / "cifras_control_corrida.json").write_text(
        json.dumps(cifras_corrida, ensure_ascii=False, indent=2), encoding="utf-8",
    )
    (destino / "dudas.json").write_text(
        json.dumps(ctx.dudas, ensure_ascii=False, indent=2, default=str), encoding="utf-8",
    )
    (destino / "corrida.json").write_text(
        json.dumps({
            "archivo": str(ruta), "organizacion_id": org_id,
            "proyecto_id": proyecto_id, "documento_id": documento_id,
            "perfil": perfil["nombre"], "perfil_version": perfil["version"],
            "conteos": conteos, "dudas": len(ctx.dudas),
        }, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )

    print(f"Salida en {destino}")
    for t, n in conteos.items():
        print(f"  {t:28s} {n:6d}")
    print(f"\n  renglones marcados para revisión: {len(ctx.dudas)}")
    total_gastos = sum(f["monto"] for f in ctx.tablas["gastos"])
    print(f"  suma de gastos (Total Pago):       {total_gastos:,.2f}")
    print(f"  Ejercido a la Fecha (Avance):      {Decimal(str(cifras_corrida['egresos_totales'])):,.2f}")
    total_ingresos = sum(f["monto"] for f in ctx.tablas["pagos_recibidos"])
    print(f"  suma de pagos recibidos:           {total_ingresos:,.2f}")


if __name__ == "__main__":
    try:
        main()
    except EntradaInvalida as e:
        raise SystemExit(f"\nEl archivo no se puede procesar.\n\n{e}\n")
