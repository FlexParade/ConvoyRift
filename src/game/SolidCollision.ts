/**
 * SolidCollision.ts — Deterministic solid collision + smooth look-ahead tangential
 * obstacle avoidance steering for Base Nexus crystals, Lane Defense Crystal Turrets,
 * and Stationed Convoys (OBB).
 *
 * Units ordered to walk directly through a crystal or convoy smoothly curve around
 * the shorter side (with a deterministic tie-breaker when dead-center head-on) and
 * never penetrate, stall, or clip through any crystal or convoy.
 */
import type { ConvoyState, Vec2 } from './types';
import { clamp } from './types';
import type { World } from './World';

/** Solid collision radii matching rendered Meshy structures. */
export const NEXUS_COLLISION_RADIUS = 3.6;
export const TURRET_COLLISION_RADIUS = 2.2;
export const CONVOY_HALF_LENGTH_HEAVY = 3.8;
export const CONVOY_HALF_WIDTH_HEAVY = 1.65;
export const CONVOY_HALF_LENGTH_STD = 3.5;
export const CONVOY_HALF_WIDTH_STD = 1.5;

export interface CircleObstacle {
  kind: 'circle';
  id: string;
  x: number;
  z: number;
  radius: number;
}

export interface ObbObstacle {
  kind: 'obb';
  id: string;
  x: number;
  z: number;
  halfW: number;
  halfL: number;
  /** sin(rotation), cos(rotation) where local +Z is forward along (sin, cos) and local +X is (cos, -sin). */
  sinR: number;
  cosR: number;
  /** Bounding circle radius for broad-phase and look-ahead steering. */
  boundR: number;
}

export type SolidObstacle = CircleObstacle | ObbObstacle;

export function convoyHalfExtents(c: Pick<ConvoyState, 'type' | 'halfLength' | 'halfWidth'>): { halfW: number; halfL: number } {
  const halfL = c.halfLength || (c.type === 'siege' ? CONVOY_HALF_LENGTH_HEAVY : CONVOY_HALF_LENGTH_STD);
  const halfW = c.halfWidth || (c.type === 'siege' ? CONVOY_HALF_WIDTH_HEAVY : CONVOY_HALF_WIDTH_STD);
  return { halfW, halfL };
}

/** Collect all active solid obstacles (alive nexuses, alive turrets, alive convoys). */
export function collectSolidObstacles(world: World): SolidObstacle[] {
  const out: SolidObstacle[] = [];
  for (const n of world.nexuses) {
    if (!n.alive) continue;
    out.push({ kind: 'circle', id: n.id, x: n.x, z: n.z, radius: Math.max(n.radius, NEXUS_COLLISION_RADIUS) });
  }
  for (const t of world.turrets) {
    if (!t.alive) continue;
    out.push({ kind: 'circle', id: t.id, x: t.x, z: t.z, radius: Math.max(t.radius, TURRET_COLLISION_RADIUS) });
  }
  for (const c of world.convoys) {
    if (!c.alive) continue;
    const { halfW, halfL } = convoyHalfExtents(c);
    out.push({
      kind: 'obb',
      id: c.id,
      x: c.x,
      z: c.z,
      halfW,
      halfL,
      sinR: Math.sin(c.rotation),
      cosR: Math.cos(c.rotation),
      boundR: Math.hypot(halfW, halfL),
    });
  }
  return out;
}

/** Signed penetration depth (> 0 means overlapping) and outward push normal for a circle vs an obstacle. */
export function obstaclePenetration(
  ux: number,
  uz: number,
  ur: number,
  obs: SolidObstacle,
): { pen: number; nx: number; nz: number } {
  if (obs.kind === 'circle') {
    const dx = ux - obs.x;
    const dz = uz - obs.z;
    const d = Math.hypot(dx, dz);
    const minD = obs.radius + ur;
    if (d >= minD) return { pen: 0, nx: 0, nz: 0 };
    if (d < 1e-5) return { pen: minD, nx: 1, nz: 0 };
    return { pen: minD - d, nx: dx / d, nz: dz / d };
  }

  // Circle vs Oriented Bounding Box (local +Z = (sinR, cosR), local +X = (cosR, -sinR))
  const dx = ux - obs.x;
  const dz = uz - obs.z;
  const lx = dx * obs.cosR - dz * obs.sinR;
  const lz = dx * obs.sinR + dz * obs.cosR;

  const cx = clamp(lx, -obs.halfW, obs.halfW);
  const cz = clamp(lz, -obs.halfL, obs.halfL);
  const rx = lx - cx;
  const rz = lz - cz;
  const distSq = rx * rx + rz * rz;

  if (distSq >= ur * ur) return { pen: 0, nx: 0, nz: 0 };

  let lnx = 0;
  let lnz = 0;
  let pen = 0;

  if (distSq > 1e-8) {
    const d = Math.sqrt(distSq);
    lnx = rx / d;
    lnz = rz / d;
    pen = ur - d;
  } else {
    // Unit center is inside the OBB — push out along the nearest face.
    const penX = obs.halfW - Math.abs(lx);
    const penZ = obs.halfL - Math.abs(lz);
    if (penX < penZ) {
      lnx = lx >= 0 ? 1 : -1;
      lnz = 0;
      pen = penX + ur;
    } else {
      lnx = 0;
      lnz = lz >= 0 ? 1 : -1;
      pen = penZ + ur;
    }
  }

  // Transform local normal back to world space.
  const nx = lnx * obs.cosR + lnz * obs.sinR;
  const nz = -lnx * obs.sinR + lnz * obs.cosR;
  return { pen, nx, nz };
}

/** Resolve a single entity's position against all solid obstacles (multiple relaxation passes). */
export function resolveEntityObstacles(
  u: { x: number; z: number; radius: number },
  obstacles: SolidObstacle[],
  margin = 0.02,
): boolean {
  let collided = false;
  const r = u.radius + margin;
  for (let pass = 0; pass < 3; pass++) {
    let any = false;
    for (const obs of obstacles) {
      const { pen, nx, nz } = obstaclePenetration(u.x, u.z, r, obs);
      if (pen > 0) {
        u.x += nx * pen;
        u.z += nz * pen;
        any = true;
        collided = true;
      }
    }
    if (!any) break;
  }
  return collided;
}

/**
 * If a click/move destination lies inside a solid crystal or convoy, project it to
 * the nearest point cleanly outside the obstacle boundary so units stop without vibrating.
 */
export function clampTargetOutsideObstacles(world: World, tx: number, tz: number, unitRadius: number): Vec2 {
  const obs = collectSolidObstacles(world);
  const p = { x: tx, z: tz, radius: unitRadius + 0.14 };
  resolveEntityObstacles(p, obs, 0.02);
  return { x: p.x, z: p.z };
}

/** Deterministic tie-breaker (+1 or -1) for a (unitId, obstacleId) pair when approaching dead-center. */
function deterministicSide(unitId: string, obsId: string): 1 | -1 {
  let h = 2166136261;
  for (let i = 0; i < unitId.length; i++) h = Math.imul(h ^ unitId.charCodeAt(i), 16777619);
  for (let i = 0; i < obsId.length; i++) h = Math.imul(h ^ obsId.charCodeAt(i), 16777619);
  return (h & 1) === 0 ? 1 : -1;
}

/** Effective obstacle radius along a perpendicular ray direction for look-ahead steering. */
function effectiveLookAheadRadius(obs: SolidObstacle, perpX: number, perpZ: number): number {
  if (obs.kind === 'circle') return obs.radius;
  // Support function of the OBB along unit vector (perpX, perpZ):
  const localPx = Math.abs(perpX * obs.cosR - perpZ * obs.sinR);
  const localPz = Math.abs(perpX * obs.sinR + perpZ * obs.cosR);
  return localPx * obs.halfW + localPz * obs.halfL;
}

/**
 * Compute a smooth, steered movement direction around solid crystals & convoys.
 * Uses look-ahead tangential avoidance picking the shorter side (with deterministic
 * tie-breaker when dead-center head-on) so units curve smoothly around obstacles
 * and reach the far side without ever stalling or penetrating.
 */
export function computeAvoidanceDirection(
  world: World,
  unit: { id: string; x: number; z: number; radius: number },
  tx: number,
  tz: number,
  ignoreObstacleId?: string | null,
): { dirX: number; dirZ: number; distToTarget: number } {
  const dx = tx - unit.x;
  const dz = tz - unit.z;
  const d = Math.hypot(dx, dz);
  if (d < 1e-4) return { dirX: 0, dirZ: 0, distToTarget: 0 };

  const baseDirX = dx / d;
  const baseDirZ = dz / d;
  const perpX = -baseDirZ;
  const perpZ = baseDirX;

  const obstacles = collectSolidObstacles(world);
  const lookAhead = Math.min(d, Math.max(5.5, unit.radius + 5.5));

  let steerX = 0;
  let steerZ = 0;
  let maxUrgency = 0;

  for (const obs of obstacles) {
    if (ignoreObstacleId && obs.id === ignoreObstacleId) continue;
    const ox = obs.x - unit.x;
    const oz = obs.z - unit.z;
    const fwdDist = ox * baseDirX + oz * baseDirZ;
    const fwdHalf = obs.kind === 'circle'
      ? obs.radius
      : Math.abs(baseDirX * obs.cosR - baseDirZ * obs.sinR) * obs.halfW +
        Math.abs(baseDirX * obs.sinR + baseDirZ * obs.cosR) * obs.halfL;

    // Ignore obstacles behind us or well beyond the target / look-ahead horizon
    if (fwdDist < -fwdHalf * 0.45) continue;
    if (fwdDist - fwdHalf > lookAhead) continue;
    if (fwdDist - fwdHalf > d - 0.15) continue;

    const lateral = ox * perpX + oz * perpZ;
    const latHalf = effectiveLookAheadRadius(obs, perpX, perpZ);
    const clearance = latHalf + unit.radius + 0.85;

    if (Math.abs(lateral) >= clearance) continue;

    // Pick shorter side around the obstacle; deterministic tie-breaker when dead-center.
    const side: 1 | -1 = Math.abs(lateral) > 0.2 ? (lateral > 0 ? -1 : 1) : deterministicSide(unit.id, obs.id);

    const distToFront = Math.max(0, fwdDist - fwdHalf);
    const prox = clamp(1 - distToFront / Math.max(1, lookAhead), 0.25, 1.0);
    const latFactor = clamp(1 - Math.abs(lateral) / clearance, 0.35, 1.0);
    const urgency = prox * (0.55 + 0.45 * latFactor);

    if (urgency > maxUrgency) maxUrgency = urgency;
    steerX += perpX * side * urgency * 1.65;
    steerZ += perpZ * side * urgency * 1.65;
  }

  if (maxUrgency <= 0) {
    return { dirX: baseDirX, dirZ: baseDirZ, distToTarget: d };
  }

  // Blend forward goal with tangential avoidance, keeping forward progress so units smoothly arc around.
  const fwdKeep = clamp(1 - maxUrgency * 0.48, 0.35, 1);
  let rx = baseDirX * fwdKeep + steerX;
  let rz = baseDirZ * fwdKeep + steerZ;
  const rl = Math.hypot(rx, rz);
  if (rl < 1e-4) {
    rx = perpX;
    rz = perpZ;
  } else {
    rx /= rl;
    rz /= rl;
  }
  return { dirX: rx, dirZ: rz, distToTarget: d };
}

/**
 * Step a unit toward (tx, tz) with smooth look-ahead tangential obstacle avoidance
 * plus hard solid separation against all crystals and convoys.
 * Returns true when arrived within arrivalRadius.
 */
export function stepTowardAvoiding(
  world: World,
  unit: { id: string; x: number; z: number; rotation: number; radius: number },
  tx: number,
  tz: number,
  speed: number,
  dt: number,
  ignoreObstacleId?: string | null,
): boolean {
  const { dirX, dirZ, distToTarget } = computeAvoidanceDirection(world, unit, tx, tz, ignoreObstacleId);
  const step = speed * dt;
  if (distToTarget <= step + 0.05) {
    unit.x = tx;
    unit.z = tz;
    const obs = collectSolidObstacles(world);
    resolveEntityObstacles(unit, obs);
    return true;
  }
  unit.x += dirX * step;
  unit.z += dirZ * step;
  if (Math.abs(dirX) + Math.abs(dirZ) > 1e-4) {
    unit.rotation = Math.atan2(dirX, dirZ);
  }
  const obs = collectSolidObstacles(world);
  resolveEntityObstacles(unit, obs);
  return false;
}

/** Enforce hard solid collision separation for every alive champion, minion, and monster. */
export function resolveAllSolidCollisions(world: World): void {
  const obstacles = collectSolidObstacles(world);
  if (obstacles.length === 0) return;
  for (const c of world.champions) {
    if (!c.alive) continue;
    resolveEntityObstacles(c, obstacles);
    // If the player's click target was clamped right onto an obstacle boundary and we reached it, stop cleanly.
    if (c.moveTarget) {
      const clamped = clampTargetOutsideObstacles(world, c.moveTarget.x, c.moveTarget.z, c.radius);
      const movedTarget = Math.hypot(clamped.x - c.moveTarget.x, clamped.z - c.moveTarget.z) > 0.05;
      if (movedTarget) {
        c.moveTarget.x = clamped.x;
        c.moveTarget.z = clamped.z;
      }
      if (Math.hypot(c.x - c.moveTarget.x, c.z - c.moveTarget.z) <= 0.25 && movedTarget) {
        c.moveTarget = null;
        c.attackMoveTarget = null;
      }
    }
  }
  for (const m of world.minions) {
    if (!m.alive) continue;
    resolveEntityObstacles(m, obstacles);
  }
  for (const m of world.monsters) {
    if (!m.alive) continue;
    resolveEntityObstacles(m, obstacles);
  }
}
