# RUNBOOK — operación de la plataforma

Procedimientos frecuentes. Los que tocan producción se hacen **con una persona
responsable presente** y, si cambian datos o esquema, **con respaldo previo**.

Índice:
1. Operación diaria (desde la app)
2. Cambiar el modelo de IA
3. Respaldos y restauración
4. Base nueva desde cero (proyecto de Supabase nuevo)
5. Telegram
6. Rotar una llave
7. Si algo falla

---

## 1. Operación diaria (desde la app)

| Qué | Dónde |
|---|---|
| Invitar o quitar a un usuario, cambiar su rol | **Organización → Equipo**. La invitación llega por correo (Supabase Auth). Un usuario `admin`/`owner` ve todo; los demás, solo los proyectos que se les asignan. |
| Dar de alta un proyecto | **Proyectos → + Nuevo proyecto**. Después, en su **Ficha**, se suben presentaciones, proformas o term sheets: la IA propone datos con página y cita, y la persona confirma cada uno. |
| Prospectos, en pausa, descartados | **Proyectos → pestaña Pipeline** (solo admin/owner). Descartar exige motivo. Activar un proyecto lo pasa al Portafolio. |
| Carga mensual del Modelo Financiero | **Proyecto → Carga → Archivos de datos**. Revisar "Así cambia la base" antes de aprobar. |
| Subir un contrato u otro documento | **Proyecto → Carga → Subir documento**. La IA transcribe y propone; nada se guarda sin confirmación. |
| Instrucciones del asistente | **Organización → Instrucciones del asistente**. |

## 2. Cambiar el modelo de IA

Sin tocar código: en **Vercel → proyecto → Settings → Environment Variables**,
define `OCR_MODELO`, `EXTRACCION_MODELO` o `ASISTENTE_MODELO` con el id del
modelo de OpenRouter (https://openrouter.ai/models), guarda y haz **Redeploy**.
Vacías = el valor por omisión del código. Prueba en una versión de ensayo
antes de producción: un modelo distinto puede leer distinto.

## 3. Respaldos y restauración

- **Automáticos:** el plan Pro de Supabase hace respaldos diarios
  (**Supabase → Database → Backups**). Desde ahí se restaura un punto.
- **Manual, antes de una migración o una corrección de datos:**
  ```bash
  pg_dump "$SESSION_POOLER_URL" --schema=canonico --schema=ingesta \
    --data-only -Fc -f respaldo_$(date +%Y%m%d_%H%M).dump
  ```
  Guárdalo fuera del repo (contiene datos personales).
- Restaurar una tabla puntual desde un `.dump`: `pg_restore --data-only -t
  tabla ...` contra la base, con una persona revisando.

## 4. Base nueva desde cero (proyecto de Supabase nuevo)

Para montar producción en una cuenta nueva, o un proyecto **de pruebas** para
desarrollar en local y para las versiones de ensayo.

1. **Crear el proyecto** en https://supabase.com/dashboard → *New project*.
   Región: la más cercana (p. ej. `us-east-1`). Guarda la contraseña de la base
   en el gestor de contraseñas.
2. **Extensiones:** *Database → Extensions* → activa `pg_cron` y `pg_net`
   (las demás las crea la migración 001).
3. **Cadena de conexión:** botón *Connect* → *Session pooler* (puerto 5432).
4. **Aplicar el esquema** (sin `--con-shim`: el shim es solo para desechables):
   ```bash
   Desarrollo/plataforma/db/aplicar.sh --url "postgresql://postgres.REF:PASS@...pooler.supabase.com:5432/postgres"
   ```
   Para un proyecto **de pruebas** con datos inventados, agrega `--cargar`
   después de copiar la carga sintética a `Desarrollo/plataforma/salida/`
   (ver cómo lo hace `desechable.sh`). **Nunca** `--cargar` en producción.
5. **Storage:**
   ```bash
   Desarrollo/plataforma/db/storage/crear_bucket.sh --bucket expedientes --url https://REF.supabase.co --llave SERVICE_ROLE_KEY
   Desarrollo/plataforma/db/storage/crear_bucket.sh --bucket ingesta     --url https://REF.supabase.co --llave SERVICE_ROLE_KEY
   ```
6. **Secreto del barrido** (SQL Editor de Supabase), con el mismo valor que
   `INGESTA_SECRETO_INTERNO` en Vercel:
   ```sql
   select vault.create_secret('<valor de INGESTA_SECRETO_INTERNO>', 'ingesta_secreto_interno');
   ```
7. **Apuntar el barrido a SU dirección.** La migración 022 agenda el job con la
   URL de producción original escrita en el SQL. Re-agéndalo con la suya:
   ```sql
   select cron.unschedule('ingesta-barrido');
   select cron.schedule('ingesta-barrido', '*/5 * * * *', $job$
     select net.http_post(
       url := 'https://SU-DOMINIO/api/ingesta/barrido',
       headers := jsonb_build_object(
         'Content-Type', 'application/json',
         'x-ingesta-secreto', (select decrypted_secret from vault.decrypted_secrets
                                where name = 'ingesta_secreto_interno' limit 1)),
       body := '{}'::jsonb);
   $job$);
   ```
   Comprobar después de 10 minutos: `select status, return_message from
   cron.job_run_details order by start_time desc limit 3;` → `succeeded`.
8. **Auth:** *Authentication → URL Configuration* → **Site URL** = su dirección
   de producción; en **Redirect URLs** agrega `https://SU-DOMINIO/auth/callback`
   (lo usa "olvidé mi contraseña").
9. **Primer usuario administrador:** *Authentication → Users → Add user*
   (correo y contraseña). Copia su `id` y en el SQL Editor:
   ```sql
   insert into canonico.organizaciones (nombre, slug) values ('Riberalta', 'riberalta')
     returning id;  -- solo si la organización no existe
   insert into canonico.usuarios (id, organizacion_id, nombre, email, rol)
   values ('<id del usuario>', '<id de la organización>', 'Nombre', 'correo@...', 'owner');
   ```
   Los demás usuarios se invitan desde la app (Organización → Equipo).
10. **Vercel:** pega las variables de `.env.local.example` con los valores de
    este proyecto (para producción: entorno *Production*; para pruebas:
    *Preview*), y **Redeploy**.
11. `npm run db:pull` con `DATABASE_URL_INTROSPECCION` de este proyecto: el
    diff de `lib/db/schema.ts` debe salir vacío o solo de orden.

## 5. Telegram

El bot es opcional. Con `TELEGRAM_BOT_TOKEN` y `TELEGRAM_WEBHOOK_SECRET` en
Vercel, registra el webhook una vez:

```bash
curl "https://api.telegram.org/bot<TOKEN>/setWebhook" \
  --data-urlencode "url=https://SU-DOMINIO/api/telegram/webhook" \
  --data-urlencode "secret_token=<TELEGRAM_WEBHOOK_SECRET>"
```

Cada usuario vincula su chat desde la app. Si cambia el bot, hay que volver a
vincular.

## 6. Rotar una llave

Si una llave se filtró (o alguien que la tenía ya no debe tenerla):

| Llave | Dónde se regenera | Dónde se actualiza |
|---|---|---|
| Contraseña de la base | Supabase → Project Settings → Database → Reset password | `DATABASE_URL` en Vercel y `.env.local` |
| `SUPABASE_SERVICE_ROLE_KEY` / anon | Supabase → Project Settings → API (JWT keys) | Vercel y `.env.local` |
| `OPENROUTER_API_KEY` | openrouter.ai → Keys (borra la vieja) | Vercel |
| `INGESTA_SECRETO_INTERNO` | `openssl rand -hex 32` | Vercel **y** `vault` (paso 4.6, con `vault.update_secret`) |
| Telegram | BotFather → `/revoke` | Vercel + `setWebhook` |

Después de cambiar variables en Vercel: **Redeploy**.

## 7. Si algo falla

- **El CI sale en rojo en un PR:** abre el job en la pestaña *Actions*, lee el
  primer error. No hagas merge. Reprodúcelo en local con el mismo comando.
- **Una carga se queda "en revisión":** es a propósito; la firma del archivo
  no coincidió con el perfil o hay dudas. Revisa la corrida en Carga.
- **Una carga se queda "procesando" mucho tiempo:** el barrido de `pg_cron` la
  reintenta cada 5 minutos. Si no avanza: `cron.job_run_details` (paso 4.7).
- **La app no arranca tras un deploy:** Vercel → Deployments → el último →
  *Logs*. Casi siempre es una variable de entorno faltante o mal escrita. Para
  volver atrás al instante: en un deployment anterior, **Promote to
  Production** (*Instant Rollback*).
