/**
 * JungleProps.ts — stylized, high-readability jungle / forest props for the 3D MOBA alpha.
 *
 * Coordinate contract: right-handed, Y-up, 1 unit = 1 m, bottom-center pivots at Y = 0.
 * Repeated props are GPU-instanced (THREE.InstancedMesh) for 60 FPS.
 * Jungle monster fallbacks are procedural THREE.Group rigs with idle bob/breathe hooks,
 * plus an optional GLB swap-in so Meshy models can replace them later.
 */
import * as THREE from 'three';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type JungleMonsterKind =
  | 'golem'
  | 'blue_sentinel'
  | 'bramble'
  | 'red_bramble'
  | 'wolf'
  | 'raptor'
  | 'crab'
  | 'boss'
  /** Gameplay MonsterType aliases (src/game/types.ts). */
  | 'timber_golem'
  | 'briar_stalker'
  | 'apex_behemoth';

export type MonsterDenKind = 'blue_sentinel' | 'red_bramble' | 'wolf' | 'raptor' | 'crab' | 'boss';

export interface JungleMonsterRig {
  /** Root group. Pivot bottom-center, faces +Z. */
  group: THREE.Group;
  kind: JungleMonsterKind;
  /** Approximate height in metres (for HP bars / selection rings). */
  height: number;
  /** Approximate footprint radius in metres. */
  radius: number;
  /** True once a GLB replaced the procedural fallback. */
  usingGlb: boolean;
  /** Idle bob / breathe / secondary motion. Call every frame. */
  update(dt: number, time?: number): void;
  /** Swap the procedural fallback for a loaded GLB scene (keeps pivot + scale-to-height). */
  applyGlb(scene: THREE.Object3D): void;
  dispose(): void;
}

export interface JungleMonsterOptions {
  /** Uniform scale multiplier (default 1). */
  scale?: number;
  /** Tint override (hex). */
  tint?: number;
  /** Deterministic animation phase offset. */
  phase?: number;
}

export interface AnimatedProp {
  group: THREE.Object3D;
  update(dt: number, time: number): void;
}

export interface JungleScatterOptions {
  /** Half-extent of the square map. */
  halfExtent: number;
  /** Deterministic seed. */
  seed?: number;
  /** Density multiplier (default 1). */
  density?: number;
  /** Returns true if (x, z) is a valid spot for jungle props (off lanes, bases, camps...). */
  isValid: (x: number, z: number) => boolean;
  /** Optional brush patch centres. */
  brushPatches?: { x: number; z: number; radius: number }[];
  /** Optional ruin placements. */
  ruins?: { x: number; z: number; rotY: number; kind: 'pillar' | 'arch' }[];
  /** Optional lantern placements. */
  lanterns?: { x: number; z: number }[];
}

export interface JungleScatterResult {
  group: THREE.Group;
  animated: AnimatedProp[];
  stats: Record<string, number>;
  dispose(): void;
}

// ---------------------------------------------------------------------------
// Palette
// ---------------------------------------------------------------------------

export const JUNGLE_PALETTE = {
  trunk: 0x4a3324,
  trunkDark: 0x35241a,
  pineA: 0x1f5a3a,
  pineB: 0x2a7046,
  pineC: 0x17452e,
  canopyA: 0x2f7d45,
  canopyB: 0x3d9452,
  canopyC: 0x256a3c,
  canopyTip: 0x5fb35e,
  moss: 0x4f7a3a,
  stone: 0x6d7278,
  stoneDark: 0x4b4f55,
  stoneLight: 0x8b9096,
  runeCyan: 0x3fe0ff,
  runeAmber: 0xffb13b,
  runeViolet: 0xb46bff,
  brush: 0x3f8f3a,
  brushTip: 0x7cc24e,
  mushroomCap: 0x7a4bd6,
  mushroomGlow: 0x9d7bff,
  lanternGlow: 0xffc35a,
  bone: 0xd9d0b8,
} as const;

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

/** Deterministic PRNG (mulberry32). */
export function makeRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const matCache = new Map<string, THREE.Material>();

export function stdMat(
  color: number,
  opts: { emissive?: number; emissiveIntensity?: number; roughness?: number; flat?: boolean; transparent?: boolean; opacity?: number; side?: THREE.Side } = {},
): THREE.MeshStandardMaterial {
  const key = JSON.stringify([color, opts]);
  const hit = matCache.get(key);
  if (hit) return hit as THREE.MeshStandardMaterial;
  const m = new THREE.MeshStandardMaterial({
    color,
    roughness: opts.roughness ?? 0.85,
    metalness: 0.05,
    flatShading: opts.flat ?? true,
    emissive: opts.emissive ?? 0x000000,
    emissiveIntensity: opts.emissiveIntensity ?? 1,
    transparent: opts.transparent ?? false,
    opacity: opts.opacity ?? 1,
    side: opts.side ?? THREE.FrontSide,
  });
  matCache.set(key, m);
  return m;
}

function mesh(geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

/** Merge a list of geometries (position/normal/uv) into one non-indexed geometry. */
export function mergeGeometries(list: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const parts = list.map((g) => (g.index ? g.toNonIndexed() : g));
  let total = 0;
  for (const p of parts) total += p.getAttribute('position').count;
  const pos = new Float32Array(total * 3);
  const nor = new Float32Array(total * 3);
  const uv = new Float32Array(total * 2);
  let o = 0;
  for (const p of parts) {
    const pp = p.getAttribute('position');
    const nn = p.getAttribute('normal');
    const uu = p.getAttribute('uv');
    for (let i = 0; i < pp.count; i++) {
      pos[(o + i) * 3] = pp.getX(i);
      pos[(o + i) * 3 + 1] = pp.getY(i);
      pos[(o + i) * 3 + 2] = pp.getZ(i);
      if (nn) {
        nor[(o + i) * 3] = nn.getX(i);
        nor[(o + i) * 3 + 1] = nn.getY(i);
        nor[(o + i) * 3 + 2] = nn.getZ(i);
      }
      if (uu) {
        uv[(o + i) * 2] = uu.getX(i);
        uv[(o + i) * 2 + 1] = uu.getY(i);
      }
    }
    o += pp.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  for (const p of parts) if (!list.includes(p)) p.dispose();
  return out;
}

function transformed(g: THREE.BufferGeometry, m: THREE.Matrix4): THREE.BufferGeometry {
  const c = g.clone();
  c.applyMatrix4(m);
  return c;
}

const _m4 = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _v = new THREE.Vector3();
const _s = new THREE.Vector3();

function trs(px: number, py: number, pz: number, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1): THREE.Matrix4 {
  _e.set(rx, ry, rz);
  _q.setFromEuler(_e);
  return new THREE.Matrix4().compose(_v.set(px, py, pz), _q, _s.set(sx, sy, sz));
}

// ---------------------------------------------------------------------------
// Prop geometries (unit-ish, bottom at Y = 0)
// ---------------------------------------------------------------------------

/** Stylized pine: trunk + 3 stacked faceted cones. Height ~ 7 m. */
export function pineGeometry(): { foliage: THREE.BufferGeometry; trunk: THREE.BufferGeometry } {
  const trunk = new THREE.CylinderGeometry(0.22, 0.38, 2.0, 6);
  trunk.translate(0, 1.0, 0);
  const tiers: THREE.BufferGeometry[] = [];
  const spec: [number, number, number][] = [
    [2.3, 2.6, 1.6],
    [1.8, 2.4, 3.1],
    [1.25, 2.4, 4.6],
  ];
  for (const [r, h, y] of spec) {
    const c = new THREE.ConeGeometry(r, h, 7);
    c.translate(0, y + h / 2, 0);
    tiers.push(c);
  }
  return { foliage: mergeGeometries(tiers), trunk };
}

/** Broadleaf canopy tree: trunk + 3 overlapping faceted icosahedron blobs. Height ~ 6.5 m. */
export function canopyTreeGeometry(): { foliage: THREE.BufferGeometry; trunk: THREE.BufferGeometry } {
  const trunk = new THREE.CylinderGeometry(0.28, 0.5, 2.8, 6);
  trunk.translate(0, 1.4, 0);
  const blobs: THREE.BufferGeometry[] = [
    transformed(new THREE.IcosahedronGeometry(2.0, 0), trs(0, 4.0, 0, 0.3, 0.2, 0, 1.15, 0.85, 1.1)),
    transformed(new THREE.IcosahedronGeometry(1.45, 0), trs(1.1, 3.5, 0.5, 0.1, 0.8, 0.2)),
    transformed(new THREE.IcosahedronGeometry(1.35, 0), trs(-1.0, 3.7, -0.6, 0.4, 0.1, 0.3)),
    transformed(new THREE.IcosahedronGeometry(1.2, 0), trs(0.1, 5.3, 0.1, 0.2, 0.5, 0.1, 1, 0.8, 1)),
  ];
  return { foliage: mergeGeometries(blobs), trunk };
}

export function boulderGeometry(): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(1, 0);
  g.applyMatrix4(trs(0, 0.62, 0, 0.2, 0.4, 0.1, 1.2, 0.75, 1.0));
  return g;
}

export function runeRockGeometry(): { rock: THREE.BufferGeometry; crystal: THREE.BufferGeometry } {
  const rock = new THREE.DodecahedronGeometry(0.9, 0);
  rock.applyMatrix4(trs(0, 0.6, 0, 0.1, 0.3, 0, 1.1, 0.8, 1));
  const shards: THREE.BufferGeometry[] = [];
  const defs: [number, number, number, number, number][] = [
    [0, 0.9, 0, 0.0, 0.0],
    [0.45, 0.7, 0.2, 0.0, -0.45],
    [-0.35, 0.65, -0.3, 0.35, 0.3],
  ];
  for (const [x, y, z, rx, rz] of defs) {
    const c = new THREE.OctahedronGeometry(0.38, 0);
    c.applyMatrix4(trs(x, y + 0.45, z, rx, 0.5, rz, 0.7, 1.8, 0.7));
    shards.push(c);
  }
  return { rock, crystal: mergeGeometries(shards) };
}

/** Tall-grass brush cluster: crossed tapered blades. */
export function brushGeometry(): THREE.BufferGeometry {
  const blades: THREE.BufferGeometry[] = [];
  const rng = makeRng(77);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + rng() * 0.4;
    const r = 0.25 + rng() * 0.55;
    const h = 1.1 + rng() * 0.7;
    const b = new THREE.ConeGeometry(0.16, h, 3);
    b.translate(0, h / 2, 0);
    b.applyMatrix4(trs(Math.cos(a) * r, 0, Math.sin(a) * r, (rng() - 0.5) * 0.35, a, (rng() - 0.5) * 0.35, 1, 1, 0.45));
    blades.push(b);
  }
  return mergeGeometries(blades);
}

export function pillarGeometry(broken = false): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const base = new THREE.BoxGeometry(1.5, 0.45, 1.5);
  base.translate(0, 0.225, 0);
  parts.push(base);
  const h = broken ? 2.2 : 4.2;
  const shaft = new THREE.CylinderGeometry(0.48, 0.56, h, 8);
  shaft.translate(0, 0.45 + h / 2, 0);
  parts.push(shaft);
  if (!broken) {
    const cap = new THREE.BoxGeometry(1.35, 0.4, 1.35);
    cap.translate(0, 0.45 + h + 0.2, 0);
    parts.push(cap);
  } else {
    const chunk = new THREE.BoxGeometry(0.7, 0.5, 0.6);
    chunk.applyMatrix4(trs(1.1, 0.25, 0.6, 0.2, 0.6, 0.3));
    parts.push(chunk);
  }
  return mergeGeometries(parts);
}

export function archGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (const sx of [-1, 1]) {
    const p = pillarGeometry(false);
    p.translate(sx * 2.2, 0, 0);
    parts.push(p);
  }
  const lintel = new THREE.BoxGeometry(6.0, 0.7, 1.4);
  lintel.translate(0, 5.4, 0);
  parts.push(lintel);
  const key = new THREE.BoxGeometry(1.0, 0.9, 1.5);
  key.translate(0, 6.1, 0);
  parts.push(key);
  return mergeGeometries(parts);
}

export function mushroomGeometry(): { stem: THREE.BufferGeometry; cap: THREE.BufferGeometry } {
  const stems: THREE.BufferGeometry[] = [];
  const caps: THREE.BufferGeometry[] = [];
  const defs: [number, number, number][] = [
    [0, 0, 1.0],
    [0.45, 0.25, 0.65],
    [-0.35, 0.3, 0.5],
  ];
  for (const [x, z, s] of defs) {
    const st = new THREE.CylinderGeometry(0.09 * s, 0.13 * s, 0.6 * s, 5);
    st.translate(x, 0.3 * s, z);
    stems.push(st);
    const cp = new THREE.SphereGeometry(0.36 * s, 7, 4, 0, Math.PI * 2, 0, Math.PI / 2);
    cp.translate(x, 0.58 * s, z);
    caps.push(cp);
  }
  return { stem: mergeGeometries(stems), cap: mergeGeometries(caps) };
}

export function lanternGeometry(): { body: THREE.BufferGeometry; glow: THREE.BufferGeometry } {
  const parts: THREE.BufferGeometry[] = [];
  const post = new THREE.CylinderGeometry(0.08, 0.12, 2.4, 6);
  post.translate(0, 1.2, 0);
  parts.push(post);
  const foot = new THREE.CylinderGeometry(0.32, 0.4, 0.25, 6);
  foot.translate(0, 0.125, 0);
  parts.push(foot);
  const arm = new THREE.BoxGeometry(0.7, 0.08, 0.08);
  arm.translate(0.3, 2.35, 0);
  parts.push(arm);
  const roof = new THREE.ConeGeometry(0.36, 0.28, 6);
  roof.translate(0.6, 2.2, 0);
  parts.push(roof);
  const glow = new THREE.BoxGeometry(0.34, 0.42, 0.34);
  glow.translate(0.6, 1.9, 0);
  return { body: mergeGeometries(parts), glow };
}

// ---------------------------------------------------------------------------
// Jungle scatter (instanced)
// ---------------------------------------------------------------------------

interface Placement {
  x: number;
  z: number;
  rotY: number;
  scale: number;
  tint: THREE.Color;
}

function fillInstances(im: THREE.InstancedMesh, items: Placement[], yOffset = 0, useColor = true): void {
  for (let i = 0; i < items.length; i++) {
    const p = items[i];
    _m4.copy(trs(p.x, yOffset, p.z, 0, p.rotY, 0, p.scale, p.scale, p.scale));
    im.setMatrixAt(i, _m4);
    if (useColor) im.setColorAt(i, p.tint);
  }
  im.count = items.length;
  im.instanceMatrix.needsUpdate = true;
  if (im.instanceColor) im.instanceColor.needsUpdate = true;
  im.castShadow = true;
  im.receiveShadow = true;
}

function instanced(geo: THREE.BufferGeometry, mat: THREE.Material, count: number, name: string): THREE.InstancedMesh {
  const im = new THREE.InstancedMesh(geo, mat, Math.max(1, count));
  im.name = name;
  im.count = 0;
  im.frustumCulled = false;
  return im;
}

/**
 * Build the instanced jungle: pines, canopy trees, mossy boulders, glowing rune rocks,
 * brush patches, ruins, lanterns, mushrooms and an ambient firefly field.
 */
export function buildJungleScatter(opts: JungleScatterOptions): JungleScatterResult {
  const group = new THREE.Group();
  group.name = 'JungleScatter';
  const rng = makeRng(opts.seed ?? 1337);
  const density = opts.density ?? 1;
  const H = opts.halfExtent;
  const animated: AnimatedProp[] = [];
  const owned: { dispose(): void }[] = [];

  const area = (2 * H) * (2 * H);
  const treeTarget = Math.round((area / 90) * density);
  const pines: Placement[] = [];
  const canopies: Placement[] = [];
  const pineColors = [JUNGLE_PALETTE.pineA, JUNGLE_PALETTE.pineB, JUNGLE_PALETTE.pineC];
  const canopyColors = [JUNGLE_PALETTE.canopyA, JUNGLE_PALETTE.canopyB, JUNGLE_PALETTE.canopyC, JUNGLE_PALETTE.canopyTip];

  let attempts = 0;
  const maxAttempts = treeTarget * 12;
  while (pines.length + canopies.length < treeTarget && attempts < maxAttempts) {
    attempts++;
    const x = (rng() * 2 - 1) * (H - 1.5);
    const z = (rng() * 2 - 1) * (H - 1.5);
    if (!opts.isValid(x, z)) continue;
    // Keep a little spacing.
    const edge = Math.max(Math.abs(x), Math.abs(z)) > H * 0.86;
    const scale = (edge ? 1.15 : 0.85) + rng() * 0.45;
    const p: Placement = { x, z, rotY: rng() * Math.PI * 2, scale, tint: new THREE.Color() };
    if (rng() < 0.55) {
      p.tint.setHex(pineColors[Math.floor(rng() * pineColors.length)]).offsetHSL((rng() - 0.5) * 0.03, (rng() - 0.5) * 0.1, (rng() - 0.5) * 0.08);
      pines.push(p);
    } else {
      p.tint.setHex(canopyColors[Math.floor(rng() * canopyColors.length)]).offsetHSL((rng() - 0.5) * 0.04, (rng() - 0.5) * 0.1, (rng() - 0.5) * 0.08);
      canopies.push(p);
    }
  }

  const pine = pineGeometry();
  const canopy = canopyTreeGeometry();
  const trunkMat = stdMat(JUNGLE_PALETTE.trunk, { roughness: 0.95 });
  const foliageMat = stdMat(0xffffff, { roughness: 0.8 });

  const pineFoliage = instanced(pine.foliage, foliageMat, pines.length, 'PineFoliage');
  const pineTrunks = instanced(pine.trunk, trunkMat, pines.length, 'PineTrunks');
  fillInstances(pineFoliage, pines);
  fillInstances(pineTrunks, pines, 0, false);
  const canopyFoliage = instanced(canopy.foliage, foliageMat, canopies.length, 'CanopyFoliage');
  const canopyTrunks = instanced(canopy.trunk, trunkMat, canopies.length, 'CanopyTrunks');
  fillInstances(canopyFoliage, canopies);
  fillInstances(canopyTrunks, canopies, 0, false);
  group.add(pineFoliage, pineTrunks, canopyFoliage, canopyTrunks);

  // Mossy boulders
  const boulders: Placement[] = [];
  const boulderTarget = Math.round((area / 900) * density);
  attempts = 0;
  while (boulders.length < boulderTarget && attempts < boulderTarget * 15) {
    attempts++;
    const x = (rng() * 2 - 1) * (H - 2);
    const z = (rng() * 2 - 1) * (H - 2);
    if (!opts.isValid(x, z)) continue;
    const t = new THREE.Color(JUNGLE_PALETTE.stone).lerp(new THREE.Color(JUNGLE_PALETTE.moss), 0.25 + rng() * 0.35);
    boulders.push({ x, z, rotY: rng() * Math.PI * 2, scale: 0.7 + rng() * 0.9, tint: t });
  }
  const boulderIM = instanced(boulderGeometry(), stdMat(0xffffff, { roughness: 0.9 }), boulders.length, 'MossyBoulders');
  fillInstances(boulderIM, boulders);
  group.add(boulderIM);

  // Glowing rune / crystal rocks
  const runeRocks: Placement[] = [];
  const runeCrystals: Placement[] = [];
  const runeColors = [JUNGLE_PALETTE.runeCyan, JUNGLE_PALETTE.runeAmber, JUNGLE_PALETTE.runeViolet];
  const runeTarget = Math.round((area / 1600) * density);
  attempts = 0;
  while (runeRocks.length < runeTarget && attempts < runeTarget * 20) {
    attempts++;
    const x = (rng() * 2 - 1) * (H - 3);
    const z = (rng() * 2 - 1) * (H - 3);
    if (!opts.isValid(x, z)) continue;
    const s = 0.8 + rng() * 0.6;
    const rot = rng() * Math.PI * 2;
    runeRocks.push({ x, z, rotY: rot, scale: s, tint: new THREE.Color(JUNGLE_PALETTE.stoneDark) });
    runeCrystals.push({ x, z, rotY: rot, scale: s, tint: new THREE.Color(runeColors[runeRocks.length % runeColors.length]) });
  }
  const rg = runeRockGeometry();
  const runeRockIM = instanced(rg.rock, stdMat(0xffffff, { roughness: 0.9 }), runeRocks.length, 'RuneRocks');
  fillInstances(runeRockIM, runeRocks);
  const crystalMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xffffff,
    emissiveIntensity: 1.4,
    roughness: 0.3,
    flatShading: true,
  });
  const runeCrystalIM = instanced(rg.crystal, crystalMat, runeCrystals.length, 'RuneCrystals');
  fillInstances(runeCrystalIM, runeCrystals);
  runeCrystalIM.castShadow = false;
  group.add(runeRockIM, runeCrystalIM);
  animated.push({
    group: runeCrystalIM,
    update: (_dt, time) => {
      crystalMat.emissiveIntensity = 1.25 + Math.sin(time * 1.8) * 0.35;
    },
  });

  // Brush / tall grass stealth patches
  const brush: Placement[] = [];
  for (const patch of opts.brushPatches ?? []) {
    const n = Math.round(Math.PI * patch.radius * patch.radius * 0.55 * density);
    for (let i = 0; i < n; i++) {
      const a = rng() * Math.PI * 2;
      const r = Math.sqrt(rng()) * patch.radius;
      const t = new THREE.Color(JUNGLE_PALETTE.brush).lerp(new THREE.Color(JUNGLE_PALETTE.brushTip), rng() * 0.6);
      brush.push({ x: patch.x + Math.cos(a) * r, z: patch.z + Math.sin(a) * r, rotY: rng() * Math.PI * 2, scale: 0.8 + rng() * 0.5, tint: t });
    }
  }
  const brushMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.9,
    flatShading: true,
    transparent: true,
    opacity: 0.82,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const brushIM = instanced(brushGeometry(), brushMat, brush.length, 'BrushPatches');
  fillInstances(brushIM, brush);
  brushIM.castShadow = false;
  brushIM.renderOrder = 2;
  group.add(brushIM);
  // Sway-ready: gentle whole-patch sway via rotation of the instanced mesh is not per-instance;
  // expose base matrices so gameplay can sway if desired. Subtle vertical bob keeps it alive cheaply.
  const brushBase = brush.map((b) => b);
  animated.push({
    group: brushIM,
    update: (_dt, time) => {
      for (let i = 0; i < brushBase.length; i++) {
        const b = brushBase[i];
        const sway = Math.sin(time * 1.3 + b.x * 0.35 + b.z * 0.27) * 0.06;
        _m4.copy(trs(b.x, 0, b.z, sway, b.rotY, sway * 0.7, b.scale, b.scale, b.scale));
        brushIM.setMatrixAt(i, _m4);
      }
      if (brushBase.length) brushIM.instanceMatrix.needsUpdate = true;
    },
  });

  // Mushrooms (glowing)
  const mush: Placement[] = [];
  const mushTarget = Math.round((area / 1400) * density);
  attempts = 0;
  while (mush.length < mushTarget && attempts < mushTarget * 20) {
    attempts++;
    const x = (rng() * 2 - 1) * (H - 3);
    const z = (rng() * 2 - 1) * (H - 3);
    if (!opts.isValid(x, z)) continue;
    mush.push({ x, z, rotY: rng() * Math.PI * 2, scale: 0.8 + rng() * 0.7, tint: new THREE.Color(JUNGLE_PALETTE.mushroomCap) });
  }
  const mg = mushroomGeometry();
  const mushStem = instanced(mg.stem, stdMat(0xd8cfb8), mush.length, 'MushroomStems');
  fillInstances(mushStem, mush, 0, false);
  const mushCapMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: JUNGLE_PALETTE.mushroomGlow, emissiveIntensity: 0.7, roughness: 0.5, flatShading: true });
  const mushCap = instanced(mg.cap, mushCapMat, mush.length, 'MushroomCaps');
  fillInstances(mushCap, mush);
  group.add(mushStem, mushCap);

  // Ruins
  const pillars: Placement[] = [];
  const arches: Placement[] = [];
  for (const r of opts.ruins ?? []) {
    const p: Placement = { x: r.x, z: r.z, rotY: r.rotY, scale: 1, tint: new THREE.Color(JUNGLE_PALETTE.stoneLight) };
    if (r.kind === 'arch') arches.push(p);
    else pillars.push(p);
  }
  if (pillars.length) {
    const im = instanced(pillarGeometry(false), stdMat(0xffffff, { roughness: 0.95 }), pillars.length, 'RuinedPillars');
    fillInstances(im, pillars);
    group.add(im);
  }
  if (arches.length) {
    const im = instanced(archGeometry(), stdMat(0xffffff, { roughness: 0.95 }), arches.length, 'RuinedArches');
    fillInstances(im, arches);
    group.add(im);
  }

  // Lanterns
  const lanterns: Placement[] = (opts.lanterns ?? []).map((l) => ({ x: l.x, z: l.z, rotY: Math.atan2(-l.x, -l.z), scale: 1, tint: new THREE.Color(0xffffff) }));
  if (lanterns.length) {
    const lg = lanternGeometry();
    const body = instanced(lg.body, stdMat(0x3a2a22, { roughness: 0.7 }), lanterns.length, 'LanternPosts');
    fillInstances(body, lanterns, 0, false);
    const glowMat = new THREE.MeshStandardMaterial({ color: 0xffe2a0, emissive: JUNGLE_PALETTE.lanternGlow, emissiveIntensity: 2.0, roughness: 0.4 });
    const glow = instanced(lg.glow, glowMat, lanterns.length, 'LanternGlow');
    fillInstances(glow, lanterns, 0, false);
    glow.castShadow = false;
    group.add(body, glow);
    animated.push({
      group: glow,
      update: (_dt, time) => {
        glowMat.emissiveIntensity = 1.9 + Math.sin(time * 3.1) * 0.2;
      },
    });
  }

  // Firefly / spore particle field
  const fireflyCount = Math.round(260 * density);
  const fp = new Float32Array(fireflyCount * 3);
  const fphase = new Float32Array(fireflyCount);
  let placed = 0;
  attempts = 0;
  while (placed < fireflyCount && attempts < fireflyCount * 20) {
    attempts++;
    const x = (rng() * 2 - 1) * H;
    const z = (rng() * 2 - 1) * H;
    if (!opts.isValid(x, z)) continue;
    fp[placed * 3] = x;
    fp[placed * 3 + 1] = 0.8 + rng() * 3.2;
    fp[placed * 3 + 2] = z;
    fphase[placed] = rng() * Math.PI * 2;
    placed++;
  }
  const fireflyGeo = new THREE.BufferGeometry();
  fireflyGeo.setAttribute('position', new THREE.BufferAttribute(fp.slice(0, placed * 3), 3));
  const fireflyMat = new THREE.PointsMaterial({
    color: 0xd8ff8a,
    size: 0.38,
    transparent: true,
    opacity: 0.85,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    sizeAttenuation: true,
  });
  const fireflies = new THREE.Points(fireflyGeo, fireflyMat);
  fireflies.name = 'Fireflies';
  fireflies.frustumCulled = false;
  group.add(fireflies);
  const fireflyBase = fp.slice(0, placed * 3);
  animated.push({
    group: fireflies,
    update: (_dt, time) => {
      const attr = fireflyGeo.getAttribute('position') as THREE.BufferAttribute;
      const arr = attr.array as Float32Array;
      for (let i = 0; i < placed; i++) {
        const ph = fphase[i];
        arr[i * 3] = fireflyBase[i * 3] + Math.sin(time * 0.6 + ph) * 0.6;
        arr[i * 3 + 1] = fireflyBase[i * 3 + 1] + Math.sin(time * 1.1 + ph * 1.7) * 0.35;
        arr[i * 3 + 2] = fireflyBase[i * 3 + 2] + Math.cos(time * 0.5 + ph) * 0.6;
      }
      attr.needsUpdate = true;
      fireflyMat.opacity = 0.65 + Math.sin(time * 2.2) * 0.2;
    },
  });

  owned.push(pine.foliage, pine.trunk, canopy.foliage, canopy.trunk, rg.rock, rg.crystal, mg.stem, mg.cap, fireflyGeo, crystalMat, brushMat, mushCapMat, fireflyMat);

  return {
    group,
    animated,
    stats: {
      pines: pines.length,
      canopyTrees: canopies.length,
      boulders: boulders.length,
      runeRocks: runeRocks.length,
      brush: brush.length,
      mushrooms: mush.length,
      pillars: pillars.length,
      arches: arches.length,
      lanterns: lanterns.length,
      fireflies: placed,
    },
    dispose: () => {
      group.traverse((o) => {
        const im = o as THREE.InstancedMesh;
        if ((im as unknown as { isInstancedMesh?: boolean }).isInstancedMesh) im.dispose();
      });
      for (const d of owned) d.dispose();
      group.removeFromParent();
    },
  };
}

// ---------------------------------------------------------------------------
// Monster dens
// ---------------------------------------------------------------------------

export const DEN_COLORS: Record<MonsterDenKind, number> = {
  blue_sentinel: 0x3fa9ff,
  red_bramble: 0xff4a3a,
  wolf: 0x9fd0ff,
  raptor: 0xffb13b,
  crab: 0x5ff0d0,
  boss: 0xb46bff,
};

export interface MonsterDenResult {
  group: THREE.Group;
  kind: MonsterDenKind;
  sigil: THREE.Mesh;
  update(dt: number, time: number): void;
}

/**
 * Sculpted monster den: sunken clearing disc, stone ring, claw marks / bone totems and a glowing sigil pad.
 */
export function createMonsterDen(kind: MonsterDenKind, radius = 5): MonsterDenResult {
  const group = new THREE.Group();
  group.name = `MonsterDen_${kind}`;
  const color = DEN_COLORS[kind];
  const rng = makeRng(kind.length * 97 + Math.round(radius * 13));

  const floorColor = kind === 'boss' ? 0x2a2236 : kind === 'red_bramble' ? 0x3a2a22 : 0x2b3328;
  const floor = mesh(new THREE.CylinderGeometry(radius, radius * 1.06, 0.12, 24), stdMat(floorColor, { roughness: 1 }), 0, 0.06, 0);
  floor.receiveShadow = true;
  floor.castShadow = false;
  group.add(floor);

  // Stone ring
  const stones: THREE.BufferGeometry[] = [];
  const n = kind === 'boss' ? 14 : 9;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    if (kind !== 'boss' && i % n === 0) continue; // entrance gap
    const s = 0.55 + rng() * 0.45 + (kind === 'boss' ? 0.4 : 0);
    const st = new THREE.DodecahedronGeometry(s, 0);
    st.applyMatrix4(trs(Math.cos(a) * radius, s * 0.45, Math.sin(a) * radius, rng(), rng() * 3, rng() * 0.4, 1.2, 0.8, 1));
    stones.push(st);
  }
  if (stones.length) group.add(mesh(mergeGeometries(stones), stdMat(kind === 'boss' ? 0x4a4258 : JUNGLE_PALETTE.stoneDark)));

  // Sigil pad
  const sigilMat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const sigil = new THREE.Mesh(new THREE.RingGeometry(radius * 0.36, radius * 0.5, 6), sigilMat);
  sigil.rotation.x = -Math.PI / 2;
  sigil.position.y = 0.14;
  sigil.name = 'Sigil';
  group.add(sigil);
  const inner = new THREE.Mesh(new THREE.RingGeometry(radius * 0.18, radius * 0.24, 24), sigilMat);
  inner.rotation.x = -Math.PI / 2;
  inner.position.y = 0.145;
  group.add(inner);

  // Kind-specific dressing
  if (kind === 'wolf' || kind === 'raptor' || kind === 'boss') {
    // Bone totems
    const boneMat = stdMat(JUNGLE_PALETTE.bone, { roughness: 0.8 });
    const count = kind === 'boss' ? 4 : 2;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + 0.6;
      const totem = new THREE.Group();
      const pole = mesh(new THREE.CylinderGeometry(0.1, 0.14, 2.6, 5), stdMat(JUNGLE_PALETTE.trunkDark));
      pole.position.y = 1.3;
      totem.add(pole);
      const skull = mesh(new THREE.IcosahedronGeometry(0.38, 0), boneMat, 0, 2.7, 0.05);
      skull.scale.set(0.9, 0.8, 1.2);
      totem.add(skull);
      for (const sx of [-1, 1]) {
        const horn = mesh(new THREE.ConeGeometry(0.08, 0.6, 4), boneMat, sx * 0.28, 3.0, 0);
        horn.rotation.z = -sx * 0.6;
        totem.add(horn);
      }
      totem.position.set(Math.cos(a) * (radius + 0.6), 0, Math.sin(a) * (radius + 0.6));
      group.add(totem);
    }
  }
  if (kind === 'red_bramble' || kind === 'boss') {
    // Thorny brambles around the rim
    const thorns: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 10; i++) {
      const a = rng() * Math.PI * 2;
      const t = new THREE.ConeGeometry(0.12, 1.2 + rng() * 0.8, 4);
      t.applyMatrix4(trs(Math.cos(a) * (radius + 0.3), 0.6, Math.sin(a) * (radius + 0.3), (rng() - 0.5) * 0.8, rng() * 3, (rng() - 0.5) * 0.8));
      thorns.push(t);
    }
    group.add(mesh(mergeGeometries(thorns), stdMat(0x4a2a22)));
  }
  if (kind === 'blue_sentinel') {
    // Arcane crystal shards
    const shards: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + 0.3;
      const c = new THREE.OctahedronGeometry(0.4, 0);
      c.applyMatrix4(trs(Math.cos(a) * (radius + 0.4), 0.9, Math.sin(a) * (radius + 0.4), 0.1, a, 0.15, 0.7, 2.2, 0.7));
      shards.push(c);
    }
    group.add(mesh(mergeGeometries(shards), stdMat(0x8fd0ff, { emissive: color, emissiveIntensity: 1.1, roughness: 0.3 })));
  }
  if (kind === 'crab') {
    // River pebbles + reeds
    const pebbles: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 7; i++) {
      const a = rng() * Math.PI * 2;
      const p = new THREE.IcosahedronGeometry(0.25 + rng() * 0.2, 0);
      p.applyMatrix4(trs(Math.cos(a) * (radius * 0.9), 0.15, Math.sin(a) * (radius * 0.9), 0, rng() * 3, 0, 1.2, 0.6, 1));
      pebbles.push(p);
    }
    group.add(mesh(mergeGeometries(pebbles), stdMat(0x7d8a86)));
  }
  // Claw marks: three thin dark slashes across the floor edge
  const clawMat = new THREE.MeshBasicMaterial({ color: 0x0d0b0a, transparent: true, opacity: 0.55, depthWrite: false });
  for (let i = 0; i < 3; i++) {
    const slash = new THREE.Mesh(new THREE.PlaneGeometry(0.14, radius * 0.55), clawMat);
    slash.rotation.x = -Math.PI / 2;
    slash.rotation.z = 0.5;
    slash.position.set(-radius * 0.55 + i * 0.32, 0.13, radius * 0.5);
    group.add(slash);
  }

  let t0 = rng() * 10;
  return {
    group,
    kind,
    sigil,
    update: (dt) => {
      t0 += dt;
      sigil.rotation.z = t0 * 0.25;
      sigilMat.opacity = 0.6 + Math.sin(t0 * 2) * 0.18;
    },
  };
}

// ---------------------------------------------------------------------------
// Jungle monster fallback meshes
// ---------------------------------------------------------------------------

function normalizeKind(kind: JungleMonsterKind): MonsterDenKind {
  if (kind === 'golem' || kind === 'timber_golem') return 'blue_sentinel';
  if (kind === 'bramble' || kind === 'briar_stalker') return 'red_bramble';
  if (kind === 'apex_behemoth') return 'boss';
  return kind;
}

interface MonsterParts {
  root: THREE.Group;
  body: THREE.Group;
  height: number;
  radius: number;
  extras: THREE.Object3D[];
  animate?: (t: number, extras: THREE.Object3D[]) => void;
}

function eyes(parent: THREE.Object3D, color: number, x: number, y: number, z: number, size = 0.09, spread = 0.18): void {
  const m = new THREE.MeshBasicMaterial({ color });
  for (const sx of [-1, 1]) {
    const e = new THREE.Mesh(new THREE.SphereGeometry(size, 6, 5), m);
    e.position.set(x + sx * spread, y, z);
    parent.add(e);
  }
}

function buildGolem(tint?: number): MonsterParts {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const stone = stdMat(tint ?? 0x5d6b7a, { roughness: 0.9 });
  const glow = stdMat(0x9fdcff, { emissive: 0x3fa9ff, emissiveIntensity: 1.8, roughness: 0.3 });
  // Legs
  for (const sx of [-1, 1]) {
    const leg = mesh(new THREE.BoxGeometry(0.55, 0.9, 0.6), stone, sx * 0.45, 0.45, 0);
    body.add(leg);
    const foot = mesh(new THREE.BoxGeometry(0.7, 0.25, 0.85), stdMat(0x46525e), sx * 0.45, 0.125, 0.08);
    body.add(foot);
  }
  const torso = mesh(new THREE.DodecahedronGeometry(0.95, 0), stone, 0, 1.65, 0);
  torso.scale.set(1.15, 0.95, 0.9);
  body.add(torso);
  const core = mesh(new THREE.OctahedronGeometry(0.3, 0), glow, 0, 1.65, 0.78);
  body.add(core);
  // Shoulders + arms
  for (const sx of [-1, 1]) {
    const sh = mesh(new THREE.DodecahedronGeometry(0.55, 0), stone, sx * 1.15, 2.15, 0);
    body.add(sh);
    const arm = mesh(new THREE.BoxGeometry(0.5, 1.3, 0.55), stone, sx * 1.35, 1.35, 0.05);
    arm.rotation.z = sx * 0.12;
    body.add(arm);
    const fist = mesh(new THREE.DodecahedronGeometry(0.42, 0), stdMat(0x46525e), sx * 1.45, 0.62, 0.12);
    body.add(fist);
    const crystal = mesh(new THREE.OctahedronGeometry(0.22, 0), glow, sx * 1.15, 2.7, 0);
    crystal.scale.y = 1.6;
    body.add(crystal);
  }
  const head = mesh(new THREE.BoxGeometry(0.7, 0.55, 0.65), stone, 0, 2.65, 0.1);
  body.add(head);
  eyes(head, 0x7fe3ff, 0, 0.02, 0.34, 0.08, 0.17);
  return { root, body, height: 3.1, radius: 1.6, extras: [core] };
}

function buildBramble(tint?: number): MonsterParts {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const bark = stdMat(tint ?? 0x5a3326, { roughness: 0.95 });
  const ember = stdMat(0xff7a3a, { emissive: 0xff3a1a, emissiveIntensity: 1.6, roughness: 0.4 });
  // Root legs
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const leg = mesh(new THREE.CylinderGeometry(0.12, 0.22, 1.0, 5), bark, Math.cos(a) * 0.6, 0.5, Math.sin(a) * 0.6);
    leg.rotation.z = Math.cos(a) * 0.35;
    leg.rotation.x = -Math.sin(a) * 0.35;
    body.add(leg);
  }
  const core = mesh(new THREE.IcosahedronGeometry(1.05, 1), bark, 0, 1.7, 0);
  body.add(core);
  const heart = mesh(new THREE.IcosahedronGeometry(0.42, 0), ember, 0, 1.7, 0.85);
  body.add(heart);
  // Thorns
  const thorns: THREE.BufferGeometry[] = [];
  const rng = makeRng(5);
  for (let i = 0; i < 22; i++) {
    const u = rng() * 2 - 1;
    const a = rng() * Math.PI * 2;
    const r = Math.sqrt(1 - u * u);
    const dir = new THREE.Vector3(r * Math.cos(a), u, r * Math.sin(a));
    const th = new THREE.ConeGeometry(0.12, 0.7 + rng() * 0.4, 4);
    th.translate(0, 0.35, 0);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    th.applyQuaternion(q);
    th.translate(dir.x * 0.95, 1.7 + dir.y * 0.95, dir.z * 0.95);
    thorns.push(th);
  }
  body.add(mesh(mergeGeometries(thorns), stdMat(0x3a2018)));
  // Branch arms
  const arms: THREE.Object3D[] = [];
  for (const sx of [-1, 1]) {
    const arm = new THREE.Group();
    const limb = mesh(new THREE.CylinderGeometry(0.1, 0.18, 1.5, 5), bark, 0, -0.7, 0);
    arm.add(limb);
    const claw = mesh(new THREE.ConeGeometry(0.16, 0.6, 4), ember, 0, -1.6, 0);
    claw.rotation.x = Math.PI;
    arm.add(claw);
    arm.position.set(sx * 1.05, 2.2, 0.1);
    arm.rotation.z = sx * 0.7;
    body.add(arm);
    arms.push(arm);
  }
  eyes(body, 0xffc04a, 0, 2.15, 0.95, 0.1, 0.25);
  return {
    root,
    body,
    height: 3.2,
    radius: 1.6,
    extras: arms,
    animate: (t, ex) => {
      ex.forEach((arm, i) => {
        arm.rotation.x = Math.sin(t * 1.6 + i) * 0.12;
      });
    },
  };
}

function buildWolf(tint?: number): MonsterParts {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const fur = stdMat(tint ?? 0x4b5566, { roughness: 0.9 });
  const furLight = stdMat(0x7b8698, { roughness: 0.9 });
  const torso = mesh(new THREE.IcosahedronGeometry(0.62, 0), fur, 0, 0.95, -0.1);
  torso.scale.set(0.85, 0.8, 1.6);
  body.add(torso);
  const chest = mesh(new THREE.IcosahedronGeometry(0.45, 0), furLight, 0, 0.85, 0.55);
  chest.scale.set(0.9, 0.9, 1);
  body.add(chest);
  const legs: THREE.Object3D[] = [];
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const leg = mesh(new THREE.CylinderGeometry(0.1, 0.13, 0.8, 5), fur, sx * 0.32, 0.4, sz * 0.6 - 0.05);
      body.add(leg);
      legs.push(leg);
    }
  }
  const headG = new THREE.Group();
  headG.position.set(0, 1.35, 0.85);
  const head = mesh(new THREE.IcosahedronGeometry(0.38, 0), fur);
  head.scale.set(0.9, 0.85, 1.05);
  headG.add(head);
  const snout = mesh(new THREE.ConeGeometry(0.18, 0.55, 5), furLight, 0, -0.08, 0.5);
  snout.rotation.x = Math.PI / 2;
  headG.add(snout);
  for (const sx of [-1, 1]) {
    const ear = mesh(new THREE.ConeGeometry(0.12, 0.42, 4), fur, sx * 0.2, 0.42, -0.05);
    ear.rotation.z = -sx * 0.2;
    headG.add(ear);
  }
  eyes(headG, 0xbfe6ff, 0, 0.06, 0.32, 0.06, 0.15);
  body.add(headG);
  const tail = mesh(new THREE.ConeGeometry(0.16, 0.9, 5), fur, 0, 1.15, -1.25);
  tail.rotation.x = -Math.PI / 2.6;
  body.add(tail);
  // Mane spikes
  const mane: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 4; i++) {
    const c = new THREE.ConeGeometry(0.12, 0.45, 4);
    c.applyMatrix4(trs(0, 1.5, 0.45 - i * 0.35, -0.6, 0, 0));
    mane.push(c);
  }
  body.add(mesh(mergeGeometries(mane), furLight));
  return {
    root,
    body,
    height: 1.9,
    radius: 1.1,
    extras: [tail, headG],
    animate: (t, ex) => {
      ex[0].rotation.y = Math.sin(t * 3) * 0.35;
      ex[1].rotation.x = Math.sin(t * 1.4) * 0.05;
    },
  };
}

function buildRaptor(tint?: number): MonsterParts {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const skin = stdMat(tint ?? 0x8a5a2b, { roughness: 0.8 });
  const belly = stdMat(0xd9b46a, { roughness: 0.8 });
  const crest = stdMat(0xd6452f, { roughness: 0.7 });
  // Legs (biped)
  const legs: THREE.Object3D[] = [];
  for (const sx of [-1, 1]) {
    const thigh = mesh(new THREE.IcosahedronGeometry(0.28, 0), skin, sx * 0.32, 0.85, -0.05);
    thigh.scale.set(0.8, 1.2, 1.1);
    body.add(thigh);
    const shin = mesh(new THREE.CylinderGeometry(0.08, 0.11, 0.7, 5), skin, sx * 0.32, 0.38, 0.05);
    body.add(shin);
    const foot = mesh(new THREE.BoxGeometry(0.22, 0.08, 0.45), belly, sx * 0.32, 0.04, 0.18);
    body.add(foot);
    legs.push(shin);
  }
  const torso = mesh(new THREE.IcosahedronGeometry(0.55, 0), skin, 0, 1.25, 0);
  torso.scale.set(0.8, 0.9, 1.35);
  torso.rotation.x = -0.35;
  body.add(torso);
  const bellyM = mesh(new THREE.IcosahedronGeometry(0.38, 0), belly, 0, 1.12, 0.25);
  bellyM.scale.set(0.8, 0.8, 1.1);
  body.add(bellyM);
  const neck = mesh(new THREE.CylinderGeometry(0.16, 0.22, 0.6, 5), skin, 0, 1.75, 0.5);
  neck.rotation.x = 0.5;
  body.add(neck);
  const headG = new THREE.Group();
  headG.position.set(0, 2.05, 0.75);
  const head = mesh(new THREE.IcosahedronGeometry(0.28, 0), skin);
  head.scale.set(0.8, 0.8, 1.2);
  headG.add(head);
  const beak = mesh(new THREE.ConeGeometry(0.14, 0.5, 4), belly, 0, -0.04, 0.5);
  beak.rotation.x = Math.PI / 2;
  headG.add(beak);
  for (let i = 0; i < 3; i++) {
    const f = mesh(new THREE.ConeGeometry(0.08, 0.35, 4), crest, 0, 0.28, 0.1 - i * 0.18);
    f.rotation.x = -0.5;
    headG.add(f);
  }
  eyes(headG, 0xffe066, 0, 0.06, 0.2, 0.055, 0.16);
  body.add(headG);
  const tail = mesh(new THREE.ConeGeometry(0.2, 1.5, 5), skin, 0, 1.35, -1.1);
  tail.rotation.x = -Math.PI / 2 - 0.25;
  body.add(tail);
  for (const sx of [-1, 1]) {
    const arm = mesh(new THREE.ConeGeometry(0.08, 0.45, 4), skin, sx * 0.38, 1.25, 0.45);
    arm.rotation.x = Math.PI / 2;
    body.add(arm);
  }
  return {
    root,
    body,
    height: 2.4,
    radius: 1.0,
    extras: [tail, headG],
    animate: (t, ex) => {
      ex[0].rotation.y = Math.sin(t * 2.4) * 0.25;
      ex[1].rotation.y = Math.sin(t * 0.9) * 0.2;
    },
  };
}

function buildCrab(tint?: number): MonsterParts {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const shell = stdMat(tint ?? 0x3f8f8a, { roughness: 0.6 });
  const shellLight = stdMat(0x79c7b8, { roughness: 0.6 });
  const carapace = mesh(new THREE.IcosahedronGeometry(0.95, 1), shell, 0, 0.7, 0);
  carapace.scale.set(1.35, 0.5, 1.0);
  body.add(carapace);
  const ridge = mesh(new THREE.IcosahedronGeometry(0.5, 0), shellLight, 0, 0.95, -0.1);
  ridge.scale.set(1.2, 0.4, 0.9);
  body.add(ridge);
  const legs: THREE.Object3D[] = [];
  for (const sx of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const leg = mesh(new THREE.CylinderGeometry(0.06, 0.09, 0.9, 4), shell, sx * 1.15, 0.35, -0.5 + i * 0.45);
      leg.rotation.z = sx * 0.9;
      body.add(leg);
      legs.push(leg);
    }
    const arm = mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.7, 5), shell, sx * 0.95, 0.55, 0.75);
    arm.rotation.x = Math.PI / 2.5;
    arm.rotation.z = sx * 0.4;
    body.add(arm);
    const claw = new THREE.Group();
    const palm = mesh(new THREE.IcosahedronGeometry(0.36, 0), shellLight);
    palm.scale.set(0.8, 0.7, 1.1);
    claw.add(palm);
    const pincer = mesh(new THREE.ConeGeometry(0.14, 0.5, 4), shellLight, sx * 0.12, 0.05, 0.45);
    pincer.rotation.x = Math.PI / 2;
    claw.add(pincer);
    claw.position.set(sx * 1.25, 0.6, 1.15);
    body.add(claw);
    legs.push(claw);
  }
  for (const sx of [-1, 1]) {
    const stalk = mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.45, 4), shell, sx * 0.28, 1.15, 0.55);
    body.add(stalk);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.1, 6, 5), new THREE.MeshBasicMaterial({ color: 0xfff1a8 }));
    eye.position.set(sx * 0.28, 1.4, 0.55);
    body.add(eye);
  }
  return {
    root,
    body,
    height: 1.5,
    radius: 1.5,
    extras: legs,
    animate: (t, ex) => {
      ex.forEach((l, i) => {
        if (i >= 6) l.rotation.x = Math.sin(t * 2 + i) * 0.15;
      });
    },
  };
}

function buildBoss(tint?: number): MonsterParts {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const hide = stdMat(tint ?? 0x4a3a66, { roughness: 0.7 });
  const plate = stdMat(0x6a5590, { roughness: 0.6 });
  const glow = stdMat(0xd8b4ff, { emissive: 0xb46bff, emissiveIntensity: 1.8, roughness: 0.3 });
  // Legs
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const leg = mesh(new THREE.CylinderGeometry(0.35, 0.5, 1.6, 6), hide, sx * 1.1, 0.8, sz * 1.2);
      body.add(leg);
      const claw = mesh(new THREE.ConeGeometry(0.18, 0.5, 4), stdMat(JUNGLE_PALETTE.bone), sx * 1.1, 0.15, sz * 1.2 + 0.5);
      claw.rotation.x = Math.PI / 2;
      body.add(claw);
    }
  }
  const torso = mesh(new THREE.IcosahedronGeometry(1.8, 1), hide, 0, 2.6, -0.2);
  torso.scale.set(1.1, 0.9, 1.5);
  body.add(torso);
  // Back plates / spikes
  const spikes: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 6; i++) {
    const c = new THREE.ConeGeometry(0.32, 1.3 - Math.abs(i - 2.5) * 0.15, 5);
    c.applyMatrix4(trs(0, 4.0, 1.4 - i * 0.75, -0.5, 0, 0));
    spikes.push(c);
  }
  for (const sx of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const p = new THREE.DodecahedronGeometry(0.55, 0);
      p.applyMatrix4(trs(sx * 1.7, 3.1, 0.8 - i * 0.9, 0, 0, sx * 0.5, 1, 0.5, 1.2));
      spikes.push(p);
    }
  }
  body.add(mesh(mergeGeometries(spikes), plate));
  const chestCore = mesh(new THREE.OctahedronGeometry(0.5, 0), glow, 0, 2.5, 2.15);
  body.add(chestCore);
  // Neck + head
  const neck = mesh(new THREE.CylinderGeometry(0.5, 0.75, 1.8, 6), hide, 0, 3.9, 2.0);
  neck.rotation.x = 0.6;
  body.add(neck);
  const headG = new THREE.Group();
  headG.position.set(0, 4.7, 2.8);
  const head = mesh(new THREE.IcosahedronGeometry(0.85, 0), hide);
  head.scale.set(0.9, 0.8, 1.4);
  headG.add(head);
  const jaw = mesh(new THREE.BoxGeometry(0.9, 0.3, 1.3), plate, 0, -0.45, 0.35);
  headG.add(jaw);
  for (const sx of [-1, 1]) {
    const horn = mesh(new THREE.ConeGeometry(0.18, 1.4, 5), stdMat(JUNGLE_PALETTE.bone), sx * 0.6, 0.6, -0.5);
    horn.rotation.x = -0.9;
    horn.rotation.z = -sx * 0.4;
    headG.add(horn);
  }
  eyes(headG, 0xe0b0ff, 0, 0.15, 0.85, 0.13, 0.38);
  body.add(headG);
  // Wings
  const wings: THREE.Object3D[] = [];
  for (const sx of [-1, 1]) {
    const wing = new THREE.Group();
    const membrane = mesh(new THREE.ConeGeometry(1.6, 4.2, 3), stdMat(0x7a5aa8, { roughness: 0.6, side: THREE.DoubleSide }), 0, 0, 0);
    membrane.rotation.z = sx * Math.PI / 2;
    membrane.position.x = sx * 2.1;
    membrane.scale.set(1, 1, 0.12);
    wing.add(membrane);
    const bone = mesh(new THREE.CylinderGeometry(0.1, 0.16, 4.2, 4), plate, sx * 2.1, 0.2, 0);
    bone.rotation.z = sx * Math.PI / 2;
    wing.add(bone);
    wing.position.set(sx * 1.2, 3.6, -0.4);
    wing.rotation.x = -0.2;
    body.add(wing);
    wings.push(wing);
  }
  const tail = mesh(new THREE.ConeGeometry(0.45, 3.6, 6), hide, 0, 2.2, -3.6);
  tail.rotation.x = -Math.PI / 2 - 0.2;
  body.add(tail);
  return {
    root,
    body,
    height: 6.0,
    radius: 3.2,
    extras: [...wings, headG, tail, chestCore],
    animate: (t, ex) => {
      ex[0].rotation.z = Math.sin(t * 1.2) * 0.25;
      ex[1].rotation.z = -Math.sin(t * 1.2) * 0.25;
      ex[2].rotation.y = Math.sin(t * 0.7) * 0.15;
      ex[3].rotation.y = Math.sin(t * 1.5) * 0.2;
    },
  };
}

/**
 * Procedural stylized jungle monster fallback.
 * Kinds: 'golem' | 'blue_sentinel' | 'bramble' | 'red_bramble' | 'wolf' | 'raptor' | 'crab' | 'boss'.
 */
export function createJungleMonsterMesh(kind: JungleMonsterKind, options: JungleMonsterOptions = {}): JungleMonsterRig {
  const norm = normalizeKind(kind);
  let parts: MonsterParts;
  switch (norm) {
    case 'blue_sentinel':
      parts = buildGolem(options.tint);
      break;
    case 'red_bramble':
      parts = buildBramble(options.tint);
      break;
    case 'wolf':
      parts = buildWolf(options.tint);
      break;
    case 'raptor':
      parts = buildRaptor(options.tint);
      break;
    case 'crab':
      parts = buildCrab(options.tint);
      break;
    case 'boss':
    default:
      parts = buildBoss(options.tint);
      break;
  }
  const group = new THREE.Group();
  group.name = `JungleMonster_${kind}`;
  group.add(parts.root);
  const scale = options.scale ?? 1;
  group.scale.setScalar(scale);
  group.userData.monsterKind = kind;
  group.userData.fallback = true;

  let t = options.phase ?? Math.random() * 10;
  let usingGlb = false;
  const baseY = parts.body.position.y;
  const rig: JungleMonsterRig = {
    group,
    kind,
    height: parts.height * scale,
    radius: parts.radius * scale,
    get usingGlb() {
      return usingGlb;
    },
    update: (dt: number) => {
      t += dt;
      if (usingGlb) {
        // Skeletal AnimationMixer drives GLB locomotion/idle — no double-bob overlay.
        return;
      }
      // Idle bob + breathe.
      parts.body.position.y = baseY + Math.sin(t * 1.8) * 0.05 * parts.height * 0.5;
      const breathe = 1 + Math.sin(t * 1.8 + 0.6) * 0.02;
      parts.body.scale.set(1 / Math.sqrt(breathe), breathe, 1 / Math.sqrt(breathe));
      parts.body.rotation.z = Math.sin(t * 0.9) * 0.015;
      parts.animate?.(t, parts.extras);
    },
    applyGlb: (scene: THREE.Object3D) => {
      parts.root.visible = false;
      const wrapper = new THREE.Group();
      wrapper.name = 'GlbSwap';
      wrapper.add(scene);
      // Normalize: bottom to Y=0, scale to fallback height, centre XZ.
      const box = new THREE.Box3().setFromObject(scene);
      const size = new THREE.Vector3();
      box.getSize(size);
      const center = new THREE.Vector3();
      box.getCenter(center);
      if (size.y > 1e-4) {
        const s = parts.height / size.y;
        scene.scale.multiplyScalar(s);
        scene.position.set(-center.x * s, -box.min.y * s, -center.z * s);
      }
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if ((m as unknown as { isMesh?: boolean }).isMesh) {
          m.castShadow = true;
          m.receiveShadow = true;
        }
      });
      parts.root = wrapper;
      group.add(wrapper);
      usingGlb = true;
      group.userData.fallback = false;
    },
    dispose: () => {
      group.traverse((o) => {
        const m = o as THREE.Mesh;
        if ((m as unknown as { isMesh?: boolean }).isMesh) m.geometry?.dispose();
      });
      group.removeFromParent();
    },
  };
  return rig;
}

export type GlbLoaderLike = { loadAsync(url: string): Promise<{ scene: THREE.Group }> };

/**
 * Optional GLB swap-in: loads `url` with the provided GLTFLoader (or three's GLTFLoader if omitted)
 * and swaps it into the rig. On any failure the procedural fallback stays visible.
 */
export async function loadJungleMonsterGlb(rig: JungleMonsterRig, url: string, loader?: GlbLoaderLike): Promise<boolean> {
  try {
    let l = loader;
    if (!l) {
      const mod = (await import(/* @vite-ignore */ 'three/examples/jsm/loaders/GLTFLoader.js')) as unknown as {
        GLTFLoader: new () => GlbLoaderLike;
      };
      l = new mod.GLTFLoader();
    }
    const gltf = await l.loadAsync(url);
    rig.applyGlb(gltf.scene);
    return true;
  } catch {
    return false;
  }
}

/** Convenience: create a fallback rig and swap in a GLB when `glbUrl` is given. */
export async function createJungleMonster(kind: JungleMonsterKind, glbUrl?: string, options?: JungleMonsterOptions): Promise<JungleMonsterRig> {
  const rig = createJungleMonsterMesh(kind, options);
  if (glbUrl) await loadJungleMonsterGlb(rig, glbUrl);
  return rig;
}
