/**
 * Armored Transport Trucks / Supply Convoys roll down the middle highway.
 * Forest monsters are strict jungle camps: they idle/patrol inside their forest leash,
 * aggro only champions that enter the forest, and never leave the forest, never enter
 * lanes, and never target or damage transport convoy trucks.
 * Convoys are attacked only by enemy lane mobs and enemy champions.
 */
import type { ConvoyState, ConvoyType, ForestMobArchetype, ForestMonsterState, MonsterType, TeamId, Vec2 } from './types';
import { isBushHiddenChampion } from './MinionTurretSystem';
import { dist, otherTeam } from './types';
import type { TargetEntity, World } from './World';
import type { ChampionState } from './types';
import { CONVOY_STATS, clampToForest, distanceToNearestLane, forestDenById, isInsideForestLeash, type ForestDen } from './MapConfig';
import { stepToward } from './ChampionController';
import { CONVOY_HALF_LENGTH_HEAVY, CONVOY_HALF_LENGTH_STD, CONVOY_HALF_WIDTH_HEAVY, CONVOY_HALF_WIDTH_STD } from './SolidCollision';

export const FIRST_CONVOY_AT = 30;
export const CONVOY_INTERVAL = 60;
export const MONSTER_WARNING_LEAD = 5;
/** Jungle boss (apex behemoth) spawns every 1:30. */
export const BEHEMOTH_INTERVAL = 90;
export const FIRST_BEHEMOTH_AT = 90;

export interface ConvoyMonsterRuntime {
  nextConvoyAt: number;
  convoyWave: number;
  nextMonsterWarnAt: number;
  pendingMonsterSpawnAt: number | null;
  monsterWave: number;
  nextBehemothAt: number;
  behemothWarned: boolean;
  huntingAnnounced: Set<string>;
}

export function createConvoyMonsterRuntime(): ConvoyMonsterRuntime {
  return {
    nextConvoyAt: FIRST_CONVOY_AT, convoyWave: 0,
    nextMonsterWarnAt: FIRST_CONVOY_AT + 3, pendingMonsterSpawnAt: null, monsterWave: 0,
    nextBehemothAt: FIRST_BEHEMOTH_AT,
    behemothWarned: false, huntingAnnounced: new Set(),
  };
}

// @ts-ignore legacy helper kept for reference
function routeFor(world: World, lane: string, team: TeamId): Vec2[] {
  const r = world.map.convoyRoutes.find((x) => x.lane === lane) ?? world.map.convoyRoutes[0];
  return team === 'blue' ? r.waypoints : [...r.waypoints].reverse();
}

/** Close self-defense radius around each stationed convoy (m, center-to-center). */
export const CONVOY_DEFENSE_RADIUS = 8.8;
/** Roof gunman fire interval (seconds). */
export const CONVOY_GUNNER_COOLDOWN = 2.3;
/** Slow, unmistakable homing plasma projectile speed (m/s). */
export const CONVOY_HOMING_SPEED = 10.0;
/** Base damage of the convoy roof gunman homing shot (armor-mitigated). */
export const CONVOY_HOMING_DAMAGE = 125;

/** Compute down-lane forward tangent at a lane crystal turret (pointing toward enemy side). */
function laneDirectionAtTurret(world: World, turret: { team: TeamId; lane: string; x: number; z: number }): { dx: number; dz: number } {
  const lane = world.map.lanes.find((l) => l.id === turret.lane);
  if (!lane || lane.waypoints.length < 2) {
    const dir = turret.team === 'blue' ? { dx: 1, dz: -1 } : { dx: -1, dz: 1 };
    const len = Math.hypot(dir.dx, dir.dz) || 1;
    return { dx: dir.dx / len, dz: dir.dz / len };
  }
  const pts = turret.team === 'blue' ? lane.waypoints : [...lane.waypoints].reverse();
  let bestIdx = 0;
  let bestD = Infinity;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    const sdx = b.x - a.x, sdz = b.z - a.z;
    const l2 = sdx * sdx + sdz * sdz || 1;
    const t = Math.max(0, Math.min(1, ((turret.x - a.x) * sdx + (turret.z - a.z) * sdz) / l2));
    const d = Math.hypot(turret.x - (a.x + sdx * t), turret.z - (a.z + sdz * t));
    if (d < bestD) { bestD = d; bestIdx = i; }
  }
  const a = pts[bestIdx], b = pts[bestIdx + 1];
  const dx = b.x - a.x, dz = b.z - a.z;
  const len = Math.hypot(dx, dz) || 1;
  return { dx: dx / len, dz: dz / len };
}

/**
 * Station armored convoys permanently beside both teams' lane crystals in every lane
 * (Blue & Red across 2v2 / 3v3 / 5v5). Positioned cleanly outside the turret crystal's
 * solid collision radius, facing down-lane toward oncoming enemies.
 */
export function spawnStationedConvoys(world: World): void {
  world.convoys = [];
  const bound = world.map.halfSize - 6.5;
  for (const turret of world.turrets) {
    if (!turret.alive) continue;
    const fwd = laneDirectionAtTurret(world, turret);
    // Perpendicular side vector to park cleanly beside the lane crystal turret
    const px = -fwd.dz;
    const pz = fwd.dx;
    const offset = 5.4;
    let cx = turret.x + px * offset;
    let cz = turret.z + pz * offset;
    // If out of map bounds or too close to own nexus, flip to the opposite side of the crystal
    const ownNexus = world.nexuses.find((n) => n.team === turret.team);
    const flipNeeded =
      Math.abs(cx) > bound ||
      Math.abs(cz) > bound ||
      (ownNexus ? dist(cx, cz, ownNexus.x, ownNexus.z) < 8.5 : false);
    if (flipNeeded) {
      cx = turret.x - px * offset;
      cz = turret.z - pz * offset;
    }
    cx = Math.max(-bound, Math.min(bound, cx));
    cz = Math.max(-bound, Math.min(bound, cz));

    const type: ConvoyType = turret.tier === 'outer' ? 'supply' : 'siege';
    const stats = CONVOY_STATS[type];
    const rot = Math.atan2(fwd.dx, fwd.dz);
    const halfLength = type === 'siege' ? CONVOY_HALF_LENGTH_HEAVY : CONVOY_HALF_LENGTH_STD;
    const halfWidth = type === 'siege' ? CONVOY_HALF_WIDTH_HEAVY : CONVOY_HALF_WIDTH_STD;
    const c: ConvoyState = {
      id: `convoy-${turret.id}`,
      kind: 'convoy',
      type,
      team: turret.team,
      lane: turret.lane,
      x: cx,
      z: cz,
      rotation: rot,
      hp: stats.hp,
      maxHp: stats.hp,
      armor: stats.armor,
      mr: stats.armor,
      moveSpeed: 0,
      baseMoveSpeed: 0,
      waypointIndex: 0,
      alive: true,
      radius: 2.35,
      slowTimer: 0,
      attackCooldown: 0,
      escorts: [],
      wave: 0,
      vx: 0,
      vz: 0,
      groundSpeed: 0,
      isMoving: false,
      facing: rot,
      turnRate: 0,
      animTimeScale: 1,
      isSprinting: false,
      isCrouching: false,
      stationed: true,
      turretId: turret.id,
      alert: false,
      gunnerExtend: 0,
      gunnerYaw: rot,
      gunnerTargetId: null,
      gunnerCooldown: 0,
      gunnerRecoil: 0,
      halfLength,
      halfWidth,
    };
    world.convoys.push(c);
  }
}

/** Legacy export kept as a no-op; convoys are now permanently stationed at lane crystals. */
export function spawnConvoys(_world: World, _rt: ConvoyMonsterRuntime): void {
  // Stationed lane-crystal convoys replace base-spawning convoy marches.
}

interface ForestMobSpec {
  archetype: ForestMobArchetype;
  legacyType: MonsterType;
  hp: number; ad: number; speed: number; range: number; as: number; radius: number;
  scale: number; armor: number; mr: number; gold: number; xp: number; attackStyle: 'melee' | 'ranged';
}

/** Forest mobs are bigger, tougher and more rewarding than lane mobs (lane melee: 450 HP / 14 AD / 21g / 60xp). */
export const FOREST_MOB_SPECS: Record<ForestMobArchetype, ForestMobSpec> = {
  forest_stalker: { archetype: 'forest_stalker', legacyType: 'briar_stalker', hp: 760, ad: 42, speed: 2.8, range: 2.0, as: 1.15, radius: 1.0, scale: 1.5, armor: 20, mr: 18, gold: 80, xp: 105, attackStyle: 'melee' },
  forest_golem: { archetype: 'forest_golem', legacyType: 'timber_golem', hp: 2300, ad: 95, speed: 2.4, range: 2.8, as: 0.55, radius: 1.9, scale: 1.95, armor: 60, mr: 45, gold: 190, xp: 240, attackStyle: 'melee' },
  forest_shaman: { archetype: 'forest_shaman', legacyType: 'briar_stalker', hp: 1150, ad: 78, speed: 2.5, range: 8.5, as: 0.7, radius: 1.3, scale: 1.65, armor: 28, mr: 40, gold: 150, xp: 200, attackStyle: 'ranged' },
  apex_behemoth: { archetype: 'apex_behemoth', legacyType: 'apex_behemoth', hp: 5200, ad: 165, speed: 2.2, range: 3.8, as: 0.5, radius: 3.0, scale: 2.3, armor: 70, mr: 60, gold: 500, xp: 520, attackStyle: 'melee' },
};

function spawnMonster(world: World, denId: string, archetype: ForestMobArchetype, offset: number): ForestMonsterState {
  const den = world.map.forestDens.find((d) => d.id === denId) ?? world.map.forestDens[0];
  const s = FOREST_MOB_SPECS[archetype];
  const scale = 1 + world.time / 600;
  const m: ForestMonsterState = {
    id: world.uid('monster'), kind: 'monster', type: s.legacyType, team: 'neutral', denId: den.id,
    archetype, modelKey: archetype, scale: s.scale, homePos: { x: den.position.x, z: den.position.z },
    armor: s.armor, mr: s.mr, goldBounty: s.gold, xpBounty: s.xp, attackStyle: s.attackStyle, returning: false,
    x: den.position.x + offset, z: den.position.z + offset * 0.5, rotation: 0,
    hp: s.hp * scale, maxHp: s.hp * scale, ad: s.ad * scale, attackRange: s.range, attackSpeed: s.as, moveSpeed: s.speed,
    attackCooldown: 0, targetId: null, trail: den.trail.map((p) => ({ ...p })), trailIndex: 1,
    state: 'marching', alive: true, radius: s.radius, aggroTimer: 0, lastHitBy: null, recentDamagers: {},
    vx: 0, vz: 0, groundSpeed: 0, isMoving: false, facing: 0, turnRate: 0, animTimeScale: 1, isSprinting: false, isCrouching: false, mobType: archetype,
  };
  clampToForest(world.map, den, m);
  world.monsters.push(m);
  world.emit('monster_spawned', { sourceId: m.id, team: 'neutral', x: m.x, z: m.z, color: '#a855f7', message: `${archetype.replace('_', ' ')} emerged from ${den.name}`, data: { type: m.type, archetype, modelKey: m.modelKey, scale: m.scale, den: den.id } });
  return m;
}

export function spawnMonsterWave(world: World, rt: ConvoyMonsterRuntime): void {
  rt.monsterWave += 1;
  const dens = world.map.forestDens;
  const golemWave = rt.monsterWave % 2 === 0;
  dens.forEach((den, i) => {
    if (den.id === 'center-grove' && world.map.mode === '5v5') return; // behemoth den
    if (golemWave && i % 2 === 0) {
      spawnMonster(world, den.id, 'forest_golem', 0);
      spawnMonster(world, den.id, 'forest_shaman', 2.2);
    } else {
      const pack = world.map.mode === '2v2' ? 2 : 3;
      for (let k = 0; k < pack; k++) spawnMonster(world, den.id, 'forest_stalker', (k - 1) * 1.6);
      if (i % 2 === 1) spawnMonster(world, den.id, 'forest_shaman', 2.4);
    }
  });
}


const GUARDIAN_STATS: Record<'outer' | 'inner' | 'citadel', { hp: number; ad: number; armor: number; range: number; scale: number; gold: number; xp: number; modelKey: string }> = {
  outer: { hp: 2600, ad: 85, armor: 45, range: 7.5, scale: 1.9, gold: 160, xp: 200, modelKey: 'lane_elite' },
  inner: { hp: 3400, ad: 105, armor: 55, range: 7.5, scale: 2.1, gold: 220, xp: 270, modelKey: 'forest_golem' },
  citadel: { hp: 4400, ad: 130, armor: 65, range: 8.0, scale: 2.35, gold: 300, xp: 360, modelKey: 'forest_golem' },
};

/** Spawn 3 lane guardian bosses per lane on both Blue and Red sides. */
export function spawnLaneGuardians(world: World): void {
  for (const g of world.map.laneGuardians ?? []) {
    const tier = g.tier;
    const st = GUARDIAN_STATS[tier];
    const m: ForestMonsterState = {
      id: g.id, kind: 'monster', type: st.modelKey === 'forest_golem' ? 'timber_golem' : 'briar_stalker', team: g.team,
      denId: g.id, archetype: st.modelKey === 'forest_golem' ? 'forest_golem' : 'forest_stalker', modelKey: st.modelKey,
      scale: st.scale, homePos: { ...g.position },
      armor: st.armor, mr: st.armor, goldBounty: st.gold, xpBounty: st.xp, attackStyle: 'ranged', returning: false,
      x: g.position.x, z: g.position.z, rotation: g.team === 'blue' ? Math.PI / 4 : -Math.PI * 0.75,
      hp: st.hp, maxHp: st.hp, ad: st.ad, attackRange: st.range, attackSpeed: 0.7, moveSpeed: 0,
      attackCooldown: 0, targetId: null, trail: [], trailIndex: 0,
      state: 'fighting', alive: true, radius: 1.6 * st.scale * 0.8, aggroTimer: 0, lastHitBy: null, recentDamagers: {},
      vx: 0, vz: 0, groundSpeed: 0, isMoving: false, facing: 0, turnRate: 0, animTimeScale: 1, isSprinting: false, isCrouching: false, mobType: st.modelKey === 'forest_golem' ? 'forest_golem' : 'forest_stalker',
      isLaneGuardian: true, guardianTier: tier, guardianLane: g.lane, persistent: true,
    };
    world.monsters.push(m);
  }
}

/** Stationary lane guardian: shoots the nearest enemy champion / minion / convoy in range, then leashes home. */
function updateLaneGuardian(world: World, m: ForestMonsterState): void {
  let best: TargetEntity | null = null;
  let bd = m.attackRange + m.radius;
  for (const e of world.allTargets()) {
    if (!world.isAlive(e)) continue;
    const k = world.entityKind(e);
    if (k === 'turret' || k === 'nexus' || k === 'monster' || k === 'convoy') continue;
    const team = world.entityTeam(e);
    if (team === m.team) continue;
    if (k === 'champion' && isBushHiddenChampion(world, e)) continue;
    const d = dist(m.x, m.z, e.x, e.z);
    const score = k === 'champion' ? d - 3 : d;
    if (d <= bd && score < bd + 3 && (best === null || score < bd)) { bd = score; best = e; }
  }
  // Slow regen while not fighting.
  if (!best) {
    m.targetId = null;
    if (m.hp < m.maxHp) m.hp = Math.min(m.maxHp, m.hp + m.maxHp * 0.01 * (1 / 30));
    const home = m.homePos;
    m.rotation = m.team === 'blue' ? Math.PI / 4 : -Math.PI * 0.75;
    if (dist(m.x, m.z, home.x, home.z) > 0.5) stepToward(m, home.x, home.z, 3, 1 / 30);
    return;
  }
  m.targetId = best.id;
  m.rotation = Math.atan2(best.x - m.x, best.z - m.z);
  if (m.attackCooldown <= 0) {
    m.attackCooldown = 1 / m.attackSpeed;
    const d = dist(m.x, m.z, best.x, best.z) || 1;
    world.projectiles.push({
      id: world.uid('proj'), kind: 'projectile', ownerId: m.id, team: m.team, source: 'auto',
      x: m.x, z: m.z, vx: (best.x - m.x) / d, vz: (best.z - m.z) / d, speed: 22, radius: 0.45,
      damage: m.ad, damageType: 'magic', traveled: 0, maxDistance: 30, targetId: best.id,
      homing: true, pierce: false, hitIds: [], color: m.team === 'blue' ? '#4aa3ff' : '#ff5a5a', alive: true, originX: m.x, originZ: m.z,
    });
  }
}

function denFor(world: World, m: ForestMonsterState): ForestDen {
  const den = forestDenById(world.map, m.denId) ?? world.map.forestDens[0];
  // The jungle boss lives in the boss pit, which can sit away from its den's center (3v3).
  // Leash it around its own home so it is never dragged toward another camp.
  if (m.isJungleBoss && Math.hypot(m.homePos.x - den.position.x, m.homePos.z - den.position.z) > 1) {
    const laneDist = distanceToNearestLane(world.map, m.homePos.x, m.homePos.z);
    const leash = Math.max(4, Math.min(den.radius * 0.8, laneDist - world.map.laneCorridorHalfWidth - 1.5));
    return { ...den, position: { x: m.homePos.x, z: m.homePos.z }, leashRadius: leash, campRadius: Math.max(2.5, leash * 0.35) };
  }
  return den;
}

function beginLeash(m: ForestMonsterState): void {
  m.targetId = null;
  m.aggroTimer = 0;
  m.returning = true;
  m.state = 'marching';
}

/** Champion is a valid camp target only while inside this den's forest leash and not hidden in a bush. */
function validCampTarget(world: World, m: ForestMonsterState, den: ForestDen, t: TargetEntity | null): t is ChampionState {
  if (!t || !world.isAlive(t) || world.entityKind(t) !== 'champion') return false;
  if (isBushHiddenChampion(world, t)) return false;
  if (!isInsideForestLeash(world.map, den, t.x, t.z)) return false;
  if (dist(m.homePos.x, m.homePos.z, t.x, t.z) > den.leashRadius) return false;
  return true;
}

function acquireCampChampion(world: World, m: ForestMonsterState, den: ForestDen): ChampionState | null {
  const aggroRange = Math.min(den.leashRadius, m.archetype === 'apex_behemoth' ? 11 : 8.5);
  let best: ChampionState | null = null;
  let bd = aggroRange;
  for (const c of world.champions) {
    if (!validCampTarget(world, m, den, c)) continue;
    const d = dist(m.x, m.z, c.x, c.z);
    if (d <= bd) { bd = d; best = c; }
  }
  return best;
}

interface MonsterAbilityState {
  cd: number;
  pending?: { kind: 'pounce' | 'slam' | 'shaman_pulse'; timer: number; tx: number; tz: number; targetId: string };
}
const monsterAbilityStates = new Map<string, MonsterAbilityState>();
function getMonsterAbilityState(id: string): MonsterAbilityState {
  let s = monsterAbilityStates.get(id);
  if (!s) { s = { cd: 2.0 }; monsterAbilityStates.set(id, s); }
  return s;
}

function updateMonsters(world: World, rt: ConvoyMonsterRuntime, dt: number): void {
  void rt;
  for (const m of world.monsters) {
    if (!m.alive) continue;
    m.attackCooldown = Math.max(0, m.attackCooldown - dt);
    m.aggroTimer = Math.max(0, m.aggroTimer - dt);
    if (m.isLaneGuardian) {
      updateLaneGuardian(world, m);
      continue;
    }
    const den = denFor(world, m);

    // Hard safety: a forest mob outside its forest is forced to leash.
    if (!m.returning && (!isInsideForestLeash(world.map, den, m.x, m.z) || dist(m.x, m.z, m.homePos.x, m.homePos.z) > den.leashRadius + 0.01)) {
      beginLeash(m);
    }

    if (m.returning) {
      m.targetId = null;
      m.aggroTimer = 0;
      m.rotation = Math.atan2(m.homePos.x - m.x, m.homePos.z - m.z);
      const arrived = stepToward(m, m.homePos.x, m.homePos.z, m.moveSpeed * 1.6, dt);
      clampToForest(world.map, den, m);
      // Reset regen while leashing; full HP on arrival.
      m.hp = Math.min(m.maxHp, m.hp + m.maxHp * 0.35 * dt);
      if (arrived || dist(m.x, m.z, m.homePos.x, m.homePos.z) < 0.3) {
        m.x = m.homePos.x; m.z = m.homePos.z;
        m.returning = false;
        m.hp = m.maxHp;
        m.state = 'emerging';
        m.patrolAngle = (m.patrolAngle ?? 0) + 1.3;
      }
      continue;
    }

    // Maintain or acquire a champion target (only champions inside the forest).
    let target: ChampionState | null = null;
    if (m.targetId) {
      const t = world.findEntity(m.targetId);
      if (validCampTarget(world, m, den, t) && (m.aggroTimer > 0 || dist(m.x, m.z, t!.x, t!.z) < 12)) target = t as ChampionState;
      else if (t && world.entityKind(t) === 'champion') { beginLeash(m); continue; }
      else m.targetId = null;
    }
    if (!target) {
      target = acquireCampChampion(world, m, den);
      if (target) m.aggroTimer = 4;
    }

    if (target) {
      m.targetId = target.id;
      m.state = 'fighting';
      const reach = m.attackRange + m.radius + target.radius;
      const d = dist(m.x, m.z, target.x, target.z);
      m.rotation = Math.atan2(target.x - m.x, target.z - m.z);
      // Distinct telegraphed forest mob abilities (all strictly leashed inside forest)
      const abState = getMonsterAbilityState(m.id);
      abState.cd = Math.max(0, abState.cd - dt);
      if (abState.pending) {
        abState.pending.timer -= dt;
        if (abState.pending.timer <= 0) {
          const pend = abState.pending;
          abState.pending = undefined;
          if (pend.kind === 'pounce') {
            // Forest Stalker pounce lunge — clamped strictly inside forest leash!
            const lx = pend.tx - m.x, lz = pend.tz - m.z;
            const ld = Math.hypot(lx, lz);
            if (ld > 0.2) {
              const step = Math.min(ld, 4.2);
              const nx = m.x + (lx / ld) * step, nz = m.z + (lz / ld) * step;
              if (isInsideForestLeash(world.map, den, nx, nz)) { m.x = nx; m.z = nz; }
              clampToForest(world.map, den, m);
            }
            for (const c of world.champions) {
              if (!c.alive || dist(m.x, m.z, c.x, c.z) > 2.8) continue;
              world.dealDamage(m.id, c.id, m.ad * 1.35, 'physical', 'pounce_bite');
              world.applyStatus(c.id, 'slow', 1.1, 0.28, m.id);
            }
            world.emit('aoe_triggered', { sourceId: m.id, x: m.x, z: m.z, amount: 2.6, color: '#f97316', data: { style: 'pounce' } });
          } else if (pend.kind === 'slam') {
            // Forest Golem / Apex Behemoth telegraphed AoE ground slam + slow + knockback
            const r = m.archetype === 'apex_behemoth' ? 5.2 : 4.2;
            for (const c of world.champions) {
              if (!c.alive) continue;
              const cd = dist(pend.tx, pend.tz, c.x, c.z);
              if (cd > r) continue;
              world.dealDamage(m.id, c.id, m.ad * 1.45, 'physical', 'ground_slam');
              world.applyStatus(c.id, 'slow', 1.5, 0.38, m.id);
              if (cd > 0.1) {
                const kx = (c.x - pend.tx) / cd, kz = (c.z - pend.tz) / cd;
                c.x += kx * 2.0; c.z += kz * 2.0;
              }
            }
            world.emit('aoe_triggered', { sourceId: m.id, x: pend.tx, z: pend.tz, amount: r, color: '#a855f7', data: { slam: true, style: 'slam' } });
          } else if (pend.kind === 'shaman_pulse') {
            // Forest Shaman heal/root nature pulse
            const r = 4.0;
            for (const ally of world.monsters) {
              if (!ally.alive || ally.isLaneGuardian || dist(m.x, m.z, ally.x, ally.z) > 6.5) continue;
              ally.hp = Math.min(ally.maxHp, ally.hp + ally.maxHp * 0.08);
            }
            for (const c of world.champions) {
              if (!c.alive || dist(pend.tx, pend.tz, c.x, c.z) > r) continue;
              world.dealDamage(m.id, c.id, m.ad * 0.85, 'magic', 'briar_root');
              world.applyStatus(c.id, 'slow', 1.6, 0.5, m.id);
            }
            world.emit('aoe_triggered', { sourceId: m.id, x: pend.tx, z: pend.tz, amount: r, color: '#34d399', data: { style: 'shaman_pulse' } });
          }
        }
        continue;
      }

      // Trigger telegraphed special ability when off cooldown
      if (abState.cd <= 0) {
        if (m.archetype === 'forest_stalker' && d >= 2.2 && d <= 7.0) {
          abState.cd = 4.8;
          abState.pending = { kind: 'pounce', timer: 0.4, tx: target.x, tz: target.z, targetId: target.id };
          world.emit('aoe_triggered', { sourceId: m.id, x: target.x, z: target.z, amount: 2.6, color: '#fb923c', data: { telegraph: true, style: 'pounce', duration: 0.4 } });
          continue;
        } else if ((m.archetype === 'forest_golem' || m.archetype === 'apex_behemoth') && d <= reach + 1.5) {
          abState.cd = 5.6;
          const r = m.archetype === 'apex_behemoth' ? 5.2 : 4.2;
          abState.pending = { kind: 'slam', timer: 0.65, tx: target.x, tz: target.z, targetId: target.id };
          world.emit('aoe_triggered', { sourceId: m.id, x: target.x, z: target.z, amount: r, color: '#c084fc', data: { telegraph: true, style: 'slam', duration: 0.65 } });
          continue;
        } else if (m.archetype === 'forest_shaman' && d <= reach + 1.0) {
          abState.cd = 5.2;
          abState.pending = { kind: 'shaman_pulse', timer: 0.55, tx: target.x, tz: target.z, targetId: target.id };
          world.emit('aoe_triggered', { sourceId: m.id, x: target.x, z: target.z, amount: 4.0, color: '#34d399', data: { telegraph: true, style: 'shaman_pulse', duration: 0.55 } });
          continue;
        }
      }

      if (d <= reach) {
        if (m.attackCooldown <= 0) {
          m.attackCooldown = 1 / m.attackSpeed;
          if (m.archetype === 'forest_shaman') {
            // 3-bolt nature/arcane fan volley
            const baseAng = Math.atan2(target.x - m.x, target.z - m.z);
            for (const spread of [-0.18, 0, 0.18]) {
              const ang = baseAng + spread;
              world.projectiles.push({
                id: world.uid('proj'), kind: 'projectile', ownerId: m.id, team: 'neutral', source: 'auto',
                x: m.x, z: m.z, vx: Math.sin(ang), vz: Math.cos(ang), speed: 19, radius: 0.42,
                damage: m.ad * (spread === 0 ? 0.65 : 0.45), damageType: 'magic', traveled: 0, maxDistance: 24,
                targetId: spread === 0 ? target.id : null,
                homing: spread === 0, pierce: false, hitIds: [], color: '#34d399', alive: true, originX: m.x, originZ: m.z,
              });
            }
          } else if (m.type === 'timber_golem' || m.type === 'apex_behemoth') {
            for (const c of world.champions) {
              if (!c.alive || dist(target.x, target.z, c.x, c.z) > 3.6) continue;
              world.dealDamage(m.id, c.id, m.ad, 'physical', 'slam');
            }
            world.emit('aoe_triggered', { sourceId: m.id, x: target.x, z: target.z, amount: 3.4, color: '#a855f7', data: { slam: true } });
          } else {
            // Forest stalker rapid rending bite
            world.dealDamage(m.id, target.id, m.ad, 'physical', 'claw');
          }
        }
      } else {
        // Chase only up to the forest boundary.
        const px = m.x, pz = m.z;
        stepToward(m, target.x, target.z, m.moveSpeed, dt);
        if (!isInsideForestLeash(world.map, den, m.x, m.z)) {
          m.x = px; m.z = pz;
        }
        clampToForest(world.map, den, m);
      }
      continue;
    }

    // Idle patrol within the tight camp radius around homePos.
    m.targetId = null;
    m.state = 'emerging';
    m.patrolTimer = (m.patrolTimer ?? 0) - dt;
    if (m.patrolTimer <= 0 || !m.patrolTarget) {
      m.patrolTimer = 2.5 + ((m.id.charCodeAt(m.id.length - 1) % 5) * 0.4);
      m.patrolAngle = (m.patrolAngle ?? 0) + 2.1;
      const r = den.campRadius * 0.8;
      m.patrolTarget = { x: m.homePos.x + Math.cos(m.patrolAngle) * r, z: m.homePos.z + Math.sin(m.patrolAngle) * r };
      clampToForest(world.map, den, m.patrolTarget);
    }
    if (dist(m.x, m.z, m.patrolTarget.x, m.patrolTarget.z) > 0.25) {
      m.rotation = Math.atan2(m.patrolTarget.x - m.x, m.patrolTarget.z - m.z);
      stepToward(m, m.patrolTarget.x, m.patrolTarget.z, m.moveSpeed * 0.45, dt);
    }
    clampToForest(world.map, den, m);
    if (m.hp < m.maxHp) m.hp = Math.min(m.maxHp, m.hp + m.maxHp * 0.05 * dt);
  }
  world.monsters = world.monsters.filter((m) => m.alive && (m.persistent || m.isLaneGuardian || world.time - ((m as unknown as { bornAt?: number }).bornAt ?? world.time) < 240));
  for (const m of world.monsters) { const mm = m as unknown as { bornAt?: number }; if (mm.bornAt === undefined) mm.bornAt = world.time; }
}

// @ts-ignore legacy helper kept for reference
function deliverConvoy(world: World, c: ConvoyState): void {
  c.alive = false;
  world.convoysDelivered[c.team] += 1;
  world.grantTeamGold(c.team, 250);
  for (const ch of world.champions) {
    if (ch.team !== c.team) continue;
    world.applyStatus(ch.id, 'convoy_buff', 15, 0.2, c.id);
    if (dist(ch.x, ch.z, c.x, c.z) < 25 || c.escorts.includes(ch.id)) ch.convoysEscorted += 1;
  }
  const enemy = otherTeam(c.team);
  if (c.type === 'tanker') {
    // Detonate on the nearest enemy turret on this lane (or the nexus if vulnerable).
    let best: TargetEntity | null = null;
    let bd = Infinity;
    for (const t of world.turrets) {
      if (!t.alive || t.team !== enemy) continue;
      const d = dist(c.x, c.z, t.x, t.z);
      if (d < bd) { bd = d; best = t; }
    }
    if (best) {
      world.dealDamage(c.id, best.id, 800, 'true', 'tanker');
      (best as { disabledFor: number }).disabledFor = 5;
    }
  } else if (c.type === 'siege') {
    for (const ch of world.champions) if (ch.team === c.team) world.applyStatus(ch.id, 'damage_buff', 30, 0.15, c.id);
  } else {
    // Supply truck: turret EMP on the nearest enemy turret.
    let best: TargetEntity | null = null;
    let bd = Infinity;
    for (const t of world.turrets) {
      if (!t.alive || t.team !== enemy) continue;
      const d = dist(c.x, c.z, t.x, t.z);
      if (d < bd) { bd = d; best = t; }
    }
    if (best) (best as { disabledFor: number }).disabledFor = 3;
  }
  // Delivery pressures the enemy nexus.
  const nexus = world.nexuses.find((n) => n.team === enemy)!;
  if (nexus.vulnerable) world.dealDamage(c.id, nexus.id, 250, 'true', 'convoy_delivery');
  world.emit('convoy_delivered', { sourceId: c.id, team: c.team, x: c.x, z: c.z, color: '#f59e0b', message: `${c.team === 'blue' ? 'Blue' : 'Red'} convoy delivered! +250 team gold & Siege Buff`, data: { type: c.type } });
  world.emit('buff_applied', { team: c.team, message: 'Convoy Buff: +20% Move/Attack Speed (15s)', data: { buff: 'convoy_buff' } });
}

function updateConvoys(world: World, dt: number): void {
  for (const c of world.convoys) {
    if (!c.alive) continue;
    c.slowTimer = Math.max(0, c.slowTimer - dt);
    c.attackCooldown = Math.max(0, c.attackCooldown - dt);
    c.gunnerCooldown = Math.max(0, c.gunnerCooldown - dt);
    c.gunnerRecoil = Math.max(0, c.gunnerRecoil - dt * 4.5);

    // Find nearest enemy champion or enemy lane mob inside close self-defense range.
    // Forest mobs NEVER attack convoys and stationed convoys NEVER target forest mobs.
    let target: TargetEntity | null = null;
    let bestChampDist = CONVOY_DEFENSE_RADIUS;
    for (const ch of world.champions) {
      if (!ch.alive || ch.team === c.team) continue;
      if (isBushHiddenChampion(world, ch)) continue;
      const d = dist(c.x, c.z, ch.x, ch.z);
      if (d <= bestChampDist) { bestChampDist = d; target = ch; }
    }
    if (!target) {
      let bestMinionDist = CONVOY_DEFENSE_RADIUS;
      for (const m of world.minions) {
        if (!m.alive || m.team === c.team) continue;
        const d = dist(c.x, c.z, m.x, m.z);
        if (d <= bestMinionDist) { bestMinionDist = d; target = m; }
      }
    }

    if (target) {
      c.alert = true;
      c.gunnerTargetId = target.id;
      // Smoothly pop roof gunman out of hatch (0 -> 1 in ~0.36s)
      c.gunnerExtend = Math.min(1, c.gunnerExtend + dt * 2.8);
      // Smoothly rotate roof gunman toward target
      const desiredYaw = Math.atan2(target.x - c.x, target.z - c.z);
      const yawDiff = Math.atan2(Math.sin(desiredYaw - c.gunnerYaw), Math.cos(desiredYaw - c.gunnerYaw));
      c.gunnerYaw += yawDiff * Math.min(1, dt * 10);

      // Fire slow, powerful homing attack once gunman is raised and off cooldown
      if (c.gunnerExtend >= 0.85 && c.gunnerCooldown <= 0) {
        c.gunnerCooldown = CONVOY_GUNNER_COOLDOWN;
        c.gunnerRecoil = 1.0;
        const d = dist(c.x, c.z, target.x, target.z) || 1;
        const dmg = Math.round(CONVOY_HOMING_DAMAGE + Math.min(55, world.time * 0.14));
        const col = c.team === 'blue' ? '#38bdf8' : '#fb7185';
        world.projectiles.push({
          id: world.uid('proj'),
          kind: 'projectile',
          ownerId: c.id,
          team: c.team,
          source: 'convoy',
          x: c.x + Math.sin(c.gunnerYaw) * 0.9,
          z: c.z + Math.cos(c.gunnerYaw) * 0.9,
          vx: (target.x - c.x) / d,
          vz: (target.z - c.z) / d,
          speed: CONVOY_HOMING_SPEED,
          radius: 0.55,
          damage: dmg,
          damageType: 'physical',
          traveled: 0,
          maxDistance: 28,
          targetId: target.id,
          homing: true,
          pierce: false,
          hitIds: [],
          color: col,
          alive: true,
          originX: c.x,
          originZ: c.z,
        });
        world.emit('auto_attack', {
          sourceId: c.id,
          targetId: target.id,
          team: c.team,
          x: c.x,
          z: c.z,
          color: col,
          data: { convoyGunner: true },
        });
      }
    } else {
      // Idle: no enemy within close range -> smoothly duck gunman back down and close hatch
      c.alert = false;
      c.gunnerTargetId = null;
      c.gunnerExtend = Math.max(0, c.gunnerExtend - dt * 2.2);
      const restDiff = Math.atan2(Math.sin(c.rotation - c.gunnerYaw), Math.cos(c.rotation - c.gunnerYaw));
      c.gunnerYaw += restDiff * Math.min(1, dt * 4);
    }
  }
  world.convoys = world.convoys.filter((c) => c.alive);
}

function updateSalvage(world: World, dt: number): void {
  for (const s of world.salvage) {
    s.remaining -= dt;
    for (const ch of world.champions) {
      if (!ch.alive || s.remaining <= 0) continue;
      if (dist(ch.x, ch.z, s.x, s.z) < 2.5) {
        world.grantGold(ch.id, s.gold);
        s.remaining = 0;
        world.emit('salvage_picked', { sourceId: ch.id, team: ch.team, x: s.x, z: s.z, amount: s.gold });
        break;
      }
    }
  }
  world.salvage = world.salvage.filter((s) => s.remaining > 0);
}

/** Called by the world when a convoy dies (destroyed by monsters/champions). */
export function onConvoyDestroyed(world: World, c: ConvoyState, killerId: string | null): void {
  world.convoysDestroyed[c.team] += 1;
  const killer = killerId ? world.champions.find((ch) => ch.id === killerId) : undefined;
  if (killer && killer.team !== c.team) {
    world.grantGold(killer.id, 300);
    world.grantXp(killer.id, 200);
    world.grantTeamGold(killer.team, 100);
  }
  world.salvage.push({ id: world.uid('salvage'), x: c.x, z: c.z, gold: 120, remaining: 30 });
  world.emit('convoy_destroyed', { sourceId: killerId ?? undefined, targetId: c.id, team: c.team, x: c.x, z: c.z, color: '#f59e0b', message: `${c.team === 'blue' ? 'Blue' : 'Red'} convoy destroyed!`, data: { type: c.type, killerKind: killerId ? 'champion' : 'monster' } });
  world.emit('salvage_dropped', { x: c.x, z: c.z, amount: 120 });
}

/** Called by the world when a forest monster dies. */
export function onMonsterSlain(world: World, m: ForestMonsterState, killerId: string | null): void {
  const s = { gold: m.goldBounty ?? 60, xp: m.xpBounty ?? 80 };
  const killer = killerId ? world.champions.find((ch) => ch.id === killerId) : undefined;
  if (killer) {
    world.grantGold(killer.id, s.gold);
    world.grantXp(killer.id, s.xp);
    killer.monstersSlain += 1;
    world.applyStatus(killer.id, 'monster_buff', m.type === 'apex_behemoth' ? 45 : 30, m.type === 'apex_behemoth' ? 0.25 : 0.15, m.id);
    for (const [cid, t] of Object.entries(m.recentDamagers)) {
      if (cid !== killer.id && world.time - t < 10) {
        const a = world.champions.find((ch) => ch.id === cid);
        if (a && a.team === killer.team) { world.grantGold(cid, Math.round(s.gold * 0.5)); world.applyStatus(cid, 'monster_buff', 20, 0.15, m.id); }
      }
    }
    if (m.archetype === 'apex_behemoth' || m.type === 'apex_behemoth') {
      world.grantTeamGold(killer.team, 150);
      world.emit('buff_applied', { team: killer.team, message: 'Apex Behemoth slain: +25% damage buff (45s) & bonus convoy', data: { buff: 'monster_buff' } });
    }
  }
  world.monstersSlain[killer?.team ?? 'blue'] += killer ? 1 : 0;
  world.emit('monster_slain', { sourceId: killerId ?? undefined, targetId: m.id, team: killer?.team, x: m.x, z: m.z, color: '#a855f7', amount: s.gold, data: { type: m.type } });
}

export function updateConvoyMonsterSystem(world: World, rt: ConvoyMonsterRuntime, dt: number): void {
  // Convoys are permanently stationed at lane crystals (no base-spawning convoy marches).
  if (rt.pendingMonsterSpawnAt === null && world.time >= rt.nextMonsterWarnAt - MONSTER_WARNING_LEAD) {
    rt.pendingMonsterSpawnAt = rt.nextMonsterWarnAt;
    world.emit('monster_warning', { team: 'neutral', message: 'Forest monsters are stirring in the woods...', color: '#a855f7' });
  }
  if (rt.pendingMonsterSpawnAt !== null && world.time >= rt.pendingMonsterSpawnAt) {
    spawnMonsterWave(world, rt);
    rt.pendingMonsterSpawnAt = null;
    rt.nextMonsterWarnAt += CONVOY_INTERVAL;
  }
  if (!rt.behemothWarned && world.time >= rt.nextBehemothAt - 15 && world.time < rt.nextBehemothAt) {
    rt.behemothWarned = true;
    world.emit('monster_warning', { team: 'neutral', message: 'The Jungle Boss awakens in the boss pit in 15s!', color: '#c084fc', data: { boss: true } });
  }
  if (world.time >= rt.nextBehemothAt) {
    const alive = world.monsters.some((m) => m.alive && m.isJungleBoss);
    if (!alive) {
      const pit = world.map.bossPit;
      const boss = spawnMonster(world, world.map.forestDens[0].id, 'apex_behemoth', 0);
      boss.x = pit.x; boss.z = pit.z;
      boss.homePos = { x: pit.x, z: pit.z };
      boss.trail = [{ x: pit.x, z: pit.z }];
      boss.trailIndex = 1;
      boss.isJungleBoss = true;
      boss.persistent = true;
      boss.scale = Math.max(boss.scale, 2.8);
      world.emit('monster_spawned', { sourceId: boss.id, team: 'neutral', x: pit.x, z: pit.z, color: '#c084fc', message: 'JUNGLE BOSS: the Apex Behemoth has spawned in the boss pit! Slay it for gold, XP and a team buff.', data: { boss: true, archetype: 'apex_behemoth' } });
    }
    rt.nextBehemothAt += BEHEMOTH_INTERVAL;
    rt.behemothWarned = false;
  }
  updateMonsters(world, rt, dt);
  updateConvoys(world, dt);
  updateSalvage(world, dt);
}
