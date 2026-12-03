import type { SVGProps } from "react";

/**
 * Íconos lineales del menú — task 053. Trazos de Lucide (https://lucide.dev,
 * licencia ISC) como `<svg>` inline, igual que `components/ui/icono.tsx`: cero
 * dependencias nuevas. Trazo 1.5 para que se lean finos junto al texto.
 */
const base = {
  xmlns: "http://www.w3.org/2000/svg",
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.5,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  "aria-hidden": true,
} as const;

type Props = SVGProps<SVGSVGElement>;

const TRAZOS: Record<string, string[]> = {
  Carga: ["M12 3v12", "m17 8-5-5-5 5", "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"],
  Resumen: ["M3 3h7v9H3z", "M14 3h7v5h-7z", "M14 12h7v9h-7z", "M3 16h7v5H3z"],
  Asistente: [
    "M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z",
    "M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z",
  ],
  Proforma: ["M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z", "M14 3v6h6", "M8 13h8", "M8 17h5"],
  Inventario: ["M3 21h18", "M5 21V7l7-4 7 4v14", "M9 21v-6h6v6", "M9 10h.01", "M15 10h.01"],
  Cobranza: ["M2 7h20v12H2z", "M2 11h20", "M6 15h4"],
  Egresos: ["M12 3v18", "M17 7H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"],
  Flujo: ["M3 17l6-6 4 4 8-8", "M15 7h6v6"],
  Capital: ["M12 2v20", "M2 12h20", "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z"],
  Tesorería: ["M3 10h18", "M5 10V20", "M19 10V20", "M9 10v10", "M15 10v10", "M3 20h18", "M12 3 3 8h18z"],
  Licencias: ["M12 3l7 3v5c0 5-3.5 8.5-7 10-3.5-1.5-7-5-7-10V6z", "m9 12 2 2 4-4"],
  Obra: ["M2 20h20", "M4 20V9l8-5 8 5v11", "M10 20v-5h4v5", "M12 4v3"],
  Trazabilidad: ["M6 3v12", "M18 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6z", "M6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6z", "M18 9a9 9 0 0 1-9 9"],
  Equipo: ["M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2", "M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z", "M22 21v-2a4 4 0 0 0-3-3.9", "M16 3.1a4 4 0 0 1 0 7.8"],
  Catálogos: ["M4 19.5A2.5 2.5 0 0 1 6.5 17H20", "M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"],
  "Instrucciones del asistente": ["M12 20h9", "M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"],
};

const PUNTO = ["M12 12h.01"];

export function IconoMenu({ etiqueta, ...props }: Props & { etiqueta: string }) {
  const trazos = TRAZOS[etiqueta] ?? PUNTO;
  return (
    <svg {...base} {...props}>
      {trazos.map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}
