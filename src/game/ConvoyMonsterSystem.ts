/**
 * Signature mechanic: Armored Transport Trucks / Supply Convoys roll down the middle
 * highway while Forest Monsters emerge from the jungle dens, march to the middle lane
 * and hunt & wreck the trucks. Players can escort/defend, slay monsters, or destroy enemy trucks.
 */
import type { ConvoyState, ConvoyType, ForestMonsterState, MonsterType, TeamId, Vec2 } from './types';
import { dist, otherTeam } from './types';
import type { TargetEntity, World } from './World';
import { CONVOY_STATS, pointAlongPath } from './MapConfig';
import { stepToward } from './ChampionController';

export const FIRST_CONVOY_AT = 30;
export const CONVOY_INTERVAL = 60;
export const MONSTER_WARNING_LEAD = 5;
export const BEHEMOTH_INTERVAL = 180;

export interface ConvoyMonsterRuntime {
  nextConvoyAt: number;
  convoyWave: number;
  nextMonsterWarnAt: number;
  pendingMonsterSpawnAt: number | null;
  monsterWave: number;
  nextBehemothAt: number;
  huntingAnnounced: Set<string>;
}

export function createConvoyMonsterRuntime(): ConvoyMonsterRuntime {
  return {
    nextConvoyAt: FIRST_CONVOY_AT, convoyWave: 0,
    nextMonsterWarnAt: FIRST_CONVOY_AT + 3, pendingMonsterSpawnAt: null, monsterWave: 0,
    nextBehemothAt: BEHEMOTH_INTERVAL, huntingAnnounced: new Set(),
  };
}

function routeFor(world: World, lane: string, team: TeamId): Vec2[] {
  const r = world.map.convoyRoutes.find((x) => x.lane === lane) ?? world.map.convoyRoutes[0];
  return team === 'blue' ? r.waypoints : [...r.waypoints].reverse();
}

export function spawnConvoys(world: World, rt: ConvoyMonsterRuntime): void {
  rt.convoyWave += 1;
  const wave = rt.convoyWave;
  const type: ConvoyType = wave % 3 === 0 ? 'siege' : wave % 3 === 2 ? 'tanker' : 'supply';
  const routes = world.map.convoyRoutes;
  // 5v5 alternates Upper-Mid / Lower-Mid highways.
  const route = routes[(wave - 1) % routes.length];
  for (const team of ['blue', 'red'] as TeamId[]) {
    const path = routeFor(world, route.lane, team);
    const stats = CONVOY_STATS[type];
    const c: ConvoyState = {
      id: world.uid('convoy'), kind: 'convoy', type, team, lane: route.lane,
      x: path[0].x, z: path[0].z, rotation: 0,
      hp: stats.hp, maxHp: stats.hp, moveSpeed: stats.speed, baseMoveSpeed: stats.speed,
      waypointIndex: 1, alive: true, radius: 2.2, slowTimer: 0, attackCooldown: 0, escorts: [], wave,
    };
    world.convoys.push(c);
    world.emit('convoy_spawned', {
      sourceId: c.id, team, x: c.x, z: c.z, color: '#f59e0b',
      message: `${team === 'blue' ? 'Blue' : 'Red'} ${stats.name} deployed on ${route.lane}`,
      data: { type, lane: route.lane, wave },
    });
  }
}

const MONSTER_STATS: Record<MonsterType, { hp: number; ad: number; speed: number; range: number; as: number; radius: number; gold: number; xp: number }> = {
  briar_stalker: { hp: 420, ad: 22, speed: 4.4, range: 2.0, as: 0.9, radius: 0.8, gold: 45, xp: 60 },
  timber_golem: { hp: 1350, ad: 60, speed: 3.0, range: 2.8, as: 0.55, radius: 1.5, gold: 120, xp: 150 },
  apex_behemoth: { hp: 3200, ad: 120, speed: 3.2, range: 3.5, as: 0.5, radius: 2.4, gold: 400, xp: 350 },
};

function spawnMonster(world: World, denId: string, type: MonsterType, offset: number): ForestMonsterState {
  const den = world.map.forestDens.find((d) => d.id === denId) ?? world.map.forestDens[0];
  const s = MONSTER_STATS[type];
  const scale = 1 + world.time / 600;
  const m: ForestMonsterState = {
    id: world.uid('monster'), kind: 'monster', type, team: 'neutral', denId: den.id,
    x: den.position.x + offset, z: den.position.z + offset * 0.5, rotation: 0,
    hp: s.hp * scale, maxHp: s.hp * scale, ad: s.ad * scale, attackRange: s.range, attackSpeed: s.as, moveSpeed: s.speed,
    attackCooldown: 0, targetId: null, trail: den.trail.map((p) => ({ ...p })), trailIndex: 1,
    state: 'marching', alive: true, radius: s.radius, aggroTimer: 0, lastHitBy: null, recentDamagers: {},
  };
  world.monsters.push(m);
  world.emit('monster_spawned', { sourceId: m.id, team: 'neutral', x: m.x, z: m.z, color: '#a855f7', message: `${type.replace('_', ' ')} emerged from ${den.name}`, data: { type, den: den.id } });
  return m;
}

export function spawnMonsterWave(world: World, rt: ConvoyMonsterRuntime): void {
  rt.monsterWave += 1;
  const dens = world.map.forestDens;
  const golemWave = rt.monsterWave % 2 === 0;
  dens.forEach((den, i) => {
    if (den.id === 'center-grove' && world.map.mode === '5v5') return; // behemoth den
    if (golemWave && i % 2 === 0) spawnMonster(world, den.id, 'timber_golem', 0);
    else {
        const pack = world.map.mode === '2v2' ? 2 : 3;
        for (let k = 0; k < pack; k++) spawnMonster(world, den.id, 'briar_stalker', (k - 1) * 1.6);
      }
  });
}

function nearestConvoy(world: World, m: ForestMonsterState): ConvoyState | null {
  let best: ConvoyState | null = null;
  let bd = Infinity;
  for (const c of world.convoys) {
    if (!c.alive) continue;
    const d = dist(m.x, m.z, c.x, c.z);
    if (d < bd) { bd = d; best = c; }
  }
  return best;
}

function updateMonsters(world: World, rt: ConvoyMonsterRuntime, dt: number): void {
  for (const m of world.monsters) {
    if (!m.alive) continue;
    m.attackCooldown = Math.max(0, m.attackCooldown - dt);
    m.aggroTimer = Math.max(0, m.aggroTimer - dt);

    // Priority #2: champions attacking it (within leash) — only while aggro lasts.
    let target: TargetEntity | null = null;
    if (m.aggroTimer > 0 && m.targetId) {
      const t = world.findEntity(m.targetId);
      if (t && world.isAlive(t) && world.entityKind(t) === 'champion' && dist(m.x, m.z, t.x, t.z) < 14) target = t;
    }
    // Priority #1: nearest transport truck.
    if (!target) {
      const c = nearestConvoy(world, m);
      if (c) {
        target = c;
        if (m.state !== 'hunting' && !rt.huntingAnnounced.has(m.id)) {
          rt.huntingAnnounced.add(m.id);
          world.emit('monster_hunting_convoy', { sourceId: m.id, targetId: c.id, team: c.team, x: c.x, z: c.z, message: `Forest monsters are hunting the ${c.team} convoy!`, data: { monsterType: m.type } });
        }
        m.state = 'hunting';
      }
    } else {
      m.state = 'fighting';
    }
    // Priority #3: lane minions near the highway.
    if (!target && m.trailIndex >= m.trail.length) {
      let bd = 12;
      for (const mn of world.minions) {
        if (!mn.alive) continue;
        const d = dist(m.x, m.z, mn.x, mn.z);
        if (d < bd) { bd = d; target = mn; }
      }
    }

    if (target) {
      m.targetId = target.id;
      const reach = m.attackRange + m.radius + ((target as { radius?: number }).radius ?? 0.6);
      const d = dist(m.x, m.z, target.x, target.z);
      m.rotation = Math.atan2(target.x - m.x, target.z - m.z);
      if (d <= reach) {
        if (m.attackCooldown <= 0) {
          m.attackCooldown = 1 / m.attackSpeed;
          const isConvoy = world.entityKind(target) === 'convoy';
          if (m.type === 'timber_golem' || m.type === 'apex_behemoth') {
            // Ground slam AoE
            for (const e of world.allTargets()) {
              if (!world.isAlive(e) || world.entityKind(e) === 'monster') continue;
              if (dist(target.x, target.z, e.x, e.z) > 4) continue;
              const k = world.entityKind(e);
              world.dealDamage(m.id, e.id, m.ad * (k === 'convoy' ? 2.0 : 1), 'physical', 'slam');
              if (k === 'champion') {
                const ch = e as { x: number; z: number };
                const dd = dist(m.x, m.z, ch.x, ch.z) || 1;
                ch.x += ((ch.x - m.x) / dd) * 1.5; ch.z += ((ch.z - m.z) / dd) * 1.5;
              }
            }
            world.emit('aoe_triggered', { sourceId: m.id, x: target.x, z: target.z, amount: 4, color: '#a855f7', data: { slam: true } });
          } else {
            world.dealDamage(m.id, target.id, m.ad * (isConvoy ? 2.0 : 1), 'physical', 'claw');
            if (isConvoy) {
              const cv = target as ConvoyState;
              cv.slowTimer = 1.5; // shreds tires: 35% slow
            }
          }
        }
      } else {
        stepToward(m, target.x, target.z, m.moveSpeed, dt);
      }
      continue;
    }

    // March along the dirt trail to the middle highway, then patrol it.
    m.targetId = null;
    if (m.trailIndex < m.trail.length) {
      m.state = 'marching';
      const wp = m.trail[m.trailIndex];
      m.rotation = Math.atan2(wp.x - m.x, wp.z - m.z);
      if (stepToward(m, wp.x, wp.z, m.moveSpeed, dt)) m.trailIndex += 1;
    } else {
      // Patrol toward the highway center
      const lane = world.map.lanes.find((l) => l.isHighway)!;
      const mid = pointAlongPath(lane.waypoints, 0.5);
      if (dist(m.x, m.z, mid.x, mid.z) > 3) stepToward(m, mid.x, mid.z, m.moveSpeed * 0.6, dt);
    }
  }
  world.monsters = world.monsters.filter((m) => m.alive && world.time - ((m as unknown as { bornAt?: number }).bornAt ?? world.time) < 75);
  for (const m of world.monsters) { const mm = m as unknown as { bornAt?: number }; if (mm.bornAt === undefined) mm.bornAt = world.time; }
}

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
    c.moveSpeed = c.slowTimer > 0 ? c.baseMoveSpeed * 0.65 : c.baseMoveSpeed;
    // Track escorts
    for (const ch of world.champions) if (ch.alive && ch.team === c.team && dist(ch.x, ch.z, c.x, c.z) < 12 && !c.escorts.includes(ch.id)) c.escorts.push(ch.id);

    // Siege convoy fires suppressing bolts at enemy minions/monsters.
    if (c.type === 'siege' && c.attackCooldown <= 0) {
      let best: TargetEntity | null = null;
      let bd = 9;
      for (const e of [...world.minions, ...world.monsters] as TargetEntity[]) {
        if (!world.isAlive(e) || world.entityTeam(e) === c.team) continue;
        const d = dist(c.x, c.z, e.x, e.z);
        if (d < bd) { bd = d; best = e; }
      }
      if (best) {
        c.attackCooldown = 1.2;
        world.dealDamage(c.id, best.id, 45, 'physical', 'convoy_bolt');
      }
    }

    const path = routeFor(world, c.lane, c.team);
    if (c.waypointIndex < path.length) {
      const wp = path[c.waypointIndex];
      c.rotation = Math.atan2(wp.x - c.x, wp.z - c.z);
      if (stepToward(c, wp.x, wp.z, c.moveSpeed, dt)) c.waypointIndex += 1;
    }
    // Delivery at the enemy front line (just before the enemy outer turret), per design.
    if (c.alive && c.waypointIndex >= path.length - 1) {
      const end = path[path.length - 1];
      const prev = path[path.length - 2];
      const segLen = dist(prev.x, prev.z, end.x, end.z) || 1;
      void segLen;
      const enemyOuter = world.map.turrets.find((t) => t.team !== c.team && t.lane === c.lane && t.tier === 'outer');
      const frontLine = enemyOuter ? dist(enemyOuter.position.x, enemyOuter.position.z, end.x, end.z) + 4 : 20;
      if (dist(c.x, c.z, end.x, end.z) <= frontLine || c.waypointIndex >= path.length) deliverConvoy(world, c);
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
  const s = MONSTER_STATS[m.type];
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
    if (m.type === 'apex_behemoth') {
      world.grantTeamGold(killer.team, 150);
      world.emit('buff_applied', { team: killer.team, message: 'Apex Behemoth slain: +25% damage buff (45s) & bonus convoy', data: { buff: 'monster_buff' } });
    }
  }
  world.monstersSlain[killer?.team ?? 'blue'] += killer ? 1 : 0;
  world.emit('monster_slain', { sourceId: killerId ?? undefined, targetId: m.id, team: killer?.team, x: m.x, z: m.z, color: '#a855f7', amount: s.gold, data: { type: m.type } });
}

export function updateConvoyMonsterSystem(world: World, rt: ConvoyMonsterRuntime, dt: number): void {
  if (world.time >= rt.nextConvoyAt) {
    spawnConvoys(world, rt);
    rt.nextConvoyAt += CONVOY_INTERVAL;
  }
  if (rt.pendingMonsterSpawnAt === null && world.time >= rt.nextMonsterWarnAt - MONSTER_WARNING_LEAD) {
    rt.pendingMonsterSpawnAt = rt.nextMonsterWarnAt;
    world.emit('monster_warning', { team: 'neutral', message: 'Forest monsters are stirring in the woods...', color: '#a855f7' });
  }
  if (rt.pendingMonsterSpawnAt !== null && world.time >= rt.pendingMonsterSpawnAt) {
    spawnMonsterWave(world, rt);
    rt.pendingMonsterSpawnAt = null;
    rt.nextMonsterWarnAt += CONVOY_INTERVAL;
  }
  if (world.time >= rt.nextBehemothAt) {
    const den = world.map.forestDens.find((d) => d.id === 'center-grove') ?? world.map.forestDens[0];
    spawnMonster(world, den.id, 'apex_behemoth', 0);
    rt.nextBehemothAt += BEHEMOTH_INTERVAL;
  }
  updateMonsters(world, rt, dt);
  updateConvoys(world, dt);
  updateSalvage(world, dt);
}
