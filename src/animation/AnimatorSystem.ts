import * as THREE from 'three';

export type EntityId = string | number;
export type EntityKind = 'champion' | 'monster' | 'truck';
export type AnimationState =
  | 'idle' | 'move' | 'attack'
  | 'cast_q' | 'cast_w' | 'cast_e' | 'cast_r'
  | 'dash' | 'stunned' | 'death';
export type AbilitySlot = 'Q' | 'W' | 'E' | 'R';
/** Case/alias spellings accepted by setState in addition to AnimationState. */
export type LocomotionStateAlias =
  | 'Idle' | 'Walk' | 'walk' | 'Run' | 'run' | 'Sprint' | 'sprint' | 'Move'
  | 'CrouchIdle' | 'crouchIdle' | 'crouch_idle' | 'CrouchWalk' | 'crouchWalk' | 'crouch_walk' | 'Crouch' | 'crouch'
  | 'Attack' | 'Cast' | 'cast' | 'CastQ' | 'CastW' | 'CastE' | 'CastR' | 'Dash' | 'Stunned' | 'Death'
  | 'Q' | 'W' | 'E' | 'R' | (string & {});
export type Archetype = 'fighter' | 'bruiser' | 'assassin' | 'tank' | 'marksman' | 'mage' | 'support';
export type AttackStyle =
  | 'cleave' | 'slash' | 'thrust' | 'bow' | 'gun' | 'staff'
  | 'hammer' | 'flail' | 'whip' | 'throw' | 'dual';
export type CastStyle = 'raise' | 'slam' | 'projectile' | 'ultimate';
export type DirectionInput =
  | THREE.Vector3
  | { readonly x: number; readonly y?: number; readonly z: number }
  | readonly [number, number]
  | number;

export interface MotionProfile {
  readonly id: string;
  readonly name: string;
  readonly archetype: Archetype;
  readonly weapon: string;
  readonly attack: AttackStyle;
  readonly attackDuration: number;
  readonly windup: number;
  readonly power: number;
  readonly lean: number;
  readonly stride: number;
  readonly bounce: number;
  readonly breath: number;
  readonly casts: readonly [CastStyle, CastStyle, CastStyle, CastStyle];
  readonly deathSide: number;
}

function champion(
  id: string, name: string, archetype: Archetype, weapon: string, attack: AttackStyle,
  attackDuration: number, windup: number, power: number, lean: number,
  stride: number, bounce: number, breath: number,
  casts: readonly [CastStyle, CastStyle, CastStyle, CastStyle], deathSide: number,
): MotionProfile {
  return { id, name, archetype, weapon, attack, attackDuration, windup, power, lean, stride, bounce, breath, casts, deathSide };
}

/** Motion profiles for the Convoy Rift roster. */
export const CHAMPION_MOTION_PROFILES: Readonly<Record<string, MotionProfile>> = {
  kaelen: champion('kaelen', 'Kaelen', 'fighter', 'Twin Solar Greatswords', 'cleave', .56, .25, 1.15, .20, 1.8, .075, 1.0, ['projectile', 'slam', 'raise', 'ultimate'], -1),
  vespera: champion('vespera', 'Vespera', 'assassin', 'Phase-Link Crescent Scythe', 'slash', .42, .20, 1.05, .28, 2.2, .055, 1.2, ['raise', 'projectile', 'slam', 'ultimate'], 1),
  bramwell: champion('bramwell', 'Bramwell', 'tank', 'Hydraulic Siege Hammer & Tower Shield', 'hammer', .72, .34, 1.25, .12, 1.35, .10, .75, ['raise', 'slam', 'projectile', 'ultimate'], 1),
  sera: champion('sera', 'Sera', 'mage', 'Orbiting Starlight Grimoire & Prism Staff', 'staff', .50, .28, .90, .14, 1.7, .045, 1.1, ['projectile', 'raise', 'slam', 'ultimate'], -1),
  jettrix: champion('jettrix', 'Jettrix', 'marksman', 'Twin-Barrel Rail Carbine', 'gun', .32, .12, 1.0, .24, 2.1, .06, 1.15, ['projectile', 'slam', 'raise', 'ultimate'], 1),
  mordekai: champion('mordekai', 'Mordekai', 'tank', 'Molten Chain Flail', 'flail', .76, .36, 1.35, .16, 1.3, .11, .7, ['projectile', 'raise', 'slam', 'ultimate'], -1),
  nyxia: champion('nyxia', 'Nyxia', 'assassin', 'Dual Glass-Edge Katanas', 'dual', .34, .15, .95, .30, 2.4, .05, 1.3, ['projectile', 'raise', 'slam', 'ultimate'], -1),
  orin: champion('orin', 'Orin', 'mage', 'Tesla Halberd', 'thrust', .52, .26, 1.0, .17, 1.75, .06, .95, ['projectile', 'slam', 'raise', 'ultimate'], 1),
  taliah: champion('taliah', 'Taliah', 'support', 'Living Briar Whip-Staff', 'whip', .54, .27, .90, .13, 1.65, .05, .9, ['raise', 'projectile', 'slam', 'ultimate'], 1),
  garrick: champion('garrick', 'Garrick', 'bruiser', 'Rocket-Powered Twin Battleaxes', 'cleave', .48, .22, 1.30, .27, 1.95, .10, 1.05, ['slam', 'projectile', 'raise', 'ultimate'], 1),
  lyra: champion('lyra', 'Lyra', 'marksman', 'Hard-Light Compound Longbow', 'bow', .46, .38, .90, .18, 1.9, .055, 1.0, ['projectile', 'raise', 'slam', 'ultimate'], -1),
  zephyr: champion('zephyr', 'Zephyr', 'mage', 'Floating Pendulum Chakram', 'throw', .44, .24, .95, .21, 2.0, .04, 1.25, ['raise', 'slam', 'projectile', 'ultimate'], -1),
  korr: champion('korr', 'Korr', 'tank', 'Glacial Anchor Greataxe', 'hammer', .80, .38, 1.40, .18, 1.25, .12, .65, ['slam', 'raise', 'projectile', 'ultimate'], -1),
  vexel: champion('vexel', 'Vexel', 'assassin', 'Twin Venom Hand-Crossbows', 'gun', .30, .10, .80, .26, 2.3, .05, 1.35, ['projectile', 'raise', 'slam', 'ultimate'], 1),
  solstice: champion('solstice', 'Solstice', 'support', 'Radiant Banner-Lance', 'thrust', .58, .28, 1.10, .19, 1.6, .065, .85, ['raise', 'slam', 'projectile', 'ultimate'], -1),
};

export const MONSTER_MOTION_PROFILES: Readonly<Record<string, MotionProfile>> = {
  monster: champion('monster', 'Forest Monster', 'bruiser', 'Claws', 'hammer', 1.05, .48, 1.3, .22, .95, .16, .45, ['projectile', 'slam', 'raise', 'ultimate'], 1),
  briarstalker: champion('briarstalker', 'Briar Stalker', 'assassin', 'Claws', 'slash', .78, .43, 1.05, .30, 1.35, .12, .6, ['projectile', 'slam', 'raise', 'ultimate'], -1),
  timbergolem: champion('timbergolem', 'Timber Golem', 'tank', 'Tree Fists', 'hammer', 1.15, .50, 1.45, .20, .85, .19, .4, ['projectile', 'slam', 'raise', 'ultimate'], 1),
  apexriftbehemoth: champion('apexriftbehemoth', 'Apex Rift Behemoth', 'tank', 'Fists', 'hammer', 1.30, .52, 1.65, .24, .75, .23, .35, ['projectile', 'slam', 'raise', 'ultimate'], -1),
  laneminion: champion('laneminion', 'Lane Minion', 'fighter', 'Blade', 'slash', .62, .30, .9, .10, 1.9, .09, .8, ['projectile', 'slam', 'raise', 'ultimate'], 1),
  laneelite: champion('laneelite', 'Lane Elite', 'bruiser', 'Siege Weapon', 'hammer', .9, .42, 1.3, .12, 1.4, .12, .6, ['slam', 'projectile', 'raise', 'ultimate'], -1),
  foreststalker: champion('foreststalker', 'Forest Stalker', 'assassin', 'Claws', 'slash', .78, .43, 1.05, .30, 1.35, .12, .6, ['projectile', 'slam', 'raise', 'ultimate'], -1),
  forestgolem: champion('forestgolem', 'Forest Golem', 'tank', 'Tree Fists', 'hammer', 1.15, .50, 1.45, .20, .85, .19, .4, ['projectile', 'slam', 'raise', 'ultimate'], 1),
  forestshaman: champion('forestshaman', 'Forest Shaman', 'mage', 'Ritual Staff', 'staff', .95, .45, 1.0, .12, 1.2, .10, .7, ['raise', 'projectile', 'slam', 'ultimate'], 1),
};

const MOB_GAIT_KEYS: readonly (readonly [string, GaitStyle])[] = [
  ['laneelite', 'lane_elite'], ['laneminion', 'lane_minion'], ['foreststalker', 'forest_stalker'],
  ['forestgolem', 'forest_golem'], ['forestshaman', 'forest_shaman'], ['briarstalker', 'forest_stalker'],
  ['timbergolem', 'forest_golem'], ['apexriftbehemoth', 'forest_golem'], ['apexbehemoth', 'forest_golem'],
];

function gaitTuning(style: GaitStyle): GaitTuning {
  switch (style) {
    case 'tank': return { style, strideLength: 1.55, kneeLift: .8, armSwing: .7, lean: .7, bounce: .8, sway: 1.35, twist: .8, stance: 1.4, hover: 0 };
    case 'bruiser': return { style, strideLength: 1.7, kneeLift: 1.0, armSwing: 1.0, lean: 1.0, bounce: 1.1, sway: 1.1, twist: 1.0, stance: 1.15, hover: 0 };
    case 'assassin': return { style, strideLength: 1.9, kneeLift: 1.25, armSwing: .8, lean: 1.45, bounce: .8, sway: .7, twist: 1.1, stance: .75, hover: 0 };
    case 'marksman': return { style, strideLength: 1.75, kneeLift: 1.0, armSwing: .45, lean: .8, bounce: .8, sway: .8, twist: .45, stance: .95, hover: 0 };
    case 'mage': return { style, strideLength: 1.8, kneeLift: .7, armSwing: .6, lean: .8, bounce: .6, sway: .8, twist: .7, stance: .9, hover: 1 };
    case 'support': return { style, strideLength: 1.65, kneeLift: .9, armSwing: .8, lean: .8, bounce: .85, sway: .95, twist: .85, stance: 1, hover: .25 };
    case 'lane_minion': return { style, strideLength: 1.05, kneeLift: 1.1, armSwing: 1.25, lean: .6, bounce: 1.35, sway: .9, twist: 1.2, stance: .9, hover: 0 };
    case 'lane_elite': return { style, strideLength: 1.3, kneeLift: .9, armSwing: .9, lean: .7, bounce: 1.1, sway: 1.4, twist: 1.1, stance: 1.3, hover: 0 };
    case 'forest_stalker': return { style, strideLength: 1.5, kneeLift: 1.3, armSwing: .7, lean: 1.6, bounce: .9, sway: .9, twist: 1.2, stance: .8, hover: 0 };
    case 'forest_golem': return { style, strideLength: 1.9, kneeLift: .7, armSwing: .8, lean: .8, bounce: 1.6, sway: 1.8, twist: .8, stance: 1.6, hover: 0 };
    case 'forest_shaman': return { style, strideLength: 1.4, kneeLift: .6, armSwing: .9, lean: .6, bounce: 1.2, sway: 1.3, twist: .9, stance: 1, hover: 1 };
    case 'monster': return { style, strideLength: 1.5, kneeLift: 1, armSwing: .9, lean: 1, bounce: 1.2, sway: 1.2, twist: 1, stance: 1.1, hover: 0 };
    default: return { style: 'fighter', strideLength: 1.75, kneeLift: 1, armSwing: 1, lean: 1, bounce: 1, sway: 1, twist: 1, stance: 1, hover: 0 };
  }
}

export const GAIT_TUNINGS: Readonly<Record<GaitStyle, GaitTuning>> = {
  tank: gaitTuning('tank'), bruiser: gaitTuning('bruiser'), fighter: gaitTuning('fighter'), assassin: gaitTuning('assassin'),
  marksman: gaitTuning('marksman'), mage: gaitTuning('mage'), support: gaitTuning('support'),
  lane_minion: gaitTuning('lane_minion'), lane_elite: gaitTuning('lane_elite'), forest_stalker: gaitTuning('forest_stalker'),
  forest_golem: gaitTuning('forest_golem'), forest_shaman: gaitTuning('forest_shaman'), monster: gaitTuning('monster'),
};

/** How a body carries itself on top of the shared walk clip. */
interface MoveSignature {
  /** Step rate. Tanks drag, assassins dart. */
  cadence: number;
  /** Forward torso pitch while moving, radians. */
  lean: number;
  /** Vertical step bob, metres. */
  bob: number;
  /** Side-to-side hip sway, radians. */
  sway: number;
  /** Extra arm motion blended over the clip. 0 keeps the clip's arms. */
  arm: number;
  /** Idle hover height, metres. Mages only. */
  hover: number;
}

const GAIT_SIGNATURE: Record<GaitStyle, MoveSignature> = {
  tank:           { cadence: 0.70, lean: 0.06, bob: 0.09, sway: 0.14, arm: 0.30, hover: 0 },
  bruiser:        { cadence: 0.96, lean: 0.30, bob: 0.06, sway: 0.08, arm: 0.70, hover: 0 },
  fighter:        { cadence: 1.06, lean: 0.22, bob: 0.04, sway: 0.05, arm: 0.55, hover: 0 },
  assassin:       { cadence: 1.38, lean: 0.48, bob: 0.02, sway: 0.03, arm: 0.22, hover: 0 },
  marksman:       { cadence: 1.04, lean: 0.12, bob: 0.02, sway: 0.02, arm: 0.10, hover: 0 },
  mage:           { cadence: 0.92, lean: 0.08, bob: 0.02, sway: 0.04, arm: 0.40, hover: 0.08 },
  support:        { cadence: 0.90, lean: 0.10, bob: 0.035, sway: 0.04, arm: 0.48, hover: 0.02 },
  lane_minion:    { cadence: 1.28, lean: 0.08, bob: 0.05, sway: 0.07, arm: 0.75, hover: 0 },
  lane_elite:     { cadence: 0.82, lean: 0.12, bob: 0.07, sway: 0.12, arm: 0.40, hover: 0 },
  forest_stalker: { cadence: 1.32, lean: 0.46, bob: 0.02, sway: 0.05, arm: 0.20, hover: 0 },
  forest_golem:   { cadence: 0.60, lean: 0.10, bob: 0.12, sway: 0.16, arm: 0.28, hover: 0 },
  forest_shaman:  { cadence: 0.84, lean: 0.04, bob: 0.03, sway: 0.06, arm: 0.55, hover: 0.10 },
  monster:        { cadence: 0.88, lean: 0.16, bob: 0.07, sway: 0.10, arm: 0.45, hover: 0 },
};

/** Per-champion read so three assassins do not share one dart. */
const CHAMPION_SIGNATURE: Record<string, MoveSignature> = {
  kaelen:   { cadence: 1.05, lean: 0.24, bob: 0.045, sway: 0.05, arm: 0.70, hover: 0 },
  vespera:  { cadence: 1.18, lean: 0.42, bob: 0.02,  sway: 0.04, arm: 0.62, hover: 0 },
  bramwell: { cadence: 0.66, lean: 0.05, bob: 0.10,  sway: 0.16, arm: 0.18, hover: 0 },
  sera:     { cadence: 0.88, lean: 0.04, bob: 0.015, sway: 0.03, arm: 0.48, hover: 0.11 },
  jettrix:  { cadence: 1.22, lean: 0.20, bob: 0.018, sway: 0.02, arm: 0.08, hover: 0 },
  mordekai: { cadence: 0.76, lean: 0.14, bob: 0.08,  sway: 0.10, arm: 0.85, hover: 0 },
  nyxia:    { cadence: 1.48, lean: 0.55, bob: 0.015, sway: 0.08, arm: 0.16, hover: 0 },
  orin:     { cadence: 1.00, lean: 0.18, bob: 0.03,  sway: 0.04, arm: 0.68, hover: 0.03 },
  taliah:   { cadence: 0.90, lean: 0.08, bob: 0.04,  sway: 0.05, arm: 0.58, hover: 0.035 },
  garrick:  { cadence: 1.02, lean: 0.34, bob: 0.07,  sway: 0.09, arm: 0.82, hover: 0 },
  lyra:     { cadence: 0.94, lean: 0.08, bob: 0.02,  sway: 0.015, arm: 0.12, hover: 0 },
  zephyr:   { cadence: 1.12, lean: 0.06, bob: 0.02,  sway: 0.10, arm: 0.36, hover: 0.14 },
  korr:     { cadence: 0.58, lean: 0.16, bob: 0.12,  sway: 0.13, arm: 0.34, hover: 0 },
  vexel:    { cadence: 1.52, lean: 0.30, bob: 0.012, sway: 0.03, arm: 0.10, hover: 0 },
  solstice: { cadence: 0.84, lean: 0.16, bob: 0.03,  sway: 0.07, arm: 0.42, hover: 0 },
};

function moveSignature(id: string, gait: GaitStyle): MoveSignature {
  return CHAMPION_SIGNATURE[id] ?? GAIT_SIGNATURE[gait] ?? GAIT_SIGNATURE.fighter;
}


const TRUCK_PROFILE = champion('truck', 'Transport Truck', 'tank', 'None', 'thrust', .5, .2, 1, 0, 1, 0, 1, ['projectile', 'slam', 'raise', 'ultimate'], 1);

const ROLE_DEFAULTS: Record<Archetype, string> = {
  fighter: 'kaelen', bruiser: 'garrick', assassin: 'nyxia', tank: 'bramwell',
  marksman: 'lyra', mage: 'sera', support: 'solstice',
};

function normalize(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function styleFromWeapon(weapon: string): AttackStyle | undefined {
  const w = weapon.toLowerCase();
  if (/crossbow|railgun|rifle|carbine|gun|pistol|cannon/.test(w)) return 'gun';
  if (/bow/.test(w)) return 'bow';
  if (/hammer|greataxe|anchor|mace/.test(w)) return 'hammer';
  if (/flail|chain/.test(w)) return 'flail';
  if (/whip/.test(w)) return 'whip';
  if (/chakram/.test(w)) return 'throw';
  if (/lance|spear|halberd/.test(w)) return 'thrust';
  if (/staff|orb|grimoire|wand/.test(w)) return 'staff';
  if (/katana|dagger|dual/.test(w)) return 'dual';
  if (/greatsword|axe|sword/.test(w)) return 'cleave';
  if (/scythe|blade|claw/.test(w)) return 'slash';
  return undefined;
}

function archetypeFrom(value: string): Archetype | undefined {
  const v = normalize(value);
  if (v in ROLE_DEFAULTS) return ROLE_DEFAULTS[v as Archetype] ? v as Archetype : undefined;
  if (/adc|ranged|ranger|shooter/.test(v)) return 'marksman';
  if (/healer|enchanter/.test(v)) return 'support';
  if (/wizard|sorcerer|caster/.test(v)) return 'mage';
  if (/juggernaut|guardian|vanguard/.test(v)) return 'tank';
  if (/berserker|warrior/.test(v)) return 'bruiser';
  if (/rogue/.test(v)) return 'assassin';
  return undefined;
}

/** Resolve a champion by id, display name, suffixed instance id, or role. */
export function resolveChampionProfile(
  id?: string | number, role?: string, weapon?: string,
): MotionProfile {
  const key = normalize(String(id ?? ''));
  let found: MotionProfile | undefined = Object.prototype.hasOwnProperty.call(CHAMPION_MOTION_PROFILES, key)
    ? CHAMPION_MOTION_PROFILES[key] : undefined;
  if (!found && key) {
    for (const name in CHAMPION_MOTION_PROFILES) {
      if (key.includes(name)) { found = CHAMPION_MOTION_PROFILES[name]; break; }
    }
  }
  if (!found) {
    const archetype = archetypeFrom(role ?? '') ?? archetypeFrom(key) ?? 'fighter';
    found = CHAMPION_MOTION_PROFILES[ROLE_DEFAULTS[archetype]]!;
  }
  const style = weapon ? styleFromWeapon(weapon) : undefined;
  return style && style !== found.attack ? { ...found, attack: style, weapon: weapon! } : found;
}

export interface AnimationEvent {
  readonly id: EntityId;
  readonly root: THREE.Object3D;
  readonly kind: EntityKind;
  readonly state: AnimationState;
  readonly position: THREE.Vector3;
  readonly intensity: number;
  readonly foot?: 'L' | 'R';
}

export interface AnimationCallbacks {
  onFootstep?: (event: AnimationEvent) => void;
  onImpact?: (event: AnimationEvent) => void;
  onExplosion?: (event: AnimationEvent) => void;
  onStateChange?: (id: EntityId, state: AnimationState, previous: AnimationState) => void;
}

export interface AnimatorSystemOptions extends AnimationCallbacks {
  /** Models face +Z by default. Per-model userData.forwardAxis overrides this default. */
  forward?: '+z' | '-z';
  maxDelta?: number;
}

export interface RegisterEntityOptions extends AnimationCallbacks {
  kind?: EntityKind;
  championId?: string;
  champion?: string;
  monsterType?: string;
  role?: string;
  weapon?: string;
  clips?: readonly THREE.AnimationClip[];
  animations?: readonly THREE.AnimationClip[];
  clipMap?: Partial<Record<AnimationState, string>>;
  /** Optional visual child; otherwise all direct children of the gameplay root are animated. */
  visual?: THREE.Object3D;
  profile?: Partial<MotionProfile>;
  forward?: '+z' | '-z';
  referenceSpeed?: number;
  wheelRadius?: number;
  wheelAxis?: 'x' | 'y' | 'z';
  autoLocomotion?: boolean;
  applyYaw?: boolean;
  hitFlash?: boolean;
  groundY?: number;
  explosionDuration?: number;
}

export interface SetStateOptions {
  restart?: boolean;
  duration?: number;
  speed?: number;
  crossfade?: number;
  force?: boolean;
  comboStep?: number;
  direction?: DirectionInput;
}

/**
 * Per-tick motion telemetry (matches the gameplay snapshot fields exposed by src/game).
 * Every field is optional; missing fields fall back to the values supplied through
 * setVelocity / setCrouch / setSprinting, or to displacement measured from the root.
 */
export interface LocomotionSnapshot {
  /** Actual horizontal ground speed this tick (m/s). */
  groundSpeed?: number;
  /** Stat move speed (m/s). Only used as a fallback when groundSpeed and vx/vz are absent and isMoving is true. */
  moveSpeed?: number;
  vx?: number;
  vz?: number;
  /** Angular velocity (rad/s), used for turn banking. */
  turnRate?: number;
  isMoving?: boolean;
  isSprinting?: boolean;
  isCrouching?: boolean;
  /** Facing yaw in radians (gameplay convention, same as setVelocity's yaw). */
  facing?: number;
  rotation?: number;
  yaw?: number;
  /** Mob archetype / model key, e.g. 'lane_minion', 'forest_golem'. */
  mobType?: string;
  archetype?: string;
  modelKey?: string;
  /** Suggested mixer time scale from gameplay; accepted but the animator derives its own from measured clip stride speed. */
  animTimeScale?: number;
}

/** Readable gait families tuned per champion class and mob archetype. */
export type GaitStyle =
  | 'tank' | 'bruiser' | 'fighter' | 'assassin' | 'marksman' | 'mage' | 'support'
  | 'lane_minion' | 'lane_elite' | 'forest_stalker' | 'forest_golem' | 'forest_shaman' | 'monster';

export interface GaitTuning {
  readonly style: GaitStyle;
  /** Ground distance (m) covered by one full stride cycle (two steps) at walk speed, for a 2.4 m champion. */
  readonly strideLength: number;
  readonly kneeLift: number;
  readonly armSwing: number;
  readonly lean: number;
  readonly bounce: number;
  readonly sway: number;
  readonly twist: number;
  readonly stance: number;
  readonly hover: number;
}

type Part =
  | 'none' | 'hips' | 'spine' | 'chest' | 'head'
  | 'armL' | 'armR' | 'forearmL' | 'forearmR' | 'handL' | 'handR'
  | 'weapon' | 'weaponL' | 'thighL' | 'thighR' | 'shinL' | 'shinR'
  | 'footL' | 'footR' | 'wheel';

interface NodeState {
  obj: THREE.Object3D;
  part: Part;
  originalPosition: THREE.Vector3;
  originalQuaternion: THREE.Quaternion;
  originalScale: THREE.Vector3;
  originalVisible: boolean;
  basePosition: THREE.Vector3;
  baseQuaternion: THREE.Quaternion;
  baseScale: THREE.Vector3;
  outPosition: THREE.Vector3;
  outQuaternion: THREE.Quaternion;
  outScale: THREE.Vector3;
  applied: boolean;
  rest: THREE.Quaternion;
  restInverse: THREE.Quaternion;
  visual: boolean;
}

interface Wheel {
  node: NodeState;
  axis: THREE.Vector3;
  radius: number;
  angle: number;
}

interface LocomotionClips {
  idle: THREE.AnimationClip | null;
  walk: THREE.AnimationClip | null;
  run: THREE.AnimationClip | null;
  crouchIdle: THREE.AnimationClip | null;
  crouchWalk: THREE.AnimationClip | null;
  attack: THREE.AnimationClip | null;
  cast: THREE.AnimationClip | null;
}

function findNamedClip(clips: readonly THREE.AnimationClip[], names: readonly string[]): THREE.AnimationClip | null {
  for (const want of names) {
    const w = normalize(want);
    const exact = clips.find(c => normalize(c.name) === w);
    if (exact) return exact;
  }
  for (const want of names) {
    const w = normalize(want);
    const part = clips.find(c => normalize(c.name).includes(w));
    if (part) return part;
  }
  return null;
}

interface ClipMeta {
  /** Ground speed (m/s) at which the clip's stance foot stays planted when played at timeScale 1. */
  refSpeed: number;
  /** True when the stance foot travels forward relative to the body (clip authored/retargeted backwards). */
  reversed: boolean;
  /** Playback direction sign. Always +1: every shipped GLB locomotion clip is authored forward. */
  dir: 1;
  /** Exported stride length (metres per cycle) when the GLB clip carries strideLength extras. */
  strideLength: number | null;
  /** True when refSpeed came from the GLB clip's exported extras. */
  fromExtras: boolean;
  locomotion: boolean;
}

interface Layer {
  action: THREE.AnimationAction;
  clip: THREE.AnimationClip;
  weight: number;
  from: number;
  active: boolean;
  /** Playback direction sign: -1 when the authored locomotion clip strides backwards. */
  dir: number;
}

type FlashMaterial = THREE.Material & {
  color?: THREE.Color;
  emissive?: THREE.Color;
};

interface MaterialState {
  original: THREE.Material;
  material: FlashMaterial;
  opacity: number;
  transparent: boolean;
  depthWrite: boolean;
  color: THREE.Color | null;
  emissive: THREE.Color | null;
}

interface MeshState {
  mesh: THREE.Mesh;
  original: THREE.Material | THREE.Material[];
}

interface Debris {
  node: NodeState;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  quaternion: THREE.Quaternion;
  axis: THREE.Vector3;
  spin: number;
  scale: THREE.Vector3;
  radius: number;
}

// Pose channels. Positive pitch leans forward; positive limb swing moves the limb forward.
const enum C {
  X, Y, Z, Pitch, Yaw, Roll, SX, SY, SZ,
  SpinePitch, SpineYaw, SpineRoll, Head,
  ArmL, ArmR, SpreadL, SpreadR, ArmYawL, ArmYawR,
  ForeL, ForeR, WeaponX, WeaponY, WeaponZ,
  LegL, LegR, KneeL, KneeR, Count,
}

interface Entity {
  id: EntityId;
  root: THREE.Object3D;
  kind: EntityKind;
  options: RegisterEntityOptions;
  profile: MotionProfile;
  forward: number;
  size: number;
  height: number;
  nodes: NodeState[];
  visualNodes: NodeState[];
  wheels: Wheel[];
  skinned: boolean;
  mixer: THREE.AnimationMixer | null;
  layers: Layer[];
  clipLayers: Map<THREE.AnimationClip, Layer[]>;
  clips: Record<AnimationState, THREE.AnimationClip | null>;
  currentLayer: Layer | null;
  fadeTime: number;
  fadeDuration: number;
  fading: boolean;
  clipWeight: number;
  state: AnimationState;
  time: number;
  clock: number;
  /** Stealth crouch blend 0..1 (visual only; never affects movement speed). */
  crouch: number;
  crouchTarget: number;
  /** Named Meshy/Blender locomotion clips (Idle/Walk/Run/CrouchIdle/CrouchWalk/Attack/Cast). */
  loco: LocomotionClips | null;
  activeClip: THREE.AnimationClip | null;
  sprinting: boolean;
  duration: number;
  impactAt: number;
  impacted: boolean;
  combo: number;
  speedMultiplier: number;
  vx: number;
  vz: number;
  yaw: number;
  hasExplicitYaw: boolean;
  hasVelocity: boolean;
  turn: number;
  lastPosition: THREE.Vector3;
  phase: number;
  pose: Float32Array;
  velocity: Float32Array;
  target: Float32Array;
  hitPitch: number;
  hitRoll: number;
  hitPitchV: number;
  hitRollV: number;
  hitX: number;
  hitXV: number;
  flash: number;
  dashX: number;
  dashZ: number;
  meshes: MeshState[];
  materials: MaterialState[];
  materialsReady: boolean;
  exploded: boolean;
  explosionTime: number;
  ground: number;
  debris: Debris[];
  seed: number;
  // --- Locomotion fluidity ---
  gait: GaitTuning;
  gaitStyle: GaitStyle;
  known: Set<THREE.Object3D>;
  nodeCount: number;
  clipMeta: Map<THREE.AnimationClip, ClipMeta>;
  hasLegs: boolean;
  moveBlend: number;
  runBlend: number;
  weaponLag: number;
  weaponLagV: number;
  prevArm: number;
  snapshotTurn: number | null;
  /** Low-pass of ground speed. Clip choice and playback rate follow this, not the raw frame. */
  speedSmooth: number;
  /** Smoothed acceleration along the ground, m/s². Drives the balance lean. */
  accel: number;
  /** Critically damped playback rate so a clip never pops from a walk to a sprint in one frame. */
  rateSmooth: number;
  /** Torso pitch from acceleration: lean in, sit back on the brake. */
  balancePitch: number;
  balancePitchV: number;
  /** Hip bank into a turn, countered by the head so the gaze stays level. */
  balanceRoll: number;
  balanceRollV: number;
}

const STATES: readonly AnimationState[] = [
  'idle', 'move', 'attack', 'cast_q', 'cast_w', 'cast_e', 'cast_r', 'dash', 'stunned', 'death',
];

const CLIP_ALIASES: Record<AnimationState, readonly string[]> = {
  idle: ['idle', 'breathing', 'breathe', 'stand', 'rest', 'hover'],
  move: ['run', 'running', 'sprint', 'walk', 'walking', 'move', 'moving', 'locomotion', 'jog', 'march'],
  attack: ['attack', 'basicattack', 'slash', 'swing', 'strike', 'shoot', 'fire', 'punch', 'smash', 'melee', 'bite'],
  cast_q: ['castq', 'skillq', 'abilityq', 'spellq', 'q', 'skill1', 'ability1', 'cast', 'spell', 'skill', 'ability', 'magic'],
  cast_w: ['castw', 'skillw', 'abilityw', 'spellw', 'w', 'skill2', 'ability2', 'slam', 'cast', 'spell', 'skill', 'ability', 'magic'],
  cast_e: ['caste', 'skille', 'abilitye', 'spelle', 'e', 'skill3', 'ability3', 'channel', 'cast', 'spell', 'skill', 'ability', 'magic'],
  cast_r: ['castr', 'skillr', 'abilityr', 'spellr', 'r', 'ultimate', 'ult', 'skill4', 'ability4', 'cast', 'spell', 'skill', 'ability'],
  dash: ['dash', 'dodge', 'roll', 'blink', 'leap', 'jump', 'charge'],
  stunned: ['stunned', 'stun', 'stagger', 'dazed', 'hitreact', 'hit'],
  death: ['death', 'die', 'dying', 'dead', 'defeat', 'destroyed', 'explode'],
};

const TAU = Math.PI * 2;
const clamp = (v: number, a: number, b: number): number => v < a ? a : v > b ? b : v;
const finite = (v: number, fallback = 0): number => Number.isFinite(v) ? v : fallback;
const smooth = (v: number): number => { const t = clamp(v, 0, 1); return t * t * (3 - 2 * t); };
const wrapAngle = (v: number): number => Math.atan2(Math.sin(v), Math.cos(v));
const isAction = (s: AnimationState): boolean =>
  s === 'attack' || s === 'cast_q' || s === 'cast_w' || s === 'cast_e' || s === 'cast_r' || s === 'dash';
const isDead = (e: Entity): boolean => e.state === 'death' || e.exploded;

function canonicalState(state: string): AnimationState {
  const s = state.toLowerCase().replace(/[\s-]/g, '_');
  if (s === 'run' || s === 'walk' || s === 'sprint' || s === 'moving') return 'move';
  if (s === 'dead' || s === 'die') return 'death';
  if (s === 'stun') return 'stunned';
  if (s === 'q' || s === 'w' || s === 'e' || s === 'r') return ('cast_' + s) as AnimationState;
  if (s === 'cast') return 'cast_q';
  if (s === 'crouch_walk' || s === 'crouchwalk' || s === 'stealth_walk' || s === 'stealthwalk') return 'move';
  if (s === 'crouch_idle' || s === 'crouchidle' || s === 'crouch' || s === 'stealth_idle' || s === 'stealthidle') return 'idle';
  return (STATES as readonly string[]).includes(s) ? s as AnimationState : 'idle';
}

function crouchAlias(state: string): boolean | null {
  const s = String(state).toLowerCase().replace(/[\s-]/g, '_');
  if (s === 'crouch_walk' || s === 'crouchwalk' || s === 'stealth_walk' || s === 'stealthwalk') return true;
  if (s === 'crouch_idle' || s === 'crouchidle' || s === 'crouch' || s === 'stealth_idle' || s === 'stealthidle') return true;
  return null;
}

function runAlias(state: string): boolean | null {
  const s = String(state).toLowerCase().replace(/[\s-]/g, '_');
  if (s === 'run' || s === 'sprint') return true;
  if (s === 'walk' || s === 'walking') return false;
  return null;
}

const LEG_OUT_L = { thigh: 0, knee: 0 };
const LEG_OUT_R = { thigh: 0, knee: 0 };
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/**
 * 4-phase leg curve. u in cycles: 0 = contact (heel strike), ~0.15 = down (weight acceptance),
 * ~0.35 = mid-stance, ~0.62 = up (toe-off), ~0.8 = passing (swing knee flexion, foot clearance).
 * Returns thigh swing (forward +) and knee flexion (>= 0).
 */
const LEG_KEYS: readonly (readonly [number, number, number])[] = [
  [0.00, 0.46, 0.08],
  [0.14, 0.22, 0.42],
  [0.34, -0.06, 0.14],
  [0.52, -0.34, 0.22],
  [0.63, -0.46, 0.62],
  [0.80, 0.02, 1.00],
  [0.92, 0.36, 0.40],
  [1.00, 0.46, 0.08],
];

function legCurve(u: number, out: { thigh: number; knee: number }): void {
  let x = u - Math.floor(u);
  if (!Number.isFinite(x)) x = 0;
  for (let i = 1; i < LEG_KEYS.length; i++) {
    const b = LEG_KEYS[i]!;
    if (x <= b[0]) {
      const a = LEG_KEYS[i - 1]!;
      const t = smooth((x - a[0]) / Math.max(1e-6, b[0] - a[0]));
      out.thigh = lerp(a[1], b[1], t);
      out.knee = lerp(a[2], b[2], t);
      return;
    }
  }
  out.thigh = LEG_KEYS[0]![1];
  out.knee = LEG_KEYS[0]![2];
}

/** Pelvis vertical curve: low at down (weight acceptance), high at passing. */
function pelvisBob(u: number): number {
  // Two dips per stride (one per step). Lowest shortly after each contact.
  return -Math.cos((u - 0.16) * TAU * 2);
}

function tokens(name: string): string[] {
  return name.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
}

function matchClip(
  clips: readonly THREE.AnimationClip[], state: AnimationState, explicit?: string,
): THREE.AnimationClip | null {
  if (explicit) {
    const found = clips.find(c => c.name === explicit) ?? clips.find(c => normalize(c.name) === normalize(explicit));
    if (found) return found;
  }
  const aliases = CLIP_ALIASES[state];
  for (const alias of aliases) {
    for (const clip of clips) {
      const n = normalize(clip.name);
      if (n === alias) return clip;
    }
    for (const clip of clips) {
      const ts = tokens(clip.name);
      if (ts.includes(alias)) return clip;
      // Avoid matching short aliases such as q, e, r inside unrelated words.
      if (alias.length >= 3 && normalize(clip.name).includes(alias)) return clip;
      if (alias.length === 1) {
        for (let i = 0; i < ts.length - 1; i++) {
          if (/^(cast|skill|ability|spell)$/.test(ts[i]!) && ts[i + 1] === alias) return clip;
        }
      }
    }
  }
  return null;
}

function classify(obj: THREE.Object3D, truck: boolean): Part {
  if (obj.userData.mobaAnchor !== undefined) return 'none';
  if (truck && /^(wheelPivots|wheels|wheelGroup|wheel_group)$/i.test(obj.name)) return 'none';
  if (truck && !obj.name && typeof obj.userData.radius === 'number') return 'wheel';
  const raw = obj.name
    .replace(/^mixamorig\d*[:_]?/i, '')
    .replace(/^(def|org|bip\d*)[:_. -]/i, '');
  const lower = raw.toLowerCase();
  const n = normalize(raw);
  if (truck && /(^|[^a-z])(wheels?|tires?|tyres?|axles?)|^(wheel|tire|tyre|axle)/i.test(raw.replace(/([a-z])([A-Z])/g, '$1 $2'))) {
    return 'wheel';
  }
  if (truck && /wheel|tire|tyre|axle/.test(lower)) return 'wheel';
  if (/finger|thumb|index|middle|ring|pinky|toe|twist|end$/.test(lower) && !/weapon/.test(lower)) return 'none';

  const ts = tokens(raw);
  let side: 'L' | 'R' | '' = '';
  if (ts.includes('l') || ts.includes('left') || lower.includes('left')) side = 'L';
  else if (ts.includes('r') || ts.includes('right') || lower.includes('right')) side = 'R';
  else if (/(?:arm|forearm|hand|leg|thigh|shin|foot|calf|weapon)l\d*$/i.test(n)) side = 'L';
  else if (/(?:arm|forearm|hand|leg|thigh|shin|foot|calf|weapon)r\d*$/i.test(n)) side = 'R';

  if (/weapon|sword|greatsword|staff|bow|gun|rifle|carbine|hammer|scythe|axe|lance|flail|chakram|shield|halberd|orb/.test(lower)) {
    return side === 'L' ? 'weaponL' : 'weapon';
  }
  if (/forearm|lowerarm|elbow/.test(n)) return side === 'L' ? 'forearmL' : side === 'R' ? 'forearmR' : 'none';
  if (/hand|wrist/.test(n)) return side === 'L' ? 'handL' : side === 'R' ? 'handR' : 'none';
  if (/shoulder|clavicle/.test(n)) return 'none';
  if (/arm|upperlimb/.test(n)) return side === 'L' ? 'armL' : side === 'R' ? 'armR' : 'none';
  if (/thigh|upleg|upperleg|upperlimb/.test(n)) return side === 'L' ? 'thighL' : side === 'R' ? 'thighR' : 'none';
  if (/shin|calf|lowerleg|knee/.test(n)) return side === 'L' ? 'shinL' : side === 'R' ? 'shinR' : 'none';
  if (/leg/.test(n)) {
    // Mixamo: LeftUpLeg is the thigh and LeftLeg is the shin.
    const mixamo = /mixamorig/i.test(obj.name);
    if (mixamo) return side === 'L' ? 'shinL' : side === 'R' ? 'shinR' : 'none';
    return side === 'L' ? 'thighL' : side === 'R' ? 'thighR' : 'none';
  }
  if (/foot|ankle/.test(n)) return side === 'L' ? 'footL' : side === 'R' ? 'footR' : 'none';
  if (/^(hips?|pelvis)\d*$/.test(n)) return 'hips';
  if (/^(spine|torso|body|chassis|upperbody)\d*$/.test(n)) return 'spine';
  if (/^(chest|upperchest)\d*$/.test(n)) return 'chest';
  if (/^(head|neck)\d*$/.test(n)) return 'head';
  return 'none';
}

function rootYaw(root: THREE.Object3D, forward: number): number {
  // Extract the horizontal forward vector without allocating Euler objects.
  const q = root.quaternion;
  const x = 2 * (q.x * q.z + q.w * q.y);
  const z = 1 - 2 * (q.x * q.x + q.y * q.y);
  return Math.atan2(x * forward, z * forward);
}

function directionXZ(dir: DirectionInput | undefined, out: THREE.Vector2, fallbackYaw: number): void {
  if (dir === undefined) {
    out.set(Math.sin(fallbackYaw), Math.cos(fallbackYaw));
  } else if (typeof dir === 'number') {
    const a = finite(dir, fallbackYaw);
    out.set(Math.sin(a), Math.cos(a));
  } else if ('x' in dir) {
    out.set(finite(dir.x), finite(dir.z));
  } else {
    out.set(finite(dir[0]), finite(dir[1]));
  }
  const len = out.length();
  if (len > 1e-6) out.multiplyScalar(1 / len);
  else out.set(0, 0);
}

/** Compute geometry bounds in the coordinate system of a given object. */
function localBounds(object: THREE.Object3D): THREE.Box3 {
  object.updateWorldMatrix(true, true);
  const inverse = new THREE.Matrix4().copy(object.matrixWorld).invert();
  const result = new THREE.Box3();
  const matrix = new THREE.Matrix4();
  object.traverse(child => {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
    if (!mesh.geometry.boundingBox) return;
    matrix.multiplyMatrices(inverse, child.matrixWorld);
    result.union(mesh.geometry.boundingBox.clone().applyMatrix4(matrix));
  });
  return result;
}

/**
 * Animation for skeletal clips, named procedural rigs, and static fallback models.
 * Keep gameplay translation and facing on the registered root, with the model as
 * its child. The animator then leaves the gameplay root untouched.
 */
export class AnimatorSystem {
  private readonly entities = new Map<EntityId, Entity>();
  private readonly list: Entity[] = [];
  private readonly options: AnimatorSystemOptions;
  private readonly euler = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly q = new THREE.Quaternion();
  private readonly q2 = new THREE.Quaternion();
  private readonly bodyQ = new THREE.Quaternion();
  private readonly v = new THREE.Vector3();
  private readonly dir = new THREE.Vector2();
  private readonly m = new THREE.Matrix4();
  private readonly bodyPosition = new THREE.Vector3();
  private readonly bodyScale = new THREE.Vector3();

  constructor(options: AnimatorSystemOptions = {}) {
    this.options = options;
  }

  registerEntity(id: EntityId, root: THREE.Object3D, options: RegisterEntityOptions = {}): this {
    if (this.entities.has(id)) this.unregisterEntity(id);
    for (let i = this.list.length - 1; i >= 0; i--) {
      if (this.list[i]!.root === root) this.unregisterEntity(this.list[i]!.id);
    }

    const kind = options.kind ?? 'champion';
    const metadataForward = root.userData.forwardAxis ?? root.userData.mobaNormalization?.forwardAxis;
    const inferredForward = metadataForward === '+z' || metadataForward === '-z'
      ? metadataForward
      : root.name.startsWith('fallback.') ? '-z' : '+z';
    const forward = (options.forward ?? this.options.forward ?? inferredForward) === '-z' ? -1 : 1;
    let profile: MotionProfile;
    if (kind === 'truck') profile = TRUCK_PROFILE;
    else if (kind === 'monster') {
      const key = normalize(String(options.monsterType ?? '') + ' ' + root.name + ' ' + String(id));
      profile = MONSTER_MOTION_PROFILES.monster!;
      for (const name in MONSTER_MOTION_PROFILES) {
        if (name !== 'monster' && key.includes(name)) { profile = MONSTER_MOTION_PROFILES[name]!; break; }
      }
    } else {
      const identity = options.championId ?? options.champion ??
        (typeof root.userData.championId === 'string' ? root.userData.championId as string : undefined);
      if (identity !== undefined) profile = resolveChampionProfile(identity, options.role, options.weapon);
      else {
        const key = normalize(String(id));
        let known = Object.keys(CHAMPION_MOTION_PROFILES).some(name => key.includes(name));
        if (known) profile = resolveChampionProfile(id, options.role, options.weapon);
        else {
          const rootName = normalize(root.name);
          known = Object.keys(CHAMPION_MOTION_PROFILES).some(name => rootName.includes(name));
          profile = resolveChampionProfile(known ? root.name : id, options.role, options.weapon);
        }
      }
    }
    if (options.profile) profile = { ...profile, ...options.profile };

    root.updateWorldMatrix(true, true);
    const bounds = localBounds(root);
    const dimensions = bounds.isEmpty() ? new THREE.Vector3(1, 2, 1) : bounds.getSize(new THREE.Vector3());
    const height = clamp(finite(dimensions.y, 2), .25, 30);
    const size = clamp(height / 2, .35, 4);

    const rootInverse = root.getWorldQuaternion(new THREE.Quaternion()).invert();
    const nodes: NodeState[] = [];
    let skinned = false;
    const visual = options.visual;
    root.traverse(obj => {
      if ((obj as THREE.SkinnedMesh).isSkinnedMesh) skinned = true;
      const isVisual = visual
        ? obj === visual
        : root.children.length > 0 ? obj.parent === root : obj === root;
      const rest = rootInverse.clone().multiply(obj.getWorldQuaternion(new THREE.Quaternion())).normalize();
      nodes.push({
        obj,
        part: obj === root && root.children.length > 0 ? 'none' : classify(obj, kind === 'truck'),
        originalPosition: obj.position.clone(),
        originalQuaternion: obj.quaternion.clone(),
        originalScale: obj.scale.clone(),
        originalVisible: obj.visible,
        basePosition: obj.position.clone(),
        baseQuaternion: obj.quaternion.clone(),
        baseScale: obj.scale.clone(),
        outPosition: obj.position.clone(),
        outQuaternion: obj.quaternion.clone(),
        outScale: obj.scale.clone(),
        applied: false,
        rest,
        restInverse: rest.clone().invert(),
        visual: isVisual,
      });
    });

    // Avoid doubling motion on nested meshes that describe the same limb.
    const nodeMap = new Map<THREE.Object3D, NodeState>();
    for (const node of nodes) nodeMap.set(node.obj, node);
    for (const node of nodes) {
      if (node.part === 'none' || node.part === 'wheel') continue;
      let parent = node.obj.parent;
      while (parent && parent !== root) {
        const ancestor = nodeMap.get(parent);
        if (ancestor) {
          if ((node.part === 'thighL' && ancestor.part === 'thighL') ||
              (node.part === 'thighR' && ancestor.part === 'thighR')) {
            if (/leg/i.test(node.obj.name) && /up.?leg|upper.?leg|thigh/i.test(parent.name)) {
              node.part = node.part === 'thighL' ? 'shinL' : 'shinR';
            } else node.part = 'none';
            break;
          }
          if (ancestor.part === node.part) { node.part = 'none'; break; }
        }
        parent = parent.parent;
      }
    }

    const wheels: Wheel[] = [];
    if (kind === 'truck') {
      const byObject = new Map<THREE.Object3D, NodeState>();
      for (const node of nodes) byObject.set(node.obj, node);
      for (const node of nodes) {
        if (node.part !== 'wheel') continue;
        let parent = node.obj.parent;
        let nested = false;
        while (parent && parent !== root) {
          if (byObject.get(parent)?.part === 'wheel') { nested = true; break; }
          parent = parent.parent;
        }
        if (nested) continue;
        const wb = localBounds(node.obj);
        const ws = wb.isEmpty() ? new THREE.Vector3(.3, .8, .8) : wb.getSize(new THREE.Vector3());
        let axisName: 'x' | 'y' | 'z' = options.wheelAxis ?? 'x';
        if (!options.wheelAxis && !wb.isEmpty()) {
          const userAxis = node.obj.userData.wheelAxis;
          if (userAxis === 'x' || userAxis === 'y' || userAxis === 'z') axisName = userAxis;
          else if (ws.y < ws.x * .65 && ws.y < ws.z * .65) axisName = 'y';
          else if (ws.z < ws.x * .65 && ws.z < ws.y * .65) axisName = 'z';
        }
        const axis = new THREE.Vector3(axisName === 'x' ? 1 : 0, axisName === 'y' ? 1 : 0, axisName === 'z' ? 1 : 0);
        // Orient the local axle so positive rotation rolls toward model forward.
        const axleInRoot = axis.clone().applyQuaternion(node.rest);
        const sign = axleInRoot.x < -.1 ? -1 : 1;
        axis.multiplyScalar(sign * forward);
        const a = axisName === 'x' ? ws.y : ws.x;
        const b = axisName === 'z' ? ws.y : ws.z;
        const measured = Math.max(a, b) * .5;
        const wheelWorld = node.obj.getWorldScale(new THREE.Vector3());
        const rootWorld = root.getWorldScale(new THREE.Vector3());
        const relativeScale = Math.abs(wheelWorld.y) / Math.max(1e-6, Math.abs(rootWorld.y));
        const userRadius = node.obj.userData.radius;
        const localRadius = typeof userRadius === 'number' && userRadius > 0 ? userRadius : measured > .001 ? measured : .4;
        const radius = Math.max(.01, finite(options.wheelRadius ?? localRadius * (relativeScale || 1), .4));
        wheels.push({ node, axis, radius, angle: 0 });
      }
    }

    const data = root.userData;
    let source: readonly THREE.AnimationClip[] = options.clips ?? options.animations ?? [];
    if (source.length === 0 && root.animations.length > 0) source = root.animations;
    if (source.length === 0 && Array.isArray(data.animations)) source = data.animations as THREE.AnimationClip[];
    if (source.length === 0 && Array.isArray(data.clips)) source = data.clips as THREE.AnimationClip[];
    if (source.length === 0) {
      for (const node of nodes) {
        if (node.obj !== root && node.obj.animations.length > 0) { source = node.obj.animations; break; }
      }
    }
    const usable = source.filter(c => c && Array.isArray(c.tracks) && c.duration > 0 && Number.isFinite(c.duration));
    const clips = {} as Record<AnimationState, THREE.AnimationClip | null>;
    for (const state of STATES) clips[state] = matchClip(usable, state, options.clipMap?.[state]);

    const mixer = usable.length > 0 ? new THREE.AnimationMixer(root) : null;
    let loco: LocomotionClips | null = null;
    if (mixer) {
      const found: LocomotionClips = {
        idle: findNamedClip(usable, ['idle']),
        walk: findNamedClip(usable, ['walk']),
        run: findNamedClip(usable, ['run', 'sprint']),
        crouchIdle: findNamedClip(usable, ['crouchidle', 'crouch_idle', 'stealthidle']),
        crouchWalk: findNamedClip(usable, ['crouchwalk', 'crouch_walk', 'stealthwalk']),
        attack: findNamedClip(usable, ['attack']),
        cast: findNamedClip(usable, ['cast']),
      };
      if (found.walk || found.run || found.crouchIdle || found.crouchWalk || found.idle) loco = found;
      // Prefer explicit Walk for the generic 'move' slot when both exist (Run is chosen by speed).
      if (found.walk) clips.move = found.walk;
      if (found.idle) clips.idle = found.idle;
      if (found.attack) clips.attack = found.attack;
      if (found.cast) for (const st of ['cast_q', 'cast_w', 'cast_e', 'cast_r'] as AnimationState[]) clips[st] = found.cast;
    }
    const layers: Layer[] = [];
    const clipLayers = new Map<THREE.AnimationClip, Layer[]>();
    if (mixer) {
      for (const state of STATES) {
        const clip = clips[state];
        if (!clip || clipLayers.has(clip)) continue;
        // Two instances allow a repeated attack to crossfade into its own restart.
        const pair: Layer[] = [];
        for (let i = 0; i < 2; i++) {
          const c = i === 0 ? clip : clip.clone();
          const layer: Layer = { action: mixer.clipAction(c), clip: c, weight: 0, from: 0, active: false, dir: 1 };
          pair.push(layer);
          layers.push(layer);
        }
        clipLayers.set(clip, pair);
      }
      if (loco) {
        for (const clip of Object.values(loco)) {
          if (!clip || clipLayers.has(clip)) continue;
          const pair: Layer[] = [];
          for (let i = 0; i < 2; i++) {
            const c = i === 0 ? clip : clip.clone();
            const layer: Layer = { action: mixer.clipAction(c), clip: c, weight: 0, from: 0, active: false, dir: 1 };
            pair.push(layer);
            layers.push(layer);
          }
          clipLayers.set(clip, pair);
        }
      }
    }

    const meshes: MeshState[] = [];
    for (const node of nodes) {
      const mesh = node.obj as THREE.Mesh;
      if (mesh.isMesh && mesh.material) meshes.push({ mesh, original: mesh.material });
    }

    let seed = 2166136261;
    const idText = String(id);
    for (let i = 0; i < idText.length; i++) seed = Math.imul(seed ^ idText.charCodeAt(i), 16777619) >>> 0;

    const entity: Entity = {
      id, root, kind, options, profile, forward, size, height,
      nodes, visualNodes: nodes.filter(n => n.visual), wheels, skinned,
      mixer, layers, clipLayers, clips, currentLayer: null,
      loco, activeClip: null, sprinting: false,
      fadeTime: 0, fadeDuration: .12, fading: false, clipWeight: 0,
      state: 'idle', time: 0, clock: (seed % 1000) / 1000 * TAU, crouch: 0, crouchTarget: 0,
      duration: 0, impactAt: 0, impacted: false, combo: 0, speedMultiplier: 1,
      vx: 0, vz: 0, yaw: rootYaw(root, forward), hasExplicitYaw: false, hasVelocity: false,
      turn: 0, lastPosition: root.position.clone(), phase: 0,
      pose: new Float32Array(C.Count), velocity: new Float32Array(C.Count), target: new Float32Array(C.Count),
      hitPitch: 0, hitRoll: 0, hitPitchV: 0, hitRollV: 0, hitX: 0, hitXV: 0, flash: 0,
      dashX: 0, dashZ: 1,
      meshes, materials: [], materialsReady: false,
      exploded: false, explosionTime: 0, ground: 0, debris: [], seed: seed || 1,
      gait: GAIT_TUNINGS.fighter, gaitStyle: 'fighter', known: new Set(nodes.map(n => n.obj)), nodeCount: nodes.length,
      clipMeta: new Map(), hasLegs: false, moveBlend: 0, runBlend: 0,
      weaponLag: 0, weaponLagV: 0, prevArm: 0, snapshotTurn: null,
      speedSmooth: 0, accel: 0, rateSmooth: 1,
      balancePitch: 0, balancePitchV: 0, balanceRoll: 0, balanceRollV: 0,
    };
    entity.hasLegs = nodes.some(n => n.part === 'thighL' || n.part === 'thighR');
    this.assignGait(entity);
    if (mixer) this.analyzeClips(entity);
    this.entities.set(id, entity);
    this.list.push(entity);
    this.playClip(entity, 'idle', false, .12);
    return this;
  }

  registerChampion(
    id: EntityId, root: THREE.Object3D,
    championId?: string | RegisterEntityOptions, options: RegisterEntityOptions = {},
  ): this {
    if (typeof championId === 'object') return this.registerEntity(id, root, { ...championId, kind: 'champion' });
    return this.registerEntity(id, root, {
      ...options, kind: 'champion',
      ...(championId !== undefined ? { championId } : {}),
    });
  }

  registerMonster(
    id: EntityId, root: THREE.Object3D,
    monsterType?: string | RegisterEntityOptions, options: RegisterEntityOptions = {},
  ): this {
    if (typeof monsterType === 'object') return this.registerEntity(id, root, { ...monsterType, kind: 'monster' });
    return this.registerEntity(id, root, {
      ...options, kind: 'monster',
      ...(monsterType !== undefined ? { monsterType } : {}),
    });
  }

  registerTruck(id: EntityId, root: THREE.Object3D, options: RegisterEntityOptions = {}): this {
    return this.registerEntity(id, root, { ...options, kind: 'truck' });
  }

  unregisterEntity(id: EntityId): boolean {
    const e = this.entities.get(id);
    if (!e) return false;
    this.resetEntity(e);
    if (e.mixer) {
      e.mixer.stopAllAction();
      e.mixer.uncacheRoot(e.root);
    }
    this.releaseMaterials(e);
    this.restoreOriginal(e);
    this.entities.delete(id);
    const index = this.list.indexOf(e);
    if (index >= 0) this.list.splice(index, 1);
    return true;
  }

  setState(id: EntityId, state: AnimationState | LocomotionStateAlias, opts: SetStateOptions = {}): boolean {
    const e = this.entities.get(id);
    if (!e) return false;
    const crouch = crouchAlias(state);
    if (crouch !== null) e.crouchTarget = crouch ? 1 : 0;
    const run = runAlias(state);
    if (run !== null) e.sprinting = run;
    const next = canonicalState(state);
    if (isDead(e)) return next === 'death';
    if (e.state === 'stunned' && next !== 'stunned' && next !== 'death' && !opts.force) {
      // Explicit setState may clear a stun; automatic locomotion does not call this.
    }
    if (e.state === next && !opts.restart) return true;
    this.changeState(e, next, opts);
    return true;
  }

  triggerAttack(id: EntityId, comboStep?: number): boolean {
    const e = this.entities.get(id);
    if (!e || isDead(e) || e.state === 'stunned') return false;
    const combo = comboStep !== undefined ? Math.max(0, Math.floor(finite(comboStep))) : (e.combo + 1) % 4;
    this.changeState(e, 'attack', { restart: true, comboStep: combo });
    return true;
  }

  triggerCast(id: EntityId, slot: AbilitySlot): boolean {
    const e = this.entities.get(id);
    if (!e || isDead(e) || e.state === 'stunned') return false;
    const s = String(slot).toLowerCase().replace(/^cast_/, '');
    if (s !== 'q' && s !== 'w' && s !== 'e' && s !== 'r') return false;
    this.changeState(e, ('cast_' + s) as AnimationState, { restart: true });
    return true;
  }

  triggerDash(id: EntityId, dir?: DirectionInput): boolean {
    const e = this.entities.get(id);
    if (!e || isDead(e) || e.state === 'stunned') return false;
    directionXZ(typeof dir === 'number' && e.forward === -1 ? dir + Math.PI : dir, this.dir, e.yaw);
    const sin = Math.sin(e.yaw), cos = Math.cos(e.yaw);
    // Local forward and local right-independent X.
    e.dashZ = this.dir.x * sin + this.dir.y * cos;
    e.dashX = this.dir.x * cos - this.dir.y * sin;
    this.changeState(e, 'dash', { restart: true });
    return true;
  }

  triggerDeath(id: EntityId): boolean {
    const e = this.entities.get(id);
    if (!e) return false;
    if (e.kind === 'truck') return this.triggerExplosion(id);
    if (e.state === 'death') return true;
    this.changeState(e, 'death', { restart: true });
    return true;
  }

  triggerRespawn(id: EntityId): boolean {
    const e = this.entities.get(id);
    if (!e) return false;
    const previous = e.state;
    this.resetEntity(e);
    e.state = 'idle';
    this.playClip(e, 'idle', true, .12);
    this.notify(e, previous);
    return true;
  }

  triggerImpact(id: EntityId, impulseDir?: DirectionInput, intensity = 1): boolean {
    const e = this.entities.get(id);
    if (!e || e.exploded) return false;
    const power = clamp(finite(intensity, 1), 0, 5);
    directionXZ(typeof impulseDir === 'number' && e.forward === -1 ? impulseDir + Math.PI : impulseDir, this.dir, e.yaw + Math.PI);
    const sin = Math.sin(e.yaw), cos = Math.cos(e.yaw);
    const localForward = this.dir.x * sin + this.dir.y * cos;
    const localX = this.dir.x * cos - this.dir.y * sin;
    const weight = e.kind === 'monster' ? .65 : e.kind === 'truck' ? 1.15 : 1;
    e.hitPitchV += localForward * power * 3.2 * weight;
    e.hitRollV -= localX * power * 3.2 * weight;
    e.hitXV += power * 2.5 * weight;
    e.flash = Math.min(1, Math.max(e.flash, power));
    if (e.options.hitFlash !== false && power > 0) this.ensureMaterials(e);
    this.emit(e, 'impact', power);
    return true;
  }

  triggerExplosion(id: EntityId, origin?: DirectionInput): boolean {
    const e = this.entities.get(id);
    if (!e) return false;
    if (e.exploded) return true;
    this.restoreLayers(e);
    if (e.mixer) {
      e.mixer.stopAllAction();
      for (const layer of e.layers) { layer.active = false; layer.weight = 0; layer.from = 0; }
      e.currentLayer = null;
      e.fading = false;
      e.clipWeight = 0;
    }
    this.restoreOriginal(e);
    e.root.updateWorldMatrix(true, true);

    const previous = e.state;
    e.state = 'death';
    e.exploded = true;
    e.explosionTime = 0;
    e.time = 0;
    e.debris.length = 0;

    const center = e.root.getWorldPosition(new THREE.Vector3());
    e.ground = e.options.groundY !== undefined && Number.isFinite(e.options.groundY) ? e.options.groundY : center.y;
    const blast = center.clone();
    if (origin !== undefined) {
      if (typeof origin === 'object' && 'x' in origin) {
        blast.set(finite(origin.x, center.x), finite(origin.y ?? center.y, center.y), finite(origin.z, center.z));
      } else {
        directionXZ(origin, this.dir, e.yaw);
        blast.x -= this.dir.x;
        blast.z -= this.dir.y;
      }
    }

    const selected: THREE.Object3D[] = [];
    const collect = (obj: THREE.Object3D): void => {
      if (!obj.visible || obj.userData.mobaAnchor !== undefined) return;
      const mesh = obj as THREE.Mesh;
      if ((obj as THREE.Points).isPoints || (obj as THREE.Sprite).isSprite || /^(ConvoyFx|WreckDebris)$/i.test(obj.name)) return;
      if (obj !== e.root && (classify(obj, e.kind === 'truck') === 'wheel' || (obj as THREE.SkinnedMesh).isSkinnedMesh)) {
        selected.push(obj);
        return;
      }
      if (mesh.isMesh) {
        selected.push(obj);
        return;
      }
      for (const child of obj.children) collect(child);
    };
    const container = e.options.visual ?? e.root;
    collect(container);
    if (selected.length === 0) selected.push(container);

    const byObject = new Map<THREE.Object3D, NodeState>();
    for (const node of e.nodes) byObject.set(node.obj, node);
    for (let i = 0; i < selected.length; i++) {
      const obj = selected[i]!;
      const node = byObject.get(obj);
      if (!node) continue;
      const position = obj.getWorldPosition(new THREE.Vector3());
      const quaternion = obj.getWorldQuaternion(new THREE.Quaternion());
      const scale = obj.scale.clone();
      let dx = position.x - blast.x;
      let dz = position.z - blast.z;
      let len = Math.hypot(dx, dz);
      const angle = TAU * (i / Math.max(1, selected.length)) + this.random(e) * .8;
      if (len < .08) {
        dx = Math.cos(angle); dz = Math.sin(angle); len = 1;
      }
      dx = dx / len + Math.cos(angle) * .45;
      dz = dz / len + Math.sin(angle) * .45;
      len = Math.max(.001, Math.hypot(dx, dz));
      const speed = 3.0 + this.random(e) * 3.5;
      const axis = new THREE.Vector3(this.random(e) - .5, this.random(e) - .5, this.random(e) - .5);
      if (axis.lengthSq() < 1e-6) axis.set(1, 0, 0);
      axis.normalize();
      const b = localBounds(obj);
      const worldScale = obj.getWorldScale(new THREE.Vector3());
      const radius = b.isEmpty() ? .1 : clamp(
        Math.min(
          (b.max.x - b.min.x) * Math.abs(worldScale.x),
          (b.max.y - b.min.y) * Math.abs(worldScale.y),
          (b.max.z - b.min.z) * Math.abs(worldScale.z),
        ) * .5, .03, 1.5,
      );
      e.debris.push({
        node, position, quaternion, scale, axis, radius,
        velocity: new THREE.Vector3(dx / len * speed, 4.0 + this.random(e) * 3.5, dz / len * speed),
        spin: 4 + this.random(e) * 8,
      });
    }
    this.ensureMaterials(e);
    e.flash = 0;
    this.applyMaterials(e, 1);
    this.emit(e, 'explosion', 1);
    this.notify(e, previous);
    return true;
  }

  /** Crouch / crouch-walk while stealthed in a bush. Visual only. */
  setCrouch(id: EntityId, crouched: boolean): void {
    const e = this.entities.get(id);
    if (e) e.crouchTarget = crouched ? 1 : 0;
  }

  getCrouch(id: EntityId): number {
    return this.entities.get(id)?.crouch ?? 0;
  }

  getProfileId(id: EntityId): string | null {
    return this.entities.get(id)?.profile.id ?? null;
  }

  setVelocity(id: EntityId, vx: number, vz: number, yaw?: number): void {
    const e = this.entities.get(id);
    if (!e) return;
    e.vx = finite(vx);
    e.vz = finite(vz);
    e.hasVelocity = true;
    if (yaw !== undefined && Number.isFinite(yaw)) {
      e.hasExplicitYaw = true;
      this.pendingYaw(e, yaw);
    }
    if (!isDead(e) && e.options.autoLocomotion !== false && (e.state === 'idle' || e.state === 'move')) {
      const spd = Math.hypot(e.vx, e.vz);
      const moving = e.state === 'move' ? spd > 0.18 : spd > 0.45;
      if (moving !== (e.state === 'move')) this.changeState(e, moving ? 'move' : 'idle', {});
    }
  }

  update(dt: number): void {
    if (!Number.isFinite(dt) || dt <= 0) return;
    const step = Math.min(dt, Math.max(.001, finite(this.options.maxDelta ?? .1, .1)));
    // Iterate backwards so callback-driven removal cannot skip another entity.
    for (let i = this.list.length - 1; i >= 0; i--) {
      const e = this.list[i];
      if (!e) continue;
      this.updateEntity(e, step);
    }
  }

  getState(id: EntityId): AnimationState | undefined {
    return this.entities.get(id)?.state;
  }

  getEntityCount(): number {
    return this.entities.size;
  }

  getMode(id: EntityId): 'skeletal' | 'rigged' | 'procedural' | undefined {
    const e = this.entities.get(id);
    if (!e) return undefined;
    return e.mixer ? 'skeletal' : e.skinned ? 'rigged' : 'procedural';
  }

  hasEntity(id: EntityId): boolean {
    return this.entities.has(id);
  }


  // ---------------------------------------------------------------------------------------------
  // Locomotion fluidity helpers
  // ---------------------------------------------------------------------------------------------

  /** Ergonomic bridge for gameplay motion telemetry. Safe to call every tick; unknown ids are ignored. */
  syncLocomotion(id: EntityId, snapshot: LocomotionSnapshot | null | undefined): boolean {
    const e = this.entities.get(id);
    if (!e || !snapshot) return false;
    const vx = snapshot.vx;
    const vz = snapshot.vz;
    const hasVec = typeof vx === 'number' && typeof vz === 'number' && Number.isFinite(vx) && Number.isFinite(vz);
    let speed: number | null = null;
    if (typeof snapshot.groundSpeed === 'number' && Number.isFinite(snapshot.groundSpeed)) speed = Math.max(0, snapshot.groundSpeed);
    else if (hasVec) speed = Math.hypot(vx!, vz!);
    else if (typeof snapshot.moveSpeed === 'number' && Number.isFinite(snapshot.moveSpeed) && snapshot.isMoving) speed = Math.max(0, snapshot.moveSpeed);
    if (snapshot.isMoving === false) speed = 0;
    if (speed !== null && speed > 40) speed = 0; // teleport guard
    if (hasVec && (speed === null || speed > 1e-4)) {
      e.vx = finite(vx!);
      e.vz = finite(vz!);
      if (speed !== null) {
        const mag = Math.hypot(e.vx, e.vz);
        if (mag > 1e-4) { e.vx *= speed / mag; e.vz *= speed / mag; }
      }
    } else if (speed !== null) {
      // No direction supplied: project the speed along the current facing.
      const yaw = e.yaw;
      e.vx = Math.sin(yaw) * speed * e.forward;
      e.vz = Math.cos(yaw) * speed * e.forward;
    }
    if (speed !== null || hasVec) e.hasVelocity = true;
    const yaw = snapshot.facing ?? snapshot.rotation ?? snapshot.yaw;
    if (typeof yaw === 'number' && Number.isFinite(yaw)) {
      e.hasExplicitYaw = true;
      this.pendingYaw(e, yaw);
    }
    if (typeof snapshot.turnRate === 'number' && Number.isFinite(snapshot.turnRate)) e.snapshotTurn = clamp(snapshot.turnRate, -12, 12);
    if (typeof snapshot.isSprinting === 'boolean') e.sprinting = snapshot.isSprinting;
    if (typeof snapshot.isCrouching === 'boolean') e.crouchTarget = snapshot.isCrouching ? 1 : 0;
    const mob = snapshot.mobType ?? snapshot.archetype ?? snapshot.modelKey;
    if (typeof mob === 'string' && mob && e.kind !== 'truck') this.applyMobType(e, mob);
    if (!isDead(e) && e.options.autoLocomotion !== false && (e.state === 'idle' || e.state === 'move')) {
      const spd = Math.hypot(e.vx, e.vz);
      let moving = e.state === 'move' ? spd > 0.18 : spd > 0.45;
      if (snapshot.isMoving === false && spd < 0.3) moving = false;
      if (snapshot.isMoving === true && spd > 0.2) moving = true;
      if (moving !== (e.state === 'move')) this.changeState(e, moving ? 'move' : 'idle', {});
    }
    return true;
  }

  /** Current gait family for QA/debug. */
  getGaitStyle(id: EntityId): GaitStyle | null {
    return this.entities.get(id)?.gaitStyle ?? null;
  }

  /** Stride phase in cycles (0..1). Advances with ground distance, so it is locked to travel. */
  getStridePhase(id: EntityId): number {
    const e = this.entities.get(id);
    if (!e) return 0;
    return e.phase - Math.floor(e.phase);
  }

  private applyMobType(e: Entity, mob: string): void {
    const key = normalize(mob);
    for (const [needle, style] of MOB_GAIT_KEYS) {
      if (key.includes(needle)) {
        if (e.gaitStyle !== style) {
          e.gaitStyle = style;
          e.gait = GAIT_TUNINGS[style];
          const profileKey = style === 'lane_minion' ? 'laneminion' : style === 'lane_elite' ? 'laneelite'
            : style === 'forest_stalker' ? 'foreststalker' : style === 'forest_golem' ? 'forestgolem'
            : style === 'forest_shaman' ? 'forestshaman' : null;
          if (profileKey && MONSTER_MOTION_PROFILES[profileKey]) e.profile = MONSTER_MOTION_PROFILES[profileKey]!;
        }
        return;
      }
    }
  }

  private assignGait(e: Entity): void {
    let style: GaitStyle;
    if (e.kind === 'monster' || e.kind === 'champion') {
      const names: string[] = [String(e.options.monsterType ?? ''), e.root.name, String(e.id)];
      let parent: THREE.Object3D | null = e.root;
      for (let i = 0; parent && i < 4; i++, parent = parent.parent) {
        const ud = parent.userData ?? {};
        for (const k of ['modelKey', 'archetype', 'resolvedModelKey', 'monsterKind']) {
          if (typeof ud[k] === 'string') names.push(ud[k] as string);
        }
        if (parent.name) names.push(parent.name);
      }
      const key = normalize(names.join(' '));
      let mob: GaitStyle | null = null;
      for (const [needle, st] of MOB_GAIT_KEYS) {
        if (key.includes(needle)) { mob = st; break; }
      }
      if (mob) {
        style = mob;
        const profileKey = mob === 'lane_minion' ? 'laneminion' : mob === 'lane_elite' ? 'laneelite'
          : mob === 'forest_stalker' ? 'foreststalker' : mob === 'forest_golem' ? 'forestgolem'
          : mob === 'forest_shaman' ? 'forestshaman' : null;
        if (profileKey && MONSTER_MOTION_PROFILES[profileKey] && e.kind === 'monster') e.profile = MONSTER_MOTION_PROFILES[profileKey]!;
      } else if (e.kind === 'monster') style = 'monster';
      else style = e.profile.archetype;
    } else style = 'tank';
    e.gaitStyle = style;
    e.gait = GAIT_TUNINGS[style];
  }

  /** Adopt nodes added after registration (e.g. forest-mob / convoy GLBs swapped in asynchronously). */

  private strideLengthFor(e: Entity): number {
    const base = e.gait.strideLength * clamp(e.height / 2.4, .45, 2.2);
    const run = 1 + .18 * e.runBlend;
    const crouch = 1 - .38 * e.crouch;
    return Math.max(.25, base * run * crouch);
  }

  private adoptLateNodes(e: Entity): void {
    let count = 0;
    e.root.traverse(() => { count++; });
    if (count === e.nodeCount) return;
    e.nodeCount = count;
    this.restoreLayers(e);
    const rootInverse = e.root.getWorldQuaternion(new THREE.Quaternion()).invert();
    const visual = e.options.visual;
    const fresh: NodeState[] = [];
    e.root.traverse(obj => {
      if (obj === e.root || e.known.has(obj)) return;
      e.known.add(obj);
      if ((obj as THREE.SkinnedMesh).isSkinnedMesh) e.skinned = true;
      let underSwap = false;
      let top: THREE.Object3D = obj;
      for (let p: THREE.Object3D | null = obj; p && p !== e.root; p = p.parent) {
        if (p.name === 'GlbSwap') underSwap = true;
        top = p;
      }
      const isVisual = visual ? obj === visual : underSwap || (obj.parent === e.root && top === obj);
      const rest = rootInverse.clone().multiply(obj.getWorldQuaternion(new THREE.Quaternion())).normalize();
      const node: NodeState = {
        obj, part: classify(obj, e.kind === 'truck'),
        originalPosition: obj.position.clone(), originalQuaternion: obj.quaternion.clone(),
        originalScale: obj.scale.clone(), originalVisible: obj.visible,
        basePosition: obj.position.clone(), baseQuaternion: obj.quaternion.clone(), baseScale: obj.scale.clone(),
        outPosition: obj.position.clone(), outQuaternion: obj.quaternion.clone(), outScale: obj.scale.clone(),
        applied: false, rest, restInverse: rest.clone().invert(), visual: isVisual,
      };
      fresh.push(node);
    });
    if (fresh.length === 0) return;
    // A swapped-in GLB replaces the procedural fallback: stop driving hidden fallback visuals.
    const swapVisible = fresh.some(n => n.visual && n.obj.visible);
    if (swapVisible) {
      for (const n of e.visualNodes) {
        let hidden = !n.obj.visible;
        for (let p = n.obj.parent; !hidden && p && p !== e.root.parent; p = p.parent) if (!p.visible) hidden = true;
        if (hidden) n.visual = false;
      }
    }
    for (const n of fresh) e.nodes.push(n);
    e.visualNodes = e.nodes.filter(n => n.visual);
    e.hasLegs = e.nodes.some(n => n.part === 'thighL' || n.part === 'thighR');
    if (e.kind !== 'truck') this.assignGait(e);
    // Clips stored on late nodes.
    if (!e.mixer) {
      let source: readonly THREE.AnimationClip[] = [];
      for (const n of fresh) {
        if (n.obj.animations.length > 0) { source = n.obj.animations; break; }
        const ud = n.obj.userData ?? {};
        if (Array.isArray(ud.animations) && ud.animations.length > 0) { source = ud.animations as THREE.AnimationClip[]; break; }
      }
      if (source.length > 0) {
        const usable = source.filter(c => c && Array.isArray(c.tracks) && c.duration > 0 && Number.isFinite(c.duration));
        if (usable.length > 0) {
          e.mixer = new THREE.AnimationMixer(e.root);
          for (const st of STATES) e.clips[st] = matchClip(usable, st, e.options.clipMap?.[st]);
          const found: LocomotionClips = {
            idle: findNamedClip(usable, ['idle']),
            walk: findNamedClip(usable, ['walk']),
            run: findNamedClip(usable, ['run', 'sprint']),
            crouchIdle: findNamedClip(usable, ['crouchidle', 'crouch_idle', 'stealthidle']),
            crouchWalk: findNamedClip(usable, ['crouchwalk', 'crouch_walk', 'stealthwalk']),
            attack: findNamedClip(usable, ['attack']),
            cast: findNamedClip(usable, ['cast']),
          };
          if (found.walk || found.run || found.crouchIdle || found.crouchWalk || found.idle) e.loco = found;
          if (found.walk) e.clips.move = found.walk;
          if (found.idle) e.clips.idle = found.idle;
          if (found.attack) e.clips.attack = found.attack;
          if (found.cast) for (const st of ['cast_q', 'cast_w', 'cast_e', 'cast_r'] as AnimationState[]) e.clips[st] = found.cast;
          const addPair = (clip: THREE.AnimationClip | null) => {
            if (!clip || e.clipLayers.has(clip) || !e.mixer) return;
            const pair: Layer[] = [];
            for (let i = 0; i < 2; i++) {
              const c = i === 0 ? clip : clip.clone();
              const layer: Layer = { action: e.mixer.clipAction(c), clip: c, weight: 0, from: 0, active: false, dir: 1 };
              pair.push(layer);
              e.layers.push(layer);
            }
            e.clipLayers.set(clip, pair);
          };
          for (const st of STATES) addPair(e.clips[st]);
          if (e.loco) for (const clip of Object.values(e.loco)) addPair(clip);
          this.analyzeClips(e);
          this.playClip(e, e.state, true, .12);
        }
      }
    }
  }

  /**
   * Record each locomotion clip's natural ground speed.
   *
   * All shipped GLBs (15 champions + 6 mobs) are authored forward, so playback direction is
   * always +1 (reversed = false). The old knee-correlation test sampled world-space Z and
   * false-positived on rotated roots, flipping corrected clips backwards (timeScale < 0).
   * It is kept only as a root-local diagnostic log and never changes `dir`.
   *
   * refSpeed preference: the clip's exported `refSpeed` extras (scaled into world units by the
   * rig's world scale), else `strideLength / duration` extras, else a root-local foot-travel
   * measurement, else a gait default.
   */
  private analyzeClips(e: Entity): void {
    const loco = e.loco;
    if (!loco || !e.mixer) return;
    const foot = e.root.getObjectByName('LeftFoot');
    const hips = e.root.getObjectByName('Hips');
    const saved: { o: THREE.Object3D; p: THREE.Vector3; q: THREE.Quaternion; s: THREE.Vector3 }[] = [];
    e.root.traverse(o => saved.push({ o, p: o.position.clone(), q: o.quaternion.clone(), s: o.scale.clone() }));
    e.root.updateMatrixWorld(true);
    // World units per authored model unit (the rig adapter scales the model under e.root).
    let unitScale = e.root.getWorldScale(new THREE.Vector3()).x;
    {
      // The normalization scale usually lives on a child (modelRoot) or the skinned mesh.
      let skinnedScale = 0;
      e.root.traverse(o => {
        if (!skinnedScale && (o as THREE.SkinnedMesh).isSkinnedMesh) skinnedScale = o.getWorldScale(new THREE.Vector3()).x;
      });
      if (skinnedScale > 1e-4) unitScale = skinnedScale;
    }
    unitScale = Math.max(1e-4, unitScale);
    const entries: [THREE.AnimationClip | null, boolean][] = [
      [loco.walk, true], [loco.run, true], [loco.crouchWalk, true], [loco.crouchIdle, false], [loco.idle, false],
    ];
    const rootInverse = new THREE.Matrix4();
    for (const [clip, locomotion] of entries) {
      if (!clip || e.clipMeta.has(clip)) continue;
      const extras = (clip.userData ?? {}) as { refSpeed?: unknown; strideLength?: unknown };
      const exRef = typeof extras.refSpeed === 'number' && Number.isFinite(extras.refSpeed) && extras.refSpeed > .05 ? extras.refSpeed : null;
      const exStride = typeof extras.strideLength === 'number' && Number.isFinite(extras.strideLength) && extras.strideLength > .05 ? extras.strideLength : null;
      let refSpeed = 0;
      let fromExtras = false;
      if (locomotion && exRef !== null) {
        refSpeed = exRef * unitScale;
        fromExtras = true;
      } else if (locomotion && exStride !== null && clip.duration > .05) {
        refSpeed = exStride / clip.duration * unitScale;
        fromExtras = true;
      }
      if (!(refSpeed > .2) && foot && hips && locomotion) {
        // Fallback: measure foot travel in the entity root's local space so a rotated root
        // (facing any direction) cannot distort the forward axis.
        const action = e.mixer.clipAction(clip);
        action.reset().play();
        const N = 48;
        const zs: number[] = [];
        const fwd = new THREE.Vector3();
        for (let i = 0; i <= N; i++) {
          e.mixer.setTime(clip.duration * i / N);
          e.root.updateMatrixWorld(true);
          rootInverse.copy(e.root.matrixWorld).invert();
          const h = hips.getWorldPosition(new THREE.Vector3()).applyMatrix4(rootInverse);
          const f = foot.getWorldPosition(new THREE.Vector3()).applyMatrix4(rootInverse);
          fwd.copy(f).sub(h);
          zs.push(fwd.z * e.forward);
        }
        const range = Math.max(...zs) - Math.min(...zs);
        refSpeed = 2 * range / Math.max(.05, clip.duration);
        action.stop();
      }
      if (!(refSpeed > .2)) refSpeed = locomotion ? (clip === loco.run ? 3.2 : clip === loco.crouchWalk ? .9 : 1.65) : 1;
      // Native-forward assets: never reverse playback.
      e.clipMeta.set(clip, {
        refSpeed, reversed: false, dir: 1,
        strideLength: exStride !== null ? exStride * unitScale : null,
        fromExtras, locomotion,
      });
    }
    for (const s of saved) {
      s.o.position.copy(s.p);
      s.o.quaternion.copy(s.q);
      s.o.scale.copy(s.s);
    }
    e.mixer.stopAllAction();
    this.propagateClipMeta(e);
    for (const layer of e.layers) {
      layer.active = false;
      layer.weight = 0;
      layer.dir = 1;
    }
    e.currentLayer = null;
    e.root.updateMatrixWorld(true);
  }

  /**
   * Each clip owns a pair of layers; the second plays a clone of the clip (a different
   * AnimationClip object). Copy the source clip's metadata onto every clone so lookups by
   * `layer.clip` always find refSpeed / strideLength / dir on alternating layers.
   */
  private propagateClipMeta(e: Entity): void {
    for (const [clip, pair] of e.clipLayers) {
      const meta = e.clipMeta.get(clip);
      if (!meta) continue;
      for (const layer of pair) {
        if (layer.clip !== clip && !e.clipMeta.has(layer.clip)) e.clipMeta.set(layer.clip, { ...meta });
      }
    }
  }

  /** Metadata for a layer's clip, falling back to the pair's source clip (clone safety net). */
  private metaForLayer(e: Entity, layer: Layer): ClipMeta | undefined {
    const direct = e.clipMeta.get(layer.clip);
    if (direct) return direct;
    for (const [clip, pair] of e.clipLayers) {
      if (pair.includes(layer)) {
        const meta = e.clipMeta.get(clip);
        if (meta) { e.clipMeta.set(layer.clip, { ...meta }); return meta; }
      }
    }
    return undefined;
  }

  dispose(): void {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const e = this.list[i];
      if (e) this.unregisterEntity(e.id);
    }
    this.entities.clear();
    this.list.length = 0;
  }

  private pendingYaw(e: Entity, yaw: number): void {
    // Convert gameplay yaw into the horizontal heading used by the animator.
    this.requestedYaw.set(e, e.forward === 1 ? yaw : wrapAngle(yaw + Math.PI));
    if (e.options.applyYaw) {
      const rootNode = e.nodes[0]!;
      if (rootNode.applied && rootNode.obj === e.root) this.restoreNode(e, rootNode);
      e.root.rotation.y = yaw;
    }
  }

  private readonly requestedYaw = new WeakMap<Entity, number>();

  private changeState(e: Entity, next: AnimationState, opts: SetStateOptions): void {
    const previous = e.state;
    const p = e.profile;
    e.state = next;
    e.time = 0;
    e.impacted = false;
    e.speedMultiplier = clamp(finite(opts.speed ?? 1, 1), .05, 8);
    if (opts.comboStep !== undefined) e.combo = Math.max(0, Math.floor(finite(opts.comboStep)));

    let duration = 0;
    let impact = .4;
    if (next === 'attack') {
      duration = p.attackDuration;
      impact = clamp(p.windup, .05, .7) + .12;
    } else if (next === 'cast_q' || next === 'cast_w' || next === 'cast_e' || next === 'cast_r') {
      const index = next === 'cast_q' ? 0 : next === 'cast_w' ? 1 : next === 'cast_e' ? 2 : 3;
      const cast = p.casts[index] ?? 'projectile';
      duration = cast === 'ultimate' ? .95 : cast === 'raise' ? .72 : cast === 'slam' ? .68 : .48;
      if (e.kind === 'monster') duration *= 1.25;
      impact = cast === 'slam' ? .52 : cast === 'ultimate' ? .45 : .42;
    } else if (next === 'dash') {
      duration = .32;
      impact = 2;
    } else if (next === 'death') {
      duration = e.kind === 'monster' ? 1.35 : 1.15;
      impact = .55;
    }
    if (opts.duration !== undefined && Number.isFinite(opts.duration) && opts.duration > 0) duration = opts.duration;
    e.duration = duration;
    e.impactAt = impact;

    if (opts.direction !== undefined && next === 'dash') {
      directionXZ(typeof opts.direction === 'number' && e.forward === -1 ? opts.direction + Math.PI : opts.direction, this.dir, e.yaw);
      const sin = Math.sin(e.yaw), cos = Math.cos(e.yaw);
      e.dashZ = this.dir.x * sin + this.dir.y * cos;
      e.dashX = this.dir.x * cos - this.dir.y * sin;
    }

    const fade = opts.crossfade ?? (next === 'attack' || next === 'dash' ? .1 : next === 'death' ? .22 : next === 'idle' || next === 'move' ? .28 : .16);
    this.playClip(e, next, true, clamp(finite(fade, .16), .08, .34));
    this.notify(e, previous);
  }

  /** Pick the skeletal clip for a state, honouring walk/run speed and stealth crouch. */
  private resolveClip(e: Entity, state: AnimationState): THREE.AnimationClip | null {
    const L = e.loco;
    if (!L) return e.clips[state];
    const speed = e.speedSmooth;
    const moving = e.state === 'move' ? speed > 0.1 : speed > 0.35;
    const crouched = e.crouchTarget > 0.5 || e.crouch > 0.5;
    const ref = Math.max(.1, finite(e.options.referenceSpeed ?? 2.8, 2.8));
    // Run eases in above a jog. The old gate (2.6x reference or 9.5 m/s) never left the walk clip.
    const running = e.sprinting || speed > Math.max(ref * 1.15, 4.4);
    if (state === 'attack') return L.attack ?? e.clips.attack;
    if (state === 'cast_q' || state === 'cast_w' || state === 'cast_e' || state === 'cast_r') return L.cast ?? e.clips[state];
    if (state === 'idle' || state === 'move' || state === 'stunned') {
      if (crouched) {
        if (state === 'move' || moving) return L.crouchWalk ?? L.crouchIdle ?? L.walk ?? e.clips[state];
        return L.crouchIdle ?? L.crouchWalk ?? L.idle ?? e.clips[state];
      }
      if (state === 'move' || (state === 'stunned' && moving)) {
        if (running) return L.run ?? L.walk ?? e.clips.move;
        return L.walk ?? L.run ?? e.clips.move;
      }
      return L.idle ?? e.clips.idle;
    }
    if (state === 'dash') return L.run ?? L.walk ?? e.clips.dash;
    return e.clips[state];
  }

  /** Re-evaluate locomotion clip when crouch / sprint / speed band changes without a state change. */
  private syncLocomotionClip(e: Entity): void {
    if (!e.mixer || !e.loco) return;
    if (e.state !== 'idle' && e.state !== 'move') return;
    const want = this.resolveClip(e, e.state);
    if (want && want !== e.activeClip) this.playClip(e, e.state, true, .28);
  }

  /** Mark opening-sprint / haste so locomotion uses the Run clip. */
  setSprinting(id: EntityId, sprinting: boolean): void {
    const e = this.entities.get(id);
    if (e) e.sprinting = sprinting;
  }

  /** Debug/QA: names of clips bound to this entity and the currently active clip. */
  getClipInfo(id: EntityId): {
    mode: string; active: string | null; clips: string[]; crouch: number;
    reversed: boolean | null; dir: number | null; timeScale: number | null; hasMeta: boolean;
    refSpeed: number | null; strideLength: number | null; fromExtras: boolean;
    layers: { clip: string; weight: number; timeScale: number; dir: number; hasMeta: boolean; reversed: boolean | null }[];
  } | null {
    const e = this.entities.get(id);
    if (!e) return null;
    const clips = [...e.clipLayers.keys()].map(c => c.name);
    const l = e.currentLayer;
    const meta = l ? this.metaForLayer(e, l) : undefined;
    const layers = e.layers.filter(x => x.active).map(x => {
      const m = this.metaForLayer(e, x);
      return {
        clip: x.clip.name, weight: +x.weight.toFixed(3), timeScale: +x.action.getEffectiveTimeScale().toFixed(3),
        dir: x.dir, hasMeta: !!m, reversed: m ? m.reversed : null,
      };
    });
    return {
      mode: e.mixer ? 'skeletal' : e.skinned ? 'rigged' : 'procedural', active: e.activeClip?.name ?? null, clips, crouch: e.crouch,
      reversed: l ? (meta ? meta.reversed : null) : false,
      dir: l ? l.dir : null,
      timeScale: l && e.mixer ? l.action.getEffectiveTimeScale() * e.mixer.timeScale : null,
      hasMeta: l ? !!meta : true,
      refSpeed: meta?.refSpeed ?? null,
      strideLength: meta?.strideLength ?? null,
      fromExtras: meta?.fromExtras ?? false,
      layers,
    };
  }

  private playClip(e: Entity, state: AnimationState, restart: boolean, fade: number): void {
    if (!e.mixer) return;
    const clip = this.resolveClip(e, state);
    if (!restart && e.currentLayer && clip && e.clipLayers.get(clip)?.includes(e.currentLayer)) { e.activeClip = clip; return; }
    e.activeClip = clip;

    let next: Layer | null = null;
    if (clip) {
      const pair = e.clipLayers.get(clip)!;
      const a = pair[0]!, b = pair[1]!;
      next = !a.active ? a : !b.active ? b : a.weight <= b.weight ? a : b;
      if (next === e.currentLayer && (next === a ? !b.active : !a.active)) next = next === a ? b : a;
    }

    for (let i = 0; i < e.layers.length; i++) {
      const layer = e.layers[i]!;
      layer.from = layer.active ? layer.weight : 0;
    }
    if (next) {
      const action = next.action;
      next.from = 0;
      const loop = state === 'idle' || state === 'move' || state === 'stunned';
      const prev = e.currentLayer;
      const prevMeta = prev ? this.metaForLayer(e, prev) : undefined;
      const nextMeta = this.metaForLayer(e, next);
      next.dir = 1;
      let carry = -1;
      if (loop && prev && prev !== next && prevMeta?.locomotion && nextMeta?.locomotion && prev.clip.duration > 0) {
        let ph = prev.action.time / prev.clip.duration;
        if (prev.dir < 0) ph = 1 - ph;
        ph = ph - Math.floor(ph);
        carry = next.dir < 0 ? 1 - ph : ph;
      }
      action.reset();
      if (carry >= 0) action.time = carry * next.clip.duration;
      action.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, loop ? Infinity : 1);
      action.clampWhenFinished = !loop;
      action.enabled = true;
      action.paused = false;
      let timeScale = 1;
      if (!loop && e.duration > 0) timeScale = next.clip.duration / e.duration * e.speedMultiplier;
      action.setEffectiveTimeScale(timeScale * next.dir);
      action.setEffectiveWeight(0);
      action.play();
      next.active = true;
      next.weight = 0;
    }
    e.currentLayer = next;
    e.fadeTime = 0;
    e.fadeDuration = fade;
    e.fading = true;
  }

  private updateClips(e: Entity, dt: number): void {
    if (!e.mixer) return;
    if (e.fading) {
      e.fadeTime += dt;
      const t = clamp(e.fadeTime / e.fadeDuration, 0, 1);
      // Smootherstep: zero velocity at both ends, so a crossfade does not kick or stop dead.
      const alpha = t >= 1 ? 1 : t * t * t * (t * (t * 6 - 15) + 10);
      for (let i = 0; i < e.layers.length; i++) {
        const layer = e.layers[i]!;
        if (!layer.active) continue;
        layer.weight = layer === e.currentLayer
          ? layer.from + (1 - layer.from) * alpha
          : layer.from * (1 - alpha);
        layer.action.setEffectiveWeight(layer.weight);
      }
      if (t >= 1) {
        for (let i = 0; i < e.layers.length; i++) {
          const layer = e.layers[i]!;
          if (layer.active && layer !== e.currentLayer) {
            layer.action.stop();
            layer.active = false;
            layer.weight = 0;
          }
        }
        e.fading = false;
      }
    }
    let total = 0;
    for (let i = 0; i < e.layers.length; i++) {
      const layer = e.layers[i]!;
      if (layer.active) total += layer.weight;
    }
    e.clipWeight = clamp(total, 0, 1);
    this.syncLocomotionClip(e);
    // Stride rate follows the smoothed ground speed, damped once per frame so a
    // crossfade cannot step on the rate twice. Idle clips are not locomotion.
    const speed = e.speedSmooth;
    const cadence = moveSignature(e.profile.id, e.gaitStyle).cadence;
    let rated = false;
    for (let i = 0; i < e.layers.length; i++) {
      const layer = e.layers[i]!;
      if (!layer.active) continue;
      const meta = this.metaForLayer(e, layer);
      const locoLayer = meta?.locomotion || (layer.clip === e.clips.move && (e.state === 'move' || e.state === 'idle'));
      if (!locoLayer) continue;
      if (!rated) {
        const ref = Math.max(.1, finite(meta?.refSpeed ?? e.options.referenceSpeed ?? (e.kind === 'monster' ? 3 : 1.8), 1.8));
        const raw = speed > 0.25 ? clamp(speed / ref, 0.55, 2.15) : 1;
        const target = raw * e.speedMultiplier * cadence;
        e.rateSmooth += (target - e.rateSmooth) * (1 - Math.exp(-dt / 0.16));
        rated = true;
      }
      layer.action.setEffectiveTimeScale(e.rateSmooth * layer.dir);
    }
    e.mixer.update(dt);
  }

  /** Critically damped spring. Low omega is a heavy follow-through; high omega is a snappy strike. */
  private springChannel(e: Entity, which: 'pitch' | 'roll', target: number, dt: number, omega: number): void {
    const cur = which === 'pitch' ? e.balancePitch : e.balanceRoll;
    const vel = which === 'pitch' ? e.balancePitchV : e.balanceRollV;
    const decay = Math.exp(-omega * dt);
    const x = cur - target;
    const temp = (vel + omega * x) * dt;
    const nv = (vel - omega * temp) * decay;
    const np = target + (x + temp) * decay;
    if (which === 'pitch') { e.balancePitch = finite(np); e.balancePitchV = finite(nv); }
    else { e.balanceRoll = finite(np); e.balanceRollV = finite(nv); }
  }

  /**
   * Overlapping action: the head and spine lag the legs, attacks stay fast,
   * and a death fall is heavy enough to finish inside the clip.
   */
  private poseOmega(e: Entity, channel: number): number {
    if (e.state === 'death') return 14;
    if (e.state === 'attack' || e.state === 'dash') return 30;
    if (isAction(e.state)) return 22;
    if (channel >= C.LegL) return e.kind === 'monster' ? 13 : 15;
    if (channel === C.Head || channel === C.SpinePitch || channel === C.SpineYaw || channel === C.SpineRoll) return 6.5;
    if (channel >= C.ArmL && channel <= C.ForeR) return 8.5;
    return e.kind === 'monster' ? 11 : 12;
  }

  private updateEntity(e: Entity, dt: number): void {
    this.adoptLateNodes(e);
    this.restoreLayers(e);
    e.clock += dt;

    if (e.exploded) {
      this.updateExplosion(e, dt);
      return;
    }

    const root = e.root;
    let yaw = rootYaw(root, e.forward);
    if (e.hasExplicitYaw) {
      const requested = this.requestedYaw.get(e);
      if (requested !== undefined) yaw = requested;
    }
    const yawDelta = wrapAngle(yaw - e.yaw);
    e.yaw = yaw;
    const turnRate = e.snapshotTurn !== null ? e.snapshotTurn : clamp(yawDelta / dt, -8, 8);
    e.snapshotTurn = null;
    // Angular velocity, half-life 0.12s. Banking uses this, not the raw frame delta.
    e.turn += (turnRate - e.turn) * (1 - Math.exp(-dt / 0.12));

    if (!e.hasVelocity) {
      let dx = root.position.x - e.lastPosition.x;
      let dz = root.position.z - e.lastPosition.z;
      // Ignore teleports when deriving animation velocity.
      if (dx * dx + dz * dz > 100) { dx = 0; dz = 0; }
      e.vx = finite(dx / dt);
      e.vz = finite(dz / dt);
    }
    const groundSpeed = Math.hypot(e.vx, e.vz);
    const lag = groundSpeed - e.speedSmooth;
    e.speedSmooth += lag * (1 - Math.exp(-dt / 0.1));
    // The low-pass lag is the acceleration the body can actually respond to.
    e.accel += (clamp(lag / 0.1, -12, 12) - e.accel) * (1 - Math.exp(-dt / 0.14));
    // Balance: pitch follows acceleration (lean in, sit back), roll follows the turn.
    const wantPitch = clamp(e.accel * 0.045, -0.32, 0.38);
    const wantRoll = clamp(-e.turn * 0.05, -0.26, 0.26);
    this.springChannel(e, 'pitch', wantPitch, dt, 6.5);
    this.springChannel(e, 'roll', wantRoll, dt, 7.5);
    if (!e.hasVelocity) {
      if (!isDead(e) && e.options.autoLocomotion !== false && (e.state === 'idle' || e.state === 'move')) {
        // Hysteresis. Enter the walk above 0.4 m/s, leave it under 0.12, so the clip does not strobe.
        const moving = e.state === 'move' ? e.speedSmooth > 0.12 : e.speedSmooth > 0.4;
        if (moving && e.state === 'idle') this.changeState(e, 'move', {});
        else if (!moving && e.state === 'move' && this.autoMoved.has(e)) this.changeState(e, 'idle', {});
        if (moving) this.autoMoved.add(e);
        else this.autoMoved.delete(e);
      }
    }
    e.lastPosition.copy(root.position);
    if (this.entities.get(e.id) !== e) return;

    e.time += dt * e.speedMultiplier;
    const speed = Math.hypot(e.vx, e.vz);
    const ref = Math.max(.1, finite(e.options.referenceSpeed ?? (e.kind === 'monster' ? 3 : e.kind === 'truck' ? 2.6 : 5), 5));
    const locomotion = e.state === 'move' || (isAction(e.state) && speed > .05);
    const moveAmount = e.state === 'death' || e.state === 'stunned' ? 0 :
      locomotion ? (speed > .05 ? clamp(speed / ref, 0, 1.6) : e.state === 'move' ? 1 : 0) : 0;

    // Smooth locomotion blends (no snapping when starting, stopping, sprinting or crouching).
    const wantMove = e.kind === 'truck' || e.state === 'death' ? 0 : clamp(speed / 0.6, 0, 1) * (e.state === 'stunned' ? 0 : 1);
    const locoActive = e.state === 'move' || e.state === 'idle' || isAction(e.state);
    e.moveBlend += ((locoActive ? wantMove : 0) - e.moveBlend) * (1 - Math.exp(-dt / 0.16));
    const runWanted = (e.sprinting || e.speedSmooth > 4.2) && e.crouch < 0.5 ? 1 : 0;
    e.runBlend += (runWanted - e.runBlend) * (1 - Math.exp(-dt / 0.2));

    if (e.kind !== 'truck' && (speed > .02 || e.moveBlend > .01)) {
      const previousPhase = e.phase;
      // Phase locked to ground distance: one stride cycle per strideLength metres travelled.
      const strideLen = this.strideLengthFor(e);
      if (speed > .02) e.phase += (speed / strideLen) * dt;
      else e.phase += dt * 0.0;
      const before = Math.floor(previousPhase * 2);
      const after = Math.floor(e.phase * 2);
      if (after !== before) {
        this.emit(e, 'footstep', (e.kind === 'monster' ? 1 : .35) * Math.min(1.5, moveAmount), after % 2 === 0 ? 'L' : 'R');
        if (this.entities.get(e.id) !== e || e.exploded) return;
      }
      if (e.phase > 1024) e.phase -= 1024;
    }

    if (e.duration > 0 && !e.impacted && e.time / e.duration >= e.impactAt) {
      e.impacted = true;
      if (e.state !== 'dash') {
        this.emit(e, 'impact', e.kind === 'monster' ? 1.4 * e.profile.power : e.profile.power * (e.state === 'cast_r' ? 1.5 : .65));
        if (this.entities.get(e.id) !== e || e.exploded) return;
      }
    }

    if (isAction(e.state) && e.time >= e.duration) {
      this.changeState(e, speed > .05 ? 'move' : 'idle', {});
      if (this.entities.get(e.id) !== e || e.exploded) return;
    }

    this.computePose(e, Math.max(moveAmount > 0 ? e.moveBlend * Math.max(moveAmount, 0.35) : 0, 0));
    e.crouch += (e.crouchTarget - e.crouch) * Math.min(1, dt * 8);
    if (e.crouch > 0.001 && e.state !== 'death' && !(e.loco && (e.loco.crouchIdle || e.loco.crouchWalk))) {
      const k = e.crouch;
      const t = e.target;
      const moving = moveAmount > 0;
      const breath = Math.sin(e.clock * 2.4) * .012;
      // Lowered posture + forward stealth hunch; crouch-walk keeps a shorter, quicker stride.
      t[C.Y] = t[C.Y]! - (.30 + breath) * e.size * k;
      t[C.Pitch] = t[C.Pitch]! + .30 * k;
      t[C.SpinePitch] = t[C.SpinePitch]! + .26 * k;
      t[C.Head] = t[C.Head]! - .18 * k;
      t[C.KneeL] = t[C.KneeL]! - (.75 + (moving ? .15 : 0)) * k;
      t[C.KneeR] = t[C.KneeR]! - (.75 + (moving ? .15 : 0)) * k;
      t[C.LegL] = t[C.LegL]! * (1 - .35 * k) + .30 * k;
      t[C.LegR] = t[C.LegR]! * (1 - .35 * k) + .22 * k;
      t[C.ArmL] = t[C.ArmL]! + .25 * k;
      t[C.ArmR] = t[C.ArmR]! + .25 * k;
      t[C.SY] = t[C.SY]! - .06 * k;
    }
    for (let i = 0; i < C.Count; i++) {
      const w = this.poseOmega(e, i);
      const decay = Math.exp(-w * dt);
      const current = e.pose[i]!;
      const target = finite(e.target[i]!);
      const x = current - target;
      const vel = e.velocity[i]!;
      const temp = (vel + w * x) * dt;
      const nv = (vel - w * temp) * decay;
      const np = target + (x + temp) * decay;
      e.pose[i] = finite(np);
      e.velocity[i] = finite(nv);
    }

    // Damped secondary spring for hits; substeps keep it stable.
    const substeps = dt > .025 ? 4 : 2;
    const h = dt / substeps;
    const stiffness = e.kind === 'truck' ? 85 : 150;
    const damping = e.kind === 'truck' ? 8 : 15;
    for (let i = 0; i < substeps; i++) {
      e.hitPitchV += (-stiffness * e.hitPitch - damping * e.hitPitchV) * h;
      e.hitRollV += (-stiffness * e.hitRoll - damping * e.hitRollV) * h;
      e.hitXV += (-stiffness * e.hitX - damping * e.hitXV) * h;
      e.hitPitch += e.hitPitchV * h;
      e.hitRoll += e.hitRollV * h;
      e.hitX += e.hitXV * h;
    }
    e.hitPitch = clamp(finite(e.hitPitch), -.65, .65);
    e.hitRoll = clamp(finite(e.hitRoll), -.65, .65);
    e.hitX = clamp(finite(e.hitX), -.5, .5);

    // Weapon follow-through: damped spring lagging the arm swing.
    {
      const arm = e.pose[C.ArmR]!;
      const drive = clamp((arm - e.prevArm) / Math.max(dt, 1e-4), -8, 8);
      e.prevArm = arm;
      const k = 42, c = 8;
      e.weaponLagV += (-k * e.weaponLag - c * e.weaponLagV - drive * 1.6) * dt;
      e.weaponLag = clamp(finite(e.weaponLag + e.weaponLagV * dt), -.35, .35);
    }

    this.updateClips(e, dt);
    this.applyPose(e, dt);

    if (e.flash > 0 || e.materialsReady) {
      e.flash = Math.max(0, e.flash - dt * 6);
      if (e.materialsReady) this.applyMaterials(e, 1);
    }
  }

  private readonly autoMoved = new WeakSet<Entity>();

  private computePose(e: Entity, move: number): void {
    const t = e.target;
    t.fill(0);
    const p = e.profile;
    const time = e.clock;
    const u = e.duration > 0 ? clamp(e.time / e.duration, 0, 1) : 0;
    const bank = clamp(e.turn * .035, -.28, .28) * Math.min(1, move + (e.state === 'dash' ? 1 : 0));

    if (e.kind === 'truck') {
      const moving = Math.min(1.5, Math.hypot(e.vx, e.vz) / Math.max(.1, e.options.referenceSpeed ?? 2.6));
      t[C.Y] = Math.sin(time * 39) * .006 + Math.sin(time * 8.5) * .025 * moving;
      t[C.X] = Math.sin(time * 31 + 1) * .003;
      t[C.Pitch] = Math.sin(time * 7.2) * .012 * moving + .018 * moving;
      t[C.Roll] = Math.sin(time * 6.1 + .7) * .018 * moving - bank * .65;
      return;
    }

    if (e.state === 'death') {
      // Buckle, then tip. The pose holds on the last frame until respawn.
      const buckle = smooth(Math.min(1, u / 0.32));
      const fall = smooth(Math.max(0, (u - 0.2) / 0.72));
      const side = p.deathSide;
      if (e.kind === 'monster') {
        t[C.Roll] = side * 1.55 * fall;
        t[C.Pitch] = 0.35 * fall + 0.12 * buckle;
        t[C.Y] = -0.22 * e.size * fall;
      } else {
        t[C.Pitch] = -1.62 * fall;
        t[C.Roll] = side * 0.42 * fall;
        t[C.Y] = -0.28 * e.size * fall + 0.04 * e.size * buckle;
      }
      t[C.KneeL] = 1.05 * buckle * (1 - fall * 0.35);
      t[C.KneeR] = 0.85 * buckle * (1 - fall * 0.35);
      t[C.LegL] = 0.25 * fall;
      t[C.LegR] = -0.18 * fall;
      t[C.ArmL] = 1.15 * fall;
      t[C.ArmR] = 0.95 * fall;
      t[C.SpreadL] = 0.85 * fall;
      t[C.SpreadR] = 0.7 * fall;
      t[C.ForeL] = 0.35 * fall;
      t[C.ForeR] = 0.28 * fall;
      t[C.Head] = 0.55 * fall;
      t[C.SpinePitch] = 0.4 * fall;
      return;
    }

    const breath = Math.sin(time * TAU * p.breath * (e.kind === 'monster' ? 1 : 1.0));
    const monster = e.kind === 'monster';
    t[C.Y] = breath * (monster ? .035 : .018) * e.size;
    t[C.SY] = breath * (monster ? .022 : .009);
    t[C.SX] = -breath * (monster ? .012 : .004);
    t[C.SZ] = -breath * (monster ? .012 : .004);
    t[C.SpinePitch] = (monster ? .16 : .02) + breath * .015;
    t[C.ArmL] = .08 + breath * .035;
    t[C.ArmR] = .12 - breath * .035;
    t[C.SpreadL] = monster ? .20 : .10;
    t[C.SpreadR] = monster ? .20 : .10;
    t[C.ForeL] = .18;
    t[C.ForeR] = .25;
    t[C.WeaponZ] = Math.sin(time * 1.7) * .07;
    t[C.WeaponX] = Math.sin(time * 1.3 + .8) * .05;
    t[C.Head] = Math.sin(time * .9) * .025;

    if (move > 0) {
      const g = e.gait;
      const u = e.phase;
      const run = e.runBlend * (1 - e.crouch);
      const crouch = e.crouch;
      const amount = Math.min(move, 1.4) * (1 - crouch * .25);
      const amp = (1 + .35 * run) * amount;
      legCurve(u, LEG_OUT_L);
      legCurve(u + .5, LEG_OUT_R);
      const stride = Math.sin(u * TAU); // + when left leg forward
      t[C.LegL] = LEG_OUT_L.thigh * 1.25 * amp * (crouch > 0 ? .8 : 1);
      t[C.LegR] = LEG_OUT_R.thigh * 1.25 * amp * (crouch > 0 ? .8 : 1);
      t[C.KneeL] = -LEG_OUT_L.knee * g.kneeLift * amp * (1 + .35 * run);
      t[C.KneeR] = -LEG_OUT_R.knee * g.kneeLift * amp * (1 + .35 * run);

      // Opposite arm swing: elbow bent on the forward swing, relaxed on the backswing.
      const armAmp = .62 * g.armSwing * amp * (1 + .3 * run);
      const armL = -LEG_OUT_L.thigh * armAmp * 1.6;
      const armR = -LEG_OUT_R.thigh * armAmp * 1.6;
      t[C.ArmL] = t[C.ArmL]! + armL;
      t[C.ArmR] = t[C.ArmR]! + armR;
      t[C.ForeL] = t[C.ForeL]! + (.25 + .45 * Math.max(0, armL) + .15 * run) * amount;
      t[C.ForeR] = t[C.ForeR]! + (.25 + .45 * Math.max(0, armR) + .15 * run) * amount;

      // Pelvis: drop at weight acceptance, rise at passing; lateral sway toward the stance leg; yaw.
      const bob = pelvisBob(u);
      t[C.X] = stride * .035 * g.sway * e.size * amount;
      t[C.Yaw] = stride * .07 * g.twist * amount;
      t[C.Roll] = t[C.Roll]! - bank + stride * .03 * g.sway * amount;
      t[C.SpineYaw] = -stride * .11 * g.twist * amount;
      t[C.SpineRoll] = -stride * .035 * g.sway * amount;
      t[C.Head] = t[C.Head]! - stride * .02 * amount;
      t[C.Pitch] = t[C.Pitch]! + p.lean * g.lean * amount * (1 + .55 * run);

      const style = g.style;
      if (style === 'forest_golem') {
        const stomp = Math.pow(Math.max(0, -bob), 3);
        t[C.Y] = t[C.Y]! + (bob * .05 - stomp * .06) * e.size * amount * g.bounce;
        t[C.SY] = t[C.SY]! - stomp * .07 * amount;
        t[C.SX] = t[C.SX]! + stomp * .045 * amount;
        t[C.SZ] = t[C.SZ]! + stomp * .045 * amount;
        t[C.Roll] = t[C.Roll]! + stride * .12 * amount;
        t[C.SpineRoll] = -stride * .10 * amount;
      } else if (style === 'forest_shaman' || (g.hover >= 1 && style === 'mage')) {
        // Hover / ritual bob: smooth vertical wave, banking into velocity, minimal foot-plant bob.
        t[C.Y] = Math.sin(time * 2.3) * .06 * e.size + bob * .012 * e.size * amount;
        t[C.Pitch] = t[C.Pitch]! + .08 * amount;
        t[C.Roll] = t[C.Roll]! + Math.sin(time * 1.6) * .04 + stride * .04 * amount;
        t[C.LegL] = t[C.LegL]! * .35;
        t[C.LegR] = t[C.LegR]! * .35;
        t[C.KneeL] = t[C.KneeL]! * .4;
        t[C.KneeR] = t[C.KneeR]! * .4;
      } else if (style === 'forest_stalker') {
        t[C.Y] = t[C.Y]! + bob * .035 * e.size * amount;
        t[C.SpinePitch] = t[C.SpinePitch]! + .22 * amount;
        t[C.Pitch] = t[C.Pitch]! + .10 * amount;
        t[C.Roll] = t[C.Roll]! + stride * .07 * amount;
      } else if (style === 'lane_minion' || style === 'lane_elite') {
        t[C.Y] = t[C.Y]! + bob * .04 * e.size * amount * g.bounce;
        t[C.Roll] = t[C.Roll]! + stride * .05 * g.sway * amount;
        t[C.SpineYaw] = -stride * .14 * amount;
      } else if (monster) {
        const foot = Math.pow(Math.max(0, -bob), 3);
        t[C.Y] = t[C.Y]! + (bob * .04 - foot * .04) * e.size * amount;
        t[C.Roll] = t[C.Roll]! + stride * .10 * amount;
      } else {
        t[C.Y] = t[C.Y]! + bob * p.bounce * .55 * e.size * amount * g.bounce * (1 - crouch * .6);
        if (style === 'marksman') {
          // Stabilized upper body / aiming arms over an athletic stride.
          t[C.SpineYaw] = t[C.SpineYaw]! * .4;
          t[C.ArmL] = t[C.ArmL]! - armL * .55;
          t[C.ArmR] = t[C.ArmR]! - armR * .55;
        } else if (style === 'assassin') {
          t[C.SpinePitch] = t[C.SpinePitch]! + .10 * amount;
        } else if (style === 'tank') {
          t[C.Roll] = t[C.Roll]! + stride * .035 * amount;
          t[C.SpineRoll] = t[C.SpineRoll]! + stride * .04 * amount;
        }
      }
      // Run: deeper forward lean already scaled; crouch walk keeps pelvis low (crouch overlay handles height).
      if (crouch > 0) {
        t[C.KneeL] = t[C.KneeL]! - .2 * crouch;
        t[C.KneeR] = t[C.KneeR]! - .2 * crouch;
      }
    } else {
      // Idle weight shift.
      t[C.X] = Math.sin(time * .7 + (e.seed % 7)) * .012 * e.size;
    }

    if (e.state === 'stunned') {
      t[C.Roll] = Math.sin(time * 10) * .16;
      t[C.Pitch] = Math.sin(time * 7.3) * .10 - .06;
      t[C.Yaw] = Math.sin(time * 5.1) * .18;
      t[C.Head] = Math.sin(time * 8) * .22;
      t[C.SpreadL] = .38;
      t[C.SpreadR] = .38;
      t[C.ArmL] = .15;
      t[C.ArmR] = -.1;
      t[C.Y] = -.06 * e.size;
      return;
    }

    if (e.state === 'dash') {
      const env = Math.sin(Math.PI * clamp(u, 0, 1));
      const hold = Math.min(1, env * 1.8);
      t[C.Pitch] = .48 * e.dashZ * hold;
      t[C.Roll] = -e.dashX * .38 * hold;
      t[C.Y] = -.16 * e.size * hold;
      t[C.SZ] = .20 * hold;
      t[C.SX] = -.10 * hold;
      t[C.SY] = -.10 * hold;
      t[C.ArmL] = -.85 * hold;
      t[C.ArmR] = -.85 * hold;
      t[C.SpreadL] = .32 * hold;
      t[C.SpreadR] = .32 * hold;
      t[C.LegL] = .65 * hold;
      t[C.LegR] = -.65 * hold;
      return;
    }

    if (e.state === 'attack') {
      this.attackPose(e, u);
    } else if (e.state === 'cast_q' || e.state === 'cast_w' || e.state === 'cast_e' || e.state === 'cast_r') {
      const index = e.state === 'cast_q' ? 0 : e.state === 'cast_w' ? 1 : e.state === 'cast_e' ? 2 : 3;
      this.castPose(e, p.casts[index] ?? 'projectile', u);
    }
  }

  private attackPose(e: Entity, u: number): void {
    const t = e.target;
    const p = e.profile;
    const w = clamp(p.windup, .05, .7);
    const strikeEnd = Math.min(.88, w + .12);
    let wind = 0, strike = 0, follow = 0;
    if (u < w) {
      wind = smooth(u / w);
      if (e.kind === 'monster' && u > w * .72) wind = 1;
    } else if (u < strikeEnd) {
      const s = (u - w) / (strikeEnd - w);
      const snap = 1 - (1 - s) * (1 - s) * (1 - s);
      wind = 1 - snap;
      strike = snap;
    } else {
      const r = (u - strikeEnd) / (1 - strikeEnd);
      strike = 1 - smooth(r);
      follow = Math.sin(Math.PI * r) * (1 - r);
    }
    const side = e.combo % 2 === 0 ? 1 : -1;
    const power = p.power;
    const active = Math.min(1, wind + strike);

    if (e.kind === 'monster') {
      if (p.attack === 'slash') {
        t[C.SpineYaw] = side * (-.85 * wind + 1.0 * strike + .25 * follow);
        t[C.Yaw] = side * (-.25 * wind + .35 * strike);
        t[C.Pitch] = -.18 * wind + .38 * strike;
        t[C.ArmR] = 1.8 * wind + .65 * strike;
        t[C.ArmL] = 1.5 * wind + .55 * strike;
        t[C.SpreadR] = 1.25 * wind + .25 * strike;
        t[C.SpreadL] = 1.1 * wind + .25 * strike;
      } else {
        t[C.Pitch] = -.30 * wind + .62 * strike;
        t[C.Y] = t[C.Y]! + (.16 * wind - .20 * strike) * e.size;
        t[C.ArmL] = 2.85 * wind + .35 * strike;
        t[C.ArmR] = 2.85 * wind + .35 * strike;
        t[C.SpreadL] = .45 * wind + .15 * strike;
        t[C.SpreadR] = .45 * wind + .15 * strike;
        t[C.ForeL] = .5 * wind;
        t[C.ForeR] = .5 * wind;
        t[C.WeaponX] = -1.2 * wind + 1.0 * strike;
      }
      const impact = u >= strikeEnd ? Math.exp(-(u - strikeEnd) * 12) * (1 - smooth((u - .8) / .2)) : 0;
      t[C.SY] = .08 * wind - .20 * impact;
      t[C.SX] = -.04 * wind + .13 * impact;
      t[C.SZ] = -.04 * wind + .13 * impact;
      t[C.Z] = (-.08 * wind + .22 * strike) * e.size;
      return;
    }

    switch (p.attack) {
      case 'cleave':
      case 'slash':
      case 'dual':
      case 'flail':
      case 'whip': {
        const arc = p.attack === 'cleave' ? 1.15 : p.attack === 'flail' ? 1.35 : p.attack === 'whip' ? .85 : .9;
        const swing = side * (-arc * wind + arc * strike + side * 0 + .3 * follow);
        t[C.Yaw] = swing * .38 * power;
        t[C.SpineYaw] = swing * .65 * power;
        t[C.Pitch] = t[C.Pitch]! - .12 * wind + .25 * strike;
        t[C.Z] = (-.06 * wind + .20 * strike) * e.size * power;
        t[C.ArmR] = 1.15 * wind + 1.25 * strike;
        t[C.ArmYawR] = swing;
        t[C.SpreadR] = .65 * active;
        t[C.WeaponY] = swing * 1.1;
        t[C.WeaponX] = -.65 * wind + .85 * strike + .3 * follow;
        t[C.WeaponZ] = side * .35 * active;
        if (p.attack === 'dual' || p.id === 'kaelen' || p.id === 'garrick') {
          t[C.ArmL] = side < 0 ? 1.3 * active : .65 * active;
          t[C.ArmYawL] = -swing * .8;
          t[C.SpreadL] = .55 * active;
        } else {
          t[C.ArmL] = .35 * active;
          t[C.SpreadL] = .4 * active;
        }
        if (p.attack === 'flail') {
          t[C.WeaponZ] = (wind * -1.4 + strike * 2.2);
          t[C.Roll] = side * .12 * active;
        }
        if (p.attack === 'whip') {
          t[C.ArmR] = 2.1 * wind + 1.35 * strike;
          t[C.WeaponX] = -1.1 * wind + 1.3 * strike;
        }
        if (p.id === 'vespera') t[C.Yaw] = t[C.Yaw]! + side * .35 * follow;
        break;
      }
      case 'hammer':
        t[C.Pitch] = -.25 * wind + .48 * strike;
        t[C.Y] = t[C.Y]! + (.08 * wind - .13 * strike) * e.size;
        t[C.ArmR] = 2.75 * wind + .55 * strike;
        t[C.ArmL] = p.id === 'bramwell' ? .65 * active : 2.4 * wind + .5 * strike;
        t[C.SpreadL] = p.id === 'bramwell' ? .15 : .35 * active;
        t[C.WeaponX] = -1.25 * wind + 1.25 * strike;
        t[C.SpinePitch] = t[C.SpinePitch]! - .15 * wind + .3 * strike;
        t[C.SY] = t[C.SY]! - .08 * strike;
        t[C.Z] = .12 * strike * e.size;
        break;
      case 'thrust':
        t[C.Z] = (-.12 * wind + .38 * strike) * e.size;
        t[C.Pitch] = -.10 * wind + .30 * strike;
        t[C.SpineYaw] = -.45 * wind + .30 * strike;
        t[C.ArmR] = -.35 * wind + 1.55 * strike;
        t[C.ArmL] = .65 * active;
        t[C.ForeR] = 1.0 * wind;
        t[C.WeaponX] = -1.25 * active;
        t[C.SZ] = t[C.SZ]! + .10 * strike;
        break;
      case 'bow':
        t[C.Yaw] = -.48 * active;
        t[C.SpineYaw] = -.20 * wind + .08 * strike;
        t[C.ArmL] = 1.55 * active;
        t[C.ArmR] = 1.35 * wind + .65 * strike;
        t[C.SpreadR] = .25 * wind + .65 * strike;
        t[C.ForeR] = 1.25 * wind + .15 * strike;
        t[C.Z] = -.10 * strike * e.size;
        t[C.Pitch] = t[C.Pitch]! - .10 * strike;
        t[C.WeaponZ] = .12 * strike;
        break;
      case 'gun':
        t[C.ArmR] = 1.5 * active;
        t[C.ArmL] = p.id === 'vexel' ? (side < 0 ? 1.5 * active : .8 * active) : 1.35 * active;
        t[C.ForeR] = .05;
        t[C.ForeL] = .1;
        t[C.Z] = -.18 * strike * e.size * power;
        t[C.Pitch] = t[C.Pitch]! - .16 * strike * power;
        t[C.WeaponX] = -.48 * strike * power;
        t[C.SpineYaw] = side * .10 * strike;
        t[C.Roll] = side * .045 * strike;
        break;
      case 'staff':
      case 'throw':
        if (p.attack === 'throw') {
          t[C.SpineYaw] = side * (-.8 * wind + .85 * strike);
          t[C.Yaw] = side * (-.2 * wind + .3 * strike);
          t[C.ArmR] = -.65 * wind + 1.65 * strike;
          t[C.SpreadR] = .8 * wind + .2 * strike;
          t[C.WeaponY] = wind * 1.5 + strike * 3.0;
          t[C.Pitch] = t[C.Pitch]! + .18 * strike;
        } else {
          t[C.ArmL] = 1.1 * wind + 1.5 * strike;
          t[C.ArmR] = 1.3 * wind + 1.55 * strike;
          t[C.SpreadL] = .65 * wind + .2 * strike;
          t[C.SpreadR] = .65 * wind + .2 * strike;
          t[C.Y] = t[C.Y]! + .10 * wind * e.size;
          t[C.Pitch] = t[C.Pitch]! - .08 * wind - .12 * strike;
          t[C.WeaponX] = -.4 * wind + .25 * strike;
          t[C.WeaponZ] = Math.sin(u * TAU) * .25 * active;
          t[C.SX] = t[C.SX]! + .06 * strike;
          t[C.SZ] = t[C.SZ]! + .06 * strike;
        }
        break;
    }
  }

  private castPose(e: Entity, cast: CastStyle, u: number): void {
    const t = e.target;
    const p = e.profile;
    const env = u < .2 ? smooth(u / .2) : u > .72 ? 1 - smooth((u - .72) / .28) : 1;
    const power = .85 + .15 * p.power;
    switch (cast) {
      case 'raise':
        t[C.ArmL] = 2.35 * env;
        t[C.ArmR] = 2.35 * env;
        t[C.SpreadL] = .65 * env;
        t[C.SpreadR] = .65 * env;
        t[C.Y] = t[C.Y]! + (.16 + Math.sin(u * TAU * 2) * .025) * e.size * env;
        t[C.Pitch] = -.12 * env;
        t[C.Head] = -.2 * env;
        t[C.WeaponZ] = Math.sin(u * TAU * 2) * .3 * env;
        break;
      case 'slam': {
        const wind = u < .38 ? smooth(u / .38) : 1 - smooth((u - .38) / .14);
        const slam = u < .38 ? 0 : u < .52 ? smooth((u - .38) / .14) : 1 - smooth((u - .52) / .48);
        t[C.ArmL] = 2.8 * wind + .45 * slam;
        t[C.ArmR] = 2.8 * wind + .45 * slam;
        t[C.Pitch] = (-.25 * wind + .58 * slam) * power;
        t[C.Y] = t[C.Y]! + (.22 * wind - .20 * slam) * e.size;
        t[C.WeaponX] = -1.1 * wind + 1.3 * slam;
        t[C.SY] = t[C.SY]! - .13 * slam;
        t[C.SX] = t[C.SX]! + .09 * slam;
        t[C.SZ] = t[C.SZ]! + .09 * slam;
        break;
      }
      case 'projectile': {
        const wind = u < .25 ? smooth(u / .25) : 1 - smooth((u - .25) / .17);
        const push = u < .25 ? 0 : u < .42 ? smooth((u - .25) / .17) : 1 - smooth((u - .42) / .58);
        t[C.ArmR] = -.4 * wind + 1.65 * push;
        t[C.ArmL] = .5 * wind + 1.25 * push;
        t[C.SpineYaw] = -.55 * wind + .35 * push;
        t[C.Pitch] = -.10 * wind + .24 * push;
        t[C.Z] = (-.08 * wind + .24 * push) * e.size;
        t[C.WeaponX] = -1.0 * (wind + push);
        break;
      }
      case 'ultimate': {
        const surge = u < .3 ? 0 : Math.sin(Math.PI * clamp((u - .3) / .7, 0, 1));
        const charge = u < .3 ? smooth(u / .3) : 1 - smooth((u - .3) / .15);
        t[C.Y] = t[C.Y]! + (-.16 * charge + .42 * surge) * e.size;
        t[C.ArmL] = .3 * charge + 1.5 * surge;
        t[C.ArmR] = .3 * charge + 1.5 * surge;
        t[C.SpreadL] = .1 + 1.45 * surge;
        t[C.SpreadR] = .1 + 1.45 * surge;
        t[C.Pitch] = .25 * charge - .22 * surge;
        t[C.Yaw] = p.deathSide * .35 * Math.sin(Math.PI * u) * env;
        t[C.SY] = t[C.SY]! - .10 * charge + .12 * surge;
        t[C.SX] = t[C.SX]! + .12 * surge;
        t[C.SZ] = t[C.SZ]! + .12 * surge;
        t[C.WeaponY] = surge * 1.4;
        break;
      }
    }
  }

  private restoreNode(e: Entity, n: NodeState): void {
    if (!n.applied) return;
    const o = n.obj;
    if (o === e.root) {
      // Preserve gameplay changes made directly to a single-mesh root.
      if (!o.position.equals(n.outPosition)) {
        this.v.copy(n.outPosition).sub(n.basePosition);
        o.position.sub(this.v);
      } else o.position.copy(n.basePosition);
      if (!o.quaternion.equals(n.outQuaternion)) {
        this.q.copy(n.baseQuaternion).invert().multiply(n.outQuaternion);
        o.quaternion.multiply(this.q.invert());
      } else o.quaternion.copy(n.baseQuaternion);
      if (o.scale.equals(n.outScale)) o.scale.copy(n.baseScale);
      else {
        o.scale.set(
          o.scale.x / (Math.abs(n.outScale.x) > 1e-8 ? n.outScale.x : 1) * n.baseScale.x,
          o.scale.y / (Math.abs(n.outScale.y) > 1e-8 ? n.outScale.y : 1) * n.baseScale.y,
          o.scale.z / (Math.abs(n.outScale.z) > 1e-8 ? n.outScale.z : 1) * n.baseScale.z,
        );
      }
    } else {
      o.position.copy(n.basePosition);
      o.quaternion.copy(n.baseQuaternion);
      o.scale.copy(n.baseScale);
    }
    n.applied = false;
  }

  private restoreLayers(e: Entity): void {
    for (let i = 0; i < e.nodes.length; i++) {
      const n = e.nodes[i]!;
      if (n.applied) this.restoreNode(e, n);
    }
  }

  private capture(n: NodeState): void {
    if (n.applied) return;
    n.basePosition.copy(n.obj.position);
    n.baseQuaternion.copy(n.obj.quaternion);
    n.baseScale.copy(n.obj.scale);
    n.applied = true;
  }

  /** Apply a rotation expressed in model space to a bone's arbitrary rest axes. */
  private rotatePart(n: NodeState, x: number, y: number, z: number): void {
    if (Math.abs(x) + Math.abs(y) + Math.abs(z) < 1e-7) return;
    this.euler.set(x, y, z, 'YXZ');
    this.q.setFromEuler(this.euler);
    this.q2.copy(n.restInverse).multiply(this.q).multiply(n.rest);
    n.obj.quaternion.multiply(this.q2);
  }

  private applyPose(e: Entity, dt: number): void {
    const p = e.pose;
    const f = e.forward;
    const cw = e.clipWeight;
    const sig = moveSignature(e.profile.id, e.gaitStyle);
    const clipLoco = !!(e.loco && cw > 0.01 && e.state !== 'death');
    // The walk clip owns the legs and most of the arms. A small additive keeps each body readable
    // without fighting the clip (that fight is what reads as stiffness).
    const limb = clipLoco ? 0 : 1 - cw * .78;
    const armLimb = clipLoco ? sig.arm * 0.35 : limb;
    const deathClip = e.state === 'death' && e.clips.death !== null;
    const body = deathClip ? 1 - cw : (clipLoco ? 0.08 : 1);

    let pitch = p[C.Pitch]! * body + e.hitPitch;
    let yaw = p[C.Yaw]! * body;
    let roll = p[C.Roll]! * body + e.hitRoll;
    if (e.loco && cw > 0.01 && e.state !== 'death') {
      const mv = e.moveBlend;
      // The authored clip already leans. Keep a little of the signature and let
      // acceleration own the rest, so a cruise is not locked in a forward rake.
      pitch += sig.lean * mv * 0.35 + e.balancePitch * 0.28;
      roll += Math.sin(e.phase * TAU) * sig.sway * mv * 0.55 + e.balanceRoll * 0.32;
      if (sig.hover > 0) pitch += 0.04 * mv;
    } else if (e.state !== 'death') {
      pitch += e.balancePitch * 0.4;
      roll += e.balanceRoll * 0.4;
    }
    if (e.state === 'death' && !deathClip) {
      pitch = p[C.Pitch]!;
      roll = p[C.Roll]!;
    }

    this.euler.set(pitch * f, yaw * f, roll, 'YXZ');
    this.bodyQ.setFromEuler(this.euler);
    this.bodyPosition.set(p[C.X]! * body, p[C.Y]! * body, p[C.Z]! * f * body);
    if (clipLoco) {
      const mv = Math.min(1.2, e.moveBlend);
      this.bodyPosition.y += (Math.sin(e.phase * TAU * 2) * sig.bob * 0.45 + Math.sin(e.clock * 2.2) * sig.hover) * e.size * mv;
    }
    // Recoil opposite the character's forward direction.
    this.bodyPosition.z -= e.hitX * .10 * e.size * f;
    this.bodyScale.set(
      clamp(1 + p[C.SX]! * body, .2, 2),
      clamp(1 + p[C.SY]! * body, .2, 2),
      clamp(1 + p[C.SZ]! * body, .2, 2),
    );

    const signedSpeed = e.vx * Math.sin(e.yaw) + e.vz * Math.cos(e.yaw);
    for (let i = 0; i < e.wheels.length; i++) {
      const w = e.wheels[i]!;
      // Convert world distance into the wheel's local radius units.
      const scale = Math.abs(e.root.scale.x) || 1;
      w.angle = (w.angle + signedSpeed * dt / (w.radius * scale)) % TAU;
    }

    for (let i = 0; i < e.nodes.length; i++) {
      const n = e.nodes[i]!;
      if (n.part === 'none' && !n.visual) continue;
      if (n.part === 'wheel' && !n.visual) {
        // Wheel rotation is applied below only for top-level wheels.
        continue;
      }
      this.capture(n);
      if (e.kind !== 'truck') {
        switch (n.part) {
          case 'hips': {
            // Pelvis yaws with the stride. Weight shifts opposite the bank so a turn has a stance.
            const hipK = e.loco && cw > 0.01 ? .35 : 1;
            this.rotatePart(
              n,
              e.balancePitch * 0.15 * f,
              p[C.Yaw]! * f * .6 * hipK,
              p[C.Roll]! * .45 * hipK - e.balanceRoll * 0.25,
            );
            const shift = p[C.X]! * hipK - e.balanceRoll * 0.05 * e.size;
            if (Math.abs(shift) > 1e-5) {
              this.v.set(shift, 0, 0).applyQuaternion(n.restInverse);
              n.obj.position.add(this.v);
            }
            break;
          }
          case 'spine':
          case 'chest': {
            const k = n.part === 'chest' ? .4 : .6;
            const bal = n.part === 'chest' ? 0.32 : 0.5;
            this.rotatePart(
              n,
              p[C.SpinePitch]! * f * k * armLimb + e.balancePitch * bal * f,
              p[C.SpineYaw]! * f * k * armLimb,
              p[C.SpineRoll]! * k * armLimb + e.balanceRoll * 0.4,
            );
            break;
          }
          case 'head':
            // Vestibular righting: the gaze counters the bank and the brake.
            this.rotatePart(n, p[C.Head]! * f * armLimb - e.balancePitch * 0.45 * f, 0, -e.balanceRoll * 0.8);
            break;
          case 'armL':
            this.rotatePart(n, -p[C.ArmL]! * f * armLimb, p[C.ArmYawL]! * f * armLimb, p[C.SpreadL]! * f * armLimb);
            break;
          case 'armR':
            this.rotatePart(n, -p[C.ArmR]! * f * armLimb, p[C.ArmYawR]! * f * armLimb, -p[C.SpreadR]! * f * armLimb);
            break;
          case 'forearmL':
            this.rotatePart(n, -p[C.ForeL]! * f * armLimb, 0, 0);
            break;
          case 'forearmR':
            this.rotatePart(n, -p[C.ForeR]! * f * armLimb, 0, 0);
            break;
          case 'weapon':
          case 'weaponL': {
            const mirror = n.part === 'weaponL' ? -1 : 1;
            const k = .35 + .65 * limb;
            this.rotatePart(n, (p[C.WeaponX]! + e.weaponLag) * f * k, p[C.WeaponY]! * f * k * mirror, p[C.WeaponZ]! * k * mirror);
            break;
          }
          case 'thighL':
            this.rotatePart(n, -p[C.LegL]! * f * limb, 0, 0);
            break;
          case 'thighR':
            this.rotatePart(n, -p[C.LegR]! * f * limb, 0, 0);
            break;
          case 'shinL':
            this.rotatePart(n, -p[C.KneeL]! * f * limb, 0, 0);
            break;
          case 'shinR':
            this.rotatePart(n, -p[C.KneeR]! * f * limb, 0, 0);
            break;
          default:
            break;
        }
      }
    }

    for (let i = 0; i < e.wheels.length; i++) {
      const w = e.wheels[i]!;
      this.capture(w.node);
      this.q.setFromAxisAngle(w.axis, w.angle);
      w.node.obj.quaternion.multiply(this.q);
    }

    for (let i = 0; i < e.visualNodes.length; i++) {
      const n = e.visualNodes[i]!;
      this.capture(n);
      const o = n.obj;
      if (o === e.root) {
        this.v.copy(this.bodyPosition).multiply(n.baseScale).applyQuaternion(n.baseQuaternion);
        o.position.add(this.v);
        o.quaternion.multiply(this.bodyQ);
        o.scale.multiply(this.bodyScale);
      } else {
        o.position.multiply(this.bodyScale).applyQuaternion(this.bodyQ).add(this.bodyPosition);
        o.quaternion.premultiply(this.bodyQ);
        o.scale.multiply(this.bodyScale);
      }
    }

    for (let i = 0; i < e.nodes.length; i++) {
      const n = e.nodes[i]!;
      if (!n.applied) continue;
      const o = n.obj;
      if (!Number.isFinite(o.position.x + o.position.y + o.position.z +
          o.quaternion.x + o.quaternion.y + o.quaternion.z + o.quaternion.w +
          o.scale.x + o.scale.y + o.scale.z)) {
        o.position.copy(n.basePosition);
        o.quaternion.copy(n.baseQuaternion);
        o.scale.copy(n.baseScale);
      }
      n.outPosition.copy(o.position);
      n.outQuaternion.copy(o.quaternion);
      n.outScale.copy(o.scale);
    }
  }

  private random(e: Entity): number {
    e.seed = (Math.imul(e.seed, 1664525) + 1013904223) >>> 0;
    return e.seed / 4294967296;
  }

  private updateExplosion(e: Entity, dt: number): void {
    e.explosionTime += dt;
    const duration = Math.max(.3, finite(e.options.explosionDuration ?? 2.6, 2.6));
    const time = e.explosionTime;
    const fade = 1 - smooth((time - duration * .5) / (duration * .5));

    for (let i = 0; i < e.debris.length; i++) {
      const d = e.debris[i]!;
      if (time < duration) {
        d.velocity.y -= 15.5 * dt;
        d.position.addScaledVector(d.velocity, dt);
        const floor = e.ground + d.radius;
        if (d.position.y < floor) {
          d.position.y = floor;
          if (d.velocity.y < 0) d.velocity.y = Math.abs(d.velocity.y) > 1.1 ? -d.velocity.y * .32 : 0;
          const friction = Math.exp(-7 * dt);
          d.velocity.x *= friction;
          d.velocity.z *= friction;
          d.spin *= Math.exp(-6 * dt);
        }
        this.q.setFromAxisAngle(d.axis, d.spin * dt);
        d.quaternion.premultiply(this.q).normalize();

        const o = d.node.obj;
        const parent = o.parent;
        if (parent) {
          parent.updateWorldMatrix(true, false);
          this.m.copy(parent.matrixWorld).invert();
          o.position.copy(d.position).applyMatrix4(this.m);
          parent.getWorldQuaternion(this.q2).invert();
          o.quaternion.copy(this.q2).multiply(d.quaternion);
        } else {
          o.position.copy(d.position);
          o.quaternion.copy(d.quaternion);
        }
        const shrink = .35 + .65 * fade;
        o.scale.copy(d.scale).multiplyScalar(Math.max(.001, shrink));
        if (fade <= 0) o.visible = false;
      }
    }
    this.applyMaterials(e, fade);
  }

  private ensureMaterials(e: Entity): void {
    if (e.materialsReady) return;
    e.materialsReady = true;
    const copies = new Map<THREE.Material, THREE.Material>();
    const copy = (original: THREE.Material): THREE.Material => {
      const existing = copies.get(original);
      if (existing) return existing;
      const material = original.clone() as FlashMaterial;
      copies.set(original, material);
      e.materials.push({
        original, material,
        opacity: material.opacity,
        transparent: material.transparent,
        depthWrite: material.depthWrite,
        color: material.color ? material.color.clone() : null,
        emissive: material.emissive ? material.emissive.clone() : null,
      });
      return material;
    };
    for (const entry of e.meshes) {
      entry.mesh.material = Array.isArray(entry.original)
        ? entry.original.map(copy)
        : copy(entry.original);
    }
  }

  private applyMaterials(e: Entity, fade: number): void {
    for (let i = 0; i < e.materials.length; i++) {
      const m = e.materials[i]!;
      const mat = m.material;
      if (m.emissive && mat.emissive) {
        mat.emissive.copy(m.emissive);
        mat.emissive.r += e.flash * .8;
        mat.emissive.g += e.flash * .65;
        mat.emissive.b += e.flash * .55;
      } else if (m.color && mat.color) {
        mat.color.copy(m.color);
        mat.color.r += (1 - mat.color.r) * e.flash * .65;
        mat.color.g += (1 - mat.color.g) * e.flash * .65;
        mat.color.b += (1 - mat.color.b) * e.flash * .65;
      }
      const transparent = fade < 1 ? true : m.transparent;
      if (mat.transparent !== transparent) {
        mat.transparent = transparent;
        mat.needsUpdate = true;
      }
      mat.opacity = m.opacity * fade;
      mat.depthWrite = fade < 1 ? false : m.depthWrite;
    }
  }

  private releaseMaterials(e: Entity): void {
    if (!e.materialsReady) return;
    for (const entry of e.meshes) entry.mesh.material = entry.original;
    for (const m of e.materials) m.material.dispose();
    e.materials.length = 0;
    e.materialsReady = false;
  }

  private restoreOriginal(e: Entity): void {
    for (let i = 0; i < e.nodes.length; i++) {
      const n = e.nodes[i]!;
      const o = n.obj;
      if (o !== e.root) {
        o.position.copy(n.originalPosition);
        o.quaternion.copy(n.originalQuaternion);
        o.scale.copy(n.originalScale);
      } else if (e.exploded) {
        // A single-mesh entity has no separate gameplay root; retain its current location.
        o.quaternion.copy(n.originalQuaternion);
        o.scale.copy(n.originalScale);
      }
      o.visible = n.originalVisible;
      n.applied = false;
    }
  }

  private resetEntity(e: Entity): void {
    if (!e.exploded) this.restoreLayers(e);
    if (e.mixer) {
      e.mixer.stopAllAction();
      for (const layer of e.layers) {
        layer.active = false;
        layer.weight = 0;
        layer.from = 0;
      }
    }
    e.currentLayer = null;
    e.fading = false;
    e.clipWeight = 0;
    this.restoreOriginal(e);
    this.releaseMaterials(e);
    e.exploded = false;
    e.explosionTime = 0;
    e.debris.length = 0;
    e.pose.fill(0);
    e.velocity.fill(0);
    e.target.fill(0);
    e.hitPitch = e.hitRoll = e.hitPitchV = e.hitRollV = e.hitX = e.hitXV = 0;
    e.flash = 0;
    e.time = 0;
    e.duration = 0;
    e.phase = 0;
    e.turn = 0;
    e.vx = e.vz = 0;
    e.combo = 0;
    e.impacted = false;
    e.lastPosition.copy(e.root.position);
    e.yaw = rootYaw(e.root, e.forward);
    e.hasExplicitYaw = false;
    this.requestedYaw.delete(e);
    this.autoMoved.delete(e);
    for (const w of e.wheels) w.angle = 0;
  }

  private emit(e: Entity, type: 'footstep' | 'impact' | 'explosion', intensity: number, foot?: 'L' | 'R'): void {
    const local = type === 'footstep' ? e.options.onFootstep : type === 'impact' ? e.options.onImpact : e.options.onExplosion;
    const global = type === 'footstep' ? this.options.onFootstep : type === 'impact' ? this.options.onImpact : this.options.onExplosion;
    if (!local && !global) return;
    const event: AnimationEvent = {
      id: e.id, root: e.root, kind: e.kind, state: e.state,
      position: e.root.getWorldPosition(new THREE.Vector3()),
      intensity, ...(foot ? { foot } : {}),
    };
    local?.(event);
    if (global && global !== local) global(event);
  }

  private notify(e: Entity, previous: AnimationState): void {
    e.options.onStateChange?.(e.id, e.state, previous);
    if (this.options.onStateChange && this.options.onStateChange !== e.options.onStateChange) {
      this.options.onStateChange(e.id, e.state, previous);
    }
  }
}

export default AnimatorSystem;
