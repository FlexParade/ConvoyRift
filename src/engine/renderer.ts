import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

export interface RenderStats {
  /** Draw calls issued last frame. */
  drawCalls: number;
  /** Triangles rasterized last frame. */
  triangles: number;
  lines: number;
  points: number;
  /** GPU geometries currently resident. */
  geometries: number;
  /** GPU textures currently resident. */
  textures: number;
  frame: number;
}

export interface MobaRendererOptions {
  /** Mount element. Defaults to #app, then document.body. */
  container?: HTMLElement;
  antialias?: boolean;
  shadows?: boolean;
  /** Max device pixel ratio (default 2). */
  maxPixelRatio?: number;
  exposure?: number;
  background?: THREE.ColorRepresentation;
  fog?: { color: THREE.ColorRepresentation; near: number; far: number } | null;
}

/**
 * Three.js WebGL2 renderer tuned for a crisp, readable LoL-style MOBA look:
 * antialiased, PCF soft shadows, ACES filmic tone mapping, warm sun + sky hemisphere.
 */
export class MobaRenderer {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly canvas: HTMLCanvasElement;
  readonly container: HTMLElement;
  readonly sun: THREE.DirectionalLight;
  readonly hemisphere: THREE.HemisphereLight;
  readonly ambient: THREE.AmbientLight;

  private readonly onResize = (): void => this.resize();
  private readonly onOrientation = (): void => {
    this.resize();
    // iOS reports the new viewport a beat after orientationchange.
    window.setTimeout(() => this.resize(), 120);
    window.setTimeout(() => this.resize(), 400);
  };

  private desiredPixelRatio(): number {
    const dpr = window.devicePixelRatio || 1;
    // Crisp on high-DPR phones (3x) while capping very large desktop buffers.
    return Math.max(1, Math.min(dpr, this.maxPixelRatio));
  }
  private resizeObserver: ResizeObserver | null = null;
  private shadowExtent = 90;
  private maxPixelRatio = 3;
  private envTarget: THREE.WebGLRenderTarget | null = null;
  readonly rim: THREE.DirectionalLight;
  /** Max supported texture anisotropy (applied to GLB + terrain textures). */
  readonly maxAnisotropy: number;

  constructor(options: MobaRendererOptions = {}) {
    this.container = options.container ?? document.getElementById('app') ?? document.body;

    const antialias = options.antialias ?? true;
    // desynchronized must stay off. When it is on, the browser presents
    // frames without waiting for the display and the picture tears.
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias,
      depth: true,
      stencil: false,
      desynchronized: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
      failIfMajorPerformanceCaveat: false,
    });
    this.renderer = gl
      ? new THREE.WebGLRenderer({
        canvas,
        context: gl,
        antialias,
        powerPreference: 'high-performance',
        alpha: false,
        stencil: false,
      })
      : new THREE.WebGLRenderer({
        antialias,
        powerPreference: 'high-performance',
        alpha: false,
        stencil: false,
      });
    this.canvas = this.renderer.domElement;
    this.canvas.tabIndex = 0;
    this.container.appendChild(this.canvas);

    this.maxPixelRatio = options.maxPixelRatio ?? 3;
    this.renderer.setPixelRatio(this.desiredPixelRatio());
    this.renderer.shadowMap.enabled = options.shadows ?? true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = options.exposure ?? 1.25;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.scene = new THREE.Scene();
    const bg = options.background ?? 0x131d2b;
    this.scene.background = new THREE.Color(bg);
    this.renderer.setClearColor(bg, 1);
    const fog = options.fog === undefined ? { color: bg, near: 110, far: 360 } : options.fog;
    if (fog) this.scene.fog = new THREE.Fog(fog.color, fog.near, fog.far);

    // Sky/ground hemisphere fill keeps shadowed sides readable without washing out colors.
    this.hemisphere = new THREE.HemisphereLight(0xcfe4ff, 0x4a5a36, 1.15);
    this.hemisphere.name = 'engine.hemisphere';
    this.scene.add(this.hemisphere);

    this.ambient = new THREE.AmbientLight(0xffffff, 0.22);
    this.ambient.name = 'engine.ambient';
    this.scene.add(this.ambient);

    // Warm directional sun from the upper-left, like Summoner's Rift.
    this.sun = new THREE.DirectionalLight(0xfff0d2, 2.6);
    this.sun.name = 'engine.sun';
    this.sun.position.set(-55, 110, 45);
    this.sun.castShadow = options.shadows ?? true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.03;
    this.sun.shadow.camera.near = 10;
    this.sun.shadow.camera.far = 360;
    this.setShadowExtent(this.shadowExtent);
    this.scene.add(this.sun);
    this.scene.add(this.sun.target);

    // Cool rim/fill from the opposite side so silhouettes read against the jungle.
    this.rim = new THREE.DirectionalLight(0x9cc4ff, 0.75);
    this.rim.name = 'engine.rim';
    this.rim.position.set(60, 50, -70);
    this.scene.add(this.rim);

    // Image-based lighting: PBR Meshy materials (and any metallic ones) need an environment
    // map or they render dark / grey, especially on mobile GPUs.
    this.maxAnisotropy = this.renderer.capabilities.getMaxAnisotropy();
    try {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      const room = new RoomEnvironment();
      this.envTarget = pmrem.fromScene(room, 0.04);
      this.scene.environment = this.envTarget.texture;
      this.scene.environmentIntensity = 0.85;
      room.dispose?.();
      pmrem.dispose();
    } catch {
      this.envTarget = null;
    }
    setGlobalAnisotropy(this.maxAnisotropy);

    this.resize();
    window.addEventListener('resize', this.onResize);
    window.addEventListener('orientationchange', this.onOrientation);
    window.visualViewport?.addEventListener('resize', this.onResize);
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(this.onResize);
      this.resizeObserver.observe(this.container);
    }
  }

  get width(): number {
    return Math.max(1, this.container.clientWidth || window.innerWidth);
  }

  get height(): number {
    return Math.max(1, this.container.clientHeight || window.innerHeight);
  }

  get aspect(): number {
    return this.width / this.height;
  }

  resize(): void {
    const w = this.width;
    const h = this.height;
    const pr = this.desiredPixelRatio();
    if (Math.abs(this.renderer.getPixelRatio() - pr) > 1e-3) this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h, false);
    this.canvas.style.width = '100%';
    this.canvas.style.height = '100%';
  }

  /** Half-size (world units) of the sun's shadow frustum around its target. */
  setShadowExtent(extent: number): void {
    this.shadowExtent = extent;
    const c = this.sun.shadow.camera;
    c.left = -extent;
    c.right = extent;
    c.top = extent;
    c.bottom = -extent;
    c.updateProjectionMatrix();
  }

  /** Keep the shadow frustum centered on the action (e.g. the camera focus) for crisp shadows. */
  focusShadows(x: number, z: number): void {
    this.sun.target.position.set(x, 0, z);
    this.sun.position.set(x - 55, 110, z + 45);
    this.sun.target.updateMatrixWorld();
  }

  /** Fade the arena boundary into the surrounding atmospheric background. */
  addArenaEdgeFade(arena: THREE.Object3D, extent: number): void {
    const inner = Math.max(0, extent - 7);
    const outer = extent + 12;
    const positions: number[] = [];
    const colors: number[] = [];
    const indices: number[] = [];
    const color = this.scene.background instanceof THREE.Color
      ? this.scene.background.clone()
      : new THREE.Color(0x131d2b);
    const rings: [number, number][] = [[inner, 0], [extent - 3, 0.45], [extent, 0.9], [outer, 1]];
    for (const [half, alpha] of rings) {
      for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        positions.push(x * half, 2.1, z * half);
        colors.push(color.r, color.g, color.b, alpha);
      }
    }
    for (let ring = 0; ring < rings.length - 1; ring++) {
      for (let side = 0; side < 4; side++) {
        const a = ring * 4 + side;
        const b = ring * 4 + (side + 1) % 4;
        const c = a + 4;
        const d = b + 4;
        indices.push(a, c, b, b, c, d);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 4));
    geometry.setIndex(indices);
    const material = new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,
      toneMapped: false,
    });
    const fade = new THREE.Mesh(geometry, material);
    fade.name = 'engine.arenaEdgeFade';
    fade.raycast = () => {};
    fade.renderOrder = 2;
    arena.add(fade);
  }

  render(camera: THREE.Camera, scene: THREE.Scene = this.scene): void {
    this.renderer.render(scene, camera);
  }

  getStats(): RenderStats {
    const info = this.renderer.info;
    return {
      drawCalls: info.render.calls,
      triangles: info.render.triangles,
      lines: info.render.lines,
      points: info.render.points,
      geometries: info.memory.geometries,
      textures: info.memory.textures,
      frame: info.render.frame,
    };
  }

  dispose(): void {
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('orientationchange', this.onOrientation);
    window.visualViewport?.removeEventListener('resize', this.onResize);
    this.envTarget?.dispose();
    this.envTarget = null;
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.sun.shadow.dispose();
    this.renderer.dispose();
    this.canvas.remove();
  }
}

// ---------------------------------------------------------------------------
// Texture quality helpers
// ---------------------------------------------------------------------------

let globalAnisotropy = 8;

export function setGlobalAnisotropy(value: number): void {
  if (Number.isFinite(value) && value > 0) globalAnisotropy = value;
}

export function getGlobalAnisotropy(): number {
  return globalAnisotropy;
}

const COLOR_MAP_KEYS = ['map', 'emissiveMap'] as const;
const DATA_MAP_KEYS = ['normalMap', 'roughnessMap', 'metalnessMap', 'aoMap'] as const;

/**
 * Make a loaded GLB material render in full colour: keep its albedo texture (sRGB),
 * apply max anisotropy, and stop overly metallic exports from going black/grey.
 */
export function tuneMaterialForColor(material: THREE.Material): void {
  const m = material as THREE.MeshStandardMaterial;
  for (const key of COLOR_MAP_KEYS) {
    const tex = m[key];
    if (tex) {
      if (tex.colorSpace !== THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
      if (tex.anisotropy !== globalAnisotropy) { tex.anisotropy = globalAnisotropy; tex.needsUpdate = true; }
    }
  }
  for (const key of DATA_MAP_KEYS) {
    const tex = m[key];
    if (tex && tex.anisotropy !== globalAnisotropy) { tex.anisotropy = globalAnisotropy; tex.needsUpdate = true; }
  }
  if (m.isMeshStandardMaterial) {
    if (m.map && m.color) {
      // A tinted base colour multiplies the albedo; keep textured models bright.
      if (m.color.r < 0.85 || m.color.g < 0.85 || m.color.b < 0.85) m.color.setRGB(1, 1, 1);
    }
    if (typeof m.metalness === 'number' && m.metalness > 0.45) m.metalness = 0.45;
    if (typeof m.roughness === 'number' && m.roughness < 0.35) m.roughness = 0.35;
    if ('envMapIntensity' in m && (m.envMapIntensity === undefined || m.envMapIntensity < 1)) m.envMapIntensity = 1;
  }
}

/** Apply colour/anisotropy tuning to every mesh material under root. */
export function tuneObjectForColor(root: THREE.Object3D): void {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || !mesh.material) return;
    if (Array.isArray(mesh.material)) mesh.material.forEach(tuneMaterialForColor);
    else tuneMaterialForColor(mesh.material);
  });
}

/** Sharpen a canvas/data texture: sRGB, max anisotropy, mipmaps, trilinear filtering. */
export function sharpenTexture(tex: THREE.Texture, srgb = true): THREE.Texture {
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = globalAnisotropy;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}
