/**
 * Bot AI for all AI teammates & enemy bots across 2v2 / 3v3 / 5v5.
 */
import type { AbilitySlot, ChampionState, LaneId, TeamId } from './types';
import { dist } from './types';
import type { TargetEntity, World } from './World';
import { fountainOf } from './MapConfig';
import { buyUpgrade, hasEffect, isStunned, issueAttack, issueAttackMove, issueMove } from './ChampionController';
import { castAbility, getAbilityDef } from './AbilitySystem';

export type BotMode = 'lane' | 'retreat' | 'objective' | 'siege' | 'return';

export interface BotBrain {
  id: string;
  lane: LaneId;
  mode: BotMode;
  thinkTimer: number;
  castTimer: number;
  objectiveId: string | null;
}

export function assignLanes(mode: string, teamSize: number, lanes: LaneId[]): LaneId[] {
  // Distribute bots across lanes. Player takes a slot too, but assignment is by index.
  const out: LaneId[] = [];
  if (lanes.length === 4) {
    const pattern: LaneId[] = ['top', 'upper-mid', 'lower-mid', 'bot', 'lower-mid'];
    for (let i = 0; i < teamSize; i++) out.push(pattern[i % pattern.length]);
  } else {
    const pattern: LaneId[] = teamSize === 2 ? ['mid', 'bot'] : ['top', 'mid', 'bot'];
    for (let i = 0; i < teamSize; i++) out.push(pattern[i % pattern.length]);
  }
  void mode;
  return out;
}

export function createBrains(world: World): BotBrain[] {
  const brains: BotBrain[] = [];
  for (const team of ['blue', 'red'] as TeamId[]) {
    const members = world.champions.filter((c) => c.team === team);
    members.forEach((c) => {
      if (!c.isBot) return;
      brains.push({ id: c.id, lane: c.lane, mode: 'lane', thinkTimer: Math.random() * 0.3, castTimer: 0.5, objectiveId: null });
    });
  }
  return brains;
}

function lanePoint(world: World, lane: LaneId, team: TeamId, t: number) {
  const l = world.map.lanes.find((x) => x.id === lane) ?? world.map.lanes[0];
  const path = team === 'blue' ? l.waypoints : [...l.waypoints].reverse();
  // interpolate
  const total = path.length - 1;
  const f = Math.max(0, Math.min(1, t)) * total;
  const i = Math.min(total - 1, Math.floor(f));
  const k = f - i;
  return { x: path[i].x + (path[i + 1].x - path[i].x) * k, z: path[i].z + (path[i + 1].z - path[i].z) * k };
}

function frontlineProgress(world: World, c: ChampionState, lane: LaneId): number {
  // Find furthest friendly minion along lane, else default mid.
  let best: { x: number; z: number } | null = null;
  let bestD = -1;
  const base = teamBase(world, c.team);
  for (const m of world.minions) {
    if (!m.alive || m.team !== c.team || m.lane !== lane) continue;
    const d = dist(m.x, m.z, base.x, base.z);
    if (d > bestD) { bestD = d; best = m; }
  }
  if (best) return bestD;
  return -1;
}

function teamBase(world: World, team: TeamId) {
  return team === 'blue' ? world.map.blueNexus : world.map.redNexus;
}

function enemyTurretNear(world: World, c: ChampionState, x: number, z: number, r: number) {
  return world.turrets.find((t) => t.alive && t.team !== c.team && dist(t.x, t.z, x, z) < r + t.range) ?? null;
}

function friendlyMinionsNear(world: World, team: TeamId, x: number, z: number, r: number): number {
  return world.minions.filter((m) => m.alive && m.team === team && dist(m.x, m.z, x, z) < r).length;
}

function estimateDamage(c: ChampionState): number {
  return c.ad * 1.1;
}

function tryCast(world: World, c: ChampionState, target: TargetEntity | null): void {
  if (isStunned(c)) return;
  const slots: AbilitySlot[] = c.level >= 6 ? ['R', 'Q', 'W', 'E'] : ['Q', 'W', 'E'];
  for (const slot of slots) {
    if (c.cooldowns[slot] > 0) continue;
    const a = getAbilityDef(c.championId, slot);
    if (c.mana < a.manaCost) continue;
    if (slot === 'R' && (!target || world.entityKind(target) !== 'champion') && Math.random() < 0.7) continue;
    // Supportive self/ally abilities
    if (a.allyTarget && (a.heal || a.shield)) {
      const hurt = world.champions.filter((o) => o.alive && o.team === c.team && dist(o.x, o.z, c.x, c.z) < a.range + 2).sort((p, q) => p.hp / p.maxHp - q.hp / q.maxHp)[0];
      if (a.heal && (!hurt || hurt.hp / hurt.maxHp > 0.7)) continue;
      castAbility(world, c, slot, hurt ? hurt.x : c.x, hurt ? hurt.z : c.z, hurt?.id ?? c.id);
      return;
    }
    if (a.targeting === 'self' && a.damageType === 'none') {
      if (!target || dist(c.x, c.z, target.x, target.z) > 8) continue;
      castAbility(world, c, slot, c.x, c.z, null);
      return;
    }
    if (!target) continue;
    const d = dist(c.x, c.z, target.x, target.z);
    const reach = a.targeting === 'dash' || a.targeting === 'blink' ? (a.dashDistance ?? a.range) + 2 : a.targeting === 'self' ? a.radius + 1 : a.range + 1;
    if (d > reach) continue;
    if (a.targeting === 'blink' && a.baseDamage <= 0 && c.hp / c.maxHp < 0.3) continue; // don't blink in while fleeing; retreat handles movement
    castAbility(world, c, slot, target.x, target.z, target.id);
    return;
  }
}

function findObjective(world: World, c: ChampionState): { id: string; x: number; z: number } | null {
  // 1. Forest monsters attacking a friendly convoy nearby
  for (const cv of world.convoys) {
    if (!cv.alive || cv.team !== c.team) continue;
    const threatened = world.monsters.some((m) => m.alive && dist(m.x, m.z, cv.x, cv.z) < 22) ||
      world.champions.some((e) => e.alive && e.team !== c.team && e.visibleToEnemy !== false && dist(e.x, e.z, cv.x, cv.z) < 14);
    if (threatened && dist(c.x, c.z, cv.x, cv.z) < 45) {
      const m = world.monsters.filter((mm) => mm.alive && dist(mm.x, mm.z, cv.x, cv.z) < 22).sort((a, b) => dist(c.x, c.z, a.x, a.z) - dist(c.x, c.z, b.x, b.z))[0];
      if (m) return { id: m.id, x: m.x, z: m.z };
      const e = world.champions.find((en) => en.alive && en.team !== c.team && en.visibleToEnemy !== false && dist(en.x, en.z, cv.x, cv.z) < 14);
      if (e) return { id: e.id, x: e.x, z: e.z };
    }
  }
  // 2. Exposed enemy truck nearby
  for (const cv of world.convoys) {
    if (!cv.alive || cv.team === c.team) continue;
    if (dist(c.x, c.z, cv.x, cv.z) < 28) return { id: cv.id, x: cv.x, z: cv.z };
  }
  // 3. Nearby forest monsters on the highway (jungle farm)
  for (const m of world.monsters) {
    if (m.alive && dist(c.x, c.z, m.x, m.z) < 14 && c.hp / c.maxHp > 0.5) return { id: m.id, x: m.x, z: m.z };
  }
  return null;
}

export function updateBots(world: World, brains: BotBrain[], dt: number): void {
  for (const b of brains) {
    const c = world.champions.find((x) => x.id === b.id);
    if (!c || !c.alive) continue;
    b.thinkTimer -= dt;
    b.castTimer -= dt;
    if (c.gold >= 300 + c.upgradesBought * 50) buyUpgrade(world, c);
    if (b.thinkTimer > 0) continue;
    b.thinkTimer = 0.25;
    if (isStunned(c)) continue;

    const hpFrac = c.hp / c.maxHp;
    const fountain = fountainOf(world.map, c.team);

    // Retreat
    if (b.mode !== 'retreat' && hpFrac < 0.28) { b.mode = 'retreat'; }
    if (b.mode === 'retreat') {
      if (hpFrac > 0.85 || dist(c.x, c.z, fountain.x, fountain.z) < 3 && hpFrac > 0.8) b.mode = 'lane';
      else { issueMove(c, fountain.x, fountain.z); continue; }
    }

    // Objective awareness
    const obj = findObjective(world, c);
    if (obj && hpFrac > 0.4) {
      b.mode = 'objective';
      b.objectiveId = obj.id;
      const t = world.findEntity(obj.id);
      if (t && world.isAlive(t)) {
        issueAttack(c, t.id);
        if (b.castTimer <= 0) { tryCast(world, c, t); b.castTimer = 0.8; }
        continue;
      }
    }
    b.mode = 'lane';

    // Lane behaviour
    const enemies = world.champions.filter((e) => e.alive && e.team !== c.team && !hasEffect(e, 'stealth') && e.visibleToEnemy !== false);
    const nearEnemy = enemies.filter((e) => dist(e.x, e.z, c.x, c.z) < Math.max(9, c.attackRange + 3)).sort((p, q) => dist(p.x, p.z, c.x, c.z) - dist(q.x, q.z, c.x, c.z))[0] ?? null;

    // Turret safety: don't stand under enemy turret without friendly minions
    const turret = enemyTurretNear(world, c, c.x, c.z, 0.5);
    if (turret && turret.targetId === c.id && friendlyMinionsNear(world, c.team, turret.x, turret.z, turret.range) === 0) {
      const back = lanePoint(world, b.lane, c.team, 0.3);
      issueMove(c, back.x, back.z);
      continue;
    }

    if (b.castTimer <= 0) {
      tryCast(world, c, nearEnemy);
      b.castTimer = 0.7 + Math.random() * 0.5;
    }

    // Last hit
    const lastHit = world.minions
      .filter((m) => m.alive && m.team !== c.team && dist(m.x, m.z, c.x, c.z) <= c.attackRange + 2.5 && m.hp <= estimateDamage(c) * 1.15)
      .sort((p, q) => p.hp - q.hp)[0];

    // Fight enemy champion if healthy and not under turret
    if (nearEnemy && hpFrac > 0.4) {
      const underTurret = world.turrets.some((t) => t.alive && t.team !== c.team && dist(t.x, t.z, nearEnemy.x, nearEnemy.z) < t.range && friendlyMinionsNear(world, c.team, t.x, t.z, t.range) === 0);
      if (!underTurret) { issueAttack(c, nearEnemy.id); continue; }
    }
    if (lastHit) { issueAttack(c, lastHit.id); continue; }

    // Siege structures if enemy nexus vulnerable or enemy turret ahead with minion support
    const enemyNexus = world.nexuses.find((n) => n.team !== c.team)!;
    if (enemyNexus.vulnerable && enemyNexus.alive && dist(c.x, c.z, enemyNexus.x, enemyNexus.z) < 16) {
      b.mode = 'siege';
      issueAttack(c, enemyNexus.id);
      continue;
    }
    const structTarget = world.turrets
      .filter((t) => t.alive && t.team !== c.team && dist(t.x, t.z, c.x, c.z) < c.attackRange + 4)
      .sort((p, q) => dist(p.x, p.z, c.x, c.z) - dist(q.x, q.z, c.x, c.z))[0];
    if (structTarget && friendlyMinionsNear(world, c.team, structTarget.x, structTarget.z, structTarget.range + 1) > 0) {
      b.mode = 'siege';
      issueAttack(c, structTarget.id);
      continue;
    }

    // Otherwise push with the wave / attack nearby enemy minions
    const nearMinion = world.minions
      .filter((m) => m.alive && m.team !== c.team && dist(m.x, m.z, c.x, c.z) < c.attackRange + 3)
      .sort((p, q) => dist(p.x, p.z, c.x, c.z) - dist(q.x, q.z, c.x, c.z))[0];
    if (nearMinion) {
      const t2 = enemyTurretNear(world, c, nearMinion.x, nearMinion.z, 0);
      if (!t2 || friendlyMinionsNear(world, c.team, t2.x, t2.z, t2.range) > 0) { issueAttack(c, nearMinion.id); continue; }
    }

    const prog = frontlineProgress(world, c, b.lane);
    let dest: { x: number; z: number };
    if (prog >= 0) {
      // stand slightly behind frontline
      const base = teamBase(world, c.team);
      let fx = 0, fz = 0, bd = -1;
      for (const m of world.minions) {
        if (!m.alive || m.team !== c.team || m.lane !== b.lane) continue;
        const d = dist(m.x, m.z, base.x, base.z);
        if (d > bd) { bd = d; fx = m.x; fz = m.z; }
      }
      const d = dist(fx, fz, base.x, base.z) || 1;
      dest = { x: fx - ((fx - base.x) / d) * 3, z: fz - ((fz - base.z) / d) * 3 };
    } else {
      dest = lanePoint(world, b.lane, c.team, 0.45);
    }
    // Avoid walking into enemy turret range without minions
    const danger = world.turrets.find((t) => t.alive && t.team !== c.team && dist(t.x, t.z, dest.x, dest.z) < t.range + 1);
    if (danger && friendlyMinionsNear(world, c.team, danger.x, danger.z, danger.range + 2) === 0) {
      const base = teamBase(world, c.team);
      const d = dist(danger.x, danger.z, base.x, base.z) || 1;
      dest = { x: danger.x + ((base.x - danger.x) / d) * (danger.range + 3), z: danger.z + ((base.z - danger.z) / d) * (danger.range + 3) };
    }
    if (dist(c.x, c.z, dest.x, dest.z) > 1.5) issueAttackMove(c, dest.x, dest.z);
  }
}
