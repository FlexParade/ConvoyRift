/**
 * Map configuration for all 3 modes.
 *  - 2v2: 3 lanes (top, mid, bot), 120m x 120m, 2 forest pockets
 *  - 3v3: 3 lanes (top, mid, bot), 150m x 150m, 4 forests
 *  - 5v5: 4 lanes (top, upper-mid, lower-mid, bot), 200m x 200m, deep forests
 * Blue base SW (-half, +half), Red base NE (+half, -half). XZ plane.
 */
import type { ConvoyType, GameMode, LaneId, TeamId, TurretTier, Vec2 } from './types';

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
  const mapSize = mode === '2v2' ? 120 : mode === '3v3' ? 150 : 200;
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
    dens.push({ id, name, position: pos, trail: [pos, midPointFor(laneId, t)], radius: h * 0.16 });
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

  const convoyRoutes: ConvoyRoute[] = middleLanes.map((lane) => ({
    lane,
    waypoints: lanes.find((l) => l.id === lane)!.waypoints.map((p) => ({ ...p })),
  }));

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
  };
}

export const CONVOY_STATS: Record<ConvoyType, { hp: number; speed: number; name: string }> = {
  supply: { hp: 1400, speed: 2.6, name: 'Armored Supply Truck' },
  tanker: { hp: 1800, speed: 2.3, name: 'Fuel Tanker Rig' },
  siege: { hp: 2400, speed: 2.1, name: 'Heavy Siege Convoy' },
};

export function fountainOf(map: MapConfig, team: TeamId): Vec2 {
  return team === 'blue' ? map.blueFountain : map.redFountain;
}
