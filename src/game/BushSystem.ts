/**
 * Stealth bushes: computes inBushId, stealthed and visibleToEnemy for every champion each tick.
 */
import type { BushZone, ChampionState } from './types';
import { dist } from './types';
import type { World } from './World';
import { hasEffect } from './ChampionController';

export function bushAt(bushes: readonly BushZone[], x: number, z: number): BushZone | null {
  for (const b of bushes) if (dist(b.x, b.z, x, z) <= b.radius) return b;
  return null;
}

export function updateBushStealth(world: World, _dt: number): void {
  const bushes = world.map.bushes ?? [];
  for (const c of world.champions) {
    if (!c.alive) {
      c.inBushId = null;
      c.stealthed = false;
      c.visibleToEnemy = true;
      continue;
    }
    const b = bushAt(bushes, c.x, c.z);
    c.inBushId = b ? b.id : null;
  }
  for (const c of world.champions) {
    if (!c.alive) continue;
    const wasStealthed = c.stealthed;
    let hidden = false;
    if (c.inBushId && c.stealthRevealTimer <= 0) {
      const enemyInSameBush = world.champions.some((o) => o.alive && o.team !== c.team && o.inBushId === c.inBushId);
      hidden = !enemyInSameBush;
    }
    // Stealth abilities (e.g. toxic smoke) also hide the champion unless recently revealed by combat.
    if (!hidden && hasEffect(c, 'stealth') && c.stealthRevealTimer <= 0) hidden = true;
    c.stealthed = hidden;
    c.visibleToEnemy = !hidden;
    if (wasStealthed !== hidden) {
      world.emit('stealth_changed', { sourceId: c.id, team: c.team, x: c.x, z: c.z, data: { stealthed: hidden, bushId: c.inBushId } });
    }
  }
}

export function isChampionStealthed(c: ChampionState): boolean {
  return c.stealthed;
}

export const BUSH_ATTACK_REVEAL_SEC = 2.2;

/**
 * An enemy attack/projectile/AoE reached (x, z) with the given radius.
 * Hidden champions of the opposing team standing in any bush touched by that area are revealed briefly.
 */
export function revealBushesAt(world: World, x: number, z: number, radius: number, sourceTeam: string): void {
  const bushes = world.map.bushes ?? [];
  if (!bushes.length) return;
  const hit = new Set<string>();
  for (const b of bushes) if (dist(b.x, b.z, x, z) <= b.radius + radius) hit.add(b.id);
  if (!hit.size) return;
  for (const c of world.champions) {
    if (!c.alive || !c.inBushId || !hit.has(c.inBushId)) continue;
    if (c.team === sourceTeam) continue;
    c.stealthRevealTimer = Math.max(c.stealthRevealTimer, BUSH_ATTACK_REVEAL_SEC);
  }
}
