import type { ButtonHTMLAttributes } from "react";
import { cn } from "@/lib/cn";

const estilos = {
  primario: "border-primary/35 bg-primary/10 text-primary hover:bg-primary/18",
  secundario: "border-border bg-elevated text-foreground hover:bg-muted",
  fantasma:
    "border-transparent bg-transparent text-muted-foreground hover:bg-elevated hover:text-foreground",
} as const;

export type VarianteBoton = keyof typeof estilos;

export function Boton({
  variante = "primario",
  className,
  type = "button",
  title,
  disabled,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variante?: VarianteBoton }) {
  const boton = (
    <button
      type={type}
      disabled={disabled}
      // Sin `title` cuando está deshabilitado: ahí lo lleva el envoltorio.
      title={disabled ? undefined : title}
      className={cn(
        "inline-flex min-h-9 items-center justify-center rounded-[6px] border px-3 text-dato font-medium transition-colors disabled:pointer-events-none disabled:opacity-50",
        estilos[variante],
        className,
      )}
      {...props}
    />
  );

  // `disabled:pointer-events-none` impide el hover, y sin hover el navegador
  // nunca dibuja el `title` del propio botón: la explicación de por qué está
  // deshabilitado quedaría invisible, que es justo cuando más se necesita.
  // El envoltorio sí recibe el puntero y muestra el tooltip.
  if (disabled && title) {
    return (
      <span title={title} className="inline-flex">
        {boton}
      </span>
    );
  }

  return boton;
}
