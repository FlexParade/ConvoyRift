/**
 * ArenaBuilder.ts — stylized, high-readability 3D MOBA arenas for all 3 modes.
 *
 * Coordinates follow src/game/MapConfig.ts 1:1:
 *   right-handed, Y-up, 1 unit = 1 m, XZ gameplay plane, map centred at (0, 0).
 *   Blue base = Southwest (-half, +half); Red base = Northeast (+half, -half).
 *   2v2: 3 lanes, 120 m · 3v3: 3 lanes, 150 m · 5v5: 4 lanes, 200 m.
 *
 * buildArena() accepts a GameMode ('2v2' | '3v3' | '5v5'), a lane layout ('3lane' | '4lane'),
 * or an existing MapConfig from gameplay, so visuals always line up with simulation coordinates.
 */
import * as THREE from 'three';
import { sharpenTexture } from '../engine/renderer';
import { getMapConfig, getGroundHeight, pointAlongPath, type MapConfig, type ForestDen } from '../game/MapConfig';
import type { GameMode, LaneId, TeamId, TurretTier, Vec2 } from '../game/types';
import {
  buildJungleScatter,
  createMonsterDen,
  makeRng,
  mergeGeometries,
  stdMat,
  type AnimatedProp,
  type MonsterDenKind,
} from './JungleProps';

// ---------------------------------------------------------------------------
// Public types
// ---------------------------------------------------------------------------

export type ArenaMode = '3lane' | '4lane';
export type ArenaModeInput = ArenaMode | GameMode | MapConfig;

export interface ArenaLane {
  id: LaneId;
  name: string;
  /** Ordered Blue base -> Red base. */
  waypoints: Vec2[];
  isHighway: boolean;
  width: number;
}

export interface ArenaTurretSpot {
  id: string;
  team: TeamId;
  lane: LaneId;
  tier: TurretTier;
  position: Vec2;
}

export interface ArenaCamp {
  id: string;
  name: string;
  kind: MonsterDenKind;
  position: Vec2;
  radius: number;
  /** Dirt trail from den to the middle highway (monster march route). */
  trail: Vec2[];
}

export interface ArenaBrushPatch {
  x: number;
  z: number;
  radius: number;
}

export interface ArenaLayout {
  mode: GameMode;
  laneMode: ArenaMode;
  teamSize: number;
  mapSize: number;
  halfSize: number;
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  lanes: ArenaLane[];
  middleLanes: LaneId[];
  nexuses: Record<TeamId, Vec2>;
  fountains: Record<TeamId, Vec2>;
  fountainRadius: number;
  baseRadius: number;
  turrets: ArenaTurretSpot[];
  camps: ArenaCamp[];
  convoyRoutes: { lane: LaneId; waypoints: Vec2[] }[];
  convoyCheckpoints: { id: string; lane: LaneId; t: number; position: Vec2 }[];
  brushPatches: ArenaBrushPatch[];
  /** River centreline (perpendicular to the base-to-base diagonal). */
  river: { points: Vec2[]; width: number };
  /** The gameplay config this layout was derived from. */
  source: MapConfig;
}

export interface TurretVisual {
  id: string;
  team: TeamId;
  lane: LaneId;
  tier: TurretTier;
  group: THREE.Group;
  position: THREE.Vector3;
  rangeRing: THREE.Mesh;
  destroyed: boolean;
  setRangeVisible(visible: boolean): void;
  setDestroyed(destroyed: boolean): void;
  /** Aim the rotating head at a world point. */
  aimAt(x: number, z: number): void;
  update(dt: number, time: number): void;
}

export interface NexusVisual {
  team: TeamId;
  group: THREE.Group;
  position: THREE.Vector3;
  crystal: THREE.Object3D;
  destroyed: boolean;
  setDestroyed(destroyed: boolean): void;
  update(dt: number, time: number): void;
}

export interface CampVisual {
  id: string;
  kind: MonsterDenKind;
  group: THREE.Group;
  position: THREE.Vector3;
  radius: number;
}

export interface ConvoyCheckpointVisual {
  id: string;
  lane: LaneId;
  position: THREE.Vector3;
  group: THREE.Group;
}

export interface ArenaBuildOptions {
  /** '2v2' | '3v3' | '5v5' | '3lane' | '4lane' | MapConfig. Default '3v3'. */
  mode?: ArenaModeInput;
  /** Add the arena group to the scene (default true when a scene is given). */
  addToScene?: boolean;
  /** Add subtle accent point lights at the boss / centre den (default true). */
  accentLights?: boolean;
  /** Add a full key/fill light rig (default false — the engine renderer already lights the scene). */
  baseLights?: boolean;
  /** Apply atmospheric THREE.FogExp2 (default false — keeps the engine's fog). */
  fog?: boolean;
  /** Jungle density multiplier (default 1). */
  jungleDensity?: number;
  seed?: number;
}

export interface ArenaHandle {
  group: THREE.Group;
  layout: ArenaLayout;
  mode: GameMode;
  turrets: TurretVisual[];
  nexuses: Record<TeamId, NexusVisual>;
  camps: CampVisual[];
  convoyCheckpoints: ConvoyCheckpointVisual[];
  jungleStats: Record<string, number>;
  getTurret(id: string): TurretVisual | undefined;
  update(dt: number): void;
  dispose(): void;
}

// ---------------------------------------------------------------------------
// Layout
// ---------------------------------------------------------------------------

export const TEAM_COLORS: Record<TeamId, { primary: number; glow: number; stone: number }> = {
  blue: { primary: 0x2f7dff, glow: 0x6fd0ff, stone: 0x4d6a94 },
  red: { primary: 0xe23b3b, glow: 0xff8a70, stone: 0x94544d },
};

export const LANE_WIDTH = 7;
export const HIGHWAY_WIDTH = 9;

function isMapConfig(m: ArenaModeInput): m is MapConfig {
  return typeof m === 'object' && m !== null && Array.isArray((m as MapConfig).lanes);
}

export function resolveGameMode(mode: ArenaModeInput | undefined): GameMode {
  if (!mode) return '3v3';
  if (isMapConfig(mode)) return mode.mode;
  if (mode === '3lane') return '3v3';
  if (mode === '4lane') return '5v5';
  return mode;
}

const DEN_KIND_CYCLE: Record<GameMode, MonsterDenKind[]> = {
  '2v2': ['blue_sentinel', 'red_bramble'],
  '3v3': ['blue_sentinel', 'wolf', 'red_bramble', 'raptor'],
  '5v5': ['blue_sentinel', 'boss', 'red_bramble', 'crab', 'wolf', 'raptor'],
};

function buildLayout(mode: ArenaModeInput | undefined): ArenaLayout {
  const cfg = mode && isMapConfig(mode) ? mode : getMapConfig(resolveGameMode(mode));
  const h = cfg.halfSize;
  const lanes: ArenaLane[] = cfg.lanes.map((l) => ({
    id: l.id,
    name: l.name,
    waypoints: l.waypoints.map((p) => ({ ...p })),
    isHighway: l.isHighway,
    width: l.isHighway ? HIGHWAY_WIDTH : LANE_WIDTH,
  }));

  const kinds = DEN_KIND_CYCLE[cfg.mode];
  const camps: ArenaCamp[] = cfg.forestDens.map((d: ForestDen, i: number) => ({
    id: d.id,
    name: d.name,
    kind: kinds[i % kinds.length],
    position: { ...d.position },
    radius: Math.max(4, Math.min(7, d.radius * 0.45)),
    trail: d.trail.map((p) => ({ ...p })),
  }));

  const convoyCheckpoints: ArenaLayout['convoyCheckpoints'] = [];
  for (const route of cfg.convoyRoutes) {
    for (const t of [0.25, 0.5, 0.75]) {
      convoyCheckpoints.push({
        id: `checkpoint-${route.lane}-${Math.round(t * 100)}`,
        lane: route.lane,
        t,
        position: pointAlongPath(route.waypoints, t),
      });
    }
  }

  // Brush patches: stealth pockets beside each den and along lane edges.
  const brushPatches: ArenaBrushPatch[] = [];
  for (const c of camps) {
    const dx = -c.position.z;
    const dz = c.position.x;
    const l = Math.hypot(dx, dz) || 1;
    brushPatches.push({ x: c.position.x + (dx / l) * (c.radius + 3.2), z: c.position.z + (dz / l) * (c.radius + 3.2), radius: 2.6 });
    brushPatches.push({ x: c.position.x - (dx / l) * (c.radius + 3.2), z: c.position.z - (dz / l) * (c.radius + 3.2), radius: 2.6 });
  }
  for (const lane of lanes) {
    if (lane.isHighway) continue;
    for (const t of [0.3, 0.5, 0.7]) {
      const p = pointAlongPath(lane.waypoints, t);
      const a = pointAlongPath(lane.waypoints, Math.max(0, t - 0.01));
      const b = pointAlongPath(lane.waypoints, Math.min(1, t + 0.01));
      let nx = -(b.z - a.z);
      let nz = b.x - a.x;
      const nl = Math.hypot(nx, nz) || 1;
      nx /= nl;
      nz /= nl;
      // Pick the side pointing toward map centre.
      if (nx * -p.x + nz * -p.z < 0) {
        nx = -nx;
        nz = -nz;
      }
      brushPatches.push({ x: p.x + nx * (lane.width / 2 + 3), z: p.z + nz * (lane.width / 2 + 3), radius: 2.4 });
    }
  }

  const riverHalf = h * 0.92;
  return {
    mode: cfg.mode,
    laneMode: cfg.mode === '5v5' ? '4lane' : '3lane',
    teamSize: cfg.teamSize,
    mapSize: cfg.mapSize,
    halfSize: h,
    bounds: { ...cfg.bounds },
    lanes,
    middleLanes: [...cfg.middleLanes],
    nexuses: { blue: { ...cfg.blueNexus }, red: { ...cfg.redNexus } },
    fountains: { blue: { ...cfg.blueFountain }, red: { ...cfg.redFountain } },
    fountainRadius: cfg.fountainRadius,
    baseRadius: h * 0.2,
    turrets: cfg.turrets.map((t) => ({ id: t.id, team: t.team, lane: t.lane, tier: t.tier, position: { ...t.position } })),
    camps,
    convoyRoutes: cfg.convoyRoutes.map((r) => ({ lane: r.lane, waypoints: r.waypoints.map((p) => ({ ...p })) })),
    convoyCheckpoints,
    brushPatches,
    river: { points: [{ x: -riverHalf, z: -riverHalf }, { x: riverHalf, z: riverHalf }], width: cfg.mode === '5v5' ? 7 : 5.5 },
    source: cfg,
  };
}

/** Layout for a mode. Accepts GameMode, '3lane'/'4lane', or a MapConfig. */
export function getArenaLayout(mode: ArenaModeInput = '3v3'): ArenaLayout {
  return buildLayout(mode);
}

/** Presets for all three playable modes (derived from gameplay MapConfig). */
export const ARENA_PRESETS: Record<GameMode, ArenaLayout> = {
  get '2v2'() {
    return buildLayout('2v2');
  },
  get '3v3'() {
    return buildLayout('3v3');
  },
  get '5v5'() {
    return buildLayout('5v5');
  },
};

// ---------------------------------------------------------------------------
// Geometry helpers
// ---------------------------------------------------------------------------

function distToSegment(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax;
  const dz = bz - az;
  const l2 = dx * dx + dz * dz;
  let t = l2 > 0 ? ((px - ax) * dx + (pz - az) * dz) / l2 : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (ax + dx * t), pz - (az + dz * t));
}

function distToPath(px: number, pz: number, path: Vec2[]): number {
  let best = Infinity;
  for (let i = 0; i < path.length - 1; i++) {
    const d = distToSegment(px, pz, path[i].x, path[i].z, path[i + 1].x, path[i + 1].z);
    if (d < best) best = d;
  }
  return best;
}

/** Flat ribbon on the XZ plane along a polyline, with mitred joints. */
function ribbonGeometry(path: Vec2[], width: number, y: number, uvScale = 4): THREE.BufferGeometry {
  const half = width / 2;
  const pts = path.filter((p, i) => i === 0 || Math.hypot(p.x - path[i - 1].x, p.z - path[i - 1].z) > 1e-4);
  const left: Vec2[] = [];
  const right: Vec2[] = [];
  const dist: number[] = [];
  let acc = 0;
  for (let i = 0; i < pts.length; i++) {
    if (i > 0) acc += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
    dist.push(acc);
    const prev = pts[Math.max(0, i - 1)];
    const next = pts[Math.min(pts.length - 1, i + 1)];
    let tx = next.x - prev.x;
    let tz = next.z - prev.z;
    const tl = Math.hypot(tx, tz) || 1;
    tx /= tl;
    tz /= tl;
    const nx = -tz;
    const nz = tx;
    let scale = 1;
    if (i > 0 && i < pts.length - 1) {
      let ax = pts[i].x - pts[i - 1].x;
      let az = pts[i].z - pts[i - 1].z;
      const al = Math.hypot(ax, az) || 1;
      ax /= al;
      az /= al;
      const d = Math.abs(nx * -az + nz * ax);
      scale = Math.min(2, 1 / Math.max(0.5, d));
    }
    left.push({ x: pts[i].x + nx * half * scale, z: pts[i].z + nz * half * scale });
    right.push({ x: pts[i].x - nx * half * scale, z: pts[i].z - nz * half * scale });
  }
  const pos: number[] = [];
  const uv: number[] = [];
  const nor: number[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = left[i];
    const b = right[i];
    const c = left[i + 1];
    const d = right[i + 1];
    const v0 = dist[i] / uvScale;
    const v1 = dist[i + 1] / uvScale;
    const quad: [Vec2, number, number][] = [
      [a, 0, v0],
      [b, 1, v0],
      [c, 0, v1],
      [b, 1, v0],
      [d, 1, v1],
      [c, 0, v1],
    ];
    for (const [p, u, vv] of quad) {
      pos.push(p.x, y, p.z);
      nor.push(0, 1, 0);
      uv.push(u, vv);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
}

function ring(inner: number, outer: number, color: number, opacity = 0.8, segments = 48): THREE.Mesh {
  const m = new THREE.Mesh(
    new THREE.RingGeometry(inner, outer, segments),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
  );
  m.rotation.x = -Math.PI / 2;
  return m;
}

function shadowify(o: THREE.Object3D): void {
  o.traverse((c) => {
    const m = c as THREE.Mesh;
    if ((m as unknown as { isMesh?: boolean }).isMesh) {
      m.castShadow = true;
      m.receiveShadow = true;
    }
  });
}

function glowMat(color: number, intensity = 1.6): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: intensity, roughness: 0.3, flatShading: true });
}

// ---------------------------------------------------------------------------
// Structures
// ---------------------------------------------------------------------------

function buildTurret(spot: ArenaTurretSpot): TurretVisual {
  const tc = TEAM_COLORS[spot.team];
  const group = new THREE.Group();
  group.name = spot.id;
  group.position.set(spot.position.x, 0, spot.position.z);
  const tierScale = spot.tier === 'nexus' ? 1.15 : spot.tier === 'outer' ? 0.95 : 1.05;

  const intact = new THREE.Group();
  intact.name = 'TurretIntact';
  const base = new THREE.Mesh(new THREE.CylinderGeometry(1.9, 2.3, 0.6, 8), stdMat(0x5a5f66));
  base.position.y = 0.3;
  intact.add(base);
  const step = new THREE.Mesh(new THREE.CylinderGeometry(1.45, 1.7, 0.5, 8), stdMat(0x6d7278));
  step.position.y = 0.85;
  intact.add(step);
  const column = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 1.05, 3.2, 8), stdMat(0x7d8288));
  column.position.y = 2.7;
  intact.add(column);
  const band = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.0, 0.35, 8), stdMat(tc.primary, { roughness: 0.5 }));
  band.position.y = 1.6;
  intact.add(band);
  const collar = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 0.9, 0.5, 8), stdMat(0x4b4f55, { roughness: 0.5 }));
  collar.position.y = 4.5;
  intact.add(collar);

  const head = new THREE.Group();
  head.name = 'TurretHead';
  head.position.y = 5.0;
  head.add(new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.9, 1.8), stdMat(0x5f656d, { roughness: 0.45 })));
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.26, 1.8, 8), stdMat(0x3a3e44, { roughness: 0.4 }));
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0, 1.5);
  head.add(barrel);
  const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.55, 0), glowMat(tc.glow, 1.8));
  crystal.position.y = 0.95;
  crystal.scale.y = 1.5;
  head.add(crystal);
  const fin = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.18, 0.5), stdMat(tc.primary));
  fin.position.y = 0.5;
  head.add(fin);
  intact.add(head);

  const rubble = new THREE.Group();
  rubble.name = 'TurretRubble';
  rubble.visible = false;
  const rng = makeRng(spot.id.length * 31 + Math.round(Math.abs(spot.position.x) * 7));
  const chunks: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 9; i++) {
    const a = rng() * Math.PI * 2;
    const r = rng() * 2.2;
    const c = new THREE.DodecahedronGeometry(0.35 + rng() * 0.45, 0);
    c.rotateX(rng() * 3);
    c.rotateY(rng() * 3);
    c.translate(Math.cos(a) * r, 0.3, Math.sin(a) * r);
    chunks.push(c);
  }
  const stump = new THREE.CylinderGeometry(1.0, 1.3, 0.9, 7);
  stump.translate(0, 0.45, 0);
  chunks.push(stump);
  rubble.add(new THREE.Mesh(mergeGeometries(chunks), stdMat(0x55595e)));
  const scorch = new THREE.Mesh(new THREE.CircleGeometry(2.6, 20), new THREE.MeshBasicMaterial({ color: 0x14110f, transparent: true, opacity: 0.6, depthWrite: false }));
  scorch.rotation.x = -Math.PI / 2;
  scorch.position.y = 0.62;
  rubble.add(scorch);

  const rangeRing = ring(8.6, 9.0, tc.glow, 0.55, 64);
  rangeRing.position.y = 0.08;
  rangeRing.visible = false;
  rangeRing.name = 'RangeRing';

  group.add(intact, rubble, rangeRing);
  group.scale.setScalar(tierScale);
  shadowify(intact);
  shadowify(rubble);

  let destroyed = false;
  let t = rng() * 5;
  const visual: TurretVisual = {
    id: spot.id,
    team: spot.team,
    lane: spot.lane,
    tier: spot.tier,
    group,
    position: group.position,
    rangeRing,
    get destroyed() {
      return destroyed;
    },
    setRangeVisible: (v) => {
      rangeRing.visible = v && !destroyed;
    },
    setDestroyed: (d) => {
      destroyed = d;
      intact.visible = !d;
      rubble.visible = d;
      if (d) rangeRing.visible = false;
    },
    aimAt: (x, z) => {
      head.rotation.y = Math.atan2(x - spot.position.x, z - spot.position.z);
    },
    update: (dt) => {
      t += dt;
      if (destroyed) return;
      crystal.rotation.y += dt * 1.2;
      crystal.position.y = 0.95 + Math.sin(t * 2) * 0.08;
      head.rotation.y += dt * 0.25;
    },
  };
  return visual;
}

function buildNexus(team: TeamId, pos: Vec2): NexusVisual {
  const tc = TEAM_COLORS[team];
  const group = new THREE.Group();
  group.name = `Nexus_${team}`;
  group.position.set(pos.x, 0, pos.z);

  const d1 = new THREE.Mesh(new THREE.CylinderGeometry(5.2, 5.8, 0.5, 8), stdMat(0x5c6168));
  d1.position.y = 0.55;
  const d2 = new THREE.Mesh(new THREE.CylinderGeometry(3.9, 4.4, 0.5, 8), stdMat(tc.stone));
  d2.position.y = 1.05;
  const d3 = new THREE.Mesh(new THREE.CylinderGeometry(2.7, 3.1, 0.5, 8), stdMat(0x6d7278));
  d3.position.y = 1.55;
  group.add(d1, d2, d3);
  const daisRing = ring(4.5, 4.9, tc.glow, 0.7);
  daisRing.position.y = 0.82;
  group.add(daisRing);

  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const ob = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.5, 3.2, 5), stdMat(0x6d7278));
    ob.position.set(Math.cos(a) * 4.6, 2.1, Math.sin(a) * 4.6);
    group.add(ob);
    const tip = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 0), glowMat(tc.glow, 1.4));
    tip.position.set(Math.cos(a) * 4.6, 3.95, Math.sin(a) * 4.6);
    group.add(tip);
  }

  const crystalMat = new THREE.MeshStandardMaterial({
    color: tc.glow,
    emissive: tc.primary,
    emissiveIntensity: 1.6,
    roughness: 0.2,
    metalness: 0.1,
    flatShading: true,
  });
  const crystal = new THREE.Group();
  crystal.name = 'NexusCrystal';
  const core = new THREE.Mesh(new THREE.OctahedronGeometry(1.5, 0), crystalMat);
  core.scale.set(1, 1.9, 1);
  crystal.add(core);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    const shard = new THREE.Mesh(new THREE.OctahedronGeometry(0.45, 0), crystalMat);
    shard.scale.y = 2.2;
    shard.position.set(Math.cos(a) * 1.7, -0.4, Math.sin(a) * 1.7);
    crystal.add(shard);
  }
  crystal.position.y = 5.0;
  group.add(crystal);

  const rings: THREE.Mesh[] = [];
  const ringMat = new THREE.MeshStandardMaterial({ color: tc.primary, emissive: tc.glow, emissiveIntensity: 1.2, metalness: 0.6, roughness: 0.3 });
  for (let i = 0; i < 2; i++) {
    const r = new THREE.Mesh(new THREE.TorusGeometry(2.6 + i * 0.6, 0.1, 6, 40), ringMat);
    r.rotation.x = Math.PI / 2 + (i === 0 ? 0.35 : -0.35);
    r.position.y = 5.0;
    group.add(r);
    rings.push(r);
  }

  const light = new THREE.PointLight(tc.glow, 18, 26, 1.6);
  light.position.y = 5.5;
  group.add(light);

  shadowify(group);
  let destroyed = false;
  let t = 0;
  return {
    team,
    group,
    position: group.position,
    crystal,
    get destroyed() {
      return destroyed;
    },
    setDestroyed: (d) => {
      destroyed = d;
      crystal.visible = !d;
      rings.forEach((r) => (r.visible = !d));
      light.intensity = d ? 2 : 18;
    },
    update: (dt) => {
      t += dt;
      if (destroyed) return;
      crystal.rotation.y += dt * 0.8;
      crystal.position.y = 5.0 + Math.sin(t * 1.4) * 0.25;
      rings[0].rotation.z += dt * 0.9;
      rings[1].rotation.z -= dt * 0.6;
      crystalMat.emissiveIntensity = 1.5 + Math.sin(t * 2.2) * 0.35;
    },
  };
}

function buildFountain(team: TeamId, pos: Vec2, radius: number): { group: THREE.Group; update(dt: number, time: number): void } {
  const tc = TEAM_COLORS[team];
  const group = new THREE.Group();
  group.name = `Fountain_${team}`;
  group.position.set(pos.x, 0, pos.z);

  // Raised circular Start Pad (top surface cleanly at y = 1.05m, radius = 5.0m)
  // so champions spawn and stand cleanly right on top of the start pad with zero clipping.
  const padGroup = new THREE.Group();
  padGroup.name = 'StartPadDeck';
  const padStep = new THREE.Mesh(new THREE.CylinderGeometry(5.05, 6.2, 0.49, 32), stdMat(tc.stone, { roughness: 0.72 }));
  padStep.position.y = 0.56 + 0.49 * 0.5;
  padStep.receiveShadow = true;
  padGroup.add(padStep);

  const padTop = new THREE.Mesh(
    new THREE.CircleGeometry(4.85, 32),
    new THREE.MeshStandardMaterial({ color: tc.stone, emissive: tc.primary, emissiveIntensity: 0.22, roughness: 0.45, metalness: 0.2 }),
  );
  padTop.rotation.x = -Math.PI / 2;
  padTop.position.y = 1.055;
  padTop.receiveShadow = true;
  padGroup.add(padTop);

  const padRim = ring(4.45, 4.95, tc.glow, 0.9, 48);
  padRim.position.y = 1.062;
  padGroup.add(padRim);

  const innerRune = ring(1.8, 2.05, tc.glow, 0.65, 36);
  innerRune.position.y = 1.064;
  padGroup.add(innerRune);
  group.add(padGroup);

  const heal = ring(radius * 0.88, radius * 0.96, tc.glow, 0.5, 64);
  heal.position.y = 0.58;
  group.add(heal);

  // Decorative shrine spire & floating orb placed behind the pad toward the back corner
  // so the standing surface at the center of the start pad is completely open.
  const backLen = Math.hypot(pos.x, pos.z) || 1;
  const bx = (pos.x / backLen) * 5.2;
  const bz = (pos.z / backLen) * 5.2;
  const shrine = new THREE.Group();
  shrine.name = 'FountainProceduralShrine';
  shrine.position.set(bx, 0.56, bz);
  const spout = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.75, 2.4, 8), stdMat(0x7d8288));
  spout.position.y = 1.2;
  shrine.add(spout);
  const orb = new THREE.Mesh(new THREE.IcosahedronGeometry(0.75, 1), glowMat(tc.glow, 1.8));
  orb.position.y = 3.1;
  shrine.add(orb);
  group.add(shrine);

  shadowify(group);
  let t = 0;
  return {
    group,
    update: (dt) => {
      t += dt;
      orb.rotation.y += dt;
      orb.position.y = 3.1 + Math.sin(t * 1.6) * 0.15;
      heal.rotation.z += dt * 0.4;
      innerRune.rotation.z -= dt * 0.35;
    },
  };
}

/** Base platform, plaza, walls with lane openings, and gates. */
function buildBase(team: TeamId, layout: ArenaLayout): THREE.Group {
  const tc = TEAM_COLORS[team];
  const group = new THREE.Group();
  group.name = `Base_${team}`;
  const nexus = layout.nexuses[team];
  const fountain = layout.fountains[team];
  const cx = (nexus.x + fountain.x) / 2;
  const cz = (nexus.z + fountain.z) / 2;

  const platform = new THREE.Mesh(new THREE.CylinderGeometry(layout.baseRadius, layout.baseRadius + 0.8, 0.5, 12), stdMat(0x555a60));
  platform.position.set(cx, 0.25, cz);
  platform.receiveShadow = true;
  group.add(platform);
  const plaza = new THREE.Mesh(new THREE.CylinderGeometry(layout.baseRadius * 0.82, layout.baseRadius * 0.82, 0.08, 12), stdMat(tc.stone, { roughness: 0.9 }));
  plaza.position.set(cx, 0.52, cz);
  plaza.receiveShadow = true;
  group.add(plaza);
  const trim = ring(layout.baseRadius * 0.84, layout.baseRadius * 0.9, tc.glow, 0.5);
  trim.position.set(cx, 0.58, cz);
  group.add(trim);

  // Walls: ring of segments around the platform, skipping the arc facing map centre (lane openings).
  const toCenter = Math.atan2(-cz, -cx);
  const segments = 16;
  const wallR = layout.baseRadius + 0.2;
  const wallMat = stdMat(0x666b72);
  const capMat = stdMat(tc.primary, { roughness: 0.6 });
  for (let i = 0; i < segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    const diff = Math.abs(Math.atan2(Math.sin(a - toCenter), Math.cos(a - toCenter)));
    if (diff < 1.05) continue; // opening toward lanes
    const segLen = ((Math.PI * 2 * wallR) / segments) * 0.92;
    const wall = new THREE.Mesh(new THREE.BoxGeometry(segLen, 2.2, 0.9), wallMat);
    wall.position.set(cx + Math.cos(a) * wallR, 1.4, cz + Math.sin(a) * wallR);
    wall.rotation.y = -a + Math.PI / 2;
    const cap = new THREE.Mesh(new THREE.BoxGeometry(segLen, 0.2, 1.0), capMat);
    cap.position.set(wall.position.x, 2.6, wall.position.z);
    cap.rotation.y = wall.rotation.y;
    group.add(wall, cap);
  }
  for (const s of [-1, 1]) {
    const a = toCenter + s * 1.05;
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(1.6, 4.2, 1.6), stdMat(0x5c6168));
    pillar.position.set(cx + Math.cos(a) * wallR, 2.4, cz + Math.sin(a) * wallR);
    const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.5, 0), glowMat(tc.glow, 1.6));
    crystal.position.set(pillar.position.x, 4.9, pillar.position.z);
    group.add(pillar, crystal);
  }
  shadowify(group);
  return group;
}

function buildCheckpointArch(cp: { id: string; position: Vec2 }, dir: Vec2, width: number): THREE.Group {
  const g = new THREE.Group();
  g.name = cp.id;
  g.position.set(cp.position.x, 0, cp.position.z);
  g.rotation.y = Math.atan2(dir.x, dir.z);
  const half = width / 2 + 1.2;
  const pillarMat = stdMat(0x3d434c, { roughness: 0.5 });
  const glow = glowMat(0xffb13b, 1.6);
  const dark = stdMat(0x1c1f24);
  for (const s of [-1, 1]) {
    const p = new THREE.Mesh(new THREE.BoxGeometry(0.7, 5.2, 0.7), pillarMat);
    p.position.set(s * half, 2.6, 0);
    g.add(p);
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.16, 4.2, 0.1), glow);
    strip.position.set(s * (half - 0.36), 2.6, 0);
    g.add(strip);
  }
  const beam = new THREE.Mesh(new THREE.BoxGeometry(half * 2 + 0.7, 0.7, 0.9), pillarMat);
  beam.position.y = 5.4;
  g.add(beam);
  for (let i = -2; i <= 2; i++) {
    const ch = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.36, 0.06), i % 2 === 0 ? glow : dark);
    ch.position.set(i * 1.1, 5.4, 0.48);
    g.add(ch);
  }
  shadowify(g);
  return g;
}

// ---------------------------------------------------------------------------
// Terrain
// ---------------------------------------------------------------------------

function buildGround(layout: ArenaLayout): THREE.Mesh {
  const size = layout.mapSize + 8;
  const segs = Math.round(size / 1.5);
  const geo = new THREE.PlaneGeometry(size, size, segs, segs);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const rng = makeRng(4242);
  const jitter = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) jitter[i] = rng();

  const cJungleA = new THREE.Color(0x163822);
  const cJungleB = new THREE.Color(0x214a2a);
  const cLane = new THREE.Color(0xd7c7a0);
  const cLaneEdge = new THREE.Color(0x6e5b3e);
  const cLaneStripe = new THREE.Color(0xf4efe2);
  const cHigh = new THREE.Color(0x2a3038);
  const cHighEdge = new THREE.Color(0x6a5530);
  const cHighStripe = new THREE.Color(0xe7c56a);
  const cRiver = new THREE.Color(0x1d6078);
  const cTrail = new THREE.Color(0x8a6840);
  const cBorder = new THREE.Color(0x0e1c14);
  const cBluePlaza = new THREE.Color(0x2c4f86);
  const cRedPlaza = new THREE.Color(0x8a3030);
  const cPad = new THREE.Color(0xe8e0cc);
  const tmp = new THREE.Color();
  const h = layout.halfSize;

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    pos.setY(i, getGroundHeight(layout.source, x, z));
    tmp.copy(cJungleA).lerp(cJungleB, jitter[i]);
    if (Math.max(Math.abs(x), Math.abs(z)) > h - 1.5) tmp.copy(cBorder);

    const dRiver = distToPath(x, z, layout.river.points);
    if (dRiver < layout.river.width / 2) tmp.copy(cRiver).offsetHSL(0, 0, (jitter[i] - 0.5) * 0.05);

    const bluePad = Math.hypot(x - layout.fountains.blue.x, z - layout.fountains.blue.z);
    const redPad = Math.hypot(x - layout.fountains.red.x, z - layout.fountains.red.z);
    const blueBase = Math.hypot(x - layout.nexuses.blue.x, z - layout.nexuses.blue.z);
    const redBase = Math.hypot(x - layout.nexuses.red.x, z - layout.nexuses.red.z);
    if (blueBase < layout.baseRadius) tmp.copy(cBluePlaza);
    if (redBase < layout.baseRadius) tmp.copy(cRedPlaza);
    if (bluePad < layout.fountainRadius + 1.2 || redPad < layout.fountainRadius + 1.2) tmp.copy(cPad);

    for (const camp of layout.camps) {
      if (distToPath(x, z, camp.trail) < 1.6) tmp.copy(cTrail);
    }

    for (const lane of layout.lanes) {
      const d = distToPath(x, z, lane.waypoints);
      const hw = lane.width / 2;
      if (lane.isHighway) {
        if (d < 0.22) tmp.copy(cHighStripe);
        else if (d < hw) tmp.copy(cHigh).offsetHSL(0, 0, (jitter[i] - 0.5) * 0.04);
        else if (d < hw + 1.15) tmp.copy(cHighEdge);
      } else {
        if (d < 0.16) tmp.copy(cLaneStripe);
        else if (d < hw) tmp.copy(cLane).offsetHSL(0, 0, (jitter[i] - 0.5) * 0.05);
        else if (d < hw + 0.95) tmp.copy(cLaneEdge);
      }
    }
    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 });
  // High-resolution detail texture (2048) multiplied over the vertex colours: crisp grain, pebbles, cracks.
  if (typeof document !== 'undefined') {
    const TS = 2048;
    const canvas = document.createElement('canvas');
    canvas.width = TS; canvas.height = TS;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const img = ctx.createImageData(TS, TS);
      const d = img.data;
      const tr = makeRng(777);
      for (let i = 0; i < TS * TS; i++) {
        const n = tr();
        const v = 214 + Math.floor(n * 41);
        d[i * 4] = v; d[i * 4 + 1] = v; d[i * 4 + 2] = v; d[i * 4 + 3] = 255;
      }
      ctx.putImageData(img, 0, 0);
      // Pebbles / clumps
      for (let i = 0; i < 9000; i++) {
        const x = tr() * TS, y = tr() * TS, r = 1.5 + tr() * 5;
        const shade = tr() > 0.5 ? 255 : 170;
        ctx.fillStyle = 'rgba(' + shade + ',' + shade + ',' + shade + ',' + (0.12 + tr() * 0.2).toFixed(3) + ')';
        ctx.beginPath(); ctx.ellipse(x, y, r, r * (0.6 + tr() * 0.6), tr() * Math.PI, 0, Math.PI * 2); ctx.fill();
      }
      // Fine cracks / grass strokes
      ctx.lineWidth = 1.2;
      for (let i = 0; i < 5000; i++) {
        const x = tr() * TS, y = tr() * TS, a = tr() * Math.PI * 2, l = 4 + tr() * 14;
        ctx.strokeStyle = tr() > 0.5 ? 'rgba(255,255,255,0.16)' : 'rgba(120,120,120,0.18)';
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); ctx.stroke();
      }
      const tex = new THREE.CanvasTexture(canvas);
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(size / 6, size / 6);
      sharpenTexture(tex, true);
      mat.map = tex;
    }
  }
  const ground = new THREE.Mesh(geo, mat);
  ground.name = 'Terrain';
  ground.receiveShadow = true;
  return ground;
}

function pathLength(path: Vec2[]): number {
  let l = 0;
  for (let i = 0; i < path.length - 1; i++) l += Math.hypot(path[i + 1].x - path[i].x, path[i + 1].z - path[i].z);
  return l;
}

function offsetPath(path: Vec2[], offset: number): Vec2[] {
  const out: Vec2[] = [];
  for (let i = 0; i < path.length; i++) {
    const prev = path[Math.max(0, i - 1)];
    const next = path[Math.min(path.length - 1, i + 1)];
    let tx = next.x - prev.x;
    let tz = next.z - prev.z;
    const tl = Math.hypot(tx, tz) || 1;
    tx /= tl;
    tz /= tl;
    out.push({ x: path[i].x - tz * offset, z: path[i].z + tx * offset });
  }
  return out;
}

function buildLaneTrim(layout: ArenaLayout): THREE.Group {
  const g = new THREE.Group();
  g.name = 'LaneTrim';
  for (const lane of layout.lanes) {
    const hw = lane.width / 2;
    for (const s of [-1, 1]) {
      const offset = offsetPath(lane.waypoints, s * (hw + 0.25));
      const color = lane.isHighway ? 0xffb13b : 0xd8c89a;
      const m = new THREE.Mesh(
        ribbonGeometry(offset, 0.35, 0.035),
        new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: lane.isHighway ? 0.9 : 0.25, roughness: 0.6 }),
      );
      m.receiveShadow = true;
      g.add(m);
    }
    if (lane.isHighway) {
      const dashMat = new THREE.MeshStandardMaterial({ color: 0xf2d27a, emissive: 0xf2d27a, emissiveIntensity: 0.35, roughness: 0.7 });
      const total = pathLength(lane.waypoints);
      const dashLen = 2.4;
      for (let d = 6; d < total - 6; d += 6) {
        const a = pointAlongPath(lane.waypoints, d / total);
        const b = pointAlongPath(lane.waypoints, Math.min(1, (d + dashLen) / total));
        g.add(new THREE.Mesh(ribbonGeometry([a, b], 0.45, 0.03), dashMat));
      }
      const hazard = new THREE.MeshStandardMaterial({ color: 0xe0a030, roughness: 0.7 });
      for (const t0 of [0.1, 0.9]) {
        for (let k = 0; k < 3; k++) {
          const t = t0 + k * 0.012;
          const p = pointAlongPath(lane.waypoints, t);
          const q = pointAlongPath(lane.waypoints, Math.min(1, t + 0.006));
          g.add(new THREE.Mesh(ribbonGeometry([p, q], lane.width * 0.8, 0.032), hazard));
        }
      }
    }
  }
  return g;
}

function buildHighwayBollards(layout: ArenaLayout): THREE.InstancedMesh {
  const spots: { x: number; z: number; ry: number }[] = [];
  for (const lane of layout.lanes) {
    if (!lane.isHighway) continue;
    const total = pathLength(lane.waypoints);
    for (let d = 8; d < total - 8; d += 7) {
      const p = pointAlongPath(lane.waypoints, d / total);
      const a = pointAlongPath(lane.waypoints, Math.max(0, (d - 0.5) / total));
      const b = pointAlongPath(lane.waypoints, Math.min(1, (d + 0.5) / total));
      const ry = Math.atan2(b.x - a.x, b.z - a.z);
      let nx = -(b.z - a.z);
      let nz = b.x - a.x;
      const nl = Math.hypot(nx, nz) || 1;
      nx /= nl;
      nz /= nl;
      for (const s of [-1, 1]) spots.push({ x: p.x + nx * s * (lane.width / 2 + 0.9), z: p.z + nz * s * (lane.width / 2 + 0.9), ry });
    }
  }
  const post = new THREE.CylinderGeometry(0.18, 0.24, 1.1, 6);
  post.translate(0, 0.55, 0);
  const cap = new THREE.CylinderGeometry(0.2, 0.2, 0.18, 6);
  cap.translate(0, 1.15, 0);
  const geo = mergeGeometries([post, cap]);
  const mat = new THREE.MeshStandardMaterial({ color: 0x4a525c, emissive: 0xffb13b, emissiveIntensity: 0.35, metalness: 0.5, roughness: 0.45, flatShading: true });
  const im = new THREE.InstancedMesh(geo, mat, Math.max(1, spots.length));
  im.name = 'HighwayBollards';
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const one = new THREE.Vector3(1, 1, 1);
  spots.forEach((s, i) => {
    e.set(0, s.ry, 0);
    q.setFromEuler(e);
    m.compose(new THREE.Vector3(s.x, 0, s.z), q, one);
    im.setMatrixAt(i, m);
  });
  im.count = spots.length;
  im.castShadow = true;
  im.receiveShadow = true;
  return im;
}

function buildRiver(layout: ArenaLayout): THREE.Group {
  const g = new THREE.Group();
  g.name = 'River';
  const water = new THREE.Mesh(
    ribbonGeometry(layout.river.points, layout.river.width * 0.92, 0.02),
    new THREE.MeshStandardMaterial({ color: 0x3d9fc0, emissive: 0x1d5f7a, emissiveIntensity: 0.35, transparent: true, opacity: 0.82, roughness: 0.15, metalness: 0.2 }),
  );
  g.add(water);
  return g;
}

function buildBorderCliffs(layout: ArenaLayout): THREE.Group {
  const g = new THREE.Group();
  g.name = 'BorderCliffs';
  const h = layout.halfSize;
  const mat = stdMat(0x3a3f3a, { roughness: 1 });
  const t = 3;
  const height = 2.2;
  const defs: [number, number, number, number][] = [
    [0, -h - t / 2 + 0.5, layout.mapSize + t * 2, t],
    [0, h + t / 2 - 0.5, layout.mapSize + t * 2, t],
    [-h - t / 2 + 0.5, 0, t, layout.mapSize],
    [h + t / 2 - 0.5, 0, t, layout.mapSize],
  ];
  for (const [x, z, w, d] of defs) {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(w, height, d), mat);
    wall.position.set(x, height / 2 - 0.3, z);
    wall.receiveShadow = true;
    wall.castShadow = true;
    g.add(wall);
  }
  return g;
}

// ---------------------------------------------------------------------------
// Arena build
// ---------------------------------------------------------------------------

export function buildArena(scene: THREE.Scene | null, options: ArenaBuildOptions = {}): ArenaHandle {
  const layout = buildLayout(options.mode);
  const group = new THREE.Group();
  group.name = `Arena_${layout.mode}`;
  const animated: AnimatedProp[] = [];
  const h = layout.halfSize;

  group.add(buildGround(layout));
  group.add(buildRiver(layout));
  group.add(buildLaneTrim(layout));
  group.add(buildHighwayBollards(layout));
  group.add(buildBorderCliffs(layout));

  const nexuses = {} as Record<TeamId, NexusVisual>;
  for (const team of ['blue', 'red'] as TeamId[]) {
    group.add(buildBase(team, layout));
    const f = buildFountain(team, layout.fountains[team], layout.fountainRadius * 0.6);
    group.add(f.group);
    animated.push({ group: f.group, update: f.update });
    const n = buildNexus(team, layout.nexuses[team]);
    n.group.position.y = 0.5;
    group.add(n.group);
    nexuses[team] = n;
  }

  const turrets: TurretVisual[] = layout.turrets.map((spot) => {
    const t = buildTurret(spot);
    group.add(t.group);
    return t;
  });

  const camps: CampVisual[] = [];
  const denUpdates: ((dt: number, time: number) => void)[] = [];
  for (const camp of layout.camps) {
    const den = createMonsterDen(camp.kind, camp.radius);
    den.group.position.set(camp.position.x, 0, camp.position.z);
    den.group.userData.campId = camp.id;
    group.add(den.group);
    denUpdates.push(den.update);
    camps.push({ id: camp.id, kind: camp.kind, group: den.group, position: den.group.position, radius: camp.radius });
  }

  const convoyCheckpoints: ConvoyCheckpointVisual[] = [];
  for (const cp of layout.convoyCheckpoints) {
    const route = layout.convoyRoutes.find((r) => r.lane === cp.lane);
    const lane = layout.lanes.find((l) => l.id === cp.lane);
    let dir: Vec2 = { x: 1, z: -1 };
    if (route) {
      const a = pointAlongPath(route.waypoints, Math.max(0, cp.t - 0.01));
      const b = pointAlongPath(route.waypoints, Math.min(1, cp.t + 0.01));
      dir = { x: b.x - a.x, z: b.z - a.z };
    }
    const arch = buildCheckpointArch(cp, dir, lane?.width ?? HIGHWAY_WIDTH);
    group.add(arch);
    convoyCheckpoints.push({ id: cp.id, lane: cp.lane, position: arch.position, group: arch });
  }

  const ruins: { x: number; z: number; rotY: number; kind: 'pillar' | 'arch' }[] = [];
  const lanterns: { x: number; z: number }[] = [];
  const rng = makeRng(options.seed ?? 99);
  for (const camp of layout.camps) {
    lanterns.push({ x: camp.position.x + camp.radius + 1.5, z: camp.position.z - camp.radius - 1.5 });
  }
  for (let i = 0; i < (layout.mode === '5v5' ? 8 : 5); i++) {
    const x = (rng() * 2 - 1) * h * 0.7;
    const z = (rng() * 2 - 1) * h * 0.7;
    ruins.push({ x, z, rotY: rng() * Math.PI, kind: i % 3 === 0 ? 'arch' : 'pillar' });
  }

  const baseCenters = [
    { p: layout.nexuses.blue, r: layout.baseRadius + 3 },
    { p: layout.nexuses.red, r: layout.baseRadius + 3 },
    { p: layout.fountains.blue, r: layout.fountainRadius + 1 },
    { p: layout.fountains.red, r: layout.fountainRadius + 1 },
  ];
  const cfg0 = layout.source;
  const isValid = (x: number, z: number): boolean => {
    if (Math.max(Math.abs(x), Math.abs(z)) > h - 1.2) return false;
    for (const lane of layout.lanes) {
      if (distToPath(x, z, lane.waypoints) < lane.width / 2 + 2.2) return false;
    }
    if (distToPath(x, z, layout.river.points) < layout.river.width / 2 + 1.2) return false;
    for (const b of baseCenters) if (Math.hypot(x - b.p.x, z - b.p.z) < b.r) return false;
    for (const c of layout.camps) {
      if (Math.hypot(x - c.position.x, z - c.position.z) < c.radius + 1.5) return false;
      if (distToPath(x, z, c.trail) < 2.6) return false;
    }
    for (const t of layout.turrets) if (Math.hypot(x - t.position.x, z - t.position.z) < 3.5) return false;
    for (const b of layout.brushPatches) if (Math.hypot(x - b.x, z - b.z) < b.radius + 0.5) return false;
    for (const g of cfg0.laneGuardians ?? []) if (Math.hypot(x - g.position.x, z - g.position.z) < 7) return false;
    if (cfg0.bossPit && Math.hypot(x - cfg0.bossPit.x, z - cfg0.bossPit.z) < 10) return false;
    return true;
  };
  const jungle = buildJungleScatter({
    halfExtent: h,
    seed: options.seed ?? 1337,
    density: options.jungleDensity ?? 1,
    isValid,
    brushPatches: layout.brushPatches,
    ruins: ruins.filter((r) => isValid(r.x, r.z)),
    lanterns,
  });
  group.add(jungle.group);
  animated.push(...jungle.animated);

  if (options.baseLights) {
    const hemi = new THREE.HemisphereLight(0xbcd8ff, 0x2e3f26, 0.9);
    const sun = new THREE.DirectionalLight(0xfff0d2, 2.2);
    sun.position.set(-h * 0.6, h * 1.2, h * 0.4);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = -h * 1.2;
    sun.shadow.camera.right = h * 1.2;
    sun.shadow.camera.top = h * 1.2;
    sun.shadow.camera.bottom = -h * 1.2;
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = h * 4;
    sun.shadow.bias = -0.0006;
    const rim = new THREE.DirectionalLight(0x8fb8ff, 0.5);
    rim.position.set(h * 0.5, h * 0.4, -h * 0.6);
    group.add(hemi, sun, rim);
  }
  if (options.accentLights ?? true) {
    const boss = layout.camps.find((c) => c.kind === 'boss') ?? layout.camps[0];
    if (boss) {
      const l = new THREE.PointLight(0xb46bff, 10, 22, 1.8);
      l.position.set(boss.position.x, 4, boss.position.z);
      group.add(l);
    }
  }

  let prevFog: THREE.Scene['fog'] = null;
  let fogApplied = false;
  if (scene) {
    if (options.addToScene ?? true) scene.add(group);
    if (options.fog) {
      prevFog = scene.fog;
      scene.fog = new THREE.FogExp2(0x1a2a2a, 0.0045);
      fogApplied = true;
    }
  }

  let time = 0;
  const handle: ArenaHandle = {
    group,
    layout,
    mode: layout.mode,
    turrets,
    nexuses,
    camps,
    convoyCheckpoints,
    jungleStats: jungle.stats,
    getTurret: (id) => turrets.find((t) => t.id === id),
    update: (dt) => {
      time += dt;
      for (const a of animated) a.update(dt, time);
      for (const t of turrets) t.update(dt, time);
      nexuses.blue.update(dt, time);
      nexuses.red.update(dt, time);
      for (const d of denUpdates) d(dt, time);
    },
    dispose: () => {
      jungle.dispose();
      group.traverse((o) => {
        const m = o as THREE.Mesh;
        if ((m as unknown as { isMesh?: boolean }).isMesh) m.geometry?.dispose();
        const im = o as THREE.InstancedMesh;
        if ((im as unknown as { isInstancedMesh?: boolean }).isInstancedMesh) im.dispose();
      });
      if (scene && fogApplied) scene.fog = prevFog;
      group.removeFromParent();
    },
  };
  return handle;
}

export class ArenaBuilder {
  static presets = ARENA_PRESETS;
  static layout(mode: ArenaModeInput = '3v3'): ArenaLayout {
    return getArenaLayout(mode);
  }
  static build(scene: THREE.Scene | null, options: ArenaBuildOptions = {}): ArenaHandle {
    return buildArena(scene, options);
  }
}
