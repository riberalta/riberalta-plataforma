import assert from "node:assert/strict";

import {
  esRutaDeProyecto,
  ligaDeMetadata,
  rutaDeStorageDeProyecto,
  TIPO_INGESTA_POR_LIGA,
  validarDocumentoDeProyecto,
} from "./documentos.ts";

/** Pruebas de las reglas de documentos de proyecto — task 060. `npm run pruebas:documentos` */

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

console.log("Documentos de proyecto (task 060)");

const P = "11111111-1111-4111-8111-111111111111";
const D = "22222222-2222-4222-8222-222222222222";

igual("un PDF de 1 MB pasa", { ok: true }, validarDocumentoDeProyecto("application/pdf", 1_048_576));
igual("una foto JPG pasa (licencia fotografiada)", { ok: true }, validarDocumentoDeProyecto("image/jpeg", 10));
igual("🚨 un Excel no pasa: esto no es la ingesta", false, validarDocumentoDeProyecto("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", 10).ok);
igual("🚨 un HTML disfrazado no pasa", false, validarDocumentoDeProyecto("text/html", 10).ok);
igual("vacío no pasa", false, validarDocumentoDeProyecto("application/pdf", 0).ok);
igual("más de 50 MB no pasa", false, validarDocumentoDeProyecto("application/pdf", 52_428_801).ok);

igual("ruta: {proyecto}/proyecto/{uuid}.pdf, sin el nombre del usuario", `${P}/proyecto/${D}.pdf`, rutaDeStorageDeProyecto(P, D, "application/pdf"));
igual("ruta de una imagen", `${P}/proyecto/${D}.jpg`, rutaDeStorageDeProyecto(P, D, "image/jpeg"));
igual("esRutaDeProyecto reconoce la suya", true, esRutaDeProyecto(`${P}/proyecto/${D}.pdf`));
igual("🚨 y NO la del expediente de unidad ({p}/{u}/{doc}.pdf)", false, esRutaDeProyecto(`${P}/${D}/${D}.pdf`));
igual("ni la de la ingesta ({p}/{doc}.xlsx)", false, esRutaDeProyecto(`${P}/${D}.xlsx`));
igual("ni null", false, esRutaDeProyecto(null));

igual("tipo de ingesta por liga", { licencia: "pdf_licencia", contrato_obra: "pdf_contrato" }, TIPO_INGESTA_POR_LIGA);

igual("metadata válida", { liga: "licencia", liga_id: D }, ligaDeMetadata({ liga: "licencia", liga_id: D, origen: "carga" }));
igual("metadata con liga desconocida → null", null, ligaDeMetadata({ liga: "unidad", liga_id: D }));
igual("metadata sin id → null", null, ligaDeMetadata({ liga: "licencia" }));
igual("metadata que no es objeto → null", null, ligaDeMetadata("x"));
igual("metadata del expediente ({origen: expediente}) → null", null, ligaDeMetadata({ origen: "expediente" }));

if (fallas > 0) {
  console.error(`\n${fallas} prueba(s) fallaron.`);
  process.exit(1);
}
console.log("  Todas las pruebas de documentos pasan.");
