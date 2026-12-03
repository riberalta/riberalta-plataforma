/**
 * Normalización de texto, compartida.
 *
 * Existe porque la misma regla estaba escrita dos veces: en la búsqueda del
 * inventario y en el nombre del archivo CSV. Dos copias de un rango Unicode son
 * dos oportunidades de que una se corrija y la otra no.
 */

/**
 * Quita los acentos: `Gálvez` → `Galvez`.
 *
 * `normalize("NFD")` separa cada letra acentuada en letra base más su
 * diacrítico, y el rango `\u0300-\u036f` borra los diacríticos. Sin esto,
 * buscar "galvez" no encuentra a "Gálvez", que es justo lo que alguien teclea
 * cuando busca de memoria la unidad que conoce.
 */
export function quitarAcentos(texto: string): string {
  return texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}
