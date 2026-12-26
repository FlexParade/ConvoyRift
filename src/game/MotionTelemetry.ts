/**
 * Ground-speed & animation telemetry for champions, lane mobs, forest mobs and convoys.
 * Measured from actual per-tick displacement so animation playback can match ground travel 1:1.
 */
import type { ChampionState } from './types';
import type { World } from './World';
import { clamp } from './types';
import { baseTravelSpeed, effectPower, getChampionMatchTime, hasEffect, OPENING_SPRINT_SECONDS } from './ChampionController';

export interface MotionTelemetryFields {
  x: number;
  z: number;
  rotation: number;
  vx: number;
  vz: number;
  groundSpeed: number;
  isMoving: boolean;
  facing: number;
  turnRate: number;
  animTimeScale: number;
  isSprinting: boolean;
  isCrouching: boolean;
}

export const MOVE_EPSILON = 0.05;

export function initMotionTelemetry(e: Partial<MotionTelemetryFields> & { rotation?: number }): void {
  e.vx = 0;
  e.vz = 0;
  e.groundSpeed = 0;
  e.isMoving = false;
  e.facing = e.rotation ?? 0;
  e.turnRate = 0;
  e.animTimeScale = 1;
  e.isSprinting = false;
  e.isCrouching = false;
}

export function shortestAngle(delta: number): number {
  let d = delta;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

interface Tracked {
  ref: MotionTelemetryFields & { desiredFacing?: number; prevRotation?: number; prevX?: number; prevZ?: number; teleported?: boolean };
  x: number;
  z: number;
  rot: number;
  refSpeed: number;
  turnSpeed: number;
  kind: 'champion' | 'minion' | 'monster' | 'convoy';
}

const snapshots = new WeakMap<World, Tracked[]>();

/** Record positions/rotations before the simulation step moves anything. */
export function beginMotionFrame(world: World): void {
  const list: Tracked[] = [];
  for (const c of world.champions) {
    list.push({ ref: c as unknown as Tracked['ref'], x: c.x, z: c.z, rot: c.rotation, refSpeed: Math.max(0.5, baseTravelSpeed(c.moveSpeed)), turnSpeed: 14, kind: 'champion' });
  }
  for (const m of world.minions) {
    list.push({ ref: m as unknown as Tracked['ref'], x: m.x, z: m.z, rot: m.rotation, refSpeed: Math.max(0.5, m.moveSpeed), turnSpeed: 9, kind: 'minion' });
  }
  for (const m of world.monsters) {
    list.push({ ref: m as unknown as Tracked['ref'], x: m.x, z: m.z, rot: m.rotation, refSpeed: Math.max(0.5, m.moveSpeed || 2.5), turnSpeed: 7, kind: 'monster' });
  }
  for (const c of world.convoys) {
    list.push({ ref: c as unknown as Tracked['ref'], x: c.x, z: c.z, rot: c.rotation, refSpeed: Math.max(0.5, c.baseMoveSpeed), turnSpeed: 4, kind: 'convoy' });
  }
  snapshots.set(world, list);
}


export function endMotionFrame(world: World, dt: number): void {
  const list = snapshots.get(world) ?? [];
  const seen = new Set<unknown>();
  for (const t of list) {
    seen.add(t.ref);
    finish(t, dt);
  }
  // Entities spawned during this step: zero telemetry.
  const fresh = [...world.champions, ...world.minions, ...world.monsters, ...world.convoys] as unknown as Tracked['ref'][];
  for (const e of fresh) {
    if (seen.has(e)) continue;
    initMotionTelemetry(e);
  }
}

function finish(t: Tracked, dt: number): void {
  const e = t.ref;
  // Turn smoothing: systems set rotation (or desiredFacing) to the target yaw; interpolate toward it.
  const before = t.rot;
  // Desired = whatever the gameplay set this tick.
  const desired = e.rotation;
  e.rotation = before;
  const delta = shortestAngle(desired - before);
  const maxStep = t.turnSpeed * dt;
  const step = Math.abs(delta) < 1e-4 ? 0 : clamp(delta, -maxStep, maxStep);
  e.rotation = shortestAngle(before + step);
  e.facing = e.rotation;
  e.turnRate = dt > 0 ? step / dt : 0;

  let dx = e.x - t.x;
  let dz = e.z - t.z;
  let disp = Math.hypot(dx, dz);
  // Teleports (respawn, blink) are not locomotion.
  const teleport = disp > 12 || (t.kind === 'champion' && !(e as unknown as ChampionState).alive);
  if (teleport || disp < 1e-4 || dt <= 0) { dx = 0; dz = 0; disp = 0; }
  e.vx = dt > 0 ? dx / dt : 0;
  e.vz = dt > 0 ? dz / dt : 0;
  e.groundSpeed = dt > 0 ? disp / dt : 0;
  if (e.groundSpeed <= MOVE_EPSILON) {
    e.vx = 0; e.vz = 0; e.groundSpeed = 0;
  }
  e.isMoving = e.groundSpeed > MOVE_EPSILON;
  e.animTimeScale = e.isMoving ? clamp(e.groundSpeed / t.refSpeed, 0.35, 2.2) : 1.0;

  if (t.kind === 'champion') {
    const c = e as unknown as ChampionState;
    const sprinting = getChampionMatchTime() < OPENING_SPRINT_SECONDS || effectPower(c, 'haste') > 0 || hasEffect(c, 'convoy_buff')
      || (e.isMoving && e.groundSpeed > t.refSpeed * 1.15);
    e.isSprinting = c.alive && sprinting && e.isMoving;
    e.isCrouching = c.alive && c.inBushId !== null;
  } else {
    e.isSprinting = false;
    e.isCrouching = false;
  }
}
