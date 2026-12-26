/**
 * Q/W/E/R ability execution for all 15 champions, plus projectiles and AoE zones.
 * Data-driven from the champion catalog (Game Director data when present, fallback otherwise).
 */
import type { AbilityDef, AbilitySlot, AoeZoneState, ChampionState, DamageType, ProjectileState, StatusKind } from './types';
import { clamp, dist } from './types';
import type { TargetEntity, World } from './World';
import { getChampionDef } from './ChampionCatalog';
import { revealBushesAt } from './BushSystem';
import { clampToBounds, damageMultiplier, faceToward, hasEffect, isHiddenFromEnemies, isStunned, revealChampion } from './ChampionController';

export function getAbilityDef(championId: string, slot: AbilitySlot): AbilityDef {
  return getChampionDef(championId).abilities[slot];
}

const rankScale = (rank: number) => 1 + 0.18 * Math.max(0, rank - 1);

function abilityDamage(c: ChampionState, a: AbilityDef): number {
  return (a.baseDamage + c.ad * a.adRatio + c.ap * a.apRatio) * rankScale(c.abilityRanks[a.slot]) * damageMultiplier(c);
}

function dmgType(a: AbilityDef): DamageType {
  return a.damageType === 'none' ? 'magic' : a.damageType;
}

function isEnemy(world: World, team: string, e: TargetEntity): boolean {
  return world.entityTeam(e) !== team;
}

function enemiesInRadius(world: World, team: string, x: number, z: number, r: number): TargetEntity[] {
  return world.allTargets().filter((e) => world.isAlive(e) && isEnemy(world, team, e) && !isHiddenFromEnemies(e) && dist(x, z, e.x, e.z) <= r + ((e as { radius?: number }).radius ?? 0.6)
    && !(world.entityKind(e) === 'nexus' && !(e as { vulnerable: boolean }).vulnerable));
}

function alliesInRadius(world: World, team: string, x: number, z: number, r: number): ChampionState[] {
  return world.champions.filter((o) => o.alive && o.team === team && dist(x, z, o.x, o.z) <= r);
}

function ccKind(a: AbilityDef): StatusKind | 'knockup' | undefined {
  if (!a.cc) return undefined;
  return a.cc === 'knockup' ? 'knockup' : a.cc;
}

function applyCc(world: World, a: AbilityDef, targetId: string, sourceId: string): void {
  if (!a.cc) return;
  const kind: StatusKind = a.cc === 'knockup' ? 'stun' : a.cc;
  const dur = a.ccDuration ?? 1;
  world.applyStatus(targetId, kind, dur, a.cc === 'slow' ? (a.slowPower ?? 0.3) : 1, sourceId);
}

function pullToward(world: World, targetId: string, x: number, z: number, strength = 0.6): void {
  const t = world.findEntity(targetId);
  if (!t || world.entityKind(t) === 'turret' || world.entityKind(t) === 'nexus') return;
  t.x += (x - t.x) * strength;
  t.z += (z - t.z) * strength;
  clampToBounds(world, t);
}

function knockAway(world: World, targetId: string, x: number, z: number, amount: number): void {
  const t = world.findEntity(targetId);
  if (!t || world.entityKind(t) === 'turret' || world.entityKind(t) === 'nexus') return;
  const d = dist(x, z, t.x, t.z) || 1;
  t.x += ((t.x - x) / d) * amount;
  t.z += ((t.z - z) / d) * amount;
  clampToBounds(world, t);
}

/** Deal ability damage to one target with execute / dot / cc riders. */
export function hitWithAbility(world: World, c: ChampionState, a: AbilityDef, target: TargetEntity, scale = 1): void {
  if (a.damageType !== 'none' || a.baseDamage > 0) {
    let dmg = abilityDamage(c, a) * scale;
    if (a.executeBonus && target.hp / Math.max(1, (target as { maxHp?: number }).maxHp ?? target.hp) < 0.35) dmg *= 1 + a.executeBonus;
    if (dmg > 0) {
      world.dealDamage(c.id, target.id, dmg, dmgType(a), a.id);
    }
  }
  if (a.dotDamage && world.entityKind(target) === 'champion') {
    world.applyStatus(target.id, 'burn', a.dotDuration ?? 3, a.dotDamage * rankScale(c.abilityRanks[a.slot]), c.id, dmgType(a));
  } else if (a.dotDamage && world.entityKind(target) === 'monster') {
    world.dealDamage(c.id, target.id, a.dotDamage * (a.dotDuration ?? 3) * 0.5, dmgType(a), a.id);
  }
  applyCc(world, a, target.id, c.id);
  if (a.pull) pullToward(world, target.id, c.x, c.z, 0.65);
  if (a.knockback) knockAway(world, target.id, c.x, c.z, a.knockback);
}

function applyBuff(world: World, c: ChampionState, a: AbilityDef, target: ChampionState): void {
  if (a.shield) world.addShield(target.id, a.shield * rankScale(c.abilityRanks[a.slot]) + c.ap * 0.4, 4, c.id);
  if (a.heal) world.heal(target.id, a.heal * rankScale(c.abilityRanks[a.slot]) + c.ap * 0.5, c.id);
  if (a.buff) {
    if (a.buff.haste) world.applyStatus(target.id, 'haste', a.buff.duration, a.buff.haste, c.id);
    if (a.buff.damageBuff) world.applyStatus(target.id, 'damage_buff', a.buff.duration, a.buff.damageBuff, c.id);
    if (a.buff.stealth) world.applyStatus(target.id, 'stealth', a.buff.duration, 1, c.id);
    if (a.buff.shield) world.addShield(target.id, a.buff.shield, a.buff.duration, c.id);
  }
}

function spawnZone(world: World, c: ChampionState, a: AbilityDef, x: number, z: number, duration: number): void {
  const zone: AoeZoneState = {
    id: world.uid('aoe'), kind: 'aoe', ownerId: c.id, team: c.team, abilityId: a.id, slot: a.slot,
    x, z, radius: a.radius, remaining: duration, duration, tickInterval: 0.5, tickTimer: 0,
    damagePerTick: duration > 0 ? abilityDamage(c, a) / Math.max(1, Math.ceil(duration / 0.5)) : abilityDamage(c, a),
    damageType: dmgType(a), cc: ccKind(a), ccDuration: a.ccDuration, slowPower: a.slowPower,
    healPerTick: a.heal ? a.heal / Math.max(1, Math.ceil(duration / 0.5)) : undefined,
    shield: a.shield, color: a.vfxColor, alive: true, instant: duration <= 0,
  };
  world.zones.push(zone);
  revealBushesAt(world, x, z, a.radius, c.team);
  applyZoneTick(world, zone, true);
  world.emit('aoe_triggered', { sourceId: c.id, team: c.team, slot: a.slot, abilityId: a.id, x, z, amount: a.radius, color: a.vfxColor, data: { duration } });
}

function applyZoneTick(world: World, zone: AoeZoneState, first: boolean): void {
  const owner = world.champions.find((c) => c.id === zone.ownerId);
  const a = owner ? getAbilityDef(owner.championId, zone.slot ?? 'Q') : null;
  const enemies = enemiesInRadius(world, zone.team, zone.x, zone.z, zone.radius);
  for (const e of enemies) {
    if (owner && a) {
      if (zone.damagePerTick > 0 && a.damageType !== 'none') world.dealDamage(owner.id, e.id, zone.damagePerTick, zone.damageType, a.id);
      if (first || zone.cc === 'slow') {
        if (zone.cc) {
          const kind: StatusKind = zone.cc === 'knockup' ? 'stun' : zone.cc;
          world.applyStatus(e.id, kind, zone.cc === 'slow' ? 0.7 : (zone.ccDuration ?? 1), zone.cc === 'slow' ? (zone.slowPower ?? 0.3) : 1, owner.id);
        }
      }
      if (a.dotDamage && first && world.entityKind(e) === 'champion') world.applyStatus(e.id, 'burn', a.dotDuration ?? 3, a.dotDamage, owner.id, zone.damageType);
      if (a.pull && first) pullToward(world, e.id, zone.x, zone.z, 0.5);
    }
  }
  if (owner && a && a.allyTarget) {
    for (const ally of alliesInRadius(world, owner.team, zone.x, zone.z, zone.radius)) {
      if (zone.healPerTick) world.heal(ally.id, zone.healPerTick + owner.ap * 0.05, owner.id);
      if (first && zone.shield) world.addShield(ally.id, zone.shield + owner.ap * 0.4, 4, owner.id);
    }
  }
}

function spawnSkillshot(world: World, c: ChampionState, a: AbilityDef, tx: number, tz: number): void {
  let dx = tx - c.x, dz = tz - c.z;
  let d = Math.hypot(dx, dz);
  if (d < 0.01) { dx = Math.sin(c.rotation); dz = Math.cos(c.rotation); d = 1; }
  const p: ProjectileState = {
    id: world.uid('proj'), kind: 'projectile', ownerId: c.id, team: c.team, source: 'ability', abilityId: a.id, slot: a.slot,
    x: c.x, z: c.z, vx: dx / d, vz: dz / d, speed: a.projectileSpeed, radius: Math.max(0.4, a.width * 0.6),
    damage: abilityDamage(c, a), damageType: dmgType(a), traveled: 0, maxDistance: a.range,
    targetId: null, homing: false, pierce: !!a.pierce || !!a.boomerang, hitIds: [], color: a.vfxColor, alive: true,
    cc: ccKind(a), ccDuration: a.ccDuration, slowPower: a.slowPower, dotDamage: a.dotDamage, dotDuration: a.dotDuration,
    pull: a.pull, boomerang: a.boomerang, returning: false, originX: c.x, originZ: c.z,
  };
  world.projectiles.push(p);
  world.emit('projectile_spawned', { sourceId: c.id, team: c.team, slot: a.slot, abilityId: a.id, x: c.x, z: c.z, color: a.vfxColor });
}

function nearestEnemy(world: World, c: ChampionState, x: number, z: number, r: number, preferId?: string | null): TargetEntity | null {
  if (preferId) {
    const t = world.findEntity(preferId);
    if (t && world.isAlive(t) && isEnemy(world, c.team, t) && !isHiddenFromEnemies(t) && dist(c.x, c.z, t.x, t.z) <= r + ((t as { radius?: number }).radius ?? 0.6) + 1.5) return t;
  }
  let best: TargetEntity | null = null;
  let bd = Infinity;
  for (const e of world.allTargets()) {
    if (!world.isAlive(e) || !isEnemy(world, c.team, e)) continue;
    if (isHiddenFromEnemies(e)) continue;
    if (world.entityKind(e) === 'nexus' && !(e as { vulnerable: boolean }).vulnerable) continue;
    const d = dist(x, z, e.x, e.z);
    if (d > r) continue;
    const score = d - (world.entityKind(e) === 'champion' ? 3 : 0);
    if (score < bd) { bd = score; best = e; }
  }
  return best;
}

export interface CastResult { ok: boolean; reason?: string }

export function castAbility(
  world: World, c: ChampionState, slot: AbilitySlot, targetX: number, targetZ: number, targetId?: string | null,
): CastResult {
  const fail = (reason: string): CastResult => {
    world.emit('ability_failed', { sourceId: c.id, slot, message: reason });
    return { ok: false, reason };
  };
  if (!c.alive) return fail('dead');
  if (isStunned(c)) return fail('stunned');
  const a = getAbilityDef(c.championId, slot);
  if (c.abilityRanks[slot] <= 0) return fail('not_learned');
  if (slot === 'R' && c.level < 6 && c.abilityRanks.R <= 0) return fail('locked');
  if (c.cooldowns[slot] > 0) return fail('cooldown');
  if (c.mana < a.manaCost) return fail('mana');

  const tx = Number.isFinite(targetX) ? targetX : c.x + Math.sin(c.rotation);
  const tz = Number.isFinite(targetZ) ? targetZ : c.z + Math.cos(c.rotation);
  faceToward(c, tx, tz);
  revealChampion(c);
  // Casting at/into a bush reveals hidden enemies inside it.
  if (a.targeting !== 'self') revealBushesAt(world, tx, tz, Math.max(0.8, a.radius * 0.5), c.team);
  else revealBushesAt(world, c.x, c.z, Math.max(1.5, a.radius), c.team);

  switch (a.targeting) {
    case 'skillshot':
      spawnSkillshot(world, c, a, tx, tz);
      break;
    case 'targeted': {
      if (a.allyTarget) {
        let ally: ChampionState | undefined;
        if (targetId) ally = world.champions.find((o) => o.id === targetId && o.team === c.team && o.alive);
        if (!ally) {
          // lowest HP fraction ally in range (including self)
          let bestFrac = Infinity;
          for (const o of alliesInRadius(world, c.team, c.x, c.z, a.range)) {
            const f = o.hp / o.maxHp + (o.id === c.id ? 0.05 : 0);
            if (f < bestFrac) { bestFrac = f; ally = o; }
          }
        }
        if (!ally) ally = c;
        applyBuff(world, c, a, ally);
        world.emit('aoe_triggered', { sourceId: c.id, targetId: ally.id, team: c.team, slot, abilityId: a.id, x: ally.x, z: ally.z, color: a.vfxColor });
        break;
      }
      const t = nearestEnemy(world, c, tx, tz, Math.max(2.5, a.range * 0.6), targetId ?? c.attackTargetId)
        ?? nearestEnemy(world, c, c.x, c.z, a.range + 1.5, targetId ?? c.attackTargetId);
      if (!t) return fail('no_target');
      hitWithAbility(world, c, a, t);
      world.emit('projectile_hit', { sourceId: c.id, targetId: t.id, team: c.team, slot, abilityId: a.id, x: t.x, z: t.z, color: a.vfxColor });
      if (a.chain) {
        const hit = new Set<string>([t.id]);
        let from = t;
        for (let i = 0; i < a.chain; i++) {
          let next: TargetEntity | null = null;
          let bd = 6;
          for (const e of world.allTargets()) {
            if (!world.isAlive(e) || !isEnemy(world, c.team, e) || hit.has(e.id)) continue;
            const d = dist(from.x, from.z, e.x, e.z);
            if (d < bd) { bd = d; next = e; }
          }
          if (!next) break;
          hitWithAbility(world, c, a, next, 0.7);
          world.emit('projectile_hit', { sourceId: from.id, targetId: next.id, team: c.team, slot, abilityId: a.id, x: next.x, z: next.z, color: a.vfxColor, data: { chain: true } });
          hit.add(next.id);
          from = next;
        }
      }
      break;
    }
    case 'ground': {
      let gx = tx, gz = tz;
      const d = dist(c.x, c.z, gx, gz);
      if (d > a.range) { gx = c.x + ((gx - c.x) / d) * a.range; gz = c.z + ((gz - c.z) / d) * a.range; }
      spawnZone(world, c, a, gx, gz, a.zoneDuration ?? 0);
      break;
    }
    case 'self': {
      if (a.allyTarget || a.shield || a.heal || a.buff) {
        const targets = a.allyTarget && a.radius > 0 ? alliesInRadius(world, c.team, c.x, c.z, a.radius) : [c];
        for (const al of targets) applyBuff(world, c, a, al);
      }
      if (a.baseDamage > 0 || a.zoneDuration) {
        if (a.zoneDuration) spawnZone(world, c, a, c.x, c.z, a.zoneDuration);
        else {
          for (const e of enemiesInRadius(world, c.team, c.x, c.z, a.radius)) hitWithAbility(world, c, a, e);
          world.emit('aoe_triggered', { sourceId: c.id, team: c.team, slot, abilityId: a.id, x: c.x, z: c.z, amount: a.radius, color: a.vfxColor });
        }
      } else {
        world.emit('aoe_triggered', { sourceId: c.id, team: c.team, slot, abilityId: a.id, x: c.x, z: c.z, amount: a.radius, color: a.vfxColor, data: { buff: true } });
      }
      break;
    }
    case 'cone': {
      const dx = tx - c.x, dz = tz - c.z;
      const dl = Math.hypot(dx, dz) || 1;
      const fx = dx / dl, fz = dz / dl;
      for (const e of enemiesInRadius(world, c.team, c.x, c.z, a.range)) {
        const ex = e.x - c.x, ez = e.z - c.z;
        const el = Math.hypot(ex, ez) || 1;
        const dot = (ex / el) * fx + (ez / el) * fz;
        if (dot >= Math.cos(Math.PI / 4) || el < 1.5) hitWithAbility(world, c, a, e);
      }
      world.emit('aoe_triggered', { sourceId: c.id, team: c.team, slot, abilityId: a.id, x: c.x, z: c.z, amount: a.range, color: a.vfxColor, data: { cone: true, dirX: fx, dirZ: fz } });
      break;
    }
    case 'dash': {
      let dx = tx - c.x, dz = tz - c.z;
      let d = Math.hypot(dx, dz);
      if (d < 0.01) { dx = Math.sin(c.rotation); dz = Math.cos(c.rotation); d = 1; }
      const len = Math.min(a.dashDistance ?? a.range, a.range);
      const sx = c.x, sz = c.z;
      c.x += (dx / d) * len;
      c.z += (dz / d) * len;
      clampToBounds(world, c);
      c.moveTarget = null;
      if (a.baseDamage > 0 || a.cc) {
        // hit enemies near the dash path or landing point
        const hit = new Set<string>();
        for (let s = 0; s <= 4; s++) {
          const px = sx + (c.x - sx) * (s / 4), pz = sz + (c.z - sz) * (s / 4);
          for (const e of enemiesInRadius(world, c.team, px, pz, a.radius || 2)) {
            if (hit.has(e.id)) continue;
            hit.add(e.id);
            hitWithAbility(world, c, a, e);
          }
        }
      }
      if (a.buff) applyBuff(world, c, a, c);
      world.emit('aoe_triggered', { sourceId: c.id, team: c.team, slot, abilityId: a.id, x: c.x, z: c.z, color: a.vfxColor, data: { dash: true, fromX: sx, fromZ: sz } });
      break;
    }
    case 'blink': {
      let dx = tx - c.x, dz = tz - c.z;
      let d = Math.hypot(dx, dz);
      if (d < 0.01) { dx = Math.sin(c.rotation); dz = Math.cos(c.rotation); d = 1; }
      const len = Math.min(d, a.dashDistance ?? a.range);
      const sx = c.x, sz = c.z;
      c.x += (dx / d) * len;
      c.z += (dz / d) * len;
      clampToBounds(world, c);
      c.moveTarget = null;
      if (a.baseDamage > 0) for (const e of enemiesInRadius(world, c.team, c.x, c.z, a.radius || 2.5)) hitWithAbility(world, c, a, e);
      if (a.buff) applyBuff(world, c, a, c);
      world.emit('aoe_triggered', { sourceId: c.id, team: c.team, slot, abilityId: a.id, x: c.x, z: c.z, color: a.vfxColor, data: { blink: true, fromX: sx, fromZ: sz } });
      break;
    }
  }

  c.mana -= a.manaCost;
  const cdReduction = c.championId === 'zephyr' ? 0.9 : 1;
  c.cooldowns[slot] = a.cooldown * cdReduction;
  c.maxCooldowns[slot] = c.cooldowns[slot];
  world.emit('ability_cast', {
    sourceId: c.id, team: c.team, championId: c.championId, slot, abilityId: a.id, x: c.x, z: c.z, color: a.vfxColor,
    message: `${c.name} casts ${a.name}`, data: { targeting: a.targeting, targetX: tx, targetZ: tz, ultimate: slot === 'R' },
  });
  return { ok: true };
}

function projectileHits(world: World, p: ProjectileState): void {
  const owner = world.champions.find((c) => c.id === p.ownerId);
  for (const e of world.allTargets()) {
    if (!world.isAlive(e) || world.entityTeam(e) === p.team || p.hitIds.includes(e.id)) continue;
    if (world.entityKind(e) === 'nexus' && !(e as { vulnerable: boolean }).vulnerable) continue;
    const r = p.radius + ((e as { radius?: number }).radius ?? 0.6);
    if (dist(p.x, p.z, e.x, e.z) > r) continue;
    p.hitIds.push(e.id);
    if (p.source === 'ability' && owner && p.slot) {
      const a = getAbilityDef(owner.championId, p.slot);
      hitWithAbility(world, owner, a, e);
    } else {
      world.dealDamage(p.ownerId, e.id, p.damage, p.damageType, p.source);
    }
    world.emit('projectile_hit', { sourceId: p.ownerId, targetId: e.id, team: p.team, slot: p.slot, abilityId: p.abilityId, x: p.x, z: p.z, color: p.color, data: { source: p.source } });
    if (!p.pierce) { p.alive = false; return; }
  }
}

export function updateProjectilesAndZones(world: World, dt: number): void {
  for (const p of world.projectiles) {
    if (!p.alive) continue;
    // A projectile travelling through a bush reveals hidden enemies inside that bush.
    revealBushesAt(world, p.x, p.z, Math.max(0.4, p.radius), p.team);
    if (p.homing && p.targetId) {
      const t = world.findEntity(p.targetId);
      if (!t || !world.isAlive(t)) { p.alive = false; continue; }
      const d = dist(p.x, p.z, t.x, t.z) || 1;
      p.vx = (t.x - p.x) / d;
      p.vz = (t.z - p.z) / d;
      const step = p.speed * dt;
      if (step >= d - 0.3) {
        p.x = t.x; p.z = t.z;
        world.dealDamage(p.ownerId, t.id, p.damage, p.damageType, p.source);
        world.emit('projectile_hit', { sourceId: p.ownerId, targetId: t.id, team: p.team, x: p.x, z: p.z, color: p.color, data: { source: p.source } });
        p.alive = false;
        continue;
      }
      p.x += p.vx * step; p.z += p.vz * step;
      continue;
    }
    if (p.returning) {
      const owner = world.champions.find((c) => c.id === p.ownerId);
      const ox = owner ? owner.x : p.originX, oz = owner ? owner.z : p.originZ;
      const d = dist(p.x, p.z, ox, oz) || 1;
      if (d < 1) { p.alive = false; continue; }
      p.vx = (ox - p.x) / d; p.vz = (oz - p.z) / d;
    }
    const step = p.speed * dt;
    p.x += p.vx * step;
    p.z += p.vz * step;
    p.traveled += step;
    projectileHits(world, p);
    if (p.alive && p.traveled >= p.maxDistance) {
      if (p.boomerang && !p.returning) { p.returning = true; p.hitIds = []; p.traveled = 0; }
      else p.alive = false;
    }
  }
  world.projectiles = world.projectiles.filter((p) => p.alive);

  for (const z of world.zones) {
    if (!z.alive) continue;
    z.remaining -= dt;
    z.tickTimer += dt;
    if (!z.instant && z.tickTimer >= z.tickInterval && z.remaining > 0) {
      z.tickTimer = 0;
      applyZoneTick(world, z, false);
    }
    revealBushesAt(world, z.x, z.z, z.radius, z.team);
    if (z.remaining <= 0) z.alive = false;
  }
  world.zones = world.zones.filter((z) => z.alive);
}

export { clamp, hasEffect };
