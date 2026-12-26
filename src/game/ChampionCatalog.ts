/**
 * 15-champion roster adapter.
 *
 * Source of truth is Game Director's `src/data/champions.ts`. That file is
 * loaded lazily (via Vite `import.meta.glob`, or a runtime dynamic import)
 * so this module compiles and runs whether or not it exists yet. Any champion
 * data found there is normalized over the built-in fallback roster below, so
 * ids, names, stats and ability numbers from the Game Director win.
 */
import type { AbilityDef, AbilitySlot, AttackType, ChampionDef, ChampionRole, ChampionStats } from './types';
import * as GameDirectorData from '../data/champions';

const SLOTS: AbilitySlot[] = ['Q', 'W', 'E', 'R'];

type Ab = Partial<AbilityDef> & { name: string; targeting: AbilityDef['targeting'] };

function ab(slot: AbilitySlot, a: Ab): AbilityDef {
  return {
    id: a.id ?? '',
    name: a.name,
    slot,
    targeting: a.targeting,
    damageType: a.damageType ?? 'physical',
    baseDamage: a.baseDamage ?? 0,
    adRatio: a.adRatio ?? 0,
    apRatio: a.apRatio ?? 0,
    cooldown: a.cooldown ?? 8,
    manaCost: a.manaCost ?? 50,
    range: a.range ?? 6,
    radius: a.radius ?? 3,
    projectileSpeed: a.projectileSpeed ?? 22,
    width: a.width ?? 1.2,
    cc: a.cc,
    ccDuration: a.ccDuration,
    slowPower: a.slowPower,
    heal: a.heal,
    shield: a.shield,
    dashDistance: a.dashDistance,
    pierce: a.pierce,
    boomerang: a.boomerang,
    pull: a.pull,
    knockback: a.knockback,
    dotDamage: a.dotDamage,
    dotDuration: a.dotDuration,
    buff: a.buff,
    executeBonus: a.executeBonus,
    allyTarget: a.allyTarget,
    zoneDuration: a.zoneDuration,
    chain: a.chain,
    description: a.description ?? a.name,
    vfxColor: a.vfxColor ?? '#ffffff',
  };
}

interface ChampSeed {
  id: string; name: string; title: string; role: ChampionRole; attackType: AttackType; weapon: string;
  passive: string; color: string; stats?: Partial<ChampionStats>;
  q: Ab; w: Ab; e: Ab; r: Ab;
}

const ROLE_BASE: Record<ChampionRole, ChampionStats> = {
  Fighter: { hp: 640, mana: 320, ad: 64, ap: 0, armor: 34, mr: 32, moveSpeed: 6.6, attackRange: 2.2, attackSpeed: 0.72, hpPerLevel: 98, manaPerLevel: 40, adPerLevel: 3.8, apPerLevel: 0.4, armorPerLevel: 4.0, mrPerLevel: 1.9 },
  Assassin: { hp: 590, mana: 300, ad: 66, ap: 0, armor: 30, mr: 32, moveSpeed: 6.8, attackRange: 2.2, attackSpeed: 0.74, hpPerLevel: 88, manaPerLevel: 38, adPerLevel: 4.2, apPerLevel: 0.9, armorPerLevel: 3.4, mrPerLevel: 1.6 },
  Tank: { hp: 720, mana: 340, ad: 60, ap: 0, armor: 40, mr: 34, moveSpeed: 6.4, attackRange: 2.3, attackSpeed: 0.64, hpPerLevel: 108, manaPerLevel: 40, adPerLevel: 3.0, apPerLevel: 0.4, armorPerLevel: 4.6, mrPerLevel: 2.2 },
  Mage: { hp: 560, mana: 420, ad: 52, ap: 18, armor: 24, mr: 30, moveSpeed: 6.4, attackRange: 8.5, attackSpeed: 0.64, hpPerLevel: 84, manaPerLevel: 58, adPerLevel: 2.4, apPerLevel: 3.2, armorPerLevel: 3.2, mrPerLevel: 1.7 },
  Marksman: { hp: 570, mana: 300, ad: 62, ap: 0, armor: 26, mr: 30, moveSpeed: 6.5, attackRange: 9.0, attackSpeed: 0.70, hpPerLevel: 86, manaPerLevel: 36, adPerLevel: 4.0, apPerLevel: 0.3, armorPerLevel: 3.3, mrPerLevel: 1.5 },
  Support: { hp: 600, mana: 400, ad: 54, ap: 12, armor: 30, mr: 32, moveSpeed: 6.5, attackRange: 7.5, attackSpeed: 0.64, hpPerLevel: 90, manaPerLevel: 54, adPerLevel: 2.6, apPerLevel: 2.2, armorPerLevel: 3.6, mrPerLevel: 1.8 },
};

const SEEDS: ChampSeed[] = [
  {
    id: 'kaelen', name: 'Kaelen', title: 'The Sunblade Vanguard', role: 'Fighter', attackType: 'melee', weapon: 'Twin Solar Greatswords',
    passive: 'Solar Momentum: every 3rd attack burns the target.', color: '#f59e0b',
    q: { name: 'Solar Cleave', targeting: 'cone', baseDamage: 70, adRatio: 0.9, cooldown: 6, manaCost: 35, range: 5, radius: 5, vfxColor: '#fbbf24' },
    w: { name: 'Fiery Spin', targeting: 'self', baseDamage: 60, adRatio: 0.7, cooldown: 10, manaCost: 45, radius: 4, dotDamage: 12, dotDuration: 3, vfxColor: '#f97316' },
    e: { name: 'Blazing Charge', targeting: 'dash', baseDamage: 55, adRatio: 0.6, cooldown: 12, manaCost: 40, range: 8, dashDistance: 8, radius: 2.2, vfxColor: '#fb923c' },
    r: { name: 'Meteor Slam', targeting: 'ground', baseDamage: 220, adRatio: 1.2, cooldown: 80, manaCost: 100, range: 9, radius: 5, cc: 'stun', ccDuration: 1.2, vfxColor: '#ef4444' },
  },
  {
    id: 'vespera', name: 'Vespera', title: 'The Void Reaper', role: 'Assassin', attackType: 'melee', weapon: 'Phase-Link Crescent Scythe',
    passive: 'Void Hunger: bonus damage to enemies below 40% HP.', color: '#8b5cf6',
    q: { name: 'Crescent Throw', targeting: 'skillshot', damageType: 'magic', baseDamage: 75, adRatio: 0.5, apRatio: 0.6, cooldown: 6, manaCost: 40, range: 11, pierce: true, vfxColor: '#a78bfa' },
    w: { name: 'Void Tether', targeting: 'targeted', damageType: 'magic', baseDamage: 60, apRatio: 0.5, cooldown: 12, manaCost: 55, range: 7, cc: 'root', ccDuration: 1.4, vfxColor: '#7c3aed' },
    e: { name: 'Shadow Blink', targeting: 'blink', damageType: 'none', cooldown: 14, manaCost: 40, range: 7, dashDistance: 7, buff: { haste: 0.3, duration: 2 }, vfxColor: '#6d28d9' },
    r: { name: 'Reaper\'s Verdict', targeting: 'targeted', damageType: 'magic', baseDamage: 250, adRatio: 1.0, apRatio: 0.8, cooldown: 85, manaCost: 100, range: 5, executeBonus: 0.6, vfxColor: '#c4b5fd' },
  },
  {
    id: 'bramwell', name: 'Bramwell', title: 'The Iron Bastion', role: 'Tank', attackType: 'melee', weapon: 'Hydraulic Siege Hammer & Tower Shield',
    passive: 'Bulwark Plating: bonus armor while near an allied convoy.', color: '#64748b',
    q: { name: 'Hammer Slam', targeting: 'ground', baseDamage: 65, adRatio: 0.6, cooldown: 8, manaCost: 45, range: 5, radius: 3.5, cc: 'slow', ccDuration: 2, slowPower: 0.35, vfxColor: '#94a3b8' },
    w: { name: 'Shield Wall', targeting: 'self', damageType: 'none', shield: 160, cooldown: 14, manaCost: 50, allyTarget: true, vfxColor: '#cbd5e1' },
    e: { name: 'Bastion Charge', targeting: 'dash', baseDamage: 60, adRatio: 0.5, cooldown: 13, manaCost: 50, range: 8, dashDistance: 8, radius: 2.4, cc: 'stun', ccDuration: 1.0, vfxColor: '#475569' },
    r: { name: 'Seismic Quake', targeting: 'self', damageType: 'magic', baseDamage: 200, apRatio: 0.8, adRatio: 0.5, cooldown: 90, manaCost: 100, radius: 6.5, cc: 'knockup', ccDuration: 1.3, vfxColor: '#e2e8f0' },
  },
  {
    id: 'sera', name: 'Sera', title: 'The Astral Weaver', role: 'Mage', attackType: 'ranged', weapon: 'Orbiting Starlight Grimoire & Prism Staff',
    passive: 'Starlit Focus: abilities grant a small stacking AP buff.', color: '#38bdf8',
    q: { name: 'Star Bolt', targeting: 'skillshot', damageType: 'magic', baseDamage: 80, apRatio: 0.75, cooldown: 5, manaCost: 45, range: 13, vfxColor: '#7dd3fc' },
    w: { name: 'Constellation Root', targeting: 'ground', damageType: 'magic', baseDamage: 50, apRatio: 0.4, cooldown: 13, manaCost: 60, range: 10, radius: 3.2, zoneDuration: 1.5, cc: 'root', ccDuration: 1.5, vfxColor: '#0ea5e9' },
    e: { name: 'Astral Step', targeting: 'blink', damageType: 'none', cooldown: 16, manaCost: 50, range: 6, dashDistance: 6, vfxColor: '#bae6fd' },
    r: { name: 'Starfall', targeting: 'ground', damageType: 'magic', baseDamage: 280, apRatio: 1.0, cooldown: 90, manaCost: 100, range: 14, radius: 6, zoneDuration: 2, vfxColor: '#e0f2fe' },
  },
  {
    id: 'jettrix', name: 'Jettrix', title: 'The Railgun Ace', role: 'Marksman', attackType: 'ranged', weapon: 'Twin-Barrel Rail Carbine',
    passive: 'Charged Rounds: every 4th attack pierces.', color: '#22d3ee',
    q: { name: 'Rail Shot', targeting: 'skillshot', baseDamage: 80, adRatio: 1.0, cooldown: 7, manaCost: 40, range: 14, pierce: true, width: 1.0, projectileSpeed: 34, vfxColor: '#67e8f9' },
    w: { name: 'Overdrive', targeting: 'self', damageType: 'none', cooldown: 16, manaCost: 40, buff: { haste: 0.45, duration: 4 }, vfxColor: '#a5f3fc' },
    e: { name: 'Jet Dash', targeting: 'dash', damageType: 'none', cooldown: 15, manaCost: 35, range: 6, dashDistance: 6, vfxColor: '#06b6d4' },
    r: { name: 'Orbital Rail Strike', targeting: 'skillshot', baseDamage: 300, adRatio: 1.4, cooldown: 85, manaCost: 100, range: 30, pierce: true, width: 1.8, projectileSpeed: 45, vfxColor: '#cffafe' },
  },
  {
    id: 'mordekai', name: 'Mordekai', title: 'The Cinder Warden', role: 'Tank', attackType: 'melee', weapon: 'Molten Chain Flail',
    passive: 'Cinder Grip: attacks slow monsters.', color: '#dc2626',
    q: { name: 'Chain Hook', targeting: 'skillshot', damageType: 'magic', baseDamage: 70, apRatio: 0.5, adRatio: 0.4, cooldown: 11, manaCost: 50, range: 10, pull: true, cc: 'stun', ccDuration: 0.6, vfxColor: '#f87171' },
    w: { name: 'Molten Aura', targeting: 'self', damageType: 'magic', baseDamage: 30, apRatio: 0.3, cooldown: 12, manaCost: 45, radius: 4.5, zoneDuration: 3, dotDamage: 14, dotDuration: 2, vfxColor: '#ea580c' },
    e: { name: 'Warden Drag', targeting: 'dash', baseDamage: 50, adRatio: 0.5, cooldown: 13, manaCost: 45, range: 7, dashDistance: 7, radius: 2.2, cc: 'slow', ccDuration: 1.5, slowPower: 0.4, vfxColor: '#b91c1c' },
    r: { name: 'Flail Tempest', targeting: 'self', baseDamage: 210, adRatio: 1.1, cooldown: 85, manaCost: 100, radius: 5.5, zoneDuration: 2.5, pull: true, vfxColor: '#fb7185' },
  },
  {
    id: 'nyxia', name: 'Nyxia', title: 'The Mirror Blade', role: 'Assassin', attackType: 'melee', weapon: 'Dual Glass-Edge Katanas',
    passive: 'Mirror Edge: dashes reset on champion takedown.', color: '#e879f9',
    q: { name: 'Glass Dash', targeting: 'dash', baseDamage: 70, adRatio: 0.8, cooldown: 8, manaCost: 35, range: 7, dashDistance: 7, radius: 2, vfxColor: '#f0abfc' },
    w: { name: 'Decoy Mirror', targeting: 'self', damageType: 'none', shield: 120, cooldown: 15, manaCost: 45, buff: { stealth: true, duration: 1.2 }, vfxColor: '#f5d0fe' },
    e: { name: 'Mirror Step', targeting: 'blink', damageType: 'physical', baseDamage: 60, adRatio: 0.6, cooldown: 12, manaCost: 40, range: 6, dashDistance: 6, radius: 2.5, vfxColor: '#d946ef' },
    r: { name: 'Thousand Reflections', targeting: 'self', baseDamage: 230, adRatio: 1.2, cooldown: 80, manaCost: 100, radius: 5, vfxColor: '#fae8ff' },
  },
  {
    id: 'orin', name: 'Orin', title: 'The Storm Caller', role: 'Mage', attackType: 'ranged', weapon: 'Tesla Halberd',
    passive: 'Static Charge: attacks chain a small shock.', color: '#facc15',
    q: { name: 'Chain Lightning', targeting: 'targeted', damageType: 'magic', baseDamage: 75, apRatio: 0.7, cooldown: 6, manaCost: 50, range: 9, chain: 2, vfxColor: '#fde047' },
    w: { name: 'Tempest Field', targeting: 'ground', damageType: 'magic', baseDamage: 25, apRatio: 0.25, cooldown: 13, manaCost: 60, range: 10, radius: 4, zoneDuration: 3, cc: 'slow', ccDuration: 1, slowPower: 0.35, vfxColor: '#fef08a' },
    e: { name: 'Static Surge', targeting: 'dash', damageType: 'magic', baseDamage: 40, apRatio: 0.3, cooldown: 14, manaCost: 45, range: 5.5, dashDistance: 5.5, vfxColor: '#eab308' },
    r: { name: 'Thunderhead', targeting: 'ground', damageType: 'magic', baseDamage: 270, apRatio: 0.95, cooldown: 90, manaCost: 100, range: 12, radius: 6, cc: 'stun', ccDuration: 1.0, vfxColor: '#fef9c3' },
  },
  {
    id: 'taliah', name: 'Taliah', title: 'The Thorn Empress', role: 'Support', attackType: 'ranged', weapon: 'Living Briar Whip-Staff',
    passive: 'Verdant Pact: healing also grants a small shield.', color: '#4ade80',
    q: { name: 'Briar Lash', targeting: 'skillshot', damageType: 'magic', baseDamage: 65, apRatio: 0.6, cooldown: 8, manaCost: 45, range: 11, cc: 'root', ccDuration: 1.3, vfxColor: '#86efac' },
    w: { name: 'Verdant Bloom', targeting: 'targeted', damageType: 'none', heal: 110, cooldown: 10, manaCost: 60, range: 8, allyTarget: true, vfxColor: '#bbf7d0' },
    e: { name: 'Thorn Aegis', targeting: 'targeted', damageType: 'none', shield: 130, cooldown: 14, manaCost: 55, range: 8, allyTarget: true, vfxColor: '#22c55e' },
    r: { name: 'Forest Sanctuary', targeting: 'ground', damageType: 'magic', baseDamage: 120, apRatio: 0.5, heal: 180, cooldown: 90, manaCost: 100, range: 9, radius: 6, zoneDuration: 3, cc: 'root', ccDuration: 1.2, allyTarget: true, vfxColor: '#16a34a' },
  },
  {
    id: 'garrick', name: 'Garrick', title: 'The Timber Breaker', role: 'Fighter', attackType: 'melee', weapon: 'Rocket-Powered Twin Battleaxes',
    passive: 'Lumber Rage: gains attack speed as HP drops.', color: '#b45309',
    q: { name: 'Spinning Axe Throw', targeting: 'skillshot', baseDamage: 75, adRatio: 0.9, cooldown: 7, manaCost: 40, range: 11, boomerang: true, pierce: true, vfxColor: '#d97706' },
    w: { name: 'Whirlwind Axes', targeting: 'self', baseDamage: 65, adRatio: 0.8, cooldown: 9, manaCost: 40, radius: 4, vfxColor: '#f59e0b' },
    e: { name: 'Rocket Leap', targeting: 'dash', baseDamage: 60, adRatio: 0.6, cooldown: 13, manaCost: 45, range: 8, dashDistance: 8, radius: 2.8, cc: 'slow', ccDuration: 1.2, slowPower: 0.3, vfxColor: '#92400e' },
    r: { name: 'Berserker Rampage', targeting: 'self', baseDamage: 160, adRatio: 0.9, cooldown: 80, manaCost: 90, radius: 5, buff: { haste: 0.5, damageBuff: 0.25, duration: 6 }, vfxColor: '#fcd34d' },
  },
  {
    id: 'lyra', name: 'Lyra', title: 'The Pulse Archer', role: 'Marksman', attackType: 'ranged', weapon: 'Hard-Light Compound Longbow',
    passive: 'Pulse Rhythm: moving charges bonus arrow damage.', color: '#2dd4bf',
    q: { name: 'Light Volley', targeting: 'cone', baseDamage: 70, adRatio: 0.9, cooldown: 7, manaCost: 40, range: 10, radius: 10, vfxColor: '#5eead4' },
    w: { name: 'Rapid Pulse', targeting: 'self', damageType: 'none', cooldown: 15, manaCost: 35, buff: { haste: 0.5, duration: 4 }, vfxColor: '#99f6e4' },
    e: { name: 'Disengage Leap', targeting: 'dash', damageType: 'none', cooldown: 16, manaCost: 40, range: 6, dashDistance: 6, buff: { haste: 0.2, duration: 1.5 }, vfxColor: '#14b8a6' },
    r: { name: 'Horizon Piercer', targeting: 'skillshot', damageType: 'magic', baseDamage: 280, adRatio: 1.0, apRatio: 0.5, cooldown: 85, manaCost: 100, range: 40, pierce: true, width: 1.6, projectileSpeed: 40, vfxColor: '#ccfbf1' },
  },
  {
    id: 'zephyr', name: 'Zephyr', title: 'The Chrono Trickster', role: 'Mage', attackType: 'ranged', weapon: 'Floating Pendulum Chakram',
    passive: 'Borrowed Time: cooldowns tick slightly faster.', color: '#818cf8',
    q: { name: 'Pendulum Chakram', targeting: 'skillshot', damageType: 'magic', baseDamage: 70, apRatio: 0.65, cooldown: 6, manaCost: 45, range: 12, boomerang: true, pierce: true, vfxColor: '#a5b4fc' },
    w: { name: 'Time Bubble', targeting: 'ground', damageType: 'magic', baseDamage: 40, apRatio: 0.3, cooldown: 12, manaCost: 55, range: 10, radius: 4, zoneDuration: 2.5, cc: 'slow', ccDuration: 1.2, slowPower: 0.5, vfxColor: '#c7d2fe' },
    e: { name: 'Chrono Shift', targeting: 'blink', damageType: 'none', cooldown: 15, manaCost: 45, range: 6.5, dashDistance: 6.5, vfxColor: '#6366f1' },
    r: { name: 'Stasis Dome', targeting: 'ground', damageType: 'magic', baseDamage: 180, apRatio: 0.7, cooldown: 95, manaCost: 100, range: 10, radius: 6, zoneDuration: 1.5, cc: 'stun', ccDuration: 1.8, vfxColor: '#e0e7ff' },
  },
  {
    id: 'korr', name: 'Korr', title: 'The Frost Juggernaut', role: 'Tank', attackType: 'melee', weapon: 'Glacial Anchor Greataxe',
    passive: 'Permafrost: slowed enemies take bonus damage from Korr.', color: '#7dd3fc',
    q: { name: 'Frost Breath', targeting: 'cone', damageType: 'magic', baseDamage: 65, apRatio: 0.5, cooldown: 8, manaCost: 45, range: 6, radius: 6, cc: 'slow', ccDuration: 2, slowPower: 0.4, vfxColor: '#bae6fd' },
    w: { name: 'Ice Wall', targeting: 'ground', damageType: 'magic', baseDamage: 45, apRatio: 0.3, cooldown: 14, manaCost: 55, range: 7, radius: 3.5, zoneDuration: 3, cc: 'root', ccDuration: 1.0, vfxColor: '#e0f2fe' },
    e: { name: 'Anchor Drag', targeting: 'targeted', baseDamage: 60, adRatio: 0.5, cooldown: 12, manaCost: 50, range: 7, pull: true, cc: 'slow', ccDuration: 1.5, slowPower: 0.3, vfxColor: '#38bdf8' },
    r: { name: 'Glacier Shatter', targeting: 'self', damageType: 'magic', baseDamage: 230, apRatio: 0.8, cooldown: 90, manaCost: 100, radius: 6.5, cc: 'stun', ccDuration: 1.4, vfxColor: '#f0f9ff' },
  },
  {
    id: 'vexel', name: 'Vexel', title: 'The Plague Alchemist', role: 'Assassin', attackType: 'ranged', weapon: 'Twin Venom Hand-Crossbows',
    passive: 'Virulence: poison stacks amplify damage taken.', color: '#84cc16', stats: { attackRange: 8.0 },
    q: { name: 'Venom Bolt', targeting: 'skillshot', damageType: 'magic', baseDamage: 60, adRatio: 0.5, apRatio: 0.4, cooldown: 5, manaCost: 35, range: 11, dotDamage: 16, dotDuration: 3, vfxColor: '#a3e635' },
    w: { name: 'Toxic Smoke', targeting: 'self', damageType: 'magic', baseDamage: 30, apRatio: 0.2, cooldown: 16, manaCost: 50, radius: 3.5, zoneDuration: 3, buff: { stealth: true, duration: 2.5 }, cc: 'slow', ccDuration: 1.5, slowPower: 0.3, vfxColor: '#65a30d' },
    e: { name: 'Skirmish Roll', targeting: 'dash', damageType: 'none', cooldown: 13, manaCost: 35, range: 6, dashDistance: 6, vfxColor: '#bef264' },
    r: { name: 'Plague Outbreak', targeting: 'ground', damageType: 'magic', baseDamage: 150, adRatio: 0.6, cooldown: 85, manaCost: 100, range: 10, radius: 5.5, zoneDuration: 4, dotDamage: 25, dotDuration: 3, vfxColor: '#4d7c0f' },
  },
  {
    id: 'solstice', name: 'Solstice', title: 'The Dawn Cleric', role: 'Support', attackType: 'melee', weapon: 'Radiant Banner-Lance',
    passive: 'Dawn\'s Grace: nearby allies regenerate HP.', color: '#fde68a', stats: { attackRange: 2.6 },
    q: { name: 'Lance Charge', targeting: 'dash', damageType: 'magic', baseDamage: 65, apRatio: 0.4, adRatio: 0.5, cooldown: 11, manaCost: 45, range: 8, dashDistance: 8, radius: 2.2, cc: 'stun', ccDuration: 0.8, vfxColor: '#fef3c7' },
    w: { name: 'Radiant Aegis', targeting: 'self', damageType: 'none', shield: 120, cooldown: 14, manaCost: 60, radius: 6, allyTarget: true, vfxColor: '#fef9c3' },
    e: { name: 'Dawnlight Mend', targeting: 'targeted', damageType: 'none', heal: 120, cooldown: 9, manaCost: 55, range: 7, allyTarget: true, vfxColor: '#fffbeb' },
    r: { name: 'Solar Dome', targeting: 'self', damageType: 'magic', baseDamage: 140, apRatio: 0.5, shield: 220, heal: 100, cooldown: 95, manaCost: 100, radius: 7, zoneDuration: 4, allyTarget: true, vfxColor: '#fbbf24' },
  },
];

function seedToDef(s: ChampSeed): ChampionDef {
  const stats = { ...ROLE_BASE[s.role], ...(s.stats ?? {}) };
  const mk = (slot: AbilitySlot, a: Ab) => { const d = ab(slot, a); d.id = `${s.id}_${slot.toLowerCase()}`; return d; };
  return {
    id: s.id, name: s.name, title: s.title, role: s.role, attackType: s.attackType, weapon: s.weapon,
    stats, passive: s.passive, color: s.color,
    abilities: { Q: mk('Q', s.q), W: mk('W', s.w), E: mk('E', s.e), R: mk('R', s.r) },
  };
}

/** Built-in fallback roster (used when src/data/champions.ts is absent). */
export const FALLBACK_CHAMPIONS: ChampionDef[] = SEEDS.map(seedToDef);

// ---------------------------------------------------------------------------
// External data normalization
// ---------------------------------------------------------------------------

type AnyRec = Record<string, unknown>;
const isRec = (v: unknown): v is AnyRec => typeof v === 'object' && v !== null;
const num = (...vals: unknown[]): number | undefined => {
  for (const v of vals) if (typeof v === 'number' && Number.isFinite(v)) return v;
  return undefined;
};
const str = (...vals: unknown[]): string | undefined => {
  for (const v of vals) if (typeof v === 'string' && v.length) return v;
  return undefined;
};

function pick(rec: AnyRec | undefined, keys: string[]): unknown {
  if (!rec) return undefined;
  for (const k of keys) if (rec[k] !== undefined) return rec[k];
  return undefined;
}

function normalizeRole(v: unknown, fallback: ChampionRole): ChampionRole {
  const s = String(v ?? '').toLowerCase();
  if (s.includes('fight') || s.includes('bruiser') || s.includes('jungle')) return 'Fighter';
  if (s.includes('assass')) return 'Assassin';
  if (s.includes('tank')) return 'Tank';
  if (s.includes('mage') || s.includes('magic')) return 'Mage';
  if (s.includes('mark') || s.includes('adc') || s.includes('archer')) return 'Marksman';
  if (s.includes('support')) return 'Support';
  return fallback;
}

function normalizeStats(raw: AnyRec, base: ChampionStats): ChampionStats {
  const st = (isRec(raw.stats) ? raw.stats : isRec(raw.baseStats) ? raw.baseStats : raw) as AnyRec;
  return {
    hp: num(st.hp, st.maxHp, st.health, st.baseHp) ?? base.hp,
    mana: num(st.mana, st.maxMana, st.baseMana) ?? base.mana,
    ad: num(st.ad, st.attackDamage, st.attack, st.baseAd) ?? base.ad,
    ap: num(st.ap, st.abilityPower, st.baseAp) ?? base.ap,
    armor: num(st.armor, st.baseArmor) ?? base.armor,
    mr: num(st.mr, st.magicResist, st.spellBlock, st.baseMr) ?? base.mr,
    moveSpeed: num(st.moveSpeed, st.movementSpeed, st.ms, st.speed) ?? base.moveSpeed,
    attackRange: num(st.attackRange, st.range, st.attack_range) ?? base.attackRange,
    attackSpeed: num(st.attackSpeed, st.as) ?? base.attackSpeed,
    hpPerLevel: num(st.hpPerLevel, st.hpGrowth) ?? base.hpPerLevel,
    manaPerLevel: num(st.manaPerLevel, st.manaGrowth) ?? base.manaPerLevel,
    adPerLevel: num(st.adPerLevel, st.adGrowth) ?? base.adPerLevel,
    apPerLevel: num(st.apPerLevel, st.apGrowth) ?? base.apPerLevel,
    armorPerLevel: num(st.armorPerLevel, st.armorGrowth) ?? base.armorPerLevel,
    mrPerLevel: num(st.mrPerLevel, st.mrGrowth) ?? base.mrPerLevel,
  };
}

function findAbilityRaw(raw: AnyRec, slot: AbilitySlot): AnyRec | undefined {
  const container = pick(raw, ['abilities', 'skills', 'kit', 'spells']);
  const lower = slot.toLowerCase();
  if (Array.isArray(container)) {
    const bySlot = container.find((a) => isRec(a) && String(a.slot ?? a.key ?? a.hotkey ?? '').toUpperCase() === slot);
    if (isRec(bySlot)) return bySlot;
    const idx = SLOTS.indexOf(slot) + (container.length >= 5 ? 1 : 0);
    return isRec(container[idx]) ? (container[idx] as AnyRec) : undefined;
  }
  if (isRec(container)) {
    const v = container[slot] ?? container[lower];
    if (isRec(v)) return v;
  }
  const direct = raw[slot] ?? raw[lower];
  return isRec(direct) ? direct : undefined;
}

/** Map Game Director AbilityKind -> simulation targeting. */
function targetingFromKind(kind: string, slot: AbilitySlot, range: number, base: AbilityDef): AbilityDef['targeting'] {
  switch (kind) {
    case 'skillshot': case 'beam': return 'skillshot';
    case 'dash': return 'dash';
    case 'blink': return 'blink';
    case 'cone': return 'cone';
    case 'aoe': case 'trap': return range > 0.5 ? 'ground' : 'self';
    case 'orbit': return 'self';
    case 'buff': case 'shield': return 'self';
    case 'targeted': return 'targeted';
    case 'ground': return 'ground';
    case 'self': return 'self';
    default: return slot === base.slot ? base.targeting : base.targeting;
  }
}

function normalizeAbility(raw: AnyRec | undefined, base: AbilityDef): AbilityDef {
  if (!raw) return base;
  const out: AbilityDef = { ...base };
  out.name = str(raw.name, raw.title) ?? base.name;
  out.description = str(raw.description, raw.desc, raw.tooltip) ?? base.description;
  out.cooldown = num(raw.cooldown, raw.cd, Array.isArray(raw.cooldowns) ? raw.cooldowns[0] : undefined) ?? base.cooldown;
  out.manaCost = num(raw.manaCost, raw.mana, raw.cost, Array.isArray(raw.costs) ? raw.costs[0] : undefined) ?? base.manaCost;
  const range = num(raw.range, raw.castRange);
  if (range !== undefined) out.range = range;
  const radius = num(raw.radius, raw.aoeRadius);
  if (radius !== undefined && radius > 0) out.radius = radius;
  const kind = str(raw.kind, raw.targeting, raw.type)?.toLowerCase();
  const dmgType = str(raw.damageType)?.toLowerCase();
  const baseDmg = num(raw.baseDamage, raw.damage, Array.isArray(raw.damages) ? raw.damages[0] : undefined);

  if (kind) {
    out.targeting = targetingFromKind(kind, base.slot, out.range, base);
    if (kind === 'beam') out.pierce = true;
    // Keep fallback flavour for mechanics the spec doesn't encode explicitly.
    if (kind === 'skillshot' || kind === 'beam') { out.boomerang = base.targeting === 'skillshot' ? base.boomerang : undefined; }
    if (kind !== 'skillshot') out.pull = base.pull && (kind === 'targeted') ? base.pull : undefined;
  }

  if (dmgType === 'utility' || kind === 'shield' || kind === 'buff') {
    out.damageType = 'none';
    out.baseDamage = 0;
    if (kind === 'shield' || (baseDmg && kind === 'buff' && base.shield)) {
      out.shield = baseDmg ?? base.shield ?? 120;
      out.allyTarget = true;
    }
    if (kind === 'buff' && !out.buff) out.buff = { haste: 0.35, duration: num(raw.duration) || 4 };
    if (kind === 'buff' && base.buff) out.buff = base.buff;
    // Utility abilities that heal in the fallback stay heals.
    if (base.heal && !out.shield) { out.heal = baseDmg ?? base.heal; out.allyTarget = true; }
    if (base.allyTarget && base.shield && !out.shield) { out.shield = baseDmg ?? base.shield; out.allyTarget = true; }
  } else {
    if (dmgType === 'physical' || dmgType === 'magic' || dmgType === 'true') out.damageType = dmgType;
    if (baseDmg !== undefined) out.baseDamage = baseDmg;
  }

  const scalingStat = str(raw.scalingStat);
  const ratio = num(raw.scalingRatio);
  if (scalingStat && ratio !== undefined) {
    out.adRatio = scalingStat === 'ad' ? ratio : 0;
    out.apRatio = scalingStat === 'ap' ? ratio : scalingStat === 'hp' ? 0 : 0;
    if (scalingStat === 'hp' && out.shield) out.shield += 0; // hp scaling folded into base shield value
  }
  const ps = num(raw.projectileSpeed);
  if (ps !== undefined && ps > 0) out.projectileSpeed = ps;
  const dur = num(raw.duration);
  if (dur !== undefined && (out.targeting === 'ground' || out.targeting === 'self') && dur >= 1.2) out.zoneDuration = dur;

  if (isRec(raw.cc)) {
    const t = str(raw.cc.type);
    if (t === 'stun' || t === 'root' || t === 'slow' || t === 'knockup') {
      out.cc = t;
      out.ccDuration = num(raw.cc.duration) ?? 1;
      if (t === 'slow') out.slowPower = num(raw.cc.strength) ?? 0.35;
    } else if (t === 'silence') {
      out.cc = 'slow'; out.ccDuration = num(raw.cc.duration) ?? 1; out.slowPower = 0.2;
    }
  } else if (kind) {
    // Spec explicitly lists no CC: drop fallback CC unless the fallback targeting matches closely.
    if (raw.cc === undefined && 'cc' in raw) { out.cc = undefined; }
  }
  const color = str(raw.vfxColor, raw.color, isRec(raw.vfx) ? raw.vfx.color : undefined);
  if (color) out.vfxColor = color;
  if (out.targeting === 'dash' || out.targeting === 'blink') out.dashDistance = out.range > 0 ? out.range : (base.dashDistance ?? 6);
  if ((out.targeting === 'blink' || out.targeting === 'dash') && out.range <= 0) out.range = base.range;
  return out;
}

/** Normalize arbitrary Game Director champion records over the fallback roster. */
export function normalizeChampionData(external: unknown): ChampionDef[] {
  let list: unknown[] = [];
  if (Array.isArray(external)) list = external;
  else if (isRec(external)) {
    const inner = pick(external, ['CHAMPIONS', 'champions', 'CHAMPION_LIST', 'championList', 'ROSTER', 'roster', 'default']);
    if (Array.isArray(inner)) list = inner;
    else if (isRec(inner)) list = Object.values(inner);
    else {
      const vals = Object.values(external).filter((v) => isRec(v) && (v.id || v.name));
      if (vals.length) list = vals;
    }
  }
  const byKey = new Map<string, AnyRec>();
  for (const item of list) {
    if (!isRec(item)) continue;
    const id = str(item.id, item.key, item.slug);
    const name = str(item.name);
    if (id) byKey.set(id.toLowerCase(), item);
    if (name) byKey.set(name.toLowerCase(), item);
  }
  const result = FALLBACK_CHAMPIONS.map((fb) => {
    const raw = byKey.get(fb.id) ?? byKey.get(fb.name.toLowerCase());
    if (!raw) return fb;
    const role = normalizeRole(raw.role, fb.role);
    const atk = String(pick(raw, ['attackType', 'attack', 'attackStyle']) ?? (isRec(raw.weapon) ? raw.weapon.attackType : undefined) ?? '').toLowerCase();
    const attackType: AttackType = atk.includes('ranged') ? 'ranged' : atk.includes('melee') ? 'melee' : fb.attackType;
    const abilities = { ...fb.abilities };
    for (const slot of SLOTS) abilities[slot] = normalizeAbility(findAbilityRaw(raw, slot), fb.abilities[slot]);
    const weapon = isRec(raw.weapon) ? str(raw.weapon.name, raw.weapon.style) : str(raw.weapon);
    return {
      ...fb,
      id: str(raw.id) ?? fb.id,
      name: str(raw.name) ?? fb.name,
      title: str(raw.title) ?? fb.title,
      role, attackType,
      weapon: weapon ?? fb.weapon,
      stats: normalizeStats(raw, fb.stats),
      abilities,
      color: str(raw.color, isRec(raw.palette) ? raw.palette.emissive : undefined, isRec(raw.palette) ? raw.palette.primary : undefined) ?? fb.color,
      passive: isRec(raw.passive) ? (str(raw.passive.name) ?? fb.passive) : fb.passive,
    };
  });
  // Append any extra champions the GD defined beyond the 15 (kept playable with a role kit).
  for (const item of list) {
    if (!isRec(item)) continue;
    const id = (str(item.id, item.key) ?? str(item.name) ?? '').toLowerCase();
    if (!id || result.some((c) => c.id.toLowerCase() === id || c.name.toLowerCase() === String(item.name ?? '').toLowerCase())) continue;
    const role = normalizeRole(item.role, 'Fighter');
    const template = FALLBACK_CHAMPIONS.find((c) => c.role === role) ?? FALLBACK_CHAMPIONS[0];
    const abilities = { ...template.abilities };
    for (const slot of SLOTS) abilities[slot] = normalizeAbility(findAbilityRaw(item, slot), template.abilities[slot]);
    result.push({ ...template, id, name: str(item.name) ?? id, title: str(item.title) ?? '', role, stats: normalizeStats(item, template.stats), abilities });
  }
  return result;
}

/** Class growth (levels 1-15) is always role-driven so every champion of a class shares its growth identity. */
function applyClassGrowth(list: ChampionDef[]): ChampionDef[] {
  for (const c of list) {
    const g = ROLE_BASE[c.role];
    c.stats.hpPerLevel = g.hpPerLevel;
    c.stats.manaPerLevel = g.manaPerLevel;
    c.stats.adPerLevel = g.adPerLevel;
    c.stats.apPerLevel = g.apPerLevel;
    c.stats.armorPerLevel = g.armorPerLevel;
    c.stats.mrPerLevel = g.mrPerLevel;
  }
  return list;
}

let catalog: ChampionDef[] = applyClassGrowth(FALLBACK_CHAMPIONS);
let externalLoaded = false;

/** Override the roster (e.g. pass the Game Director module exports directly). */
export function setChampionData(external: unknown): ChampionDef[] {
  catalog = applyClassGrowth(normalizeChampionData(external));
  externalLoaded = true;
  return catalog;
}

export function isExternalChampionDataLoaded(): boolean { return externalLoaded; }

export function getChampionCatalog(): ChampionDef[] { return catalog; }

export function getChampionDef(idOrName: string): ChampionDef {
  const k = idOrName.toLowerCase();
  return catalog.find((c) => c.id.toLowerCase() === k || c.name.toLowerCase() === k) ?? catalog[0];
}

/**
 * Load Game Director champion data (src/data/champions.ts). Safe to call repeatedly.
 * The data module is bundled statically; if it ever fails to evaluate, the fallback roster stays active.
 */
export async function loadChampionData(): Promise<boolean> {
  if (externalLoaded) return true;
  try {
    const mod: unknown = GameDirectorData;
    if (mod && (Array.isArray((mod as AnyRec).CHAMPIONS) || Array.isArray(mod))) {
      setChampionData(mod);
      return true;
    }
  } catch { /* keep fallback */ }
  return false;
}

// Apply Game Director data eagerly so synchronous consumers see canonical stats.
try {
  const mod: unknown = GameDirectorData;
  if (mod && Array.isArray((mod as AnyRec).CHAMPIONS)) setChampionData(mod);
} catch { /* keep fallback */ }
