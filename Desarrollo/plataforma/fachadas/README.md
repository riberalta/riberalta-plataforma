# Geometrías de fachada

Aquí solo viven geometrías **sintéticas** (plantilla y prueba): `ejemplo-torres.json`.
Las geometrías reales de los proyectos viven en `Desarrollo/plataforma/salida/<proyecto>/fachada/`
(no se versionan: las cotas y el polígono del predio permiten reconstruir datos del proyecto).

Se suben con `DATABASE_URL=… npm run fachada:subir -- <json> <proyecto> --simular`
(ver el encabezado de `lib/subir-fachada.ts`). El formato y el validador están en
`lib/fachada/geometria.ts`; `npm run pruebas:fachadas` valida todos los JSON de esta carpeta.
