"use server";

import { revalidatePath } from "next/cache";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { actualizarEn, insertarEn, seleccionarEn } from "@/lib/db/alcance";
import { contratosObraInCanonico } from "@/lib/db/schema";
import { todosUuid } from "@/lib/ids";
import { terceroYPartidaSonDeLaOrganizacion } from "@/lib/queries/catalogos";
import { requiereSesion } from "@/lib/usuario";

/**
 * Captura de contratos de obra y asignación de pagos — task 020, Capa 2.
 *
 * ---------------------------------------------------------------------------
 * Por qué se capturan a mano y no por ingesta
 * ---------------------------------------------------------------------------
 * Son **tres contratos** los que cubren el 87 % de la obra de Ahuehuetes —Orix
 * $76,975,674.10, Arozarena $30,300,000.00 y Tabique $11,890,000.00—. Montar un
 * perfil de mapeo para tres documentos sería construir la maquinaria más cara
 * del producto para el caso donde menos paga (Decisión 4 del task 020).
 *
 * ---------------------------------------------------------------------------
 * La frontera
 * ---------------------------------------------------------------------------
 * `requiereSesion()` primero, y la escritura por las puertas de
 * `lib/db/alcance.ts`, que exigen el rol por dentro. `insertarEn()` **impone**
 * `organizacion_id` y verifica `proyectoId` contra el alcance en vez de
 * aceptarlos, así que el llamador no puede elegir a qué inquilino pertenece lo
 * que escribe.
 *
 * 🚨 **Y hay una cosa que la frontera de TypeScript NO cubre**, por eso la 024
 * la resolvió en la base: `actualizarEn()` acota **el gasto** por organización y
 * proyecto, pero nada mira a qué proyecto pertenece el `contrato_id` que se le
 * escribe. Sin la llave foránea compuesta `gastos (contrato_id, proyecto_id) →
 * contratos_obra (id, proyecto_id)`, `asignarContratoAGastos()` podría colgar un
 * pago de Ahuehuetes del contrato de otro proyecto y su monto se sumaría al
 * `pagado` de aquél, sin que nada reventara. La puerta protege el lado que
 * actualiza; la llave protege el valor que se guarda.
 *
 * ---------------------------------------------------------------------------
 * ⚠️ Cerrar una versión de contrato NO usa `canonico.cerrar_version()`
 * ---------------------------------------------------------------------------
 * Esa función es `security definer` y es la única puerta que escribe en
 * `canonico` sin pasar por `lib/db/alcance.ts`; **su prueba se perdió el
 * 10-ago-2026 y sigue sin restituirse** (requisito del task 010). Mientras eso
 * siga así, aquí las versiones se cierran con `actualizarEn()`, por la frontera,
 * como todo lo demás.
 */

export type ResultadoObra =
  | { ok: true }
  | { ok: false; mensaje: string };

/** Los tres estados del ciclo de un contrato. Declarados, nunca derivados. */
const ESTATUS = new Set(["vigente", "terminado", "cancelado"]);

/** Un `date` de Postgres: día del calendario, sin hora y sin zona. */
const ISO = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Lo que se le dice al usuario cuando una escritura lanza.
 *
 * El detalle va al log del servidor y **no al navegador**: los mensajes de
 * `alcance.ts` están escritos para quien programa y los de Postgres traen
 * nombres de columna. Ninguno le sirve a la contadora y los dos le dicen de más
 * a quien esté probando.
 */
function fallo(contexto: string, error: unknown): ResultadoObra {
  console.error(`[obra] ${contexto}`, error);
  return {
    ok: false,
    mensaje: "No se pudo guardar. Vuelve a intentarlo; si sigue, avísanos.",
  };
}

/**
 * ¿El fallo es el único parcial de `contratos_obra`?
 *
 * ⚠️ **Hay que mirar `.cause`, no solo `.message`.** `db.execute()` y las puertas
 * de `lib/db/alcance.ts` propagan un `DrizzleQueryError` cuyo `.message` es
 * `"Failed query: …"` —el SQL, no el error— y dejan el `PostgresError` original
 * en `.cause`. Medido con drizzle-orm 0.45.2 el 13-ago-2026. Una comprobación
 * que solo mire `.message` no reconoce nunca la violación y el usuario se queda
 * con el mensaje genérico.
 */
function esContratoDuplicado(error: unknown): boolean {
  const e = error as { message?: string; cause?: { message?: string; code?: string } };
  if (e?.cause?.code === "23505") return true;

  return /contratos_obra_vigente_uk|duplicate key/i.test(
    `${e?.message ?? ""} ${e?.cause?.message ?? ""}`,
  );
}

/** Una fecha del formulario, o `null` si viene vacía, o `false` si es inválida. */
function comoFecha(valor: FormDataEntryValue | null): string | null | false {
  if (valor == null) return null;
  if (typeof valor !== "string") return false;

  const limpio = valor.trim();
  if (!limpio) return null;
  if (!ISO.test(limpio)) return false;

  // `2026-02-31` pasa el patrón y no existe. `Date.UTC` lo desborda a marzo, así
  // que se compara el resultado contra lo que entró.
  const [anio, mes, dia] = limpio.split("-").map(Number);
  const fecha = new Date(Date.UTC(anio!, mes! - 1, dia!));
  const redondea =
    fecha.getUTCFullYear() === anio &&
    fecha.getUTCMonth() === mes! - 1 &&
    fecha.getUTCDate() === dia;

  return redondea ? limpio : false;
}

/**
 * Un monto del formulario.
 *
 * 🚨 **Devuelve CADENA, no `number`.** `numeric(18,2)` viaja como cadena de
 * punta a punta en este producto —regla del task 019, `postgres-js` los entrega
 * así— y convertir a `number` aquí para volver a cadena en el driver es
 * exactamente donde se pierde un centavo en una cifra de nueve dígitos.
 *
 * Se valida el formato con una expresión regular y no con `Number.isFinite`
 * sobre el parseado, por lo mismo: `parseFloat` acepta `"1e9"` y `"1,000"`, y
 * los dos producirían un monto que no es el que la contadora tecleó.
 */
const MONTO = /^\d{1,16}(\.\d{1,2})?$/;

function comoMonto(valor: FormDataEntryValue | null): string | false {
  if (typeof valor !== "string") return false;

  const limpio = valor.trim();
  if (!MONTO.test(limpio)) return false;

  return limpio;
}

/** Un porcentaje opcional: `null` si viene vacío, `false` si no es válido. */
const PORCENTAJE = /^\d{1,3}(\.\d{1,2})?$/;

function comoPorcentaje(valor: FormDataEntryValue | null): string | null | false {
  if (valor == null) return null;
  if (typeof valor !== "string") return false;

  const limpio = valor.trim();
  if (!limpio) return null;
  if (!PORCENTAJE.test(limpio)) return false;
  // `numeric(5,2)` no admite tres enteros más dos decimales por encima de
  // 999.99, y un anticipo de 1000 % es un typo, no un dato.
  if (Number(limpio) > 100) return false;

  return limpio;
}

/** Un campo de texto opcional: `null` si viene vacío. */
function comoTexto(valor: FormDataEntryValue | null): string | null {
  if (typeof valor !== "string") return null;
  const limpio = valor.trim();
  return limpio ? limpio : null;
}

/**
 * Captura un contrato de obra.
 *
 * `business_key` se compone y no se pide al usuario: es la identidad estable del
 * hecho (regla 3 del proyecto) y el único parcial de la 024 la usa para impedir
 * dos versiones vigentes del mismo contrato.
 *
 * ---------------------------------------------------------------------------
 * 🚨 Cómo se compone, y por qué la primera versión estaba mal
 * ---------------------------------------------------------------------------
 * Era `contrato:<tercero>:<codigo ?? firma ?? "sin-folio">`. **Medido en la
 * desechable el 13-ago-2026:** capturar dos contratos del mismo contratista sin
 * folio y sin fecha de firma —obra civil y acabados, que es literalmente el
 * ejemplo del §6 del task— produce la misma llave, viola
 * `contratos_obra_vigente_uk` y el usuario recibe *"Vuelve a intentarlo"*, que
 * es un consejo que **nunca** va a funcionar.
 *
 * Se arregla por los dos lados, porque ninguno basta solo:
 *
 * 1. **La partida entra en la llave.** Obra civil y acabados son partidas
 *    distintas, así que el caso normal deja de colisionar sin pedirle nada al
 *    usuario.
 * 2. **La colisión que queda se explica.** Dos contratos del mismo contratista
 *    contra la **misma** partida sí necesitan folio para distinguirse — no hay
 *    dato en la captura que los separe— y eso se dice con esas palabras en vez
 *    de con el mensaje genérico.
 */
export async function crearContrato(
  _previo: ResultadoObra | null,
  formData: FormData,
): Promise<ResultadoObra> {
  const { perfil, alcance } = await requiereSesion();

  // Viene de un campo oculto, y eso está bien: `insertarEn()` lo verifica contra
  // el alcance antes de escribir, así que un id manipulado desde el navegador
  // lanza en vez de colar una fila. Mismo patrón que `guardarFechasDeUnidad`.
  const proyectoId = comoTexto(formData.get("proyectoId")) ?? "";
  const terceroId = comoTexto(formData.get("tercero_id"));
  const partidaId = comoTexto(formData.get("partida_id"));

  if (!terceroId || !partidaId || !todosUuid(proyectoId, terceroId, partidaId)) {
    return { ok: false, mensaje: "Falta el contratista o la partida." };
  }

  // `insertarEn()` verifica el proyecto, no estas dos FKs simples — ver
  // `terceroYPartidaSonDeLaOrganizacion()` (task 034). Sin esto, un id de
  // otra organización pegado en el campo oculto se escribía tal cual.
  if (!(await terceroYPartidaSonDeLaOrganizacion(alcance, terceroId, partidaId))) {
    return { ok: false, mensaje: "Ese contratista o esa partida no son de tu organización." };
  }

  const contratado = comoMonto(formData.get("monto_contratado"));
  if (contratado === false) {
    return {
      ok: false,
      mensaje: "El monto contratado tiene que ser una cifra con hasta dos decimales.",
    };
  }

  const anticipo = comoPorcentaje(formData.get("anticipo_pct"));
  const retencion = comoPorcentaje(formData.get("retencion_pct"));
  if (anticipo === false || retencion === false) {
    return {
      ok: false,
      mensaje: "El anticipo y la retención son porcentajes entre 0 y 100.",
    };
  }

  const firma = comoFecha(formData.get("fecha_firma"));
  const inicio = comoFecha(formData.get("fecha_inicio"));
  const fin = comoFecha(formData.get("fecha_fin_pactada"));
  if (firma === false || inicio === false || fin === false) {
    return { ok: false, mensaje: "Alguna fecha no es válida." };
  }

  const estatus = comoTexto(formData.get("estatus")) ?? "vigente";
  if (!ESTATUS.has(estatus)) {
    return { ok: false, mensaje: "Ese estatus de contrato no existe." };
  }

  const codigo = comoTexto(formData.get("codigo"));

  try {
    await insertarEn(alcance, contratosObraInCanonico, proyectoId, {
      terceroId,
      partidaId,
      codigo,
      descripcion: comoTexto(formData.get("descripcion")),
      montoContratado: contratado,
      anticipoPct: anticipo,
      retencionPct: retencion,
      fechaFirma: firma,
      fechaInicio: inicio,
      fechaFinPactada: fin,
      estatus: estatus as "vigente" | "terminado" | "cancelado",
      nota: comoTexto(formData.get("nota")),
      // Capturado a mano, así que `origen` es 'manual' —el default de la 024— y
      // el autor queda escrito: sin firma, una cifra tecleada es una afirmación
      // sin dueño. Mismo argumento que `unidades_venta.actualizado_por` (015).
      creadoPor: perfil.id,
      businessKey: `contrato:${terceroId}:${partidaId}:${codigo ?? firma ?? "sin-folio"}`,
    } as never);
  } catch (error) {
    if (esContratoDuplicado(error)) {
      return {
        ok: false,
        mensaje:
          "Este contratista ya tiene un contrato de esa partida sin folio. " +
          "Captura el folio del contrato para poder distinguirlos.",
      };
    }
    return fallo(`crearContrato proyecto=${proyectoId}`, error);
  }

  revalidatePath(`/proyectos/${proyectoId}/obra`);
  return { ok: true };
}

/**
 * Cambia el estatus o la nota de un contrato.
 *
 * ⚠️ **Deliberadamente NO cambia el monto.** Una orden de cambio que sube un
 * contrato de $70M a $77M **no es un `update`**: es cerrar la versión vigente y
 * abrir otra, que es para lo que `canonico.contratos_obra` nació bitemporal. Si
 * este formulario dejara editar `monto_contratado` en su sitio, la pregunta
 * *"¿contra qué monto veníamos midiendo el avance en marzo?"* dejaría de tener
 * respuesta en el momento exacto en que alguien la necesita para una
 * reclamación. La captura de órdenes de cambio es su propia pantalla y todavía
 * no existe.
 */
export async function actualizarContrato(
  _previo: ResultadoObra | null,
  formData: FormData,
): Promise<ResultadoObra> {
  const { alcance } = await requiereSesion();

  const proyectoId = comoTexto(formData.get("proyectoId")) ?? "";
  const contratoId = comoTexto(formData.get("contratoId")) ?? "";

  if (!todosUuid(proyectoId, contratoId)) {
    return { ok: false, mensaje: "Identificador inválido." };
  }

  const estatus = comoTexto(formData.get("estatus"));
  if (!estatus || !ESTATUS.has(estatus)) {
    return { ok: false, mensaje: "Ese estatus de contrato no existe." };
  }

  try {
    const escritos = await actualizarEn(
      alcance,
      contratosObraInCanonico,
      {
        estatus: estatus as "vigente" | "terminado" | "cancelado",
        nota: comoTexto(formData.get("nota")),
      },
      and(
        eq(contratosObraInCanonico.id, contratoId),
        // El proyecto declarado, además del alcance. `actualizarEn()` acota a
        // TODOS los proyectos que el usuario alcanza; esto lo acota al que la
        // URL dice. Sin él, un supervisor que alcanza A y B podría editar el
        // contrato de B desde la pantalla de A y revalidar la ruta equivocada:
        // guarda bien y la pantalla no se entera. Mismo argumento que el
        // `eq(unidadVentaId)` de `lib/queries/expediente.ts`.
        eq(contratosObraInCanonico.proyectoId, proyectoId),
        // 🚨 Solo la versión VIGENTE. Sin estos dos, el `update` alcanzaría
        // también las versiones cerradas del mismo contrato y reescribiría el
        // pasado — exactamente lo que la bitemporalidad existe para impedir.
        isNull(contratosObraInCanonico.vigenteHasta),
        isNull(contratosObraInCanonico.conocidoHasta),
      ),
    );

    // Cero filas no es un error, y hay que distinguirlo: o el contrato no existe
    // o está fuera del alcance. Devolver "guardado" ahí sería la peor clase de
    // mentira — el usuario recarga y ve su captura desaparecida.
    if (escritos.length === 0) {
      return { ok: false, mensaje: "Ese contrato no existe en este proyecto." };
    }
  } catch (error) {
    return fallo(`actualizarContrato contrato=${contratoId}`, error);
  }

  revalidatePath(`/proyectos/${proyectoId}/obra`);
  return { ok: true };
}

/**
 * Asigna un contrato a un lote de pagos históricos — Fase 3.2 del task 020.
 *
 * Son 75 movimientos: 39 de Constructora Orix, 15 de Arozarena y 21 de Tabique.
 * Con eso queda cubierto el 87 % de la obra.
 *
 * ---------------------------------------------------------------------------
 * Las dos fronteras que actúan aquí, y ninguna sobra
 * ---------------------------------------------------------------------------
 * 1. **`actualizarEn()`** acota los gastos por organización y proyecto, así que
 *    **no puede tocar un gasto de otro inquilino aunque le pasen el id**.
 * 2. **`gastos_contrato_proyecto_fk`**, la llave compuesta de la 024, impide que
 *    el `contrato_id` que se escribe sea de otro proyecto. La puerta protege el
 *    lado que actualiza; la llave protege el valor que se guarda, y la puerta
 *    sola no bastaba.
 *
 * `contratoId` puede ser `null`: es cómo se **desasigna** un pago mal ligado. Sin
 * esa vía, un error de asignación solo se corregiría en SQL.
 */
export async function asignarContratoAGastos(
  proyectoId: string,
  contratoId: string | null,
  gastoIds: readonly string[],
): Promise<ResultadoObra> {
  const { alcance } = await requiereSesion();

  if (!todosUuid(proyectoId, ...gastoIds)) {
    return { ok: false, mensaje: "Identificador inválido." };
  }
  if (contratoId !== null && !todosUuid(contratoId)) {
    return { ok: false, mensaje: "Identificador de contrato inválido." };
  }

  // Un lote vacío es "no seleccionaste nada", no un error del sistema. Se corta
  // antes porque `inArray(col, [])` produce un `update` que no toca nada y
  // devolvería un "guardado" sin haber guardado.
  if (gastoIds.length === 0) {
    return { ok: false, mensaje: "No seleccionaste ningún pago." };
  }

  // El contrato tiene que ser la versión vigente de este proyecto. La FK
  // compuesta (`gastos_contrato_proyecto_fk`, 024) ya impide cruzar de
  // proyecto; lo que no impide es colgar pagos de una versión ya cerrada del
  // contrato (un id viejo en una pestaña abierta desde antes de una
  // revisión), donde ninguna vista los volvería a sumar. Task 034.
  if (contratoId !== null) {
    const [vigente] = await seleccionarEn(
      alcance,
      contratosObraInCanonico,
      and(
        eq(contratosObraInCanonico.id, contratoId),
        eq(contratosObraInCanonico.proyectoId, proyectoId),
        isNull(contratosObraInCanonico.vigenteHasta),
        isNull(contratosObraInCanonico.conocidoHasta),
      ),
    );
    if (!vigente) {
      return { ok: false, mensaje: "Ese contrato no existe en este proyecto o ya no es la versión vigente." };
    }
  }

  try {
    // ⚠️ El import de `gastosInCanonico` va aquí y no arriba a propósito: es la
    // única escritura del producto sobre `canonico.gastos`, y tenerlo a la vista
    // en la función que la hace es más honesto que en una lista de imports.
    const { gastosInCanonico } = await import("@/lib/db/schema");

    const escritos = await actualizarEn(
      alcance,
      gastosInCanonico,
      { contratoId },
      and(
        inArray(gastosInCanonico.id, [...gastoIds]),
        // El filtro de proyecto lo pone `actualizarEn()` por dentro; éstos son
        // los de vigencia bitemporal, que la puerta no conoce. Sin ellos,
        // asignar un contrato reescribiría también las versiones cerradas del
        // mismo gasto, y el `pagado` del contrato lo contaría dos veces.
        isNull(gastosInCanonico.vigenteHasta),
        isNull(gastosInCanonico.conocidoHasta),
      ),
    );

    if (escritos.length === 0) {
      return {
        ok: false,
        mensaje: "Ninguno de esos pagos existe en este proyecto.",
      };
    }
  } catch (error) {
    return fallo(`asignarContratoAGastos contrato=${contratoId}`, error);
  }

  revalidatePath(`/proyectos/${proyectoId}/obra`);
  return { ok: true };
}
