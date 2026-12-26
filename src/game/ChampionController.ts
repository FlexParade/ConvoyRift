/**
 * Champion state, movement, auto-attacks, leveling, status effects and shop helper.
 */
import type { ChampionDef, ChampionState, LaneId, StatusEffect, StatusKind, TeamId, Vec2 } from './types';
import { clamp, dist } from './types';
import type { TargetEntity, World } from './World';
import { championSpawnPoint, fountainOf } from './MapConfig';
import { stepTowardAvoiding } from './SolidCollision';
import { revealBushesAt } from './BushSystem';
import { emptyItemBonuses, emptyPotionSlots, refreshComputedStats, updateItemTimers } from './ItemSystem';

export const MAX_LEVEL = 15;
export const xpForLevel = (level: number): number => 180 + (level - 1) * 100;

export function createChampion(
  id: string, def: ChampionDef, team: TeamId, isPlayer: boolean, lane: LaneId, spawn: Vec2,
): ChampionState {
  const s = def.stats;
  const c: ChampionState = {
    id, championId: def.id, name: def.name, team, isPlayer, isBot: !isPlayer,
    role: def.role, attackType: def.attackType, lane,
    x: spawn.x, z: spawn.z,
    rotation: team === 'blue' ? Math.PI / 4 : -Math.PI * 0.75,
    moveTarget: null, attackTargetId: null, attackMoveTarget: null,
    hp: s.hp, maxHp: s.hp, mana: s.mana, maxMana: s.mana,
    ad: s.ad, ap: s.ap, armor: s.armor, mr: s.mr,
    moveSpeed: s.moveSpeed, attackRange: s.attackRange, attackSpeed: s.attackSpeed,
    level: 1, xp: 0, xpToNext: xpForLevel(1), gold: 500,
    kills: 0, deaths: 0, assists: 0, cs: 0, convoysEscorted: 0, monstersSlain: 0,
    skillPoints: 1,
    abilityRanks: { Q: 1, W: 1, E: 1, R: 1 },
    cooldowns: { Q: 0, W: 0, E: 0, R: 0 },
    maxCooldowns: { Q: 0, W: 0, E: 0, R: 0 },
    attackCooldown: 0, respawnTimer: 0, alive: true,
    effects: [], recentDamagers: {}, radius: 0.8, upgradesBought: 0,
    inventory: [], potionSlots: emptyPotionSlots(), itemBonuses: emptyItemBonuses(), computedStats: null as unknown as ChampionState['computedStats'],
    rampAttackSpeedStacks: 0, timeSinceAttack: 99, activePotionEffects: [],
    inBushId: null, stealthed: false, visibleToEnemy: true, stealthRevealTimer: 0,
    vx: 0, vz: 0, groundSpeed: 0, isMoving: false, facing: 0, turnRate: 0, animTimeScale: 1, isSprinting: false, isCrouching: false,
  };
  refreshComputedStats(c);
  return c;
}

export function hasEffect(c: { effects: StatusEffect[] }, kind: StatusKind): boolean {
  return c.effects.some((e) => e.kind === kind && e.remaining > 0);
}

export function effectPower(c: { effects: StatusEffect[] }, kind: StatusKind): number {
  let p = 0;
  for (const e of c.effects) if (e.kind === kind && e.remaining > 0) p = Math.max(p, e.power);
  return p;
}

export function isStunned(c: ChampionState): boolean {
  return hasEffect(c, 'stun');
}

/**
 * Low-level travel speed: Level 1 base move speed is scaled to ~50% of the authored value
 * (lands in ~2.6-3.1 u/s) so travel feels deliberate. Leveling never adds move speed.
 * Item bonuses (e.g. Windstrider Boots) are added AFTER scaling, so shop speed is full value.
 */
export const BASE_TRAVEL_SPEED_SCALE = 0.5;
export const OPENING_SPRINT_SECONDS = 4;
export const OPENING_SPRINT_MULTIPLIER = 1.7;
let championMatchTime = 0;
/** Called by MatchEngine each step so champion speed can apply the opening sprint. */
export function setChampionMatchTime(t: number): void { championMatchTime = t; }
export function getChampionMatchTime(): number { return championMatchTime; }
/** Seconds of opening sprint remaining (0 when expired). */
export function openingSprintRemaining(): number {
  return Math.max(0, OPENING_SPRINT_SECONDS - championMatchTime);
}
export function baseTravelSpeed(authored: number): number {
  // ~50% of authored speed, kept inside the deliberate 2.6-3.1 u/s low-level travel band.
  return Math.min(3.1, Math.max(2.6, authored * BASE_TRAVEL_SPEED_SCALE));
}

export function effectiveMoveSpeed(c: ChampionState): number {
  let ms = baseTravelSpeed(c.moveSpeed) * (1 + (c.itemBonuses?.moveSpeedPct ?? 0)) + (c.itemBonuses?.moveSpeed ?? 0);
  if (championMatchTime < OPENING_SPRINT_SECONDS) ms *= OPENING_SPRINT_MULTIPLIER;
  const slow = effectPower(c, 'slow');
  if (slow > 0) ms *= 1 - clamp(slow, 0, 0.9);
  const haste = effectPower(c, 'haste');
  if (haste > 0) ms *= 1 + haste * 0.5;
  if (hasEffect(c, 'convoy_buff')) ms *= 1.2;
  return ms;
}

export function effectiveAttackSpeed(c: ChampionState): number {
  let as = c.attackSpeed * (1 + (c.itemBonuses?.attackSpeedPct ?? 0));
  if (c.itemBonuses?.rampPassive && c.rampAttackSpeedStacks > 0) as *= 1 + 0.08 * c.rampAttackSpeedStacks;
  const haste = effectPower(c, 'haste');
  if (haste > 0) as *= 1 + haste;
  if (hasEffect(c, 'convoy_buff')) as *= 1.2;
  return as;
}

export function damageMultiplier(c: ChampionState): number {
  let m = 1;
  if (hasEffect(c, 'monster_buff')) m += 0.15;
  m += effectPower(c, 'damage_buff');
  return m;
}

export function lifestealFraction(c: ChampionState): number {
  return (hasEffect(c, 'monster_buff') ? 0.12 : 0) + (c.itemBonuses?.lifestealPct ?? 0);
}

export function omnivampFraction(c: ChampionState): number {
  return c.itemBonuses?.omnivampPct ?? 0;
}

export const STEALTH_REVEAL_SEC = 2.2;

/** Mark a champion as revealed (attacking/casting) for the combat reveal window. */
export function revealChampion(c: ChampionState): void {
  c.stealthRevealTimer = STEALTH_REVEAL_SEC;
}

/** Hidden from the opposing team (bush stealth or stealth ability). */
export function isHiddenFromEnemies(e: unknown): boolean {
  const c = e as Partial<ChampionState>;
  if (!c || typeof c.championId !== 'string') return false;
  if (c.visibleToEnemy === false) return true;
  return !!c.effects?.some((s) => s.kind === 'stealth' && s.remaining > 0);
}

/** Record an auto-attack for ramp-up attack speed stacks. */
export function noteAutoAttack(c: ChampionState): void {
  c.timeSinceAttack = 0;
  revealChampion(c);
  if (c.itemBonuses?.rampPassive) c.rampAttackSpeedStacks = Math.min(8, c.rampAttackSpeedStacks + 1);
}

export function faceToward(c: ChampionState, x: number, z: number): void {
  const dx = x - c.x, dz = z - c.z;
  if (Math.abs(dx) + Math.abs(dz) > 1e-4) c.rotation = Math.atan2(dx, dz);
}

export function clampToBounds(world: World, p: { x: number; z: number }): void {
  const b = world.map.bounds;
  p.x = clamp(p.x, b.minX + 1, b.maxX - 1);
  p.z = clamp(p.z, b.minZ + 1, b.maxZ - 1);
}

/** Step an entity toward a point; returns true when arrived. */
export function stepToward(c: { x: number; z: number }, tx: number, tz: number, speed: number, dt: number): boolean {
  const d = dist(c.x, c.z, tx, tz);
  if (d < 0.12) { c.x = tx; c.z = tz; return true; }
  const step = speed * dt;
  if (step >= d) { c.x = tx; c.z = tz; return true; }
  c.x += ((tx - c.x) / d) * step;
  c.z += ((tz - c.z) / d) * step;
  return false;
}

export function issueMove(c: ChampionState, x: number, z: number): void {
  if (!c.alive) return;
  c.moveTarget = { x, z };
  c.attackTargetId = null;
  c.attackMoveTarget = null;
}

export function issueAttack(c: ChampionState, targetId: string): void {
  if (!c.alive) return;
  c.attackTargetId = targetId;
  c.moveTarget = null;
  c.attackMoveTarget = null;
}

export function issueAttackMove(c: ChampionState, x: number, z: number): void {
  if (!c.alive) return;
  c.attackMoveTarget = { x, z };
  c.moveTarget = { x, z };
  c.attackTargetId = null;
}

function isEnemyOf(world: World, c: ChampionState, e: TargetEntity): boolean {
  const t = world.entityTeam(e);
  return t !== c.team;
}

function targetRadius(e: TargetEntity): number {
  return (e as { radius?: number }).radius ?? 0.8;
}

/** Acquire the best enemy for attack-move: champions first, then anything. */
function acquireAttackMoveTarget(world: World, c: ChampionState): TargetEntity | null {
  let best: TargetEntity | null = null;
  let bestScore = Infinity;
  for (const e of world.allTargets()) {
    if (!world.isAlive(e) || !isEnemyOf(world, c, e)) continue;
    if (isHiddenFromEnemies(e)) continue;
    const kind = world.entityKind(e);
    if (kind === 'nexus' && !(e as { vulnerable: boolean }).vulnerable) continue;
    const d = dist(c.x, c.z, e.x, e.z);
    if (d > c.attackRange + 6 + targetRadius(e)) continue;
    const score = d - (kind === 'champion' ? 4 : 0);
    if (score < bestScore) { bestScore = score; best = e; }
  }
  return best;
}

export function performAutoAttack(world: World, c: ChampionState, target: TargetEntity): void {
  noteAutoAttack(c);
  c.attackCooldown = 1 / Math.max(0.2, effectiveAttackSpeed(c));
  faceToward(c, target.x, target.z);
  let dmg = c.ad * damageMultiplier(c);
  const crit = Math.random() < 0.1;
  if (crit) dmg *= 1.75;
  if (c.attackType === 'ranged') {
    const d = dist(c.x, c.z, target.x, target.z) || 1;
    world.projectiles.push({
      id: world.uid('proj'), kind: 'projectile', ownerId: c.id, team: c.team, source: 'auto',
      x: c.x, z: c.z, vx: (target.x - c.x) / d, vz: (target.z - c.z) / d,
      speed: 28, radius: 0.35, damage: dmg, damageType: 'physical', traveled: 0,
      maxDistance: c.attackRange + 12, targetId: target.id, homing: true, pierce: false, hitIds: [],
      color: crit ? '#fde047' : c.team === 'blue' ? '#93c5fd' : '#fca5a5', alive: true, originX: c.x, originZ: c.z,
    });
  } else {
    world.dealDamage(c.id, target.id, dmg, 'physical', 'auto');
    revealBushesAt(world, target.x, target.z, 0.8, c.team);
  }
  world.emit('auto_attack', { sourceId: c.id, targetId: target.id, team: c.team, x: c.x, z: c.z, amount: dmg, data: { crit, ranged: c.attackType === 'ranged' } });
}

/** Per-tick champion update: timers, regen, fountain, movement, attacks. */
export function updateChampion(world: World, c: ChampionState, dt: number): void {
  // Cooldowns
  for (const s of ['Q', 'W', 'E', 'R'] as const) c.cooldowns[s] = Math.max(0, c.cooldowns[s] - dt);
  c.attackCooldown = Math.max(0, c.attackCooldown - dt);

  if (!c.alive) {
    c.respawnTimer -= dt;
    if (c.respawnTimer <= 0) respawnChampion(world, c);
    return;
  }

  // Status effects
  for (const e of c.effects) {
    e.remaining -= dt;
    if (e.kind === 'burn' && e.remaining > -dt) {
      world.dealDamage(e.sourceId ?? null, c.id, e.power * dt, e.damageType ?? 'magic', 'burn');
    }
  }
  c.effects = c.effects.filter((e) => e.remaining > 0 && !(e.kind === 'shield' && e.power <= 0));

  updateItemTimers(world, c, dt);
  c.stealthRevealTimer = Math.max(0, c.stealthRevealTimer - dt);

  // Passive regen
  c.hp = Math.min(c.maxHp, c.hp + (1.2 + c.level * 0.25) * dt);
  c.mana = Math.min(c.maxMana, c.mana + (1.5 + c.level * 0.3) * dt);
  c.gold += 2.0 * dt;

  // Fountain healing
  const f = fountainOf(world.map, c.team);
  if (dist(c.x, c.z, f.x, f.z) <= world.map.fountainRadius) {
    c.hp = Math.min(c.maxHp, c.hp + c.maxHp * 0.12 * dt);
    c.mana = Math.min(c.maxMana, c.mana + c.maxMana * 0.15 * dt);
  }
  if (!c.alive) return;

  const stunned = isStunned(c);
  const rooted = hasEffect(c, 'root');
  const canMove = !stunned && !rooted;
  const speed = effectiveMoveSpeed(c);

  // Attack target logic
  if (c.attackTargetId) {
    const t = world.findEntity(c.attackTargetId);
    if (!t || !world.isAlive(t) || !isEnemyOf(world, c, t) || isHiddenFromEnemies(t) || (world.entityKind(t) === 'nexus' && !(t as { vulnerable: boolean }).vulnerable)) {
      c.attackTargetId = null;
    } else {
      const reach = c.attackRange + targetRadius(t) + c.radius;
      const d = dist(c.x, c.z, t.x, t.z);
      if (d <= reach) {
        c.moveTarget = null;
        if (!stunned && c.attackCooldown <= 0) performAutoAttack(world, c, t);
        else faceToward(c, t.x, t.z);
        return;
      }
      if (canMove) {
        stepTowardAvoiding(world, c, t.x, t.z, speed, dt, t.id);
        clampToBounds(world, c);
      }
      return;
    }
  }

  // Attack-move: look for enemies while travelling
  if (c.attackMoveTarget && !stunned) {
    const t = acquireAttackMoveTarget(world, c);
    if (t) {
      const reach = c.attackRange + targetRadius(t) + c.radius;
      if (dist(c.x, c.z, t.x, t.z) <= reach) {
        if (c.attackCooldown <= 0) performAutoAttack(world, c, t);
        return;
      }
      if (canMove) { stepTowardAvoiding(world, c, t.x, t.z, speed, dt, t.id); clampToBounds(world, c); }
      return;
    }
  }

  if (c.moveTarget && canMove) {
    if (stepTowardAvoiding(world, c, c.moveTarget.x, c.moveTarget.z, speed, dt)) {
      c.moveTarget = null;
      c.attackMoveTarget = null;
    }
    clampToBounds(world, c);
  }
}

export function respawnChampion(world: World, c: ChampionState): void {
  const teamChamps = world.champions.filter((o) => o.team === c.team);
  const idx = Math.max(0, teamChamps.indexOf(c));
  const sp = championSpawnPoint(world.map, c.team, idx, teamChamps.length);
  c.alive = true;
  c.respawnTimer = 0;
  c.hp = c.maxHp;
  c.mana = c.maxMana;
  c.x = sp.x;
  c.z = sp.z;
  c.rotation = Math.atan2(-sp.x, -sp.z);
  c.facing = c.rotation;
  c.moveTarget = null;
  c.attackTargetId = null;
  c.attackMoveTarget = null;
  c.effects = [];
  world.emit('champion_respawned', { sourceId: c.id, team: c.team, championId: c.championId, x: c.x, z: c.z });
}

export function respawnDelay(level: number): number {
  return 5 + level * 1.5;
}

export function addXp(world: World, c: ChampionState, amount: number): void {
  if (c.level >= MAX_LEVEL) return;
  c.xp += amount;
  while (c.level < MAX_LEVEL && c.xp >= c.xpToNext) {
    c.xp -= c.xpToNext;
    levelUp(world, c);
  }
}

function levelUp(world: World, c: ChampionState): void {
  c.level += 1;
  c.xpToNext = xpForLevel(c.level);
  c.skillPoints += 1;
  // Growth derived from current base via role-neutral percentages stored implicitly:
  const g = GROWTH.get(c.championId) ?? { hp: 95, mana: 42, ad: 3.2, ap: 0.6, armor: 4, mr: 1.8 };
  c.maxHp += g.hp; c.hp += g.hp;
  c.maxMana += g.mana; c.mana += g.mana;
  c.ad += g.ad;
  c.ap += g.ap;
  c.armor += g.armor;
  c.mr += g.mr;
  if (c.level === 6 || c.level === 11 || c.level === 15) c.abilityRanks.R = Math.min(3, c.abilityRanks.R + 1);
  world.emit('level_up', { sourceId: c.id, team: c.team, championId: c.championId, amount: c.level });
}

const GROWTH = new Map<string, { hp: number; mana: number; ad: number; ap: number; armor: number; mr: number }>();
export function registerGrowth(def: ChampionDef): void {
  GROWTH.set(def.id, { hp: def.stats.hpPerLevel, mana: def.stats.manaPerLevel, ad: def.stats.adPerLevel, ap: def.stats.apPerLevel, armor: def.stats.armorPerLevel, mr: def.stats.mrPerLevel });
}

export function upgradeAbility(world: World, c: ChampionState, slot: 'Q' | 'W' | 'E' | 'R'): boolean {
  if (c.skillPoints <= 0) return false;
  const max = slot === 'R' ? 3 : 5;
  if (c.abilityRanks[slot] >= max) return false;
  if (slot === 'R' && c.level < 6) return false;
  c.abilityRanks[slot] += 1;
  c.skillPoints -= 1;
  world.emit('ability_upgraded', { sourceId: c.id, slot, amount: c.abilityRanks[slot] });
  return true;
}

export type ShopStat = 'ad' | 'ap' | 'armor' | 'mr' | 'hp' | 'attackSpeed' | 'moveSpeed';

/** Simple gold-spend helper: buys escalating stat upgrades. */
export function buyUpgrade(world: World, c: ChampionState, stat?: ShopStat): boolean {
  const cost = 300 + c.upgradesBought * 50;
  if (c.gold < cost) return false;
  const pick: ShopStat = stat ?? (c.role === 'Mage' || c.role === 'Support' ? 'ap' : c.role === 'Tank' ? (c.upgradesBought % 2 ? 'armor' : 'hp') : 'ad');
  c.gold -= cost;
  c.upgradesBought += 1;
  switch (pick) {
    case 'ad': c.ad += 10; break;
    case 'ap': c.ap += 15; break;
    case 'armor': c.armor += 8; break;
    case 'mr': c.mr += 8; break;
    case 'hp': c.maxHp += 120; c.hp += 120; break;
    case 'attackSpeed': c.attackSpeed += 0.08; break;
    case 'moveSpeed': c.moveSpeed += 0.15; break;
  }
  world.emit('item_bought', { sourceId: c.id, team: c.team, amount: cost, data: { stat: pick } });
  return true;
}
