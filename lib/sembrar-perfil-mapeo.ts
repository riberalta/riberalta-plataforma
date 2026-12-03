import "server-only";

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { and, eq, inArray } from "drizzle-orm";

import { db } from "./db/index.ts";
import {
  organizacionesInCanonico,
  perfilesMapeoInIngesta,
  usuariosInCanonico,
} from "./db/schema.ts";
import { firmaDeHojasRequeridas } from "./ingesta/firma-layout.ts";
import type { PerfilMapeo } from "./ingesta/perfil.ts";

/**
 * Siembra un perfil de mapeo en `ingesta.perfiles_mapeo` — task 009 Task 2.3,
 * ejecutado en task 022 Fase A.
 *
 *   npm run ingesta:sembrar-perfil -- [slug-de-org] [ruta-al-json]
 *   npm run ingesta:sembrar-perfil                              # riberalta, modelo_financiero_ai_v1
 *
 * ---------------------------------------------------------------------------
 * POR QUÉ ES UN SCRIPT Y NO UNA SERVER ACTION
 * ---------------------------------------------------------------------------
 * `ingesta.perfiles_mapeo` no tiene `proyecto_id` — es dato de la
 * ORGANIZACIÓN, no de un proyecto — así que no es `TablaAcotable` y ninguna de
 * las seis puertas de `lib/db/alcance.ts` la puede escribir. No es un
 * descuido: sumar una séptima puerta para una tabla que se escribe una vez
 * por perfil sería exactamente la clase de superficie que ese archivo pide no
 * agregar sin necesidad real.
 *
 * El camino de la aplicación para un perfil NUEVO existe — es
 * `confirmarPerfilPropuesto()` (task 022 Fase E, cuando el LLM propone un
 * `column_map` y un humano lo confirma) — pero construir esa máquina completa
 * solo para sembrar la primera versión de un perfil ya diseñado, revisado y
 * probado (task 021) sería invertir el orden. Este script es el mismo tipo de
 * herramienta que `db/aplicar.sh` o `npm run db:pull`: trabajo de operador de
 * confianza, fuera del ciclo petición-respuesta de la aplicación, no una
 * característica de cara al usuario. Por eso corre con el cliente crudo y está
 * en la lista de excepciones de `eslint.config.mjs`, igual que
 * `lib/pruebas-*.ts`.
 *
 * ---------------------------------------------------------------------------
 * `aprobado_por` — task 010 Decisión 3: "un perfil sin aprobado_por no extrae nada"
 * ---------------------------------------------------------------------------
 * Se resuelve al `owner` activo de la organización, no se inventa ni se deja
 * nulo. `modelo_financiero_ai_v1` ya pasó su propia revisión (task 021: la
 * compuerta de Python en verde contra 30 archivos, más un code review
 * independiente) — la aprobación aquí es formalizar en la base lo que ya se
 * decidió, no una revisión nueva.
 *
 * ---------------------------------------------------------------------------
 * Idempotente
 * ---------------------------------------------------------------------------
 * `unique(organizacion_id, nombre, version)` ya existe en el esquema; este
 * script hace `on conflict do update` sobre esa llave, así que sembrar dos
 * veces el mismo perfil actualiza la fila en vez de duplicarla o tronar.
 */

const RAIZ = join(import.meta.dirname, "..");

async function main(): Promise<void> {
  const orgSlug = process.argv[2] ?? "riberalta";
  const rutaPerfil =
    process.argv[3] ??
    join(
      RAIZ,
      "Desarrollo/plataforma/ingesta/mapping_profiles/modelo_financiero_ai_v1.json",
    );

  const definicion = JSON.parse(readFileSync(rutaPerfil, "utf-8")) as PerfilMapeo;

  if (!definicion.nombre || !definicion.version || !definicion.firma_layout) {
    throw new Error(
      `"${rutaPerfil}" no tiene la forma de un perfil de mapeo (falta nombre, ` +
        "version o firma_layout).",
    );
  }

  const [org] = await db
    .select({ id: organizacionesInCanonico.id })
    .from(organizacionesInCanonico)
    .where(eq(organizacionesInCanonico.slug, orgSlug))
    .limit(1);

  if (!org) {
    throw new Error(`No existe ninguna organización con slug "${orgSlug}".`);
  }

  // "owner" O "admin": son los dos roles que administran la organización
  // (`puedeAdministrar()` en `lib/permisos.ts`), no solo "owner" a secas.
  // 🐛 Corregido el 1-sep-2026 — encontrado corriendo esto de verdad contra
  // una desechable: el fixture de `pruebas:alcance` (y probablemente la
  // organización real) da de alta `admin`, no `owner`, para quien administra.
  // Exigir "owner" a secas habría dejado este script sin poder correr nunca
  // en la práctica.
  const [aprobador] = await db
    .select({ id: usuariosInCanonico.id, email: usuariosInCanonico.email })
    .from(usuariosInCanonico)
    .where(
      and(
        eq(usuariosInCanonico.organizacionId, org.id),
        inArray(usuariosInCanonico.rol, ["owner", "admin"]),
        eq(usuariosInCanonico.activo, true),
      ),
    )
    .limit(1);

  if (!aprobador) {
    throw new Error(
      `No hay ningún usuario "owner" o "admin" activo en "${orgSlug}" que ` +
        "pueda aprobar el perfil. Da de alta uno o ajusta este script para " +
        "recibir el aprobador explícito — no se inventa uno.",
    );
  }

  const firma = firmaDeHojasRequeridas(definicion.firma_layout.hojas_requeridas);
  const ahora = new Date().toISOString();

  const [fila] = await db
    .insert(perfilesMapeoInIngesta)
    .values({
      organizacionId: org.id,
      nombre: definicion.nombre,
      tipoFuente: "excel",
      firmaLayout: firma,
      version: definicion.version,
      definicion,
      aprobadoPor: aprobador.id,
      aprobadoEn: ahora,
      activo: true,
    })
    .onConflictDoUpdate({
      target: [
        perfilesMapeoInIngesta.organizacionId,
        perfilesMapeoInIngesta.nombre,
        perfilesMapeoInIngesta.version,
      ],
      set: {
        firmaLayout: firma,
        definicion,
        aprobadoPor: aprobador.id,
        aprobadoEn: ahora,
        activo: true,
      },
    })
    .returning({ id: perfilesMapeoInIngesta.id });

  console.log(
    `Perfil "${definicion.nombre}" v${definicion.version} sembrado para ` +
      `"${orgSlug}" (id ${fila!.id}), aprobado por ${aprobador.email}.`,
  );
  console.log(`  firma_layout = ${firma}`);
}

main()
  .then(() => process.exit(0))
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
