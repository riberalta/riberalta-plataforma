#!/usr/bin/env bash
# Crea los buckets del proyecto. Task 017 (expedientes) y task 009 (ingesta).
#
#   ./db/storage/crear_bucket.sh                          # expedientes, por omisión
#   ./db/storage/crear_bucket.sh --bucket ingesta
#   ./db/storage/crear_bucket.sh --bucket ingesta --url <url> --llave <service-role-key>
#
# Sin `--url`/`--llave` lee `~/.config/riberalta/.env.produccion`.
#
# Los dos buckets viven en el mismo script y no en dos, por la misma razón por la
# que el expediente y la ingesta comparten `ingesta.documentos`: **una sola
# historia de Storage, no dos.** Lo que cambia entre ellos es el tamaño y la
# lista blanca de tipos; todo lo demás —privado, sin políticas, verificado por
# estado y no por código de salida— es idéntico y no debería poder divergir.
#
# ⚠️ **Un bucket no es una migración, y eso es una grieta.** El esquema de este
# proyecto está versionado en archivos numerados que se pueden aplicar desde cero;
# la configuración de Storage vive en la instancia y se crea por API. Este script
# existe para cerrar esa grieta lo más posible: es **idempotente** —correrlo dos
# veces no rompe nada— y deja la configuración en el repo, en texto revisable.
#
# Lo que NO puede hacer es formar parte de `aplicar.sh`: una base desechable en
# Docker no tiene Storage. Por eso va aparte y se corre a mano.
#
# -----------------------------------------------------------------------------
# 🚨 Privado y SIN políticas
# -----------------------------------------------------------------------------
# `public: false` y ni una sola política sobre `storage.objects`.
#
# No es exceso de celo: desde el task 019 la frontera de autorización vive en
# `lib/db/alcance.ts`. Una política de Storage la pondría en dos lugares otra
# vez —justo lo que la migración 017 acaba de deshacer— y peor, en un camino que
# **no deja rastro en ninguna de nuestras pruebas**, porque un archivo servido
# por URL directa nunca pasa por nuestro servidor.
#
# El acceso se resuelve con URLs firmadas de vida corta que emite el servidor
# después de comprobar el `Alcance`. Igual que hacen hoy las dos rutas de
# exportación a CSV: se comprueba primero, se entrega después.
set -euo pipefail

BUCKET="expedientes"
URL=""
LLAVE=""
while [[ $# -gt 0 ]]; do
  case "$1" in
    --bucket) BUCKET="$2"; shift 2 ;;
    --url)    URL="$2"; shift 2 ;;
    --llave)  LLAVE="$2"; shift 2 ;;
    *) echo "opción desconocida: $1" >&2; exit 2 ;;
  esac
done

# El tope de tamaño es la primera línea de defensa contra que alguien suba un
# video de 2 GB: lo aplica Storage y no depende de que la aplicación se acuerde
# de validarlo. La segunda línea vive en la Server Action.
#
# La lista blanca de tipos es la otra mitad: sin ella, "sube un archivo" es
# "ejecuta lo que quieras en el navegador de quien lo abra". Importa aunque el
# bucket sea privado, porque una URL firmada se abre en un navegador y un
# `text/html` servido desde ahí corre.
case "$BUCKET" in
  expedientes)
    # 50 MB. Un plano en PDF ronda los 5-15 MB y un render de calidad, 2-8 MB.
    TAMANIO_MAX=52428800
    # `application/pdf` para planos, contratos y escrituras; las tres de imagen
    # para renders y fotos de avance.
    #
    # Task 062 (28-oct-2026): + Word (.docx), Excel (.xlsx/.xls), CSV y texto,
    # para la carga libre de documentos. El MIME no lo decide el navegador:
    # `lib/documentos-libres/formatos.ts` lo fija por extensión y la subida
    # firmada lo usa tal cual. Ninguno se sirve en línea (`esArchivoServibleEnLinea`
    # solo abre PDF e imagen); `text/html` y `octet-stream` siguen fuera.
    MIME='["application/pdf","image/jpeg","image/png","image/webp","application/vnd.openxmlformats-officedocument.wordprocessingml.document","application/vnd.openxmlformats-officedocument.spreadsheetml.sheet","application/vnd.ms-excel","text/csv","text/plain"]'
    ;;
  ingesta)
    # 25 MB, el `INGESTA_MAX_MB` del task 009 §15. El consolidado de Ahuehuetes
    # pesa 92 KB; el margen es para libros con imágenes pegadas, que los hay.
    TAMANIO_MAX=26214400
    # Los CUATRO formatos que acepta la zona de carga —`.xlsx`, `.xlsb`, `.xls`
    # y `.csv`— más los MIME que los navegadores mandan de verdad para un CSV.
    #
    # 🚨 `.xlsb` se agregó el 12-ago-2026, **después** de crear el bucket: se
    # había quedado fuera de esta lista aunque `lib/ingesta/libro.ts` sí lo
    # abre. Habría sido una subida rechazada por Storage con la aplicación
    # diciendo que el formato es válido — la peor combinación, porque el error
    # aparece en el último paso y no dice por qué.
    #
    # ⚠️ **Aquí es donde va a fallar una subida legítima**, y conviene saberlo
    # antes que descubrirlo: el navegador decide el MIME, no nosotros, y para un
    # `.csv` manda `text/csv`, `application/vnd.ms-excel` o `text/plain` según
    # el sistema. Si Storage rechaza un archivo que la Server Action ya aceptó,
    # el tipo que mandó el navegador es lo primero que hay que mirar.
    #
    # `application/octet-stream` queda FUERA a propósito, aunque algunos
    # navegadores lo manden: aceptarlo es aceptar cualquier cosa, y con eso la
    # lista blanca deja de ser una lista blanca.
    MIME='["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet","application/vnd.ms-excel.sheet.binary.macroEnabled.12","application/vnd.ms-excel","text/csv","text/plain"]'
    ;;
  *)
    echo "Bucket desconocido: '$BUCKET'. Los que existen: expedientes, ingesta." >&2
    echo "Un bucket nuevo se agrega aquí, con su tamaño y su lista blanca." >&2
    exit 2
    ;;
esac

if [[ -z "$URL" || -z "$LLAVE" ]]; then
  ENV_PROD="$HOME/.config/riberalta/.env.produccion"
  if [[ ! -f "$ENV_PROD" ]]; then
    echo "Falta --url y --llave, y no encontré $ENV_PROD" >&2
    exit 2
  fi
  URL="${URL:-$(grep '^NEXT_PUBLIC_SUPABASE_URL=' "$ENV_PROD" | cut -d= -f2-)}"
  LLAVE="${LLAVE:-$(grep '^SUPABASE_SERVICE_ROLE_KEY=' "$ENV_PROD" | cut -d= -f2-)}"
fi

echo "Bucket '$BUCKET' en $URL"

consulta=$(curl -s -w $'\n%{http_code}' \
  -H "apikey: $LLAVE" -H "Authorization: Bearer $LLAVE" \
  "$URL/storage/v1/bucket/$BUCKET")
existe="${consulta##*$'\n'}"
cuerpo_consulta="${consulta%$'\n'*}"

# 🚨 Se distingue "no existe" de "no me dejaron ver", y esa era la falla.
#
# La versión anterior preguntaba `if [[ "$existe" == "200" ]]` y mandaba TODO lo
# demás a la rama de crear. Con una llave vencida o mal copiada, el GET responde
# 401, el script anuncia "no existe — se crea", el POST falla, su código de
# salida no se revisa —`curl -s` sin `-f` sale 0 aunque el HTTP sea 401— y la
# verificación final imprime `público: None` sin reventar, porque el JSON de
# error es JSON válido. El script terminaba en **exit 0 sin bucket**.
#
# Es exactamente lo que `rollback/PROTOCOLO.md` manda evitar: verificar por
# estado y no por código de salida.
#
# 🚨 **"No existe" se reconoce por el CUERPO, no por el código HTTP**, y esto se
# descubrió el 12-ago-2026 al crear el bucket de la ingesta: Supabase Storage
# responde **HTTP 400** con este cuerpo cuando el bucket no existe:
#
#   {"statusCode":"404","error":"Bucket not found","code":"NoSuchBucket"}
#
# O sea que la rama `elif [[ "$existe" == "404" ]]` **era inalcanzable** y este
# script no podía crear un bucket que no existiera: caía siempre en el `else` y
# salía con 1. No se notó antes porque el único bucket que había —`expedientes`—
# ya existía, así que el script solo ejercía la rama del 200.
#
# El guardia que separa "no existe" de "no me dejaron ver" **no se afloja**: se
# aprieta. Se exige el `NoSuchBucket` explícito, así que un 400 por cualquier
# otro motivo —y un 401, y un 403— sigue siendo parada dura.
#
if [[ "$existe" == "200" ]]; then
  echo "  ya existe — se actualiza su configuración"
  metodo=PUT; ruta="$URL/storage/v1/bucket/$BUCKET"
  cuerpo="{\"public\":false,\"file_size_limit\":$TAMANIO_MAX,\"allowed_mime_types\":$MIME}"
elif [[ "$existe" == "404" || "$cuerpo_consulta" == *'"code":"NoSuchBucket"'* ]]; then
  echo "  no existe — se crea"
  metodo=POST; ruta="$URL/storage/v1/bucket"
  cuerpo="{\"id\":\"$BUCKET\",\"name\":\"$BUCKET\",\"public\":false,\"file_size_limit\":$TAMANIO_MAX,\"allowed_mime_types\":$MIME}"
else
  echo "  🛑 el servidor respondió $existe al consultar el bucket." >&2
  echo "     401/403 es credencial inválida o vencida; 5xx es Supabase caído." >&2
  # El cuerpo se imprime porque **su ausencia fue el defecto**: con solo el
  # código HTTP, un 400 que dice "NoSuchBucket" es indistinguible de un 400 que
  # dice cualquier otra cosa, y así este script se quedó dos días sin poder
  # crear nada sin que nadie supiera por qué.
  echo "     respuesta: $cuerpo_consulta" >&2
  echo "     No se crea nada: no se sabe si el bucket existe." >&2
  exit 1
fi

respuesta=$(curl -s -X "$metodo" \
  -H "apikey: $LLAVE" -H "Authorization: Bearer $LLAVE" \
  -H "Content-Type: application/json" \
  -d "$cuerpo" "$ruta")

echo "  respuesta: $respuesta"

echo
echo "Verificación:"
curl -s -H "apikey: $LLAVE" -H "Authorization: Bearer $LLAVE" \
  "$URL/storage/v1/bucket/$BUCKET" \
  | python3 -c "
import json,sys
b = json.load(sys.stdin)
print(f\"  público:   {b.get('public')}   (tiene que ser False)\")
print(f\"  tamaño:    {b.get('file_size_limit')} bytes\")
print(f\"  mime:      {b.get('allowed_mime_types')}\")
"
