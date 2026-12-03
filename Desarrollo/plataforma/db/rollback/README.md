# Rollback de migraciones

Cada archivo `0NN_*.sql` de `db/` tiene aquí su reverso `0NN_*_down.sql`.

## Regla

**El rollback se escribe junto con la migración, no después.** Una migración sin
reverso no se aplica a ninguna base que no sea desechable. El protocolo completo
está en la sección 7 de `ai_docs/dev_templates/task_template.md`.

## Cómo revertir

En orden inverso, desde el número más alto hasta donde se quiera llegar:

```bash
psql "$URL" -v ON_ERROR_STOP=1 -f db/rollback/010_grants_down.sql
psql "$URL" -v ON_ERROR_STOP=1 -f db/rollback/009_vistas_lectura_down.sql
# …
```

Para volver a cero de un solo golpe, `999_todo_down.sql` tira los tres esquemas
en cascada. Es lo correcto en una base de prueba y **destruye todo** en cualquier
otra: pide confirmación explícita antes de correrlo contra algo que no sea
desechable.

## Convenciones

- Toda operación lleva `IF EXISTS`: un rollback que truena a la mitad deja la
  base en un estado peor que el que quería arreglar.
- Se revierte en **orden inverso** al de la migración: primero las políticas,
  luego los índices, luego las tablas, al final los tipos.
- Los rollbacks **no** preservan datos. Revertir una migración que agregó una
  columna borra lo que hubiera en esa columna. Es aceptable en desarrollo; en
  producción, respaldo primero.

## El protocolo completo

Este README es la referencia rápida. **El procedimiento —con las guardas de
producción, el respaldo y el paso de verificación— está en
[PROTOCOLO.md](PROTOCOLO.md)**, adaptado del método de
`ai_docs/dev_templates/drizzle-rollback-workflow.md`.

Lo que más se olvida y por eso va aquí también:

- **Respaldo antes de tocar producción** (`pg_dump --schema-only`).
- **Verificar por ESTADO, no por código de salida.** Un `psql` que sale con 0 no
  demuestra que el rollback hizo lo que decía.
- **No se borra ningún archivo.** A diferencia del template de Drizzle, aquí el
  número es el orden de aplicación: se mueve el renglón en `NUMERACION.md` y
  se commitea.

## Prueba obligatoria

El ciclo completo tiene que funcionar antes de considerar terminada una
migración:

```bash
./db/aplicar.sh --url "$URL" --con-shim    # aplicar
psql "$URL" -f db/rollback/999_todo_down.sql
./db/aplicar.sh --url "$URL" --con-shim    # volver a aplicar
```
