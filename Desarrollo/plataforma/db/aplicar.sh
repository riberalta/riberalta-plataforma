#!/usr/bin/env bash
# Aplica el esquema completo y, opcionalmente, la carga histórica y las pruebas.
#
#   ./db/aplicar.sh --url postgres://...              # contra cualquier instancia
#   ./db/aplicar.sh --url ... --con-shim              # SOLO bases de prueba desechables
#
# El shim de auth es opt-in a propósito. `000_shim_auth_pruebas.sql` hace
# `create or replace function auth.uid()`: aplicarlo por error contra un Supabase
# real sobrescribe la función de la que depende el RLS de TODAS las aplicaciones
# de esa instancia, no solo de esta. Un flag olvidado no puede tener ese alcance,
# así que el default es no aplicarlo.
#
# Requiere Postgres 15 o superior: las vistas usan security_invoker, que no
# existe antes de 15. En 14 el esquema aplica pero las vistas se saltarían RLS,
# que es justo lo que no se quiere.
set -euo pipefail

AQUI="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
RAIZ="$(dirname "$AQUI")"
URL=""
SHIM=0        # opt-in: ver la nota del encabezado
CARGAR=0
PROBAR=0

while [[ $# -gt 0 ]]; do
  case "$1" in
    --url)       URL="$2"; shift 2 ;;
    --con-shim)  SHIM=1; shift ;;
    --sin-shim)  SHIM=0; shift ;;   # se acepta por compatibilidad; ya es el default
    --cargar)    CARGAR=1; shift ;;
    --probar)    PROBAR=1; shift ;;
    *) echo "opción desconocida: $1" >&2; exit 2 ;;
  esac
done

if [[ -z "$URL" ]]; then
  echo "Falta --url. Ejemplo: --url 'postgres://postgres:pass@localhost:5432/riberalta'" >&2
  exit 2
fi

psql_() { psql "$URL" -v ON_ERROR_STOP=1 -q "$@"; }

echo "Aplicando esquema..."
for f in "$AQUI"/0*.sql; do
  base="$(basename "$f")"
  if [[ "$base" == 000_* && "$SHIM" -eq 0 ]]; then
    echo "  omitido  $base (auth ya existe en el destino)"
    continue
  fi
  echo "  $base"
  psql_ -f "$f"
done

if [[ "$CARGAR" -eq 1 ]]; then
  echo "Cargando la migración histórica..."
  if [[ ! -f "$RAIZ/salida/carga.sql" ]]; then
    echo "  No hay salida/carga.sql. Corre primero ingesta/etl_consolidado.py" >&2
    exit 1
  fi
  ( cd "$RAIZ/salida" && psql "$URL" -v ON_ERROR_STOP=1 -q -f carga.sql )
fi

if [[ "$PROBAR" -eq 1 ]]; then
  # 🛑 `--probar` ESCRIBE, y lo que escribe es PII de montaje.
  #
  # `montaje_aislamiento.sql` da de alta cuatro usuarios en `auth.users`, una
  # segunda organización, un comprador y un proveedor ficticios con RFC, un
  # gasto y una unidad de venta. Contra producción eso no es una prueba: es
  # basura indistinguible de datos del cliente, dentro de la base que sostiene
  # la validación contractual.
  #
  # La guarda es la misma que la de `lib/pruebas-alcance.ts`, y está aquí por la
  # misma razón: el flag es una letra de diferencia y el daño no se deshace solo.
  if [[ "$URL" =~ supabase\.(co|com|net)|pooler\.supabase ]]; then
    echo "  🛑 --probar escribe usuarios y PII de montaje, y --url apunta a una" >&2
    echo "     instancia gestionada de Supabase. Usa db/desechable.sh." >&2
    exit 1
  fi

  echo "Verificación:"
  psql_ -f "$AQUI/pruebas/consultas_verificacion.sql"

  # ⚠️ Es un MONTAJE, no una verificación, y la etiqueta anterior decía lo
  # contrario.
  #
  # Hasta el 10-ago aquí corría `prueba_rls.sql`, que imprimía conteos con el
  # valor esperado en el nombre de la columna (`gastos_ajenos_espera_0`) para
  # que un humano los leyera. Al reemplazarlo por el fixture, el paso quedó
  # etiquetado "Aislamiento por rol:" y **con `-q` no imprime ni una línea**:
  # cero salida, "Listo." y la impresión de que algo se comprobó.
  #
  # Quien verifica el aislamiento es `npm run pruebas:alcance`, que sí falla
  # sola. Esto solo deja la base lista para que aquella corra.
  echo "Montaje de aislamiento (solo fixtures; quien verifica es 'npm run pruebas:alcance'):"
  psql_ -f "$AQUI/pruebas/montaje_aislamiento.sql"
  echo "  listo — ahora corre: npm run pruebas:alcance"
fi

echo "Listo."
