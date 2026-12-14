import { puedeAdministrar, puedeOperar, type RolProyecto } from "@/lib/permisos";
import type { RolOrganizacion } from "@/lib/usuario";

export type ItemNavegacion = {
  etiqueta: string;
  href: string;
  contador?: number;
};

export type GrupoNavegacion = {
  etiqueta: "PROYECTO" | "ORGANIZACIÓN";
  items: ItemNavegacion[];
};

export type Contadores = {
  carga?: number;
  licencias?: number;
};

/** Qué módulos opcionales tiene el proyecto (hoy: la fachada, task 066). */
export type ModulosDelProyecto = {
  /** El proyecto tiene geometría de fachada cargada. */
  fachada?: boolean;
};

/**
 * Arma el menú para un usuario y un proyecto.
 *
 * Se ejecuta en el servidor, con la conexión del usuario. Nunca se manda la
 * lista completa al navegador para esconderla con un condicional de React.
 *
 * **El menú no es autorización.** Que un enlace no exista es higiene, no
 * seguridad: RLS y la comprobación de cada página son la frontera real.
 */
export function navegacionPara(
  proyectoId: string,
  rolProyecto: RolProyecto,
  rolOrganizacion: RolOrganizacion,
  contadores: Contadores = {},
  modulos: ModulosDelProyecto = {},
): GrupoNavegacion[] {
  const base = `/proyectos/${proyectoId}`;
  const opera = puedeOperar(rolProyecto, rolOrganizacion);

  // Carga va primero para quien opera: es su pantalla de trabajo diaria.
  const carga: ItemNavegacion[] = opera
    ? [
        {
          etiqueta: "Carga",
          href: `${base}/carga`,
          // Un contador en cero no se pinta.
          contador: contadores.carga || undefined,
        },
      ]
    : [];

  // Visibles para supervisor y para usuario: ambos leen los módulos financieros.
  const consulta: ItemNavegacion[] = [
    { etiqueta: "Resumen", href: base },
    // Task 065: la ficha (datos declarados con su cita, estatus de pipeline y
    // "lo que falta"). Para todos los que ven el proyecto; editar es otra cosa.
    { etiqueta: "Ficha", href: `${base}/ficha` },
    // Task 024 (carta §03.6): renglón propio del submenú del proyecto, al
    // mismo nivel que Inventario o Cobranza — `capa_de_inteligencia.md`,
    // decisión 2. Aquí el `proyectoId` ya viene verificado por la ruta.
    { etiqueta: "Asistente", href: `${base}/asistente` },
    { etiqueta: "Proforma", href: `${base}/proforma` },
    { etiqueta: "Inventario", href: `${base}/inventario` },
    // Task 066: solo si el proyecto tiene geometría; sin ella la pantalla sería un estado vacío.
    ...(modulos.fachada ? [{ etiqueta: "Fachada", href: `${base}/fachada` }] : []),
    { etiqueta: "Cobranza", href: `${base}/cobranza` },
    { etiqueta: "Egresos", href: `${base}/egresos` },
    { etiqueta: "Flujo", href: `${base}/flujo` },
    { etiqueta: "Capital", href: `${base}/capital` },
    { etiqueta: "Tesorería", href: `${base}/tesoreria` },
    {
      etiqueta: "Licencias",
      href: `${base}/licencias`,
      contador: contadores.licencias || undefined,
    },
    { etiqueta: "Obra", href: `${base}/obra` },
  ];

  // Trazabilidad acompaña a la carga: sirve para auditar lo que uno promovió.
  const trazabilidad: ItemNavegacion[] = opera
    ? [{ etiqueta: "Trazabilidad", href: `${base}/trazabilidad` }]
    : [];

  const grupos: GrupoNavegacion[] = [
    { etiqueta: "PROYECTO", items: [...carga, ...consulta, ...trazabilidad] },
  ];

  if (puedeAdministrar(rolOrganizacion)) {
    grupos.push({
      etiqueta: "ORGANIZACIÓN",
      items: [
        { etiqueta: "Equipo", href: "/organizacion/equipo" },
        { etiqueta: "Catálogos", href: "/organizacion/catalogos" },
        {
          etiqueta: "Instrucciones del asistente",
          href: "/organizacion/asistente-instrucciones",
        },
      ],
    });
  }

  return grupos;
}
