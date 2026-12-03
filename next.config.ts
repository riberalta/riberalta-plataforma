import type { NextConfig } from "next";
import { TAMANIO_MAX } from "./lib/expediente";

const nextConfig: NextConfig = {
  experimental: {
    serverActions: {
      /**
       * 🚨 Sin esta línea, el expediente prometía 50 MB y aceptaba 1 MB.
       *
       * Next corta el cuerpo de una Server Action en `1 MB` por defecto
       * (`next/dist/server/app-render/action-handler.js`, `defaultBodySizeLimit`)
       * y lo hace **antes** de que la acción exista: el archivo nunca llega a
       * `subirAlExpediente()`, así que `validarArchivo()` nunca corre y el
       * mensaje que se escribió para este caso —"pesa N MB y el máximo son
       * 50"— no se puede pintar. Lo que el usuario veía era el `error.tsx` de
       * la unidad diciendo que falló la consulta de su composición: un mensaje
       * falso, que es peor que uno feo.
       *
       * Toda foto de celular y todo PDF de plano caen por encima de 1 MB, así
       * que el defecto afectaba al caso normal, no al extremo.
       *
       * Se toma de `lib/expediente.ts` en vez de repetir el número: el límite
       * del bucket (`db/storage/crear_bucket.sh`) ya está en un segundo lugar
       * por una razón —lo aplica Supabase aunque la aplicación se equivoque—,
       * y un tercero sin razón es cómo empiezan a desincronizarse.
       */
      bodySizeLimit: TAMANIO_MAX,
    },
  },
};

export default nextConfig;
