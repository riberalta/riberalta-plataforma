/**
 * No hay contratos capturados todavía.
 *
 * 🚨 **Distinto de "no se contrató nada", y la diferencia es todo el mensaje.**
 * Ahuehuetes tiene $137,533,006.73 de obra ejecutada y tres contratistas que se
 * llevan el 87%: el compromiso existe, lo que falta es teclearlo. Un estado
 * vacío que dijera "sin contratos" a secas se leería como que el proyecto se
 * construyó sin contratar a nadie.
 *
 * Por eso el texto dice qué falta y cuánto vale hacerlo, y no se ofrece una
 * zona de carga: son tres documentos y se capturan a mano. Montar un perfil de
 * mapeo para tres PDF sería construir la maquinaria más cara del producto para
 * el caso donde menos paga (Decisión 4 del task 020).
 */
export function SinContratos() {
  return (
    <div className="rounded-card border border-dashed bg-card p-8 text-center">
      <p className="text-cuerpo font-semibold">
        Todavía no hay contratos capturados
      </p>
      <p className="mx-auto mt-2 max-w-prose text-nota text-muted-foreground">
        El catálogo de arriba ya dice <strong>cuánto se ha pagado</strong> a cada
        contratista. Lo que falta para poder decir <strong>cuánto falta</strong>{" "}
        es el monto contratado, que se captura a mano contra el contrato firmado.
      </p>
      <p className="mx-auto mt-2 max-w-prose text-nota text-muted-foreground">
        Con los tres contratos mayores se cubre el 87 % de la obra.
      </p>
    </div>
  );
}
