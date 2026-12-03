"""Normalización de valores y llaves determinísticas.

Espeja las funciones `canonico.norm` y `canonico.fecha_de_serial_excel` del
esquema SQL. Los identificadores se derivan por uuid5 de una llave de negocio,
no aleatorios: correr el ETL dos veces sobre el mismo archivo produce los mismos
UUID, así que recargar es idempotente en vez de duplicar.
"""

from __future__ import annotations

import datetime as dt
import re
import unicodedata
import uuid
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP

# Namespace propio del proyecto. Fijo: cambiarlo invalida todas las llaves.
NAMESPACE = uuid.UUID("6f1c8f52-4a9e-5d3b-9c47-2e5b1a0d7f83")

EPOCA_EXCEL = dt.date(1899, 12, 30)

_ESPACIOS = re.compile(r"\s+")

# Centinelas de vacío. El consolidado usa el cero literal para "sin cliente" en
# las unidades no vendidas, y pandas convierte las celdas en blanco a NaN. Ambos
# deben leerse como ausencia de dato, no como un nombre.
_VACIOS = {"nan", "none", "null", "nat", "0", "-", "n/a", "na"}


def norm(texto) -> str | None:
    """Minúsculas, sin acentos, espacios colapsados. Igual que canonico.norm."""
    if texto is None:
        return None
    s = str(texto).strip()
    if not s:
        return None
    s = unicodedata.normalize("NFKD", s)
    s = "".join(c for c in s if not unicodedata.combining(c))
    s = _ESPACIOS.sub(" ", s.lower()).strip()
    if not s or s in _VACIOS:
        return None
    return s


def uid(*partes) -> str:
    """UUID determinístico a partir de una llave de negocio."""
    llave = "|".join(norm(p) or "" for p in partes)
    return str(uuid.uuid5(NAMESPACE, llave))


def fecha_serial(valor) -> dt.date | None:
    """Serial de Excel a date. Acepta también fechas ya parseadas."""
    if valor is None:
        return None
    if isinstance(valor, dt.datetime):
        return valor.date()
    if isinstance(valor, dt.date):
        return valor
    try:
        n = int(float(valor))
    except (TypeError, ValueError):
        return None
    if n <= 0:
        return None
    return EPOCA_EXCEL + dt.timedelta(days=n)


def fecha_texto_iso(valor) -> dt.date | None:
    """Fecha en texto 'AAAA-MM-DD', como la guarda el Modelo Financiero AI.

    A diferencia de `fecha_serial`, aquí la celda no es un serial de Excel: es
    texto. Acepta también un date/datetime ya parseado, por si un archivo real
    del cliente sí formatea la celda como fecha nativa en vez de texto.
    """
    if valor is None:
        return None
    if isinstance(valor, dt.datetime):
        return valor.date()
    if isinstance(valor, dt.date):
        return valor
    s = str(valor).strip()
    if not s:
        return None
    try:
        return dt.date.fromisoformat(s[:10])
    except ValueError:
        return None


def es_serial_de_fecha(valor) -> bool:
    """Detecta un serial de fecha donde se esperaba texto.

    La columna Tipo_de_Venta del consolidado trae ocho renglones así. Se usa
    para descartarlos en vez de importarlos como categoría inventada.
    """
    try:
        n = float(valor)
    except (TypeError, ValueError):
        return False
    return 40000 <= n <= 60000


def dinero(valor: object, decimales: int = 2) -> Decimal | None:
    """Monto a Decimal con redondeo half-up. None si no es un número finito.

    El rechazo de no finitos no es defensa teórica: pandas convierte una celda
    en blanco de una columna numérica a `float('nan')`, y `Decimal("nan")` se
    construye sin lanzar excepción. Sin este filtro, un monto vacío se cuela
    como `Decimal('NaN')`, pasa el chequeo `if monto is None` de quien llama,
    contamina la suma entera (cualquier operación con NaN da NaN) y hace tronar
    la compuerta de validación sin decir qué renglón lo causó.

    Se construye desde `str(valor)` a propósito: convertir un float
    directamente a Decimal arrastra el ruido binario de la representación.
    """
    if valor is None or valor == "":
        return None
    try:
        d = Decimal(str(valor))
    except (InvalidOperation, ValueError, TypeError):
        return None
    if not d.is_finite():          # NaN e infinitos
        return None
    cuantia = Decimal(1).scaleb(-decimales)
    return d.quantize(cuantia, rounding=ROUND_HALF_UP)


def porcentaje(valor: object) -> Decimal | None:
    """Igual que `dinero` pero con la precisión de una tasa.

    Existe para que participaciones, hurdles y comisiones no entren como float:
    en cuanto alguien multiplique una base por uno de estos valores, el ruido de
    punto flotante entra al cálculo de dinero por la puerta de atrás.
    """
    return dinero(valor, decimales=6)


def es_centinela_vacio(valor: object) -> bool:
    """¿El valor es una forma reconocida de decir "aquí no hay dato"?

    Sirve para distinguir una ausencia intencional (el cero literal que el
    consolidado usa para "sin cliente") de un valor que se anuló por accidente
    al normalizar. Lo primero es normal; lo segundo merece revisión humana.
    """
    if valor is None:
        return True
    s = str(valor).strip().lower()
    return not s or s in _VACIOS


def texto(valor: object) -> str | None:
    """Texto limpio, preservando mayúsculas y acentos originales.

    Usa el mismo criterio de vacío que `norm`: si las dos funciones discrepan
    sobre qué cuenta como dato, se cuelan registros con llave pero sin nombre.
    """
    if norm(valor) is None:
        return None
    return _ESPACIOS.sub(" ", str(valor).strip())


def bandera_si(valor) -> bool:
    """La convención del capturista: 'Sí' marcado, vacío para no."""
    n = norm(valor)
    return n in {"si", "s", "x", "true", "1", "yes"}


# -----------------------------------------------------------------------------
# Unidades fusionadas
# -----------------------------------------------------------------------------
# 'PB-03 y PB-04' -> ['PB-03', 'PB-04'];  'PH-03 y PH-04' -> ['PH-03', 'PH-04']
_FUSION = re.compile(
    r"^(?P<pre1>[A-Za-z0-9]+)-(?P<num1>\d+)\s+y\s+(?:(?P<pre2>[A-Za-z0-9]+)-)?(?P<num2>\d+)$"
)


def componentes_unidad(etiqueta: str) -> list[str]:
    """Descompone una etiqueta de venta en sus unidades físicas."""
    e = (etiqueta or "").strip()
    m = _FUSION.match(e)
    if not m:
        return [e]
    pre1 = m.group("pre1")
    pre2 = m.group("pre2") or pre1
    return [f"{pre1}-{m.group('num1')}", f"{pre2}-{m.group('num2')}"]
