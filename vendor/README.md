# `vendor/` — dependencias que no vienen de npm

Hoy hay una sola, y está aquí por una razón concreta que conviene no olvidar.

---

## `xlsx-0.20.3.tgz` — SheetJS

| | |
|---|---|
| **Procedencia** | `https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz` |
| **SHA-256** | `8dc73fc3b00203e72d176e85b50938627c7b086e607c682e8d3c22c02bb99fe8` |
| **Descargado** | 12-ago-2026 |
| **Task** | 009, Fase 2 |

### Por qué SheetJS y no otra

Es **la única librería de JavaScript que abre los cuatro formatos** que la zona
de carga acepta. Medido el 12-ago-2026 contra archivos reales del cliente:

| | `.xlsx` | `.xlsb` | `.xls` |
|---|---|---|---|
| **SheetJS 0.20.3** | ✅ 9 hojas | ✅ 9 hojas | ✅ 2 hojas |
| **ExcelJS 4.4.0** | ✅ | 🚨 **0 hojas, sin lanzar** | ❌ lanza |

ExcelJS no se descartó por no soportar `.xlsb`, sino **por cómo no lo soporta**:
devuelve un libro con cero hojas y no falla. Dentro de una corrida de ingesta eso
es una carga que termina "bien" y no importa nada — el modo de falla callado que
este proyecto persigue en todas partes.

### 🚨 Por qué el tarball está aquí y no una línea en `package.json`

**El paquete `xlsx` de npm está abandonado en la 0.18.5** (2022). SheetJS movió su
distribución a su propia CDN, y npm quedó con una versión que arrastra dos
advisories, una de ellas **high y con "No fix available"**:

- `GHSA-4r6h-8v6p-xvw6` — Prototype Pollution **al parsear archivos**
- `GHSA-5pgg-2g8v-p4x9` — ReDoS

La primera no es teórica para nosotros: parsear archivos que sube alguien más es
literalmente lo que hace el task 009. Con la 0.20.3 esas dos desaparecen del
`npm audit`, y las que quedan en el repo son de `drizzle-kit` (esbuild, solo de
desarrollo).

Y el tarball se versiona **en vez de apuntar `package.json` a la URL de la CDN**
porque apuntar a la URL no compra nada: cada `npm ci` de Vercel seguiría
dependiendo de que `cdn.sheetjs.com` esté arriba el día que haya que desplegar.
Con el archivo en el repo, `package.json` dice `file:vendor/xlsx-0.20.3.tgz` y el
build no sale a internet por él. Verificado con `npm ci --omit=dev` en una copia
limpia: resuelve 0.20.3 y reporta **0 vulnerabilidades**.

**El costo asumido, dicho completo:** son ~2.4 MB versionados, y `npm audit` y
Dependabot **no vigilan una dependencia por archivo** como vigilan una de npm. O
sea que enterarse de una vulnerabilidad nueva de SheetJS es responsabilidad
nuestra, no de la herramienta. Por eso está escrito aquí y no solo en el
`package.json`.

### Cómo subir de versión

No es `npm update`: hay que hacerlo a mano, y a propósito.

```bash
# 1. Ver qué versión hay:  https://cdn.sheetjs.com/
curl -sSL -o vendor/xlsx-<nueva>.tgz https://cdn.sheetjs.com/xlsx-<nueva>/xlsx-<nueva>.tgz

# 2. Anotar el SHA-256 en este archivo, junto con la fecha
shasum -a 256 vendor/xlsx-<nueva>.tgz

# 3. Apuntar package.json al tarball nuevo y borrar el viejo
npm i ./vendor/xlsx-<nueva>.tgz && rm vendor/xlsx-<vieja>.tgz

# 4. Probar que sigue abriendo LOS TRES formatos, no solo .xlsx.
#    Una versión que rompa .xlsb rompe la ingesta del cliente en silencio.
npm run pruebas:libro

# 5. Batería completa
npm run typecheck && npm run lint && npm run build
```
