# Plataforma Riberalta

Plataforma de gestión de portafolio inmobiliario de Riberalta: proyectos,
inventario, cobranza, egresos, flujo, tesorería, capital, obra, licencias,
carga mensual del Modelo Financiero, alta de proyectos con lectura de
documentos y un asistente que contesta con cifras citadas.

| | |
|---|---|
| **App** | Next.js 16 + React 19 + Tailwind 4 → **Vercel** |
| **Datos** | Postgres 15 en **Supabase** (base, Auth, Storage, `pg_cron`, `vault`) |
| **IA** | **OpenRouter** (transcripción, extracción con cita, asistente) |
| **Código** | **GitHub** (`main` = producción; cada PR = versión de ensayo) |

## Empezar

| Si quieres… | Lee |
|---|---|
| Instalarla y correrla en tu máquina | [`INSTALACION.md`](INSTALACION.md) |
| Saber las reglas antes de cambiar código (también lo lee Claude Code) | [`CLAUDE.md`](CLAUDE.md) |
| Operarla: usuarios, cargas, respaldos, llaves, base nueva | [`RUNBOOK.md`](RUNBOOK.md) |
| Cambiar el esquema de la base | [`CLAUDE.md`](CLAUDE.md#cambios-al-esquema-de-la-base) y `Desarrollo/plataforma/db/NUMERACION.md` |
| Entender la capa de datos (ETL, perfiles de mapeo, compuerta) | [`Desarrollo/plataforma/README.md`](Desarrollo/plataforma/README.md) |

## En 30 segundos

```bash
git clone https://github.com/riberalta/riberalta-plataforma.git
cd riberalta-plataforma
npm ci
npm run typecheck && npm run lint && npm run pruebas:puras
```

Para la base de prueba, las pruebas de autorización y `npm run dev`, sigue
`INSTALACION.md`.

## Cómo se publica un cambio

Rama → Pull Request → CI en verde → revisar la versión de ensayo de Vercel →
Merge. Nunca directo a `main`. Detalle en `CLAUDE.md`.

## Licencia

Código propiedad de Alejandro Rojas Carranza (Agentik.mx), entregado a
Riberalta bajo licencia de uso conforme al contrato y su convenio
modificatorio. Confidencial: no se publica ni se comparte con terceros.
