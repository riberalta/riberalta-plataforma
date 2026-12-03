import Link from "next/link";
import { cn } from "@/lib/cn";

/**
 * El logotipo de Riberalta — task 053. Es el mismo de riberalta.com.mx:
 * "RIBERALTA" en Cormorant, mayúsculas, tracking .35em. No es una imagen ni
 * lo generó una IA: es la marca del cliente, replicada en texto.
 *
 * Debajo, el apellido del producto ("AI · Plataforma Inteligente", decisión
 * de Alex del 12-oct-2026) entre dos filos dorados.
 */
export function Marca({
  tamano = "barra",
  className,
}: {
  tamano?: "barra" | "acceso";
  className?: string;
}) {
  const grande = tamano === "acceso";
  return (
    <Link
      href="/proyectos"
      aria-label="Riberalta AI, ir a proyectos"
      className={cn("group inline-flex flex-col items-start", className)}
    >
      <span
        className={cn(
          "logotipo logotipo-destello",
          grande ? "text-[2.1rem] sm:text-[2.6rem]" : "text-[1.3rem]",
        )}
      >
        Riberalta
      </span>
      {grande ? (
        <span className="mt-3 flex w-full items-center gap-3 font-sans text-nota font-medium uppercase tracking-[.32em] text-primary">
          <span>AI</span>
          <span aria-hidden className="filo-dorado flex-1" />
          <span className="text-white/60">Plataforma Inteligente</span>
        </span>
      ) : (
        <span className="mt-2 whitespace-nowrap font-sans text-[0.6rem] font-medium uppercase tracking-[.16em] text-foreground/70 transition-colors group-hover:text-foreground">
          <span className="text-primary">AI</span> · Plataforma Inteligente
        </span>
      )}
    </Link>
  );
}
