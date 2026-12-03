/**
 * Números de un JSON como texto, sin pasar por `number`.
 *
 * `to_jsonb()` en Postgres serializa `numeric(18,2)`/`numeric(7,4)` como
 * números JSON (`1059432959.95`). `JSON.parse` los convierte a `number`
 * (doble de 64 bits) — justo el tipo que este proyecto no quiere para
 * dinero (regla 2 de CLAUDE.md) y el que `restarDecimales()` no acepta
 * (espera el decimal como texto y hace `startsWith`).
 *
 * 🚨 Bug real en producción, 9-sep-2026: "Ver impacto" fallaba con
 * `valor.startsWith is not a function` desde el commit del task 034
 * (6-sep) que introdujo `restarDecimales()` sobre el JSON de
 * `ingesta.simular_corrida()` asumiendo textos. Nadie había pulsado el
 * botón en producción entre el 6-sep y el ensayo del Mes 31.
 *
 * Esta función envuelve cada número JSON en comillas ANTES de `JSON.parse`,
 * así que el decimal llega a TypeScript con los mismos dígitos que escribió
 * Postgres (`"1082278800.000000"`, `"25.1219"`), nunca redondeado por un
 * doble. Es un recorrido lineal que respeta las cadenas (un número dentro
 * de un string no se toca). No valida el JSON — de eso se encarga
 * `JSON.parse` después.
 */
export function numerosComoTexto(json: string): string {
  let salida = "";
  let enCadena = false;
  let i = 0;

  while (i < json.length) {
    const c = json[i]!;

    if (enCadena) {
      salida += c;
      if (c === "\\") {
        // Carácter escapado: copiar el siguiente tal cual, sea lo que sea.
        salida += json[i + 1] ?? "";
        i += 2;
        continue;
      }
      if (c === '"') enCadena = false;
      i += 1;
      continue;
    }

    if (c === '"') {
      enCadena = true;
      salida += c;
      i += 1;
      continue;
    }

    if (c === "-" || (c >= "0" && c <= "9")) {
      let fin = i + 1;
      while (fin < json.length && /[0-9.eE+-]/.test(json[fin]!)) fin += 1;
      salida += `"${json.slice(i, fin)}"`;
      i = fin;
      continue;
    }

    salida += c;
    i += 1;
  }

  return salida;
}
