import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import type { ClaseVisual } from "@/lib/fachada/capas";
import { arbolesDe, callesDe, sueloDe } from "@/lib/fachada/contexto-3d";
import type { ContextoGeo } from "@/lib/fachada/geometria";
import type { CuerpoEscena } from "@/lib/fachada/vista";
import { ESTILO_CLASE } from "./capas";

export type EstiloEscena = { clase: ClaseVisual; avance: number | null };

export type Motor3D = {
  /** Repinta por la capa activa y resalta la seleccionada. */
  pintar: (estilos: Record<string, EstiloEscena>, seleccionada: string | null) => void;
  destruir: () => void;
};

/** ¿Este navegador tiene WebGL? Si no, se muestra el aviso en vez de la escena. */
export function soportaWebGL(): boolean {
  try {
    const c = document.createElement("canvas");
    const gl = c.getContext("webgl2") ?? c.getContext("webgl");
    if (!gl) return false;
    // Suelta el contexto de prueba: el navegador limita los contextos vivos.
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return true;
  } catch {
    return false;
  }
}

/** Una variable del tema (`--success`, "149 39% 55%") → THREE.Color, pasando por un canvas. */
function colorDelTema(variable: string): THREE.Color {
  const crudo = getComputedStyle(document.documentElement).getPropertyValue(variable).trim();
  const lienzo = document.createElement("canvas");
  lienzo.width = lienzo.height = 1;
  const ctx = lienzo.getContext("2d");
  if (!ctx || !crudo) return new THREE.Color(0x888888);
  ctx.fillStyle = `hsl(${crudo})`;
  ctx.fillRect(0, 0, 1, 1);
  const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
  return new THREE.Color().setRGB((r ?? 128) / 255, (g ?? 128) / 255, (b ?? 128) / 255, THREE.SRGBColorSpace);
}

type Malla = THREE.Mesh<THREE.BoxGeometry, THREE.MeshStandardMaterial>;

/**
 * La escena three.js de la fachada, fuera de React: se crea una vez por
 * geometría y React solo le dice qué pintar. Dibuja a demanda (al girar, al
 * cambiar el tamaño o los colores), no en un bucle continuo.
 */
export function crearMotor3D(
  host: HTMLElement,
  cuerpos: readonly CuerpoEscena[],
  contexto: ContextoGeo | undefined,
  alTocar: (clave: string) => void,
  /** La unidad bajo el cursor (o `null`) y la posición del cursor en la pantalla. */
  alSobre: (clave: string | null, x: number, y: number) => void,
): Motor3D | null {
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  } catch {
    return null;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  host.appendChild(renderer.domElement);
  // Un canvas no es enfocable ni lo lee un lector de pantalla: el alzado es el camino accesible.
  renderer.domElement.setAttribute("aria-hidden", "true");

  const escena = new THREE.Scene();
  escena.add(new THREE.AmbientLight(0xffffff, 1.6));
  const sol = new THREE.DirectionalLight(0xffffff, 2.2);
  sol.position.set(40, 80, 30);
  escena.add(sol);

  const camara = new THREE.PerspectiveCamera(35, 1, 0.5, 2000);
  const controles = new OrbitControls(camara, renderer.domElement);
  controles.maxPolarAngle = Math.PI * 0.49;

  const mallas = new Map<string, Malla>();
  const geometrias: THREE.BufferGeometry[] = [];
  const materiales: THREE.Material[] = [];
  for (const c of cuerpos) {
    const grupo = new THREE.Group();
    grupo.position.set(c.origen[0], 0, c.origen[1]);
    grupo.rotation.y = -THREE.MathUtils.degToRad(c.giro);
    for (const k of c.cajas) {
      const w = k.x[1] - k.x[0];
      const h = k.y[1] - k.y[0];
      const d = k.z[1] - k.z[0];
      // Una holgura chica entre unidades para leerlas una por una.
      const g = new THREE.BoxGeometry(Math.max(0.1, w - 0.15), Math.max(0.1, h - 0.15), Math.max(0.1, d - 0.15));
      const m = new THREE.MeshStandardMaterial({ transparent: true });
      const malla: Malla = new THREE.Mesh(g, m);
      malla.position.set(k.x[0] + w / 2, k.y[0] + h / 2, k.z[0] + d / 2);
      malla.userData = { clave: k.clave };
      const bordes = new THREE.LineSegments(
        new THREE.EdgesGeometry(g),
        new THREE.LineBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35 }),
      );
      malla.add(bordes);
      grupo.add(malla);
      geometrias.push(g, bordes.geometry);
      materiales.push(m, bordes.material);
      mallas.set(k.clave, malla);
    }
    escena.add(grupo);
  }

  escena.updateMatrixWorld(true);
  const limites = new THREE.Box3().setFromObject(escena);

  // ── Contexto: terreno, calles y arbolado (no entra al raycast: no está en `mallas`).
  // El punto [x, z] del plano va al mundo en (x, 0, z): es el mismo plano de `planta.x/z`
  // y `grupo.position.set(origen[0], 0, origen[1])`, sin inversión de ejes. El giro de un
  // cuerpo (`rotation.y = -giro`) equivale a la matriz del prototipo, así que predio y
  // torres quedan coherentes.
  const contextoGrupo = new THREE.Group();
  const ctxGeometrias: THREE.BufferGeometry[] = [];
  const ctxMateriales: THREE.Material[] = [];
  const ctxTexturas: THREE.Texture[] = [];
  escena.add(contextoGrupo);

  const suelo = sueloDe(
    contexto,
    limites.isEmpty() ? null : { x0: limites.min.x, x1: limites.max.x, z0: limites.min.z, z1: limites.max.z },
  );
  // Con niveles bajo banqueta el terreno va translúcido para no tapar los sótanos.
  const hayBajoBanqueta = !limites.isEmpty() && limites.min.y < -0.05;
  const terrenoMat = new THREE.MeshBasicMaterial({
    side: THREE.DoubleSide,
    ...(hayBajoBanqueta ? { transparent: true, opacity: 0.35, depthWrite: false } : {}),
  });
  const bordeMat = new THREE.LineBasicMaterial();
  ctxMateriales.push(terrenoMat, bordeMat);
  if (suelo.length >= 3) {
    // La forma se arma en (x, z) y se acuesta: (x, y, 0) → (x, 0, y).
    const terrenoGeo = new THREE.ShapeGeometry(new THREE.Shape(suelo.map(([x, z]) => new THREE.Vector2(x, z))));
    terrenoGeo.rotateX(Math.PI / 2);
    const terreno = new THREE.Mesh(terrenoGeo, terrenoMat);
    terreno.position.y = -0.02; // un poco bajo las cajas para no pelear profundidad
    const bordeGeo = new THREE.BufferGeometry().setFromPoints(suelo.map(([x, z]) => new THREE.Vector3(x, 0.01, z)));
    contextoGrupo.add(terreno, new THREE.LineLoop(bordeGeo, bordeMat));
    ctxGeometrias.push(terrenoGeo, bordeGeo);
    for (const [x, z] of suelo) limites.expandByPoint(new THREE.Vector3(x, 0, z));
  }

  const arboles = arbolesDe(contexto);
  const troncoMat = new THREE.MeshStandardMaterial({ roughness: 1 });
  const copaMat = new THREE.MeshStandardMaterial({ roughness: 1 });
  ctxMateriales.push(troncoMat, copaMat);
  if (arboles.length > 0) {
    const troncoGeo = new THREE.CylinderGeometry(0.25, 0.35, 1, 6);
    const copaGeo = new THREE.IcosahedronGeometry(1, 1);
    ctxGeometrias.push(troncoGeo, copaGeo);
    const troncos = new THREE.InstancedMesh(troncoGeo, troncoMat, arboles.length);
    const copas = new THREE.InstancedMesh(copaGeo, copaMat, arboles.length * 2);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const v = new THREE.Vector3();
    const e = new THREE.Vector3();
    arboles.forEach((a, i) => {
      const tronco = Math.max(0.5, a.alto - 2.6);
      troncos.setMatrixAt(i, m.compose(v.set(a.x, tronco / 2, a.z), q, e.set(1, tronco, 1)));
      copas.setMatrixAt(i * 2, m.compose(v.set(a.x, a.alto, a.z), q, e.set(a.radio, a.radio, a.radio)));
      // Una segunda copa más chica, desplazada, para que no sea una bola perfecta.
      const r2 = a.radio * 0.62;
      copas.setMatrixAt(i * 2 + 1, m.compose(v.set(a.x + a.radio * 0.55, a.alto + a.radio * 0.2, a.z + a.radio * 0.3), q, e.set(r2, r2, r2)));
      limites.expandByPoint(v.set(a.x - a.radio, 0, a.z - a.radio));
      limites.expandByPoint(v.set(a.x + a.radio * 1.2, a.alto + a.radio, a.z + a.radio * 1.2));
    });
    contextoGrupo.add(troncos, copas);
  }

  // Nombres de calle acostados sobre el terreno: solo texto, nunca cifras.
  const calles = callesDe(contexto).map((c) => {
    const lienzo = document.createElement("canvas");
    const ctx2d = lienzo.getContext("2d");
    const fuente = "700 72px system-ui, sans-serif";
    let ancho = 512;
    if (ctx2d) {
      ctx2d.font = fuente;
      ancho = Math.max(128, Math.ceil(ctx2d.measureText(c.nombre).width) + 40);
    }
    lienzo.width = ancho;
    lienzo.height = 100;
    const textura = new THREE.CanvasTexture(lienzo);
    textura.colorSpace = THREE.SRGBColorSpace;
    // Acostado sobre el suelo, el texto se ve en ángulo rasante: sin filtrado anisotrópico
    // los mipmaps lo borran por completo en la vista de conjunto.
    textura.anisotropy = renderer.capabilities.getMaxAnisotropy();
    // Alfa premultiplicado: el fondo transparente del lienzo es negro, y al promediar los
    // mipmaps sin premultiplicar la tinta se oscurece hasta perderse en modo oscuro.
    textura.premultiplyAlpha = true;
    const alto = 4;
    const geo = new THREE.PlaneGeometry((alto * ancho) / 100, alto);
    const mat = new THREE.MeshBasicMaterial({ map: textura, transparent: true, premultipliedAlpha: true, depthWrite: false });
    const malla = new THREE.Mesh(geo, mat);
    // Acostado (normal hacia arriba) y girado por el rumbo: el texto corre hacia (cos r, sin r) en (x, z).
    malla.rotation.order = "YXZ";
    malla.rotation.x = -Math.PI / 2;
    malla.rotation.y = -THREE.MathUtils.degToRad(c.rumbo);
    malla.position.set(c.x, 0.05, c.z);
    contextoGrupo.add(malla);
    // El encuadre incluye la calle: los extremos del texto (mide `ancho / 100 * alto` metros)
    // a lo largo de su rumbo, más medio alto hacia cada lado.
    const media = (alto * ancho) / 100 / 2;
    const r = THREE.MathUtils.degToRad(c.rumbo);
    const [dx, dz] = [Math.cos(r), Math.sin(r)];
    for (const s of [-1, 1])
      for (const t of [-1, 1])
        limites.expandByPoint(new THREE.Vector3(c.x + s * media * dx - t * (alto / 2) * dz, 0, c.z + s * media * dz + t * (alto / 2) * dx));
    ctxGeometrias.push(geo);
    ctxMateriales.push(mat);
    ctxTexturas.push(textura);
    return { nombre: c.nombre, lienzo, ctx2d, fuente, textura, malla, rumbo: THREE.MathUtils.degToRad(c.rumbo) };
  });
  // Últimos colores aplicados: si no cambiaron (mismo modo), no se redibuja nada.
  let ultimoTerreno = -1;
  let ultimoBorde = -1;
  let ultimoTronco = -1;
  let ultimaCopa = -1;
  let ultimaTinta = "";
  const pintarContexto = () => {
    const mfg = colorDelTema("--muted-foreground");
    // Terreno: --border mezclado con --muted-foreground para distinguirse en claro y en oscuro.
    const terreno = colorDelTema("--border").lerp(mfg, 0.4);
    const copa = colorDelTema("--success");
    if (terreno.getHex() !== ultimoTerreno) {
      terrenoMat.color.copy(terreno);
      ultimoTerreno = terreno.getHex();
    }
    if (mfg.getHex() !== ultimoBorde) {
      bordeMat.color.copy(mfg);
      ultimoBorde = mfg.getHex();
    }
    if (mfg.getHex() !== ultimoTronco) {
      troncoMat.color.copy(mfg);
      ultimoTronco = mfg.getHex();
    }
    if (copa.getHex() !== ultimaCopa) {
      copaMat.color.copy(copa);
      ultimaCopa = copa.getHex();
    }
    // Los nombres de calle van con el color de texto principal: acostados y lejos, el gris tenue no se leía.
    const tinta = colorDelTema("--foreground").getStyle();
    if (tinta === ultimaTinta) return;
    ultimaTinta = tinta;
    for (const k of calles) {
      if (!k.ctx2d) continue;
      k.ctx2d.clearRect(0, 0, k.lienzo.width, k.lienzo.height);
      k.ctx2d.font = k.fuente;
      k.ctx2d.fillStyle = tinta;
      k.ctx2d.textAlign = "center";
      k.ctx2d.textBaseline = "middle";
      k.ctx2d.fillText(k.nombre, k.lienzo.width / 2, k.lienzo.height / 2);
      k.textura.needsUpdate = true;
    }
  };
  pintarContexto();
  escena.updateMatrixWorld(true);
  // Encuadre: las 8 esquinas de la caja de todo (cuerpos, predio, árboles, calles) tienen
  // que caber en el cuadro. La esfera envolvente dejaba el modelo chico y con aire de sobra;
  // aquí se calcula, esquina por esquina, la distancia mínima para cada fov (vertical y
  // horizontal), y se centra el encuadre en la proyección de la caja, con un margen corto.
  // Necesita el `aspect` real, así que se hace en la primera medición.
  const direccion = new THREE.Vector3(0.85, 0.7, 1.1).normalize();
  let encuadrado = limites.isEmpty();
  const encuadrar = () => {
    const centro = limites.getCenter(new THREE.Vector3());
    const radio = Math.max(limites.getBoundingSphere(new THREE.Sphere()).radius, 5);
    const tanV = Math.tan(THREE.MathUtils.degToRad(camara.fov) / 2);
    const tanH = tanV * camara.aspect;
    // Base de la cámara mirando hacia `-direccion`.
    const derecha = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), direccion).normalize();
    const arriba = new THREE.Vector3().crossVectors(direccion, derecha).normalize();
    const esquinas: THREE.Vector3[] = [];
    for (const x of [limites.min.x, limites.max.x])
      for (const y of [limites.min.y, limites.max.y])
        for (const z of [limites.min.z, limites.max.z]) esquinas.push(new THREE.Vector3(x, y, z).sub(centro));
    // Recentrar en el plano de la pantalla: el punto medio de lo que ocupa la caja en derecha/arriba.
    const enX = esquinas.map((p) => p.dot(derecha));
    const enY = esquinas.map((p) => p.dot(arriba));
    const corrimiento = derecha
      .clone()
      .multiplyScalar((Math.min(...enX) + Math.max(...enX)) / 2)
      .addScaledVector(arriba, (Math.min(...enY) + Math.max(...enY)) / 2);
    const objetivo = centro.clone().add(corrimiento);
    let distancia = 1;
    for (const p of esquinas) {
      const q = p.clone().sub(corrimiento);
      const hacia = q.dot(direccion); // cuánto se acerca la esquina a la cámara
      distancia = Math.max(distancia, hacia + Math.abs(q.dot(derecha)) / tanH, hacia + Math.abs(q.dot(arriba)) / tanV);
    }
    distancia *= 1.04;
    controles.target.copy(objetivo);
    camara.position.copy(objetivo).addScaledVector(direccion, distancia);
    camara.far = distancia + radio * 10;
    camara.updateProjectionMatrix();
    controles.update();
  };
  const dibujar = () => renderer.render(escena, camara);
  const medir = () => {
    const { clientWidth: ancho, clientHeight: alto } = host;
    if (ancho === 0 || alto === 0) return;
    renderer.setSize(ancho, alto, false);
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    camara.aspect = ancho / alto;
    camara.updateProjectionMatrix();
    if (!encuadrado) {
      encuadrado = true;
      encuadrar();
    }
    dibujar();
  };
  const observador = new ResizeObserver(medir);
  observador.observe(host);
  // Al girar o hacer zoom la tarjeta desaparece; y cada nombre de calle se voltea si su
  // texto quedaría de cabeza respecto a la cámara (su dirección apunta contra "derecha").
  const derecha = new THREE.Vector3();
  const alCambiar = () => {
    if (sobre !== null) fijarSobre(null);
    derecha.setFromMatrixColumn(camara.matrixWorld, 0);
    for (const k of calles) {
      const contra = Math.cos(k.rumbo) * derecha.x + Math.sin(k.rumbo) * derecha.z < 0;
      k.malla.rotation.y = -k.rumbo + (contra ? Math.PI : 0);
    }
    dibujar();
  };
  controles.addEventListener("change", alCambiar);

  // Tocar una unidad: solo si el puntero no se arrastró (girar no selecciona).
  const rayo = new THREE.Raycaster();
  let inicio: [number, number] | null = null;
  const alBajar = (e: PointerEvent) => {
    inicio = [e.clientX, e.clientY];
  };
  const alSubir = (e: PointerEvent) => {
    if (!inicio || Math.hypot(e.clientX - inicio[0], e.clientY - inicio[1]) > 4) return;
    const r = renderer.domElement.getBoundingClientRect();
    rayo.setFromCamera(
      new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1),
      camara,
    );
    const toque = rayo.intersectObjects([...mallas.values()], false)[0];
    const clave = toque?.object.userData.clave as string | undefined;
    if (clave) alTocar(clave);
  };
  // Pasar el cursor: solo ratón, sin botones apretados (arrastrar = girar, sin tarjeta).
  let sobre: string | null = null;
  let cuadro = 0;
  let ultimo: { x: number; y: number } | null = null;
  const colores = new Map<string, THREE.Color>();
  let sel: string | null = null;
  const resaltar = () => {
    for (const [clave, malla] of mallas) {
      const m = malla.material;
      const elegida = clave === sel;
      const encima = clave === sobre;
      m.emissive.copy(elegida || encima ? (colores.get(clave) ?? new THREE.Color(0x000000)) : new THREE.Color(0x000000));
      m.emissiveIntensity = elegida ? 0.55 : encima ? 0.28 : 0;
    }
  };
  const fijarSobre = (clave: string | null, x = 0, y = 0) => {
    const cambio = clave !== sobre;
    sobre = clave;
    renderer.domElement.style.cursor = clave ? "pointer" : "";
    if (cambio) {
      resaltar();
      dibujar();
    }
    alSobre(clave, x, y);
  };
  const alMover = (e: PointerEvent) => {
    if (e.pointerType !== "mouse") return;
    if (e.buttons !== 0) {
      if (sobre !== null) fijarSobre(null);
      return;
    }
    ultimo = { x: e.clientX, y: e.clientY };
    if (cuadro) return;
    cuadro = requestAnimationFrame(() => {
      cuadro = 0;
      if (!ultimo) return;
      const { x, y } = ultimo;
      const r = renderer.domElement.getBoundingClientRect();
      rayo.setFromCamera(new THREE.Vector2(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1), camara);
      const toque = rayo.intersectObjects([...mallas.values()], false)[0];
      const clave = (toque?.object.userData.clave as string | undefined) ?? null;
      if (clave !== null || sobre !== null) fijarSobre(clave, x, y);
    });
  };
  const alSalir = () => {
    ultimo = null;
    if (cuadro) cancelAnimationFrame(cuadro);
    cuadro = 0;
    if (sobre !== null) fijarSobre(null);
  };
  const alBajarYQuitar = (e: PointerEvent) => {
    alBajar(e);
    if (sobre !== null) fijarSobre(null);
  };
  renderer.domElement.addEventListener("pointerdown", alBajarYQuitar);
  renderer.domElement.addEventListener("pointerup", alSubir);
  renderer.domElement.addEventListener("pointermove", alMover);
  renderer.domElement.addEventListener("pointerleave", alSalir);

  return {
    pintar(estilos, seleccionada) {
      const cache = new Map<string, THREE.Color>();
      const base = (v: string) => {
        let c = cache.get(v);
        if (!c) cache.set(v, (c = colorDelTema(v)));
        return c;
      };
      const apagado = base("--muted-foreground");
      for (const [clave, malla] of mallas) {
        const e = estilos[clave];
        const est = ESTILO_CLASE[e?.clase ?? "disponible"];
        const color = base(est.variable).clone();
        // El relleno proporcional del alzado, aquí como mezcla: más cobrado, más color.
        if (e?.clase === "cobro" && e.avance !== null) color.lerp(apagado, 1 - Math.max(0.15, e.avance));
        const m = malla.material;
        m.color.copy(color);
        m.opacity = est.opacidad3d;
        colores.set(clave, color);
      }
      sel = seleccionada;
      resaltar();
      // El terreno, el arbolado y los nombres también siguen al modo claro/oscuro.
      pintarContexto();
      dibujar();
    },
    destruir() {
      observador.disconnect();
      controles.removeEventListener("change", alCambiar);
      controles.dispose();
      renderer.domElement.removeEventListener("pointerdown", alBajarYQuitar);
      renderer.domElement.removeEventListener("pointerup", alSubir);
      renderer.domElement.removeEventListener("pointermove", alMover);
      renderer.domElement.removeEventListener("pointerleave", alSalir);
      if (cuadro) cancelAnimationFrame(cuadro);
      geometrias.forEach((g) => g.dispose());
      materiales.forEach((m) => m.dispose());
      ctxGeometrias.forEach((g) => g.dispose());
      ctxMateriales.forEach((m) => m.dispose());
      ctxTexturas.forEach((t) => t.dispose());
      escena.traverse((o) => {
        if (o instanceof THREE.InstancedMesh) o.dispose();
      });
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    },
  };
}
