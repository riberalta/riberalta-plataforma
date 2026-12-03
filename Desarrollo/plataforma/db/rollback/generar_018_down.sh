#!/usr/bin/env bash
# Genera `018_drop_rls_down.sql` desde el catálogo de una base que TODAVÍA tiene
# las políticas puestas.
#
#   ./db/rollback/generar_018_down.sh --url <url>
#
# -----------------------------------------------------------------------------
# Por qué el rollback se genera y no se escribe
# -----------------------------------------------------------------------------
# La 018 baja 114 políticas que producen `008_rls.sql` (385 líneas) y la parte de
# políticas de la `011` (508). Un rollback escrito a mano sería copiarlas, y
# copiarlas tiene dos problemas:
#
#   1. **Deriva.** El día que alguien toque una política en una migración nueva
#      —como ya pasó con la `011` y con la `016`—, la copia se queda vieja y el
#      rollback restituye un estado que no es el que había. Es la peor clase de
#      rollback: el que parece que funcionó.
#
#   2. **No se puede revisar.** Nadie compara 900 líneas de SQL contra otras 900
#      en una revisión de código.
#
# Generarlo desde `pg_policies` lo vuelve un **espejo exacto de lo que existe**,
# y el archivo resultante se commitea para que esté versionado y sea legible.
#
# 🛑 Se corre ANTES de aplicar la 018. Después ya no hay de dónde leer.
set -euo pipefail

AQUI="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SALIDA="$AQUI/018_drop_rls_down.sql"
URL=""

export PATH="/opt/homebrew/opt/libpq/bin:$PATH"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --url) URL="$2"; shift 2 ;;
    *) echo "opción desconocida: $1" >&2; exit 2 ;;
  esac
done

if [[ -z "$URL" ]]; then
  URL="$(grep '^SUPABASE_DB_URL=' "$HOME/.config/riberalta/.env.produccion" | cut -d= -f2-)"
  echo "Sin --url: se lee de producción (solo lectura del catálogo)."
fi

politicas="$(psql "$URL" -tA -c "select count(*) from pg_policies where schemaname in ('canonico','ingesta')")"

if [[ "$politicas" -eq 0 ]]; then
  echo "  ✗ Esa base no tiene políticas. O la 018 ya se aplicó, o es la base" >&2
  echo "    equivocada. No se genera un rollback vacío." >&2
  exit 1
fi

echo "Generando el reverso de $politicas políticas..."

{
cat <<'ENCABEZADO'
-- =============================================================================
-- Rollback de 018 · Devuelve RLS a como estaba antes del task 019
-- =============================================================================
-- 🚨 **ARCHIVO GENERADO.** Lo produce `rollback/generar_018_down.sh` leyendo
-- `pg_policies` de una base que todavía tenía las políticas puestas. No lo
-- edites a mano: si hace falta cambiarlo, se regenera.
--
-- Es un **espejo exacto** de lo que existía, no una copia de `008_rls.sql` y de
-- la `011`. La diferencia importa: una copia se queda vieja en cuanto alguien
-- toca una política en una migración nueva —como ya pasó con la `011` y con la
-- `016`— y entonces restituye un estado que no es el que había. Esa es la peor
-- clase de rollback: el que parece que funcionó.
--
-- -----------------------------------------------------------------------------
-- ⚠️ Necesario pero NO suficiente
-- -----------------------------------------------------------------------------
-- Volver a poner las políticas **no devuelve la aplicación a usar RLS**. Desde
-- el task 019 la app conecta con el rol `postgres`, que tiene `rolbypassrls`, y
-- estas políticas no la tocan. Correr esto sirve para:
--
--   · volver a exponer los datos por PostgREST (junto con revertir la 017), o
--   · restituir la defensa en profundidad si algún día se decide que la
--     frontera de TypeScript no basta.
--
-- Para lo primero hace falta ADEMÁS revertir la 017 y volver el código a antes
-- de la Fase 3 del task 019.
--
-- No pierde datos: son políticas, no filas.
-- =============================================================================

ENCABEZADO

echo "-- Generado el $(date +%F) desde una base con $politicas políticas."
echo

echo "-- -----------------------------------------------------------------------------"
echo "-- 1. Volver a activar RLS en las tablas que lo tenían"
echo "-- -----------------------------------------------------------------------------"
psql "$URL" -tA -F' ' -c "
  select format('alter table %I.%I enable row level security;', n.nspname, c.relname)
      || case when c.relforcerowsecurity
              then format(E'\nalter table %I.%I force row level security;', n.nspname, c.relname)
              else '' end
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname in ('canonico','ingesta') and c.relkind = 'r' and c.relrowsecurity
   order by n.nspname, c.relname;"

echo
echo "-- -----------------------------------------------------------------------------"
echo "-- 2. Las políticas, tal como estaban"
echo "-- -----------------------------------------------------------------------------"
# `pg_policies` ya entrega el USING y el WITH CHECK normalizados por el
# planificador, que es más fiable que releer el texto original: refleja lo que
# la base realmente aplica, no lo que alguien escribió.
psql "$URL" -tA -c "
  select format(
           'create policy %I on %I.%I as %s for %s to %s%s%s;',
           policyname, schemaname, tablename,
           case when permissive = 'PERMISSIVE' then 'permissive' else 'restrictive' end,
           lower(cmd),
           array_to_string(roles, ', '),
           coalesce(E'\n  using (' || qual || ')', ''),
           coalesce(E'\n  with check (' || with_check || ')', '')
         )
    from pg_policies
   where schemaname in ('canonico','ingesta')
   order by schemaname, tablename, policyname;"
} > "$SALIDA"

echo "  ✓ escrito: $SALIDA"
echo "  ✓ $(grep -c '^create policy' "$SALIDA") políticas y $(grep -c 'enable row level' "$SALIDA") tablas"
