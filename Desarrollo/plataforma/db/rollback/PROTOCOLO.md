# Protocolo de rollback

> **De dónde sale.** El método es el de
> `ai_docs/dev_templates/drizzle-rollback-workflow.md` — descubrir, analizar el
> estado, revertir, limpiar, **verificar**, con sus guardas de seguridad. Lo que
> cambia aquí es la mecánica: ese documento asume migraciones que Drizzle posee
> (`drizzle/migrations/`, `_journal.json`, `npm run db:rollback`) y en este repo
> el esquema son archivos SQL numerados a mano.
>
> **Ojo, que confunde:** desde el task 019 el repo **sí** usa Drizzle, pero como
> cliente de consulta y no como dueño del esquema (Decisión 5). `drizzle-kit
> generate`, `push` y `migrate` **no se corren nunca** contra esta base. La
> traducción de un concepto a otro está en la tabla de abajo.

| El template dice | Aquí es |
|---|---|
| `npm run db:status` | La tabla **Aplicadas** de `db/NUMERACION.md` |
| `_journal.json` | `db/NUMERACION.md`, y es prosa, no JSON |
| `drizzle/migrations/{tag}/down.sql` | `db/rollback/0NN_*_down.sql` |
| `npm run db:rollback` | `psql "$URL" -v ON_ERROR_STOP=1 -f db/rollback/0NN_*_down.sql` |
| Borrar archivos y snapshot | **No se borra nada.** Ver §4 |

---

## 1 · Descubrimiento

- [ ] ¿Qué migración se revierte, y por qué? Escríbelo antes de tocar nada.
- [ ] ¿Es la más alta aplicada? **Si hay migraciones posteriores, se revierten
      primero, en orden inverso.** Revertir una de en medio deja la serie
      irreproducible desde cero, que es lo único que este repo no puede permitirse.

## 2 · Análisis de estado

- [ ] ¿Está aplicada? Mira **Aplicadas** en `db/NUMERACION.md`, y **confírmalo
      contra la base**, no contra el archivo: los dos se desincronizan.
- [ ] ¿Contra qué base? Desechable, o producción. **No son el mismo
      procedimiento** — ver §5.
- [ ] ¿Existe su `_down.sql`? Si no existe, **el rollback se escribe primero**.
      Nunca se improvisa contra una base con datos.

## 3 · Reversión

- [ ] Correr con `-v ON_ERROR_STOP=1`. Un rollback que sigue después de un error
      deja la base en un estado peor que el que quería arreglar.
- [ ] Toda operación destructiva lleva `IF EXISTS`, por lo mismo.
- [ ] Orden inverso al de la migración: primero las políticas, luego los
      índices, luego las tablas, al final los tipos.

## 4 · Limpieza — y aquí este repo se aparta del template a propósito

El template borra el `.sql`, la carpeta y el snapshot, y quita la entrada del
journal. **Aquí no se borra nada.**

El motivo es que allá el archivo lo genera `drizzle-kit` y se puede regenerar;
acá lo escribió una persona, y **el número es el orden de aplicación**. Borrar
el `017` y que alguien más reclame ese número después rompe la serie — que es
exactamente la colisión que ya pasó con el `011` desde dos máquinas.

Lo que sí se hace:

- [ ] Mover el renglón de **Aplicadas** de vuelta a **Reservadas** en
      `NUMERACION.md`, con la fecha y el motivo de la reversión.
- [ ] Commitear ese cambio. El registro es el journal de este repo.

## 5 · 🚨 Guardas antes de tocar producción

Del template, y la primera es la que más fácil se salta:

- [ ] **Respaldo.** Supabase guarda respaldos diarios automáticos; para un cambio
      de esquema eso no basta, porque el punto de restauración anterior puede
      estar a horas. Toma uno a mano antes:

      ```bash
      pg_dump "$SUPABASE_DB_URL" --schema-only \
        -n canonico -n ingesta -n lectura \
        -f ~/respaldos/riberalta-esquema-$(date +%F-%H%M).sql
      ```

      🛑 **Sin `--schema-only` el volcado trae PII de compradores.** Si lo
      necesitas con datos, va fuera del repo y con permisos 600, igual que
      `~/.config/riberalta/`.

- [ ] **El ciclo completo probado en desechable**, no solo el `_down.sql`:

      ```bash
      Desarrollo/plataforma/db/desechable.sh   # serie desde cero
      psql "$URL" -f db/rollback/0NN_*_down.sql
      psql "$URL" -f db/0NN_*.sql              # y otra vez
      ```

- [ ] **Confirmación explícita de Alex**, con el resumen de §6 a la vista.
- [ ] **La compuerta antes y después** si el cambio toca dinero o vistas:
      `python3 validacion/validar_carga.py`.

## 6 · Verificación — el paso que más se omite

El template insiste en esto y tiene razón: **un `psql` que sale con 0 no
demuestra que el rollback hizo lo que decía.** Se verifica el **estado**, no el
código de salida.

- [ ] Una consulta que compruebe el efecto, no la ausencia de error. Ejemplo real
      de la `017`, que revoca privilegios:

      ```bash
      psql "$URL" -tA -c "set role authenticated; select count(*) from lectura.v_inventario;"
      #  antes del rollback → ERROR: permission denied
      #  después            → un número
      ```

- [ ] Que **la aplicación siga funcionando**: `npm run pruebas:alcance` contra la
      desechable, y las pantallas contra producción.
- [ ] Que `NUMERACION.md` y la base digan lo mismo.

## 7 · Resumen para pedir el visto bueno

Antes de correr nada contra producción, se presenta esto —formato del template,
sección *Initial Assessment*—:

```
Migración:            0NN_nombre
Aplicada en la base:  SÍ / NO
Tiene rollback:       SÍ / NO
Migraciones después:  ninguna / cuáles
Respaldo tomado:      ruta y hora
Ciclo probado:        aplicar → revertir → aplicar, en desechable
Qué se pierde:        datos concretos, o "nada"
Cómo se verifica:     la consulta exacta
```

**Si alguna línea dice NO, no se corre.**
