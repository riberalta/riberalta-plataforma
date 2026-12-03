# INSTALACIÓN — de cero a la plataforma corriendo en tu máquina

Guía paso a paso para una persona o para Claude Code. Sigue el orden. Cada paso
dice cómo comprobar que quedó bien antes de pasar al siguiente.

> **Para Claude Code:** si te piden "instala el proyecto" o "córrelo", sigue
> este archivo en orden. Comprueba cada versión antes de instalar nada. No
> instales nada global sin decirle a la persona qué vas a instalar. **Nunca
> pidas llaves por chat:** la persona las pega ella misma en `.env.local`.

---

## 1. Lo que necesitas instalado

| Herramienta | Versión | Para qué | Comprobar |
|---|---|---|---|
| **Git** | cualquiera reciente | clonar y versionar | `git --version` |
| **Node.js** | **24** (ver `.nvmrc`) | la app y las pruebas | `node -v` → `v24.x` |
| **npm** | viene con Node | dependencias | `npm -v` |
| **Docker Desktop** | reciente, **encendido** | la base de datos de prueba | `docker info` (sin error) |
| **psql** (cliente de Postgres) | 15 o más | aplicar migraciones | `psql --version` |
| **Python** | 3.12 | ETL y compuerta de datos | `python3 --version` |
| **GitHub CLI** (opcional) | reciente | abrir PRs desde la terminal | `gh --version` |

### En Mac (con Homebrew)

```bash
# Homebrew, si no lo tienes: https://brew.sh
brew install git node@24 libpq python@3.12 gh
brew link --force node@24
brew link --force libpq          # deja `psql` en el PATH
# Docker Desktop: descargar de https://www.docker.com/products/docker-desktop/ y abrirlo
```

Alternativa para Node: `nvm` (https://github.com/nvm-sh/nvm), y luego `nvm install` dentro del repo (lee `.nvmrc`).

### En Windows

Usa **WSL2 con Ubuntu** (https://learn.microsoft.com/windows/wsl/install) y sigue
los comandos de Linux dentro de WSL. Los scripts `.sh` del repo son de bash.

### En Linux (Ubuntu/Debian)

```bash
sudo apt update && sudo apt install -y git postgresql-client python3 python3-venv
# Node 24: https://nodejs.org/en/download (o nvm)
# Docker: https://docs.docker.com/engine/install/ubuntu/
```

---

## 2. Clonar el repositorio

```bash
git clone https://github.com/riberalta/riberalta-plataforma.git
cd riberalta-plataforma
```

Si pide autenticación: `gh auth login` (elige GitHub.com → HTTPS → navegador).

✅ Comprobar: `ls` muestra `package.json`, `CLAUDE.md`, `app/`, `Desarrollo/`.

---

## 3. Instalar dependencias

```bash
npm ci
```

Tarda unos minutos. Usa `npm ci` y no `npm install`: respeta exactamente
`package-lock.json`. (La librería de Excel, SheetJS, se instala desde
`vendor/xlsx-0.20.3.tgz` porque no está en npm; es normal.)

Python (solo si vas a usar el ETL o la compuerta de datos):

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
```

✅ Comprobar: `npm run typecheck` termina sin errores.

---

## 4. Las pruebas que no necesitan base de datos

```bash
npm run typecheck        # tipos (incluye una prueba que DEBE fallar si se afloja la frontera)
npm run lint             # incluye el candado que prohíbe importar @/lib/db fuera de lugar
npm run pruebas:puras    # 23 suites de lógica pura
npm run datos:pruebas    # pruebas de normalización en Python
```

✅ Comprobar: todo termina en verde. El lint muestra hoy 2 avisos
(`warning`) en `app/actions/telegram.ts`; son conocidos y no son errores.

---

## 5. La base de datos de prueba (desechable)

Un Postgres 15 en Docker con todo el esquema, **datos inventados** y un montaje
de usuarios de prueba. Sirve para probar migraciones y la frontera de
autorización sin tocar producción.

```bash
Desarrollo/plataforma/db/desechable.sh
```

- Levanta el contenedor `riberalta-desechable` en `localhost:55432`.
- Aplica las migraciones 000–049 (con el shim de `auth`, solo para pruebas).
- Carga la carga sintética de `db/pruebas/fixtures/carga_sintetica/` y el
  montaje de aislamiento.

✅ Comprobar: termina con `✓ montaje verificado: 4 usuarios, 2 organizaciones, 2 proyectos`.

Con la base arriba, las pruebas que sí la necesitan:

```bash
export DATABASE_URL=postgres://postgres:desechable@localhost:55432/riberalta
npm run pruebas:alcance                  # ⭐ la frontera: nadie ve datos ajenos
npm run pruebas:proyectos-nuevos-base    # alta de proyectos, estatus, ficha
```

✅ Comprobar: `Todas las pruebas de alcance pasan. La frontera aísla.`

Al terminar, bórrala:

```bash
Desarrollo/plataforma/db/desechable.sh --tirar
```

Si falla con "Cannot connect to the Docker daemon": abre Docker Desktop y espera
a que diga *running*. Si dice que el puerto 55432 está ocupado: ya hay una
desechable arriba; bórrala con `--tirar` y vuelve a correrla.

---

## 6. Correr la app en tu máquina (`npm run dev`)

La app necesita un proyecto de **Supabase** de verdad: el inicio de sesión, los
archivos y la API de Supabase no existen en la desechable.

**Usa un proyecto de Supabase de pruebas, no el de producción.** Lo que hagas
en local con las llaves de producción se escribe en los datos reales. Cómo
crear uno con la estructura completa y datos inventados: `RUNBOOK.md`, sección
"Base nueva desde cero".

1. Copia el ejemplo de variables:
   ```bash
   cp .env.local.example .env.local
   ```
2. **La persona** abre `.env.local` en su editor y pega los valores del
   proyecto de pruebas. Cada variable dice de dónde sale. (Claude Code: no
   pidas los valores por chat; pide que los peguen ellos.)
3. Arranca:
   ```bash
   npm run dev
   ```
4. Abre http://localhost:3000 y entra con un usuario de ese proyecto de pruebas.

✅ Comprobar: ves la lista de proyectos.

Si en vez de eso ves un error de `DATABASE_URL`: falta esa variable en
`.env.local`, o usaste el puerto 5432 en lugar del 6543 (la app usa el
*transaction pooler*, puerto **6543**).

---

## 7. Hacer un cambio y publicarlo

Resumen (detalle en `CLAUDE.md`, "Cómo se trabaja aquí"):

```bash
git switch main && git pull
git switch -c mi-cambio
# ... cambios ...
npm run typecheck && npm run lint && npm run pruebas:puras && npm run build
git add -A && git status          # revisa que no vayan .env, .xlsx ni salida/
git commit -m "feat: lo que hice"
git push -u origin mi-cambio
gh pr create --fill               # o desde github.com
```

En el PR: espera la palomita verde del CI y el comentario de Vercel con el
enlace de ensayo; revísalo; entonces **Merge**. Vercel publica en producción en
unos minutos.

---

## 8. Comandos de referencia

| Comando | Qué hace | Necesita |
|---|---|---|
| `npm run dev` | app en http://localhost:3000 | `.env.local` |
| `npm run build` | build de producción | variables (con valores falsos basta) |
| `npm run typecheck` | tipos | nada |
| `npm run lint` | lint + candado de `@/lib/db` | nada |
| `npm run pruebas:puras` | 23 suites puras | nada |
| `npm run pruebas:alcance` | frontera de autorización | `DATABASE_URL` → desechable |
| `npm run pruebas:proyectos-nuevos-base` | alta de proyectos en base | `DATABASE_URL` → desechable |
| `npm run datos:pruebas` | normalización (Python) | Python |
| `npm run datos:validar` | compuerta de cifras de control | Python + base |
| `npm run db:pull` | regenera `lib/db/schema.ts` desde la base | `DATABASE_URL_INTROSPECCION` en `.env.local` |
| `Desarrollo/plataforma/db/desechable.sh` | base de prueba en Docker | Docker + psql |
| `Desarrollo/plataforma/db/aplicar.sh --url URL` | aplica las migraciones a una base | psql |

Los scripts `sembrar-*`, `subir-*`, `cargar-*`, `corregir-*` y
`asistente:probar` se usaron para cargas puntuales del pasado y **escriben en
la base que diga `.env.local`**. No los corras sin saber exactamente contra qué
base apuntan.
