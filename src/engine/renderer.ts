import * as THREE from 'three';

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
  private resizeObserver: ResizeObserver | null = null;
  private shadowExtent = 90;

  constructor(options: MobaRendererOptions = {}) {
    this.container = options.container ?? document.getElementById('app') ?? document.body;

    this.renderer = new THREE.WebGLRenderer({
      antialias: options.antialias ?? true,
      powerPreference: 'high-performance',
      alpha: false,
      stencil: false,
    });
    this.canvas = this.renderer.domElement;
    this.canvas.tabIndex = 0;
    this.container.appendChild(this.canvas);

    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, options.maxPixelRatio ?? 2));
    this.renderer.shadowMap.enabled = options.shadows ?? true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = options.exposure ?? 1.1;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.scene = new THREE.Scene();
    const bg = options.background ?? 0x131d2b;
    this.scene.background = new THREE.Color(bg);
    this.renderer.setClearColor(bg, 1);
    const fog = options.fog === undefined ? { color: bg, near: 110, far: 360 } : options.fog;
    if (fog) this.scene.fog = new THREE.Fog(fog.color, fog.near, fog.far);

    // Sky/ground hemisphere fill keeps shadowed sides readable without washing out colors.
    this.hemisphere = new THREE.HemisphereLight(0xbcd8ff, 0x3b4a2e, 0.9);
    this.hemisphere.name = 'engine.hemisphere';
    this.scene.add(this.hemisphere);

    this.ambient = new THREE.AmbientLight(0xffffff, 0.18);
    this.ambient.name = 'engine.ambient';
    this.scene.add(this.ambient);

    // Warm directional sun from the upper-left, like Summoner's Rift.
    this.sun = new THREE.DirectionalLight(0xfff0d2, 2.4);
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

    this.resize();
    window.addEventListener('resize', this.onResize);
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
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.sun.shadow.dispose();
    this.renderer.dispose();
    this.canvas.remove();
  }
}
