/**
 * In-game item shop & stats engine: purchases, inventory, consumables, computed stats.
 */
import { getItemById, getShopItems, INVENTORY_SIZE, POTION_SLOT_COUNT, HEALTH_POTION_ID, MANA_POTION_ID, SHOP_ITEMS, type ShopItem } from '../data/items';
import type { ChampionState, ComputedChampionStats, InventorySlot, ItemBonuses } from './types';
import type { World } from './World';
import { effectiveAttackSpeed, effectiveMoveSpeed } from './ChampionController';

export { getItemById, getShopItems, INVENTORY_SIZE, POTION_SLOT_COUNT, SHOP_ITEMS };
export type { ShopItem };

export function emptyItemBonuses(): ItemBonuses {
  return {
    ad: 0, ap: 0, maxHp: 0, maxMana: 0, armor: 0, mr: 0, attackSpeedPct: 0, moveSpeed: 0,
    armorPenPct: 0, magicPenPct: 0, lifestealPct: 0, omnivampPct: 0, hpRegen: 0, manaRegen: 0, rampPassive: false,
    adPct: 0, apPct: 0, armorPct: 0, mrPct: 0, maxHpPct: 0, moveSpeedPct: 0,
    applied: { ad: 0, ap: 0, armor: 0, mr: 0, maxHp: 0 },
  };
}

export function emptyPotionSlots(): InventorySlot[] {
  return [
    { slotIndex: 0, itemId: HEALTH_POTION_ID, quantity: 0 },
    { slotIndex: 1, itemId: MANA_POTION_ID, quantity: 0 },
  ];
}

/**
 * Re-applies item bonuses onto the champion's live stat fields.
 * Percentage bonuses are computed against the champion's own base + level-scaled stat
 * (live value minus whatever items previously contributed), so e.g. a +18% Armor item
 * grants a Tank far more armor than a Mage.
 */
function applyPercentBonuses(c: ChampionState): void {
  const b = c.itemBonuses;
  if (!b.applied) b.applied = { ad: 0, ap: 0, armor: 0, mr: 0, maxHp: 0 };
  const ap = b.applied;
  const baseAd = c.ad - ap.ad;
  const baseAp = c.ap - ap.ap;
  const baseArmor = c.armor - ap.armor;
  const baseMr = c.mr - ap.mr;
  const baseHp = c.maxHp - ap.maxHp;
  const nAd = b.ad + baseAd * (b.adPct ?? 0);
  const nAp = b.ap + baseAp * (b.apPct ?? 0);
  const nArmor = b.armor + baseArmor * (b.armorPct ?? 0);
  const nMr = b.mr + baseMr * (b.mrPct ?? 0);
  const nHp = b.maxHp + baseHp * (b.maxHpPct ?? 0);
  c.ad = baseAd + nAd;
  c.ap = baseAp + nAp;
  c.armor = baseArmor + nArmor;
  c.mr = baseMr + nMr;
  const hpDelta = nHp - ap.maxHp;
  c.maxHp = baseHp + nHp;
  if (hpDelta > 0) c.hp += hpDelta;
  c.hp = Math.min(c.hp, c.maxHp);
  ap.ad = nAd; ap.ap = nAp; ap.armor = nArmor; ap.mr = nMr; ap.maxHp = nHp;
}

/** Live bonus a percentage item would grant this champion right now (for shop tooltips). */
export function previewPercentBonus(c: ChampionState, item: ShopItem): Record<string, number> {
  const b = c.itemBonuses;
  const ap = b.applied ?? { ad: 0, ap: 0, armor: 0, mr: 0, maxHp: 0 };
  const st = item.stats;
  const out: Record<string, number> = {};
  if (st.adPct) out.ad = (c.ad - ap.ad) * st.adPct;
  if (st.apPct) out.ap = (c.ap - ap.ap) * st.apPct;
  if (st.armorPct) out.armor = (c.armor - ap.armor) * st.armorPct;
  if (st.mrPct) out.mr = (c.mr - ap.mr) * st.mrPct;
  if (st.maxHpPct) out.maxHp = (c.maxHp - ap.maxHp) * st.maxHpPct;
  return out;
}

export function refreshComputedStats(c: ChampionState): ComputedChampionStats {
  const b = c.itemBonuses ?? emptyItemBonuses();
  c.itemBonuses = b;
  applyPercentBonuses(c);
  c.computedStats = {
    maxHp: c.maxHp,
    maxMana: c.maxMana,
    ad: c.ad,
    ap: c.ap,
    armor: c.armor,
    mr: c.mr,
    moveSpeed: c.moveSpeed + b.moveSpeed,
    attackRange: c.attackRange,
    attackSpeed: c.attackSpeed * (1 + b.attackSpeedPct),
    effectiveAttackSpeed: effectiveAttackSpeed(c),
    effectiveMoveSpeed: effectiveMoveSpeed(c),
    armorPenPct: Math.min(0.6, b.armorPenPct),
    magicPenPct: Math.min(0.6, b.magicPenPct),
    lifestealPct: b.lifestealPct,
    omnivampPct: b.omnivampPct,
    hpRegen: b.hpRegen,
    rampAttackSpeedStacks: c.rampAttackSpeedStacks,
  };
  return c.computedStats;
}

export interface BuyResult {
  ok: boolean;
  reason?: string;
  gold?: number;
  inventory?: InventorySlot[];
  stats?: ComputedChampionStats;
}

export interface UseResult {
  ok: boolean;
  reason?: string;
  itemId?: string;
  remaining?: number;
}

function copyInventory(c: ChampionState): InventorySlot[] {
  return c.inventory.map((s) => ({ ...s }));
}

export function buyItem(world: World, c: ChampionState, itemId: string): BuyResult {
  const item = getItemById(itemId);
  if (!item) return { ok: false, reason: 'unknown_item', gold: c.gold, inventory: copyInventory(c) };
  if (!c.alive) return { ok: false, reason: 'dead', gold: c.gold, inventory: copyInventory(c) };
  if (c.gold < item.cost) return { ok: false, reason: 'not_enough_gold', gold: c.gold, inventory: copyInventory(c) };

  if (item.consumable) {
    // Potions live only in the 2 dedicated potion slots and never take one of the 6 item slots.
    if (!c.potionSlots) c.potionSlots = emptyPotionSlots();
    const idx = item.id === MANA_POTION_ID ? 1 : 0;
    const slot = c.potionSlots[idx];
    if (slot.quantity >= item.maxStack) return { ok: false, reason: 'stack_full', gold: c.gold, inventory: copyInventory(c) };
    slot.itemId = item.id;
    slot.quantity += 1;
  } else {
    if (c.inventory.length >= INVENTORY_SIZE) return { ok: false, reason: 'inventory_full', gold: c.gold, inventory: copyInventory(c) };
    c.inventory.push({ slotIndex: -1, itemId: item.id, quantity: 1 });
    applyItemStats(c, item);
  }
  c.inventory.forEach((s, i) => { s.slotIndex = i; });
  c.gold -= item.cost;
  const stats = refreshComputedStats(c);
  world.emit('item_purchased', { sourceId: c.id, team: c.team, championId: c.championId, amount: item.cost, message: `${c.name} purchased ${item.name}`, data: { itemId: item.id, category: item.category } });
  world.emit('item_bought', { sourceId: c.id, team: c.team, amount: item.cost, data: { itemId: item.id } });
  return { ok: true, gold: c.gold, inventory: copyInventory(c), stats: { ...stats } };
}

function applyItemStats(c: ChampionState, item: ShopItem): void {
  const st = item.stats;
  const b = c.itemBonuses;
  if (st.ad) { c.ad += st.ad; b.ad += st.ad; }
  if (st.ap) { c.ap += st.ap; b.ap += st.ap; }
  if (st.armor) { c.armor += st.armor; b.armor += st.armor; }
  if (st.mr) { c.mr += st.mr; b.mr += st.mr; }
  if (st.maxHp) { c.maxHp += st.maxHp; c.hp += st.maxHp; b.maxHp += st.maxHp; }
  if (st.maxMana) { c.maxMana += st.maxMana; c.mana += st.maxMana; b.maxMana += st.maxMana; }
  if (st.attackSpeedPct) b.attackSpeedPct += st.attackSpeedPct;
  if (st.adPct) b.adPct = (b.adPct ?? 0) + st.adPct;
  if (st.apPct) b.apPct = (b.apPct ?? 0) + st.apPct;
  if (st.armorPct) b.armorPct = (b.armorPct ?? 0) + st.armorPct;
  if (st.mrPct) b.mrPct = (b.mrPct ?? 0) + st.mrPct;
  if (st.maxHpPct) b.maxHpPct = (b.maxHpPct ?? 0) + st.maxHpPct;
  if (st.moveSpeedPct) b.moveSpeedPct = (b.moveSpeedPct ?? 0) + st.moveSpeedPct;
  if (st.moveSpeed) b.moveSpeed += st.moveSpeed;
  if (st.armorPenPct) b.armorPenPct = 1 - (1 - b.armorPenPct) * (1 - st.armorPenPct);
  if (st.magicPenPct) b.magicPenPct = 1 - (1 - b.magicPenPct) * (1 - st.magicPenPct);
  if (st.lifestealPct) b.lifestealPct += st.lifestealPct;
  if (st.omnivampPct) b.omnivampPct += st.omnivampPct;
  if (st.hpRegen) b.hpRegen += st.hpRegen;
  if (st.manaRegen) b.manaRegen += st.manaRegen;
  if (item.passive?.id === 'ramp_attack_speed') b.rampPassive = true;
}

/**
 * Use a potion from a dedicated potion slot: 0 = Health Potion, 1 = Mana Potion.
 * (Item slots 0..5 hold equipment only and are not consumable.)
 */
export function useConsumable(world: World, c: ChampionState, slotIndex: number): UseResult {
  if (!c.potionSlots) c.potionSlots = emptyPotionSlots();
  const slot = c.potionSlots[slotIndex];
  if (!slot || slot.quantity <= 0) return { ok: false, reason: 'empty_slot' };
  const item = getItemById(slot.itemId);
  if (!item || !item.consumable || !item.use) return { ok: false, reason: 'not_consumable', itemId: slot.itemId };
  if (!c.alive) return { ok: false, reason: 'dead', itemId: slot.itemId };
  const u = item.use;
  if (u.healInstant) world.heal(c.id, u.healInstant, c.id);
  const heal = (u.healOverTime ?? 0) + (u.healOverTimePct ?? 0) * c.maxHp;
  if (heal > 0) {
    c.activePotionEffects = c.activePotionEffects.filter((p) => !(p.itemId === item.id && p.kind === 'health'));
    c.activePotionEffects.push({ itemId: item.id, kind: 'health', remaining: u.duration, remainingAmount: heal, duration: u.duration });
  }
  const mana = (u.manaOverTime ?? 0) + (u.manaOverTimePct ?? 0) * c.maxMana;
  if (mana > 0) {
    c.activePotionEffects = c.activePotionEffects.filter((p) => !(p.itemId === item.id && p.kind === 'mana'));
    c.activePotionEffects.push({ itemId: item.id, kind: 'mana', remaining: u.duration, remainingAmount: mana, duration: u.duration });
  }
  slot.quantity -= 1;
  const itemId = slot.itemId;
  world.emit('consumable_used', { sourceId: c.id, team: c.team, championId: c.championId, message: `${c.name} used ${item.name}`, data: { itemId, slotIndex, remaining: slot.quantity, potionSlot: true } });
  return { ok: true, itemId, remaining: slot.quantity };
}

/** Use a potion by kind ('health' | 'mana'). */
export function usePotion(world: World, c: ChampionState, kind: 'health' | 'mana'): UseResult {
  return useConsumable(world, c, kind === 'mana' ? 1 : 0);
}

/** Per-tick item timers: potion HoTs, item regen, ramp stack decay. */
export function updateItemTimers(world: World, c: ChampionState, dt: number): void {
  if (!c.alive) {
    c.activePotionEffects = [];
    c.rampAttackSpeedStacks = 0;
    return;
  }
  const b = c.itemBonuses;
  if (b.hpRegen > 0) c.hp = Math.min(c.maxHp, c.hp + b.hpRegen * dt);
  if (b.manaRegen > 0) c.mana = Math.min(c.maxMana, c.mana + b.manaRegen * dt);
  for (const p of c.activePotionEffects) {
    if (p.remaining <= 0) continue;
    const step = Math.min(dt, p.remaining);
    const amt = p.remaining > 0 ? (p.remainingAmount * step) / p.remaining : p.remainingAmount;
    if (p.kind === 'health') world.heal(c.id, amt, c.id);
    else c.mana = Math.min(c.maxMana, c.mana + amt);
    p.remainingAmount -= amt;
    p.remaining -= step;
  }
  c.activePotionEffects = c.activePotionEffects.filter((p) => p.remaining > 1e-6);

  c.timeSinceAttack += dt;
  if (c.rampAttackSpeedStacks > 0 && c.timeSinceAttack > 4) c.rampAttackSpeedStacks = 0;
  refreshComputedStats(c);
}
