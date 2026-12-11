/**
 * Tramas del SVG que usan el alzado y la leyenda (`url(#fx-trama-…)`). Se
 * montan UNA vez por pantalla. Los trazos llevan clases del tema, así que
 * siguen al modo claro/oscuro. El SVG no ocupa lugar ni lo leen los lectores.
 */
export function PatronesFachada() {
  return (
    <svg width="0" height="0" className="absolute" aria-hidden="true" focusable="false">
      <defs>
        <pattern id="fx-trama-apartada" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <line x1="0" y1="0" x2="0" y2="6" strokeWidth="2" className="stroke-warning/55" />
        </pattern>
        <pattern id="fx-trama-aportada" width="6" height="6" patternUnits="userSpaceOnUse">
          <circle cx="3" cy="3" r="1.1" className="fill-info/70" />
        </pattern>
      </defs>
    </svg>
  );
}
