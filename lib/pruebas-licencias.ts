import assert from "node:assert/strict";

import { estadoDeLicencia, ordenarLicencias } from "./licencias.ts";
import type { LicenciaConAlerta } from "./queries/lectura.ts";

/** `npm run pruebas:licencias` — task 060. */

let fallas = 0;
function igual<T>(nombre: string, esperado: T, obtenido: T): void {
  try {
    assert.deepEqual(obtenido, esperado);
    console.log(`  ✓ ${nombre}`);
  } catch (e) {
    fallas += 1;
    console.error(`  ✗ ${nombre}\n${e instanceof Error ? e.message : e}`);
  }
}

function lic(campos: Partial<LicenciaConAlerta> & { nombre: string }): LicenciaConAlerta {
  return {
    proyecto_id: "p",
    licencia_id: `id-${campos.nombre}`,
    dependencia: null,
    estatus: "no_iniciado",
    fecha_vencimiento: null,
    dias_restantes: null,
    responsable: null,
    alerta: "sin_fecha",
    documento_id: null,
    documento_nombre: null,
    ...campos,
  };
}

console.log("Licencias: orden y estado (task 060)");

igual("vigente → obtenida", "obtenida", estadoDeLicencia({ estatus: "vigente" }));
igual("vencida sigue siendo obtenida (ya existe, aunque haya que renovar)", "obtenida", estadoDeLicencia({ estatus: "vencida" }));
igual("por_vencer → obtenida", "obtenida", estadoDeLicencia({ estatus: "por_vencer" }));
igual("en_tramite → en_tramite", "en_tramite", estadoDeLicencia({ estatus: "en_tramite" }));
igual("no_iniciado → pendiente", "pendiente", estadoDeLicencia({ estatus: "no_iniciado" }));
igual("no_aplica → no_aplica", "no_aplica", estadoDeLicencia({ estatus: "no_aplica" }));

const entrada = [
  lic({ nombre: "Zeta pendiente" }),
  lic({ nombre: "Beta trámite", estatus: "en_tramite" }),
  lic({ nombre: "Alfa obtenida sin fecha", estatus: "vigente" }),
  lic({ nombre: "Gama obtenida vence lejos", estatus: "vigente", dias_restantes: 900, alerta: "vigente" }),
  lic({ nombre: "Delta obtenida vence pronto", estatus: "por_vencer", dias_restantes: 20, alerta: "por_vencer" }),
  lic({ nombre: "Alfa pendiente" }),
  lic({ nombre: "Alfa trámite", estatus: "en_tramite" }),
];
const copia = structuredClone(entrada);
igual(
  "🚨 obtenidas primero (vence antes arriba, sin fecha al final), luego trámite, luego pendientes; por nombre dentro de cada grupo",
  [
    "Delta obtenida vence pronto",
    "Gama obtenida vence lejos",
    "Alfa obtenida sin fecha",
    "Alfa trámite",
    "Beta trámite",
    "Alfa pendiente",
    "Zeta pendiente",
  ],
  ordenarLicencias(entrada).map((l) => l.nombre),
);
igual("ordenarLicencias no muta la entrada", copia, entrada);

if (fallas > 0) {
  console.error(`\n${fallas} prueba(s) fallaron.`);
  process.exit(1);
}
console.log("  Todas las pruebas de licencias pasan.");
