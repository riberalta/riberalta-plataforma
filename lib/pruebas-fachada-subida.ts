import { evaluarGuardas, armarFila, esHostLocal, hostDe, parsearArgumentos } from "./fachada/subida.ts";
import { validarGeometria } from "./fachada/geometria.ts";

/**
 * Lo puro de `fachada:subir` — task 066, Fase 6 (vuelta 1): argumentos, guardas de
 * producción e idempotencia del armado de la fila. Hosts y datos sintéticos.
 *
 *   npm run pruebas:fachada-subida
 */

let fallas = 0;
function afirmar(descripcion: string, condicion: boolean): void {
  if (condicion) {
    console.log(`  ✓ ${descripcion}`);
    return;
  }
  fallas += 1;
  console.log(`  ✗ ${descripcion}`);
}

const BASE = ["g.json", "proy"];
const ok = (a: string[]) => parsearArgumentos(a).ok;

console.log("\n  Argumentos");
afirmar("forma mínima válida", ok(BASE));
afirmar("--simular --medios x --org o --permitir-cruce válidos", ok([...BASE, "--simular", "--medios", "x", "--org", "o", "--permitir-cruce"]));
afirmar("--simulr (typo) se rechaza", !ok([...BASE, "--simulr"]));
afirmar("--medios=x se rechaza", !ok([...BASE, "--medios=x"]));
afirmar("--org=x se rechaza", !ok([...BASE, "--org=x"]));
afirmar("--medios sin valor se rechaza", !ok([...BASE, "--medios"]));
afirmar("--confirmar-produccion sin host se rechaza", !ok([...BASE, "--confirmar-produccion"]));
afirmar("--confirmar-produccion= vacío se rechaza", !ok([...BASE, "--confirmar-produccion="]));
afirmar("falta el proyecto", !ok(["g.json"]));
afirmar("argumento de más", !ok([...BASE, "otro"]));
{
  const r = parsearArgumentos([...BASE, "--confirmar-produccion=A.Ejemplo.test", "--confirmar-produccion=b.ejemplo.test"]);
  afirmar("--confirmar-produccion=<host> se acumula en minúsculas", r.ok && r.valor.confirmados.join(",") === "a.ejemplo.test,b.ejemplo.test");
}

console.log("\n  Hosts");
afirmar("localhost, 127.0.0.1, [::1] y *.localhost son locales", ["localhost", "127.0.0.1", "::1", "app.localhost"].every(esHostLocal));
afirmar("otro host no es local", !esHostLocal("db.ejemplo.test") && !esHostLocal("localhost.ejemplo.test"));
afirmar("hostDe lee la URL de Postgres y la de IPv6", hostDe("postgres://u:p@Db.Ejemplo.test:5432/x") === "db.ejemplo.test" && hostDe("http://[::1]:54321") === "::1");

console.log("\n  Guardas de producción");
const LOCAL_DB = "postgres://postgres:x@localhost:55432/riberalta";
const LOCAL_SB = "http://127.0.0.1:54321";
const REMOTA_DB = "postgres://u:p@db.ejemplo.test:5432/x";
const REMOTO_SB = "https://falso.ejemplo.test";
const g = (databaseUrl: string | undefined, supabaseUrl: string | undefined, subeMedios: boolean, confirmados: string[] = []) =>
  evaluarGuardas({ databaseUrl, supabaseUrl, subeMedios, confirmados });
afirmar("sin DATABASE_URL falla", !g(undefined, undefined, false).ok);
afirmar("todo local pasa sin confirmar", g(LOCAL_DB, LOCAL_SB, true).ok);
afirmar("sin medios, el Supabase remoto no importa", g(LOCAL_DB, REMOTO_SB, false).ok);
afirmar("base local + Supabase remoto con medios: inconsistencia, aun confirmado", !g(LOCAL_DB, REMOTO_SB, true, ["falso.ejemplo.test"]).ok);
{
  const r = g(LOCAL_DB, REMOTO_SB, true, ["falso.ejemplo.test"]);
  afirmar("…y el mensaje lo dice", !r.ok && r.error.includes("Inconsistencia"));
}
afirmar("base remota sin confirmar falla", !g(REMOTA_DB, undefined, false).ok);
afirmar("base remota con otro host confirmado falla", !g(REMOTA_DB, undefined, false, ["otrohost"]).ok);
afirmar("base remota con su host confirmado pasa (con aviso)", (() => { const r = g(REMOTA_DB, undefined, false, ["db.ejemplo.test"]); return r.ok && r.avisos.length === 1; })());
afirmar("base remota + Supabase remoto distinto: falta confirmar el de Storage", !g(REMOTA_DB, REMOTO_SB, true, ["db.ejemplo.test"]).ok);
afirmar("…y con los dos confirmados pasa", g(REMOTA_DB, REMOTO_SB, true, ["db.ejemplo.test", "falso.ejemplo.test"]).ok);
afirmar("base remota + Supabase local con medios: inconsistencia", !g(REMOTA_DB, LOCAL_SB, true, ["db.ejemplo.test"]).ok);
afirmar("con medios y sin NEXT_PUBLIC_SUPABASE_URL falla", !g(LOCAL_DB, undefined, true).ok);

console.log("\n  Armado de la fila (idempotencia)");
const geo = validarGeometria({
  version: 1,
  niveles: [{ nivel: 1 }],
  cuerpos: [{ id: "X", nombre: "Torre X" }],
  unidades: { U1: { cuerpo: "X", nivel: 1 } },
});
if (!geo.ok) throw new Error("fixture inválido");
const bytes = new TextEncoder().encode('{"version":1}');
const entrada = { geometria: geo.geometria, bytesDelArchivo: bytes, nombreArchivo: "g.json", mediosSubidos: ["fachada/a.jpg"], fuenteRefPrevio: null, fecha: "2026-01-01T00:00:00.000Z" };
const f1 = armarFila(entrada);
const f2 = armarFila({ ...entrada });
afirmar("dos armados iguales dan el mismo payload", JSON.stringify(f1) === JSON.stringify(f2));
afirmar("y el mismo sha256", f1.fuenteRef.sha256 === f2.fuenteRef.sha256 && /^[0-9a-f]{64}$/.test(f1.fuenteRef.sha256));
afirmar("otros bytes dan otro sha256", armarFila({ ...entrada, bytesDelArchivo: new TextEncoder().encode("{}") }).fuenteRef.sha256 !== f1.fuenteRef.sha256);
afirmar("fecha ISO en el fuente_ref", f1.fuenteRef.fecha === "2026-01-01T00:00:00.000Z");
afirmar("sin medios subidos se conserva el medios previo", armarFila({ ...entrada, mediosSubidos: null, fuenteRefPrevio: { medios: ["fachada/previo.jpg"] } }).fuenteRef.medios.join() === "fachada/previo.jpg");
afirmar("sin medios subidos ni previo, queda vacío", armarFila({ ...entrada, mediosSubidos: null, fuenteRefPrevio: null }).fuenteRef.medios.length === 0);
afirmar("con medios subidos, reemplazan al previo", armarFila({ ...entrada, fuenteRefPrevio: { medios: ["fachada/previo.jpg"] } }).fuenteRef.medios.join() === "fachada/a.jpg");

console.log(fallas === 0 ? "\n  Las pruebas de fachada:subir pasan.\n" : `\n  ${fallas} falla(s).\n`);
if (fallas > 0) process.exitCode = 1;
