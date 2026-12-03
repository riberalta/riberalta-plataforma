import "server-only";

import { crearClienteServicio } from "@/lib/supabase/server";

/**
 * Firma en lote las imágenes que una página ya autorizó — task 049.
 *
 * Antes, cada `<img>` apuntaba a una ruta propia (`…/archivo/[id]?ver=1`,
 * `/proyectos/[id]/portada`, `/proyectos/[id]/mosaico`) que, **por imagen**,
 * pasaba por el middleware (valida la sesión contra Supabase), leía perfil y
 * proyectos, y firmaba. Una ficha con 16 imágenes eran 16 de esas cadenas en
 * paralelo; si cualquiera fallaba o tardaba en ese instante (sesión
 * renovándose, arranque en frío, límite de Supabase), esa imagen salía rota.
 * Alex lo vio intermitente: "a veces sí salen las fotos y a veces no".
 *
 * Ahora la página —que ya comprobó el alcance al consultar los archivos—
 * firma todas las rutas en **una** llamada (`createSignedUrls`) y el `<img>`
 * va directo a Storage. La autorización no se debilita: solo se firma lo que
 * la consulta acotada por `Alcance` devolvió, y la URL caduca.
 *
 * Si la firma falla, devuelve un mapa vacío y la pantalla cae a la ruta de
 * siempre: nunca peor que antes.
 */

/** Una hora: cubre una sesión normal de revisión con la pestaña abierta. */
export const VIDA_DE_FIRMA_EN_PAGINA = 3600;

/**
 * Task 049 (2): firmar de nuevo en cada render daba una URL distinta cada vez,
 * así que al regresar al resumen el navegador volvía a bajar el render
 * completo y la foto tardaba en aparecer. Se reutiliza la misma firma mientras
 * le queden al menos 20 minutos: misma URL → el navegador usa su copia.
 * Memoria del proceso (cada instancia tiene la suya); no guarda nada sensible
 * más allá de lo que ya viaja a la página.
 */
const MARGEN_MINIMO_MS = 20 * 60 * 1000;
const firmasVigentes = new Map<string, { url: string; vence: number }>();

export async function firmarRutas(
  rutas: readonly (string | null | undefined)[],
): Promise<Record<string, string>> {
  const unicas = [...new Set(rutas.filter((r): r is string => !!r))];
  if (unicas.length === 0) return {};
  const ahora = Date.now();
  const firmadas: Record<string, string> = {};
  const porFirmar: string[] = [];
  for (const ruta of unicas) {
    const vigente = firmasVigentes.get(ruta);
    if (vigente && vigente.vence - ahora > MARGEN_MINIMO_MS) firmadas[ruta] = vigente.url;
    else porFirmar.push(ruta);
  }
  if (porFirmar.length === 0) return firmadas;
  try {
    const supabase = await crearClienteServicio();
    const { data, error } = await supabase.storage
      .from("expedientes")
      .createSignedUrls(porFirmar, VIDA_DE_FIRMA_EN_PAGINA);
    if (error || !data) {
      console.error("[firmas] no se pudieron firmar las imágenes", error);
      return firmadas;
    }
    const vence = ahora + VIDA_DE_FIRMA_EN_PAGINA * 1000;
    for (const fila of data) {
      if (fila.path && fila.signedUrl && !fila.error) {
        firmadas[fila.path] = fila.signedUrl;
        firmasVigentes.set(fila.path, { url: fila.signedUrl, vence });
      }
    }
    return firmadas;
  } catch (falla) {
    console.error("[firmas] falla al firmar", falla);
    return firmadas;
  }
}
