/**
 * CONVOY RIFT — League-style in-game Item Shop modal + item catalog bridge.
 *
 * Art & UI Director owned module. It reads Lead Gameplay Engineer's item catalog,
 * inventory and shop methods through duck-typed hooks (see `resolveItemCatalog`,
 * `readInventory`, `buyItemForPlayer`, `useSlotForPlayer`). When gameplay has not
 * exposed those hooks yet, a local fallback inventory keeps the shop fully playable:
 * gold is deducted from the champion, stats are applied, potions heal over time.
 */
import { escapeHtml } from './ChampionSelect';
import { getShopItems, SHOP_ITEMS } from '../data/items';

export type ShopCategory = 'offense' | 'defense' | 'potions';
export type ShopTab = 'all' | ShopCategory;

export interface ShopItemStats {
  attackSpeed?: number;
  hp?: number;
  ap?: number;
  ad?: number;
  armor?: number;
  mr?: number;
  defense?: number;
  piercing?: number;
  magicPiercing?: number;
  moveSpeed?: number;
  sustain?: number;
  omnivamp?: number;
  maxMana?: number;
  hpRegen?: number;
  manaRegen?: number;
  rampAttackSpeed?: number;
  heal?: number;
  manaRestore?: number;
  [key: string]: number | undefined;
}

export interface ShopItemDef {
  id: string;
  name: string;
  cost: number;
  category: ShopCategory;
  icon: string;
  description: string;
  stats: ShopItemStats;
  passive?: string;
  consumable?: boolean;
  maxStack?: number;
  /** Short label for the 6-slot bar. */
  abbr: string;
  color: string;
}

export interface InventorySlotView {
  itemId: string | null;
  count: number;
  cooldown?: number;
  maxCooldown?: number;
  active?: boolean;
}

export interface RampStacksView {
  stacks: number;
  maxStacks: number;
  remaining: number;
  duration: number;
}

export interface ShopViewModel {
  gold: number;
  slots: InventorySlotView[];
  items: ShopItemDef[];
  alive: boolean;
  ramp: RampStacksView;
  stealthed: boolean;
  /** Dedicated potion slots [Health, Mana]; undefined when gameplay has no potion slots. */
  potionSlots?: InventorySlotView[];
  /** Live champion stats used to preview percentage item bonuses for this champion. */
  champ?: { role?: string; ad: number; ap: number; armor: number; mr: number; maxHp: number };
}

export const INVENTORY_SIZE = 6;
export const POTION_MAX_STACK = 5;
/** Matches overdrive_capacitor passive.maxStacks in src/data/items.ts. */
export const RAMP_MAX_STACKS = 8;
/** Matches overdrive_capacitor passive.decayAfterSec in src/data/items.ts. */
export const RAMP_DURATION = 4;

/** Fallback catalog used until Lead Gameplay Engineer ships an item catalog. */
export const FALLBACK_ITEMS: ShopItemDef[] = [
  { id: 'swift_daggers', name: 'Swift Daggers', cost: 300, category: 'offense', icon: '🗡', abbr: 'SD', color: '#f2c14e',
    stats: { attackSpeed: 0.18 }, description: 'Light twin blades that quicken every swing.', passive: '+18% Attack Speed' },
  { id: 'arcane_codex', name: 'Arcane Codex', cost: 435, category: 'offense', icon: '📘', abbr: 'AC', color: '#7aa2ff',
    stats: { ap: 30 }, description: 'A tome humming with rift energy.', passive: '+30 Ability Power' },
  { id: 'piercing_lance', name: 'Piercing Lance', cost: 500, category: 'offense', icon: '➶', abbr: 'PL', color: '#ff8a5c',
    stats: { ad: 15, piercing: 0.2 }, description: 'A barbed lance tip that punches through armour.', passive: '+15 Attack Damage · 20% Piercing Damage (ignores armor/MR)' },
  { id: 'gale_boots', name: 'Gale Boots', cost: 300, category: 'offense', icon: '👢', abbr: 'GB', color: '#9be7d8',
    stats: { moveSpeed: 0.45 }, description: 'Wind-stitched boots for rapid rotations between lanes.', passive: '+0.45 Movement Speed' },
  { id: 'rampage_cleaver', name: 'Rampage Cleaver', cost: 650, category: 'offense', icon: '🪓', abbr: 'RC', color: '#ff5f7a',
    stats: { ad: 20, rampAttackSpeed: 0.06 }, description: 'Each landed hit builds momentum.',
    passive: 'Ramp-Up: basic attacks grant +6% Attack Speed for 3s, stacking up to 6 times.' },
  { id: 'vitality_plate', name: 'Vitality Plate', cost: 400, category: 'defense', icon: '🛡', abbr: 'VP', color: '#6fdc8c',
    stats: { hp: 200 }, description: 'Reinforced plating for front-line brawlers.', passive: '+200 Health' },
  { id: 'warden_mail', name: 'Warden Mail', cost: 450, category: 'defense', icon: '⛨', abbr: 'WM', color: '#c9b27a',
    stats: { armor: 25, mr: 15, defense: 25 }, description: 'Layered mail that shrugs off blades and spells.', passive: '+25 Armor · +15 Magic Resist' },
  { id: 'bloodvial_charm', name: 'Bloodvial Charm', cost: 550, category: 'defense', icon: '🩸', abbr: 'BC', color: '#e0556b',
    stats: { ad: 10, sustain: 0.1 }, description: 'Drinks a share of the damage you deal.', passive: '+10% Damage Sustain (life steal) · +10 Attack Damage' },
  { id: 'healing_potion', name: 'Healing Potion', cost: 50, category: 'potions', icon: '❤', abbr: 'HP', color: '#ff5d6c',
    stats: { heal: 150 }, consumable: true, maxStack: POTION_MAX_STACK, description: 'Restores health over 12 seconds.', passive: 'Consumable · restores 150 Health over 12s' },
  { id: 'mana_potion', name: 'Mana Potion', cost: 50, category: 'potions', icon: '💧', abbr: 'MP', color: '#4aa8ff',
    stats: { manaRestore: 120 }, consumable: true, maxStack: POTION_MAX_STACK, description: 'Restores mana over 12 seconds.', passive: 'Consumable · restores 120 Mana over 12s' },
];

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => !!v && typeof v === 'object';
const num = (...vals: unknown[]): number | undefined => {
  for (const v of vals) if (typeof v === 'number' && Number.isFinite(v)) return v;
  return undefined;
};
const str = (...vals: unknown[]): string | undefined => {
  for (const v of vals) if (typeof v === 'string' && v.length) return v;
  return undefined;
};

function callFn(owner: unknown, names: string[], ...args: unknown[]): { called: boolean; result: unknown } {
  if (!isRec(owner)) return { called: false, result: undefined };
  for (const n of names) {
    const f = owner[n];
    if (typeof f === 'function') {
      try { return { called: true, result: (f as (...a: unknown[]) => unknown).apply(owner, args) }; }
      catch { return { called: true, result: false }; }
    }
  }
  return { called: false, result: undefined };
}

// ------------------------------------------------------------------ catalog

function normalizeCategory(raw: unknown, item: Rec): ShopCategory {
  const s = String(raw ?? '').toLowerCase();
  if (s.includes('potion') || s.includes('consum')) return 'potions';
  if (s === 'health' || s.includes('defen') || s.includes('sustain') || s.includes('tank')) return 'defense';
  if (s.includes('offen') || s.includes('attack') || s.includes('damage')) return 'offense';
  if (item.consumable === true || item.isPotion === true) return 'potions';
  return 'offense';
}

const STAT_ALIASES: Record<keyof ShopItemStats & string, string[]> = {
  attackSpeed: ['attackSpeed', 'attackSpeedPct', 'as', 'attack_speed'],
  adPct: ['adPct'], apPct: ['apPct'], armorPct: ['armorPct'], mrPct: ['mrPct'], maxHpPct: ['maxHpPct'], moveSpeedPct: ['moveSpeedPct'],
  hp: ['hp', 'health', 'maxHp'],
  maxMana: ['maxMana'],
  hpRegen: ['hpRegen'],
  manaRegen: ['manaRegen'],
  omnivamp: ['omnivampPct', 'omnivamp'],
  magicPiercing: ['magicPenPct', 'magicPen'],
  ap: ['ap', 'abilityPower', 'ability_power'],
  ad: ['ad', 'attackDamage', 'attack_damage'],
  armor: ['armor', 'armour'],
  mr: ['mr', 'magicResist', 'magic_resist'],
  defense: ['defense', 'defence'],
  piercing: ['piercing', 'piercingDamage', 'armorPenPct', 'armorPen', 'armorPenetration', 'lethality'],
  moveSpeed: ['moveSpeed', 'movementSpeed', 'ms', 'movement_speed'],
  sustain: ['sustain', 'damageSustain', 'lifestealPct', 'lifesteal', 'lifeSteal'],
  rampAttackSpeed: ['rampAttackSpeed', 'rampUpAttackSpeed', 'onHitAttackSpeed'],
  heal: ['heal', 'healing', 'healAmount'],
  manaRestore: ['manaRestore', 'mana', 'manaAmount'],
};

function normalizeStats(raw: unknown): ShopItemStats {
  const out: ShopItemStats = {};
  if (!isRec(raw)) return out;
  for (const [key, aliases] of Object.entries(STAT_ALIASES)) {
    const v = num(...aliases.map(a => raw[a]));
    if (v !== undefined) out[key] = v;
  }
  return out;
}

function normalizeItem(raw: unknown, index: number): ShopItemDef | null {
  if (typeof raw === 'string') {
    const known = FALLBACK_ITEMS.find(i => i.id === raw);
    return known ? { ...known } : null;
  }
  if (!isRec(raw)) return null;
  const id = str(raw.id, raw.key, raw.itemId) ?? ('item_' + index);
  const known = FALLBACK_ITEMS.find(i => i.id === id);
  const name = str(raw.name, raw.title) ?? known?.name ?? id;
  const stats = { ...(known?.stats ?? {}), ...normalizeStats(raw.stats ?? raw) };
  const category = normalizeCategory(raw.category ?? raw.type ?? raw.kind, raw);
  const consumable = raw.consumable === true || category === 'potions' || !!known?.consumable;
  const passiveObj = isRec(raw.passive) ? raw.passive : null;
  if (passiveObj && num(passiveObj.perStackPct) !== undefined) stats.rampAttackSpeed = num(passiveObj.perStackPct);
  if (isRec(raw.use)) {
    const heal = (num(raw.use.healInstant) ?? 0) + (num(raw.use.healOverTime) ?? 0);
    if (heal > 0) stats.heal = heal;
    const hpct = num(raw.use.healOverTimePct);
    if (hpct) stats.healPct = hpct;
    const mpct = num(raw.use.manaOverTimePct);
    if (mpct) stats.manaPct = mpct;
    const mana = num(raw.use.manaOverTime, raw.use.manaInstant);
    if (mana) stats.manaRestore = mana;
  }
  const rawIcon = str(raw.icon, raw.emoji);
  const icon = rawIcon && !/[\/.]/.test(rawIcon) ? rawIcon : known?.icon ?? CATEGORY_GLYPHS[String(raw.category ?? '')] ?? '◆';
  return {
    id,
    name,
    cost: num(raw.cost, raw.gold, raw.price, raw.goldCost) ?? known?.cost ?? 0,
    category: consumable ? 'potions' : category,
    icon,
    description: str(raw.description, raw.desc, raw.tooltip) ?? known?.description ?? '',
    stats,
    passive: str(raw.passive, passiveObj?.description, raw.passiveDescription, raw.active) ?? (str(raw.description) ? undefined : known?.passive),
    consumable,
    maxStack: num(raw.maxStack, raw.stackSize, raw.maxStacks) ?? (consumable ? POTION_MAX_STACK : undefined),
    abbr: str(raw.abbr, raw.short) ?? known?.abbr ?? name.replace(/[^A-Za-z ]/g, '').split(/\s+/).map(w => w[0] ?? '').join('').slice(0, 2).toUpperCase(),
    color: str(raw.color) ?? known?.color ?? '#c8aa6e',
  };
}

const CATEGORY_GLYPHS: Record<string, string> = {
  attack_speed: '🗡', health: '🛡', ability_power: '📘', defense: '⛨', penetration: '➶',
  movement: '👢', sustain: '🩸', ramp_attack_speed: '⚡', consumable: '🧪',
};

const CATALOG_KEYS = ['itemCatalog', 'items', 'shopItems', 'ITEM_CATALOG', 'ITEMS', 'catalog', 'shopCatalog'];

/**
 * Finds Lead Gameplay Engineer's item catalog on the match engine, its world, or a
 * module namespace. Accepts arrays or id-keyed records. Falls back to FALLBACK_ITEMS.
 */
export function resolveItemCatalog(...sources: unknown[]): { items: ShopItemDef[]; source: string } {
  for (const src of sources) {
    if (!src) continue;
    const candidates: [string, unknown][] = [];
    if (Array.isArray(src)) candidates.push(['array', src]);
    if (isRec(src)) {
      for (const k of CATALOG_KEYS) if (src[k] !== undefined) candidates.push([k, src[k]]);
      for (const nested of ['world', 'shop', 'data']) {
        const n = src[nested];
        if (isRec(n)) for (const k of CATALOG_KEYS) if (n[k] !== undefined) candidates.push([nested + '.' + k, n[k]]);
      }
      for (const getter of ['getItemCatalog', 'getShopItems', 'getItems']) {
        const r = callFn(src, [getter]);
        if (r.called && r.result) candidates.push([getter + '()', r.result]);
      }
    }
    for (const [label, c] of candidates) {
      let list: unknown[] | null = null;
      if (Array.isArray(c)) list = c;
      else if (isRec(c)) list = Object.entries(c).map(([k, v]) => (isRec(v) && v.id === undefined ? { ...v, id: k } : v));
      else if (c instanceof Map) list = Array.from(c.values());
      if (!list) continue;
      const items = list.map(normalizeItem).filter((i): i is ShopItemDef => !!i);
      // Guard against unrelated "items" arrays (e.g. DOM-like lists).
      if (items.length && items.some(i => i.cost > 0 || Object.keys(i.stats).length)) return { items, source: label };
    }
  }
  const shipped = resolveItemCatalog.fromShipped();
  if (shipped.length) return { items: shipped, source: 'data/items:SHOP_ITEMS' };
  return { items: FALLBACK_ITEMS.map(i => ({ ...i })), source: 'fallback' };
}

resolveItemCatalog.fromShipped = (): ShopItemDef[] => {
  try {
    const list: unknown = typeof getShopItems === 'function' ? getShopItems() : SHOP_ITEMS;
    if (!Array.isArray(list)) return [];
    return list.map(normalizeItem).filter((i): i is ShopItemDef => !!i);
  } catch { return []; }
};

export function statPills(item: ShopItemDef): string[] {
  const s = item.stats;
  const pills: string[] = [];
  const pct = (v: number) => (Math.abs(v) <= 1 ? Math.round(v * 100) + '%' : String(v));
  if (s.adPct) pills.push('+' + pct(s.adPct) + ' Attack Damage');
  if (s.apPct) pills.push('+' + pct(s.apPct) + ' Ability Power');
  if (s.armorPct) pills.push('+' + pct(s.armorPct) + ' Armor');
  if (s.mrPct) pills.push('+' + pct(s.mrPct) + ' Magic Resist');
  if (s.maxHpPct) pills.push('+' + pct(s.maxHpPct) + ' Max HP');
  if (s.moveSpeedPct) pills.push('+' + pct(s.moveSpeedPct) + ' Move Speed');
  if (s.ad) pills.push('+' + s.ad + ' Attack Damage');
  if (s.attackSpeed) pills.push('+' + pct(s.attackSpeed) + ' Attack Speed');
  if (s.ap) pills.push('+' + s.ap + ' Ability Power');
  if (s.piercing) pills.push('+' + pct(s.piercing) + ' Piercing Damage');
  if (s.moveSpeed) pills.push('+' + (s.moveSpeed <= 1 && s.moveSpeed > 0 ? pct(s.moveSpeed) : s.moveSpeed) + ' Movement Speed');
  if (s.hp) pills.push('+' + s.hp + ' Health');
  if (s.maxMana) pills.push('+' + s.maxMana + ' Mana');
  if (s.magicPiercing) pills.push('+' + pct(s.magicPiercing) + ' Magic Penetration');
  if (s.armor) pills.push('+' + s.armor + ' Armor');
  if (s.mr) pills.push('+' + s.mr + ' Magic Resist');
  if (s.defense && !s.armor) pills.push('+' + s.defense + ' Defense');
  if (s.sustain) pills.push('+' + pct(s.sustain) + ' Lifesteal');
  if (s.omnivamp) pills.push('+' + pct(s.omnivamp) + ' Omnivamp');
  if (s.hpRegen) pills.push('+' + s.hpRegen + ' HP Regen / s');
  if (s.manaRegen) pills.push('+' + s.manaRegen + ' Mana Regen / s');
  if (s.rampAttackSpeed) pills.push('Ramp-Up +' + pct(s.rampAttackSpeed) + ' AS / hit');
  if (s.healPct) pills.push('Restores ' + pct(s.healPct) + ' Max HP over 6s');
  else if (s.heal) pills.push('Restores ' + s.heal + ' Health');
  if (s.manaPct) pills.push('Restores ' + pct(s.manaPct) + ' Max Mana over 6s');
  else if (s.manaRestore) pills.push('Restores ' + s.manaRestore + ' Mana');
  return pills;
}

// ------------------------------------------------------------------ inventory

interface LocalSlot { id: string; count: number }
interface LocalInv {
  slots: (LocalSlot | null)[];
  rampStacks: number;
  rampTimer: number;
  hot: { kind: 'hp' | 'mana'; remaining: number; perSecond: number }[];
}
const localInvs = new WeakMap<object, LocalInv>();

function localInv(player: object): LocalInv {
  let inv = localInvs.get(player);
  if (!inv) {
    inv = { slots: Array.from({ length: INVENTORY_SIZE }, () => null), rampStacks: 0, rampTimer: 0, hot: [] };
    localInvs.set(player, inv);
  }
  return inv;
}

const INV_KEYS = ['inventory', 'itemSlots', 'items', 'inventorySlots'];

function gameplayInventory(player: unknown): unknown[] | null {
  if (!isRec(player)) return null;
  for (const k of INV_KEYS) {
    const v = player[k];
    if (Array.isArray(v)) return v;
  }
  return null;
}

function slotFromRaw(raw: unknown): InventorySlotView {
  if (!raw) return { itemId: null, count: 0 };
  if (typeof raw === 'string') return { itemId: raw, count: 1 };
  if (isRec(raw)) {
    const id = str(raw.id, raw.itemId, raw.item, raw.key) ?? (isRec(raw.def) ? str(raw.def.id) : undefined) ?? null;
    if (!id) return { itemId: null, count: 0 };
    return {
      itemId: id,
      count: num(raw.quantity, raw.count, raw.stacks, raw.charges, raw.stack) ?? 1,
      cooldown: num(raw.cooldown, raw.cooldownRemaining),
      maxCooldown: num(raw.maxCooldown),
      active: raw.active === true,
    };
  }
  return { itemId: null, count: 0 };
}

export function readInventory(player: unknown): InventorySlotView[] {
  const gp = gameplayInventory(player);
  const out: InventorySlotView[] = [];
  if (gp) {
    for (let i = 0; i < INVENTORY_SIZE; i++) out.push({ itemId: null, count: 0 });
    let next = 0;
    for (const raw of gp) {
      const view = slotFromRaw(raw);
      let idx = isRec(raw) && typeof raw.slotIndex === 'number' && raw.slotIndex >= 0 ? raw.slotIndex : next;
      if (idx >= INVENTORY_SIZE) idx = next;
      if (view.itemId && !out[idx].itemId) out[idx] = view;
      next = Math.max(next, idx) + 1;
    }
    if (isRec(player) && Array.isArray(player.activePotionEffects)) {
      for (const eff of player.activePotionEffects) {
        if (!isRec(eff)) continue;
        const slot = out.find(s => s.itemId === eff.itemId);
        if (slot) { slot.active = true; slot.cooldown = num(eff.remaining); slot.maxCooldown = num(eff.duration); }
      }
    }
    return out;
  }
  if (isRec(player)) {
    const inv = localInv(player);
    for (let i = 0; i < INVENTORY_SIZE; i++) {
      const s = inv.slots[i];
      out.push(s ? { itemId: s.id, count: s.count } : { itemId: null, count: 0 });
    }
    return out;
  }
  for (let i = 0; i < INVENTORY_SIZE; i++) out.push({ itemId: null, count: 0 });
  return out;
}

function rampPassiveFromCatalog(): { max: number; decay: number } | null {
  try {
    const raw = (SHOP_ITEMS as readonly unknown[]).find(i => isRec(i) && isRec(i.passive) && i.passive.id === 'ramp_attack_speed');
    if (isRec(raw) && isRec(raw.passive)) {
      return { max: num(raw.passive.maxStacks) ?? RAMP_MAX_STACKS, decay: num(raw.passive.decayAfterSec) ?? RAMP_DURATION };
    }
  } catch { /* catalog unavailable */ }
  return null;
}

export function readRampStacks(player: unknown, items: ShopItemDef[]): RampStacksView {
  const base = { stacks: 0, maxStacks: RAMP_MAX_STACKS, remaining: 0, duration: RAMP_DURATION };
  if (!isRec(player)) return base;
  const stacks = num(player.rampAttackSpeedStacks, player.rampStacks, player.attackSpeedStacks, player.onHitStacks, player.rampUpStacks, player.itemAttackSpeedStacks);
  if (stacks !== undefined) {
    const duration = num(player.rampStackDuration, player.attackSpeedStackDuration) ?? rampPassiveFromCatalog()?.decay ?? RAMP_DURATION;
    const since = num(player.timeSinceAttack);
    const remaining = num(player.rampStackTimer, player.rampDecay, player.attackSpeedStackTimer, player.rampStacksRemaining) ??
      (since !== undefined ? Math.max(0, duration - since) : duration);
    return { stacks, maxStacks: num(player.rampMaxStacks, player.maxAttackSpeedStacks) ?? rampPassiveFromCatalog()?.max ?? RAMP_MAX_STACKS, remaining, duration };
  }
  const inv = localInvs.get(player);
  if (!inv) return base;
  void items;
  return { ...base, stacks: inv.rampStacks, remaining: inv.rampTimer };
}

const BUSH_STEALTH_KEYS = ['stealthed', 'inBush', 'isInBush', 'insideBush', 'inBrush', 'hiddenInBush', 'bushStealthed', 'isStealthedInBush'];

/** True when the local player is hidden in a bush, preferring gameplay flags. */
export function readPlayerStealthed(player: unknown, geometricFallback = false): boolean {
  if (!isRec(player)) return false;
  if (player.alive === false) return false;
  for (const k of BUSH_STEALTH_KEYS) if (typeof player[k] === 'boolean') return player[k] as boolean;
  if (typeof player.inBushId === 'string') return true;
  if (typeof player.bushId === 'string' || typeof player.bushId === 'number') return true;
  if (player.bushId === null) return false;
  return geometricFallback;
}

function ownsRampItem(player: unknown, items: ShopItemDef[]): boolean {
  const rampIds = new Set(items.filter(i => i.stats.rampAttackSpeed || /ramp/i.test(i.passive ?? '')).map(i => i.id));
  return readInventory(player).some(s => s.itemId && rampIds.has(s.itemId));
}

/** Fallback on-hit ramp stacks (no-op when gameplay exposes its own stack field). */
export function noteFallbackAttack(player: unknown, items: ShopItemDef[]): void {
  if (!isRec(player)) return;
  if (num(player.rampStacks, player.attackSpeedStacks, player.onHitStacks, player.rampUpStacks) !== undefined) return;
  if (gameplayInventory(player)) return;
  if (!ownsRampItem(player, items)) return;
  const inv = localInv(player);
  inv.rampStacks = Math.min(RAMP_MAX_STACKS, inv.rampStacks + 1);
  inv.rampTimer = RAMP_DURATION;
}

function applyStats(player: Rec, item: ShopItemDef, sign: number): void {
  const s = item.stats;
  const add = (k: string, v: number | undefined) => { if (v && typeof player[k] === 'number') player[k] = (player[k] as number) + sign * v; };
  add('ad', s.ad);
  add('ap', s.ap);
  add('armor', s.armor ?? (s.defense && !s.mr ? s.defense : undefined));
  add('mr', s.mr);
  if (s.attackSpeed && typeof player.attackSpeed === 'number') player.attackSpeed = (player.attackSpeed as number) * (sign > 0 ? 1 + s.attackSpeed : 1 / (1 + s.attackSpeed));
  add('moveSpeed', s.moveSpeed);
  if (s.hp) {
    add('maxHp', s.hp);
    if (sign > 0 && typeof player.hp === 'number') player.hp = (player.hp as number) + s.hp;
  }
}

export interface ShopActionResult { ok: boolean; reason?: string; source: 'gameplay' | 'fallback' }

export function buyItemForPlayer(match: unknown, player: unknown, itemId: string, items: ShopItemDef[]): ShopActionResult {
  const item = items.find(i => i.id === itemId);
  if (!isRec(player)) return { ok: false, reason: 'No champion', source: 'fallback' };
  if (player.alive === false) return { ok: false, reason: 'Cannot shop while defeated', source: 'fallback' };
  const gp = callFn(match, ['buyItem', 'purchaseItem', 'buyShopItem', 'shopBuy'], itemId);
  if (!gp.called && isRec(match)) {
    const nested = callFn(match.shop, ['buy', 'buyItem', 'purchase'], itemId);
    if (nested.called) { gp.called = true; gp.result = nested.result; }
  }
  if (gp.called) {
    const r = gp.result;
    const ok = r === undefined ? true : isRec(r) ? r.ok !== false && r.success !== false : !!r;
    return { ok, reason: ok ? undefined : (isRec(r) ? str(r.reason) : undefined) ?? 'Purchase failed', source: 'gameplay' };
  }
  if (!item) return { ok: false, reason: 'Unknown item', source: 'fallback' };
  const gold = num(player.gold) ?? 0;
  if (gold < item.cost) return { ok: false, reason: 'Not enough gold', source: 'fallback' };
  const inv = localInv(player);
  if (item.consumable) {
    const existing = inv.slots.find(s => s && s.id === item.id);
    if (existing) {
      if (existing.count >= (item.maxStack ?? POTION_MAX_STACK)) return { ok: false, reason: 'Max stack reached', source: 'fallback' };
      existing.count++;
    } else {
      const free = inv.slots.indexOf(null);
      if (free < 0) return { ok: false, reason: 'Inventory full', source: 'fallback' };
      inv.slots[free] = { id: item.id, count: 1 };
    }
  } else {
    if (inv.slots.some(s => s && s.id === item.id)) return { ok: false, reason: 'Already owned', source: 'fallback' };
    const free = inv.slots.indexOf(null);
    if (free < 0) return { ok: false, reason: 'Inventory full', source: 'fallback' };
    inv.slots[free] = { id: item.id, count: 1 };
    applyStats(player, item, 1);
  }
  player.gold = gold - item.cost;
  return { ok: true, source: 'fallback' };
}

/** Uses inventory slot `slotIndex` (0-based). `hotkey` is the 1-6 label. */
export function useSlotForPlayer(match: unknown, player: unknown, slotIndex: number, items: ShopItemDef[]): ShopActionResult {
  if (!isRec(player)) return { ok: false, reason: 'No champion', source: 'fallback' };
  const gp = callFn(match, ['useConsumable', 'useItemSlot', 'useItem', 'activateItemSlot', 'activateItem'], slotIndex);
  if (gp.called) {
    const r = gp.result;
    const ok = r === undefined ? true : isRec(r) ? r.ok !== false : !!r;
    return { ok, source: 'gameplay' };
  }
  if (gameplayInventory(player)) return { ok: false, reason: 'Item use not wired', source: 'gameplay' };
  const inv = localInv(player);
  const slot = inv.slots[slotIndex];
  if (!slot) return { ok: false, reason: 'Empty slot', source: 'fallback' };
  const item = items.find(i => i.id === slot.id);
  if (!item?.consumable) return { ok: false, reason: 'Passive item', source: 'fallback' };
  if (player.alive === false) return { ok: false, reason: 'Defeated', source: 'fallback' };
  if (item.stats.heal) inv.hot.push({ kind: 'hp', remaining: 12, perSecond: item.stats.heal / 12 });
  if (item.stats.manaRestore) inv.hot.push({ kind: 'mana', remaining: 12, perSecond: item.stats.manaRestore / 12 });
  slot.count--;
  if (slot.count <= 0) inv.slots[slotIndex] = null;
  return { ok: true, source: 'fallback' };
}

/** Advances fallback potion heal-over-time and ramp stack decay. */
export function tickFallbackInventory(player: unknown, dt: number): void {
  if (!isRec(player)) return;
  const inv = localInvs.get(player);
  if (!inv) return;
  if (inv.rampStacks > 0) {
    inv.rampTimer -= dt;
    if (inv.rampTimer <= 0) { inv.rampStacks = 0; inv.rampTimer = 0; }
  }
  if (player.alive === false) { inv.hot.length = 0; return; }
  for (let i = inv.hot.length - 1; i >= 0; i--) {
    const h = inv.hot[i];
    const step = Math.min(dt, h.remaining);
    h.remaining -= step;
    if (h.kind === 'hp' && typeof player.hp === 'number' && typeof player.maxHp === 'number') {
      player.hp = Math.min(player.maxHp as number, (player.hp as number) + h.perSecond * step);
    } else if (h.kind === 'mana' && typeof player.mana === 'number' && typeof player.maxMana === 'number') {
      player.mana = Math.min(player.maxMana as number, (player.mana as number) + h.perSecond * step);
    }
    if (h.remaining <= 0) inv.hot.splice(i, 1);
  }
}

export function readPotionSlots(player: unknown): InventorySlotView[] | undefined {
  if (!isRec(player) || !Array.isArray(player.potionSlots)) return undefined;
  const out: InventorySlotView[] = [];
  for (let i = 0; i < 2; i++) {
    const raw = player.potionSlots[i];
    const v = slotFromRaw(raw);
    out.push({ itemId: v.itemId ?? (i === 0 ? 'health_potion' : 'mana_potion'), count: isRec(raw) ? (num(raw.quantity, raw.count) ?? 0) : 0 });
  }
  if (Array.isArray(player.activePotionEffects)) {
    for (const eff of player.activePotionEffects) {
      if (!isRec(eff)) continue;
      const slot = out.find(s => s.itemId === eff.itemId);
      if (slot) { slot.active = true; slot.cooldown = num(eff.remaining); slot.maxCooldown = num(eff.duration); }
    }
  }
  return out;
}

function readChampStats(player: unknown): ShopViewModel['champ'] {
  if (!isRec(player)) return undefined;
  const b = isRec(player.itemBonuses) ? player.itemBonuses : {};
  const ap = isRec(b.applied) ? b.applied : {};
  const base = (live: unknown, applied: unknown) => (num(live) ?? 0) - (num(applied) ?? 0);
  return {
    role: str(player.role),
    ad: base(player.ad, ap.ad), ap: base(player.ap, ap.ap), armor: base(player.armor, ap.armor),
    mr: base(player.mr, ap.mr), maxHp: base(player.maxHp, ap.maxHp),
  };
}

/** Live bonus text for percentage items on the current champion. */
export function livePercentText(item: ShopItemDef, champ: ShopViewModel['champ']): string {
  if (!champ) return '';
  const s = item.stats;
  const parts: string[] = [];
  const f = (v: number) => (Math.round(v * 10) / 10).toString();
  if (s.adPct) parts.push('+' + f(champ.ad * s.adPct) + ' AD');
  if (s.apPct) parts.push('+' + f(champ.ap * s.apPct) + ' AP');
  if (s.armorPct) parts.push('+' + f(champ.armor * s.armorPct) + ' Armor');
  if (s.mrPct) parts.push('+' + f(champ.mr * s.mrPct) + ' MR');
  if (s.maxHpPct) parts.push('+' + f(champ.maxHp * s.maxHpPct) + ' HP');
  if (s.moveSpeedPct) parts.push('+' + Math.round(s.moveSpeedPct * 100) + '% of base Move Speed');
  return parts.length ? 'For your champion' + (champ.role ? ' (' + champ.role + ')' : '') + ': ' + parts.join(', ') : '';
}

export function buildShopView(player: unknown, items: ShopItemDef[], geometricStealth = false): ShopViewModel {
  const p = isRec(player) ? player : {};
  return {
    gold: Math.floor(num(p.gold) ?? 0),
    slots: readInventory(player),
    items,
    alive: p.alive !== false,
    ramp: readRampStacks(player, items),
    stealthed: readPlayerStealthed(player, geometricStealth),
    potionSlots: readPotionSlots(player),
    champ: readChampStats(player),
  };
}

/** Why a purchase is blocked, or null when buyable. */
export function buyBlockReason(item: ShopItemDef, vm: ShopViewModel): string | null {
  if (!vm.alive) return 'Defeated';
  if (vm.gold < item.cost) return 'Not enough gold';
  if (item.consumable) {
    const pots = vm.potionSlots;
    if (pots) {
      const ps = pots[item.id === 'mana_potion' ? 1 : 0];
      return ps && ps.count >= (item.maxStack ?? POTION_MAX_STACK) ? 'Max stack' : null;
    }
    const existing = vm.slots.find(s => s.itemId === item.id);
    if (existing) return existing.count >= (item.maxStack ?? POTION_MAX_STACK) ? 'Max stack' : null;
    return null;
  }
  if (!vm.slots.some(s => !s.itemId)) return 'Inventory full';
  return null;
}

// ------------------------------------------------------------------ modal

export interface ShopModalOptions {
  onBuyItem?: (itemId: string) => void;
  onUseItemSlot?: (slotIndex: number) => void;
  onUsePotionSlot?: (slotIndex: number) => void;
  onClose?: () => void;
}

const TABS: [ShopTab, string][] = [['all', 'All'], ['offense', 'Offense'], ['defense', 'Defense / Sustain'], ['potions', 'Potions']];

export class ShopModal {
  readonly element: HTMLElement;
  private options: ShopModalOptions;
  private tab: ShopTab = 'all';
  private vm: ShopViewModel = { gold: 0, slots: [], items: FALLBACK_ITEMS, alive: true, ramp: { stacks: 0, maxStacks: RAMP_MAX_STACKS, remaining: 0, duration: RAMP_DURATION }, stealthed: false };
  private signature = '';
  private opened = false;
  /** Gamepad navigation highlight (index into visible cards, -1 = none). */
  private navIndex = -1;

  constructor(parent: HTMLElement, options: ShopModalOptions = {}) {
    this.options = options;
    this.element = document.createElement('div');
    this.element.className = 'cr-shop';
    this.element.hidden = true;
    this.element.setAttribute('role', 'dialog');
    this.element.setAttribute('aria-label', 'Item shop');
    parent.appendChild(this.element);
    this.element.addEventListener('click', this.onClick);
    this.element.addEventListener('pointerdown', e => e.stopPropagation());
  }

  get isOpen(): boolean { return this.opened; }

  open(): void {
    this.opened = true;
    this.element.hidden = false;
    this.signature = '';
    this.render();
  }
  close(): void {
    if (!this.opened) return;
    this.opened = false;
    this.element.hidden = true;
    this.options.onClose?.();
  }
  toggle(): void { if (this.opened) this.close(); else this.open(); }

  update(vm: ShopViewModel): void {
    this.vm = vm;
    if (this.opened) this.render();
  }

  private visibleCards(): HTMLElement[] {
    return Array.from(this.element.querySelectorAll<HTMLElement>('.cr-shop-card'));
  }

  private applyNavHighlight(): void {
    const cards = this.visibleCards();
    if (!cards.length) { this.navIndex = -1; return; }
    if (this.navIndex >= cards.length) this.navIndex = cards.length - 1;
    cards.forEach((c, i) => c.classList.toggle('is-nav', i === this.navIndex));
    if (this.navIndex >= 0) cards[this.navIndex].scrollIntoView({ block: 'nearest' });
  }

  /** Move the controller highlight through the visible item grid. */
  navigate(dx: number, dy: number): void {
    if (!this.opened) return;
    const cards = this.visibleCards();
    if (!cards.length) return;
    const grid = this.element.querySelector<HTMLElement>('.cr-shop-grid');
    let cols = 1;
    if (grid) cols = Math.max(1, getComputedStyle(grid).gridTemplateColumns.split(' ').filter(Boolean).length);
    if (this.navIndex < 0) this.navIndex = 0;
    else this.navIndex = Math.max(0, Math.min(cards.length - 1, this.navIndex + dx + dy * cols));
    this.applyNavHighlight();
  }

  /** Buy the highlighted item (controller A). Returns the item id, or null. */
  buyHighlighted(): string | null {
    if (!this.opened) return null;
    const cards = this.visibleCards();
    if (!cards.length) return null;
    if (this.navIndex < 0) { this.navIndex = 0; this.applyNavHighlight(); }
    const btn = cards[this.navIndex]?.querySelector<HTMLButtonElement>('[data-buy]');
    if (!btn || btn.disabled || !btn.dataset.buy) return null;
    this.options.onBuyItem?.(btn.dataset.buy);
    this.signature = '';
    this.render();
    this.applyNavHighlight();
    return btn.dataset.buy;
  }

  destroy(): void {
    this.element.removeEventListener('click', this.onClick);
    this.element.remove();
  }

  private onClick = (e: MouseEvent): void => {
    const t = (e.target as HTMLElement).closest<HTMLElement>('[data-shop-tab],[data-buy],[data-shop-close],[data-shop-slot],[data-shop-potion]');
    if (!t) {
      if (e.target === this.element) this.close();
      return;
    }
    e.stopPropagation();
    if (t.dataset.shopClose !== undefined) { this.close(); return; }
    if (t.dataset.shopTab) { this.tab = t.dataset.shopTab as ShopTab; this.signature = ''; this.render(); return; }
    if (t.dataset.buy) {
      if ((t as HTMLButtonElement).disabled) return;
      this.options.onBuyItem?.(t.dataset.buy);
      this.signature = '';
      return;
    }
    if (t.dataset.shopSlot !== undefined) this.options.onUseItemSlot?.(Number(t.dataset.shopSlot));
    if (t.dataset.shopPotion !== undefined) this.options.onUsePotionSlot?.(Number(t.dataset.shopPotion));
  };

  private render(): void {
    const vm = this.vm;
    const sig = JSON.stringify([this.tab, vm.gold, vm.alive, vm.slots, vm.potionSlots, vm.champ, vm.items.map(i => i.id + i.cost)]);
    if (sig === this.signature) return;
    this.signature = sig;
    const items = vm.items.filter(i => this.tab === 'all' || i.category === this.tab ||
      (this.tab === 'defense' && i.category === 'defense'));
    const cards = items.map(item => {
      const block = buyBlockReason(item, vm);
      const pills = statPills(item).map(p => '<span class="cr-shop-pill">' + escapeHtml(p) + '</span>').join('');
      const owned = vm.slots.find(s => s.itemId === item.id);
      return '<article class="cr-shop-card' + (block ? ' is-blocked' : '') + '" style="--item:' + escapeHtml(item.color) + '">' +
        '<div class="cr-shop-icon" aria-hidden="true">' + escapeHtml(item.icon) + '</div>' +
        '<div class="cr-shop-info"><div class="cr-shop-name">' + escapeHtml(item.name) +
        (owned ? '<small class="cr-shop-owned">' + (item.consumable ? '×' + owned.count : 'OWNED') + '</small>' : '') + '</div>' +
        '<div class="cr-shop-pills">' + pills + '</div>' +
        '<p>' + escapeHtml(item.passive ?? item.description) + '</p>' +
        (livePercentText(item, vm.champ) ? '<div class="cr-shop-live">' + escapeHtml(livePercentText(item, vm.champ)) + '</div>' : '') + '</div>' +
        '<div class="cr-shop-buycol"><div class="cr-shop-cost' + (vm.gold < item.cost ? ' is-poor' : '') + '"><span class="cr-coin">◆</span>' + item.cost + '</div>' +
        '<button type="button" class="cr-shop-buy" data-buy="' + escapeHtml(item.id) + '"' + (block ? ' disabled' : '') + '>' + escapeHtml(block ?? 'Buy') + '</button></div>' +
        '</article>';
    }).join('');
    const potionStrip = (vm.potionSlots ?? [{ itemId: 'health_potion', count: 0 }, { itemId: 'mana_potion', count: 0 }]).map((s, i) => {
      const item = vm.items.find(it => it.id === (i === 0 ? 'health_potion' : 'mana_potion'));
      return '<button type="button" class="cr-shop-slot cr-shop-potion' + (s.count > 0 ? ' filled' : '') + (s.active ? ' is-active' : '') + '" data-shop-potion="' + i + '" title="' + escapeHtml((i === 0 ? 'Health Potion' : 'Mana Potion') + ' x' + s.count) + '"' +
        (item ? ' style="--item:' + escapeHtml(item.color) + '"' : '') + '><kbd>' + (i + 7) + '</kbd><span>' + (i === 0 ? '&#9829;' : '&#10022;') + '</span>' + (s.count > 0 ? '<b>' + s.count + '</b>' : '') + '</button>';
    }).join('');
    const strip = vm.slots.map((s, i) => {
      const item = s.itemId ? vm.items.find(it => it.id === s.itemId) : undefined;
      return '<button type="button" class="cr-shop-slot' + (item ? ' filled' : '') + '" data-shop-slot="' + i + '" title="' + escapeHtml(item?.name ?? 'Empty slot') + '"' +
        (item ? ' style="--item:' + escapeHtml(item.color) + '"' : '') + '><kbd>' + (i + 1) + '</kbd>' +
        (item ? '<span>' + escapeHtml(item.icon) + '</span>' + (item.consumable ? '<b>' + s.count + '</b>' : '') : '') + '</button>';
    }).join('');
    this.element.innerHTML = '<div class="cr-shop-panel">' +
      '<header class="cr-shop-head"><div><div class="cr-eyebrow">CONVOY RIFT ARMORY</div><h2>ITEM SHOP</h2></div>' +
      '<div class="cr-shop-gold"><span class="cr-coin">◆</span><b>' + vm.gold + '</b><small>GOLD</small></div>' +
      '<button type="button" class="cr-shop-close" data-shop-close aria-label="Close shop (Esc)">×</button></header>' +
      '<nav class="cr-shop-tabs">' + TABS.map(([id, label]) => '<button type="button" data-shop-tab="' + id + '" class="' + (this.tab === id ? 'active' : '') + '">' + label + '</button>').join('') + '</nav>' +
      '<div class="cr-shop-grid">' + (cards || '<p class="cr-shop-empty">No items in this category.</p>') + '</div>' +
      '<footer class="cr-shop-foot"><span>INVENTORY</span><div class="cr-shop-slots">' + strip + '</div><span class="cr-shop-potlabel">POTIONS</span><div class="cr-shop-slots cr-shop-potions">' + potionStrip + '</div><small>Press <kbd>P</kbd> or <kbd>Esc</kbd> to close · <kbd>1</kbd>–<kbd>6</kbd> items · <kbd>7</kbd>/<kbd>8</kbd> potions</small></footer>' +
      '</div>';
    if (this.navIndex >= 0) this.applyNavHighlight();
  }
}
