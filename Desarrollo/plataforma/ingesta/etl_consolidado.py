"""ETL del consolidado por proyecto de Riberalta al modelo canónico.

Lee el Excel del cliente, aplica el perfil de mapeo declarado en
`mapping_profiles/ahuehuetes_v1.json` y escribe un CSV por tabla canónica en
`salida/`. No toca la base: emite también `salida/carga.sql`, que hace los COPY,
de modo que el resultado sea revisable antes de insertarse.

Uso:
    python3 ingesta/etl_consolidado.py \
        --archivo "~/Downloads/Ahuehuetes AI.xlsx" \
        --proyecto ahuehuetes \
        --org riberalta

Decisiones que este ETL implementa y que son el hallazgo central del análisis:

  · Los renglones de BD_Egresos cuya partida es Aportaciones de Capital, Retorno
    de Capital o Traspasos Internos NO son gasto. Se rutean a movimientos_capital
    y traspasos_internos. Con esa separación la suma de gastos reproduce el Total
    Egresos del P&L al centavo.
  · Los cobros con Tipo_de_Pago = Prestamo tampoco son venta: van a
    prestamo_movimientos.
  · Los cobros sin unidad asignada (General / Averiguar) se cargan sin aplicar en
    vez de forzarlos a una unidad.
  · Ninguna columna derivada del Excel se importa. Ingresos_Recibidos, Por_Pagar,
    Precio_por_M2, MOIC y Saldo_Acumulado se recalculan desde los hechos; las dos
    primeras se conservan solo como cifra de control para la validación.
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import json
import warnings
from collections import defaultdict
from decimal import Decimal
from pathlib import Path

# Filtro acotado, no global. Un `filterwarnings("ignore")` a secas apaga también
# los avisos de openpyxl sobre celdas con contenido inesperado y los de numpy
# sobre operaciones inválidas — exactamente las señales que delatan una captura
# rota en un archivo hecho a mano durante seis años.
warnings.filterwarnings("ignore", category=UserWarning, module="openpyxl")

import pandas as pd  # noqa: E402

from normalizacion import (  # noqa: E402
    bandera_si,
    componentes_unidad,
    dinero,
    es_centinela_vacio,
    es_serial_de_fecha,
    fecha_serial,
    norm,
    porcentaje,
    texto,
    uid,
)

RAIZ = Path(__file__).resolve().parent.parent
PERFIL = RAIZ / "ingesta" / "mapping_profiles" / "ahuehuetes_v1.json"
SALIDA = RAIZ / "salida"

PARTIDAS_CAPITAL = {
    "aportaciones de capital": ("movimientos_capital", "aportacion"),
    "retorno de capital": ("movimientos_capital", "retorno_capital"),
    "traspasos internos": ("traspasos_internos", None),
}


class Contexto:
    """Acumula filas por tabla destino y resuelve catálogos sobre la marcha."""

    def __init__(self, org_id: str, proyecto_id: str, documento_id: str, perfil_id: str):
        self.org_id = org_id
        self.proyecto_id = proyecto_id
        self.documento_id = documento_id
        self.perfil_id = perfil_id
        self.tablas: dict[str, list[dict]] = defaultdict(list)
        self.terceros: dict[str, dict] = {}
        self.cuentas: dict[str, dict] = {}
        self.alias_cuenta: dict[str, str] = {}
        self.partidas: dict[str, dict] = {}
        self.unidades_venta: dict[str, str] = {}
        self.dudas: list[dict] = []

    # -- catálogos ------------------------------------------------------------

    def tercero(
        self, nombre: object, hoja: str | None = None, fila: int | None = None,
        **marcas: bool,
    ) -> str | None:
        n = norm(nombre)
        if not n:
            # Distinguir "la celda venía vacía" de "traía algo que se anuló al
            # normalizar". Lo segundo pierde trazabilidad de a quién se le pagó
            # y debe quedar registrado, igual que hace `cuenta()`.
            if hoja and not es_centinela_vacio(nombre):
                self.duda(hoja, fila, "tercero_no_reconocido", str(nombre).strip())
            return None
        if n not in self.terceros:
            self.terceros[n] = {
                "id": uid("tercero", self.org_id, n),
                "organizacion_id": self.org_id,
                "nombre": texto(nombre),
                "es_cliente": False,
                "es_proveedor": False,
                "es_socio": False,
                "es_broker": False,
            }
        for k, v in marcas.items():
            if v:
                self.terceros[n][k] = True
        return self.terceros[n]["id"]

    def registrar_cuentas(self, alias_map: dict[str, list[str]]) -> None:
        for canonica, alias in alias_map.items():
            cid = uid("cuenta", self.org_id, canonica)
            tipo = (
                "efectivo" if norm(canonica) == "efectivo"
                else "fideicomiso" if "fideicomiso" in (norm(canonica) or "")
                else "terceros" if norm(canonica) == "proveedores"
                else "bancaria"
            )
            self.cuentas[norm(canonica)] = {
                "id": cid,
                "organizacion_id": self.org_id,
                "nombre": canonica,
                "tipo": tipo,
            }
            for a in alias:
                self.alias_cuenta[norm(a)] = cid

    def cuenta(self, valor) -> str | None:
        return self.alias_cuenta.get(norm(valor))

    def partida(self, nombre) -> str | None:
        n = norm(nombre)
        if not n:
            return None
        if n not in self.partidas:
            self.partidas[n] = {
                "id": uid("partida", self.org_id, n),
                "organizacion_id": self.org_id,
                "codigo": n.replace(" ", "_")[:40],
                "nombre": texto(nombre),
                "naturaleza": naturaleza_de(n),
                "ambito": "registro",
            }
        return self.partidas[n]["id"]

    # -- salida ---------------------------------------------------------------

    def agregar(self, tabla: str, fila: dict) -> None:
        self.tablas[tabla].append(fila)

    def duda(
        self, hoja: str, fila: int | None, motivo: str, detalle: object = None,
    ) -> None:
        """Registra un renglón que necesita ojo humano.

        Todo camino que descarte o degrade un renglón pasa por aquí. Un renglón
        con dinero que desaparece sin dejar entrada en `dudas.json` es el peor
        modo de falla del ETL: la cifra baja y nadie sabe por qué.
        """
        self.dudas.append(
            {"hoja": hoja, "fila": fila, "motivo": motivo, "detalle": detalle}
        )


class EntradaInvalida(Exception):
    """El archivo no corresponde al perfil de mapeo declarado."""


def verificar_layout(xl: pd.ExcelFile, perfil: dict) -> None:
    """Comprueba que el archivo sea el que el perfil dice interpretar.

    El perfil promete que "si la firma no coincide, la corrida se marca en
    revisión en vez de importar; nunca se adivina una columna". Esa promesa
    tiene que estar en el código y no solo en el JSON: sin ella, un archivo con
    una columna renombrada produce un KeyError críptico a media iteración, o
    peor, importa datos incompletos en silencio.
    """
    requeridas = perfil.get("firma_layout", {}).get("hojas_requeridas", [])
    faltantes = [h for h in requeridas if h not in xl.sheet_names]
    if faltantes:
        raise EntradaInvalida(
            f"El archivo no trae las hojas requeridas: {', '.join(faltantes)}. "
            f"Hojas encontradas: {', '.join(xl.sheet_names)}"
        )

    problemas: list[str] = []
    for spec in perfil.get("hojas", []):
        hoja = spec["hoja"]
        if hoja not in xl.sheet_names or not spec.get("columnas"):
            continue
        # `fila_encabezado` es nuevo (task 021): el Modelo Financiero AI trae
        # título y filas en blanco antes del encabezado real. Por omisión es 0,
        # que es exactamente lo que hacía esta función antes de que existiera
        # el campo — ahuehuetes_v1 nunca lo declara, así que su comportamiento
        # no cambia.
        presentes = set(xl.parse(hoja, nrows=0, header=spec.get("fila_encabezado", 0)).columns)
        esperadas = {
            c for c, d in spec["columnas"].items()
            if d.get("tipo") not in ("ignorar", "ignorar_pero_validar")
        }
        ausentes = esperadas - presentes
        if ausentes:
            problemas.append(f"{hoja}: faltan {', '.join(sorted(ausentes))}")

    if problemas:
        raise EntradaInvalida(
            "El layout no coincide con el perfil "
            f"'{perfil['nombre']}' v{perfil['version']}:\n  - "
            + "\n  - ".join(problemas)
            + "\nRevisa el archivo o versiona un perfil nuevo. No se importa a ciegas."
        )


def verificar_id_unico(df: pd.DataFrame, hoja: str, columna: str = "ID") -> None:
    """La llave de negocio se deriva de esta columna: duplicarla colisiona ids."""
    if columna not in df.columns:
        return
    dup = df[df[columna].duplicated(keep=False)][columna].dropna().unique()
    if len(dup):
        raise EntradaInvalida(
            f"{hoja}: la columna {columna} tiene valores repetidos "
            f"({', '.join(str(d) for d in dup[:10])}). "
            "La llave de negocio se deriva de ahí, así que dos renglones "
            "distintos generarían el mismo identificador."
        )


def naturaleza_de(partida_norm: str) -> str:
    mapa = {
        "terreno": "terreno",
        "obra": "costo_duro",
        "estudios y proyectos": "costo_blando",
        "tramites y licencias": "costo_blando",
        "gastos legales": "costo_blando",
        "gastos de administracion": "costo_blando",
        "imprevistos": "costo_blando",
        "fee del desarrollador": "costo_blando",
        "marketing y comercializacion": "comercializacion",
        "ventas": "comercializacion",
    }
    return mapa.get(partida_norm, "otro")


def ref(hoja: str, fila: int, columna: str | None = None) -> str:
    return json.dumps(
        {"hoja": hoja, "fila": fila, **({"columna": columna} if columna else {})},
        ensure_ascii=False,
    )


# -----------------------------------------------------------------------------
# Hojas
# -----------------------------------------------------------------------------

def cargar_unidades(df: pd.DataFrame, ctx: Contexto, perfil: dict) -> None:
    """BD_Unidades -> unidades (físicas), unidades_venta, puente."""
    hoja = "BD_Unidades"
    for i, r in df.iterrows():
        fila = int(i) + 2  # +1 por encabezado, +1 por base 1 de Excel
        etiqueta = texto(r["Departamento"])
        if not etiqueta:
            ctx.duda(hoja, fila, "renglon_sin_etiqueta",
                     f"sin Departamento; Precio={r.get('Precio')}")
            continue

        partes = componentes_unidad(etiqueta)
        uv_id = uid("unidad_venta", ctx.proyecto_id, etiqueta)
        ctx.unidades_venta[norm(etiqueta)] = uv_id

        # m2 del renglón se reparte en partes iguales entre las unidades físicas
        m2_total = r["M2"]
        m2_c = (
            round(float(m2_total) / len(partes), 4)
            if pd.notna(m2_total) else None
        )
        for p in partes:
            ctx.agregar("unidades", {
                "id": uid("unidad", ctx.proyecto_id, p),
                "organizacion_id": ctx.org_id,
                "proyecto_id": ctx.proyecto_id,
                "etiqueta": p,
                "tipo": "departamento",
                "nivel": p.split("-")[0],
                "m2_interior": m2_c,
            })
            ctx.agregar("unidad_venta_componente", {
                "unidad_venta_id": uv_id,
                "unidad_id": uid("unidad", ctx.proyecto_id, p),
            })
        if len(partes) > 1:
            ctx.duda(hoja, fila, "unidad_fusionada",
                     f"{etiqueta}: m2 repartidos en partes iguales entre {len(partes)} unidades; "
                     "confirmar el desglose real con el cliente")

        canal_raw = norm(r["Tipo_de_Venta"])
        sin_vender = canal_raw == "sin vender"
        canal = perfil["catalogos"]["canal_venta"].get(texto(r["Tipo_de_Venta"]))

        if sin_vender:
            estatus = "disponible"
        elif bandera_si(r["Finiquitado"]):
            estatus = "finiquitada"
        elif bandera_si(r["Escriturado"]):
            estatus = "escriturada"
        else:
            estatus = "vendida"

        precio = dinero(r["Precio"], 6)
        if precio is None:
            # No se descarta la unidad: existe físicamente y su ausencia
            # rompería el conteo. Pero el precio faltante tiene que salir a la
            # superficie, porque alimenta el valor total del proyecto.
            ctx.duda(hoja, fila, "precio_faltante",
                     f"{etiqueta}: Precio={r.get('Precio')!r}")

        ctx.agregar("unidades_venta", {
            "id": uv_id,
            "organizacion_id": ctx.org_id,
            "proyecto_id": ctx.proyecto_id,
            "etiqueta": etiqueta,
            "cliente_id": ctx.tercero(r["Cliente"], hoja=hoja, fila=fila, es_cliente=True),
            "precio_lista": precio,
            "estatus": estatus,
            "canal": canal,
            "origen": "excel",
            "documento_id": ctx.documento_id,
            "fuente_ref": ref(hoja, fila),
        })


def cargar_egresos(df: pd.DataFrame, ctx: Contexto, perfil: dict) -> None:
    """BD_Egresos -> gastos, movimientos_capital, traspasos_internos.

    El ruteo por partida es lo que separa el gasto del movimiento de capital.
    """
    hoja = "BD_Egresos"
    formas = perfil["catalogos"]["forma_pago"]

    for i, r in df.iterrows():
        fila = int(i) + 2
        id_fuente = r["ID"]
        bk = f"egresos:{int(id_fuente)}"
        monto = dinero(r["Monto"])
        fecha = fecha_serial(r["Fecha"])
        if monto is None or fecha is None:
            ctx.duda(hoja, fila, "renglon_incompleto", f"monto={r['Monto']} fecha={r['Fecha']}")
            continue

        partida_n = norm(r["Partida"])
        destino = PARTIDAS_CAPITAL.get(partida_n)
        cuenta_id = ctx.cuenta(r["Pago_en"])
        if r["Pago_en"] is not None and pd.notna(r["Pago_en"]) and cuenta_id is None:
            ctx.duda(hoja, fila, "cuenta_no_reconocida", texto(r["Pago_en"]))

        comun = {
            "organizacion_id": ctx.org_id,
            "proyecto_id": ctx.proyecto_id,
            "monto": monto,
            "fecha": fecha,
            "cuenta_id": cuenta_id,
            "concepto": texto(r["Concepto"]),
            "nota": texto(r["Nota"]),
            "origen": "excel",
            "documento_id": ctx.documento_id,
            "perfil_id": ctx.perfil_id,
            "fuente_ref": ref(hoja, fila),
            "business_key": bk,
        }

        if destino is None:
            folio_partes = [
                f"FTE-{int(r['FTE'])}" if pd.notna(r["FTE"]) else None,
                f"PDA-{int(r['PDA'])}" if pd.notna(r["PDA"]) else None,
            ]
            ctx.agregar("gastos", {
                "id": uid("gasto", ctx.proyecto_id, bk),
                **comun,
                "partida_id": ctx.partida(r["Partida"]),
                "beneficiario_id": ctx.tercero(r["Beneficiario"], hoja=hoja, fila=fila, es_proveedor=True),
                "forma_pago": formas.get(texto(r["Tipo"])),
                "folio": "/".join(p for p in folio_partes if p) or None,
            })
            continue

        tabla, tipo = destino
        if tabla == "movimientos_capital":
            ctx.agregar("movimientos_capital", {
                "id": uid("mov_capital", ctx.proyecto_id, bk),
                **comun,
                "tipo": tipo,
                "tercero_id": ctx.tercero(r["Beneficiario"], hoja=hoja, fila=fila, es_socio=True),
            })
        else:
            ctx.agregar("traspasos_internos", {
                "id": uid("traspaso", ctx.proyecto_id, bk),
                **{k: v for k, v in comun.items() if k != "cuenta_id"},
                "cuenta_origen_id": cuenta_id,
                "cuenta_destino_id": None,
                "beneficiario_id": ctx.tercero(r["Beneficiario"], hoja=hoja, fila=fila),
            })


def cargar_ingresos(df: pd.DataFrame, ctx: Contexto, perfil: dict) -> None:
    """BD_Ingresos -> pagos_recibidos, prestamo_movimientos."""
    hoja = "BD_Ingresos"
    formas = perfil["catalogos"]["forma_pago"]
    conceptos = perfil["catalogos"]["concepto_cobro"]
    canales = perfil["catalogos"]["canal_venta"]
    sin_unidad = {"general", "averiguar"}

    for i, r in df.iterrows():
        fila = int(i) + 2
        bk = f"ingresos:{int(r['ID'])}"
        monto = dinero(r["Importe"])
        fecha = fecha_serial(r["Fecha_de_Pago"])
        if monto is None or fecha is None:
            ctx.duda(hoja, fila, "renglon_incompleto", f"importe={r['Importe']}")
            continue

        depto = norm(r["Departamento"])
        uv_id = None
        if depto in sin_unidad:
            ctx.duda(hoja, fila, "cobro_sin_unidad",
                     f"Departamento='{texto(r['Departamento'])}' por {monto}")
        else:
            uv_id = ctx.unidades_venta.get(depto)
            if uv_id is None:
                ctx.duda(hoja, fila, "unidad_no_encontrada", texto(r["Departamento"]))

        tipo_pago = texto(r["Tipo_de_Pago"])
        comun = {
            "organizacion_id": ctx.org_id,
            "proyecto_id": ctx.proyecto_id,
            "monto": monto,
            "origen": "excel",
            "documento_id": ctx.documento_id,
            "perfil_id": ctx.perfil_id,
            "fuente_ref": ref(hoja, fila),
            "business_key": bk,
        }

        if norm(tipo_pago) == "prestamo":
            ctx.agregar("prestamo_movimientos", {
                "id": uid("prestamo_mov", ctx.proyecto_id, bk),
                **comun,
                "prestamo_id": None,
                "tipo": "disposicion",
                "fecha": fecha,
                "cuenta_id": None,
                "concepto": texto(r["Cliente"]),
                "nota": "Capturado en la hoja de ingresos. No es venta.",
            })
            continue

        canal_raw = r["Tipo_de_Venta"]
        canal = None
        if pd.notna(canal_raw):
            if es_serial_de_fecha(canal_raw):
                ctx.duda(hoja, fila, "tipo_de_venta_contaminado",
                         f"valor {canal_raw} parece serial de fecha")
            else:
                canal = canales.get(texto(canal_raw))

        ctx.agregar("pagos_recibidos", {
            "id": uid("pago", ctx.proyecto_id, bk),
            **comun,
            "unidad_venta_id": uv_id,
            "cliente_id": ctx.tercero(r["Cliente"], hoja=hoja, fila=fila, es_cliente=True),
            "plan_pago_id": None,
            "concepto": conceptos.get(tipo_pago, "otro"),
            "fecha_recibido": fecha,
            "forma_pago": formas.get(texto(r["Tipo_de_Ingreso"])),
            "cuenta_id": None,
            "canal": canal,
            "cancelado": False,
        })


def cargar_inversionistas(df: pd.DataFrame, ctx: Contexto) -> None:
    for i, r in df.iterrows():
        fila = int(i) + 2
        nombre = texto(r["Inversionista"])
        if not nombre:
            ctx.duda("BD_Inversionistas", fila, "renglon_sin_nombre",
                     f"Capital_Comprometido={r.get('Capital_Comprometido')}")
            continue
        tid = ctx.tercero(nombre, hoja="BD_Inversionistas", fila=fila, es_socio=True)
        ctx.agregar("inversionistas", {
            "id": uid("inversionista", ctx.proyecto_id, nombre),
            "organizacion_id": ctx.org_id,
            "proyecto_id": ctx.proyecto_id,
            "tercero_id": tid,
            "capital_comprometido": dinero(r["Capital_Comprometido"]),
            "participacion_pct": porcentaje(r["Participacion_Pct"]),
            "hurdle_anual_pct": porcentaje(r["Hurdle_Anual_Pct"]),
            "fecha_compromiso": fecha_serial(r["Fecha_Aportacion"]),
        })


def cargar_comisiones(df: pd.DataFrame, ctx: Contexto) -> None:
    """Origen 'reconstruido': el archivo declara que broker y 3% son supuestos."""
    for i, r in df.iterrows():
        etiqueta = texto(r["Departamento"])
        if not etiqueta:
            ctx.duda("BD_Comisiones", int(i) + 2, "renglon_sin_etiqueta",
                     f"Monto_Comision={r.get('Monto_Comision')}")
            continue
        uv_id = ctx.unidades_venta.get(norm(etiqueta))
        if uv_id is None:
            ctx.duda("BD_Comisiones", int(i) + 2, "unidad_no_encontrada", etiqueta)
            continue
        # Incluye el renglón: si una unidad llegara a tener dos comisiones
        # (corrección, o comisión partida entre brokers), una llave basada
        # solo en la etiqueta generaría el mismo id primario para ambas.
        bk = f"comision:{int(i) + 2}:{norm(etiqueta)}"
        ctx.agregar("comisiones", {
            "id": uid("comision", ctx.proyecto_id, bk),
            "organizacion_id": ctx.org_id,
            "proyecto_id": ctx.proyecto_id,
            "unidad_venta_id": uv_id,
            "broker_id": ctx.tercero(r["Broker"], hoja="BD_Comisiones", fila=int(i) + 2, es_broker=True),
            "base_calculo": dinero(r["Precio_de_Venta"], 6),
            "porcentaje": porcentaje(r["Pct_Comision"]),
            "monto": dinero(r["Monto_Comision"]),
            "pagada": bandera_si(r["Pagada"]),
            "origen": "reconstruido",
            "documento_id": ctx.documento_id,
            "fuente_ref": ref("BD_Comisiones", int(i) + 2),
            "business_key": bk,
            "nota": "El archivo fuente declara broker y porcentaje como supuestos.",
        })


# -----------------------------------------------------------------------------
# Orquestación
# -----------------------------------------------------------------------------

ORDEN_CARGA = [
    "organizaciones", "proyectos", "documentos", "perfiles_mapeo",
    "terceros", "cuentas", "cuenta_alias", "partidas",
    "unidades", "unidades_venta", "unidad_venta_componente",
    "gastos", "pagos_recibidos", "movimientos_capital", "traspasos_internos",
    "prestamo_movimientos", "inversionistas", "comisiones",
]

# Las tablas de trazabilidad viven en el esquema `ingesta`, no en `canonico`.
ESQUEMA_DE = {"documentos": "ingesta", "perfiles_mapeo": "ingesta"}


def escribir_csv(ctx: Contexto, destino: Path) -> dict[str, int]:
    destino.mkdir(parents=True, exist_ok=True)
    conteos = {}
    for tabla in ORDEN_CARGA:
        filas = ctx.tablas.get(tabla, [])
        if not filas:
            continue
        campos = list({k for f in filas for k in f})
        orden = [c for c in filas[0]] + [c for c in campos if c not in filas[0]]
        ruta = destino / f"{tabla}.csv"
        with ruta.open("w", newline="", encoding="utf-8") as fh:
            w = csv.DictWriter(fh, fieldnames=orden, extrasaction="ignore")
            w.writeheader()
            for f in filas:
                w.writerow({k: ("" if v is None else v) for k, v in f.items()})
        conteos[tabla] = len(filas)
    return conteos


def escribir_carga_sql(conteos: dict[str, int], destino: Path) -> None:
    """Emite el script de COPY, respetando el orden de dependencias de las FK.

    Se genera en vez de escribirse a mano porque las columnas de cada CSV salen
    del perfil de mapeo: si el perfil cambia, el script de carga se mantiene solo.
    """
    lineas = [
        "-- Carga de la migración histórica. Generado por ingesta/etl_consolidado.py.",
        "-- Correr con service_role o superusuario: la carga inicial evita RLS por diseño.",
        "-- Las tablas se cargan en orden de dependencia; el bloque va en una transacción.",
        "begin;",
        "",
    ]
    for tabla in ORDEN_CARGA:
        if tabla not in conteos:
            continue
        with (destino / f"{tabla}.csv").open(encoding="utf-8") as fh:
            cols = next(csv.reader(fh))
        cols_sql = ", ".join(f'"{c}"' for c in cols)
        esquema = ESQUEMA_DE.get(tabla, "canonico")
        lineas.append(
            f"\\copy {esquema}.{tabla} ({cols_sql}) "
            f"from '{tabla}.csv' with (format csv, header true, null '')"
        )
    lineas += ["", "commit;", ""]
    (destino / "carga.sql").write_text("\n".join(lineas), encoding="utf-8")


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--archivo", required=True)
    ap.add_argument("--proyecto", default="ahuehuetes")
    ap.add_argument("--org", default="riberalta")
    ap.add_argument("--salida", default=str(SALIDA))
    args = ap.parse_args()

    perfil = json.loads(PERFIL.read_text(encoding="utf-8"))
    ruta = Path(args.archivo).expanduser()
    xl = pd.ExcelFile(ruta)

    # Validar en la frontera, antes de tocar un solo renglón.
    verificar_layout(xl, perfil)
    for hoja in ("BD_Egresos", "BD_Ingresos"):
        verificar_id_unico(xl.parse(hoja), hoja)

    org_id = uid("org", args.org)
    proyecto_id = uid("proyecto", org_id, args.proyecto)
    documento_id = uid("documento", org_id, ruta.name)
    perfil_id = uid("perfil", org_id, perfil["nombre"], str(perfil["version"]))

    ctx = Contexto(org_id, proyecto_id, documento_id, perfil_id)
    ctx.registrar_cuentas(perfil["alias_cuentas"])

    ctx.agregar("organizaciones", {
        "id": org_id, "nombre": "Riberalta", "slug": args.org,
    })
    ctx.agregar("proyectos", {
        "id": proyecto_id, "organizacion_id": org_id,
        "nombre": args.proyecto.title(), "slug": args.proyecto,
        "tipo": "residencial", "fase": "comercializacion", "moneda": "MXN",
    })
    # El documento y el perfil se registran como filas propias: son el ancla de
    # la trazabilidad. Sin ellos, la columna documento_id de cada hecho apunta a
    # la nada y la pregunta "de dónde salió este número" no tiene respuesta.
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

    # El orden importa: unidades primero, porque ingresos y comisiones las
    # referencian por etiqueta.
    cargar_unidades(xl.parse("BD_Unidades"), ctx, perfil)
    cargar_egresos(xl.parse("BD_Egresos"), ctx, perfil)
    cargar_ingresos(xl.parse("BD_Ingresos"), ctx, perfil)
    cargar_inversionistas(xl.parse("BD_Inversionistas"), ctx)
    cargar_comisiones(xl.parse("BD_Comisiones"), ctx)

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

    (destino / "dudas.json").write_text(
        json.dumps(ctx.dudas, ensure_ascii=False, indent=2, default=str),
        encoding="utf-8",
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
    print(f"  suma de gastos operativos:        {total_gastos:,.2f}")


if __name__ == "__main__":
    try:
        main()
    except EntradaInvalida as e:
        # Falla ruidosa y legible: es preferible no importar a importar mal.
        raise SystemExit(f"\nEl archivo no se puede procesar.\n\n{e}\n")
