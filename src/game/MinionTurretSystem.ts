/**
 * Lane minion waves, turret AI, nexus vulnerability and victory detection.
 */
import type { LaneId, MinionState, MinionType, NexusState, TeamId, TurretState } from './types';
import { dist, otherTeam } from './types';
import type { TargetEntity, World } from './World';
import { pointAlongPath } from './MapConfig';
import { isHiddenFromEnemies } from './ChampionController';
import { NEXUS_COLLISION_RADIUS, TURRET_COLLISION_RADIUS, collectSolidObstacles, resolveEntityObstacles, stepTowardAvoiding } from './SolidCollision';

/** A champion standing in a bush cannot be held as a mob target. */
export function isBushHiddenChampion(world: World, e: TargetEntity | null | undefined): boolean {
  if (!e || world.entityKind(e) !== 'champion') return false;
  return (e as { inBushId?: string | null }).inBushId != null;
}

export const WAVE_INTERVAL = 25;
export const FIRST_WAVE_AT = 3;
/** Lane mob walk speed multiplier vs the original tuning (deliberate, readable laning). */
export const MINION_SPEED_MULT = 1.4;

export interface MinionTurretRuntime {
  nextWaveAt: number;
  waveCount: number;
}

export function createMinionTurretRuntime(): MinionTurretRuntime {
  return { nextWaveAt: FIRST_WAVE_AT, waveCount: 0 };
}

export function spawnStructures(world: World): void {
  const map = world.map;
  world.turrets = map.turrets.map((t): TurretState => ({
    id: t.id, kind: 'turret', team: t.team, lane: t.lane, tier: t.tier, x: t.position.x, z: t.position.z,
    hp: t.hp, maxHp: t.hp, ad: t.ad, range: 9.5, attackCooldown: 0, targetId: null, heatStacks: 0, alive: true, disabledFor: 0, radius: TURRET_COLLISION_RADIUS,
  }));
  const mk = (team: TeamId): NexusState => {
    const p = team === 'blue' ? map.blueNexus : map.redNexus;
    return { id: `nexus-${team}`, kind: 'nexus', team, x: p.x, z: p.z, hp: map.nexusHp, maxHp: map.nexusHp, alive: true, vulnerable: false, radius: NEXUS_COLLISION_RADIUS };
  };
  world.nexuses = [mk('blue'), mk('red')];
}

const MINION_STATS: Record<MinionType, { hp: number; ad: number; range: number; speed: number; as: number; radius: number }> = {
  melee: { hp: 450, ad: 14, range: 1.8, speed: 2.45, as: 0.8, radius: 0.6 },
  caster: { hp: 290, ad: 24, range: 7, speed: 2.45, as: 0.67, radius: 0.55 },
  siege: { hp: 1500, ad: 70, range: 8, speed: 2.1, as: 0.6, radius: 1.3 },
  cannon: { hp: 1500, ad: 70, range: 8, speed: 2.1, as: 0.6, radius: 1.3 },
};

export const LANE_MOB_BOUNTIES = {
  melee: { gold: 21, xp: 60 },
  caster: { gold: 14, xp: 30 },
  siege: { gold: 70, xp: 110 },
  cannon: { gold: 70, xp: 110 },
  elite: { gold: 110, xp: 190 },
} as const;

export const LANE_ELITE_SCALE = 1.45;

function lanePath(world: World, lane: LaneId, team: TeamId) {
  const l = world.map.lanes.find((x) => x.id === lane)!;
  return team === 'blue' ? l.waypoints : [...l.waypoints].reverse();
}

export function spawnWave(world: World, rt: MinionTurretRuntime): void {
  rt.waveCount += 1;
  const siege = rt.waveCount % 3 === 0;
  const scale = 1 + world.time / 240;
  for (const lane of world.map.lanes) {
    for (const team of ['blue', 'red'] as TeamId[]) {
      const path = lanePath(world, lane.id, team);
      const types: MinionType[] = ['melee', 'melee', 'melee', 'caster', 'caster', 'caster'];
      if (siege) types.push('siege');
      const obstacles = collectSolidObstacles(world);
      const start = path[0];
      const nx = path[1] ?? start;
      let fdx = nx.x - start.x, fdz = nx.z - start.z;
      const fl = Math.hypot(fdx, fdz) || 1;
      fdx /= fl; fdz /= fl;
      // Lane start pad just outside the Base Nexus crystal along the lane centerline.
      const laneStartLead = NEXUS_COLLISION_RADIUS + 4.4;
      const baseX = start.x + fdx * laneStartLead;
      const baseZ = start.z + fdz * laneStartLead;
      const laneYaw = Math.atan2(fdx, fdz);
      types.forEach((type, i) => {
        const s = MINION_STATS[type];
        const row = Math.floor(i / 3);
        const col = (i % 3) - 1;
        const elite = type === 'siege' || type === 'cannon';
        const bounty = elite ? LANE_MOB_BOUNTIES.elite : LANE_MOB_BOUNTIES[type];
        const mx = baseX + fdx * (1.2 - row * 1.5) + (-fdz) * col * 1.35;
        const mz = baseZ + fdz * (1.2 - row * 1.5) + fdx * col * 1.35;
        const m: MinionState = {
          id: world.uid('minion'), kind: 'minion', type, team, lane: lane.id,
          archetype: elite ? 'lane_elite' : 'lane_minion',
          modelKey: elite ? 'lane_elite' : type === 'caster' ? 'lane_minion_caster' : 'lane_minion',
          scale: elite ? LANE_ELITE_SCALE : 1,
          goldBounty: bounty.gold, xpBounty: bounty.xp,
          x: mx, z: mz,
          rotation: laneYaw, hp: s.hp * scale, maxHp: s.hp * scale, ad: s.ad * scale,
          attackRange: s.range, attackSpeed: s.as, moveSpeed: s.speed, attackCooldown: 0, targetId: null,
          waypointIndex: 1, alive: true, radius: s.radius, lastHitBy: null,
          vx: 0, vz: 0, groundSpeed: 0, isMoving: false, facing: laneYaw, turnRate: 0, animTimeScale: 1, isSprinting: false, isCrouching: false, mobType: elite ? 'lane_elite' : 'lane_minion', waveNumber: rt.waveCount, spawnedAt: world.time,
        };
        resolveEntityObstacles(m, obstacles);
        world.minions.push(m);
      });
    }
  }
  world.emit('minion_wave_spawned', { amount: rt.waveCount, message: `Minion wave ${rt.waveCount} has spawned`, data: { lanes: world.map.lanes.map((l) => l.id), siege } });
  if (siege) world.emit('elite_spawned', { amount: rt.waveCount, message: `Elite siege mobs march with wave ${rt.waveCount}!`, data: { archetype: 'lane_elite', scale: LANE_ELITE_SCALE } });
}

function enemiesOf(world: World, team: TeamId): TargetEntity[] {
  return world.allTargets().filter((e) => world.isAlive(e) && world.entityTeam(e) !== team && world.entityTeam(e) !== undefined);
}

function canDamageStructure(world: World, e: TargetEntity): boolean {
  if (world.entityKind(e) === 'nexus') return (e as { vulnerable: boolean }).vulnerable;
  return true;
}

function acquireMinionTarget(world: World, m: MinionState): TargetEntity | null {
  const aggro = 8.5;
  let best: TargetEntity | null = null;
  let bestScore = Infinity;
  const priority: Record<string, number> = { minion: 0, monster: 1, convoy: 1, champion: 2, turret: 3, nexus: 4 };
  for (const e of enemiesOf(world, m.team)) {
    if (!canDamageStructure(world, e)) continue;
    const d = dist(m.x, m.z, e.x, e.z);
    if (d > aggro) continue;
    // Enemy convoys are valid lane-mob targets (priority below enemy minions).
    if (isBushHiddenChampion(world, e)) continue;
    const score = (priority[world.entityKind(e)] ?? 5) * 100 + d;
    if (score < bestScore) { bestScore = score; best = e; }
  }
  return best;
}

function fireAt(world: World, from: { id: string; x: number; z: number; team: TeamId }, target: TargetEntity, dmg: number, ranged: boolean, source: 'auto'): void {
  if (ranged) {
    const d = dist(from.x, from.z, target.x, target.z) || 1;
    world.projectiles.push({
      id: world.uid('proj'), kind: 'projectile', ownerId: from.id, team: from.team, source,
      x: from.x, z: from.z, vx: (target.x - from.x) / d, vz: (target.z - from.z) / d, speed: 24, radius: 0.3,
      damage: dmg, damageType: 'physical', traveled: 0, maxDistance: 30, targetId: target.id, homing: true, pierce: false,
      hitIds: [], color: from.team === 'blue' ? '#60a5fa' : '#f87171', alive: true, originX: from.x, originZ: from.z,
    });
  } else {
    world.dealDamage(from.id, target.id, dmg, 'physical', source);
  }
}

export function updateMinions(world: World, dt: number): void {
  for (const m of world.minions) {
    if (!m.alive) continue;
    m.attackCooldown = Math.max(0, m.attackCooldown - dt);
    let t = m.targetId ? world.findEntity(m.targetId) : null;
    if (!t || !world.isAlive(t) || dist(m.x, m.z, t.x, t.z) > 11 || !canDamageStructure(world, t) || isBushHiddenChampion(world, t)) {
      t = acquireMinionTarget(world, m);
      m.targetId = t ? t.id : null;
    }
    if (t) {
      const reach = m.attackRange + m.radius + ((t as { radius?: number }).radius ?? 0.6);
      if (dist(m.x, m.z, t.x, t.z) <= reach) {
        if (m.attackCooldown <= 0) {
          m.attackCooldown = 1 / m.attackSpeed;
          fireAt(world, m, t, m.ad, m.type !== 'melee', 'auto');
        }
        continue;
      }
      stepTowardAvoiding(world, m, t.x, t.z, m.moveSpeed, dt, t.id);
      continue;
    }
    const path = lanePath(world, m.lane, m.team);
    if (m.waypointIndex < path.length) {
      const wp = path[m.waypointIndex];
      if (stepTowardAvoiding(world, m, wp.x, wp.z, m.moveSpeed, dt)) m.waypointIndex += 1;
    } else {
      // At enemy base: attack nexus if vulnerable, otherwise nearest enemy structure
      const nexus = world.nexuses.find((n) => n.team !== m.team)!;
      if (nexus.vulnerable && nexus.alive) m.targetId = nexus.id;
    }
  }
  world.minions = world.minions.filter((m) => m.alive);
}

/** Structure protection: a turret is protected while a lower-tier friendly turret on the same lane lives. */
export function isTurretProtected(world: World, t: TurretState): boolean {
  const order = ['outer', 'inner', 'base', 'nexus'];
  const idx = order.indexOf(t.tier);
  return world.turrets.some((o) => o.alive && o.team === t.team && o.lane === t.lane && order.indexOf(o.tier) < idx);
}

function championAttackingAlly(world: World, turret: TurretState): TargetEntity | null {
  for (const c of world.champions) {
    if (!c.alive || c.team === turret.team) continue;
    if (dist(turret.x, turret.z, c.x, c.z) > turret.range) continue;
    if (!c.attackTargetId) continue;
    const victim = world.findEntity(c.attackTargetId);
    if (victim && world.entityKind(victim) === 'champion' && world.entityTeam(victim) === turret.team) return c;
  }
  return null;
}

export function updateTurrets(world: World, dt: number): void {
  for (const t of world.turrets) {
    if (!t.alive) continue;
    t.disabledFor = Math.max(0, t.disabledFor - dt);
    t.attackCooldown = Math.max(0, t.attackCooldown - dt);
    if (t.disabledFor > 0) continue;

    const aggressor = championAttackingAlly(world, t);
    let target: TargetEntity | null = aggressor;
    if (!target && t.targetId) {
      const cur = world.findEntity(t.targetId);
      if (cur && world.isAlive(cur) && dist(t.x, t.z, cur.x, cur.z) <= t.range && world.entityKind(cur) !== 'champion') target = cur;
    }
    if (!target) {
      let bd = Infinity;
      for (const m of world.minions) {
        if (!m.alive || m.team === t.team) continue;
        const d = dist(t.x, t.z, m.x, m.z);
        if (d <= t.range && d < bd) { bd = d; target = m; }
      }
    }
    if (!target) {
      let bd = Infinity;
      for (const e of world.allTargets()) {
        if (!world.isAlive(e) || world.entityTeam(e) === t.team) continue;
        const k = world.entityKind(e);
        if (k === 'turret' || k === 'nexus') continue;
        if (k === 'champion' && isHiddenFromEnemies(e)) continue;
        const d = dist(t.x, t.z, e.x, e.z);
        if (d <= t.range && d < bd) { bd = d; target = e; }
      }
    }
    if (!target) { t.targetId = null; t.heatStacks = 0; continue; }
    if (t.targetId !== target.id) { t.heatStacks = 0; t.targetId = target.id; }
    if (t.attackCooldown <= 0) {
      t.attackCooldown = 1.0;
      let dmg = t.ad;
      if (world.entityKind(target) === 'champion') {
        dmg *= 1 + 0.25 * t.heatStacks;
        t.heatStacks = Math.min(4, t.heatStacks + 1);
      } else if (world.entityKind(target) === 'minion') {
        dmg *= 1.3;
      }
      const d = dist(t.x, t.z, target.x, target.z) || 1;
      world.projectiles.push({
        id: world.uid('proj'), kind: 'projectile', ownerId: t.id, team: t.team, source: 'turret',
        x: t.x, z: t.z, vx: (target.x - t.x) / d, vz: (target.z - t.z) / d, speed: 30, radius: 0.4,
        damage: dmg, damageType: 'physical', traveled: 0, maxDistance: 30, targetId: target.id, homing: true, pierce: false,
        hitIds: [], color: '#fbbf24', alive: true, originX: t.x, originZ: t.z,
      });
    }
  }
}

/** Nexus is vulnerable once the enemy destroyed an innermost turret on any lane, or all of the defending team's turrets. */
export function updateNexusVulnerability(world: World): void {
  for (const n of world.nexuses) {
    if (n.vulnerable || !n.alive) continue;
    const own = world.turrets.filter((t) => t.team === n.team);
    const innerDown = own.some((t) => !t.alive && (t.tier === 'inner' || t.tier === 'base' || t.tier === 'nexus'));
    const allDown = own.length > 0 && own.every((t) => !t.alive);
    if (innerDown || allDown) {
      n.vulnerable = true;
      world.emit('nexus_vulnerable', { team: n.team, targetId: n.id, x: n.x, z: n.z, message: `${n.team === 'blue' ? 'Blue' : 'Red'} Nexus is now vulnerable!` });
    }
  }
}

export function checkVictory(world: World): void {
  if (world.winner) return;
  for (const n of world.nexuses) {
    if (n.hp <= 0 || !n.alive) {
      n.alive = false;
      n.hp = 0;
      world.winner = otherTeam(n.team);
      world.emit('nexus_destroyed', { team: n.team, targetId: n.id, x: n.x, z: n.z });
      world.emit('match_ended', { team: world.winner, message: `${world.winner === 'blue' ? 'Blue' : 'Red'} team wins!`, data: { winner: world.winner } });
      return;
    }
  }
}

export function updateMinionTurretSystem(world: World, rt: MinionTurretRuntime, dt: number): void {
  if (world.time >= rt.nextWaveAt) {
    spawnWave(world, rt);
    rt.nextWaveAt += WAVE_INTERVAL;
  }
  updateMinions(world, dt);
  updateTurrets(world, dt);
  updateNexusVulnerability(world);
}

export { pointAlongPath };
