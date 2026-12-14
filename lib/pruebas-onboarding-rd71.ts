import { readFileSync } from "node:fs";

import { clienteDelPago, compararLlaves, exigirNaturalezaCompatible, llaveDePago, resumenDePagos, validar } from "./complementos-formato.ts";
import { convertirTablero, type Perfil, type Tablero } from "./convertir-tablero-a-onboarding.ts";

/**
 * Pruebas de la conversión del tablero de RD71 — task 066, fase 2.
 *
 *   npm run pruebas:onboarding-rd71
 *
 * Sin base y sin datos reales: corre el perfil real de `perfiles_tablero/rd71.json`
 * sobre un tablero sintético (`lib/fixtures/tablero-sintetico.json`, con la
 * misma forma que `rd71-data.json`). Comprueba el conteo, que ninguna unidad
 * quede sin etiqueta, que cada monto sea idéntico (como cadena) al de la
 * fuente, la fuente_ref de cada fila, el mapeo de estatus y que la conversión
 * falle —en vez de adivinar— ante un valor sin equivalente.
 */

let fallas = 0;

function afirmar(descripcion: string, condicion: boolean): void {
  if (condicion) {
    console.log(`  ✓ ${descripcion}`);
    return;
  }
  fallas += 1;
  console.log(`  ✗ ${descripcion}`);
}

function falla(descripcion: string, texto: RegExp, f: () => unknown): void {
  try {
    f();
    afirmar(descripcion, false);
  } catch (error) {
    afirmar(descripcion, error instanceof Error && texto.test(error.message));
  }
}

const RUTA_PERFIL = "Desarrollo/plataforma/ingesta/perfiles_tablero/rd71.json";
const RUTA_FIXTURE = "lib/fixtures/tablero-sintetico.json";
const perfil = JSON.parse(readFileSync(RUTA_PERFIL, "utf-8")) as Perfil;
const textoFixture = readFileSync(RUTA_FIXTURE, "utf-8");
const fuente = JSON.parse(textoFixture) as Tablero;
const clonar = (): Tablero => JSON.parse(textoFixture) as Tablero;

/** Los literales numéricos de una propiedad, tal como están escritos en el JSON. */
function literales(propiedad: string, dentroDe: string): string[] {
  const bloque = textoFixture.slice(textoFixture.indexOf(`"${dentroDe}"`));
  const siguiente = bloque.indexOf("]");
  return [...bloque.slice(0, siguiente).matchAll(new RegExp(`"${propiedad}":\\s*(-?[0-9.]+|null|"[^"]*")`, "g"))].map(
    (m) => m[1]!.replace(/^"|"$/g, ""),
  );
}

const { onboarding, complementos } = convertirTablero(perfil, fuente, "tablero-sintetico.json");

console.log("\nConversión del tablero de RD71 (task 066 fase 2)\n");

// ---------------------------------------------------------------------------
console.log("  Unidades");
// ---------------------------------------------------------------------------
afirmar("el perfil apunta a la organización y al proyecto de RD71", perfil.organizacion_slug === "riberalta" && perfil.proyecto.slug === "ruben_dario_71" && perfil.proyecto.nombre === "Rubén Darío 71");
afirmar("seis unidades en el onboarding, las mismas de la fuente", onboarding.unidades.length === 6 && onboarding.unidades.length === fuente.Unidades!.length);
afirmar("ninguna unidad sin etiqueta", onboarding.unidades.every((u) => u.etiqueta.trim() !== ""));
afirmar("las etiquetas son las de la fuente, en su orden (incluida X2-1)", onboarding.unidades.map((u) => u.etiqueta).join("|") === "X1|X2-1|X2-2|X3|Y1|Y2");
afirmar("la ubicación sale del Config", onboarding.proyecto.ubicacion === "Calle Inventada 1, Colonia Ficticia, Ciudad de Prueba");
afirmar("el complemento trae las mismas unidades que el onboarding", complementos.unidades.map((u) => u.etiqueta).join("|") === onboarding.unidades.map((u) => u.etiqueta).join("|"));

const precios = literales("precio", "Unidades");
afirmar("el precio de lista es idéntico, como cadena, al literal de la fuente (nulo incluido)", onboarding.unidades.every((u, i) => (u.precio_lista ?? "null") === precios[i]));
afirmar("el precio nulo de Y1 queda nulo, no 0", onboarding.unidades[4]!.precio_lista === null && complementos.unidades[4]!.precio_lista === null);
const m2i = literales("m2int_contrato", "Unidades");
const m2e = literales("m2ext_contrato", "Unidades");
afirmar("m² de contrato interior y exterior idénticos a la fuente", onboarding.unidades.every((u, i) => u.m2_interior === m2i[i] && u.m2_exterior === m2e[i]));
afirmar("el nivel se copia como texto", onboarding.unidades[1]!.nivel === "2");
afirmar("comprador y fecha vacíos quedan nulos", onboarding.unidades[2]!.cliente === null && onboarding.unidades[2]!.fecha_venta === null && onboarding.unidades[1]!.nota_legal === null);

// ---------------------------------------------------------------------------
console.log("  Estatus");
// ---------------------------------------------------------------------------
const cuenta = (estatus: string) => onboarding.unidades.filter((u) => u.estatus === estatus).length;
afirmar("3 vendidas, 1 apartada, 1 aportada, 1 disponible", cuenta("vendida") === 3 && cuenta("apartada") === 1 && cuenta("aportada") === 1 && cuenta("disponible") === 1);
afirmar("la unidad aportada conserva su comprador", onboarding.unidades[3]!.estatus === "aportada" && onboarding.unidades[3]!.cliente === "Comprador Cuatro");

// ---------------------------------------------------------------------------
console.log("  Presupuesto y plan de pagos");
// ---------------------------------------------------------------------------
const NATURALEZA_ESPERADA: Record<string, string> = {
  "Terreno": "terreno",
  "Proyecto ejecutivo": "costo_blando",
  "Trámites y licencias": "costo_blando",
  "Construcción": "costo_duro",
  "Construcción deptos": "costo_duro",
  "Gastos generales / imprevistos": "costo_blando",
  "Gastos de administración": "costo_blando",
  "Decoración y equipamiento": "costo_duro",
  "Comisiones de venta": "comercializacion",
  "Branding y publicidad": "comercializacion",
  "Impuestos": "otro",
  "Préstamos y desinversiones": "financiamiento",
};
afirmar("las 12 partidas de la fuente (sin el paréntesis de unidades de una de ellas), cada una con la naturaleza esperada del perfil", complementos.presupuesto.length === 12 && complementos.presupuesto.every((p, i) => p.partida === String(fuente.Presupuesto![i]!.partida).replace(/\s*\([^)]*\)\s*$/, "") && p.naturaleza === NATURALEZA_ESPERADA[p.partida]));
const montosPresupuesto = literales("monto", "Presupuesto");
afirmar("montos de presupuesto idénticos a la fuente", complementos.presupuesto.every((p, i) => p.monto === montosPresupuesto[i]));
afirmar("seis renglones de plan, con los conceptos mapeados", complementos.plan_pagos.map((p) => p.concepto).join("|") === "saldo_inicial|mensualidad|mensualidad|escrituracion|mensualidad|escrituracion");
const montosPlan = literales("monto", "Plan_Contrato");
afirmar("montos del plan idénticos a la fuente", complementos.plan_pagos.every((p, i) => p.monto === montosPlan[i]));
const aCentavos = (m: string) => { const [e, d = ""] = m.split("."); return BigInt(e! + d.padEnd(2, "0")); };
afirmar("la suma del plan (en centavos) es la de la fuente", complementos.plan_pagos.reduce((s, p) => s + aCentavos(p.monto), BigInt(0)) === montosPlan.reduce((s, m) => s + aCentavos(m), BigInt(0)));
afirmar("el pago en dólares conserva moneda y monto original en su cita", complementos.plan_pagos[2]!.fuente_ref.moneda === "USD" && complementos.plan_pagos[2]!.fuente_ref.monto_original === "20000");
afirmar("numero_pago sale del concepto (reproyectado N -> N; reservados 0 y 1000), no del orden", complementos.plan_pagos.filter((p) => p.etiqueta === "X2-1").map((p) => p.numero_pago).join(",") === "0,1,2,1000" && complementos.plan_pagos.filter((p) => p.etiqueta === "Y2").map((p) => p.numero_pago).join(",") === "1,1000");
{
  const t = clonar(); t.Plan_Contrato!.reverse();
  const r = convertirTablero(perfil, t, "x.json").complementos.plan_pagos;
  const clave = (p: { etiqueta: string; numero_pago: number; monto: string }) => `${p.etiqueta}:${p.numero_pago}=${p.monto}`;
  afirmar("invertir el orden de la fuente no cambia la llave de ningún pago", r.map(clave).sort().join("|") === complementos.plan_pagos.map(clave).sort().join("|"));
}

// ---------------------------------------------------------------------------
console.log("  Trazabilidad (regla 3)");
// ---------------------------------------------------------------------------
const conRef = (r: { archivo: string; hoja: string; fila: number } | undefined, hoja: string) =>
  !!r && r.archivo === "tablero-sintetico.json" && r.hoja === hoja && Number.isInteger(r.fila) && r.fila >= 2;
afirmar("cada unidad del onboarding trae fuente_ref {archivo, hoja, fila}", onboarding.unidades.every((u) => conRef(u.fuente_ref, "Unidades")));
afirmar("cada unidad del complemento, cada partida y cada pago también", complementos.unidades.every((u) => conRef(u.fuente_ref, "Unidades")) && complementos.presupuesto.every((p) => conRef(p.fuente_ref, "Presupuesto")) && complementos.plan_pagos.every((p) => conRef(p.fuente_ref, "Plan_Contrato")));
const refPlan = complementos.plan_pagos[2]!.fuente_ref;
afirmar("el renglón del plan guarda el concepto literal de la fuente y el id del perfil", refPlan.concepto_original === "Pago re-proyectado 2" && refPlan.perfil === "rd71_tablero_v1");
afirmar("el renglón en USD guarda el tipo de cambio con su origen en Config", JSON.stringify(refPlan.tipo_cambio) === JSON.stringify({ valor: "19", fuente: { hoja: "Config", clave: "tipo_cambio" } }));
afirmar("el renglón en MXN no lleva tipo de cambio", complementos.plan_pagos[1]!.fuente_ref.tipo_cambio === undefined);
afirmar("unidades y presupuesto también llevan el id del perfil", onboarding.unidades.every((u) => u.fuente_ref.perfil === "rd71_tablero_v1") && complementos.presupuesto.every((p) => p.fuente_ref.perfil === "rd71_tablero_v1"));
afirmar("la fila cuenta el encabezado: la primera unidad es la fila 2, la sexta la 7", onboarding.unidades[0]!.fuente_ref.fila === 2 && onboarding.unidades[5]!.fuente_ref.fila === 7);

// ---------------------------------------------------------------------------
console.log("  Falla en vez de adivinar");
// ---------------------------------------------------------------------------
const convertir = (t: Tablero) => convertirTablero(perfil, t, "x.json");
{
  const t = clonar(); t.Unidades![0]!.estatus = "escriturada-rara";
  falla("estatus desconocido", /estatus "escriturada-rara" sin equivalente/, () => convertir(t));
}
{
  const t = clonar(); t.Presupuesto![0]!.partida = "Partida inventada";
  falla("partida de presupuesto sin equivalente", /partida "Partida inventada" no tiene equivalente/, () => convertir(t));
}
{
  const t = clonar(); t.Plan_Contrato![0]!.concepto = "Pago sorpresa";
  falla("concepto de plan sin equivalente", /concepto de plan "Pago sorpresa"/, () => convertir(t));
}
{
  const t = clonar(); t.Plan_Contrato![0]!.moneda = "EUR";
  falla("moneda desconocida", /moneda "EUR"/, () => convertir(t));
}
{
  const t = clonar(); t.Unidades![0]!.precio = 1234.567;
  falla("un monto con tres decimales no se redondea", /no es un decimal/, () => convertir(t));
}
{
  const t = clonar(); t.Unidades![0]!.etiqueta = "  ";
  falla("unidad sin etiqueta", /sin etiqueta/, () => convertir(t));
}
{
  const t = clonar(); t.Unidades![1]!.etiqueta = "X1";
  falla("etiqueta repetida", /repetida/, () => convertir(t));
}
{
  const t = clonar(); t.Plan_Contrato![0]!.unidad = "9Z";
  falla("plan de una unidad que no existe", /no está en Unidades/, () => convertir(t));
}
{
  const t = clonar(); t.Config![2]!.valor = "37";
  falla("Config.unidades_total que no cuadra con la hoja", /unidades_total dice 37/, () => convertir(t));
}
{
  const t = clonar(); t.Presupuesto!.push({ partida: "Terreno", monto: 1 });
  falla("partida repetida en el presupuesto", /repetida/, () => convertir(t));
}
{
  const t = clonar(); t.Plan_Contrato![2]!.monto_original = "";
  falla("renglón en USD sin monto_original", /sin monto_original/, () => convertir(t));
}
{
  const t = clonar(); t.Config = t.Config!.filter((c) => c.clave !== "tipo_cambio");
  falla("renglones en USD sin tipo de cambio en Config", /no trae "tipo_cambio"/, () => convertir(t));
}
{
  const t = clonar(); t.Unidades![0]!.precio = null;
  falla("unidad vendida sin precio (conversor)", /"vendida" no puede tener precio nulo/, () => convertir(t));
}
{
  const t = clonar(); t.Plan_Contrato!.push({ ...t.Plan_Contrato![1]! });
  falla("el mismo pago re-proyectado repetido en una unidad", /repetido en la unidad/, () => convertir(t));
}
{
  const t = clonar(); delete (t as Partial<Tablero>).Plan_Contrato;
  falla("hoja faltante", /falta la hoja "Plan_Contrato"/, () => convertir(t));
}

// ---------------------------------------------------------------------------
console.log("  El lector de complementos (validar)");
// ---------------------------------------------------------------------------
const validaFalla = (descripcion: string, texto: RegExp, cambiar: (a: any) => void) => { // eslint-disable-line @typescript-eslint/no-explicit-any
  const a = JSON.parse(JSON.stringify(complementos));
  cambiar(a);
  falla(descripcion, texto, () => validar(a));
};
afirmar("la salida del conversor pasa validar()", (() => { try { validar(JSON.parse(JSON.stringify(complementos))); return true; } catch { return false; } })());
afirmar("un archivo con la forma de Águilas sigue pasando validar()", (() => { try { validar(JSON.parse(readFileSync("lib/fixtures/complementos-forma-aguilas.json", "utf-8"))); return true; } catch { return false; } })());
validaFalla("vendida con precio nulo se rechaza", /"vendida" no puede tener precio_lista nulo/, (a) => { a.unidades[0].precio_lista = null; });
validaFalla("aportada con precio nulo se rechaza", /"aportada" no puede tener precio_lista nulo/, (a) => { a.unidades[3].precio_lista = null; });
afirmar("disponible con precio nulo sí pasa", (() => { try { validar(JSON.parse(JSON.stringify(complementos))); return complementos.unidades[4]!.precio_lista === null; } catch { return false; } })());
validaFalla("vendida sin comprador: el mensaje trae el estatus real", /estatus "vendida" sin comprador/, (a) => { a.unidades[0].cliente = null; });
validaFalla("cancelada sin comprador ya no se acepta", /estatus "cancelada" sin comprador/, (a) => { a.unidades[0].estatus = "cancelada"; a.unidades[0].cliente = null; });
validaFalla("concepto de plan fuera del enum", /concepto/, (a) => { a.plan_pagos[0].concepto = "regalo"; });
falla("cambio de naturaleza de una partida existente", /ya existe con naturaleza "costo_duro" y el archivo dice "costo_blando"/, () => exigirNaturalezaCompatible("Obra", "costo_duro", "costo_blando"));
afirmar("misma naturaleza, o sin naturaleza en el archivo, es compatible", (() => { try { exigirNaturalezaCompatible("Obra", "costo_duro", "costo_duro"); exigirNaturalezaCompatible("Obra", "costo_duro", undefined); return true; } catch { return false; } })());

// ---------------------------------------------------------------------------
console.log("  Pagos recibidos por unidad explícita (task 066 fase 3)");
// ---------------------------------------------------------------------------
const pagos = complementos.pagos_recibidos!;
afirmar("ocho pagos, los mismos de la fuente", pagos.length === 8 && pagos.length === fuente.Pagos_Recibidos!.length);
const montosPagos = literales("monto", "Pagos_Recibidos");
afirmar("montos idénticos (como cadena) a la fuente, con signo", pagos.every((p, i) => p.monto === montosPagos[i]) && pagos[4]!.monto === "-500000");
afirmar("la suma de los pagos (en centavos) es la de la fuente", pagos.reduce((s, p) => s + BigInt(p.monto.startsWith("-") ? "-" + (aCentavos(p.monto.slice(1))).toString() : aCentavos(p.monto).toString()), BigInt(0)) === montosPagos.reduce((s, m) => s + BigInt(m.startsWith("-") ? "-" + (aCentavos(m.slice(1))).toString() : aCentavos(m).toString()), BigInt(0)));
afirmar("cada pago va a la unidad EXPLÍCITA de su renglón (X2-1, X2-1, X2-1, Y2, Y2, X1, X1, X3), no a un comprador", pagos.map((p) => p.etiqueta).join(",") === "X2-1,X2-1,X2-1,Y2,Y2,X1,X1,X3");
afirmar("X2-1 y Y2 comparten comprador y siguen separadas: cada una conserva sus pagos", pagos.filter((p) => p.etiqueta === "X2-1").length === 3 && pagos.filter((p) => p.etiqueta === "Y2").length === 2);
afirmar("forma de pago del catálogo (Transferencia, Efectivo, Cheque)", pagos[0]!.forma_pago === "transferencia" && pagos[1]!.forma_pago === "efectivo" && pagos[5]!.forma_pago === "cheque");
afirmar("'Transferencia / Cheque' no distingue el medio: va como otro", pagos[3]!.forma_pago === "otro");
afirmar("tipo especie -> forma_pago especie (no es caja)", pagos[6]!.forma_pago === "especie");
afirmar("tipo aportacion -> forma_pago permuta (no es caja)", pagos[7]!.forma_pago === "permuta");
afirmar("concepto sale de la referencia por prefijo (anticipo, mensualidad, devolución -> otro)", pagos.map((p) => p.concepto).join(",") === "anticipo,mensualidad,mensualidad,anticipo,otro,anticipo,otro,otro");
afirmar("dos pagos idénticos del mismo día no colisionan: el ordinal los distingue", pagos[1]!.numero === 1 && pagos[2]!.numero === 2);
const llave = (p: (typeof pagos)[number]) => llaveDePago(p);
afirmar("las llaves (business_key) son todas distintas", new Set(pagos.map(llave)).size === pagos.length);
{
  const t = clonar(); t.Pagos_Recibidos!.reverse();
  const r = convertirTablero(perfil, t, "x.json").complementos.pagos_recibidos!;
  afirmar("invertir el orden de la fuente no cambia las llaves de los pagos", r.map(llave).sort().join("|") === pagos.map(llave).sort().join("|"));
}
afirmar("cada pago trae fuente_ref {archivo, hoja, fila} y el id del perfil", pagos.every((p) => conRef(p.fuente_ref, "Pagos_Recibidos") && p.fuente_ref.perfil === "rd71_tablero_v1"));
afirmar("la cita conserva la referencia literal, la forma original y el tipo", pagos[6]!.fuente_ref.referencia_original === "Pago en especie · obra de prueba" && pagos[6]!.fuente_ref.forma_pago_original === "En especie" && pagos[6]!.fuente_ref.tipo_original === "especie" && pagos[0]!.fuente_ref.tipo_original === null);
afirmar("la salida con pagos pasa validar() y el archivo de Águilas (sin pagos) también", (() => { try { validar(JSON.parse(JSON.stringify(complementos))); return true; } catch { return false; } })());
{
  const t = clonar(); t.Pagos_Recibidos![0]!.unidad = "9Z";
  falla("pago a una unidad que no existe (no se adivina por comprador)", /la unidad "9Z" no está en Unidades/, () => convertir(t));
}
{
  const t = clonar(); t.Pagos_Recibidos![0]!.unidad = "";
  falla("pago sin unidad", /no está en Unidades/, () => convertir(t));
}
{
  const t = clonar(); t.Pagos_Recibidos![0]!.referencia = "Concepto sorpresa";
  falla("referencia sin equivalente de concepto", /referencia "Concepto sorpresa" no tiene equivalente/, () => convertir(t));
}
{
  const t = clonar(); t.Pagos_Recibidos![0]!.forma_pago = "Bitcoin";
  falla("forma de pago sin equivalente", /forma de pago "Bitcoin"/, () => convertir(t));
}
{
  const t = clonar(); t.Pagos_Recibidos![6]!.tipo = "regalo";
  falla("tipo sin forma de pago en el perfil", /tipo "regalo"/, () => convertir(t));
}
{
  const t = clonar(); t.Pagos_Recibidos![0]!.monto = 100.123;
  falla("un pago con tres decimales no se redondea", /no es un decimal/, () => convertir(t));
}
{
  const t = clonar(); t.Pagos_Recibidos![0]!.monto = 0;
  falla("pago de monto cero", /monto cero/, () => convertir(t));
}
{
  const t = clonar(); t.Pagos_Recibidos![0]!.fecha_pago = "10/01/2026";
  falla("fecha de pago inválida", /fecha inválida/, () => convertir(t));
}
validaFalla("validar() rechaza una forma de pago fuera de lista", /forma_pago/, (a) => { a.pagos_recibidos[0].forma_pago = "bitcoin"; });
validaFalla("validar() rechaza dos pagos con la misma llave", /repite la llave/, (a) => { a.pagos_recibidos[2].numero = 1; });
validaFalla("validar() rechaza un pago de monto cero", /pagos_recibidos\[0\]\.monto/, (a) => { a.pagos_recibidos[0].monto = "0"; });


// ---------------------------------------------------------------------------
console.log("  Cliente del pago, origen, documento y simulación (I2, I3, I4)");
// ---------------------------------------------------------------------------
afirmar("Y2 (con una devolución) deja todos sus pagos sin cliente, con la razón en la cita", pagos.filter((p) => p.etiqueta === "Y2").every((p) => !p.atribuir_cliente && p.fuente_ref.cliente_motivo === "unidad_con_devolucion"));
afirmar("X2-1 y X1 (vendidas sin devolución) llevan el comprador actual", pagos.filter((p) => p.etiqueta === "X2-1" || p.etiqueta === "X1").every((p) => p.atribuir_cliente && p.fuente_ref.cliente_motivo === "comprador_actual"));
afirmar("X3 (aportada sin devolución) lleva el comprador (estatus con comprador)", pagos[7]!.atribuir_cliente && pagos[7]!.fuente_ref.cliente_motivo === "comprador_actual");
{
  const t = clonar(); t.Unidades![0]!.estatus = "disponible";
  const r = convertirTablero(perfil, t, "x.json").complementos.pagos_recibidos!.filter((p) => p.etiqueta === "X1");
  afirmar("una unidad disponible no atribuye comprador a sus pagos", r.every((p) => !p.atribuir_cliente && p.fuente_ref.cliente_motivo === "estatus_sin_comprador"));
}
{
  // Un monto negativo escrito como TEXTO en la fuente también es una devolución.
  const t = clonar();
  const fila = t.Pagos_Recibidos!.find((p) => p.unidad === "X1")!;
  t.Pagos_Recibidos!.push({ ...fila, monto: "-100.00", referencia: "Devolución de prueba" });
  const r = convertirTablero(perfil, t, "x.json").complementos.pagos_recibidos!.filter((p) => p.etiqueta === "X1");
  afirmar("una devolución con monto como texto (\"-100.00\") deja la unidad sin cliente", r.length === 3 && r.every((p) => !p.atribuir_cliente && p.fuente_ref.cliente_motivo === "unidad_con_devolucion"));
}
afirmar("clienteDelPago: solo atribuye si el archivo lo dice", clienteDelPago({ atribuir_cliente: true }, "c1") === "c1" && clienteDelPago({ atribuir_cliente: false }, "c1") === null && clienteDelPago({ atribuir_cliente: true }, null) === null);
afirmar("el perfil declara el origen reconstruido y el complemento lo lleva", perfil.origen === "reconstruido" && complementos.origen === "reconstruido");
{
  const doc = { nombre_archivo: "t.json", hash_sha256: "a".repeat(64), bytes: 10 };
  const c = convertirTablero(perfil, fuente, "t.json", doc).complementos;
  afirmar("el documento del tablero (hash, bytes) viaja en el complemento y pasa validar()", c.documento?.hash_sha256 === "a".repeat(64) && (() => { try { validar(JSON.parse(JSON.stringify(c))); return true; } catch { return false; } })());
  validaFalla("validar() rechaza un hash que no es sha256", /documento/, (a) => { a.documento = { nombre_archivo: "t", hash_sha256: "xyz", bytes: 1 }; });
}
validaFalla("validar() rechaza un origen fuera de lista", /origen/, (a) => { a.origen = "inventado"; });
validaFalla("validar() exige atribuir_cliente booleano", /atribuir_cliente/, (a) => { delete a.pagos_recibidos[0].atribuir_cliente; });
{
  const r = resumenDePagos(pagos);
  afirmar("resumenDePagos: 8 renglones en 4 unidades", r.renglones === 8 && r.unidades === 4);
  afirmar("resumenDePagos separa caja (con la devolución negativa) de especie/permuta", r.caja === "6000001.00" && r.no_caja === "2200000.00");
  afirmar("resumenDePagos por forma de pago", r.por_forma["especie"]?.renglones === 1 && r.por_forma["permuta"]?.monto === "700000.00" && r.por_forma["otro"]?.monto === "3000000.00");
}
{
  const k = (n: string) => n;
  const c = compararLlaves([k("a"), k("b")], [k("a"), k("b"), k("c")]);
  afirmar("compararLlaves: una corrida cortada deja llaves faltantes y ninguna ajena", c.faltantes.join() === "c" && c.ajenas.length === 0);
  const d = compararLlaves([k("a"), k("z")], [k("a"), k("b")]);
  afirmar("compararLlaves: un pago con llave que el archivo no trae es ajeno (falla la siembra)", d.ajenas.join() === "z" && d.faltantes.join() === "b");
  afirmar("compararLlaves: todo igual no deja nada por hacer", compararLlaves(["a"], ["a"]).faltantes.length === 0);
}

console.log(fallas === 0 ? "\n  Todo en verde.\n" : `\n  ${fallas} falla(s).\n`);
if (fallas > 0) process.exit(1);
