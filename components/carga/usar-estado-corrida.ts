"use client";

import { useEffect, useState } from "react";
import { consultarEstadoCorrida } from "@/app/actions/ingesta";
import type { CorridaConDocumento } from "@/lib/queries/ingesta";

const INTERVALO_MS = 3_000;

function enProceso(estado: CorridaConDocumento["estado"] | undefined): boolean {
  return estado === "pendiente" || estado === "extrayendo";
}

/**
 * El estado en vivo de una corrida — task 022 B.4.
 *
 * ---------------------------------------------------------------------------
 * Cuándo pregunta, y cuándo se calla
 * ---------------------------------------------------------------------------
 * En cuanto `corridaId` cambia (una subida nueva la reemplaza, o el servidor
 * mandó otro id tras revalidar), pregunta de inmediato — sembrado mientras
 * tanto con `corridaInicial` cuando coincide, para no mostrar un hueco en
 * blanco en la primera carga de la página.
 *
 * El polling de 3 s **solo corre mientras el estado es `pendiente` o
 * `extrayendo`**: en cualquier otro (`en_revision`, `promovida`, `rechazada`,
 * `error`) el pipeline ya no se mueve solo — seguir preguntando cada 3 s ahí
 * sería ruido contra la base sin que nada vaya a cambiar. Y se calla también
 * con `document.hidden`: nadie necesita el estado de una pestaña que no está
 * mirando, y es una llamada al servidor menos por pestaña olvidada abierta.
 *
 * ---------------------------------------------------------------------------
 * Por qué el efecto de polling depende de `activo` y no de `corrida` entero
 * ---------------------------------------------------------------------------
 * Si dependiera del objeto `corrida` completo, cada respuesta del polling
 * —que llama `setCorrida()`— crearía una referencia nueva y reiniciaría el
 * `setInterval` en cada vuelta: seguiría funcionando, pero de forma menos
 * predecible. Con `corridaId` y `activo` (dos primitivos) el efecto solo se
 * reinicia cuando de verdad cambia algo que le importa: el id, o que el
 * estado cruce la frontera entre "en proceso" y "terminal".
 */
export function useEstadoCorrida(
  proyectoId: string,
  corridaId: string | null,
  corridaInicial: CorridaConDocumento | null,
): CorridaConDocumento | null {
  const [corrida, setCorrida] = useState<CorridaConDocumento | null>(
    corridaId && corridaId === corridaInicial?.id ? corridaInicial : null,
  );

  // Task 026: cuando `corridaId` cambia (la tarjeta se resincronizó con el
  // servidor, o una subida nueva), no se muestra la corrida anterior ni un
  // hueco mientras llega la consulta: se siembra con `corridaInicial` si es
  // la misma, o con nada. Mismo patrón de estado derivado de props que en
  // `TarjetaModulo`; el efecto de abajo sigue trayendo el estado fresco.
  const [idPrevio, setIdPrevio] = useState(corridaId);
  if (idPrevio !== corridaId) {
    setIdPrevio(corridaId);
    setCorrida(corridaId && corridaId === corridaInicial?.id ? corridaInicial : null);
  }

  // Refresco inmediato al cambiar de corrida — cubre tanto "el servidor
  // mandó un id distinto" como "se acaba de crear una corrida nueva por una
  // subida", sin esperar al primer tick del polling de abajo.
  //
  // Sin rama para `!corridaId`: si vuelve a `null` (task 026: el servidor
  // dejó de tener corrida vigente para el módulo tras un descarte), el bloque
  // de estado derivado de arriba ya puso `corrida` en `null` durante el
  // render, así que no hace falta un `setCorrida(null)`
  // síncrono dentro del efecto — el `useState` de arriba ya lo sembró en
  // `null` para ese caso. Un `setState` síncrono en el cuerpo de un efecto
  // es justo el patrón que `react-hooks/set-state-in-effect` rechaza.
  useEffect(() => {
    if (!corridaId) return;

    let cancelado = false;
    consultarEstadoCorrida(proyectoId, corridaId).then((actual) => {
      if (!cancelado) setCorrida(actual);
    });
    return () => {
      cancelado = true;
    };
  }, [proyectoId, corridaId]);

  const activo = Boolean(corridaId) && enProceso(corrida?.estado);

  useEffect(() => {
    if (!activo || !corridaId) return;

    const id = setInterval(() => {
      if (document.hidden) return;
      consultarEstadoCorrida(proyectoId, corridaId).then((actual) => {
        if (actual) setCorrida(actual);
      });
    }, INTERVALO_MS);

    return () => clearInterval(id);
  }, [proyectoId, corridaId, activo]);

  return corrida;
}
