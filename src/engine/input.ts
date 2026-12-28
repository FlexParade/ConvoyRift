import * as THREE from 'three';
import { isTyping } from './camera';

export type Team = 'blue' | 'red' | 'neutral';
export type AbilitySlot = 'Q' | 'W' | 'E' | 'R' | 'D' | 'F';
export type ItemSlot = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;

export interface RegisteredTarget {
  id: string;
  object: THREE.Object3D;
  team: Team;
  /** Optional flag pods can flip to make a target unclickable (dead, untargetable). */
  targetable: boolean;
}

export interface MobaInputHandlers {
  onMoveCommand?: (point: THREE.Vector3) => void;
  onAttackCommand?: (targetId: string, point: THREE.Vector3) => void;
  /** Fired on left-click after pressing A (attack-move). */
  onAttackMove?: (point: THREE.Vector3, hoveredTargetId: string | null) => void;
  onCastAbility?: (slot: AbilitySlot, aimPoint: THREE.Vector3, hoveredTargetId: string | null) => void;
  onStop?: () => void;
  onRecall?: () => void;
  onItem?: (slot: ItemSlot) => void;
  onHoverTarget?: (targetId: string | null) => void;
}

export interface MobaInputOptions {
  /** Team of the local player; targets on other non-neutral? Enemy = any team !== playerTeam. */
  playerTeam?: Team;
  /** Show the animated ground click ring (default true). */
  clickIndicator?: boolean;
  /** Scene that receives the click indicator ring. */
  scene?: THREE.Scene;
  /**
   * Cast mode: 'quick' (default) casts immediately toward the cursor on key press (LoL quick-cast).
   * 'normal' arms the slot; the next left-click casts.
   */
  castMode?: 'quick' | 'normal';
}

interface Ring {
  mesh: THREE.Mesh;
  age: number;
  life: number;
  color: THREE.Color;
}

const RING_LIFE = 0.45;

/**
 * MOBA input: ground-plane raycasting, targetable entity registry, right-click move/attack,
 * Q/W/E/R + D/F casts, S stop, A attack-move, B recall, 1-6 items, hover tracking,
 * and animated click rings.
 */
export class MobaInput {
  readonly handlers: MobaInputHandlers = {};
  readonly cursorWorldPos = new THREE.Vector3();
  hoveredTargetId: string | null = null;
  playerTeam: Team;
  castMode: 'quick' | 'normal';
  clickIndicator: boolean;
  /** Slot armed by normal-cast or attack-move, if any. */
  armedSlot: AbilitySlot | 'attackMove' | null = null;
  /** Free-camera look ignores clicks so a drag does not also order a move. */
  commandsSuspended = false;

  private readonly dom: HTMLElement;
  private readonly camera: THREE.Camera;
  private readonly raycaster = new THREE.Raycaster();
  private readonly ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private readonly ndc = new THREE.Vector2();
  private readonly targets = new Map<string, RegisteredTarget>();
  private readonly listeners: Array<() => void> = [];
  private pointerX = 0;
  private pointerY = 0;
  private pointerValid = false;
  private scene: THREE.Scene | null;
  private readonly rings: Ring[] = [];
  private ringGeometry: THREE.RingGeometry | null = null;

  constructor(dom: HTMLElement, camera: THREE.Camera, options: MobaInputOptions = {}) {
    this.dom = dom;
    this.camera = camera;
    this.playerTeam = options.playerTeam ?? 'blue';
    this.castMode = options.castMode ?? 'quick';
    this.clickIndicator = options.clickIndicator ?? true;
    this.scene = options.scene ?? null;
    this.bindEvents();
  }

  /** Register callbacks (merged with existing ones). */
  on(handlers: MobaInputHandlers): this {
    Object.assign(this.handlers, handlers);
    return this;
  }

  setScene(scene: THREE.Scene): void {
    this.scene = scene;
  }

  registerTarget(id: string, object: THREE.Object3D, team: Team, targetable = true): void {
    object.userData.mobaTargetId = id;
    this.targets.set(id, { id, object, team, targetable });
  }

  unregisterTarget(id: string): void {
    const t = this.targets.get(id);
    if (t && t.object.userData.mobaTargetId === id) delete t.object.userData.mobaTargetId;
    this.targets.delete(id);
    if (this.hoveredTargetId === id) this.hoveredTargetId = null;
  }

  setTargetable(id: string, targetable: boolean): void {
    const t = this.targets.get(id);
    if (t) t.targetable = targetable;
  }

  getTarget(id: string): RegisteredTarget | undefined {
    return this.targets.get(id);
  }

  isEnemy(id: string): boolean {
    const t = this.targets.get(id);
    return !!t && t.team !== this.playerTeam;
  }

  /** Recompute hover + cursor world position. Call once per frame. */
  update(dt: number): void {
    if (this.pointerValid) this.pick(this.pointerX, this.pointerY);
    this.updateRings(dt);
  }

  /** Spawn an animated ground ring at a world point. */
  showClickRing(point: THREE.Vector3, color: THREE.ColorRepresentation = 0x4dff7a): void {
    if (!this.clickIndicator || !this.scene) return;
    if (!this.ringGeometry) this.ringGeometry = new THREE.RingGeometry(0.55, 0.8, 40);
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.95,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(this.ringGeometry, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(point.x, 0.06, point.z);
    mesh.renderOrder = 5;
    mesh.name = 'engine.clickRing';
    this.scene.add(mesh);
    this.rings.push({ mesh, age: 0, life: RING_LIFE, color: new THREE.Color(color) });
  }

  private updateRings(dt: number): void {
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.age += dt;
      const t = Math.min(1, r.age / r.life);
      // Shrink inward like LoL's click marker.
      const s = 1.6 - 0.9 * t;
      r.mesh.scale.setScalar(s);
      (r.mesh.material as THREE.MeshBasicMaterial).opacity = 0.95 * (1 - t);
      r.mesh.rotation.z += dt * 4;
      if (t >= 1) {
        r.mesh.removeFromParent();
        (r.mesh.material as THREE.Material).dispose();
        this.rings.splice(i, 1);
      }
    }
  }

  private setPointerFromEvent(e: MouseEvent): void {
    const rect = this.dom.getBoundingClientRect();
    this.pointerX = e.clientX - rect.left;
    this.pointerY = e.clientY - rect.top;
    this.pointerValid = true;
    this.ndc.set((this.pointerX / rect.width) * 2 - 1, -(this.pointerY / rect.height) * 2 + 1);
  }

  /** Raycast cursor: returns ground hit and hovered target id. */
  private pick(px: number, py: number): { ground: THREE.Vector3 | null; targetId: string | null } {
    const rect = this.dom.getBoundingClientRect();
    this.ndc.set((px / rect.width) * 2 - 1, -(py / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(this.ndc, this.camera);

    const groundHit = new THREE.Vector3();
    const hit = this.raycaster.ray.intersectPlane(this.ground, groundHit);
    if (hit) this.cursorWorldPos.copy(groundHit);

    let targetId: string | null = null;
    if (this.targets.size > 0) {
      const objects: THREE.Object3D[] = [];
      for (const t of this.targets.values()) if (t.targetable && t.object.visible) objects.push(t.object);
      const hits = this.raycaster.intersectObjects(objects, true);
      for (const h of hits) {
        let o: THREE.Object3D | null = h.object;
        while (o) {
          const id = o.userData.mobaTargetId as string | undefined;
          if (id && this.targets.has(id)) {
            targetId = id;
            break;
          }
          o = o.parent;
        }
        if (targetId) break;
      }
    }

    if (targetId !== this.hoveredTargetId) {
      this.hoveredTargetId = targetId;
      this.handlers.onHoverTarget?.(targetId);
    }
    return { ground: hit ? groundHit : null, targetId };
  }

  private handleRightClick(e: MouseEvent): void {
    if (this.commandsSuspended) return;
    this.armedSlot = null;
    this.setPointerFromEvent(e);
    const { ground, targetId } = this.pick(this.pointerX, this.pointerY);
    if (!ground) return;
    if (targetId && this.isEnemy(targetId)) {
      const t = this.targets.get(targetId)!;
      const p = new THREE.Vector3();
      t.object.getWorldPosition(p);
      this.showClickRing(p, t.team === 'neutral' ? 0xffd24d : 0xff4d4d);
      this.handlers.onAttackCommand?.(targetId, p.clone());
    } else {
      this.showClickRing(ground, 0x4dff7a);
      this.handlers.onMoveCommand?.(ground.clone());
    }
  }

  private handleLeftClick(e: MouseEvent): void {
    if (this.commandsSuspended) return;
    this.setPointerFromEvent(e);
    const { ground, targetId } = this.pick(this.pointerX, this.pointerY);
    if (!ground || !this.armedSlot) return;
    const slot = this.armedSlot;
    this.armedSlot = null;
    if (slot === 'attackMove') {
      if (targetId && this.isEnemy(targetId)) {
        const t = this.targets.get(targetId)!;
        const p = new THREE.Vector3();
        t.object.getWorldPosition(p);
        this.showClickRing(p, 0xff4d4d);
        this.handlers.onAttackCommand?.(targetId, p.clone());
      } else {
        this.showClickRing(ground, 0xff9a3d);
        this.handlers.onAttackMove?.(ground.clone(), targetId);
      }
      return;
    }
    this.handlers.onCastAbility?.(slot, ground.clone(), targetId);
  }

  private handleKey(e: KeyboardEvent): void {
    if (isTyping(e) || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    const code = e.code;
    let slot: AbilitySlot | null = null;
    if (code === 'KeyQ') slot = 'Q';
    else if (code === 'KeyW') slot = 'W';
    else if (code === 'KeyE') slot = 'E';
    else if (code === 'KeyR') slot = 'R';
    else if (code === 'KeyD') slot = 'D';
    else if (code === 'KeyF') slot = 'F';

    if (slot) {
      if (this.pointerValid) this.pick(this.pointerX, this.pointerY);
      if (this.castMode === 'normal' && (slot === 'Q' || slot === 'W' || slot === 'E' || slot === 'R')) {
        this.armedSlot = slot;
        return;
      }
      this.handlers.onCastAbility?.(slot, this.cursorWorldPos.clone(), this.hoveredTargetId);
      return;
    }

    if (code === 'KeyS') {
      this.armedSlot = null;
      this.handlers.onStop?.();
      return;
    }
    if (code === 'KeyA') {
      this.armedSlot = 'attackMove';
      return;
    }
    if (code === 'KeyB') {
      this.handlers.onRecall?.();
      return;
    }
    if (code === 'Escape') {
      this.armedSlot = null;
      return;
    }
    const digit = /^Digit([1-8])$/.exec(code) ?? /^Numpad([1-8])$/.exec(code);
    if (digit) {
      this.handlers.onItem?.(Number(digit[1]) as ItemSlot);
    }
  }

  private bindEvents(): void {
    const on = (el: HTMLElement | Window, type: string, fn: (ev: any) => void, opts?: AddEventListenerOptions): void => {
      el.addEventListener(type, fn as EventListener, opts);
      this.listeners.push(() => el.removeEventListener(type, fn as EventListener, opts));
    };

    on(this.dom, 'contextmenu', (e: MouseEvent) => e.preventDefault());
    on(this.dom, 'pointermove', (e: PointerEvent) => this.setPointerFromEvent(e));
    on(this.dom, 'pointerdown', (e: PointerEvent) => {
      if (e.button === 2) this.handleRightClick(e);
      else if (e.button === 0) this.handleLeftClick(e);
    });
    // Holding right-click keeps moving toward the cursor, like LoL.
    let lastHold = 0;
    on(this.dom, 'pointermove', (e: PointerEvent) => {
      if (this.commandsSuspended || (e.buttons & 2) === 0 || this.armedSlot) return;
      const now = performance.now();
      if (now - lastHold < 90) return;
      lastHold = now;
      this.setPointerFromEvent(e);
      const { ground, targetId } = this.pick(this.pointerX, this.pointerY);
      if (ground && !(targetId && this.isEnemy(targetId))) this.handlers.onMoveCommand?.(ground.clone());
    });
    on(window, 'keydown', (e: KeyboardEvent) => this.handleKey(e));
  }

  dispose(): void {
    for (const off of this.listeners) off();
    this.listeners.length = 0;
    for (const r of this.rings) {
      r.mesh.removeFromParent();
      (r.mesh.material as THREE.Material).dispose();
    }
    this.rings.length = 0;
    this.ringGeometry?.dispose();
    this.targets.clear();
  }
}
