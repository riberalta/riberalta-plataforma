/**
 * "Lo que falta" — task 065 §3.4. Lógica pura: recibe lo que ya se sabe del
 * proyecto y dice qué pantalla se queda vacía sin qué dato. Es lo que Alberto
 * llamó "irlo alimentando".
 */

export type EstadoDelProyecto = {
  readonly hayModeloFinanciero: boolean;
  readonly hayUnidades: boolean;
  readonly hayPortada: boolean;
  readonly camposDeFicha: ReadonlySet<string>;
};

export type Pendiente = {
  readonly clave: "modelo_financiero" | "unidades" | "ficha_basica" | "presupuesto" | "portada";
  readonly titulo: string;
  readonly consecuencia: string;
  readonly opcional: boolean;
  /** Ruta relativa al proyecto donde se resuelve. */
  readonly donde: "carga" | "ficha" | "portada";
};

const FICHA_BASICA = ["municipio", "superficie_terreno_m2", "numero_unidades"] as const;

export function loQueFalta(estado: EstadoDelProyecto): Pendiente[] {
  const pendientes: Pendiente[] = [];
  if (!estado.hayModeloFinanciero) {
    pendientes.push({
      clave: "modelo_financiero",
      titulo: "Modelo Financiero",
      consecuencia: "Sin él, Flujo, Tesorería, Egresos y P&L se quedan vacíos.",
      opcional: false,
      donde: "carga",
    });
  }
  if (!estado.hayUnidades) {
    pendientes.push({
      clave: "unidades",
      titulo: "Inventario de unidades",
      consecuencia: "Sin unidades, Inventario y Cobranza se quedan vacíos.",
      opcional: false,
      donde: "carga",
    });
  }
  const faltanBasicos = FICHA_BASICA.filter((c) => !estado.camposDeFicha.has(c));
  if (faltanBasicos.length > 0) {
    pendientes.push({
      clave: "ficha_basica",
      titulo: "Datos básicos de la ficha",
      consecuencia: "Ubicación, superficie y número de unidades: es lo primero que se pregunta de un proyecto.",
      opcional: false,
      donde: "ficha",
    });
  }
  if (!estado.camposDeFicha.has("presupuesto_obra")) {
    pendientes.push({
      clave: "presupuesto",
      titulo: "Presupuesto de obra",
      consecuencia: "Sin presupuesto no hay contra qué comparar lo ejercido.",
      opcional: false,
      donde: "ficha",
    });
  }
  if (!estado.hayPortada) {
    pendientes.push({
      clave: "portada",
      titulo: "Portada o render",
      consecuencia: "La tarjeta del proyecto se ve sin imagen.",
      opcional: true,
      donde: "portada",
    });
  }
  return pendientes;
}
