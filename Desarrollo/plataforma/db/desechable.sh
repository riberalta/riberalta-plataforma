#!/usr/bin/env bash
# Levanta la base desechable con el esquema, la carga histórica y el montaje de
# aislamiento. Task 019, Fase 2.
#
#   ./db/desechable.sh              # levanta y deja lista
#   ./db/desechable.sh --tirar      # la borra
#
# Existe porque el ciclo "levantar, aplicar, cargar, montar" son cuatro comandos
# con rutas y banderas que hay que recordar, y la prueba de aislamiento del task
# 019 hay que poder correrla sin pensar. Una prueba con fricción es una prueba
# que no se corre.
#
# 🛑 Contenedor DESECHABLE. Si `salida/carga.sql` existe (una carga real,
# exportada de producción) trae PII de compradores e inversionistas; si no
# existe, se usa la carga sintética de las pruebas, y el montaje de aislamiento
# agrega cuatro usuarios y un comprador ficticio. Tíralo al terminar:
# `./db/desechable.sh --tirar`.
#
# Por eso el puerto se publica en `127.0.0.1` y no en todas las interfaces, que
# es lo que hace `-p PUERTO:5432` por omisión: con la contraseña `desechable`
# escrita en este archivo, un `-p` sin dirección deja la PII de los compradores
# del cliente accesible a cualquiera en la red del café.
#
# La imagen es pgvector/pgvector:pg15 y NO postgres:15 — la 001 crea la
# extensión `vector`. Postgres 15 es el mínimo duro: las vistas usan
# security_invoker.
set -euo pipefail

AQUI="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
NOMBRE="riberalta-desechable"
PUERTO=55432
URL="postgres://postgres:desechable@localhost:${PUERTO}/riberalta"

export PATH="/opt/homebrew/opt/libpq/bin:$PATH"

if [[ "${1:-}" == "--tirar" ]]; then
  docker rm -f "$NOMBRE" >/dev/null 2>&1 || true
  echo "Contenedor $NOMBRE eliminado."
  exit 0
fi

echo "Levantando $NOMBRE en el puerto $PUERTO..."
docker rm -f "$NOMBRE" >/dev/null 2>&1 || true
docker run -d --name "$NOMBRE" \
  -e POSTGRES_PASSWORD=desechable \
  -e POSTGRES_DB=riberalta \
  -p "127.0.0.1:${PUERTO}:5432" \
  pgvector/pgvector:pg15 >/dev/null

# El contenedor responde antes de que Postgres acepte conexiones, y `pg_isready`
# por sí solo NO alcanza: durante la inicialización la imagen levanta un servidor
# **temporal** en el socket de Unix para correr sus scripts, y lo tumba después.
# `pg_isready` dice "listo" ahí, el script arranca a aplicar, y el reinicio le
# cierra la conexión a media migración con
# "server closed the connection unexpectedly" — que parece un SQL roto y es una
# carrera de arranque. Ocurrió el 11-ago-2026.
#
# Se espera por lo que de verdad hace falta: una conexión **desde el host, por
# TCP**, que es la que van a usar `aplicar.sh` y las pruebas. Eso descarta de
# paso que el puerto todavía no esté publicado.
listo=0
for _ in $(seq 1 60); do
  if psql "$URL" -tAc 'select 1' >/dev/null 2>&1; then
    listo=1
    break
  fi
  sleep 1
done

if [[ "$listo" -eq 0 ]]; then
  echo "  ✗ Postgres no aceptó conexiones en 60 s. docker logs $NOMBRE" >&2
  exit 1
fi

# Sin una carga real en `salida/` (que nunca se versiona), se usa la carga
# sintética congelada de las pruebas, la misma que usa el CI: datos inventados,
# sin PII. Así cualquiera levanta la desechable con solo clonar el repo.
SALIDA="$AQUI/../salida"
if [[ ! -f "$SALIDA/carga.sql" ]]; then
  echo "No hay salida/carga.sql: uso la carga sintética de db/pruebas/fixtures (la del CI)."
  mkdir -p "$SALIDA"
  cp "$AQUI/pruebas/fixtures/carga_sintetica/"*.csv "$SALIDA/"
  cp "$AQUI/pruebas/fixtures/carga_sintetica/carga_sintetica.sql" "$SALIDA/carga.sql"
fi

"$AQUI/aplicar.sh" --url "$URL" --con-shim --cargar

# `prueba_rls.sql` se retiró en la Fase 5 del task 019. Verificaba las 114
# políticas de RLS con `set role authenticated`; la migración 017 le quitó los
# privilegios a ese rol y la 018 borró las políticas, así que sus aserciones
# dejaron de medir nada.
#
# Su montaje —que es lo que sigue valiendo— vive ahora en
# `pruebas/montaje_aislamiento.sql`, y quien mide aislamiento es
# `npm run pruebas:alcance`. Este sí corre con ON_ERROR_STOP: es puro montaje y
# cualquier fallo lo invalida.
echo "Aplicando el montaje de aislamiento..."
psql "$URL" -v ON_ERROR_STOP=1 -q -f "$AQUI/pruebas/montaje_aislamiento.sql"

# El montaje se verifica contando, no confiando en el código de salida. Es la
# lección que documentaba el propio prueba_rls.sql: cuando sus INSERT
# empezaron a fallar sin abortar, reportaba verde midiendo otra cosa, porque los
# conteos en cero se cumplían por vacío.
montaje="$(psql "$URL" -tA -c "
  select (select count(*) from auth.users) || '/' ||
         (select count(*) from canonico.organizaciones) || '/' ||
         (select count(*) from canonico.proyectos)")"

if [[ "$montaje" != "4/2/2" ]]; then
  echo "  ✗ El montaje quedó incompleto: usuarios/organizaciones/proyectos = $montaje (se esperaba 4/2/2)" >&2
  exit 1
fi
echo "  ✓ montaje verificado: 4 usuarios, 2 organizaciones, 2 proyectos"

cat <<FIN

Lista. Ahora, desde la raíz del repo:

  npm run pruebas:alcance

Y al terminar:

  Desarrollo/plataforma/db/desechable.sh --tirar

FIN
