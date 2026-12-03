/**
 * La forma del perfil de mapeo — lo que `firma-layout.ts` y `extractor.ts`
 * necesitan leer de `ingesta.perfiles_mapeo.definicion` (jsonb).
 *
 * No es el esquema completo del perfil: los ETL de Python
 * (`ingesta/mapping_profiles/*.json`) traen catálogos, alias de cuentas y
 * notas que el extractor de TypeScript no necesita todavía (task 022 Fase A
 * solo cubre Gastos e Ingresos). Se tipa lo que se usa; el resto pasa como
 * `unknown` y no se pierde — sigue en `definicion`, solo no se valida aquí.
 */

export type TipoColumna =
  | "entero"
  | "texto"
  | "dinero"
  | "fecha_serial"
  | "fecha_texto_iso"
  | "referencia"
  | "catalogo"
  | "compuesto"
  | "compuesto_parte"
  | "texto_diferido"
  | "ignorar"
  | "ignorar_pero_validar";

export type ColumnaPerfil = {
  readonly campo: string | null;
  readonly tipo: TipoColumna;
  readonly resuelve?: string;
  readonly catalogo?: string;
  readonly marca?: Readonly<Record<string, boolean>>;
};

export type HojaPerfil = {
  readonly hoja: string;
  readonly fila_encabezado?: number;
  readonly destino_default: string | null;
  readonly llave_negocio?: string;
  readonly uso?: string;
  readonly columnas?: Readonly<Record<string, ColumnaPerfil>>;
  /**
   * Nombre de cuenta (alias) que aplica a TODOS los renglones de esta hoja
   * cuando el archivo no trae una columna de cuenta por renglón — task 031.
   * Distinto de `resuelve: "cuenta_por_alias"` en una columna, que lee el
   * valor de cada fila.
   */
  readonly cuenta_default?: string;
};

export type PerfilMapeo = {
  readonly nombre: string;
  readonly version: number;
  readonly estado?: string;
  readonly firma_layout: {
    readonly hojas_requeridas: readonly string[];
  };
  readonly hojas: readonly HojaPerfil[];
  readonly catalogos?: Readonly<Record<string, Readonly<Record<string, string | null>>>>;
  readonly alias_cuentas?: Readonly<Record<string, readonly string[]>>;
  readonly naturaleza_por_partida?: Readonly<Record<string, string>>;
};

/** Una fila de `ingesta.perfiles_mapeo`, con `definicion` ya interpretada. */
export type PerfilActivo = {
  readonly id: string;
  readonly organizacionId: string;
  readonly nombre: string;
  readonly version: number;
  readonly firmaLayout: string | null;
  readonly definicion: PerfilMapeo;
};

/**
 * Columnas que la firma de layout y el extractor exigen presentes: todas
 * menos las de tipo `ignorar`/`ignorar_pero_validar`.
 *
 * Idéntico al criterio de `verificar_layout()` en `etl_consolidado.py`, a
 * propósito — es la misma pregunta ("¿esta columna tiene que estar si vamos a
 * usar este perfil?"), hecha en el segundo lenguaje que la hace.
 */
export function columnasRequeridas(hoja: HojaPerfil): ReadonlySet<string> {
  const requeridas = new Set<string>();
  if (!hoja.columnas) return requeridas;
  for (const [columna, spec] of Object.entries(hoja.columnas)) {
    if (spec.tipo !== "ignorar" && spec.tipo !== "ignorar_pero_validar") {
      requeridas.add(columna);
    }
  }
  return requeridas;
}
