import { numero, paraNombreDeArchivo, texto } from "@/lib/csv";
import { catalogoDeObra } from "@/lib/obra";
import { proveedoresDelProyecto } from "@/lib/queries/obra";
import { proyectosVisibles } from "@/lib/queries/tenancy";
import { requiereSesion } from "@/lib/usuario";

/**
 * Exportación del catálogo de contratistas a CSV.
 *
 * **Route handler y no un `Blob` en el navegador**, por las mismas razones que
 * el resto de las exportaciones del producto: con `Content-Disposition:
 * attachment` el navegador ve un archivo y no memoria, y al reconsultar en el
 * servidor con la sesión **la frontera de alcance aplica a la descarga igual que
 * a la pantalla**.
 *
 * ---------------------------------------------------------------------------
 * 🚨 El renglón sin beneficiario VA EN EL ARCHIVO, y es lo más importante de aquí
 * ---------------------------------------------------------------------------
 * Los renglones los compone `catalogoDeObra()`, **la misma función que usa la
 * página**. No es purismo: la pantalla y su exportación se han separado tres
 * veces en este proyecto —inventario en el 005, egresos en el 007, trazabilidad
 * en el 008— y las tres el archivo omitió filas que la pantalla mostraba, sin un
 * solo error.
 *
 * Aquí lo que se perdería es peor que una fila. Un CSV que liste 107 proveedores
 * sumando $230,271,527.67 y **no diga** que faltan $23,804,956.49 en 22
 * movimientos sin beneficiario afirma, para quien lo abra, que ése es el total
 * de egresos del proyecto. Y un CSV se reenvía por correo **sin el pie de la
 * pantalla que lo explica**.
 *
 * Por eso van las dos cosas: el bucket como renglón propio, con `tercero_id`
 * vacío y la etiqueta `(sin beneficiario)`, y una fila final de reconciliación
 * con la cuenta completa.
 *
 * ---------------------------------------------------------------------------
 * PII
 * ---------------------------------------------------------------------------
 * Este archivo lleva **nombres de personas físicas** —varios contratistas lo
 * son— junto con lo que cobraron. Es dato del cliente: no se versiona (regla 7)
 * y no se guarda en ninguna caché intermedia. `texto()` neutraliza la inyección
 * de fórmulas, y no es teórico: estos nombres vienen del Excel del cliente vía
 * ETL y este archivo está hecho para volver a abrirse en Excel.
 */

const ENCABEZADOS = [
  "tercero_id",
  "contratista",
  "rfc",
  "tambien_socio",
  "movimientos",
  "partidas",
  "primer_pago",
  "ultimo_pago",
  "pagado",
  "pct_del_total",
] as const;

export async function GET(
  _peticion: Request,
  { params }: { params: Promise<{ proyectoId: string }> },
) {
  const { proyectoId } = await params;
  const { alcance } = await requiereSesion();
  const proyectos = await proyectosVisibles(alcance);

  const proyecto = proyectos.find((p) => p.id === proyectoId);
  if (!proyecto) {
    return new Response("No encontrado", { status: 404 });
  }

  const renglones = await proveedoresDelProyecto(alcance, proyectoId);
  const { proveedores, reconciliacion } = catalogoDeObra(renglones);

  const filas = proveedores.map((p) =>
    [
      texto(p.tercero_id),
      texto(p.beneficiario),
      texto(p.rfc),
      // Se exporta porque es donde viven los terceros duplicados del §14, y
      // quien concilie en Excel tiene que poder filtrarlos.
      texto(p.es_socio ? "sí" : "no"),
      numero(p.movimientos),
      numero(p.partidas),
      texto(p.primer_pago),
      texto(p.ultimo_pago),
      numero(p.pagado),
      numero(p.pct_del_total),
    ].join(","),
  );

  // El bucket, como renglón propio. Ver el encabezado: sin él el archivo miente
  // por omisión.
  if (reconciliacion && reconciliacion.movimientos_sin_beneficiario > 0) {
    filas.push(
      [
        texto(null),
        texto("(sin beneficiario)"),
        texto(null),
        texto("no"),
        numero(reconciliacion.movimientos_sin_beneficiario),
        texto(null),
        texto(null),
        texto(null),
        numero(reconciliacion.sin_beneficiario),
        texto(null),
      ].join(","),
    );
  }

  // Y la cuenta completa al pie, con las mismas palabras que la pantalla. Un
  // total suelto invitaría a compararlo contra Egresos sin saber por qué
  // difiere.
  if (reconciliacion) {
    filas.push(
      [
        texto(null),
        texto("TOTAL EGRESOS DEL PROYECTO = atribuido + sin beneficiario"),
        texto(null),
        texto(null),
        texto(null),
        texto(null),
        texto(null),
        texto(null),
        numero(reconciliacion.egresos),
        texto(null),
      ].join(","),
    );
  }

  const cuerpo = [ENCABEZADOS.join(","), ...filas].join("\r\n");

  // BOM al frente: sin él, Excel en Windows lee "Administración" como
  // "AdministraciÃ³n". El archivo va a acabar en el Excel de la contadora.
  //
  // ⚠️ Va como escape `\ufeff` y NO como el carácter literal, aunque produzcan
  // lo mismo: U+FEFF es invisible en el editor, así que si un copy-paste o un
  // formateador se lo come, el diff no muestra nada y el síntoma aparece en la
  // máquina de la contadora. Igual que las otras tres exportaciones del repo.
  const csv = `\ufeff${cuerpo}\r\n`;

  const fecha = new Date().toISOString().slice(0, 10);
  const archivo = `obra-${paraNombreDeArchivo(proyecto.nombre)}-${fecha}.csv`;

  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${archivo}"`,
      "Cache-Control": "no-store",
    },
  });
}
