import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import type { ClaseVisual } from "@/lib/fachada/capas";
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
  alTocar: (clave: string) => void,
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
  if (!limites.isEmpty()) {
    const centro = limites.getCenter(new THREE.Vector3());
    const tam = limites.getSize(new THREE.Vector3());
    const radio = Math.max(tam.x, tam.y, tam.z, 10);
    controles.target.copy(centro);
    camara.position.set(centro.x + radio * 0.85, centro.y + radio * 0.7, centro.z + radio * 1.1);
    camara.far = radio * 20;
    controles.update();
  }

  const dibujar = () => renderer.render(escena, camara);
  const medir = () => {
    const { clientWidth: ancho, clientHeight: alto } = host;
    if (ancho === 0 || alto === 0) return;
    renderer.setSize(ancho, alto, false);
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    camara.aspect = ancho / alto;
    camara.updateProjectionMatrix();
    dibujar();
  };
  const observador = new ResizeObserver(medir);
  observador.observe(host);
  controles.addEventListener("change", dibujar);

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
  renderer.domElement.addEventListener("pointerdown", alBajar);
  renderer.domElement.addEventListener("pointerup", alSubir);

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
        const sel = clave === seleccionada;
        m.emissive.copy(sel ? color : new THREE.Color(0x000000));
        m.emissiveIntensity = sel ? 0.55 : 0;
      }
      dibujar();
    },
    destruir() {
      observador.disconnect();
      controles.removeEventListener("change", dibujar);
      controles.dispose();
      renderer.domElement.removeEventListener("pointerdown", alBajar);
      renderer.domElement.removeEventListener("pointerup", alSubir);
      geometrias.forEach((g) => g.dispose());
      materiales.forEach((m) => m.dispose());
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    },
  };
}
