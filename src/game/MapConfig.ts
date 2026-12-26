/**
 * Map configuration for all 3 modes.
 *  - 2v2: 3 lanes (top, mid, bot), 120m x 120m, 2 forest pockets
 *  - 3v3: 3 lanes (top, mid, bot), 150m x 150m, 4 forests
 *  - 5v5: 4 lanes (top, upper-mid, lower-mid, bot), 200m x 200m, deep forests
 * Blue base SW (-half, +half), Red base NE (+half, -half). XZ plane.
 */
import type { BushZone, ConvoyType, GameMode, LaneId, TeamId, TurretTier, Vec2 } from './types';

export type { BushZone };

export interface LaneConfig {
  id: LaneId;
  name: string;
  /** Ordered from Blue base to Red base. */
  waypoints: Vec2[];
  isHighway: boolean;
}

export interface TurretSpawn {
  id: string;
  team: TeamId;
  lane: LaneId;
  tier: TurretTier;
  position: Vec2;
  hp: number;
  ad: number;
}

export interface ForestDen {
  id: string;
  name: string;
  position: Vec2;
  /** Dirt trail from the den out to the middle highway. */
  trail: Vec2[];
  radius: number;
  /** Max distance from the den center a forest mob may roam (strict leash). */
  leashRadius: number;
  /** Tight idle/patrol radius around the camp center. */
  campRadius: number;
  /** Distance from the den center to the nearest lane corridor centerline. */
  laneDistance: number;
}

export interface LaneGuardianSpawn {
  id: string;
  team: TeamId;
  lane: LaneId;
  tier: 'outer' | 'inner' | 'citadel';
  position: Vec2;
}

export interface ConvoyRoute {
  lane: LaneId;
  /** Blue depot -> Red side. Red convoys traverse it reversed. */
  waypoints: Vec2[];
}

export interface MapConfig {
  mode: GameMode;
  teamSize: number;
  mapSize: number;
  halfSize: number;
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  lanes: LaneConfig[];
  /** Lanes that convoys & forest monsters use (middle highway/s). */
  middleLanes: LaneId[];
  blueNexus: Vec2;
  redNexus: Vec2;
  blueFountain: Vec2;
  redFountain: Vec2;
  nexusHp: number;
  turrets: TurretSpawn[];
  forestDens: ForestDen[];
  convoyRoutes: ConvoyRoute[];
  fountainRadius: number;
  /** Stealth bushes along lanes, river and forest flanks. */
  bushes: BushZone[];
  /** Jungle boss pit (apex behemoth spawns here every 90s). */
  bossPit: Vec2;
  /** 3 lane guardian bosses per lane per side. */
  laneGuardians: LaneGuardianSpawn[];
  /** Half-width of a lane corridor (road) that forest mobs may never enter. */
  laneCorridorHalfWidth: number;
}


/** Half-width of lane roads / mid highways that forest mobs must never enter. */
export const LANE_CORRIDOR_HALF_WIDTH = 7;

function distToSegment(px: number, pz: number, a: Vec2, b: Vec2): number {
  const dx = b.x - a.x, dz = b.z - a.z;
  const l2 = dx * dx + dz * dz;
  let t = l2 > 0 ? ((px - a.x) * dx + (pz - a.z) * dz) / l2 : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (a.x + dx * t), pz - (a.z + dz * t));
}

/** Distance from a point to the nearest lane centerline. */
export function distanceToNearestLane(map: MapConfig, x: number, z: number): number {
  let best = Infinity;
  for (const lane of map.lanes) {
    for (let i = 0; i < lane.waypoints.length - 1; i++) {
      best = Math.min(best, distToSegment(x, z, lane.waypoints[i], lane.waypoints[i + 1]));
    }
  }
  return best;
}

/** True if the point lies on any lane road / mid highway corridor. */
export function isInLaneCorridor(map: MapConfig, x: number, z: number): boolean {
  return distanceToNearestLane(map, x, z) < (map.laneCorridorHalfWidth ?? LANE_CORRIDOR_HALF_WIDTH);
}

export function forestDenById(map: MapConfig, denId: string): ForestDen | undefined {
  return map.forestDens.find((d) => d.id === denId);
}

/**
 * Safe forest check: inside the den leash circle AND outside every lane corridor.
 */
export function isInsideForestLeash(map: MapConfig, den: ForestDen, x: number, z: number): boolean {
  if (Math.hypot(x - den.position.x, z - den.position.z) > den.leashRadius + 1e-6) return false;
  return !isInLaneCorridor(map, x, z);
}

/** Clamp a position back inside the den leash and out of lane corridors. */
export function clampToForest(map: MapConfig, den: ForestDen, p: { x: number; z: number }): void {
  const cx = den.position.x, cz = den.position.z;
  const d = Math.hypot(p.x - cx, p.z - cz);
  if (d > den.leashRadius) {
    p.x = cx + ((p.x - cx) / d) * den.leashRadius;
    p.z = cz + ((p.z - cz) / d) * den.leashRadius;
  }
  if (isInLaneCorridor(map, p.x, p.z)) {
    // Pull straight back toward the camp center until clear of the road.
    for (let i = 1; i <= 20; i++) {
      const t = i / 20;
      const x = p.x + (cx - p.x) * t, z = p.z + (cz - p.z) * t;
      if (!isInLaneCorridor(map, x, z)) { p.x = x; p.z = z; break; }
      if (i === 20) { p.x = cx; p.z = cz; }
    }
  }
}

export const MODE_TEAM_SIZE: Record<GameMode, number> = { '2v2': 2, '3v3': 3, '5v5': 5 };

const v = (x: number, z: number): Vec2 => ({ x, z });

/** Point along a polyline at fraction t (0..1) of total length. */
export function pointAlongPath(path: Vec2[], t: number): Vec2 {
  if (path.length === 0) return v(0, 0);
  if (path.length === 1) return { ...path[0] };
  const segLens: number[] = [];
  let total = 0;
  for (let i = 0; i < path.length - 1; i++) {
    const l = Math.hypot(path[i + 1].x - path[i].x, path[i + 1].z - path[i].z);
    segLens.push(l);
    total += l;
  }
  let target = Math.max(0, Math.min(1, t)) * total;
  for (let i = 0; i < segLens.length; i++) {
    if (target <= segLens[i] || i === segLens.length - 1) {
      const f = segLens[i] > 0 ? target / segLens[i] : 0;
      return v(path[i].x + (path[i + 1].x - path[i].x) * f, path[i].z + (path[i + 1].z - path[i].z) * f);
    }
    target -= segLens[i];
  }
  return { ...path[path.length - 1] };
}

export function getMapConfig(mode: GameMode): MapConfig {
  // Expanded ~1.35x so the jungle quadrants between lanes are generous and roomy.
  const mapSize = mode === '2v2' ? 162 : mode === '3v3' ? 202 : 270;
  const h = mapSize / 2;
  const blueBase = v(-h * 0.76, h * 0.76);
  const redBase = v(h * 0.76, -h * 0.76);
  const blueFountain = v(-h * 0.86, h * 0.86);
  const redFountain = v(h * 0.86, -h * 0.86);

  const top: LaneConfig = {
    id: 'top', name: 'Top Lane', isHighway: false,
    waypoints: [blueBase, v(-h * 0.84, h * 0.3), v(-h * 0.84, -h * 0.84), v(-h * 0.3, -h * 0.84), redBase],
  };
  const bot: LaneConfig = {
    id: 'bot', name: 'Bot Lane', isHighway: false,
    waypoints: [blueBase, v(-h * 0.3, h * 0.84), v(h * 0.84, h * 0.84), v(h * 0.84, -h * 0.3), redBase],
  };

  let lanes: LaneConfig[];
  let middleLanes: LaneId[];
  if (mode === '5v5') {
    const off = h * 0.16; // perpendicular offset (perp of diagonal (1,-1) is (1,1))
    lanes = [
      top,
      { id: 'upper-mid', name: 'Upper-Mid Highway', isHighway: true, waypoints: [blueBase, v(-off, -off), redBase] },
      { id: 'lower-mid', name: 'Lower-Mid Highway', isHighway: true, waypoints: [blueBase, v(off, off), redBase] },
      bot,
    ];
    middleLanes = ['upper-mid', 'lower-mid'];
  } else {
    lanes = [top, { id: 'mid', name: 'Mid Highway', isHighway: true, waypoints: [blueBase, v(0, 0), redBase] }, bot];
    middleLanes = ['mid'];
  }

  // Turrets
  const tiers: { tier: TurretTier; blueT: number }[] =
    mode === '2v2'
      ? [{ tier: 'outer', blueT: 0.36 }, { tier: 'base', blueT: 0.17 }]
      : mode === '3v3'
        ? [{ tier: 'outer', blueT: 0.38 }, { tier: 'inner', blueT: 0.2 }]
        : [{ tier: 'outer', blueT: 0.4 }, { tier: 'inner', blueT: 0.25 }, { tier: 'nexus', blueT: 0.11 }];
  const tierHp: Record<TurretTier, number> = { outer: 1500, inner: 1900, base: 1900, nexus: 2300 };
  const tierAd: Record<TurretTier, number> = { outer: 110, inner: 130, base: 130, nexus: 150 };
  const turrets: TurretSpawn[] = [];
  for (const lane of lanes) {
    for (const t of tiers) {
      const bp = pointAlongPath(lane.waypoints, t.blueT);
      const rp = pointAlongPath(lane.waypoints, 1 - t.blueT);
      turrets.push({ id: `turret-blue-${lane.id}-${t.tier}`, team: 'blue', lane: lane.id, tier: t.tier, position: bp, hp: tierHp[t.tier], ad: tierAd[t.tier] });
      turrets.push({ id: `turret-red-${lane.id}-${t.tier}`, team: 'red', lane: lane.id, tier: t.tier, position: rp, hp: tierHp[t.tier], ad: tierAd[t.tier] });
    }
  }

  // Forest dens flanking the middle highway/s.
  const dens: ForestDen[] = [];
  const midPointFor = (laneId: LaneId, t: number) => pointAlongPath(lanes.find((l) => l.id === laneId)!.waypoints, t);
  const addDen = (id: string, name: string, pos: Vec2, laneId: LaneId, t: number) => {
    dens.push({ id, name, position: pos, trail: [pos, midPointFor(laneId, t)], radius: h * 0.16, leashRadius: h * 0.12, campRadius: h * 0.04, laneDistance: 0 });
  };
  if (mode === '2v2') {
    addDen('north-woods', 'North Woods', v(-h * 0.42, -h * 0.42), 'mid', 0.5);
    addDen('south-woods', 'South Woods', v(h * 0.42, h * 0.42), 'mid', 0.5);
  } else if (mode === '3v3') {
    addDen('nw-forest', 'Northwest Forest', v(-h * 0.46, -h * 0.2), 'mid', 0.38);
    addDen('ne-forest', 'Northeast Forest', v(h * 0.2, -h * 0.46), 'mid', 0.62);
    addDen('sw-forest', 'Southwest Forest', v(-h * 0.2, h * 0.46), 'mid', 0.38);
    addDen('se-forest', 'Southeast Forest', v(h * 0.46, h * 0.2), 'mid', 0.62);
  } else {
    addDen('deep-north', 'Deep North', v(-h * 0.5, -h * 0.55), 'upper-mid', 0.42);
    addDen('center-grove', 'Center Grove', v(0, 0), 'upper-mid', 0.5);
    addDen('deep-south', 'Deep South', v(h * 0.5, h * 0.55), 'lower-mid', 0.58);
    addDen('west-river', 'West River Crossing', v(-h * 0.5, h * 0.12), 'lower-mid', 0.36);
    addDen('east-river', 'East River Crossing', v(h * 0.12, -h * 0.5), 'upper-mid', 0.64);
    addDen('south-grove', 'South Grove', v(h * 0.05, h * 0.42), 'lower-mid', 0.5);
  }

  // Stealth bushes: lane-side brush, river crossings, and forest flanks around each den.
  const bushes: BushZone[] = [];
  const addBush = (id: string, x: number, z: number, zone: BushZone['zone'], radius = h * 0.055) => {
    bushes.push({ id, x, z, radius: Math.max(3.2, radius), zone });
  };
  for (const lane of lanes) {
    for (const t of [0.3, 0.7]) {
      const p = pointAlongPath(lane.waypoints, t);
      const a = pointAlongPath(lane.waypoints, Math.max(0, t - 0.02));
      const b = pointAlongPath(lane.waypoints, Math.min(1, t + 0.02));
      let dx = b.x - a.x, dz = b.z - a.z;
      const dl = Math.hypot(dx, dz) || 1;
      dx /= dl; dz /= dl;
      const side = t < 0.5 ? 1 : -1;
      addBush('bush-lane-' + lane.id + '-' + Math.round(t * 100), p.x + (-dz * 5.5 * side), p.z + (dx * 5.5 * side), 'lane');
    }
  }
  addBush('bush-river-nw', -h * 0.2, -h * 0.2, 'river');
  addBush('bush-river-se', h * 0.2, h * 0.2, 'river');
  if (mode !== '2v2') {
    addBush('bush-river-n', h * 0.05, -h * 0.36, 'river');
    addBush('bush-river-s', -h * 0.05, h * 0.36, 'river');
  }
  dens.forEach((den, i) => {
    const k = den.radius * 0.55;
    addBush('bush-forest-' + den.id + '-a', den.position.x + k, den.position.z - k * 0.4, 'forest', den.radius * 0.32);
    if (mode === '5v5' || i % 2 === 0) addBush('bush-forest-' + den.id + '-b', den.position.x - k * 0.8, den.position.z + k * 0.6, 'forest', den.radius * 0.3);
  });

  // Strict forest leash: never reaches a lane corridor.
  for (const den of dens) {
    let best = Infinity;
    for (const lane of lanes) for (let i = 0; i < lane.waypoints.length - 1; i++) best = Math.min(best, distToSegment(den.position.x, den.position.z, lane.waypoints[i], lane.waypoints[i + 1]));
    den.laneDistance = best;
    den.leashRadius = Math.max(4, Math.min(den.radius * 0.8, best - LANE_CORRIDOR_HALF_WIDTH - 1.5));
    den.campRadius = Math.max(2.5, den.leashRadius * 0.35);
  }

  const convoyRoutes: ConvoyRoute[] = middleLanes.map((lane) => ({
    lane,
    waypoints: lanes.find((l) => l.id === lane)!.waypoints.map((p) => ({ ...p })),
  }));

  // Lane guardians: outer / inner / citadel boss beside each lane on both sides, offset off the lane.
  const laneGuardians: LaneGuardianSpawn[] = [];
  const guardianTiers: { tier: LaneGuardianSpawn['tier']; blueT: number }[] = [
    { tier: 'outer', blueT: 0.33 }, { tier: 'inner', blueT: 0.21 }, { tier: 'citadel', blueT: 0.1 },
  ];
  for (const lane of lanes) {
    for (const g of guardianTiers) {
      for (const team of ['blue', 'red'] as TeamId[]) {
        const t = team === 'blue' ? g.blueT : 1 - g.blueT;
        const p = pointAlongPath(lane.waypoints, t);
        const a = pointAlongPath(lane.waypoints, Math.max(0, t - 0.01));
        const b = pointAlongPath(lane.waypoints, Math.min(1, t + 0.01));
        let dx = b.x - a.x, dz = b.z - a.z;
        const dl = Math.hypot(dx, dz) || 1;
        dx /= dl; dz /= dl;
        let nx = -dz, nz = dx;
        const off = 6.5;
        let gx = p.x + nx * off, gz = p.z + nz * off;
        if (Math.max(Math.abs(gx), Math.abs(gz)) > h - 4) { gx = p.x - nx * off; gz = p.z - nz * off; }
        laneGuardians.push({ id: 'guardian-' + team + '-' + lane.id + '-' + g.tier, team, lane: lane.id, tier: g.tier, position: v(gx, gz) });
      }
    }
  }

  // Jungle boss pit: roomy jungle quadrant on the anti-diagonal.
  const bossPit = mode === '5v5' ? v(-h * 0.5, -h * 0.55) : v(-h * 0.44, -h * 0.44);

  return {
    mode,
    teamSize: MODE_TEAM_SIZE[mode],
    mapSize,
    halfSize: h,
    bounds: { minX: -h, maxX: h, minZ: -h, maxZ: h },
    lanes,
    middleLanes,
    blueNexus: { ...blueBase },
    redNexus: { ...redBase },
    blueFountain,
    redFountain,
    nexusHp: mode === '5v5' ? 5000 : mode === '3v3' ? 4000 : 3500,
    turrets,
    forestDens: dens,
    convoyRoutes,
    fountainRadius: 9,
    bushes,
    bossPit,
    laneGuardians,
    laneCorridorHalfWidth: LANE_CORRIDOR_HALF_WIDTH,
  };
}

/** Heavy armored convoys: ~3x the original HP so bringing one down takes sustained team effort. */
export const CONVOY_STATS: Record<ConvoyType, { hp: number; speed: number; armor: number; name: string }> = {
  supply: { hp: 4500, speed: 2.2, armor: 45, name: 'Armored Supply Truck' },
  tanker: { hp: 5400, speed: 2.0, armor: 52, name: 'Fuel Tanker Rig' },
  siege: { hp: 6500, speed: 1.8, armor: 60, name: 'Heavy Siege Convoy' },
};

export function fountainOf(map: MapConfig, team: TeamId): Vec2 {
  return team === 'blue' ? map.blueFountain : map.redFountain;
}

/** Start pad (spawn shrine) raised platform constants (shared between simulation & renderer). */
export const START_PAD_RADIUS = 5.0;
export const START_PAD_RAMP = 1.6;
export const START_PAD_HEIGHT = 1.05;
export const BASE_PLAZA_HEIGHT = 0.56;
export const BASE_PLATFORM_HEIGHT = 0.50;

/**
 * Ground surface height Y at world coordinate (x, z).
 * Returns START_PAD_HEIGHT (1.05m) cleanly on top of both team start pads,
 * smoothly ramps down to the base plaza (0.56m) / base platform (0.50m),
 * and smoothly ramps down to 0.0m across all lanes and jungle.
 */
export function getGroundHeight(map: MapConfig, x: number, z: number): number {
  const baseRadius = map.halfSize * 0.2;
  let y = 0;
  for (const team of ['blue', 'red'] as TeamId[]) {
    const f = team === 'blue' ? map.blueFountain : map.redFountain;
    const n = team === 'blue' ? map.blueNexus : map.redNexus;
    const cx = (n.x + f.x) * 0.5;
    const cz = (n.z + f.z) * 0.5;

    // Base platform & plaza elevation
    const dBase = Math.hypot(x - cx, z - cz);
    let baseY = 0;
    if (dBase <= baseRadius * 0.82) {
      baseY = BASE_PLAZA_HEIGHT;
    } else if (dBase <= baseRadius) {
      baseY = BASE_PLATFORM_HEIGHT;
    } else if (dBase < baseRadius + 1.8) {
      const t = 1 - (dBase - baseRadius) / 1.8;
      baseY = BASE_PLATFORM_HEIGHT * t * t * (3 - 2 * t);
    }

    // Start pad (spawn shrine) raised deck on top of the base plaza
    const dPad = Math.hypot(x - f.x, z - f.z);
    let padY = baseY;
    if (dPad <= START_PAD_RADIUS) {
      padY = START_PAD_HEIGHT;
    } else if (dPad < START_PAD_RADIUS + START_PAD_RAMP) {
      const t = 1 - (dPad - START_PAD_RADIUS) / START_PAD_RAMP;
      const smooth = t * t * (3 - 2 * t);
      padY = baseY + (START_PAD_HEIGHT - baseY) * smooth;
    }
    if (padY > y) y = padY;
  }
  return y;
}

/**
 * Cleanly centered spawn position on top of the team's start pad.
 * Slot 0 (the local player) spawns dead-center on the start pad; teammates fan out
 * in a tight arc well inside START_PAD_RADIUS so every champion stands on top of the pad.
 */
export function championSpawnPoint(map: MapConfig, team: TeamId, slotIndex: number, teamSize: number): Vec2 {
  const f = fountainOf(map, team);
  if (slotIndex === 0) return { x: f.x, z: f.z };
  // Direction facing map center from the start pad
  const toCenterAngle = Math.atan2(-f.x, -f.z);
  const others = Math.max(1, teamSize - 1);
  const k = slotIndex - 1;
  const spread = others === 1 ? 0 : ((k / (others - 1)) - 0.5) * Math.PI * 1.15;
  const angle = toCenterAngle + Math.PI + spread; // fan neatly behind/around center on the pad
  const r = Math.min(2.35, START_PAD_RADIUS - 1.8);
  return { x: f.x + Math.sin(angle) * r, z: f.z + Math.cos(angle) * r };
}
