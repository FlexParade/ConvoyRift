/**
 * CONVOY RIFT — 3D stealth bushes & ambush visibility.
 *
 * Art & UI Director owned module. Renders instanced tall-grass clusters at the bush
 * zones defined by Lead Gameplay Engineer's MapConfig (`bushes` / `bushZones` /
 * `stealthBushes`), falling back to the arena layout's existing brush patches, and
 * drives stealth visuals: a translucent teal sheen on the local player while hidden,
 * and hiding enemy champion meshes + healthbars (and minimap dots via `visible`)
 * while they are stealthed in a bush outside the player's vision.
 */
import * as THREE from 'three';
import type { MobaModelLoader } from '../engine/modelLoader';
import { tuneObjectForColor } from '../engine/renderer';

export interface BushZone {
  id: string;
  x: number;
  z: number;
  radius: number;
  kind?: string;
}

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => !!v && typeof v === 'object';

const BUSH_KEYS = ['bushes', 'bushZones', 'stealthBushes', 'brushZones', 'brushPatches', 'bushPatches'];

function toZone(raw: unknown, i: number): BushZone | null {
  if (!isRec(raw)) return null;
  const pos = isRec(raw.position) ? raw.position : isRec(raw.center) ? raw.center : raw;
  const x = typeof pos.x === 'number' ? pos.x : undefined;
  const z = typeof pos.z === 'number' ? pos.z : typeof pos.y === 'number' && pos.x !== undefined ? (pos.y as number) : undefined;
  if (x === undefined || z === undefined) return null;
  let radius = typeof raw.radius === 'number' ? raw.radius : typeof raw.r === 'number' ? raw.r : undefined;
  if (radius === undefined && typeof raw.width === 'number') {
    radius = Math.max(raw.width, typeof raw.depth === 'number' ? raw.depth : typeof raw.height === 'number' ? raw.height : raw.width) / 2;
  }
  return {
    id: typeof raw.id === 'string' || typeof raw.id === 'number' ? String(raw.id) : 'bush_' + i,
    x, z,
    radius: radius ?? 2.5,
    kind: typeof raw.kind === 'string' ? raw.kind : typeof raw.zone === 'string' ? raw.zone : typeof raw.type === 'string' ? raw.type : undefined,
  };
}

function findBushList(...sources: unknown[]): unknown[] | null {
  for (const src of sources) {
    if (!isRec(src)) continue;
    for (const k of BUSH_KEYS) {
      const v = src[k];
      if (Array.isArray(v) && v.length) return v;
      if (v instanceof Map && v.size) return Array.from(v.values());
    }
  }
  return null;
}

/**
 * Resolves bush zones. `fromMapConfig` is true when the zones came from gameplay data
 * (MapConfig / match), false when falling back to the arena's decorative brush patches.
 */
export function resolveBushZones(opts: { mapConfig?: unknown; match?: unknown; layoutBrushPatches?: unknown }): { zones: BushZone[]; fromMapConfig: boolean } {
  const gameplay = findBushList(opts.mapConfig, opts.match, isRec(opts.match) ? opts.match.world : undefined);
  const list = gameplay ?? (Array.isArray(opts.layoutBrushPatches) ? opts.layoutBrushPatches : []);
  const zones = list.map(toZone).filter((z): z is BushZone => !!z);
  return { zones, fromMapConfig: !!gameplay };
}

export function bushIndexAt(zones: readonly BushZone[], x: number, z: number): number {
  for (let i = 0; i < zones.length; i++) {
    const b = zones[i];
    if (Math.hypot(x - b.x, z - b.z) <= b.radius) return i;
  }
  return -1;
}

// ------------------------------------------------------------------ geometry

function grassTuftGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const colors: number[] = [];
  const base = new THREE.Color(0x0f5a45);
  const mid = new THREE.Color(0x1f8f6a);
  const tip = new THREE.Color(0x5fe0b0);
  let seed = 1337;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const blades = 11;
  for (let i = 0; i < blades; i++) {
    const a = (i / blades) * Math.PI * 2 + rnd() * 0.5;
    const r = 0.15 + rnd() * 0.6;
    const h = 1.25 + rnd() * 0.75;
    const w = 0.13 + rnd() * 0.08;
    const lean = 0.25 + rnd() * 0.35;
    const cx = Math.cos(a) * r, cz = Math.sin(a) * r;
    const sx = Math.cos(a + Math.PI / 2), sz = Math.sin(a + Math.PI / 2);
    const tx = cx + Math.cos(a) * lean, tz = cz + Math.sin(a) * lean;
    // Two triangles per blade (quad), slight bend at mid.
    const mx = (cx + tx) / 2, mz = (cz + tz) / 2;
    const v = [
      [cx - sx * w, 0, cz - sz * w], [cx + sx * w, 0, cz + sz * w],
      [mx + sx * w * 0.6, h * 0.55, mz + sz * w * 0.6], [mx - sx * w * 0.6, h * 0.55, mz - sz * w * 0.6],
      [tx, h, tz],
    ];
    const tris = [[0, 1, 2], [0, 2, 3], [3, 2, 4]];
    const cols = [base, base, tip, mid, tip];
    for (const t of tris) for (const idx of t) {
      positions.push(v[idx][0], v[idx][1], v[idx][2]);
      colors.push(cols[idx].r, cols[idx].g, cols[idx].b);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  g.computeVertexNormals();
  return g;
}

export interface StealthBushFieldOptions {
  zones: BushZone[];
  /** Render geometry. False when the arena already draws brush at these zones. */
  render: boolean;
  parent: THREE.Object3D;
}

export class StealthBushField {
  readonly group = new THREE.Group();
  zones: BushZone[];
  private mesh: THREE.InstancedMesh | null = null;
  private bases: { x: number; z: number; rotY: number; scale: number; phase: number }[] = [];
  private material: THREE.MeshStandardMaterial | null = null;
  private geometry: THREE.BufferGeometry | null = null;
  private time = 0;
  private m4 = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();
  private p = new THREE.Vector3();
  private s = new THREE.Vector3();
  private rendered: boolean;
  private disturbers: { x: number; z: number }[] = [];
  private viewer: { x: number; z: number } | null = null;
  private rustle = new Float32Array(0);
  private glbApplied = false;

  constructor(opts: StealthBushFieldOptions) {
    this.zones = opts.zones;
    this.rendered = opts.render;
    this.group.name = 'StealthBushes';
    opts.parent.add(this.group);
    if (opts.render) this.build();
  }

  get rendersGeometry(): boolean { return this.rendered; }
  get instanceCount(): number { return this.bases.length; }

  private build(): void {
    let seed = 99;
    const rnd = () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; };
    this.bases = [];
    for (const zone of this.zones) {
      const n = Math.max(6, Math.round(zone.radius * zone.radius * 1.6));
      for (let i = 0; i < n; i++) {
        const a = rnd() * Math.PI * 2;
        const r = Math.sqrt(rnd()) * zone.radius * 0.92;
        const x = zone.x + Math.cos(a) * r, z = zone.z + Math.sin(a) * r;
        this.bases.push({ x, z, rotY: rnd() * Math.PI * 2, scale: 0.85 + rnd() * 0.45, phase: x * 0.37 + z * 0.29 });
      }
    }
    this.geometry = grassTuftGeometry();
    this.material = new THREE.MeshStandardMaterial({
      vertexColors: true, roughness: 0.85, flatShading: true, side: THREE.DoubleSide,
      transparent: true, opacity: 0.86, depthWrite: false,
      emissive: new THREE.Color(0x0a3d33), emissiveIntensity: 0.35,
    });
    this.mesh = new THREE.InstancedMesh(this.geometry, this.material, Math.max(1, this.bases.length));
    this.mesh.name = 'StealthBushTufts';
    this.mesh.count = this.bases.length;
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = true;
    this.mesh.renderOrder = 2;
    this.mesh.frustumCulled = false;
    this.writeMatrices(0);
    this.group.add(this.mesh);
    // Soft ground shadow disc per zone to read the ambush area from the isometric camera.
    const discGeo = new THREE.CircleGeometry(1, 24);
    const discMat = new THREE.MeshBasicMaterial({ color: 0x06281f, transparent: true, opacity: 0.28, depthWrite: false });
    for (const zone of this.zones) {
      const disc = new THREE.Mesh(discGeo, discMat);
      disc.rotation.x = -Math.PI / 2;
      disc.position.set(zone.x, 0.03, zone.z);
      disc.scale.setScalar(zone.radius * 1.05);
      disc.renderOrder = 1;
      this.group.add(disc);
    }
    this.group.userData.discGeo = discGeo;
    this.group.userData.discMat = discMat;
  }

  private writeMatrices(time: number): void {
    if (!this.mesh) return;
    if (this.rustle.length !== this.bases.length) this.rustle = new Float32Array(this.bases.length);
    for (let i = 0; i < this.bases.length; i++) {
      const b = this.bases[i];
      // Ambient wind: travelling wave across the field plus a faster flutter.
      const wind = Math.sin(time * 1.3 + b.phase) * 0.08 + Math.sin(time * 3.1 + b.phase * 1.7) * 0.025;
      let tiltX = wind;
      let tiltZ = wind * 0.6 + Math.cos(time * 0.9 + b.phase) * 0.03;
      let pushX = 0, pushZ = 0;
      let scaleY = 1;
      let target = 0;
      for (const d of this.disturbers) {
        const dx = b.x - d.x, dz = b.z - d.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 2.4) {
          const k = 1 - dist / 2.4;
          target = Math.max(target, k);
          const inv = dist > 1e-3 ? 1 / dist : 0;
          pushX += dx * inv * k * 0.55;
          pushZ += dz * inv * k * 0.55;
          // Bend away from the unit.
          tiltX += dz * inv * k * 0.45;
          tiltZ -= dx * inv * k * 0.45;
        }
      }
      // Smooth rustle so blades spring back after units pass.
      this.rustle[i] += (target - this.rustle[i]) * 0.18;
      const rs = this.rustle[i];
      if (rs > 0.01) {
        tiltX += Math.sin(time * 14 + b.phase) * 0.12 * rs;
        tiltZ += Math.cos(time * 12 + b.phase) * 0.1 * rs;
      }
      let sxz = 1;
      // Part / shrink grass around the local player standing inside a bush so the crouched champion reads clearly.
      if (this.viewer) {
        const dv = Math.hypot(b.x - this.viewer.x, b.z - this.viewer.z);
        if (dv < 2.6) {
          const k = 1 - dv / 2.6;
          scaleY = 1 - 0.62 * k;
          sxz = 1 - 0.35 * k;
          const inv = dv > 1e-3 ? 1 / dv : 0;
          pushX += (b.x - this.viewer.x) * inv * k * 0.9;
          pushZ += (b.z - this.viewer.z) * inv * k * 0.9;
        }
      }
      this.e.set(tiltX, b.rotY, tiltZ);
      this.q.setFromEuler(this.e);
      this.p.set(b.x + pushX, 0, b.z + pushZ);
      this.s.set(b.scale * sxz, b.scale * scaleY, b.scale * sxz);
      this.m4.compose(this.p, this.q, this.s);
      this.mesh.setMatrixAt(i, this.m4);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  update(dt: number): void {
    if (!this.mesh) return;
    this.time += dt;
    this.writeMatrices(this.time);
  }

  bushAt(x: number, z: number): number { return bushIndexAt(this.zones, x, z); }

  /** Units moving through bushes (champions, mobs) — drives reactive rustle/parting. */
  setDisturbers(list: { x: number; z: number }[], viewer: { x: number; z: number } | null): void {
    this.disturbers = list;
    this.viewer = viewer;
  }

  get usesGlb(): boolean { return this.glbApplied; }

  /** Swap procedural tufts for the Meshy stealth_bush.glb (instanced, shared geometry/material). */
  async applyGlb(models: MobaModelLoader): Promise<boolean> {
    if (!this.rendered || !this.mesh) return false;
    const url = await models.resolveModel('stealth_bush');
    if (!url) return false;
    const loaded = await models.load('stealth_bush', { kind: 'prop' });
    if (loaded.source !== 'glb' || !this.mesh) return false;
    tuneObjectForColor(loaded.root);
    loaded.root.updateMatrixWorld(true);
    let src: THREE.Mesh | null = null;
    loaded.root.traverse((o) => { const m = o as THREE.Mesh; if (!src && m.isMesh) src = m; });
    if (!src) return false;
    const mesh = src as THREE.Mesh;
    const geo = mesh.geometry.clone();
    geo.applyMatrix4(mesh.matrixWorld);
    geo.computeBoundingBox();
    const box = geo.boundingBox!;
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const sc = size.y > 1e-5 ? 1.4 / size.y : 1;
    geo.translate(-center.x, -box.min.y, -center.z);
    geo.scale(sc, sc, sc);
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
    const mat = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material).clone() as THREE.MeshStandardMaterial;
    mat.side = THREE.DoubleSide;
    // Fewer, larger clumps: one GLB bush covers several procedural tufts.
    const zones = this.zones;
    let seed = 4242;
    const rnd = () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; };
    const bases: typeof this.bases = [];
    for (const zone of zones) {
      const n = Math.max(3, Math.min(6, Math.round(zone.radius * 0.9)));
      for (let i = 0; i < n; i++) {
        const a = rnd() * Math.PI * 2;
        const r = Math.sqrt(rnd()) * zone.radius * 0.8;
        const x = zone.x + Math.cos(a) * r, z = zone.z + Math.sin(a) * r;
        bases.push({ x, z, rotY: rnd() * Math.PI * 2, scale: 1.15 + rnd() * 0.4, phase: x * 0.37 + z * 0.29 });
      }
    }
    const old = this.mesh;
    this.group.remove(old);
    old.dispose();
    this.geometry?.dispose();
    this.material?.dispose();
    this.bases = bases;
    this.geometry = geo;
    this.material = mat;
    this.mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, bases.length));
    this.mesh.name = 'StealthBushGLB';
    this.mesh.count = bases.length;
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    this.group.add(this.mesh);
    this.rustle = new Float32Array(bases.length);
    this.glbApplied = true;
    this.group.userData.stageModel = 'stealth_bush';
    this.writeMatrices(this.time);
    return true;
  }

  dispose(): void {
    this.mesh?.dispose();
    this.geometry?.dispose();
    this.material?.dispose();
    (this.group.userData.discGeo as THREE.BufferGeometry | undefined)?.dispose();
    (this.group.userData.discMat as THREE.Material | undefined)?.dispose();
    this.group.removeFromParent();
  }
}

// ------------------------------------------------------------------ stealth visuals

interface SavedMaterial {
  material: THREE.Material;
  opacity: number;
  transparent: boolean;
  depthWrite: boolean;
  emissive: THREE.Color | null;
  emissiveIntensity: number;
  color: THREE.Color | null;
}

interface StealthRecord {
  tinted: boolean;
  saved: Map<THREE.Mesh, SavedMaterial>;
  cloned: boolean;
}

const records = new WeakMap<THREE.Object3D, StealthRecord>();

function record(root: THREE.Object3D): StealthRecord {
  let r = records.get(root);
  if (!r) { r = { tinted: false, saved: new Map(), cloned: false }; records.set(root, r); }
  return r;
}

/** Clone materials once so tinting one champion never bleeds into shared GLB materials. */
function ensureUniqueMaterials(root: THREE.Object3D, r: StealthRecord): void {
  if (r.cloned) return;
  root.traverse(o => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || mesh.name === 'hpbar') return;
    if (Array.isArray(mesh.material)) mesh.material = mesh.material.map(m => m.clone());
    else if (mesh.material) mesh.material = mesh.material.clone();
  });
  r.cloned = true;
}

function applyTint(root: THREE.Object3D, r: StealthRecord): void {
  ensureUniqueMaterials(root, r);
  root.traverse(o => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || mesh.name === 'hpbar') return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of mats) {
      if (!m) continue;
      const std = m as THREE.MeshStandardMaterial;
      if (r.saved.has(mesh)) continue; // already shadowed
      {
        r.saved.set(mesh, {
          material: m, opacity: m.opacity, transparent: m.transparent, depthWrite: m.depthWrite,
          emissive: std.emissive ? std.emissive.clone() : null, emissiveIntensity: std.emissiveIntensity ?? 0,
          color: std.color ? std.color.clone() : null,
        });
      }
      // Stealth shadow cue: darken the model and make it slightly translucent.
      if (std.color) std.color.multiplyScalar(0.32);
      m.transparent = true;
      m.opacity = Math.min(m.opacity, 0.72);
      if (std.emissive) {
        std.emissive.multiplyScalar(0.15);
        std.emissiveIntensity = (std.emissiveIntensity ?? 0) * 0.2;
      }
      m.needsUpdate = true;
    }
  });
  r.tinted = true;
}

const savedOrder = new WeakMap<THREE.Object3D, Map<THREE.Object3D, number>>();
/** Draw a shadowed stealthed champion above the bush grass (renderOrder 2) so the crouch + shadow cue stays readable. */
function setStealthOrder(root: THREE.Object3D, on: boolean): void {
  let saved = savedOrder.get(root);
  if (on) {
    if (!saved) { saved = new Map(); savedOrder.set(root, saved); }
    root.traverse(o => {
      if (!(o as THREE.Mesh).isMesh || o.name === 'hpbar') return;
      if (!saved!.has(o)) saved!.set(o, o.renderOrder);
      o.renderOrder = 3;
    });
  } else if (saved) {
    for (const [o, order] of saved) o.renderOrder = order;
    savedOrder.delete(root);
  }
}

function restoreTint(root: THREE.Object3D, r: StealthRecord): void {
  for (const s of r.saved.values()) {
    const m = s.material;
    m.opacity = s.opacity;
    m.transparent = s.transparent;
    m.depthWrite = s.depthWrite;
    const std = m as THREE.MeshStandardMaterial;
    if (s.emissive && std.emissive) {
      std.emissive.copy(s.emissive);
      std.emissiveIntensity = s.emissiveIntensity;
    }
    if (s.color && std.color) std.color.copy(s.color);
    m.needsUpdate = true;
  }
  r.saved.clear();
  r.tinted = false;
  void root;
}

export interface StealthChampionLike {
  id: string;
  team: string;
  x: number;
  z: number;
  alive: boolean;
  isPlayer?: boolean;
  effects?: { kind: string }[];
  inBushId?: string | null;
  bushId?: string | number | null;
  stealthed?: boolean;
  visibleToEnemy?: boolean;
}

export interface StealthVisualLike {
  root: THREE.Object3D;
  hpBar: THREE.Object3D | null;
}

export interface StealthFrameResult {
  playerStealthed: boolean;
  /** Enemy champion ids hidden from the local player this frame. */
  hiddenEnemies: Set<string>;
}

const IN_BUSH_KEYS = ['inBush', 'isInBush', 'insideBush', 'inBrush'];

function gameplayBush(c: StealthChampionLike, zones: readonly BushZone[]): number | null {
  if (typeof c.inBushId === 'string') {
    const idx = zones.findIndex(z => z.id === c.inBushId);
    return idx >= 0 ? idx : -2;
  }
  if (c.inBushId === null) return -1;
  if (typeof c.bushId === 'string' || typeof c.bushId === 'number') {
    const idx = zones.findIndex(z => z.id === String(c.bushId));
    return idx >= 0 ? idx : -2; // -2: in a bush gameplay knows but we don't; treat as unique bush
  }
  if (c.bushId === null) return -1;
  for (const k of IN_BUSH_KEYS) {
    if (typeof (c as unknown as Rec)[k] === 'boolean') return (c as unknown as Rec)[k] ? (bushIndexAt(zones, c.x, c.z) >= 0 ? bushIndexAt(zones, c.x, c.z) : -2) : -1;
  }
  return null;
}

function boolFlag(c: object, keys: string[]): boolean | null {
  const rec = c as Rec;
  for (const k of keys) if (typeof rec[k] === 'boolean') return rec[k] as boolean;
  return null;
}

/**
 * Computes and applies stealth visuals for one frame.
 * Call after the normal visual placement pass.
 */
export function updateStealthVisuals(
  champions: readonly StealthChampionLike[],
  visuals: Map<string, StealthVisualLike>,
  zones: readonly BushZone[],
  playerTeam: string,
  playerId: string | undefined,
): StealthFrameResult {
  const hiddenEnemies = new Set<string>();
  const player = champions.find(c => (playerId ? c.id === playerId : c.isPlayer)) ?? null;
  const bushOf = (c: StealthChampionLike): number => {
    const gp = gameplayBush(c, zones);
    return gp !== null ? gp : bushIndexAt(zones, c.x, c.z);
  };
  const playerBush = player && player.alive ? bushOf(player) : -1;

  // Allied vision sources: allied champions + (approx) nothing else; enemies seen by any ally are revealed.
  const allies = champions.filter(c => c.team === playerTeam && c.alive);
  const allyBushes = new Set(allies.map(bushOf).filter(b => b !== -1));

  let playerStealthed = false;

  for (const c of champions) {
    const v = visuals.get(c.id);
    if (!v) continue;
    const r = record(v.root);
    const bush = c.alive ? bushOf(c) : -1;
    const isLocal = player ? c.id === player.id : !!c.isPlayer;

    if (c.team === playerTeam) {
      const flag = boolFlag(c, ['stealthed', 'isStealthed', 'isHidden']);
      const hidden = bush !== -1 || flag === true;
      if (isLocal) {
        const selfFlag = boolFlag(c, ['stealthed']);
        playerStealthed = c.alive && (bush !== -1 || selfFlag === true);
        if (playerStealthed && !r.tinted) applyTint(v.root, r);
        else if (playerStealthed && r.tinted) applyTintIfNewMeshes(v.root, r);
        else if (!playerStealthed && r.tinted) restoreTint(v.root, r);
        setStealthOrder(v.root, playerStealthed);
      } else if (hidden && c.alive) {
        // Allies in bushes stay visible but get a faint sheen.
        if (!r.tinted) applyTint(v.root, r);
      } else if (r.tinted) restoreTint(v.root, r);
      if (!v.root.visible && c.alive) v.root.visible = true;
      continue;
    }

    // Enemy.
    if (r.tinted) restoreTint(v.root, r);
    let hidden = false;
    if (c.alive) {
      // Lead Gameplay Engineer's BushSystem publishes the authoritative flags.
      const visibleFlag = boolFlag(c, ['visibleToEnemy', 'visibleToPlayer', 'visibleToEnemies']);
      const stealthFlag = boolFlag(c, ['stealthed', 'isStealthed']);
      if (visibleFlag !== null) hidden = !visibleFlag;
      else if (stealthFlag !== null) hidden = stealthFlag;
      else if (bush !== -1) {
        const revealed = boolFlag(c, ['revealed', 'isRevealed']);
        const sameBush = bush === playerBush || allyBushes.has(bush);
        hidden = revealed !== true && !sameBush;
      }
    }
    if (hidden) {
      hiddenEnemies.add(c.id);
      v.root.visible = false;
      if (v.hpBar) v.hpBar.visible = false;
    } else if (c.alive) {
      v.root.visible = true;
    }
  }
  return { playerStealthed, hiddenEnemies };
}

/** Models load asynchronously; tint meshes that appeared after the tint was applied. */
function applyTintIfNewMeshes(root: THREE.Object3D, r: StealthRecord): void {
  let missing = false;
  root.traverse(o => {
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh && !r.saved.has(mesh)) missing = true;
  });
  if (!missing) return;
  // New meshes may share materials; clone only unseen ones.
  root.traverse(o => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || r.saved.has(mesh)) return;
    if (Array.isArray(mesh.material)) mesh.material = mesh.material.map(m => m.clone());
    else if (mesh.material) mesh.material = mesh.material.clone();
  });
  applyTint(root, r);
}
