import * as THREE from 'three';

export interface MapBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface MobaCameraOptions {
  /** Downward tilt in degrees from horizontal (LoL ~ 55). */
  pitchDeg?: number;
  /** Fixed yaw in degrees around Y. 0 = looking toward -Z (north up). */
  yawDeg?: number;
  fov?: number;
  /** Camera distance from focus at zoom = 1. */
  distance?: number;
  minZoom?: number;
  maxZoom?: number;
  zoom?: number;
  bounds?: MapBounds;
  edgePan?: boolean;
  edgeSizePx?: number;
  keyboardPan?: boolean;
  /** Pan speed in world units/second at zoom = 1. */
  panSpeed?: number;
  /** Follow smoothing rate (higher = snappier). */
  followLerp?: number;
}

export type CameraLockMode = 'free' | 'hold' | 'toggle';

/**
 * Isometric LoL-style MOBA camera: fixed pitch/yaw, smooth follow/lock,
 * edge pan, middle-mouse drag, optional arrow-key pan, clamped wheel zoom,
 * and map-bounds clamping.
 *
 * Controls: hold Space = temporary lock, Y = toggle lock, scroll = zoom,
 * middle drag / screen edges / WASD / arrows = pan (breaks toggle lock).
 */
export class MobaCamera {
  readonly camera: THREE.PerspectiveCamera;
  readonly pitch: number;
  readonly yaw: number;
  readonly baseDistance: number;
  bounds: MapBounds;

  edgePan: boolean;
  keyboardPan: boolean;
  edgeSizePx: number;
  panSpeed: number;
  followLerp: number;
  minZoom: number;
  maxZoom: number;
  /** Detached overview. Pan and zoom the whole map; follow is suspended. */
  freeLook = false;

  /** Point on the ground the camera looks at. */
  readonly focus = new THREE.Vector3();

  private zoomLevel: number;
  private targetZoom: number;
  private followTarget: THREE.Object3D | null = null;
  private holdLock = false;
  private toggleLock = false;
  private readonly keys = new Set<string>();
  private pointerX = -1;
  private pointerY = -1;
  private pointerInside = false;
  private dragging = false;
  private dragLastX = 0;
  private dragLastY = 0;
  private readonly dom: HTMLElement;
  private readonly listeners: Array<() => void> = [];
  private readonly offsetDir = new THREE.Vector3();
  private readonly rightDir = new THREE.Vector3();
  private readonly forwardDir = new THREE.Vector3();
  private readonly tmp = new THREE.Vector3();
  private readonly playMaxZoom: number;
  private readonly playFar: number;
  private readonly pointers = new Map<number, { x: number; y: number }>();
  private pinchDist = 0;

  constructor(dom: HTMLElement, aspect: number, options: MobaCameraOptions = {}) {
    this.dom = dom;
    this.pitch = THREE.MathUtils.degToRad(options.pitchDeg ?? 55);
    this.yaw = THREE.MathUtils.degToRad(options.yawDeg ?? 0);
    this.baseDistance = options.distance ?? 48;
    this.minZoom = options.minZoom ?? 0.65;
    this.maxZoom = options.maxZoom ?? 1.8;
    this.playMaxZoom = this.maxZoom;
    this.zoomLevel = this.targetZoom = THREE.MathUtils.clamp(options.zoom ?? 1, this.minZoom, this.maxZoom);
    this.bounds = options.bounds ?? { minX: -120, maxX: 120, minZ: -120, maxZ: 120 };
    this.edgePan = options.edgePan ?? true;
    this.edgeSizePx = options.edgeSizePx ?? 14;
    this.keyboardPan = options.keyboardPan ?? true;
    this.panSpeed = options.panSpeed ?? 42;
    this.followLerp = options.followLerp ?? 9;

    this.camera = new THREE.PerspectiveCamera(options.fov ?? 40, aspect, 0.5, 1200);
    this.playFar = this.camera.far;
    this.camera.name = 'engine.camera';

    // Offset direction from focus to camera.
    this.offsetDir.set(
      Math.sin(this.yaw) * Math.cos(this.pitch),
      Math.sin(this.pitch),
      Math.cos(this.yaw) * Math.cos(this.pitch),
    );
    // Screen-right and screen-up directions on the ground plane.
    this.rightDir.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    this.forwardDir.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));

    this.bindEvents();
    this.applyTransform();
  }

  get zoom(): number {
    return this.zoomLevel;
  }

  get locked(): boolean {
    if (this.freeLook) return false;
    return (this.holdLock || this.toggleLock) && this.followTarget !== null;
  }

  get lockMode(): CameraLockMode {
    if (this.holdLock) return 'hold';
    if (this.toggleLock) return 'toggle';
    return 'free';
  }

  get target(): THREE.Object3D | null {
    return this.followTarget;
  }

  setFollowTarget(target: THREE.Object3D | null): void {
    this.followTarget = target;
  }

  setToggleLock(locked: boolean): void {
    this.toggleLock = locked;
  }

  /** Instantly center the camera on a ground position (unlocks toggle lock). */
  focusPosition(x: number, z: number): void {
    if (!this.freeLook) this.toggleLock = false;
    this.focus.set(x, 0, z);
    this.clampFocus();
    this.applyTransform();
  }

  setZoom(zoom: number): void {
    this.targetZoom = THREE.MathUtils.clamp(zoom, this.minZoom, this.maxZoom);
  }

  setBounds(bounds: MapBounds): void {
    this.bounds = bounds;
    this.clampFocus();
    if (this.freeLook) this.frameMap();
  }

  /**
   * Free camera. On: pull back until the whole map is in frame and ignore the
   * champion, alive or dead. Off: return to the follow camera.
   */
  setFreeLook(on: boolean): void {
    if (this.freeLook === on) {
      if (on) this.frameMap();
      return;
    }
    this.freeLook = on;
    this.pointers.clear();
    this.dragging = false;
    this.pinchDist = 0;
    if (on) {
      this.holdLock = false;
      this.toggleLock = false;
      this.camera.far = 8000;
      this.camera.updateProjectionMatrix();
      this.frameMap();
      return;
    }
    this.maxZoom = this.playMaxZoom;
    this.camera.far = this.playFar;
    this.camera.updateProjectionMatrix();
    this.setZoom(Math.min(this.zoomLevel, this.playMaxZoom));
    this.toggleLock = this.followTarget !== null;
  }

  /** Zoom and center so both map axes fit the current view, including portrait phones. */
  frameMap(): void {
    const b = this.bounds;
    const spanX = Math.max(1, b.maxX - b.minX);
    const spanZ = Math.max(1, b.maxZ - b.minZ);
    this.focus.set((b.minX + b.maxX) / 2, 0, (b.minZ + b.maxZ) / 2);
    const aspect = Math.max(0.2, this.camera.aspect || 1);
    const vFov = THREE.MathUtils.degToRad(this.camera.fov);
    const hFov = 2 * Math.atan(Math.tan(vFov / 2) * aspect);
    const distW = (spanX * 0.5) / Math.max(0.05, Math.tan(hFov / 2));
    const distD = (spanZ * 0.5) * Math.sin(this.pitch) / Math.max(0.05, Math.tan(vFov / 2));
    const dist = Math.max(distW, distD) * 1.14;
    this.maxZoom = Math.max(this.playMaxZoom, dist / this.baseDistance + 1);
    const zoom = THREE.MathUtils.clamp(dist / this.baseDistance, this.minZoom, this.maxZoom);
    this.zoomLevel = this.targetZoom = zoom;
    this.clampFocus();
    this.applyTransform();
  }

  resize(aspect: number): void {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  update(dt: number): void {
    const step = Math.min(dt, 0.1);

    // Zoom smoothing.
    if (Math.abs(this.targetZoom - this.zoomLevel) > 1e-4) {
      this.zoomLevel += (this.targetZoom - this.zoomLevel) * (1 - Math.exp(-12 * step));
    } else {
      this.zoomLevel = this.targetZoom;
    }

    let panX = 0;
    let panZ = 0;

    if (this.keyboardPan) {
      // Arrow keys only: W/E/D/A/S are reserved for abilities, summoners, attack-move and stop.
      if (this.keys.has('ArrowUp')) panZ += 1;
      if (this.keys.has('ArrowDown')) panZ -= 1;
      if (this.keys.has('ArrowRight')) panX += 1;
      if (this.keys.has('ArrowLeft')) panX -= 1;
    }

    if (this.edgePan && this.pointerInside && !this.dragging && document.hasFocus()) {
      const w = this.dom.clientWidth || window.innerWidth;
      const h = this.dom.clientHeight || window.innerHeight;
      const e = this.edgeSizePx;
      if (this.pointerX <= e) panX -= 1;
      else if (this.pointerX >= w - e) panX += 1;
      if (this.pointerY <= e) panZ += 1;
      else if (this.pointerY >= h - e) panZ -= 1;
    }

    const wantsPan = panX !== 0 || panZ !== 0;
    if (wantsPan) {
      this.toggleLock = false;
      const len = Math.hypot(panX, panZ) || 1;
      const speed = this.panSpeed * this.zoomLevel * step;
      this.focus.addScaledVector(this.rightDir, (panX / len) * speed);
      this.focus.addScaledVector(this.forwardDir, (panZ / len) * speed);
    }

    if (this.locked && this.followTarget && !this.freeLook) {
      this.followTarget.getWorldPosition(this.tmp);
      const k = 1 - Math.exp(-this.followLerp * step);
      this.focus.x += (this.tmp.x - this.focus.x) * k;
      this.focus.z += (this.tmp.z - this.focus.z) * k;
      this.focus.y = 0;
    }

    this.clampFocus();
    this.applyTransform();
  }

  private clampFocus(): void {
    const b = this.bounds;
    this.focus.x = THREE.MathUtils.clamp(this.focus.x, b.minX, b.maxX);
    this.focus.z = THREE.MathUtils.clamp(this.focus.z, b.minZ, b.maxZ);
  }

  private applyTransform(): void {
    const dist = this.baseDistance * this.zoomLevel;
    this.camera.position.copy(this.focus).addScaledVector(this.offsetDir, dist);
    this.camera.lookAt(this.focus);
    this.camera.updateMatrixWorld();
  }

  /** Convert a pixel drag delta into a ground-plane pan. */
  private dragPan(dxPx: number, dyPx: number): void {
    const h = this.dom.clientHeight || window.innerHeight;
    const dist = this.baseDistance * this.zoomLevel;
    const worldPerPx = (2 * dist * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2))) / h;
    // Ground foreshortening along screen-vertical.
    const forwardScale = 1 / Math.max(0.2, Math.sin(this.pitch));
    this.focus.addScaledVector(this.rightDir, -dxPx * worldPerPx);
    this.focus.addScaledVector(this.forwardDir, dyPx * worldPerPx * forwardScale);
    this.toggleLock = false;
    this.clampFocus();
  }

  private pointerSpan(): number {
    const pts = [...this.pointers.values()];
    if (pts.length < 2) return 0;
    return Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
  }

  private bindEvents(): void {
    const on = <K extends keyof HTMLElementEventMap>(
      el: HTMLElement | Window,
      type: K | string,
      fn: (ev: any) => void,
      opts?: AddEventListenerOptions,
    ): void => {
      el.addEventListener(type, fn as EventListener, opts);
      this.listeners.push(() => el.removeEventListener(type, fn as EventListener, opts));
    };

    on(window, 'keydown', (e: KeyboardEvent) => {
      if (isTyping(e)) return;
      this.keys.add(e.code);
      if (e.code === 'Space') {
        this.holdLock = true;
        e.preventDefault();
      }
      if (e.code === 'KeyY' && !e.repeat) this.toggleLock = !this.toggleLock;
    });
    on(window, 'keyup', (e: KeyboardEvent) => {
      this.keys.delete(e.code);
      if (e.code === 'Space') this.holdLock = false;
    });
    on(window, 'blur', () => {
      this.keys.clear();
      this.holdLock = false;
      this.dragging = false;
      this.pointerInside = false;
    });

    on(this.dom, 'pointermove', (e: PointerEvent) => {
      if (this.freeLook && this.pointers.has(e.pointerId)) {
        this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (this.pointers.size >= 2) {
          const span = this.pointerSpan();
          if (this.pinchDist > 10 && span > 10) this.setZoom(this.targetZoom * (this.pinchDist / span));
          this.pinchDist = span;
        } else if (this.dragging) {
          this.dragPan(e.clientX - this.dragLastX, e.clientY - this.dragLastY);
          this.dragLastX = e.clientX;
          this.dragLastY = e.clientY;
        }
        e.preventDefault();
        e.stopImmediatePropagation();
        return;
      }
      // Touch fingers never drive desktop edge-pan.
      if (e.pointerType === 'touch') {
        this.pointerInside = false;
        return;
      }
      const rect = this.dom.getBoundingClientRect();
      this.pointerX = e.clientX - rect.left;
      this.pointerY = e.clientY - rect.top;
      this.pointerInside = true;
      if (this.dragging) {
        this.dragPan(e.clientX - this.dragLastX, e.clientY - this.dragLastY);
        this.dragLastX = e.clientX;
        this.dragLastY = e.clientY;
      }
    });
    on(this.dom, 'pointerleave', () => {
      this.pointerInside = false;
    });
    on(this.dom, 'pointerdown', (e: PointerEvent) => {
      if (this.freeLook && (e.button === 0 || e.pointerType === 'touch')) {
        this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        this.dragging = this.pointers.size === 1;
        this.dragLastX = e.clientX;
        this.dragLastY = e.clientY;
        if (this.pointers.size >= 2) this.pinchDist = this.pointerSpan();
        try { (e.target as Element).setPointerCapture?.(e.pointerId); } catch { /* ignore */ }
        e.preventDefault();
        e.stopImmediatePropagation();
        return;
      }
      if (e.button === 1) {
        this.dragging = true;
        this.dragLastX = e.clientX;
        this.dragLastY = e.clientY;
        e.preventDefault();
      }
    });
    on(window, 'pointerup', (e: PointerEvent) => {
      if (this.pointers.has(e.pointerId)) {
        this.pointers.delete(e.pointerId);
        this.dragging = this.pointers.size === 1;
        if (this.pointers.size < 2) this.pinchDist = 0;
        if (this.pointers.size === 1) {
          const only = [...this.pointers.values()][0];
          this.dragLastX = only.x;
          this.dragLastY = only.y;
        }
        return;
      }
      if (e.button === 1) this.dragging = false;
    });
    on(window, 'pointercancel', (e: PointerEvent) => {
      this.pointers.delete(e.pointerId);
      if (this.pointers.size === 0) this.dragging = false;
    });
    on(this.dom, 'auxclick', (e: MouseEvent) => {
      if (e.button === 1) e.preventDefault();
    });
    on(
      this.dom,
      'wheel',
      (e: WheelEvent) => {
        e.preventDefault();
        const factor = Math.exp(e.deltaY * 0.0012);
        this.setZoom(this.targetZoom * factor);
      },
      { passive: false },
    );
    on(this.dom, 'contextmenu', (e: MouseEvent) => e.preventDefault());
  }

  dispose(): void {
    for (const off of this.listeners) off();
    this.listeners.length = 0;
  }
}

export function isTyping(e: KeyboardEvent): boolean {
  const t = e.target as HTMLElement | null;
  if (!t) return false;
  const tag = t.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || t.isContentEditable;
}
