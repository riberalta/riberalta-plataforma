/**
 * Las reglas del expediente de unidad — task 017.
 *
 * Lógica pura, sin conexión ni `next/headers`, igual que `lib/inventario.ts` y
 * por la misma razón: **la comparten la Server Action que sube y el componente
 * que pinta**, y este proyecto ya desincronizó dos veces una pantalla de su
 * gemela por tener la regla escrita en dos lados (el CSV del inventario en el
 * 005, el de egresos en el 007).
 *
 * Se prueba con `lib/pruebas-expediente.ts`.
 */

/** Las cuatro categorías de `ingesta.categoria_medio` (migración 014). */
export type CategoriaMedio = "render" | "foto" | "plano" | "documento";

/**
 * El orden es el del expediente en pantalla y no es alfabético: primero cómo va
 * a quedar, luego cómo está, luego la distribución, al final el papeleo. Es el
 * recorrido que hace alguien enseñando una unidad.
 */
export const CATEGORIAS: readonly CategoriaMedio[] = [
  "render",
  "foto",
  "plano",
  "documento",
];

export const ETIQUETA_CATEGORIA: Record<CategoriaMedio, string> = {
  render: "Renders",
  foto: "Fotos de avance",
  plano: "Planos",
  documento: "Documentos",
};

/**
 * 50 MB, el mismo número que el bucket.
 *
 * ⚠️ **Está en dos lugares a propósito y no es duplicación por descuido.** El
 * límite del bucket lo aplica Supabase Storage aunque la aplicación se
 * equivoque; este lo aplica la Server Action para poder dar un mensaje que se
 * entienda en vez de un error de Storage. Si uno cambia, el otro también:
 * `db/storage/crear_bucket.sh`.
 */
export const TAMANIO_MAX = 52_428_800;

/**
 * Lista blanca de tipos, y a qué categorías puede ir cada uno.
 *
 * Es blanca y no negra a propósito: "todo menos ejecutables" es una carrera que
 * se pierde. Sin esto, "sube un archivo" acaba siendo "ejecuta lo que quieras en
 * el navegador de quien lo abra".
 */
export const TIPOS_PERMITIDOS: Record<string, readonly CategoriaMedio[]> = {
  "application/pdf": ["plano", "documento"],
  // Task 042: un plano también puede ser imagen (el recorte por unidad de la
  // lámina del arquitecto); se pinta como miniatura, el PDF como enlace.
  "image/jpeg": ["render", "foto", "plano"],
  "image/png": ["render", "foto", "plano"],
  "image/webp": ["render", "foto", "plano"],
};

export type Validacion = { ok: true } | { ok: false; mensaje: string };

/**
 * ¿Se puede subir esto?
 *
 * Las tres comprobaciones viven aquí y no solo en el `<input accept="…">`
 * porque un input es una sugerencia: se le quita el atributo desde el navegador
 * y la acción es alcanzable sin pasar por el formulario. Es la misma razón por
 * la que `app/actions/unidades.ts` valida las fechas en el servidor.
 */
export function validarArchivo(
  tipo: string,
  bytes: number,
  categoria: CategoriaMedio,
): Validacion {
  const categoriasDelTipo = TIPOS_PERMITIDOS[tipo];

  if (!categoriasDelTipo) {
    return {
      ok: false,
      mensaje: `No se aceptan archivos de tipo ${tipo || "desconocido"}. Solo PDF, JPG, PNG y WebP.`,
    };
  }

  // Un PDF no es un render y un JPG no es un documento. Sin esto, la galería
  // intentaría pintar un PDF como imagen.
  if (!categoriasDelTipo.includes(categoria)) {
    return {
      ok: false,
      mensaje: `Un archivo ${tipo} no puede ir en ${ETIQUETA_CATEGORIA[categoria]}.`,
    };
  }

  // Cero bytes pasa cualquier validación de tamaño máximo y no es un archivo.
  if (bytes <= 0) {
    return { ok: false, mensaje: "El archivo está vacío." };
  }

  if (bytes > TAMANIO_MAX) {
    return {
      ok: false,
      mensaje: `El archivo pesa ${Math.round(bytes / 1_048_576)} MB y el máximo son 50 MB.`,
    };
  }

  return { ok: true };
}

/**
 * Un nombre de archivo que se pueda guardar sin sorpresas.
 *
 * No es cosmética: el nombre llega del cliente y termina siendo parte de una
 * ruta. Lo que se quita y por qué:
 *
 * - **Las barras y los `..`**, que son el vector de recorrido de rutas. Un
 *   `../../otro-proyecto/x.pdf` escribiría fuera de su carpeta.
 * - **Los caracteres de control y los no imprimibles**, que rompen cabeceras
 *   HTTP cuando el archivo se sirve con `Content-Disposition`.
 * - **Los acentos y espacios** se conservan tal cual en el nombre visible —es el
 *   nombre que el cliente reconoce— pero no se usan para la ruta: para eso está
 *   `rutaDeStorage()`, que ni siquiera mira el nombre.
 */
export function nombreSeguro(nombre: string): string {
  const limpio = nombre
    // Separadores de ruta de los dos mundos, y los puntos de subida.
    .replace(/[/\\]/g, "-")
    .replace(/\.{2,}/g, ".")
    // Control y DEL. Escritos con escapes y no literales para que se vean en
    // el diff: un carácter de control pegado en el código es invisible. (No
    // lleva `eslint-disable`: la regla `no-control-regex` no se queja de un
    // rango escrito así, y el disable sobrante era él mismo un aviso.)
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .trim();

  // Un nombre vacío después de limpiar significa que venía compuesto solo de
  // basura. No se inventa uno bonito: se dice que no sirve.
  if (!limpio) return "archivo";

  // Los sistemas de archivos y las cabeceras se atragantan mucho antes de 255.
  return limpio.slice(0, 120);
}

/**
 * Dónde vive el objeto dentro del bucket.
 *
 * 🚨 **La ruta NO contiene el nombre que mandó el cliente.** Se arma solo con
 * ids que genera el servidor, así que no hay nada que sanear: ni recorrido de
 * rutas, ni colisiones entre dos archivos que se llamen igual, ni un nombre con
 * PII del comprador quedando visible en una URL.
 *
 * El nombre original se guarda en la columna `nombre_archivo` y se usa solo para
 * mostrarlo y para el `Content-Disposition` de la descarga.
 *
 * El prefijo por proyecto y unidad no es seguridad —el bucket no tiene
 * políticas y el acceso lo decide el `Alcance`— pero hace que el contenido sea
 * navegable desde la consola de Supabase cuando haya que auditar algo.
 */
export function rutaDeStorage(
  proyectoId: string,
  unidadVentaId: string,
  documentoId: string,
  tipo: string,
): string {
  const extension = EXTENSION_POR_TIPO[tipo] ?? "bin";
  return `${proyectoId}/${unidadVentaId}/${documentoId}.${extension}`;
}

const EXTENSION_POR_TIPO: Record<string, string> = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

/** ¿La categoría admite imágenes? (Las que sí, las pintan como galería.) */
export function admiteImagenes(categoria: CategoriaMedio): boolean {
  return (TIPOS_PERMITIDOS["image/jpeg"] ?? []).includes(categoria);
}

const EXTENSIONES_DE_IMAGEN = [".jpg", ".png", ".webp"] as const;

/**
 * ¿El objeto guardado es una imagen? Se decide por la extensión de
 * `ruta_storage`, que la pone `rutaDeStorage()` a partir del MIME ya validado
 * — no por el nombre que trajo el usuario.
 */
export function esImagenGuardada(rutaStorage: string | null): boolean {
  const ruta = rutaStorage?.toLowerCase() ?? "";
  return EXTENSIONES_DE_IMAGEN.some((extension) => ruta.endsWith(extension));
}

/**
 * ¿El objeto guardado es un PDF? Mismo criterio que `esImagenGuardada()`: la
 * extensión la puso `rutaDeStorage()` a partir del MIME validado. Task 059.
 */
export function esPdfGuardado(rutaStorage: string | null): boolean {
  return (rutaStorage?.toLowerCase() ?? "").endsWith(".pdf");
}

/**
 * ¿Se puede servir en línea (sin forzar descarga)? Imágenes y PDF: el
 * navegador los pinta solos. Lo decide la ruta `…/archivo/[id]?ver=1` y la
 * página que firma en lote; un archivo que no sea ninguno de los dos solo se
 * descarga. Task 059.
 */
export function esArchivoServibleEnLinea(rutaStorage: string | null): boolean {
  return esImagenGuardada(rutaStorage) || esPdfGuardado(rutaStorage);
}

/**
 * Agrupa el expediente por categoría, **conservando el orden de `CATEGORIAS`** y
 * devolviendo también las vacías.
 *
 * Las vacías se devuelven a propósito: un expediente sin planos tiene que poder
 * decir "sin planos" con su botón de subir, no desaparecer. Una sección que no
 * existe no se puede llenar.
 */
export function agruparPorCategoria<T extends { categoria: CategoriaMedio }>(
  archivos: readonly T[],
): { categoria: CategoriaMedio; archivos: T[] }[] {
  return CATEGORIAS.map((categoria) => ({
    categoria,
    archivos: archivos.filter((a) => a.categoria === categoria),
  }));
}
