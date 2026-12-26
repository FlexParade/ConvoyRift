import * as THREE from 'three';

export type EntityId = string | number;
export type EntityKind = 'champion' | 'monster' | 'truck';
export type AnimationState =
  | 'idle' | 'move' | 'attack'
  | 'cast_q' | 'cast_w' | 'cast_e' | 'cast_r'
  | 'dash' | 'stunned' | 'death';
export type AbilitySlot = 'Q' | 'W' | 'E' | 'R';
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
};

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

interface Layer {
  action: THREE.AnimationAction;
  clip: THREE.AnimationClip;
  weight: number;
  from: number;
  active: boolean;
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
  return (STATES as readonly string[]).includes(s) ? s as AnimationState : 'idle';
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
          const layer: Layer = { action: mixer.clipAction(c), clip: c, weight: 0, from: 0, active: false };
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
            const layer: Layer = { action: mixer.clipAction(c), clip: c, weight: 0, from: 0, active: false };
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
    };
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

  setState(id: EntityId, state: AnimationState, opts: SetStateOptions = {}): boolean {
    const e = this.entities.get(id);
    if (!e) return false;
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
      const next: AnimationState = Math.hypot(e.vx, e.vz) > .05 ? 'move' : 'idle';
      if (next !== e.state) this.changeState(e, next, {});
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
      duration = e.kind === 'monster' ? 1.05 : .8;
      impact = .65;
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

    const fade = opts.crossfade ?? (next === 'attack' || next === 'dash' ? .08 : next === 'death' ? .18 : .12);
    this.playClip(e, next, true, clamp(finite(fade, .12), .08, .18));
    this.notify(e, previous);
  }

  /** Pick the skeletal clip for a state, honouring walk/run speed and stealth crouch. */
  private resolveClip(e: Entity, state: AnimationState): THREE.AnimationClip | null {
    const L = e.loco;
    if (!L) return e.clips[state];
    const speed = Math.hypot(e.vx, e.vz);
    const moving = speed > .05;
    const crouched = e.crouchTarget > 0.5 || e.crouch > 0.5;
    const ref = Math.max(.1, finite(e.options.referenceSpeed ?? 2.8, 2.8));
    const running = e.sprinting || speed > ref * 1.35;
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
    if (want && want !== e.activeClip) this.playClip(e, e.state, true, .16);
  }

  /** Mark opening-sprint / haste so locomotion uses the Run clip. */
  setSprinting(id: EntityId, sprinting: boolean): void {
    const e = this.entities.get(id);
    if (e) e.sprinting = sprinting;
  }

  /** Debug/QA: names of clips bound to this entity and the currently active clip. */
  getClipInfo(id: EntityId): { mode: string; active: string | null; clips: string[]; crouch: number } | null {
    const e = this.entities.get(id);
    if (!e) return null;
    const clips = [...e.clipLayers.keys()].map(c => c.name);
    return { mode: e.mixer ? 'skeletal' : e.skinned ? 'rigged' : 'procedural', active: e.activeClip?.name ?? null, clips, crouch: e.crouch };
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
      action.reset();
      const loop = state === 'idle' || state === 'move' || state === 'stunned';
      action.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, loop ? Infinity : 1);
      action.clampWhenFinished = !loop;
      action.enabled = true;
      action.paused = false;
      let timeScale = 1;
      if (!loop && e.duration > 0) timeScale = next.clip.duration / e.duration * e.speedMultiplier;
      action.setEffectiveTimeScale(timeScale);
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
      // Cubic blend with a small exponential correction, normalized to exact endpoints.
      const cubic = t * t * (3 - 2 * t);
      const exp = (1 - Math.exp(-3 * t)) / (1 - Math.exp(-3));
      const alpha = t >= 1 ? 1 : .8 * cubic + .2 * exp;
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
    if (e.currentLayer && e.state === 'move') {
      const speed = Math.hypot(e.vx, e.vz);
      const ref = Math.max(.1, finite(e.options.referenceSpeed ?? (e.kind === 'monster' ? 3 : e.loco ? 2.8 : 5), e.loco ? 2.8 : 5));
      e.currentLayer.action.setEffectiveTimeScale(
        (speed > .05 ? clamp(speed / ref, .5, 1.8) : 1) * e.speedMultiplier,
      );
    }
    e.mixer.update(dt);
  }

  private updateEntity(e: Entity, dt: number): void {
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
    const turnRate = clamp(yawDelta / dt, -12, 12);
    e.turn += (turnRate - e.turn) * (1 - Math.exp(-12 * dt));

    if (!e.hasVelocity) {
      let dx = root.position.x - e.lastPosition.x;
      let dz = root.position.z - e.lastPosition.z;
      // Ignore teleports when deriving animation velocity.
      if (dx * dx + dz * dz > 100) { dx = 0; dz = 0; }
      e.vx = finite(dx / dt);
      e.vz = finite(dz / dt);
      if (!isDead(e) && e.options.autoLocomotion !== false && (e.state === 'idle' || e.state === 'move')) {
        const moving = Math.hypot(e.vx, e.vz) > .05;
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

    if (moveAmount > 0 && e.kind !== 'truck') {
      const previousPhase = e.phase;
      const frequency = e.profile.stride * (.65 + .35 * Math.min(moveAmount, 1.6));
      e.phase += dt * frequency;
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

    this.computePose(e, moveAmount);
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
    const omega = e.state === 'death' ? 13 :
      e.state === 'attack' || e.state === 'dash' ? 38 :
      isAction(e.state) ? 32 : e.kind === 'monster' ? 17 : 22;
    const decay = Math.exp(-omega * dt);
    for (let i = 0; i < C.Count; i++) {
      const current = e.pose[i]!;
      const target = finite(e.target[i]!);
      const x = current - target;
      const vel = e.velocity[i]!;
      const temp = (vel + omega * x) * dt;
      const nv = (vel - omega * temp) * decay;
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
      const fall = smooth((u - .08) / .62);
      if (e.kind === 'monster') {
        t[C.Roll] = p.deathSide * 1.48 * fall;
        t[C.Pitch] = .22 * fall;
        t[C.Y] = .10 * e.size * fall;
        t[C.SX] = -.18 * fall;
      } else {
        t[C.Pitch] = -1.48 * fall;
        t[C.Roll] = p.deathSide * .22 * fall;
        t[C.Y] = .08 * e.size * fall;
        t[C.SZ] = -.16 * fall;
      }
      t[C.ArmL] = .3 * fall;
      t[C.ArmR] = .15 * fall;
      t[C.SpreadL] = 1.0 * fall;
      t[C.SpreadR] = .85 * fall;
      t[C.LegL] = .12 * fall;
      t[C.LegR] = -.08 * fall;
      t[C.Head] = .25 * fall;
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
      const phase = e.phase * TAU;
      const stride = Math.sin(phase);
      const amount = Math.min(move, 1.4);
      t[C.Pitch] = t[C.Pitch]! + p.lean * amount;
      t[C.Roll] = t[C.Roll]! - bank;
      if (monster) {
        const foot = Math.pow(Math.abs(Math.cos(phase)), 6);
        t[C.Y] = t[C.Y]! + (Math.abs(stride) * p.bounce - foot * .055) * e.size * amount;
        t[C.Roll] = t[C.Roll]! + stride * .13 * amount;
        t[C.SpineRoll] = -stride * .10 * amount;
        t[C.SpineYaw] = stride * .16 * amount;
        t[C.SY] = t[C.SY]! - foot * .075 * amount;
        t[C.SX] = t[C.SX]! + foot * .045 * amount;
        t[C.SZ] = t[C.SZ]! + foot * .045 * amount;
      } else {
        t[C.Y] = t[C.Y]! + Math.abs(stride) * p.bounce * e.size * amount;
        t[C.Roll] = t[C.Roll]! + stride * .035 * amount;
        t[C.SpineYaw] = stride * .12 * amount;
      }
      t[C.LegL] = stride * .72 * amount;
      t[C.LegR] = -stride * .72 * amount;
      t[C.KneeL] = -Math.max(0, -stride) * .85 * amount;
      t[C.KneeR] = -Math.max(0, stride) * .85 * amount;
      t[C.ArmL] = t[C.ArmL]! - stride * .65 * amount;
      t[C.ArmR] = t[C.ArmR]! + stride * .65 * amount;
      t[C.ForeL] = t[C.ForeL]! + .45 * amount;
      t[C.ForeR] = t[C.ForeR]! + .45 * amount;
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
    // Authored clips retain their motion; procedural accents sit on top.
    const limb = e.loco && cw > 0.01 ? 0 : 1 - cw * .78;
    const deathClip = e.state === 'death' && e.clips.death !== null;
    const body = deathClip ? 1 - cw : 1;

    let pitch = p[C.Pitch]! * body + e.hitPitch;
    let yaw = p[C.Yaw]! * body;
    let roll = p[C.Roll]! * body + e.hitRoll;
    if (e.state === 'death' && !deathClip) {
      pitch = p[C.Pitch]!;
      roll = p[C.Roll]!;
    }

    this.euler.set(pitch * f, yaw * f, roll, 'YXZ');
    this.bodyQ.setFromEuler(this.euler);
    this.bodyPosition.set(p[C.X]! * body, p[C.Y]! * body, p[C.Z]! * f * body);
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
          case 'hips':
            break;
          case 'spine':
          case 'chest': {
            const k = n.part === 'chest' ? .4 : .6;
            this.rotatePart(n, p[C.SpinePitch]! * f * k * limb, p[C.SpineYaw]! * f * k * limb, p[C.SpineRoll]! * k * limb);
            break;
          }
          case 'head':
            this.rotatePart(n, p[C.Head]! * f * limb, 0, 0);
            break;
          case 'armL':
            this.rotatePart(n, -p[C.ArmL]! * f * limb, p[C.ArmYawL]! * f * limb, p[C.SpreadL]! * f * limb);
            break;
          case 'armR':
            this.rotatePart(n, -p[C.ArmR]! * f * limb, p[C.ArmYawR]! * f * limb, -p[C.SpreadR]! * f * limb);
            break;
          case 'forearmL':
            this.rotatePart(n, -p[C.ForeL]! * f * limb, 0, 0);
            break;
          case 'forearmR':
            this.rotatePart(n, -p[C.ForeR]! * f * limb, 0, 0);
            break;
          case 'weapon':
          case 'weaponL': {
            const mirror = n.part === 'weaponL' ? -1 : 1;
            const k = .35 + .65 * limb;
            this.rotatePart(n, p[C.WeaponX]! * f * k, p[C.WeaponY]! * f * k * mirror, p[C.WeaponZ]! * k * mirror);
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
