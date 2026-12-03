import type { SVGProps } from "react";

/**
 * Los ocho íconos que Águilas pone junto a sus KPIs — task 033, Fase 2.
 *
 * Copiados de Lucide (https://lucide.dev, licencia ISC — `LICENSE` en
 * https://github.com/lucide-icons/lucide) como `<svg>` inline, 24×24,
 * `stroke="currentColor"`: cero dependencias nuevas, mismo criterio que las
 * gráficas propias del task 027. `TarjetaKpi` los pinta a 15 px y los tiñe
 * con el color del acento. Si algún día conviene el paquete `lucide-react`,
 * se cambia aquí y en ningún otro lado.
 */

type PropsIcono = SVGProps<SVGSVGElement>;

const base = {
  xmlns: "http://www.w3.org/2000/svg",
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2,
  strokeLinecap: "round",
  strokeLinejoin: "round",
} as const;

/** `ruler` — precio/m². */
export function IconoRegla(props: PropsIcono) {
  return (
    <svg {...base} {...props}>
      <path d="M21.3 15.3a2.4 2.4 0 0 1 0 3.4l-2.6 2.6a2.4 2.4 0 0 1-3.4 0L2.7 8.7a2.41 2.41 0 0 1 0-3.4l2.6-2.6a2.41 2.41 0 0 1 3.4 0Z" />
      <path d="m14.5 12.5 2-2" />
      <path d="m11.5 9.5 2-2" />
      <path d="m8.5 6.5 2-2" />
      <path d="m17.5 15.5 2-2" />
    </svg>
  );
}

/** `trending-up` — ingreso firme, TIR. */
export function IconoTendenciaAlza(props: PropsIcono) {
  return (
    <svg {...base} {...props}>
      <path d="M16 7h6v6" />
      <path d="m22 7-8.5 8.5-5-5L2 17" />
    </svg>
  );
}

/** `layers` — disponibilidad. */
export function IconoCapas(props: PropsIcono) {
  return (
    <svg {...base} {...props}>
      <path d="M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83z" />
      <path d="M2 12a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 12" />
      <path d="M2 17a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 17" />
    </svg>
  );
}

/** `wallet` — cobrado, capital propio. */
export function IconoCartera(props: PropsIcono) {
  return (
    <svg {...base} {...props}>
      <path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1" />
      <path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4" />
    </svg>
  );
}

/** `percent` — margen sobre obra. */
export function IconoPorcentaje(props: PropsIcono) {
  return (
    <svg {...base} {...props}>
      <line x1="19" x2="5" y1="5" y2="19" />
      <circle cx="6.5" cy="6.5" r="2.5" />
      <circle cx="17.5" cy="17.5" r="2.5" />
    </svg>
  );
}

/** `target` — utilidad neta, meta de ventas. */
export function IconoObjetivo(props: PropsIcono) {
  return (
    <svg {...base} {...props}>
      <circle cx="12" cy="12" r="10" />
      <circle cx="12" cy="12" r="6" />
      <circle cx="12" cy="12" r="2" />
    </svg>
  );
}

/** `circle-alert` — capital requerido, riesgo. */
export function IconoAlerta(props: PropsIcono) {
  return (
    <svg {...base} {...props}>
      <circle cx="12" cy="12" r="10" />
      <line x1="12" x2="12" y1="8" y2="12" />
      <line x1="12" x2="12.01" y1="16" y2="16" />
    </svg>
  );
}

/** `coins` — capital comprometido/aportado. */
export function IconoMonedas(props: PropsIcono) {
  return (
    <svg {...base} {...props}>
      <path d="M13.744 17.736a6 6 0 1 1-7.48-7.48" />
      <path d="M15 6h1v4" />
      <path d="m6.134 14.768.866-.5 2 3.464" />
      <circle cx="16" cy="8" r="6" />
    </svg>
  );
}
