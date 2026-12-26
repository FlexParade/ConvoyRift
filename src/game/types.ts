/**
 * Shared gameplay types for the Convoy Rift simulation (src/game).
 * Coordinate system: right-handed Three.js world units (1 unit = 1 m), Y up,
 * gameplay on the XZ plane, map centered at (0, 0).
 * Blue base = Southwest (-half, +half); Red base = Northeast (+half, -half).
 */

export type TeamId = 'blue' | 'red';
export type NeutralTeam = 'neutral';
export type AnyTeam = TeamId | NeutralTeam;
export type GameMode = '2v2' | '3v3' | '5v5';
export type LaneId = 'top' | 'mid' | 'bot' | 'upper-mid' | 'lower-mid';
export type AbilitySlot = 'Q' | 'W' | 'E' | 'R';
export type Vec2 = { x: number; z: number };

export type EntityKind = 'champion' | 'minion' | 'turret' | 'nexus' | 'convoy' | 'monster';
export type DamageType = 'physical' | 'magic' | 'true';
export type StatusKind =
  | 'stun' | 'root' | 'slow' | 'shield' | 'haste' | 'stealth' | 'burn'
  | 'convoy_buff' | 'monster_buff' | 'damage_buff' | 'turret_emp' | 'mark';

export interface StatusEffect {
  kind: StatusKind;
  /** Seconds remaining. */
  remaining: number;
  /** Magnitude: slow fraction, shield HP, haste fraction, burn DPS, etc. */
  power: number;
  sourceId?: string;
  /** Burn damage type (defaults to magic). */
  damageType?: DamageType;
}

export type ChampionRole = 'Fighter' | 'Assassin' | 'Tank' | 'Mage' | 'Marksman' | 'Support';
export type AttackType = 'melee' | 'ranged';

export type AbilityTargeting = 'skillshot' | 'targeted' | 'ground' | 'self' | 'cone' | 'dash' | 'blink';

export interface AbilityBuff {
  haste?: number;
  damageBuff?: number;
  stealth?: boolean;
  shield?: number;
  duration: number;
}

export interface AbilityDef {
  id: string;
  name: string;
  slot: AbilitySlot;
  targeting: AbilityTargeting;
  damageType: DamageType | 'none';
  baseDamage: number;
  adRatio: number;
  apRatio: number;
  cooldown: number;
  manaCost: number;
  range: number;
  radius: number;
  projectileSpeed: number;
  /** Skillshot half-width / line width. */
  width: number;
  cc?: 'stun' | 'root' | 'slow' | 'knockup';
  ccDuration?: number;
  /** Slow fraction (0..1). */
  slowPower?: number;
  heal?: number;
  shield?: number;
  dashDistance?: number;
  pierce?: boolean;
  /** Returns to caster (boomerang) hitting twice. */
  boomerang?: boolean;
  /** Pulls hit enemies toward the caster. */
  pull?: boolean;
  /** Knocks hit enemies away from the impact. */
  knockback?: number;
  dotDamage?: number;
  dotDuration?: number;
  buff?: AbilityBuff;
  /** Bonus damage fraction vs targets below 35% HP. */
  executeBonus?: number;
  /** Heals/shields allies (including self) instead of / in addition to damaging. */
  allyTarget?: boolean;
  /** Zone lifetime in seconds for ground AoE (0 = instant). */
  zoneDuration?: number;
  /** Extra bounces for chain effects. */
  chain?: number;
  description: string;
  vfxColor: string;
}

export interface ChampionStats {
  hp: number;
  mana: number;
  ad: number;
  ap: number;
  armor: number;
  mr: number;
  moveSpeed: number;
  attackRange: number;
  attackSpeed: number;
  hpPerLevel: number;
  manaPerLevel: number;
  adPerLevel: number;
  apPerLevel: number;
  armorPerLevel: number;
  mrPerLevel: number;
}

export interface ChampionDef {
  id: string;
  name: string;
  title: string;
  role: ChampionRole;
  attackType: AttackType;
  weapon: string;
  stats: ChampionStats;
  abilities: Record<AbilitySlot, AbilityDef>;
  passive: string;
  color: string;
}

export interface InventorySlot {
  slotIndex: number;
  itemId: string;
  quantity: number;
}

export interface ActivePotionEffect {
  itemId: string;
  kind: 'health' | 'mana';
  remaining: number;
  /** Total amount still to be restored over the remaining duration. */
  remainingAmount: number;
  duration: number;
}

export interface ItemBonuses {
  ad: number;
  ap: number;
  maxHp: number;
  maxMana: number;
  armor: number;
  mr: number;
  attackSpeedPct: number;
  moveSpeed: number;
  armorPenPct: number;
  magicPenPct: number;
  lifestealPct: number;
  omnivampPct: number;
  hpRegen: number;
  manaRegen: number;
  rampPassive: boolean;
  /** Percentage bonuses from items (0.15 = +15%) applied to base + level-scaled stats. */
  adPct: number;
  apPct: number;
  armorPct: number;
  mrPct: number;
  maxHpPct: number;
  moveSpeedPct: number;
  /** Item contribution currently baked into the champion's live stat fields (flat + percentage). */
  applied: { ad: number; ap: number; armor: number; mr: number; maxHp: number };
}

export interface ComputedChampionStats {
  maxHp: number;
  maxMana: number;
  ad: number;
  ap: number;
  armor: number;
  mr: number;
  moveSpeed: number;
  attackRange: number;
  /** Base attack speed including item % bonuses (before ramp stacks / haste). */
  attackSpeed: number;
  /** Live attack speed including ramp stacks, haste and buffs. */
  effectiveAttackSpeed: number;
  effectiveMoveSpeed: number;
  armorPenPct: number;
  magicPenPct: number;
  lifestealPct: number;
  omnivampPct: number;
  hpRegen: number;
  rampAttackSpeedStacks: number;
}

export type LaneMobArchetype = 'lane_minion' | 'lane_elite';
export type ForestMobArchetype = 'forest_stalker' | 'forest_golem' | 'forest_shaman' | 'apex_behemoth';

export interface BushZone {
  id: string;
  x: number;
  z: number;
  radius: number;
  zone: 'lane' | 'river' | 'forest';
}

export interface ChampionState {
  id: string;
  championId: string;
  name: string;
  team: TeamId;
  isPlayer: boolean;
  isBot: boolean;
  role: ChampionRole;
  attackType: AttackType;
  lane: LaneId;
  x: number;
  z: number;
  rotation: number;
  moveTarget: Vec2 | null;
  attackTargetId: string | null;
  attackMoveTarget: Vec2 | null;
  hp: number;
  maxHp: number;
  mana: number;
  maxMana: number;
  ad: number;
  ap: number;
  armor: number;
  mr: number;
  moveSpeed: number;
  attackRange: number;
  attackSpeed: number;
  level: number;
  xp: number;
  xpToNext: number;
  gold: number;
  kills: number;
  deaths: number;
  assists: number;
  cs: number;
  convoysEscorted: number;
  monstersSlain: number;
  skillPoints: number;
  abilityRanks: Record<AbilitySlot, number>;
  cooldowns: Record<AbilitySlot, number>;
  maxCooldowns: Record<AbilitySlot, number>;
  attackCooldown: number;
  respawnTimer: number;
  alive: boolean;
  effects: StatusEffect[];
  /** Recent damagers for assist credit: championId -> match time. */
  recentDamagers: Record<string, number>;
  radius: number;
  upgradesBought: number;
  // --- Item shop ---
  inventory: InventorySlot[];
  itemBonuses: ItemBonuses;
  computedStats: ComputedChampionStats;
  rampAttackSpeedStacks: number;
  /** Seconds since last auto-attack (ramp decay). */
  timeSinceAttack: number;
  activePotionEffects: ActivePotionEffect[];
  /** Dedicated potion slots: [0] Health Potion, [1] Mana Potion. Never mixed into the 6 item slots. */
  potionSlots: InventorySlot[];
  // --- Stealth bushes ---
  // --- Motion / animation telemetry ---
  /** Actual X velocity this tick (m/s). */
  vx: number;
  /** Actual Z velocity this tick (m/s). */
  vz: number;
  /** Actual ground speed this tick (m/s); 0 when stopped/arrived. */
  groundSpeed: number;
  isMoving: boolean;
  /** Smoothly interpolated yaw (radians), synced with rotation. */
  facing: number;
  /** Angular velocity this tick (rad/s). */
  turnRate: number;
  /** Suggested AnimationMixer timeScale: isMoving ? clamp(groundSpeed / refWalkSpeed, 0.35, 2.2) : 1. */
  animTimeScale: number;
  isSprinting: boolean;
  isCrouching: boolean;
  inBushId: string | null;
  stealthed: boolean;
  visibleToEnemy: boolean;
  stealthRevealTimer: number;
}

export type MinionType = 'melee' | 'caster' | 'siege' | 'cannon';

export interface MinionState {
  id: string;
  kind: 'minion';
  type: MinionType;
  team: TeamId;
  lane: LaneId;
  x: number;
  z: number;
  rotation: number;
  hp: number;
  maxHp: number;
  ad: number;
  attackRange: number;
  attackSpeed: number;
  moveSpeed: number;
  attackCooldown: number;
  targetId: string | null;
  waypointIndex: number;
  alive: boolean;
  radius: number;
  lastHitBy: string | null;
  archetype: LaneMobArchetype;
  /** Model lookup key for assets/models/manifest.json (safe fallback if missing). */
  modelKey: string;
  scale: number;
  // --- Motion / animation telemetry ---
  /** Actual X velocity this tick (m/s). */
  vx: number;
  /** Actual Z velocity this tick (m/s). */
  vz: number;
  /** Actual ground speed this tick (m/s); 0 when stopped/arrived. */
  groundSpeed: number;
  isMoving: boolean;
  /** Smoothly interpolated yaw (radians), synced with rotation. */
  facing: number;
  /** Angular velocity this tick (rad/s). */
  turnRate: number;
  /** Suggested AnimationMixer timeScale: isMoving ? clamp(groundSpeed / refWalkSpeed, 0.35, 2.2) : 1. */
  animTimeScale: number;
  isSprinting: boolean;
  isCrouching: boolean;
  mobType: LaneMobArchetype;
  waveNumber: number;
  spawnedAt: number;
  goldBounty: number;
  xpBounty: number;
}

export type TurretTier = 'outer' | 'inner' | 'base' | 'nexus';

export interface TurretState {
  id: string;
  kind: 'turret';
  team: TeamId;
  lane: LaneId;
  tier: TurretTier;
  x: number;
  z: number;
  hp: number;
  maxHp: number;
  ad: number;
  range: number;
  attackCooldown: number;
  targetId: string | null;
  /** Consecutive shots on the same champion (escalating damage). */
  heatStacks: number;
  alive: boolean;
  /** Seconds of EMP disable remaining. */
  disabledFor: number;
  radius: number;
}

export interface NexusState {
  id: string;
  kind: 'nexus';
  team: TeamId;
  x: number;
  z: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  vulnerable: boolean;
  radius: number;
}

export type ConvoyType = 'supply' | 'tanker' | 'siege';

export interface ConvoyState {
  id: string;
  kind: 'convoy';
  type: ConvoyType;
  team: TeamId;
  lane: LaneId;
  x: number;
  z: number;
  rotation: number;
  hp: number;
  maxHp: number;
  moveSpeed: number;
  baseMoveSpeed: number;
  waypointIndex: number;
  alive: boolean;
  radius: number;
  slowTimer: number;
  attackCooldown: number;
  /** Armored hull damage mitigation. */
  armor?: number;
  mr?: number;
  /** Champions that damaged nearby monsters / escorted near the truck. */
  escorts: string[];
  // --- Motion / animation telemetry ---
  /** Actual X velocity this tick (m/s). */
  vx: number;
  /** Actual Z velocity this tick (m/s). */
  vz: number;
  /** Actual ground speed this tick (m/s); 0 when stopped/arrived. */
  groundSpeed: number;
  isMoving: boolean;
  /** Smoothly interpolated yaw (radians), synced with rotation. */
  facing: number;
  /** Angular velocity this tick (rad/s). */
  turnRate: number;
  /** Suggested AnimationMixer timeScale: isMoving ? clamp(groundSpeed / refWalkSpeed, 0.35, 2.2) : 1. */
  animTimeScale: number;
  isSprinting: boolean;
  isCrouching: boolean;
  wave: number;
  // --- Stationed lane-crystal defense & pop-out roof gunman ---
  /** True when permanently stationed beside a lane crystal turret. */
  stationed: boolean;
  /** Associated lane crystal turret id when stationed. */
  turretId: string | null;
  /** True while an enemy champion or lane mob is inside close self-defense range. */
  alert: boolean;
  /** Roof gunman pop-out extension (0 = stowed/idle, 1 = fully raised). */
  gunnerExtend: number;
  /** World-space yaw angle (radians) the roof gunman is aiming toward. */
  gunnerYaw: number;
  /** Current enemy target id tracked by the roof gunman. */
  gunnerTargetId: string | null;
  /** Remaining seconds before the roof gunman can fire again. */
  gunnerCooldown: number;
  /** Visual kickback recoil (0..1) decaying after each shot. */
  gunnerRecoil: number;
  /** Solid OBB half-length along forward (+Z) axis (m). */
  halfLength: number;
  /** Solid OBB half-width along lateral (+X) axis (m). */
  halfWidth: number;
}

/** Legacy visual type kept for existing renderer fallbacks. */
export type MonsterType = 'briar_stalker' | 'timber_golem' | 'apex_behemoth';

export interface ForestMonsterState {
  id: string;
  kind: 'monster';
  type: MonsterType;
  /** Neutral jungle mobs, or a side for lane guardian bosses. */
  team: TeamId | 'neutral';
  denId: string;
  x: number;
  z: number;
  rotation: number;
  hp: number;
  maxHp: number;
  ad: number;
  attackRange: number;
  attackSpeed: number;
  moveSpeed: number;
  attackCooldown: number;
  targetId: string | null;
  /** Trail waypoints from den to the middle highway. */
  trail: Vec2[];
  trailIndex: number;
  state: 'emerging' | 'marching' | 'hunting' | 'fighting';
  alive: boolean;
  radius: number;
  aggroTimer: number;
  lastHitBy: string | null;
  recentDamagers: Record<string, number>;
  archetype: ForestMobArchetype;
  modelKey: string;
  scale: number;
  homePos: Vec2;
  armor: number;
  mr: number;
  /** Lane guardian boss (stationary, team-aligned, never despawns). */
  isLaneGuardian?: boolean;
  guardianTier?: 'outer' | 'inner' | 'citadel';
  guardianLane?: LaneId;
  /** Jungle boss (apex behemoth) — persistent until slain. */
  isJungleBoss?: boolean;
  /** Never culled by the monster lifetime filter. */
  persistent?: boolean;
  goldBounty: number;
  xpBounty: number;
  attackStyle: 'melee' | 'ranged';
  /** True while leashing back to the den after dropping aggro. */
  returning: boolean;
  patrolAngle?: number;
  patrolTimer?: number;
  // --- Motion / animation telemetry ---
  /** Actual X velocity this tick (m/s). */
  vx: number;
  /** Actual Z velocity this tick (m/s). */
  vz: number;
  /** Actual ground speed this tick (m/s); 0 when stopped/arrived. */
  groundSpeed: number;
  isMoving: boolean;
  /** Smoothly interpolated yaw (radians), synced with rotation. */
  facing: number;
  /** Angular velocity this tick (rad/s). */
  turnRate: number;
  /** Suggested AnimationMixer timeScale: isMoving ? clamp(groundSpeed / refWalkSpeed, 0.35, 2.2) : 1. */
  animTimeScale: number;
  isSprinting: boolean;
  isCrouching: boolean;
  mobType: ForestMobArchetype;
  patrolTarget?: Vec2 | null;
}

export interface ProjectileState {
  id: string;
  kind: 'projectile';
  ownerId: string;
  team: AnyTeam;
  source: 'auto' | 'ability' | 'turret' | 'convoy';
  abilityId?: string;
  slot?: AbilitySlot;
  x: number;
  z: number;
  vx: number;
  vz: number;
  speed: number;
  radius: number;
  damage: number;
  damageType: DamageType;
  traveled: number;
  maxDistance: number;
  targetId: string | null;
  homing: boolean;
  pierce: boolean;
  hitIds: string[];
  color: string;
  alive: boolean;
  cc?: StatusEffect['kind'] | 'knockup';
  ccDuration?: number;
  slowPower?: number;
  dotDamage?: number;
  dotDuration?: number;
  pull?: boolean;
  boomerang?: boolean;
  returning?: boolean;
  originX: number;
  originZ: number;
}

export interface AoeZoneState {
  id: string;
  kind: 'aoe';
  ownerId: string;
  team: AnyTeam;
  abilityId?: string;
  slot?: AbilitySlot;
  x: number;
  z: number;
  radius: number;
  remaining: number;
  duration: number;
  tickInterval: number;
  tickTimer: number;
  damagePerTick: number;
  damageType: DamageType;
  cc?: StatusEffect['kind'] | 'knockup';
  ccDuration?: number;
  slowPower?: number;
  healPerTick?: number;
  shield?: number;
  color: string;
  alive: boolean;
  instant: boolean;
}

export type GameEventType =
  | 'match_started' | 'match_ended'
  | 'ability_cast' | 'ability_failed' | 'projectile_spawned' | 'projectile_hit'
  | 'aoe_triggered' | 'auto_attack' | 'damage' | 'heal' | 'shield'
  | 'champion_killed' | 'champion_respawned' | 'level_up' | 'ability_upgraded' | 'item_bought'
  | 'minion_wave_spawned' | 'minion_killed'
  | 'turret_destroyed' | 'nexus_vulnerable' | 'nexus_destroyed'
  | 'convoy_spawned' | 'convoy_destroyed' | 'convoy_delivered' | 'salvage_dropped' | 'salvage_picked'
  | 'monster_warning' | 'monster_spawned' | 'monster_hunting_convoy' | 'monster_slain'
  | 'buff_applied' | 'status'
  | 'item_purchased' | 'consumable_used' | 'elite_spawned' | 'stealth_changed';

export interface GameEvent {
  type: GameEventType;
  time: number;
  message?: string;
  team?: AnyTeam;
  sourceId?: string;
  targetId?: string;
  championId?: string;
  slot?: AbilitySlot;
  abilityId?: string;
  x?: number;
  z?: number;
  amount?: number;
  color?: string;
  data?: Record<string, unknown>;
}

export const otherTeam = (t: TeamId): TeamId => (t === 'blue' ? 'red' : 'blue');
export const dist = (ax: number, az: number, bx: number, bz: number): number => Math.hypot(ax - bx, az - bz);
export const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
