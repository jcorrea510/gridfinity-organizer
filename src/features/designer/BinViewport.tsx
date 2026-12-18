/**
 * Interactive 3D view of a generated bin (three.js). Z is up, the print bed is
 * Z = 0, and the bin's front (scoop side) faces the default camera.
 *
 * Rendering is on demand: a frame is drawn only when the camera moves, the
 * mesh changes or the window resizes, so an idle designer costs nothing.
 */
import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { GRIDFINITY_SPEC } from '@/config/gridfinity';
import type { MeshData } from '@/lib/bin-generator/generate';

export type ViewPreset = 'iso' | 'front' | 'top' | 'side' | 'bottom';

export interface BinViewportProps {
  mesh: MeshData | null;
  /** CSS colour (e.g. `var(--bin-blue)`), resolved against the current theme. */
  color: string;
  /** Cut the bin in half front-to-back to show walls, floor and dividers. */
  section: boolean;
  showEdges: boolean;
  /** Change `nonce` to move the camera to a preset. */
  view: { preset: ViewPreset; nonce: number };
  className?: string;
}

interface Scene3D {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  controls: OrbitControls;
  root: THREE.Group;
  front: THREE.MeshStandardMaterial;
  back: THREE.MeshStandardMaterial;
  edges: THREE.LineBasicMaterial;
  grid: THREE.LineSegments;
  gridMaterial: THREE.LineBasicMaterial;
  shadow: THREE.Mesh;
  key: THREE.DirectionalLight;
  clip: THREE.Plane;
  invalidate(): void;
  dispose(): void;
}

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

function createScene(container: HTMLDivElement): Scene3D {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.localClippingEnabled = true;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.setClearColor(0x000000, 0);
  renderer.domElement.style.display = 'block';
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  renderer.domElement.style.touchAction = 'none';
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const envMap = pmrem.fromScene(room, 0.04).texture;
  scene.environment = envMap;
  scene.environmentIntensity = 0.75;
  room.dispose();
  pmrem.dispose();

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

  const clip = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const front = new THREE.MeshStandardMaterial({
    roughness: 0.62,
    metalness: 0,
    side: THREE.FrontSide,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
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
  const edges = new THREE.LineBasicMaterial({ transparent: true, opacity: 0.5, depthWrite: false });

  const root = new THREE.Group();
  scene.add(root);

  const gridMaterial = new THREE.LineBasicMaterial({ transparent: true, depthWrite: false });
  const grid = new THREE.LineSegments(buildGrid(8), gridMaterial);
  grid.renderOrder = -1;
  scene.add(grid);

  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.ShadowMaterial({ opacity: 0.22, transparent: true }),
  );
  shadow.receiveShadow = true;
  shadow.position.z = -0.01;
  scene.add(shadow);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.12;
  controls.rotateSpeed = 0.8;
  controls.zoomSpeed = 0.9;
  controls.screenSpacePanning = true;
  controls.minDistance = 20;
  controls.maxDistance = 2000;

  let frame = 0;
  let dirty = true;
  const invalidate = () => {
    dirty = true;
    if (!frame) frame = requestAnimationFrame(tick);
  };
  const tick = () => {
    frame = 0;
    const moving = controls.update();
    if (dirty || moving) {
      dirty = false;
      renderer.render(scene, camera);
    }
    // Keep going while damping settles.
    if (moving) frame = requestAnimationFrame(tick);
  };
  controls.addEventListener('change', invalidate);
  controls.addEventListener('start', invalidate);

  const resize = () => {
    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    invalidate();
  };
  const ro = new ResizeObserver(resize);
  ro.observe(container);
  resize();

  return {
    renderer,
    scene,
    camera,
    controls,
    root,
    front,
    back,
    edges,
    grid,
    gridMaterial,
    shadow,
    key,
    clip,
    invalidate,
    dispose() {
      if (frame) cancelAnimationFrame(frame);
      ro.disconnect();
      controls.dispose();
      root.traverse((o) => {
        if (o instanceof THREE.Mesh || o instanceof THREE.LineSegments) o.geometry.dispose();
      });
      grid.geometry.dispose();
      shadow.geometry.dispose();
      (shadow.material as THREE.Material).dispose();
      front.dispose();
      back.dispose();
      edges.dispose();
      gridMaterial.dispose();
      envMap.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}

const PRESET_DIRECTIONS: Record<ViewPreset, THREE.Vector3> = {
  iso: new THREE.Vector3(0.55, -1, 0.72),
  front: new THREE.Vector3(0, -1, 0.08),
  side: new THREE.Vector3(1, 0, 0.08),
  top: new THREE.Vector3(0, -0.0001, 1),
  bottom: new THREE.Vector3(0.35, -0.6, -1),
};

function frameCamera(s: Scene3D, box: THREE.Box3, preset: ViewPreset): void {
  const center = box.getCenter(new THREE.Vector3());
  const sphere = box.getBoundingSphere(new THREE.Sphere());
  const fov = THREE.MathUtils.degToRad(s.camera.fov);
  const fitH = sphere.radius / Math.sin(fov / 2);
  const fitW = sphere.radius / Math.sin(Math.atan(Math.tan(fov / 2) * s.camera.aspect));
  const distance = Math.max(fitH, fitW) * 1.08;
  const dir = PRESET_DIRECTIONS[preset].clone().normalize();
  s.camera.position.copy(center).addScaledVector(dir, distance);
  s.camera.near = Math.max(0.5, distance / 100);
  s.camera.far = distance * 20;
  s.camera.updateProjectionMatrix();
  s.controls.target.copy(center);
  s.controls.update();
  s.invalidate();
}

function applyTheme(s: Scene3D, container: HTMLElement, color: string): void {
  const base = resolveColor(container, color);
  // Plastic reads better a touch lighter than the UI accent.
  const body = base.clone().lerp(new THREE.Color(1, 1, 1), isDark() ? 0.08 : 0.22);
  s.front.color.copy(body);
  s.back.color.copy(base.clone().multiplyScalar(0.42));
  s.edges.color.copy(base.clone().multiplyScalar(isDark() ? 0.35 : 0.45));
  s.gridMaterial.color.copy(resolveColor(container, 'var(--text-3)'));
  s.gridMaterial.opacity = isDark() ? 0.22 : 0.28;
  (s.shadow.material as THREE.ShadowMaterial).opacity = isDark() ? 0.45 : 0.2;
  s.invalidate();
}

export function BinViewport({
  mesh,
  color,
  section,
  showEdges,
  view,
  className,
}: BinViewportProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<Scene3D | null>(null);
  const framedSize = useRef<string | null>(null);
  const viewRef = useRef(view);
  const colorRef = useRef(color);
  useEffect(() => {
    viewRef.current = view;
    colorRef.current = color;
  });

  // Create / destroy the renderer.
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    let s: Scene3D;
    try {
      s = createScene(el);
    } catch (e) {
      console.error('WebGL unavailable', e);
      el.dataset.webgl = 'unavailable';
      return;
    }
    sceneRef.current = s;
    applyTheme(s, el, colorRef.current);
    const mo = new MutationObserver(() => applyTheme(s, el, colorRef.current));
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => {
      mo.disconnect();
      s.dispose();
      sceneRef.current = null;
      framedSize.current = null;
    };
  }, []);

  useEffect(() => {
    const s = sceneRef.current;
    const el = containerRef.current;
    if (s && el) applyTheme(s, el, color);
  }, [color]);

  // Replace the mesh.
  useEffect(() => {
    const s = sceneRef.current;
    if (!s) return;
    for (const child of [...s.root.children]) {
      s.root.remove(child);
      if (child instanceof THREE.Mesh || child instanceof THREE.LineSegments) {
        child.geometry.dispose();
      }
    }
    if (!mesh) {
      s.invalidate();
      return;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(mesh.positions, 3));
    if (mesh.normals) geometry.setAttribute('normal', new THREE.BufferAttribute(mesh.normals, 3));
    else geometry.computeVertexNormals();
    geometry.setIndex(new THREE.BufferAttribute(mesh.indices, 1));
    geometry.computeBoundingBox();
    const box = geometry.boundingBox ?? new THREE.Box3();

    const outer = new THREE.Mesh(geometry, s.front);
    outer.castShadow = true;
    outer.receiveShadow = true;
    const inner = new THREE.Mesh(geometry, s.back);
    s.root.add(outer, inner);
    const edgeGeo = new THREE.EdgesGeometry(geometry, 32);
    const lines = new THREE.LineSegments(edgeGeo, s.edges);
    lines.name = 'edges';
    s.root.add(lines);

    // Bed grid and shadow catcher sized to the bin.
    const size = box.getSize(new THREE.Vector3());
    const pitch = GRIDFINITY_SPEC.gridPitchMm;
    const cells = Math.max(4, Math.ceil(Math.max(size.x, size.y) / pitch) + 4);
    const evenCells = cells + (cells % 2);
    s.grid.geometry.dispose();
    s.grid.geometry = buildGrid(evenCells);
    const span = evenCells * pitch;
    s.shadow.scale.set(span, span, 1);

    const r = Math.max(size.x, size.y, size.z);
    s.key.position.set(-r * 0.9, -r * 1.4, r * 2.4);
    s.key.target.position.set(0, 0, 0);
    const cam = s.key.shadow.camera;
    cam.left = -span / 2;
    cam.right = span / 2;
    cam.top = span / 2;
    cam.bottom = -span / 2;
    cam.near = 1;
    cam.far = r * 8;
    cam.updateProjectionMatrix();

    // Re-frame only when the bin changes size noticeably (not on every tweak).
    const sizeKey = `${Math.round(size.x / 10)}:${Math.round(size.y / 10)}:${Math.round(size.z / 10)}`;
    if (framedSize.current !== sizeKey) {
      const first = framedSize.current === null;
      framedSize.current = sizeKey;
      frameCamera(s, box, first ? viewRef.current.preset : 'iso');
    }
    s.invalidate();
  }, [mesh]);

  // Section cut and edges.
  useEffect(() => {
    const s = sceneRef.current;
    if (!s) return;
    const planes = section ? [s.clip] : [];
    s.front.clippingPlanes = planes;
    s.back.clippingPlanes = planes;
    s.edges.clippingPlanes = planes;
    s.front.needsUpdate = true;
    s.back.needsUpdate = true;
    s.edges.needsUpdate = true;
    s.edges.visible = showEdges;
    s.invalidate();
  }, [section, showEdges, mesh]);

  // Camera presets.
  useEffect(() => {
    const s = sceneRef.current;
    if (!s || view.nonce === 0) return;
    const mesh0 = s.root.children[0];
    if (!(mesh0 instanceof THREE.Mesh)) return;
    const box = new THREE.Box3().setFromObject(mesh0);
    frameCamera(s, box, view.preset);
  }, [view]);

  return (
    <div
      ref={containerRef}
      className={className}
      role="img"
      aria-label="3D preview of the bin. Drag to rotate, scroll or pinch to zoom, right-drag to pan."
    />
  );
}
