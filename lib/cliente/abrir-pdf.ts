/**
 * ¿Abrir un PDF en pestaña nueva en vez de en el diálogo con iframe? — task 059.
 *
 * Solo cliente (lee `navigator`/`window`). iOS no pinta PDF dentro de un
 * `<iframe>` de forma confiable (iPhone en cualquier orientación; iPadOS se
 * presenta como "Macintosh" con pantalla táctil), y en pantallas angostas el
 * diálogo no deja espacio útil. "Verlo sin bajarlo" se cumple igual con la
 * pestaña. Lo comparten `GaleriaPdf` (expediente) y `EnlaceDocumento`
 * (licencias, contratos de obra).
 */

/** Mismo corte que `sm:` de Tailwind. */
const ANCHO_MOVIL = "(max-width: 639px)";

export function esIos(): boolean {
  const ua = navigator.userAgent;
  return /iP(hone|ad|od)/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
}

export function prefierePestanaNueva(): boolean {
  return esIos() || window.matchMedia(ANCHO_MOVIL).matches;
}

export function abrirEnPestanaNueva(url: string): void {
  window.open(url, "_blank", "noopener,noreferrer");
}
