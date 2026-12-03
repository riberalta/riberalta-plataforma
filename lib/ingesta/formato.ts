/**
 * Qué formatos acepta la zona de carga — separado de `libro.ts` en el task 022
 * Fase B.
 *
 * `libro.ts` lleva `import "server-only"` porque `leerLibro()` usa SheetJS, que
 * no tiene por qué correr en el navegador. Pero `formatoDe()` es la misma
 * comprobación que necesita el formulario de subida para rechazar un archivo
 * *antes* de mandarlo — el mismo argumento que ya vale para
 * `lib/expediente.ts::validarArchivo()` ("un `accept="…"` es una sugerencia que
 * se quita desde el navegador", pero el mensaje temprano sigue ahorrándole al
 * usuario la espera de una subida que se va a rechazar igual).
 *
 * Separar esto en su propio módulo, sin `server-only`, evita la alternativa de
 * repetir la lista de extensiones en dos archivos — que es, en palabras de este
 * mismo proyecto, "el bug recurrente": dos definiciones que empiezan idénticas
 * y se separan después. `libro.ts` reexporta lo de aquí para que nada que ya lo
 * importe de ahí tenga que cambiar.
 */

/** Los formatos que la zona de carga acepta. Agregar uno es tocar este archivo. */
export const FORMATOS = ["xlsx", "xlsb", "xls", "csv"] as const;
export type Formato = (typeof FORMATOS)[number];

/**
 * El formato según la extensión, o `null` si no está en la lista blanca.
 *
 * 🚨 **Se decide por extensión y ANTES de abrir el archivo**, a propósito. La
 * alternativa —intentar abrirlo y ver si truena— es justamente lo que no
 * funciona: ExcelJS "abre" un `.xlsb` y devuelve cero hojas, y un `.html`
 * renombrado a `.xls` lo abren varias librerías tan campantes. La lista blanca
 * es la puerta; lo que pase después ya es interpretación.
 */
export function formatoDe(nombreArchivo: string): Formato | null {
  const punto = nombreArchivo.lastIndexOf(".");
  if (punto < 0) return null;
  const ext = nombreArchivo.slice(punto + 1).toLowerCase();
  return (FORMATOS as readonly string[]).includes(ext) ? (ext as Formato) : null;
}
