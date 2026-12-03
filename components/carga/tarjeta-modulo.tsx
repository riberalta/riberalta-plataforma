"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { reencolarCorrida, type ResultadoSubida } from "@/app/actions/ingesta";
import { Badge } from "@/components/ui/badge";
import { Boton } from "@/components/ui/boton";
import { BotonDescartar } from "@/components/carga/boton-descartar";
import { DialogoDuplicado } from "@/components/carga/dialogo-duplicado";
import { DialogoLayoutNoReconocido } from "@/components/carga/dialogo-layout-no-reconocido";
import { ETIQUETA_ESTADO_TARJETA, VARIANTE_ESTADO_TARJETA } from "@/components/carga/estado-tarjeta";
import { ZonaArrastre } from "@/components/carga/zona-arrastre";
import { useEstadoCorrida } from "@/components/carga/usar-estado-corrida";
import {
  esLayoutNoReconocido,
  estadoDeTarjeta,
  puedeDescartarse,
  type InfoModuloCarga,
} from "@/lib/carga";
import { formatoFechaHora } from "@/lib/formato";
import type { CorridaConDocumento } from "@/lib/queries/ingesta";

/**
 * Una tarjeta de módulo de la zona de carga — task 009 §9, task 022 B.3/B.4.
 *
 * Cinco estados (`lib/carga.ts::EstadoTarjeta`) más un sexto implícito para
 * los siete módulos sin perfil todavía (`info.disponible === false`), que se
 * pintan sobrios y sin zona de arrastre — task 009 Task 3.6: "Presupuesto
 * dice la consecuencia; Obra, Terreno y Contratos van sobrios porque no
 * bloquean nada del milestone".
 *
 * Task 063: la página de Carga ya solo pasa módulos `disponible`, así que la
 * rama apagada no se pinta hoy. Se queda por si un módulo se apaga otra vez.
 *
 * Orquesta tres piezas que no se conocen entre sí: `ZonaArrastre` (sube y
 * decide si hay duplicado), `useEstadoCorrida` (mantiene viva la corrida
 * mientras procesa) y los dos diálogos de B.5. Esta tarjeta es la única que
 * sabe que las tres hablan de la misma corrida.
 */

function BotonReintentar({
  proyectoId,
  corridaId,
}: {
  proyectoId: string;
  corridaId: string;
}) {
  const [pendiente, iniciar] = useTransition();
  const [mensaje, setMensaje] = useState<string | null>(null);

  return (
    <div className="mt-2">
      <Boton
        variante="secundario"
        disabled={pendiente}
        onClick={() =>
          iniciar(async () => {
            const resultado = await reencolarCorrida(proyectoId, corridaId);
            setMensaje(resultado.ok ? null : resultado.mensaje);
          })
        }
      >
        {pendiente ? "Reintentando…" : "Reintentar"}
      </Boton>
      {mensaje && (
        <p role="alert" className="mt-1 text-nota text-danger">
          {mensaje}
        </p>
      )}
    </div>
  );
}

export function TarjetaModulo({
  proyectoId,
  info,
  corridaInicial,
  puedeOperar,
}: {
  proyectoId: string;
  info: InfoModuloCarga;
  corridaInicial: CorridaConDocumento | null;
  puedeOperar: boolean;
}) {
  const router = useRouter();
  const [corridaId, setCorridaId] = useState(corridaInicial?.id ?? null);

  // 🚨 Task 026, encontrado en navegador real: `corridaId` se sembraba una
  // sola vez y nunca volvía a mirar `corridaInicial`. Tras descartar la
  // corrida, `router.refresh()` traía del servidor otra corrida como la
  // vigente del módulo (la tabla ya lo mostraba), pero la tarjeta seguía
  // pegada a la descartada. Se resincroniza cuando el servidor cambia de
  // opinión — y solo entonces: una corrida recién subida en esta sesión
  // sobrevive hasta que el servidor la reconozca como la vigente. Patrón de
  // "derivar estado de props" de React (setState durante el render con un
  // guardado de cambio), no un efecto: `react-hooks/set-state-in-effect`.
  const idInicial = corridaInicial?.id ?? null;
  const [idInicialPrevio, setIdInicialPrevio] = useState(idInicial);
  if (idInicial !== idInicialPrevio) {
    setIdInicialPrevio(idInicial);
    setCorridaId(idInicial);
  }

  const corrida = useEstadoCorrida(proyectoId, corridaId, corridaInicial);
  const estado = estadoDeTarjeta(corrida);

  const [duplicado, setDuplicado] = useState<
    { nombreArchivo: string; corridaId: string | null } | null
  >(null);

  // 🚨 Task 026: el diálogo de layout no reconocido solo se abre para una
  // corrida que nació en ESTA sesión (`alSubir()` la registra aquí). Antes
  // se abría para cualquier corrida que llegara del servidor en ese estado —
  // y el candado que evitaba reabrirlo (`layoutYaAvisado`, más abajo) vive
  // en memoria de la visita, así que **cada** entrada a `/carga` de San
  // Jerónimo volvía a mostrarlo por el CSV de prueba del 2-sep-2026. Una
  // corrida histórica en ese estado se dice con texto y un botón "Descartar",
  // no con un modal que interrumpe.
  const [corridaSubidaAqui, setCorridaSubidaAqui] = useState<string | null>(null);

  // Evita reabrir el diálogo para la misma corrida si el usuario ya lo cerró
  // — el polling sigue devolviendo el mismo estado terminal una vez que se
  // detiene, y sin esto cada respuesta lo reabriría.
  const layoutYaAvisado = useRef<string | null>(null);
  const [layoutAbierto, setLayoutAbierto] = useState(false);

  useEffect(() => {
    if (!corrida || !esLayoutNoReconocido(corrida)) return;
    if (corrida.id !== corridaSubidaAqui) return;
    if (layoutYaAvisado.current === corrida.id) return;
    layoutYaAvisado.current = corrida.id;
    setLayoutAbierto(true);
  }, [corrida, corridaSubidaAqui]);

  // Task 026 Fase 2: cuando la corrida cruza de "en proceso" a un estado
  // terminal, se refresca la ruta una vez. La tabla "Corridas recientes" es
  // un Server Component sin polling — sin esto decía "En proceso" mientras
  // la tarjeta ya decía "En revisión", hasta que alguien recargaba (hallazgo
  // menor del task 022 D). Un refresh por transición, no un polling más.
  const estadoAnterior = useRef<string | null>(null);
  useEffect(() => {
    const anterior = estadoAnterior.current;
    estadoAnterior.current = estado;
    if (anterior === "en_proceso" && estado !== "en_proceso") {
      router.refresh();
    }
  }, [estado, router]);

  function alSubir(resultado: ResultadoSubida) {
    if (!resultado.ok) return;
    if (resultado.duplicado) {
      setDuplicado({ nombreArchivo: resultado.nombreArchivo, corridaId: resultado.corridaId });
      return;
    }
    setCorridaSubidaAqui(resultado.corridaId);
    setCorridaId(resultado.corridaId);
  }

  // La corrida histórica que quedó en "formato no reconocido": llegó del
  // servidor, no de esta sesión, así que no hay modal — se explica en línea.
  const layoutHistorico =
    corrida !== null && esLayoutNoReconocido(corrida) && corrida.id !== corridaSubidaAqui;

  if (!info.disponible) {
    return (
      <article className="flex flex-col gap-1 rounded-card border bg-card p-4 opacity-70 shadow-[var(--shadow)]">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-titulo font-semibold">{info.etiqueta}</h3>
          <Badge texto={info.viaDocumento ? "Por documento" : "Próximamente"} variante={info.viaDocumento ? "revision" : "disponible"} />
        </div>
        <p className="text-nota text-muted-foreground">
          {info.consecuencia ?? "Todavía no hay un perfil de mapeo para este módulo."}
        </p>
      </article>
    );
  }

  const puedeSubir = puedeOperar && estado !== "en_proceso";

  return (
    <article className="tarjeta-premium elevable flex flex-col gap-3 rounded-card border bg-card p-4 shadow-[var(--shadow)]">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-titulo font-semibold">{info.etiqueta}</h3>
        <Badge
          texto={ETIQUETA_ESTADO_TARJETA[estado]}
          variante={VARIANTE_ESTADO_TARJETA[estado]}
        />
      </div>

      {corrida && (
        <p className="truncate text-nota text-muted-foreground" title={corrida.nombreArchivo}>
          {/*
            Enlace al detalle desde la tarjeta misma (4-sep-2026): Alex subió
            Mes 03, vio "En revisión" y no encontró por dónde entrar — el único
            enlace vivía en la tabla de abajo. Si él no lo encontró, la
            contadora tampoco.
          */}
          <Link
            href={`/proyectos/${proyectoId}/carga/${corrida.id}`}
            className="text-primary underline underline-offset-2 hover:no-underline"
          >
            {corrida.nombreArchivo}
          </Link>
          {" · "}
          {formatoFechaHora(corrida.terminadaEn ?? corrida.iniciadaEn)}
          {estado === "en_revision" && corrida.renglonesDuda > 0 && (
            <> · {corrida.renglonesDuda} renglón(es) en duda</>
          )}
        </p>
      )}

      {corrida && estado === "en_revision" && !layoutHistorico && (
        <Link
          href={`/proyectos/${proyectoId}/carga/${corrida.id}`}
          className="inline-flex min-h-9 items-center justify-center self-start rounded-[6px] border border-primary/35 bg-primary/10 px-3 text-dato font-medium text-primary transition-colors hover:bg-primary/18"
        >
          {/* Quien solo lee entra al detalle, pero no puede revisar ni
              promover: el copy no le promete lo que la página le va a negar
              (MEDIUM del code review de 029/030). */}
          {!puedeOperar
            ? "Ver detalle"
            : corrida.renglonesDuda > 0
              ? `Revisar ${corrida.renglonesDuda} renglón(es)`
              : "Ver impacto y promover"}
        </Link>
      )}

      {layoutHistorico && corrida && (
        <p className="rounded-[6px] border bg-elevated p-2 text-nota text-muted-foreground">
          No reconocimos el formato de este archivo
          {corrida.errorTexto ? ` — ${corrida.errorTexto}` : "."} Ningún dato
          se importó.
        </p>
      )}

      {puedeOperar && corrida && (estado === "error" || layoutHistorico) && (
        <div className="flex flex-wrap items-start gap-2">
          {estado === "error" && (
            <BotonReintentar proyectoId={proyectoId} corridaId={corrida.id} />
          )}
          {puedeDescartarse(corrida) && (
            <div className="mt-2">
              <BotonDescartar
                proyectoId={proyectoId}
                corridaId={corrida.id}
                nombreArchivo={corrida.nombreArchivo}
              />
            </div>
          )}
        </div>
      )}

      {!puedeOperar && (
        <p className="text-micro text-muted-foreground">
          Tu rol en la organización es de solo lectura, así que no puedes
          cargar archivos.
        </p>
      )}

      {puedeOperar && (
        <ZonaArrastre
          proyectoId={proyectoId}
          modulo={info.modulo}
          disabled={!puedeSubir}
          onResultado={alSubir}
        />
      )}

      <DialogoDuplicado
        abierto={duplicado !== null}
        onCerrar={() => setDuplicado(null)}
        nombreArchivo={duplicado?.nombreArchivo ?? ""}
        corridaId={duplicado?.corridaId ?? null}
      />

      <DialogoLayoutNoReconocido
        abierto={layoutAbierto}
        onCerrar={() => setLayoutAbierto(false)}
        nombreArchivo={corrida?.nombreArchivo ?? ""}
        motivo={corrida?.errorTexto ?? null}
      />
    </article>
  );
}
