import './styles.css';
import { CHAMPIONS } from '../data/champions';
import type { GameMode as SharedGameMode } from '../game/types';

export type GameMode = SharedGameMode;

/** Level 1 travel speed actually used in matches (0.5x authored, clamped to the 2.6-3.1 band). */
export function scaledTravelSpeed(authored: number): number {
  return Math.round(Math.min(3.1, Math.max(2.6, authored * 0.5)) * 10) / 10;
}
export type AbilityKey = 'Q' | 'W' | 'E' | 'R';
export const ABILITY_KEYS: readonly AbilityKey[] = ['Q', 'W', 'E', 'R'];

export interface ModeInfo {
  id: GameMode;
  name: string;
  teamSize: number;
  lanes: number;
  laneNames: string[];
  mapSize: number;
  forest: string;
  convoy: string;
  duration: string;
  turrets: string;
  description: string;
}

export const GAME_MODES: Record<GameMode, ModeInfo> = {
  '2v2': {
    id: '2v2', name: 'Skirmish', teamSize: 2, lanes: 3,
    laneNames: ['Top', 'Mid Highway', 'Bot'], mapSize: 120,
    forest: '2 compact forest pockets', convoy: 'Single convoy highway',
    duration: '8–12 min', turrets: 'Outer + base turrets',
    description: 'A fast, intimate battle. Two champions per team contest three lanes and two forest pockets.'
  },
  '3v3': {
    id: '3v3', name: 'Clash', teamSize: 3, lanes: 3,
    laneNames: ['Top', 'Mid Highway', 'Bot'], mapSize: 150,
    forest: '4 forest zones', convoy: 'Single convoy highway',
    duration: '12–16 min', turrets: 'Outer + inner turrets',
    description: 'Three champions per team fight across twin forests. Rotate between lanes to defend or ambush convoys.'
  },
  '5v5': {
    id: '5v5', name: 'Rift', teamSize: 5, lanes: 4,
    laneNames: ['Top', 'Upper-Mid Highway', 'Lower-Mid Highway', 'Bot'], mapSize: 200,
    forest: '6 deep forest zones', convoy: 'Dual convoy highways',
    duration: '18–25 min', turrets: 'Outer + inner + nexus turrets',
    description: 'Full five-champion teams battle over four lanes, deep forests, and two central convoy highways.'
  }
};

export interface AbilityDefinition {
  key?: AbilityKey;
  name: string;
  icon: string;
  tag: string;
  cooldown: number;
  manaCost: number;
  description: string;
}

export interface ChampionStats {
  hp: number;
  mana: number;
  ad: number;
  ap: number;
  armor: number;
  moveSpeed: number;
  range: number;
}

export interface ChampionDefinition {
  id: string;
  name: string;
  title: string;
  role: string;
  weapon: string;
  color: string;
  portrait?: string;
  description: string;
  stats: ChampionStats;
  passive: { name: string; description: string; icon?: string };
  abilities: Record<AbilityKey, AbilityDefinition>;
}

type AbilitySeed = [name: string, cooldown: number, mana: number, description: string];
function champ(
  name: string, title: string, role: string, weapon: string, color: string,
  s: [number, number, number, number, number, number, number],
  passive: [string, string], abilities: [AbilitySeed, AbilitySeed, AbilitySeed, AbilitySeed]
): ChampionDefinition {
  const icons = ['✦', '◈', '➶', '✹'];
  const tags = ['Strike', 'Control', 'Mobility', 'Ultimate'];
  const make = (i: number): AbilityDefinition => ({
    key: ABILITY_KEYS[i], name: abilities[i][0], icon: icons[i], tag: tags[i],
    cooldown: abilities[i][1], manaCost: abilities[i][2], description: abilities[i][3]
  });
  return {
    id: name.toLowerCase(), name, title, role, weapon, color,
    description: title + ' wielding ' + weapon + '.',
    stats: { hp: s[0], mana: s[1], ad: s[2], ap: s[3], armor: s[4], moveSpeed: s[5], range: s[6] },
    passive: { name: passive[0], description: passive[1], icon: '✧' },
    abilities: { Q: make(0), W: make(1), E: make(2), R: make(3) }
  };
}

/** Standalone fallback roster. Pass the canonical src/data roster to the constructor when available. */
export const DEFAULT_CHAMPIONS: ChampionDefinition[] = [
  champ('Kaelen', 'The Sunblade Vanguard', 'Fighter', 'Twin Solar Greatswords', '#FF9F1C', [640, 320, 64, 0, 36, 345, 1.8],
    ['Solar Edge', 'Basic attacks build Solar charges; every third attack burns the target.'],
    [['Solar Cleave', 5, 35, 'Sweep both greatswords through a wide cone, damaging enemies in front.'],
     ['Blazing Cyclone', 10, 50, 'Spin with both blades, dealing repeated damage to nearby enemies.'],
     ['Dawn Rush', 12, 40, 'Dash forward and strike the first enemy in your path.'],
     ['Meteor Judgment', 80, 100, 'Leap into the air and slam down, creating a devastating solar impact.']]),
  champ('Vespera', 'The Void Reaper', 'Assassin', 'Phase-Link Crescent Scythe', '#A855F7', [570, 340, 62, 20, 28, 350, 1.8],
    ['Soul Harvest', 'Champion takedowns refresh a portion of your ability cooldowns.'],
    [['Crescent Rend', 5, 35, 'Swing the scythe in a crescent, dealing bonus damage to wounded enemies.'],
     ['Void Tether', 11, 55, 'Tether an enemy; if the tether holds, root and damage them.'],
     ['Phase Blink', 12, 45, 'Blink through the void and emerge behind your target.'],
     ['Event Horizon', 80, 100, 'Mark nearby enemies, then execute low-health targets in a void collapse.']]),
  champ('Bramwell', 'The Iron Bastion', 'Tank', 'Hydraulic Siege Hammer & Tower Shield', '#3B82F6', [720, 300, 58, 0, 45, 330, 1.8],
    ['Convoy Bodyguard', 'Nearby allied convoys take reduced damage while Bramwell is alive.'],
    [['Hammer Drive', 6, 35, 'Smash the ground in a line, damaging and slowing enemies.'],
     ['Shield Wall', 12, 50, 'Raise a directional shield that blocks incoming damage and projectiles.'],
     ['Hydraulic Charge', 13, 45, 'Charge toward an allied champion or convoy and grant it a shield.'],
     ['Bastion Quake', 90, 100, 'Trigger a massive earthquake that knocks up and damages surrounding enemies.']]),
  champ('Sera', 'The Astral Weaver', 'Mage', 'Orbiting Starlight Grimoire & Prism Staff', '#0AC8B9', [520, 480, 48, 45, 22, 330, 7],
    ['Starlight', 'Ability hits empower the next basic attack with bonus magic damage.'],
    [['Prism Lance', 5, 45, 'Fire a long-range beam of concentrated starlight.'],
     ['Constellation Bind', 11, 60, 'Create a constellation that roots enemies caught within it.'],
     ['Astral Step', 14, 50, 'Blink a short distance and leave behind a damaging burst of light.'],
     ['Starfall', 90, 120, 'Call down a prolonged rain of stars across a large area.']]),
  champ('Jettrix', 'The Railgun Ace', 'Marksman', 'Twin-Barrel Rail Carbine', '#22D3EE', [540, 340, 62, 0, 25, 335, 6.5],
    ['Overcharged Rounds', 'Every fourth basic attack pierces enemies and deals bonus damage.'],
    [['Rail Shot', 6, 40, 'Fire a high-velocity shot that pierces every enemy in a line.'],
     ['Suppression Burst', 10, 50, 'Unleash a cone of rounds that slows enemies.'],
     ['Overdrive Dash', 11, 35, 'Jet-dash in the target direction and gain attack speed.'],
     ['Hyperrail Cannon', 80, 100, 'Fire an enormous piercing rail blast across the battlefield.']]),
  champ('Mordekai', 'The Cinder Warden', 'Tank', 'Molten Chain Flail', '#EF4444', [700, 320, 60, 15, 42, 335, 2],
    ['Cinder Armor', 'Taking damage ignites a burning aura around nearby enemies.'],
    [['Molten Hook', 9, 50, 'Hurl a chain to pull the first enemy hit toward you, dragging monsters away from convoys.'],
     ['Burning Sweep', 6, 35, 'Swing the flail around you, burning nearby enemies.'],
     ['Ember Guard', 12, 45, 'Gain a shield that explodes in flames when it expires.'],
     ['Furnace Dominion', 90, 100, 'Create a molten arena that damages and slows all enemies inside.']]),
  champ('Nyxia', 'The Mirror Blade', 'Assassin', 'Dual Glass-Edge Katanas', '#EC4899', [560, 320, 65, 0, 27, 350, 1.7],
    ['Shattered Reflections', 'Damaging an enemy with an ability resets part of Mirror Dash cooldown.'],
    [['Glass Slash', 4, 30, 'Strike twice with both katanas, cutting all enemies in front.'],
     ['Mirror Decoy', 14, 50, 'Leave a decoy that explodes into glass shards.'],
     ['Mirror Dash', 10, 40, 'Dash through a target; the cooldown resets on a takedown.'],
     ['Thousand Shards', 80, 100, 'Blink between nearby enemies, unleashing a storm of glass cuts.']]),
  champ('Orin', 'The Storm Caller', 'Mage', 'Tesla Halberd', '#60A5FA', [550, 460, 50, 40, 25, 335, 6],
    ['Static Charge', 'Attacks and abilities apply static; stacked targets release chain lightning.'],
    [['Chain Lightning', 5, 45, 'Launch lightning that jumps between nearby enemies.'],
     ['Tempest Field', 12, 65, 'Summon a storm zone that damages and slows enemies.'],
     ['Thunder Step', 13, 40, 'Dash forward in a flash of lightning, shocking nearby enemies.'],
     ['Eye of the Storm', 90, 120, 'Summon a massive tempest that repeatedly strikes enemies and stuns them.']]),
  champ('Taliah', 'The Thorn Empress', 'Support', 'Living Briar Whip-Staff', '#1FCB8A', [560, 450, 48, 35, 28, 335, 5.5],
    ['Living Grove', 'Taliah and nearby allied convoys slowly regenerate health.'],
    [['Briar Lash', 5, 40, 'Crack the whip in a line, damaging and slowing enemies.'],
     ['Verdant Renewal', 10, 60, 'Heal an allied champion or repair an allied convoy over time.'],
     ['Root Snare', 12, 55, 'Raise roots beneath a target area, rooting enemies.'],
     ['Empress of Thorns', 90, 110, 'Grant nearby allies and convoys a shield while rooting surrounding enemies.']]),
  champ('Garrick', 'The Timber Breaker', 'Fighter', 'Rocket-Powered Twin Battleaxes', '#F97316', [650, 300, 66, 0, 34, 350, 1.8],
    ['Hunter\'s Fury', 'Damaging forest monsters grants attack speed and restores a small amount of health.'],
    [['Spinning Axes', 6, 35, 'Throw two spinning axes that damage enemies on the way out and back.'],
     ['Berserker Roar', 12, 40, 'Gain attack speed and lifesteal for a short duration.'],
     ['Rocket Leap', 11, 45, 'Rocket into the target area, damaging enemies on landing.'],
     ['Timberstorm', 80, 100, 'Become a whirling axe storm, repeatedly damaging and knocking back enemies.']]),
  champ('Lyra', 'The Pulse Archer', 'Marksman', 'Hard-Light Compound Longbow', '#F0E6D2', [530, 350, 61, 15, 24, 330, 7],
    ['Focused Light', 'Basic attacks on the same target build bonus damage.'],
    [['Pulse Arrow', 5, 35, 'Fire a piercing arrow of hard light.'],
     ['Radiant Volley', 10, 55, 'Rain arrows over an area, damaging and slowing enemies.'],
     ['Lightstep', 12, 40, 'Leap backward and empower your next basic attack.'],
     ['Horizon Arrow', 80, 100, 'Fire a global piercing arrow that reveals and damages enemies hit.']]),
  champ('Zephyr', 'The Chrono Trickster', 'Mage', 'Floating Pendulum Chakram', '#C084FC', [530, 460, 48, 42, 23, 335, 6],
    ['Borrowed Time', 'Hitting enemies with abilities reduces the cooldowns of your basic abilities.'],
    [['Pendulum Throw', 5, 40, 'Throw the chakram forward; it damages enemies going out and returning.'],
     ['Time Bubble', 11, 60, 'Create a bubble that heavily slows enemies inside it.'],
     ['Rewind', 14, 50, 'Mark your position, then return to it and restore some health.'],
     ['Stasis Dome', 90, 120, 'Create a dome that places enemies in stasis and protects allied units.']]),
  champ('Korr', 'The Frost Juggernaut', 'Tank', 'Glacial Anchor Greataxe', '#67E8F9', [730, 300, 59, 10, 44, 330, 2],
    ['Permafrost', 'Basic attacks chill enemies, slightly reducing their movement speed.'],
    [['Anchor Cleave', 6, 35, 'Swing the glacial axe, damaging and slowing enemies.'],
     ['Frost Breath', 10, 50, 'Exhale a cone of frost that freezes enemies after repeated exposure.'],
     ['Ice Wall', 14, 55, 'Raise a wall of ice that blocks enemy movement.'],
     ['Glacier Shatter', 90, 100, 'Shatter the frozen ground around you, damaging and stunning enemies.']]),
  champ('Vexel', 'The Plague Alchemist', 'Assassin', 'Twin Venom Hand-Crossbows', '#84CC16', [550, 350, 58, 25, 26, 345, 5.5],
    ['Virulence', 'Attacks apply stacking poison that deals damage over time.'],
    [['Venom Bolt', 5, 35, 'Fire a toxic bolt that spreads poison to nearby enemies.'],
     ['Toxic Smoke', 13, 50, 'Release a smoke cloud, becoming stealthed while inside it.'],
     ['Alchemical Vault', 11, 40, 'Vault sideways and leave a poisonous trail.'],
     ['Plague Burst', 80, 100, 'Detonate all poison stacks on nearby enemies and spread a virulent cloud.']]),
  champ('Solstice', 'The Dawn Cleric', 'Support', 'Radiant Banner-Lance', '#FACC15', [620, 400, 56, 25, 35, 340, 2],
    ['Dawn\'s Oath', 'Basic attacks reduce the cooldown of your shielding abilities.'],
    [['Lance Charge', 8, 40, 'Charge forward with the banner-lance, damaging and knocking aside enemies.'],
     ['Radiant Aegis', 11, 55, 'Shield nearby allied champions and convoys.'],
     ['Banner of Hope', 12, 50, 'Plant a banner that heals allies and increases their movement speed.'],
     ['Solar Sanctuary', 90, 110, 'Create a solar dome that heals allies and burns enemies within it.']])
];

export const CANONICAL_CHAMPIONS: ChampionDefinition[] = CHAMPIONS.map((c, i) => normalizeChampion(c, i));

export function escapeHtml(value: unknown): string {
  return String(value ?? '').replace(/[&<>"']/g, c =>
    c === '&' ? '&amp;' : c === '<' ? '&lt;' : c === '>' ? '&gt;' : c === '"' ? '&quot;' : '&#39;');
}

type Obj = Record<string, unknown>;
function obj(v: unknown): Obj {
  return v !== null && typeof v === 'object' ? v as Obj : {};
}
function first(o: Obj, ...keys: string[]): unknown {
  for (const k of keys) if (o[k] !== undefined && o[k] !== null) return o[k];
  return undefined;
}
function num(v: unknown, fallback: number): number {
  if (Array.isArray(v)) v = v[0];
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}
export function cssColor(v: unknown, fallback = '#C8AA6E'): string {
  if (typeof v === 'number' && Number.isFinite(v)) return '#' + (v & 0xffffff).toString(16).padStart(6, '0');
  if (typeof v === 'string' && (/^#[0-9a-f]{3,8}$/i.test(v) || /^[a-z]+$/i.test(v))) return v;
  return fallback;
}
function label(v: unknown, fallback = ''): string {
  if (typeof v === 'string') return v;
  if (Array.isArray(v)) return v.map(x => label(x)).join(' / ');
  const o = obj(v);
  const n = first(o, 'name', 'label', 'type', 'style');
  return typeof n === 'string' ? n : fallback;
}

/** Accepts canonical game data with common field aliases without requiring a dependency on other pods. */
export function normalizeChampion(input: unknown, index = 0): ChampionDefinition {
  const c = obj(input);
  const name = label(c.name, 'Champion ' + (index + 1));
  const id = String(first(c, 'id') ?? name.toLowerCase());
  const base = DEFAULT_CHAMPIONS.find(d => d.id === id.toLowerCase() || d.name.toLowerCase() === name.toLowerCase());
  const fb = base ?? DEFAULT_CHAMPIONS[index % DEFAULT_CHAMPIONS.length];
  const st = { ...c, ...obj(c.baseStats), ...obj(c.stats) } as Obj;
  const palette = obj(c.palette);
  let color = cssColor(first(c, 'color', 'accentColor') ?? first(palette, 'primary', 'accent', 'glow', 'main'), base ? base.color : '#C8AA6E');
  // Keep dark champion palettes readable against the navy interface.
  if (/^#[0-9a-f]{6}$/i.test(color)) {
    const rgb = [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16));
    const lum = (.2126 * rgb[0] + .7152 * rgb[1] + .0722 * rgb[2]) / 255;
    if (lum < .38) {
      const accent = cssColor(first(palette, 'accent', 'emissive') ?? base?.color ?? '#C8AA6E');
      if (accent !== color && /^#[0-9a-f]{6}$/i.test(accent)) {
        const ar = [1, 3, 5].map(i => parseInt(accent.slice(i, i + 2), 16));
        const al = (.2126 * ar[0] + .7152 * ar[1] + .0722 * ar[2]) / 255;
        if (al >= .38) color = accent;
      }
      if (color === cssColor(first(c, 'color', 'accentColor') ?? first(palette, 'primary', 'accent', 'glow', 'main'), base ? base.color : '#C8AA6E')) {
        color = '#' + rgb.map(v => Math.round(v + (255 - v) * .45).toString(16).padStart(2, '0')).join('');
      }
    }
  }
  const rawAbilities = first(c, 'abilities', 'skills');
  const abilities = {} as Record<AbilityKey, AbilityDefinition>;
  ABILITY_KEYS.forEach((key, i) => {
    let raw: unknown;
    if (Array.isArray(rawAbilities)) {
      raw = rawAbilities.find(a => String(first(obj(a), 'key', 'slot', 'hotkey') ?? '').toUpperCase() === key);
      if (!raw) {
        const list = rawAbilities.filter(a => String(first(obj(a), 'key', 'slot', 'hotkey') ?? '').toLowerCase() !== 'passive');
        raw = list[i];
      }
    } else {
      const a = obj(rawAbilities);
      raw = a[key] ?? a[key.toLowerCase()];
    }
    const a = obj(raw);
    const f = fb.abilities[key];
    abilities[key] = raw ? {
      key,
      name: label(a.name, f.name),
      icon: label(a.icon, f.icon),
      tag: label(first(a, 'tag', 'type', 'kind'), f.tag),
      cooldown: num(first(a, 'cooldown', 'cooldowns', 'cd'), f.cooldown),
      manaCost: num(first(a, 'manaCost', 'mana', 'cost', 'manaCosts'), f.manaCost),
      description: label(first(a, 'description', 'desc'), '')
    } : { ...f };
  });
  const p = obj(c.passive);
  const portrait = first(c, 'portrait', 'portraitUrl', 'image');
  return {
    id, name,
    title: label(c.title, base?.title ?? ''),
    role: label(first(c, 'role', 'roles', 'class'), fb.role),
    weapon: label(first(c, 'weapon', 'weaponName'), base?.weapon ?? ''),
    color,
    portrait: typeof portrait === 'string' ? portrait : undefined,
    description: label(first(c, 'description', 'lore'), base?.description ?? ''),
    stats: {
      hp: num(first(st, 'hp', 'maxHp', 'health', 'maxHealth'), fb.stats.hp),
      mana: num(first(st, 'mana', 'maxMana'), fb.stats.mana),
      ad: num(first(st, 'ad', 'attackDamage', 'attack', 'damage'), fb.stats.ad),
      ap: num(first(st, 'ap', 'abilityPower', 'spellPower'), base ? base.stats.ap : 0),
      armor: num(first(st, 'armor', 'defence', 'defense'), fb.stats.armor),
      moveSpeed: num(first(st, 'moveSpeed', 'movementSpeed', 'speed'), fb.stats.moveSpeed),
      range: num(first(st, 'range', 'attackRange'), fb.stats.range)
    },
    passive: c.passive ? {
      name: label(p.name, 'Passive'),
      description: label(first(p, 'description', 'desc'), typeof c.passive === 'string' ? c.passive : ''),
      icon: label(p.icon, '✧')
    } : { ...fb.passive },
    abilities
  };
}

export function iconMarkup(icon: string | undefined, fallback = '✦'): string {
  const v = icon || fallback;
  if (/^(?:https?:\/\/|\/|\.\/|\.\.\/|data:image\/)/.test(v) || /\.(png|jpe?g|webp|svg|gif)$/i.test(v)) {
    return '<img src="' + escapeHtml(v) + '" alt="" draggable="false">';
  }
  return escapeHtml(v.length > 3 ? v.slice(0, 2).toUpperCase() : v);
}

export function portraitMarkup(c: Pick<ChampionDefinition, 'name' | 'color' | 'weapon' | 'portrait'>): string {
  if (c.portrait) return '<span class="cr-portrait" style="--accent:' + cssColor(c.color) + '"><img src="' + escapeHtml(c.portrait) + '" alt="" draggable="false"></span>';
  const w = c.weapon.toLowerCase();
  let weapon: string;
  if (/bow|longbow/.test(w) && !/crossbow/.test(w)) {
    weapon = '<path d="M65 12 Q112 50 65 90 M65 12 L65 90 M35 51 H96 M87 44 L97 51 L87 58"/>';
  } else if (/scythe/.test(w)) {
    weapon = '<path d="M30 92 L72 15 M72 15 Q30 5 18 37 Q43 20 68 27 M72 15 Q91 18 94 30"/>';
  } else if (/hammer|flail|axe|anchor/.test(w)) {
    weapon = '<path d="M35 91 L66 23 M45 18 L85 30 L78 49 L39 37 Z M45 18 Q25 17 25 37 L39 37"/>';
  } else if (/staff|grimoire|chakram/.test(w)) {
    weapon = '<path d="M50 94 L50 40 M50 10 L66 28 L50 46 L34 28 Z"/><circle cx="50" cy="28" r="23" stroke-dasharray="5 5"/>';
  } else if (/carbine|crossbow/.test(w)) {
    weapon = '<path d="M15 43 H88 V53 H48 L40 73 H28 L34 53 H15 Z M55 43 V35 H72 V43 M88 48 H98"/>';
  } else if (/lance|halberd/.test(w)) {
    weapon = '<path d="M25 92 L70 25 M70 25 L79 8 L80 32 Z M68 31 L91 31 L80 48 L59 43"/>';
  } else {
    weapon = '<path d="M22 88 L73 20 L84 10 L81 27 L30 94 M20 72 L43 91 M78 88 L27 20 L16 10 L19 27 L70 94 M57 91 L80 72"/>';
  }
  return '<span class="cr-portrait" style="--accent:' + cssColor(c.color) + '" aria-hidden="true">' +
    '<svg viewBox="0 0 100 100" focusable="false"><circle class="cr-portrait-halo" cx="50" cy="48" r="36"/>' +
    '<path class="cr-portrait-figure" d="M50 17 C35 17 31 30 33 43 L27 52 L37 57 L34 66 Q50 78 66 66 L63 57 L73 52 L67 43 C69 30 65 17 50 17 Z M35 68 L15 80 L8 100 H92 L85 80 L65 68 Z"/>' +
    '<g class="cr-portrait-weapon">' + weapon + '</g></svg></span>';
}

export interface MatchStartConfig {
  mode: GameMode;
  championId: string;
  champion: ChampionDefinition;
  teamSize: number;
  lanes: number;
}

export interface ChampionSelectOptions {
  champions?: readonly unknown[];
  mode?: GameMode;
  championId?: string;
  title?: string;
  onStartMatch?: (config: MatchStartConfig) => void;
  onSelect?: (champion: ChampionDefinition) => void;
  onModeChange?: (mode: GameMode) => void;
}

export function resolveContainer(container?: HTMLElement | string | null): HTMLElement {
  if (typeof container === 'string') {
    const el = document.querySelector<HTMLElement>(container);
    if (!el) throw new Error('UI container not found: ' + container);
    return el;
  }
  return container ?? document.body;
}

export class ChampionSelect {
  readonly element: HTMLElement;
  private container: HTMLElement;
  private options: ChampionSelectOptions;
  private champions: ChampionDefinition[];
  private mode: GameMode;
  private selectedId: string;
  private screen: 'mode' | 'champion' = 'mode';
  private role = 'All';
  private query = '';
  private locked = false;
  private destroyed = false;

  constructor(container?: HTMLElement | string, options?: ChampionSelectOptions);
  constructor(options: ChampionSelectOptions);
  constructor(container: HTMLElement | string | ChampionSelectOptions = document.body, options: ChampionSelectOptions = {}) {
    if (typeof container === 'object' && !(container instanceof HTMLElement)) {
      options = container;
      container = document.body;
    }
    this.container = resolveContainer(container as HTMLElement | string);
    this.options = options;
    this.champions = options.champions?.length ? options.champions.map(normalizeChampion) : CANONICAL_CHAMPIONS.map((c, i) => normalizeChampion(c, i));
    this.mode = options.mode ?? '3v3';
    this.selectedId = this.champions.find(c => c.id === options.championId)?.id ?? this.champions[0].id;
    this.element = document.createElement('div');
    this.element.className = 'cr-ui cr-select';
    this.container.appendChild(this.element);
    this.element.addEventListener('click', this.onClick);
    this.element.addEventListener('input', this.onInput);
    this.render();
  }

  show(screen?: 'mode' | 'champion'): void {
    if (this.destroyed) return;
    if (!this.element.isConnected) this.container.appendChild(this.element);
    if (screen) this.screen = screen;
    this.locked = false;
    this.element.hidden = false;
    this.render();
  }
  hide(): void { this.element.hidden = true; }
  destroy(): void {
    this.element.removeEventListener('click', this.onClick);
    this.element.removeEventListener('input', this.onInput);
    this.element.remove();
    this.destroyed = true;
  }
  setChampions(champions: readonly unknown[]): void {
    if (!champions.length) return;
    this.champions = champions.map(normalizeChampion);
    if (!this.champions.some(c => c.id === this.selectedId)) this.selectedId = this.champions[0].id;
    this.render();
  }
  getSelection(): MatchStartConfig {
    const champion = this.champions.find(c => c.id === this.selectedId) ?? this.champions[0];
    const m = GAME_MODES[this.mode];
    return { mode: this.mode, championId: champion.id, champion, teamSize: m.teamSize, lanes: m.lanes };
  }

  private render(): void {
    const title = escapeHtml(this.options.title ?? 'CONVOY RIFT');
    const header = '<header class="cr-select-header"><div class="cr-brand"><span class="cr-brand-mark">◆</span><div><div class="cr-eyebrow">THE FOREST AWAKENS</div><h1>' + title + '</h1></div></div>' +
      '<nav class="cr-steps" aria-label="Match setup"><span class="' + (this.screen === 'mode' ? 'active' : '') + '">01 &nbsp; BATTLEFIELD</span><i></i><span class="' + (this.screen === 'champion' ? 'active' : '') + '">02 &nbsp; CHAMPION</span></nav></header>';
    this.element.innerHTML = header + (this.screen === 'mode' ? this.modeMarkup() : this.championMarkup());
    if (this.screen === 'champion') {
      this.renderGrid();
      this.renderDetail();
    }
  }

  private modeMarkup(): string {
    const cards = Object.values(GAME_MODES).map(m => {
      let lanes = '';
      if (m.lanes === 3) lanes = '<path d="M15 85 V15 H85 M15 85 L85 15 M15 85 H85 V15"/>';
      else lanes = '<path d="M15 85 V15 H85 M15 85 V48 L48 15 H85 M15 85 H48 L85 48 V15 M15 85 H85 V15"/>';
      return '<button type="button" class="cr-mode-card ' + (this.mode === m.id ? 'selected' : '') + '" data-mode="' + m.id + '" aria-pressed="' + (this.mode === m.id) + '">' +
        '<div class="cr-mode-art"><svg viewBox="0 0 100 100" aria-hidden="true"><path class="cr-mode-river" d="M8 8 L92 92"/><g class="cr-mode-lanes">' + lanes + '</g><circle cx="15" cy="85" r="6" fill="#1FCB8A"/><circle cx="85" cy="15" r="6" fill="#E84057"/></svg><span class="cr-mode-size">' + m.id + '</span></div>' +
        '<div class="cr-mode-body"><div class="cr-eyebrow">' + m.lanes + ' LANES &nbsp; / &nbsp; ' + m.duration.toUpperCase() + '</div><h2>' + m.name + '</h2><p>' + m.description + '</p>' +
        '<ul><li><span>Teams</span><b>' + m.teamSize + ' vs ' + m.teamSize + '</b></li><li><span>Lanes</span><b>' + m.laneNames.join(' · ') + '</b></li><li><span>Jungle</span><b>' + m.forest + '</b></li><li><span>Convoys</span><b>' + m.convoy + '</b></li><li><span>Battlefield</span><b>' + m.mapSize + ' × ' + m.mapSize + ' m</b></li></ul></div></button>';
    }).join('');
    return '<main class="cr-mode-screen"><div class="cr-hero-copy"><div class="cr-eyebrow">ESCORT THE CONVOY &nbsp; • &nbsp; DEFY THE WILD</div><h2>Choose your battlefield</h2><p>Hold the lanes. Hunt the forest. Destroy the enemy Nexus.</p></div>' +
      '<div class="cr-mode-grid">' + cards + '</div><footer class="cr-select-footer"><div class="cr-footer-note">Every 60 seconds, transport convoys roll out — and the forest comes hunting.</div><button type="button" class="cr-primary" data-action="continue">Choose Champion <span>→</span></button></footer></main>';
  }

  private championMarkup(): string {
    const roles = ['All', ...new Set(this.champions.map(c => c.role))];
    const m = GAME_MODES[this.mode];
    return '<main class="cr-champion-screen"><section class="cr-roster"><div class="cr-roster-head"><div><div class="cr-eyebrow">' + m.id + ' ' + m.name.toUpperCase() + ' &nbsp; / &nbsp; ' + m.lanes + ' LANES</div><h2>Choose your champion</h2></div><span class="cr-count">' + this.champions.length + ' CHAMPIONS</span></div>' +
      '<div class="cr-filters"><div class="cr-role-filters">' + roles.map(r => '<button type="button" data-role="' + escapeHtml(r) + '" class="' + (r === this.role ? 'active' : '') + '" aria-pressed="' + (r === this.role) + '">' + escapeHtml(r) + '</button>').join('') + '</div>' +
      '<input class="cr-search" type="search" placeholder="Search champions or weapons…" aria-label="Search champions or weapons" value="' + escapeHtml(this.query) + '"></div><div class="cr-champion-grid"></div></section>' +
      '<aside class="cr-detail"></aside></main><footer class="cr-select-footer cr-champion-footer"><button type="button" class="cr-secondary" data-action="back">← Change battlefield</button><div class="cr-selection-summary"></div><button type="button" class="cr-primary" data-action="start">Lock In &amp; Start Match <span>→</span></button></footer>';
  }

  private renderGrid(): void {
    const grid = this.element.querySelector<HTMLElement>('.cr-champion-grid');
    if (!grid) return;
    const q = this.query.trim().toLowerCase();
    const list = this.champions.filter(c => (this.role === 'All' || c.role === this.role) &&
      (!q || [c.name, c.title, c.role, c.weapon].some(s => s.toLowerCase().includes(q))));
    grid.innerHTML = list.length ? list.map(c =>
      '<button type="button" class="cr-champion-card ' + (c.id === this.selectedId ? 'selected' : '') + '" data-champion="' + escapeHtml(c.id) + '" aria-pressed="' + (c.id === this.selectedId) + '" style="--accent:' + c.color + '">' +
      portraitMarkup(c) + '<span class="cr-card-info"><b>' + escapeHtml(c.name) + '</b><small>' + escapeHtml(c.role) + '</small><span>' + escapeHtml(c.weapon) + '</span></span><span class="cr-card-check">◆</span></button>'
    ).join('') : '<div class="cr-empty">No champions match your search.</div>';
  }

  private renderDetail(): void {
    const detail = this.element.querySelector<HTMLElement>('.cr-detail');
    if (!detail) return;
    const c = this.getSelection().champion;
    const s = c.stats;
    const stats: [string, string | number][] = [
      ['Health', s.hp], ['Attack Damage', s.ad], ['Ability Power', s.ap],
      ['Armor', s.armor], ['Move Speed', scaledTravelSpeed(s.moveSpeed)], ['Range', s.range]
    ];
    detail.style.setProperty('--accent', c.color);
    detail.innerHTML = '<div class="cr-detail-hero">' + portraitMarkup(c) + '<div><div class="cr-eyebrow">' + escapeHtml(c.role) + '</div><h2>' + escapeHtml(c.name) + '</h2><div class="cr-detail-title">' + escapeHtml(c.title) + '</div><div class="cr-weapon"><span>WEAPON</span>' + escapeHtml(c.weapon) + '</div></div></div>' +
      '<div class="cr-stats">' + stats.map(([k, v]) => '<div><span>' + k + '</span><b>' + v + '</b></div>').join('') + '</div>' +
      '<div class="cr-passive"><span class="cr-ability-icon">✧</span><div><b>' + escapeHtml(c.passive.name) + ' <small>PASSIVE</small></b><p>' + escapeHtml(c.passive.description) + '</p></div></div>' +
      '<div class="cr-detail-abilities">' + ABILITY_KEYS.map(k => {
        const a = c.abilities[k];
        return '<div class="cr-detail-ability"><span class="cr-ability-icon">' + iconMarkup(a.icon) + '<em>' + k + '</em></span><div><div class="cr-ability-heading"><b>' + escapeHtml(a.name) + '</b><span>' + a.cooldown + 's &nbsp;·&nbsp; <i>' + a.manaCost + ' mana</i></span></div><small class="cr-tag">' + escapeHtml(a.tag) + '</small><p>' + escapeHtml(a.description) + '</p></div></div>';
      }).join('') + '</div>';
    const summary = this.element.querySelector<HTMLElement>('.cr-selection-summary');
    if (summary) summary.innerHTML = 'Deploying as <b>' + escapeHtml(c.name) + '</b> &nbsp;·&nbsp; ' + this.mode + ' ' + GAME_MODES[this.mode].name;
  }

  private onInput = (e: Event): void => {
    const t = e.target as HTMLElement;
    if (t instanceof HTMLInputElement && t.classList.contains('cr-search')) {
      this.query = t.value;
      this.renderGrid();
    }
  };

  private onClick = (e: MouseEvent): void => {
    const button = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
    if (!button || !this.element.contains(button) || button.disabled) return;
    const d = button.dataset;
    if (d.mode && (d.mode === '2v2' || d.mode === '3v3' || d.mode === '5v5')) {
      this.mode = d.mode;
      this.options.onModeChange?.(this.mode);
      this.element.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach(b => {
        const active = b.dataset.mode === this.mode;
        b.classList.toggle('selected', active);
        b.setAttribute('aria-pressed', String(active));
      });
    } else if (d.role) {
      this.role = d.role;
      this.element.querySelectorAll<HTMLButtonElement>('[data-role]').forEach(b => {
        b.classList.toggle('active', b.dataset.role === this.role);
        b.setAttribute('aria-pressed', String(b.dataset.role === this.role));
      });
      this.renderGrid();
    } else if (d.champion) {
      this.selectedId = d.champion;
      this.element.querySelectorAll<HTMLButtonElement>('[data-champion]').forEach(b => {
        const active = b.dataset.champion === this.selectedId;
        b.classList.toggle('selected', active);
        b.setAttribute('aria-pressed', String(active));
      });
      this.renderDetail();
      this.options.onSelect?.(this.getSelection().champion);
    } else if (d.action === 'continue') {
      this.screen = 'champion';
      this.render();
    } else if (d.action === 'back') {
      this.screen = 'mode';
      this.render();
    } else if (d.action === 'start' && !this.locked) {
      this.locked = true;
      button.disabled = true;
      button.textContent = 'Deploying…';
      try {
        this.options.onStartMatch?.(this.getSelection());
      } catch (err) {
        this.locked = false;
        button.disabled = false;
        button.textContent = 'Lock In & Start Match →';
        throw err;
      }
    }
  };
}
