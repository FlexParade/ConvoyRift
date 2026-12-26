/**
 * CONVOY RIFT — In-game item shop catalog.
 * Consumed by src/game (shop engine) and by the UI shop panel.
 */

export type ItemCategory =
  | 'attack_speed'
  | 'health'
  | 'ability_power'
  | 'defense'
  | 'penetration'
  | 'movement'
  | 'sustain'
  | 'ramp_attack_speed'
  | 'consumable';

export interface ItemStats {
  ad?: number;
  ap?: number;
  maxHp?: number;
  maxMana?: number;
  armor?: number;
  mr?: number;
  /** Bonus attack speed as a fraction (0.30 = +30%). */
  attackSpeedPct?: number;
  /** Flat bonus move speed in m/s. */
  moveSpeed?: number;
  /** Fraction of physical armor ignored (0.25 = 25%). */
  armorPenPct?: number;
  /** Fraction of magic resist ignored (0.25 = 25%). */
  magicPenPct?: number;
  /** Fraction of auto-attack damage returned as healing. */
  lifestealPct?: number;
  /** Fraction of all champion damage (attacks & abilities) returned as healing. */
  omnivampPct?: number;
  /** Bonus HP regeneration per second. */
  hpRegen?: number;
  /** Bonus mana regeneration per second. */
  manaRegen?: number;
  /** Percentage bonuses (0.15 = +15%) applied to the champion's base + level-scaled stat. */
  adPct?: number;
  apPct?: number;
  armorPct?: number;
  mrPct?: number;
  maxHpPct?: number;
  /** Bonus move speed as a fraction of the champion's base travel speed. */
  moveSpeedPct?: number;
}

export interface RampPassive {
  id: 'ramp_attack_speed';
  perStackPct: number;
  maxStacks: number;
  decayAfterSec: number;
  description: string;
}

export interface ConsumableEffect {
  /** Instant HP restored on use. */
  healInstant?: number;
  /** HP restored over `duration` seconds. */
  healOverTime?: number;
  /** Mana restored over `duration` seconds. */
  manaOverTime?: number;
  /** HP restored over duration seconds as a fraction of max HP (0.2 = 20%). */
  healOverTimePct?: number;
  /** Mana restored over duration seconds as a fraction of max mana. */
  manaOverTimePct?: number;
  duration: number;
}

export interface ShopItem {
  id: string;
  name: string;
  category: ItemCategory;
  cost: number;
  description: string;
  stats: ItemStats;
  consumable: boolean;
  /** Max stack size in one inventory slot (consumables). */
  maxStack: number;
  passive?: RampPassive;
  use?: ConsumableEffect;
  icon: string;
  color: string;
}

export const INVENTORY_SIZE = 6;
/** Dedicated potion slots: 0 = Health Potion (key 7), 1 = Mana Potion (key 8). */
export const POTION_SLOT_COUNT = 2;
export const HEALTH_POTION_ID = 'health_potion';
export const MANA_POTION_ID = 'mana_potion';

export const SHOP_ITEMS: readonly ShopItem[] = [
  {
    id: 'zeal_blades', name: 'Zeal Blades', category: 'attack_speed', cost: 900,
    description: '+30% Attack Speed, +15 Attack Damage.',
    stats: { attackSpeedPct: 0.30, ad: 15 }, consumable: false, maxStack: 1,
    icon: 'items/zeal_blades.png', color: '#facc15',
  },
  {
    id: 'titan_plate', name: 'Titan Plate', category: 'health', cost: 1000,
    description: '+450 Max HP, +4 HP regen per second.',
    stats: { maxHp: 450, hpRegen: 4 }, consumable: false, maxStack: 1,
    icon: 'items/titan_plate.png', color: '#4ade80',
  },
  {
    id: 'aether_codex', name: 'Aether Codex', category: 'ability_power', cost: 1050,
    description: '+75 Ability Power, +150 Max Mana.',
    stats: { ap: 75, maxMana: 150 }, consumable: false, maxStack: 1,
    icon: 'items/aether_codex.png', color: '#60a5fa',
  },
  {
    id: 'aegis_bastion', name: 'Aegis Bastion', category: 'defense', cost: 1100,
    description: '+40 Armor, +40 Magic Resist, +150 Max HP.',
    stats: { armor: 40, mr: 40, maxHp: 150 }, consumable: false, maxStack: 1,
    icon: 'items/aegis_bastion.png', color: '#94a3b8',
  },
  {
    id: 'rift_piercer', name: 'Rift Piercer', category: 'penetration', cost: 1200,
    description: '+35 Attack Damage, +25% Armor Penetration, +25% Magic Penetration.',
    stats: { ad: 35, armorPenPct: 0.25, magicPenPct: 0.25 }, consumable: false, maxStack: 1,
    icon: 'items/rift_piercer.png', color: '#f97316',
  },
  {
    id: 'windstrider_boots', name: 'Windstrider Boots', category: 'movement', cost: 700,
    description: '+3.2 Move Speed, +10% Attack Speed.',
    stats: { moveSpeed: 3.2, attackSpeedPct: 0.10 }, consumable: false, maxStack: 1,
    icon: 'items/windstrider_boots.png', color: '#2dd4bf',
  },
  {
    id: 'crimson_siphon', name: 'Crimson Siphon', category: 'sustain', cost: 1250,
    description: '+30 Attack Damage, +18% Lifesteal, +15% Omnivamp.',
    stats: { ad: 30, lifestealPct: 0.18, omnivampPct: 0.15 }, consumable: false, maxStack: 1,
    icon: 'items/crimson_siphon.png', color: '#ef4444',
  },
  {
    id: 'overdrive_capacitor', name: 'Overdrive Capacitor', category: 'ramp_attack_speed', cost: 1150,
    description: '+20% Attack Speed, +10 Attack Damage. Passive: each auto-attack grants +8% Attack Speed (max 8 stacks = +64%), decaying after 4s without attacking.',
    stats: { attackSpeedPct: 0.20, ad: 10 }, consumable: false, maxStack: 1,
    passive: { id: 'ramp_attack_speed', perStackPct: 0.08, maxStacks: 8, decayAfterSec: 4, description: 'Auto-attacks ramp attack speed.' },
    icon: 'items/overdrive_capacitor.png', color: '#a78bfa',
  },
  {
    id: 'bulwark_weave', name: 'Bulwark Weave', category: 'defense', cost: 1050,
    description: '+18% Armor, +12% Magic Resist. Percentage defense scales with your own armor, so tanks and fighters gain the most.',
    stats: { armorPct: 0.18, mrPct: 0.12 }, consumable: false, maxStack: 1,
    icon: 'items/bulwark_weave.png', color: '#cbd5e1',
  },
  {
    id: 'colossus_heart', name: 'Colossus Heart', category: 'health', cost: 1100,
    description: '+15% Max HP, +3 HP regen per second. Percentage health scales with your own max HP.',
    stats: { maxHpPct: 0.15, hpRegen: 3 }, consumable: false, maxStack: 1,
    icon: 'items/colossus_heart.png', color: '#86efac',
  },
  {
    id: 'bloodletter_edge', name: 'Bloodletter Edge', category: 'attack_speed', cost: 1150,
    description: '+16% Attack Damage, +8% Attack Speed. Percentage attack scales with your own AD.',
    stats: { adPct: 0.16, attackSpeedPct: 0.08 }, consumable: false, maxStack: 1,
    icon: 'items/bloodletter_edge.png', color: '#fb7185',
  },
  {
    id: 'arcane_amplifier', name: 'Arcane Amplifier', category: 'ability_power', cost: 1150,
    description: '+20% Ability Power. Percentage AP scales with your own ability power, so mages and supports gain the most.',
    stats: { apPct: 0.20 }, consumable: false, maxStack: 1,
    icon: 'items/arcane_amplifier.png', color: '#818cf8',
  },
  {
    id: 'phase_needle', name: 'Phase Needle', category: 'penetration', cost: 1000,
    description: '+18% Piercing Damage (armor & magic penetration), +12 Attack Damage.',
    stats: { armorPenPct: 0.18, magicPenPct: 0.18, ad: 12 }, consumable: false, maxStack: 1,
    icon: 'items/phase_needle.png', color: '#fdba74',
  },
  {
    id: 'gale_treads', name: 'Gale Treads', category: 'movement', cost: 750,
    description: '+12% Move Speed, +1.0 Move Speed.',
    stats: { moveSpeedPct: 0.12, moveSpeed: 1.0 }, consumable: false, maxStack: 1,
    icon: 'items/gale_treads.png', color: '#5eead4',
  },
  {
    id: 'tempest_coil', name: 'Tempest Coil', category: 'attack_speed', cost: 950,
    description: '+24% Attack Speed.',
    stats: { attackSpeedPct: 0.24 }, consumable: false, maxStack: 1,
    icon: 'items/tempest_coil.png', color: '#fde047',
  },
  {
    id: 'health_potion', name: 'Healing Potion', category: 'consumable', cost: 50,
    description: 'Restores 20% of Max HP over 6 seconds - a modest clutch heal to disengage or turn a close fight. Stacks up to 5 in the Health Potion slot (7).',
    stats: {}, consumable: true, maxStack: 5,
    use: { healOverTimePct: 0.20, duration: 6 },
    icon: 'items/health_potion.png', color: '#22c55e',
  },
  {
    id: 'mana_potion', name: 'Mana Potion', category: 'consumable', cost: 50,
    description: 'Restores 22% of Max Mana over 6 seconds. Stacks up to 5 in the Mana Potion slot (8).',
    stats: {}, consumable: true, maxStack: 5,
    use: { manaOverTimePct: 0.22, duration: 6 },
    icon: 'items/mana_potion.png', color: '#3b82f6',
  },
];

export const SHOP_ITEM_BY_ID: Readonly<Record<string, ShopItem>> = Object.fromEntries(
  SHOP_ITEMS.map((i) => [i.id, i]),
);

export function getItemById(id: string): ShopItem | undefined {
  return SHOP_ITEM_BY_ID[id];
}

export function getShopItems(): ShopItem[] {
  return SHOP_ITEMS.map((i) => ({ ...i, stats: { ...i.stats } }));
}
