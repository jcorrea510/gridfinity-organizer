/**
 * The three.js scene behind the designer's 3D preview: renderer, lights,
 * materials, camera framing and on-demand rendering, with every GPU resource
 * released on mesh swap and on dispose, and lost WebGL contexts recovered.
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { GRIDFINITY_SPEC } from '@/config/gridfinity';
import type { MeshData } from '@/lib/bin-generator/generate';

export type ViewPreset = 'iso' | 'front' | 'top' | 'side' | 'bottom';

/** `ready`: drawing. `unavailable`: no WebGL. `lost`: the GPU context was lost. */
export type ViewportStatus = 'ready' | 'unavailable' | 'lost';

/** Highest device pixel ratio rendered; more costs fill rate for no visible gain. */
export const MAX_PIXEL_RATIO = 2;

/** Framed before the first mesh arrives: roughly the default 2×2, 6U bin. */
const PLACEHOLDER_BOX = new THREE.Box3(
  new THREE.Vector3(-42, -42, 0),
  new THREE.Vector3(42, 42, 46),
);

const PRESET_DIRECTIONS: Record<ViewPreset, THREE.Vector3> = {
  iso: new THREE.Vector3(0.55, -1, 0.72),
  front: new THREE.Vector3(0, -1, 0.08),
  side: new THREE.Vector3(1, 0, 0.08),
  top: new THREE.Vector3(0, -0.0001, 1),
  bottom: new THREE.Vector3(0.35, -0.6, -1),
};

function resolveColor(el: Element, css: string): THREE.Color {
  const probe = document.createElement('span');
  probe.style.color = css;
  probe.style.display = 'none';
  el.appendChild(probe);
  const rgb = getComputedStyle(probe).color;
  probe.remove();
  const c = new THREE.Color();
  const m = /rgba?\(([\d.]+),?\s*([\d.]+),?\s*([\d.]+)/.exec(rgb);
  if (m) c.setRGB(Number(m[1]) / 255, Number(m[2]) / 255, Number(m[3]) / 255, THREE.SRGBColorSpace);
  else c.set('#9aa3b2');
  return c;
}

function isDark(): boolean {
  return document.documentElement.dataset.theme === 'dark';
}

export function reducedMotionQuery(): MediaQueryList | null {
  return typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: reduce)')
    : null;
}

/** Light grid on the bed plane, one line per Gridfinity cell. */
function buildGrid(cells: number): THREE.BufferGeometry {
  const pitch = GRIDFINITY_SPEC.gridPitchMm;
  const half = (cells * pitch) / 2;
  const pts: number[] = [];
  for (let i = 0; i <= cells; i++) {
    const t = -half + i * pitch;
    pts.push(-half, t, 0, half, t, 0, t, -half, 0, t, half, 0);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  return g;
}

/** Camera distance at which a box fills the view. */
function fitDistance(camera: THREE.PerspectiveCamera, box: THREE.Box3): number {
  const sphere = box.getBoundingSphere(new THREE.Sphere());
  const fov = THREE.MathUtils.degToRad(camera.fov);
  const fitH = sphere.radius / Math.sin(fov / 2);
  const fitW = sphere.radius / Math.sin(Math.atan(Math.tan(fov / 2) * camera.aspect));
  return Math.max(fitH, fitW, 1) * 1.08;
}

function sameSize(a: THREE.Box3, b: THREE.Box3): boolean {
  return a.getSize(new THREE.Vector3()).distanceTo(b.getSize(new THREE.Vector3())) < 0.05;
}

export interface SceneController {
  setMesh(mesh: MeshData | null): void;
  setColor(css: string): void;
  setSection(on: boolean): void;
  setEdges(on: boolean): void;
  /** Move the camera to a preset, framing the whole bin. */
  setView(preset: ViewPreset): void;
  setReducedMotion(on: boolean): void;
  /** Re-read theme colours (after a light/dark switch). */
  refreshTheme(): void;
  dispose(): void;
}

interface SceneCallbacks {
  onContextLost(): void;
  onContextRestored(): void;
}

/** Create the renderer and scene inside `host`. Throws when WebGL is unavailable. */
export function createBinScene(host: HTMLDivElement, callbacks: SceneCallbacks): SceneController {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  try {
    return setUpScene(renderer, host, callbacks);
  } catch (e) {
    // Don't leave a half-made context behind.
    renderer.dispose();
    renderer.forceContextLoss();
    renderer.domElement.remove();
    throw e;
  }
}

function setUpScene(
  renderer: THREE.WebGLRenderer,
  host: HTMLDivElement,
  callbacks: SceneCallbacks,
): SceneController {
  const pixelRatio = () => Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO);
  renderer.setPixelRatio(pixelRatio());
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.localClippingEnabled = true;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.setClearColor(0x000000, 0);
  const canvas = renderer.domElement;
  canvas.style.display = 'block';
  canvas.style.width = '100%';
  canvas.style.height = '100%';
  canvas.style.touchAction = 'none';
  host.appendChild(canvas);

  const scene = new THREE.Scene();
  scene.environmentIntensity = 0.75;
  let envTarget: THREE.WebGLRenderTarget | null = null;
  const buildEnvironment = () => {
    envTarget?.dispose();
    const pmrem = new THREE.PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    envTarget = pmrem.fromScene(room, 0.04);
    scene.environment = envTarget.texture;
    room.dispose();
    pmrem.dispose();
  };
  buildEnvironment();

  const camera = new THREE.PerspectiveCamera(32, 1, 1, 5000);
  camera.up.set(0, 0, 1);

  const key = new THREE.DirectionalLight(0xffffff, 1.6);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.6;
  key.shadow.radius = 4;
  scene.add(key, key.target);
  const fill = new THREE.HemisphereLight(0xffffff, 0x8890a0, 0.35);
  fill.position.set(0, 0, 1);
  scene.add(fill);

  // Keeps the half behind the cut (y above the bin's centre, away from the camera).
  const clip = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const front = new THREE.MeshStandardMaterial({
    roughness: 0.62,
    metalness: 0,
    side: THREE.FrontSide,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
    clipShadows: true,
  });
  // Inside faces, only visible through the section cut: darker so the cut reads clearly.
  const back = new THREE.MeshStandardMaterial({
    roughness: 0.9,
    metalness: 0,
    side: THREE.BackSide,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
  });
  const edgeMaterial = new THREE.LineBasicMaterial({
    transparent: true,
    opacity: 0.5,
    depthWrite: false,
  });

  const root = new THREE.Group();
  scene.add(root);

  const gridMaterial = new THREE.LineBasicMaterial({ transparent: true, depthWrite: false });
  const grid = new THREE.LineSegments(buildGrid(8), gridMaterial);
  grid.renderOrder = -1;
  scene.add(grid);

  const shadowMaterial = new THREE.ShadowMaterial({ opacity: 0.22, transparent: true });
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), shadowMaterial);
  shadow.receiveShadow = true;
  shadow.position.z = -0.01;
  scene.add(shadow);

  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = !reducedMotionQuery()?.matches;
  controls.dampingFactor = 0.12;
  controls.rotateSpeed = 0.8;
  controls.zoomSpeed = 0.9;
  controls.screenSpacePanning = true;
  controls.minDistance = 20;
  controls.maxDistance = 2000;

  // --- On-demand rendering -------------------------------------------------
  let frame = 0;
  let dirty = true;
  let lost = false;
  let disposed = false;
  const tick = () => {
    frame = 0;
    if (lost || disposed) return;
    const moving = controls.update();
    if (dirty || moving) {
      dirty = false;
      renderer.render(scene, camera);
    }
    // Keep going only while damping settles.
    if (moving) frame = requestAnimationFrame(tick);
  };
  const invalidate = () => {
    dirty = true;
    if (!frame && !lost && !disposed) frame = requestAnimationFrame(tick);
  };
  controls.addEventListener('change', invalidate);
  controls.addEventListener('start', invalidate);

  // --- Mesh and view state -------------------------------------------------
  let mesh: MeshData | null = null;
  let geometry: THREE.BufferGeometry | null = null;
  let outer: THREE.Mesh | null = null;
  let inner: THREE.Mesh | null = null;
  let edges: THREE.LineSegments | null = null;
  let box = PLACEHOLDER_BOX.clone();
  let framed = false;
  let preset: ViewPreset = 'iso';
  let sectionOn = false;
  let edgesOn = true;
  let colorCss = 'var(--bin-neutral)';

  const updateClipRange = (distance: number) => {
    camera.near = Math.max(0.5, distance / 100);
    camera.far = distance * 20;
    camera.updateProjectionMatrix();
    controls.update();
    invalidate();
  };

  const frameCamera = (target: THREE.Box3, p: ViewPreset) => {
    const center = target.getCenter(new THREE.Vector3());
    const distance = fitDistance(camera, target);
    camera.position
      .copy(center)
      .addScaledVector(PRESET_DIRECTIONS[p].clone().normalize(), distance);
    controls.target.copy(center);
    updateClipRange(distance);
  };

  /**
   * The bin changed size: keep the user's viewing direction, zoom and pan,
   * scaled so the new bin sits in the frame the way the old one did.
   */
  const refit = (from: THREE.Box3, to: THREE.Box3) => {
    const scale = fitDistance(camera, to) / fitDistance(camera, from);
    const oldCenter = from.getCenter(new THREE.Vector3());
    const newCenter = to.getCenter(new THREE.Vector3());
    const offset = controls.target.clone().sub(oldCenter).multiplyScalar(scale);
    const eye = camera.position.clone().sub(controls.target).multiplyScalar(scale);
    controls.target.copy(newCenter).add(offset);
    camera.position.copy(controls.target).add(eye);
    updateClipRange(eye.length());
  };

  const disposeEdges = () => {
    if (!edges) return;
    root.remove(edges);
    edges.geometry.dispose();
    edges = null;
  };

  // Edge outlines cost a pass over the whole mesh, so they're built only when shown.
  const syncEdges = () => {
    if (edgesOn && geometry && !edges) {
      edges = new THREE.LineSegments(new THREE.EdgesGeometry(geometry, 32), edgeMaterial);
      edges.name = 'edges';
      root.add(edges);
    }
    if (edges) edges.visible = edgesOn;
  };

  const syncSection = () => {
    const planes = sectionOn ? [clip] : [];
    for (const m of [front, back, edgeMaterial]) {
      m.clippingPlanes = planes;
      m.needsUpdate = true;
    }
    // Inside faces only show through the cut; don't draw them otherwise.
    if (inner) inner.visible = sectionOn;
  };

  const layoutBed = () => {
    const size = box.getSize(new THREE.Vector3());
    const pitch = GRIDFINITY_SPEC.gridPitchMm;
    const cells = Math.max(4, Math.ceil(Math.max(size.x, size.y) / pitch) + 4);
    const evenCells = cells + (cells % 2);
    grid.geometry.dispose();
    grid.geometry = buildGrid(evenCells);
    const span = evenCells * pitch;
    shadow.scale.set(span, span, 1);

    const r = Math.max(size.x, size.y, size.z, 1);
    key.position.set(-r * 0.9, -r * 1.4, r * 2.4);
    key.target.position.set(0, 0, 0);
    const cam = key.shadow.camera;
    cam.left = -span / 2;
    cam.right = span / 2;
    cam.top = span / 2;
    cam.bottom = -span / 2;
    cam.near = 1;
    cam.far = r * 8;
    cam.updateProjectionMatrix();
  };

  const removeMesh = () => {
    disposeEdges();
    if (outer) root.remove(outer);
    if (inner) root.remove(inner);
    geometry?.dispose();
    geometry = null;
    outer = null;
    inner = null;
  };

  const applyTheme = () => {
    const base = resolveColor(host, colorCss);
    // Plastic reads better a touch lighter than the UI colour.
    front.color.copy(base.clone().lerp(new THREE.Color(1, 1, 1), isDark() ? 0.08 : 0.22));
    back.color.copy(base.clone().multiplyScalar(0.42));
    edgeMaterial.color.copy(base.clone().multiplyScalar(isDark() ? 0.35 : 0.45));
    gridMaterial.color.copy(resolveColor(host, 'var(--text-3)'));
    gridMaterial.opacity = isDark() ? 0.22 : 0.28;
    shadowMaterial.opacity = isDark() ? 0.45 : 0.2;
    invalidate();
  };

  // --- Size, pixel ratio and context loss -----------------------------------
  const resize = () => {
    const w = Math.max(1, host.clientWidth);
    const h = Math.max(1, host.clientHeight);
    const ratio = pixelRatio();
    if (renderer.getPixelRatio() !== ratio) renderer.setPixelRatio(ratio);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    invalidate();
  };
  const ro = new ResizeObserver(resize);
  ro.observe(host);
  // Moving the window to a screen with another pixel density fires `resize`.
  window.addEventListener('resize', resize);

  const onContextLost = (e: Event) => {
    e.preventDefault(); // Lets the browser restore the context.
    lost = true;
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    callbacks.onContextLost();
  };
  const onContextRestored = () => {
    lost = false;
    // three re-uploads geometry and textures by itself, but the environment
    // map was rendered on the GPU and has to be rendered again.
    buildEnvironment();
    invalidate();
    callbacks.onContextRestored();
  };
  canvas.addEventListener('webglcontextlost', onContextLost);
  canvas.addEventListener('webglcontextrestored', onContextRestored);

  resize();
  frameCamera(box, preset);
  applyTheme();

  return {
    setMesh(next) {
      if (next === mesh) return;
      mesh = next;
      removeMesh();
      if (!next) {
        invalidate();
        return;
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(next.positions, 3));
      g.setIndex(new THREE.BufferAttribute(next.indices, 1));
      if (next.normals) g.setAttribute('normal', new THREE.BufferAttribute(next.normals, 3));
      else g.computeVertexNormals();
      g.computeBoundingBox();
      geometry = g;
      const nextBox = g.boundingBox?.clone() ?? PLACEHOLDER_BOX.clone();

      outer = new THREE.Mesh(g, front);
      outer.castShadow = true;
      outer.receiveShadow = true;
      inner = new THREE.Mesh(g, back);
      inner.visible = sectionOn;
      root.add(outer, inner);
      syncEdges();

      clip.constant = -nextBox.getCenter(new THREE.Vector3()).y;
      const previous = box;
      box = nextBox;
      layoutBed();
      if (!framed) frameCamera(box, preset);
      else if (!sameSize(previous, box)) refit(previous, box);
      framed = true;
      invalidate();
    },
    setColor(css) {
      if (css === colorCss) return;
      colorCss = css;
      applyTheme();
    },
    setSection(on) {
      if (on === sectionOn) return;
      sectionOn = on;
      syncSection();
      invalidate();
    },
    setEdges(on) {
      if (on === edgesOn) return;
      edgesOn = on;
      syncEdges();
      invalidate();
    },
    setView(p) {
      preset = p;
      frameCamera(box, p);
    },
    setReducedMotion(on) {
      controls.enableDamping = !on;
    },
    refreshTheme: applyTheme,
    dispose() {
      if (disposed) return;
      disposed = true;
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      ro.disconnect();
      window.removeEventListener('resize', resize);
      canvas.removeEventListener('webglcontextlost', onContextLost);
      canvas.removeEventListener('webglcontextrestored', onContextRestored);
      controls.removeEventListener('change', invalidate);
      controls.removeEventListener('start', invalidate);
      controls.dispose();
      removeMesh();
      grid.geometry.dispose();
      shadow.geometry.dispose();
      for (const m of [front, back, edgeMaterial, gridMaterial, shadowMaterial]) m.dispose();
      envTarget?.dispose();
      envTarget = null;
      scene.environment = null;
      key.dispose(); // Frees the shadow map render target.
      renderer.dispose();
      // Free the context now rather than at garbage collection: browsers cap
      // live contexts, and the designer can be opened and closed many times.
      if (!lost) renderer.forceContextLoss();
      canvas.remove();
    },
  };
}
