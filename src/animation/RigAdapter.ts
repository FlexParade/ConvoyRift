import * as THREE from 'three';

/** Canonical game space: meters, +Y up, +Z forward. Character left is +X. */
export type RigCategory = 'champion' | 'monster' | 'truck' | 'vehicle' | 'minion' | 'prop';
export type MonsterSubtype = 'wolf' | 'raptor' | 'golem' | 'spider' | 'crab' | 'dragon' | 'boss';
export type WheelName = 'wheelFL' | 'wheelFR' | 'wheelRL' | 'wheelRR';
export type RigAxis = '+x' | '-x' | '+y' | '-y' | '+z' | '-z';
export type RigBoneName =
  | 'root' | 'hips' | 'spine' | 'chest' | 'neck' | 'head'
  | 'leftShoulder' | 'rightShoulder' | 'leftArm' | 'rightArm'
  | 'leftForeArm' | 'rightForeArm' | 'leftHand' | 'rightHand'
  | 'leftUpLeg' | 'rightUpLeg' | 'leftLeg' | 'rightLeg'
  | 'leftFoot' | 'rightFoot' | 'chassis' | WheelName;

export type RigBones = Record<RigBoneName, THREE.Object3D | null>;

export interface RigScalePreset {
  readonly targetHeight?: number;
  readonly targetLength?: number;
}

export const MOBA_SCALE_PRESETS: Readonly<Record<RigCategory, RigScalePreset>> = {
  champion: { targetHeight: 1.9 },
  monster: { targetHeight: 1.6 },
  truck: { targetLength: 4.2 },
  vehicle: { targetLength: 3.6 },
  minion: { targetHeight: 1.2 },
  prop: { targetHeight: 1.0 },
};

export const MONSTER_SCALE_PRESETS: Readonly<Record<MonsterSubtype, RigScalePreset>> = {
  wolf: { targetHeight: 1.1 },
  raptor: { targetHeight: 1.3 },
  spider: { targetHeight: 1.0 },
  crab: { targetHeight: 0.9 },
  golem: { targetHeight: 2.8 },
  dragon: { targetHeight: 3.6 },
  boss: { targetHeight: 4.2 },
};

export interface RigAdapterOptions {
  category?: RigCategory;
  /** Used to look up modelOverrides and infer a monster subtype. */
  modelId?: string;
  subtype?: MonsterSubtype | string;
  targetHeight?: number;
  /** Overrides targetHeight; measures the forward/backward extent. */
  targetLength?: number;
  modelOverrides?: Readonly<Record<string, Omit<RigAdapterOptions, 'modelOverrides'>>>;
  /** Source up axis. Defaults to +Y. */
  upAxis?: RigAxis;
  /** Source forward axis after up-axis correction. Defaults to +Z. */
  sourceForward?: '+x' | '-x' | '+z' | '-z';
  /** Desired forward axis. Defaults to +Z, matching MOBA gameplay and AnimatorSystem. */
  forwardAxis?: '+z' | '-z';
  /** Additional yaw in radians, applied after axis correction. */
  yaw?: number;
  boneOverrides?: Partial<Record<RigBoneName, string>>;
  animations?: readonly THREE.AnimationClip[];
  clips?: readonly THREE.AnimationClip[];
  castShadow?: boolean;
  receiveShadow?: boolean;
  /** Clone materials for independent per-instance hit flashes. Default false. */
  cloneMaterials?: boolean;
  overheadOffset?: number;
}

export interface RigAnchors {
  root: THREE.Object3D;
  hips: THREE.Object3D;
  chest: THREE.Object3D;
  head: THREE.Object3D;
  leftHand: THREE.Object3D;
  rightHand: THREE.Object3D;
  weaponR: THREE.Object3D;
  weaponL: THREE.Object3D;
  leftFoot: THREE.Object3D;
  rightFoot: THREE.Object3D;
  overhead: THREE.Object3D;
  vfxOrigin: THREE.Object3D;
  chassis?: THREE.Object3D;
  wheels?: Record<WheelName, THREE.Object3D>;
}

export interface RigPivots {
  bodyPivot: THREE.Group;
  upperBodyPivot: THREE.Group;
  weaponPivotR: THREE.Group;
  weaponPivotL: THREE.Group;
  wheelPivots: THREE.Group;
  wheels: Record<WheelName, THREE.Group>;
}

export interface AdaptedRig {
  /** Gameplay root: move, rotate and scale this object. */
  root: THREE.Group;
  /** Contains the normalization transform and the original model. */
  modelRoot: THREE.Group;
  source: THREE.Object3D;
  category: RigCategory;
  isRigged: boolean;
  isStatic: boolean;
  scale: number;
  /** Bounds in the gameplay root's local space at adaptation time. */
  bounds: THREE.Box3;
  originalBounds: THREE.Box3;
  bones: RigBones;
  skeletons: THREE.Skeleton[];
  meshes: THREE.Mesh[];
  materials: THREE.Material[];
  anchors: RigAnchors;
  pivots: RigPivots;
  bodyPivot: THREE.Group;
  upperBodyPivot: THREE.Group;
  weaponPivotR: THREE.Group;
  weaponPivotL: THREE.Group;
  wheelPivots: THREE.Group;
  animations: THREE.AnimationClip[];
  clips: THREE.AnimationClip[];
  mixer: THREE.AnimationMixer | null;
  /** Returns a cached mixer, or null when there are no embedded clips. */
  createMixer(): THREE.AnimationMixer | null;
  /** Restores procedural pivots to their initial transforms. */
  resetPivots(): void;
}

export const RIG_ANCHOR_NAMES = {
  root: 'anchor_root',
  hips: 'anchor_hips',
  chest: 'anchor_chest',
  head: 'anchor_head',
  leftHand: 'anchor_left_hand',
  rightHand: 'anchor_right_hand',
  weaponR: 'anchor_weapon_r',
  weaponL: 'anchor_weapon_l',
  leftFoot: 'anchor_left_foot',
  rightFoot: 'anchor_right_foot',
  overhead: 'anchor_overhead',
  vfxOrigin: 'anchor_vfx_origin',
  chassis: 'anchor_chassis',
  wheelFL: 'anchor_wheel_fl',
  wheelFR: 'anchor_wheel_fr',
  wheelRL: 'anchor_wheel_rl',
  wheelRR: 'anchor_wheel_rr',
} as const;

const WHEELS: readonly WheelName[] = ['wheelFL', 'wheelFR', 'wheelRL', 'wheelRR'];

function tokensOf(name: string): string[] {
  const parts = name.split(':');
  let s = parts[parts.length - 1] ?? name;
  s = s.replace(/^mixamorig\d*/i, '');
  s = s.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2');
  return s.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
}

function canonicalName(name: string): string {
  const tokens = tokensOf(name);
  while (tokens.length > 1 && /^(mixamo|mixamorig\d*|def|deform|org|j|jnt|joint|bone|bip\d*|biped|armature|rig)$/.test(tokens[0] ?? '')) {
    tokens.shift();
  }
  let side = '';
  const rest: string[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i]!;
    if (!side && (t === 'l' || t === 'left' || t === 'r' || t === 'right') && tokens.length > 1) {
      side = t === 'l' || t === 'left' ? 'left' : 'right';
    } else {
      rest.push(t);
    }
  }
  let joined = rest.join('');
  if (!side) {
    const m = /^(left|right)(.+)$/.exec(joined);
    if (m) {
      side = m[1]!;
      joined = m[2]!;
    }
  }
  return side + joined;
}

function isGenerated(obj: THREE.Object3D): boolean {
  return obj.userData?.mobaGenerated === true;
}

function collect(root: THREE.Object3D, skeletons: Iterable<THREE.Skeleton> = []): THREE.Object3D[] {
  const result = new Set<THREE.Object3D>();
  root.traverse((obj) => {
    if (!isGenerated(obj)) result.add(obj);
  });
  for (const skeleton of skeletons) {
    for (const bone of skeleton.bones) result.add(bone);
  }
  return [...result];
}

function findIn(candidates: readonly THREE.Object3D[], aliases: readonly string[]): THREE.Object3D | null {
  for (const alias of aliases) {
    const exact = candidates.find((o) => o.name === alias && (o as THREE.Bone).isBone);
    if (exact) return exact;
  }
  for (const bonesOnly of [true, false]) {
    for (const alias of aliases) {
      const wanted = canonicalName(alias);
      const found = candidates.find((o) => {
        if (!o.name || isGenerated(o)) return false;
        if (bonesOnly && !(o as THREE.Bone).isBone && !o.userData?.mobaJoint) return false;
        return canonicalName(o.name) === wanted;
      });
      if (found) return found;
    }
  }
  return null;
}

/** Finds a bone by alias priority, preferring actual bones over named nodes. */
export function findBoneByAliases(root: THREE.Object3D, aliases: readonly string[]): THREE.Object3D | null {
  const skeletons: THREE.Skeleton[] = [];
  root.traverse((obj) => {
    const skinned = obj as THREE.SkinnedMesh;
    if (skinned.isSkinnedMesh && skinned.skeleton) skeletons.push(skinned.skeleton);
  });
  const candidates = collect(root, skeletons);
  const joints = new Set<THREE.Object3D>(skeletons.flatMap((s) => s.bones));
  const bones = candidates.filter((o) => (o as THREE.Bone).isBone || joints.has(o));
  return findIn(bones, aliases) ?? findIn(candidates, aliases);
}

function sideAliases(side: 'left' | 'right', names: readonly string[]): string[] {
  return names.map((n) => side + n);
}

function buildAliases(): Record<RigBoneName, string[]> {
  const aliases: Record<RigBoneName, string[]> = {
    root: ['root', 'rootbone', 'rootjoint', 'master', 'armature', 'skeleton'],
    hips: ['hips', 'hip', 'pelvis', 'cog', 'pelvisbone'],
    spine: ['spine', 'spine1', 'spine01', 'spine001', 'abdomen', 'spine2'],
    chest: ['chest', 'upperchest', 'spine3', 'spine03', 'spine003', 'spine2', 'spine02', 'spine002', 'torso', 'upperbody', 'spine1', 'spine01', 'spine'],
    neck: ['neck', 'neck1', 'neck01', 'neck001'],
    head: ['head', 'head1', 'skull'],
    leftShoulder: [], rightShoulder: [], leftArm: [], rightArm: [],
    leftForeArm: [], rightForeArm: [], leftHand: [], rightHand: [],
    leftUpLeg: [], rightUpLeg: [], leftLeg: [], rightLeg: [],
    leftFoot: [], rightFoot: [],
    chassis: ['chassis', 'vehiclebody', 'truckbody', 'body', 'frame', 'cab', 'hull'],
    wheelFL: ['wheelFL', 'wheelLF', 'frontLeftWheel', 'leftFrontWheel', 'wheelFrontLeft', 'tireFL', 'tyreFL'],
    wheelFR: ['wheelFR', 'wheelRF', 'frontRightWheel', 'rightFrontWheel', 'wheelFrontRight', 'tireFR', 'tyreFR'],
    wheelRL: ['wheelRL', 'wheelLR', 'rearLeftWheel', 'leftRearWheel', 'backLeftWheel', 'wheelRearLeft', 'wheelBackLeft', 'tireRL', 'tyreRL'],
    wheelRR: ['wheelRR', 'rearRightWheel', 'rightRearWheel', 'backRightWheel', 'wheelRearRight', 'wheelBackRight', 'tireRR', 'tyreRR'],
  };
  for (const side of ['left', 'right'] as const) {
    aliases[`${side}Shoulder`] = sideAliases(side, ['shoulder', 'clavicle', 'collar']);
    aliases[`${side}Arm`] = sideAliases(side, ['arm', 'upperarm', 'armupper', 'frontupperleg']);
    aliases[`${side}ForeArm`] = sideAliases(side, ['forearm', 'lowerarm', 'armlower', 'elbow']);
    aliases[`${side}Hand`] = sideAliases(side, ['hand', 'wrist', 'palm', 'frontpaw']);
    aliases[`${side}UpLeg`] = sideAliases(side, ['upleg', 'upperleg', 'thigh', 'legupper', 'hip']);
    aliases[`${side}Leg`] = sideAliases(side, ['leg', 'lowerleg', 'calf', 'shin', 'knee', 'leglower']);
    aliases[`${side}Foot`] = sideAliases(side, ['foot', 'ankle', 'paw', 'hoof']);
  }
  return aliases;
}

export const RIG_BONE_ALIASES: Readonly<Record<RigBoneName, readonly string[]>> = buildAliases();

function wheelFromName(name: string): WheelName | null {
  const tokens = tokensOf(name);
  const joined = tokens.join('');
  if (!/(wheel|tire|tyre)/.test(joined)) return null;
  const rest = joined.replace(/wheels?|tires?|tyres?/g, '');
  const map: Record<string, WheelName> = {
    fl: 'wheelFL', lf: 'wheelFL', frontleft: 'wheelFL', leftfront: 'wheelFL',
    fr: 'wheelFR', rf: 'wheelFR', frontright: 'wheelFR', rightfront: 'wheelFR',
    rl: 'wheelRL', lr: 'wheelRL', rearleft: 'wheelRL', leftrear: 'wheelRL',
    backleft: 'wheelRL', leftback: 'wheelRL', bl: 'wheelRL', lb: 'wheelRL',
    rr: 'wheelRR', rearright: 'wheelRR', rightrear: 'wheelRR',
    backright: 'wheelRR', rightback: 'wheelRR', br: 'wheelRR', rb: 'wheelRR',
  };
  return map[rest] ?? null;
}

/** Exact current-pose bounds in world space, including skinning and morph targets. */
export function computeMeshBounds(root: THREE.Object3D): THREE.Box3 {
  root.updateMatrixWorld(true);
  const box = new THREE.Box3();
  const v = new THREE.Vector3();
  const instance = new THREE.Matrix4();
  const world = new THREE.Matrix4();
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    const position = mesh.geometry.getAttribute('position');
    if (!position || position.count === 0) return;
    const instanced = obj as THREE.InstancedMesh;
    const count = instanced.isInstancedMesh ? instanced.count : 1;
    for (let j = 0; j < count; j++) {
      if (instanced.isInstancedMesh) {
        instanced.getMatrixAt(j, instance);
        world.multiplyMatrices(mesh.matrixWorld, instance);
      } else {
        world.copy(mesh.matrixWorld);
      }
      for (let i = 0; i < position.count; i++) {
        if (typeof mesh.getVertexPosition === 'function') mesh.getVertexPosition(i, v);
        else v.fromBufferAttribute(position, i);
        v.applyMatrix4(world);
        if (Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z)) box.expandByPoint(v);
      }
    }
  });
  return box;
}

function axisVector(axis: RigAxis): THREE.Vector3 {
  const sign = axis[0] === '-' ? -1 : 1;
  const a = axis[1];
  return new THREE.Vector3(a === 'x' ? sign : 0, a === 'y' ? sign : 0, a === 'z' ? sign : 0);
}

function correctionQuaternion(options: RigAdapterOptions): THREE.Quaternion {
  const up = options.upAxis ?? '+y';
  const q = new THREE.Quaternion();
  if (up === '-y') q.setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI);
  else if (up !== '+y') q.setFromUnitVectors(axisVector(up), new THREE.Vector3(0, 1, 0));
  const source = options.sourceForward ?? '+z';
  const sourceYaw: Record<string, number> = {
    '+z': 0, '-z': Math.PI, '+x': -Math.PI / 2, '-x': Math.PI / 2,
  };
  const yaw = (sourceYaw[source] ?? 0) + (options.yaw ?? 0) + (options.forwardAxis === '-z' ? Math.PI : 0);
  if (!Number.isFinite(yaw)) throw new Error('RigAdapter: yaw must be finite.');
  return new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw).multiply(q);
}

function inferSubtype(name: string): MonsterSubtype | undefined {
  const n = name.toLowerCase();
  if (/dragon|drake|wyvern/.test(n)) return 'dragon';
  if (/boss|baron|behemoth/.test(n)) return 'boss';
  if (/golem|giant|treant|ogre/.test(n)) return 'golem';
  if (/wolf|wolves|hound/.test(n)) return 'wolf';
  if (/raptor|razorbeak|bird/.test(n)) return 'raptor';
  if (/spider/.test(n)) return 'spider';
  if (/crab|scuttle/.test(n)) return 'crab';
  return undefined;
}

const adapted = new WeakMap<THREE.Object3D, AdaptedRig>();

function group(name: string): THREE.Group {
  const g = new THREE.Group();
  g.name = name;
  g.userData.mobaGenerated = true;
  return g;
}

export function normalizeAndAdaptRig(input: THREE.Object3D, options: RigAdapterOptions = {}): AdaptedRig {
  const existing = adapted.get(input);
  if (existing) return existing;

  const modelId = options.modelId ?? input.name;
  const override = options.modelOverrides?.[modelId];
  const opts: RigAdapterOptions = { ...options, ...override };
  if (override) {
    opts.boneOverrides = { ...options.boneOverrides, ...override.boneOverrides };
  }
  // Preprocessed GLBs and procedural fallbacks may already face the game's forward axis.
  let bakedForward: '+z' | '-z' | undefined;
  let bakedCategory: RigCategory | undefined;
  let bakedSubtype: string | undefined;
  input.traverse((o) => {
    const meta = o.userData?.mobaNormalization as { forwardAxis?: '+z' | '-z'; category?: RigCategory; subtype?: string } | undefined;
    if (meta && !bakedForward) {
      bakedForward = meta.forwardAxis;
      bakedCategory = meta.category;
      bakedSubtype = meta.subtype;
    }
  });
  if (bakedForward && opts.sourceForward === undefined && opts.upAxis === undefined) {
    opts.sourceForward = bakedForward;
  } else if (!bakedForward && opts.sourceForward === undefined && input.name.startsWith('fallback.')) {
    opts.sourceForward = '-z';
  }
  const category = opts.category ?? (bakedCategory && Object.prototype.hasOwnProperty.call(MOBA_SCALE_PRESETS, bakedCategory) ? bakedCategory : 'champion');
  const vehicle = category === 'truck' || category === 'vehicle';

  // Remove empty sockets previously baked by scripts/rig-moba-models.mjs; recreate them here.
  const baked: THREE.Object3D[] = [];
  input.traverse((o) => {
    if (o !== input && isGenerated(o) && o.children.length === 0 && !(o as THREE.Mesh).isMesh) baked.push(o);
  });
  for (const o of baked) o.removeFromParent();

  const root = new THREE.Group();
  root.name = modelId ? `${modelId}_rig` : 'AdaptedRig';
  const modelRoot = new THREE.Group();
  modelRoot.name = 'modelRoot';
  modelRoot.quaternion.copy(correctionQuaternion(opts));
  modelRoot.add(input);

  const oriented = computeMeshBounds(modelRoot);
  if (oriented.isEmpty()) throw new Error(`RigAdapter: model "${modelId || input.name}" contains no mesh vertices.`);
  const originalBounds = oriented.clone();

  const subtypeName = opts.subtype ?? bakedSubtype ?? (category === 'monster' ? inferSubtype(`${modelId} ${input.name}`) : undefined);
  const subtypePreset = category === 'monster' && subtypeName && Object.prototype.hasOwnProperty.call(MONSTER_SCALE_PRESETS, subtypeName)
    ? MONSTER_SCALE_PRESETS[subtypeName as MonsterSubtype]
    : undefined;
  let preset: RigScalePreset = subtypePreset ?? MOBA_SCALE_PRESETS[category];
  if (opts.targetLength !== undefined) preset = { targetLength: opts.targetLength };
  else if (opts.targetHeight !== undefined) preset = { targetHeight: opts.targetHeight };

  const size = oriented.getSize(new THREE.Vector3());
  const useLength = preset.targetLength !== undefined;
  const target = useLength ? preset.targetLength! : preset.targetHeight!;
  if (!Number.isFinite(target) || target <= 0) throw new Error('RigAdapter: target size must be a positive finite number.');
  let extent = useLength ? size.z : size.y;
  if (extent <= 1e-8) extent = Math.max(size.x, size.y, size.z);
  if (extent <= 1e-8) throw new Error('RigAdapter: model has zero size.');
  const scale = target / extent;
  const center = oriented.getCenter(new THREE.Vector3());
  modelRoot.scale.setScalar(scale);
  modelRoot.position.set(-center.x * scale, -oriented.min.y * scale, -center.z * scale);

  const bounds = new THREE.Box3(
    new THREE.Vector3((oriented.min.x - center.x) * scale, 0, (oriented.min.z - center.z) * scale),
    new THREE.Vector3((oriented.max.x - center.x) * scale, size.y * scale, (oriented.max.z - center.z) * scale),
  );
  const h = bounds.max.y;
  const w = bounds.max.x - bounds.min.x;
  const d = bounds.max.z - bounds.min.z;
  const facing = opts.forwardAxis === '-z' ? -1 : 1;

  const meshes: THREE.Mesh[] = [];
  const skeletonSet = new Set<THREE.Skeleton>();
  const materialSet = new Set<THREE.Material>();
  const clonedMaterials = new Map<THREE.Material, THREE.Material>();
  let defaultMaterial: THREE.MeshStandardMaterial | undefined;

  input.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    meshes.push(mesh);
    mesh.castShadow = opts.castShadow ?? true;
    mesh.receiveShadow = opts.receiveShadow ?? true;
    const skinned = obj as THREE.SkinnedMesh;
    if (skinned.isSkinnedMesh) {
      skinned.frustumCulled = false;
      if (skinned.skeleton) skeletonSet.add(skinned.skeleton);
    }
    const prepare = (material: THREE.Material | undefined): THREE.Material => {
      let m = material;
      if (!m) {
        defaultMaterial ??= new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.75, metalness: 0 });
        m = defaultMaterial;
      }
      if (opts.cloneMaterials) {
        let clone = clonedMaterials.get(m);
        if (!clone) {
          clone = m.clone();
          clonedMaterials.set(m, clone);
        }
        m = clone;
      }
      materialSet.add(m);
      return m;
    };
    mesh.material = Array.isArray(mesh.material) ? mesh.material.map(prepare) : prepare(mesh.material);
  });

  const skeletons = [...skeletonSet];
  const candidates = collect(input, skeletons);
  const jointSet = new Set<THREE.Object3D>(skeletons.flatMap((s) => s.bones));
  const actualBones = candidates.filter((o) => (o as THREE.Bone).isBone || jointSet.has(o));
  const isRigged = actualBones.length > 0;
  const bones = {} as RigBones;

  for (const key of Object.keys(RIG_BONE_ALIASES) as RigBoneName[]) {
    const custom = opts.boneOverrides?.[key];
    if (custom) {
      bones[key] = candidates.find((o) => o.name === custom) ?? findIn(candidates, [custom]);
      continue;
    }
    if ((key === 'chassis' || (WHEELS as readonly string[]).includes(key)) && !vehicle) {
      bones[key] = null;
      continue;
    }
    const aliases = RIG_BONE_ALIASES[key];
    bones[key] = findIn(actualBones, aliases);
    if (!bones[key] && (key === 'chassis' || (WHEELS as readonly string[]).includes(key))) {
      bones[key] = findIn(candidates, aliases);
    }
  }
  if (vehicle) {
    for (const wheel of WHEELS) {
      if (bones[wheel] || opts.boneOverrides?.[wheel]) continue;
      bones[wheel] = actualBones.find((o) => wheelFromName(o.name) === wheel)
        ?? candidates.find((o) => wheelFromName(o.name) === wheel)
        ?? null;
    }
  }

  const animations = [...(opts.animations ?? opts.clips ?? (input as THREE.Object3D & { animations?: THREE.AnimationClip[] }).animations ?? [])];

  const localPosition = (obj: THREE.Object3D): THREE.Vector3 => {
    root.updateMatrixWorld(true);
    return root.worldToLocal(obj.getWorldPosition(new THREE.Vector3()));
  };

  // Initially attach directly to establish normalized coordinates.
  root.add(modelRoot);
  root.updateMatrixWorld(true);

  const point = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x * facing, y, z * facing);
  const estimated = {
    hips: point(0, h * 0.52, 0),
    chest: point(0, h * 0.72, 0),
    head: point(0, h * 0.88, 0),
    leftHand: point(w * 0.32, h * 0.50, d * 0.05),
    rightHand: point(-w * 0.32, h * 0.50, d * 0.05),
    leftFoot: point(w * 0.14, h * 0.04, 0),
    rightFoot: point(-w * 0.14, h * 0.04, 0),
  };
  if (vehicle) {
    estimated.hips.set(0, h * 0.35, 0);
    estimated.chest.set(0, h * 0.55, 0);
    estimated.head.copy(point(0, h * 0.75, d * 0.28));
    estimated.leftHand.copy(point(w * 0.4, h * 0.55, d * 0.2));
    estimated.rightHand.copy(point(-w * 0.4, h * 0.55, d * 0.2));
    estimated.leftFoot.copy(point(w * 0.4, 0, 0));
    estimated.rightFoot.copy(point(-w * 0.4, 0, 0));
  } else if (category === 'monster' && (subtypeName === 'wolf' || subtypeName === 'dragon' || subtypeName === 'spider' || subtypeName === 'crab')) {
    estimated.head.copy(point(0, h * 0.72, d * 0.35));
    estimated.chest.copy(point(0, h * 0.58, d * 0.12));
    estimated.hips.copy(point(0, h * 0.50, -d * 0.12));
  }

  const at = (key: RigBoneName, fallback: THREE.Vector3): THREE.Vector3 => {
    const bone = bones[key];
    return bone ? localPosition(bone) : fallback.clone();
  };

  const hipsPos = at('hips', bones.root && !vehicle ? localPosition(bones.root) : estimated.hips);
  // A generic root bone is often on the ground; use the anatomical estimate in that case.
  if (!bones.hips) hipsPos.copy(estimated.hips);
  const chestPos = at('chest', bones.spine ? localPosition(bones.spine) : estimated.chest);
  const headPos = at('head', estimated.head);
  const leftHandPos = at('leftHand', estimated.leftHand);
  const rightHandPos = at('rightHand', estimated.rightHand);
  const leftFootPos = at('leftFoot', estimated.leftFoot);
  const rightFootPos = at('rightFoot', estimated.rightFoot);
  const chassisPos = at('chassis', point(0, h * 0.4, 0));

  const wheelPositions = {} as Record<WheelName, THREE.Vector3>;
  const radius = Math.min(h * 0.22, d * 0.12);
  for (const wheel of WHEELS) {
    const left = wheel === 'wheelFL' || wheel === 'wheelRL';
    const front = wheel === 'wheelFL' || wheel === 'wheelFR';
    const fallback = point((left ? 1 : -1) * w * 0.43, radius, (front ? 1 : -1) * d * 0.32);
    const bone = bones[wheel];
    if (bone && (bone as THREE.Mesh).isMesh) {
      const wb = computeMeshBounds(bone);
      wheelPositions[wheel] = wb.isEmpty() ? localPosition(bone) : root.worldToLocal(wb.getCenter(new THREE.Vector3()));
    } else {
      wheelPositions[wheel] = at(wheel, fallback);
    }
  }

  const facingQuaternion = new THREE.Quaternion().setFromAxisAngle(
    new THREE.Vector3(0, 1, 0), facing < 0 ? Math.PI : 0,
  );

  /** Places an object using normalized-root coordinates and unit scale. */
  const place = <T extends THREE.Object3D>(obj: T, parent: THREE.Object3D, position: THREE.Vector3): T => {
    parent.add(obj);
    root.updateMatrixWorld(true);
    const desired = new THREE.Matrix4().compose(position, facingQuaternion, new THREE.Vector3(1, 1, 1));
    desired.premultiply(root.matrixWorld);
    const determinant = parent.matrixWorld.determinant();
    if (Math.abs(determinant) > 1e-12) {
      const local = parent.matrixWorld.clone().invert().multiply(desired);
      local.decompose(obj.position, obj.quaternion, obj.scale);
    } else {
      obj.position.copy(parent.worldToLocal(root.localToWorld(position.clone())));
    }
    obj.updateMatrixWorld(true);
    return obj;
  };

  const bodyPivot = place(group('bodyPivot'), root, new THREE.Vector3());
  const upperBodyPivot = place(group('upperBodyPivot'), bodyPivot, hipsPos);
  upperBodyPivot.add(modelRoot);
  root.updateMatrixWorld(true);
  // Re-express the normalization matrix relative to the new parent.
  {
    const desired = new THREE.Matrix4().compose(
      new THREE.Vector3(-center.x * scale, -oriented.min.y * scale, -center.z * scale),
      correctionQuaternion(opts),
      new THREE.Vector3(scale, scale, scale),
    );
    const local = upperBodyPivot.matrixWorld.clone().invert().multiply(root.matrixWorld).multiply(desired);
    local.decompose(modelRoot.position, modelRoot.quaternion, modelRoot.scale);
    modelRoot.updateMatrixWorld(true);
  }

  const anchor = (name: keyof typeof RIG_ANCHOR_NAMES, parent: THREE.Object3D, position: THREE.Vector3): THREE.Object3D => {
    const obj = new THREE.Object3D();
    obj.name = RIG_ANCHOR_NAMES[name];
    obj.userData.mobaGenerated = true;
    obj.userData.mobaAnchor = name;
    return place(obj, parent, position);
  };

  const parentFor = (key: RigBoneName, fallback: THREE.Object3D): THREE.Object3D => bones[key] ?? fallback;
  const hipsParent = bones.hips ?? bones.root ?? upperBodyPivot;
  const chestParent = bones.chest ?? bones.spine ?? (bones.hips ? bones.hips : upperBodyPivot);
  const headParent = bones.head ?? bones.neck ?? chestParent;

  const weaponPivotR = place(group('weaponPivotR'), parentFor('rightHand', chestParent), rightHandPos);
  const weaponPivotL = place(group('weaponPivotL'), parentFor('leftHand', chestParent), leftHandPos);

  const anchors: RigAnchors = {
    root: anchor('root', root, new THREE.Vector3()),
    hips: anchor('hips', hipsParent, hipsPos),
    chest: anchor('chest', chestParent, chestPos),
    head: anchor('head', headParent, headPos),
    leftHand: anchor('leftHand', parentFor('leftHand', weaponPivotL), leftHandPos),
    rightHand: anchor('rightHand', parentFor('rightHand', weaponPivotR), rightHandPos),
    weaponR: anchor('weaponR', weaponPivotR, rightHandPos),
    weaponL: anchor('weaponL', weaponPivotL, leftHandPos),
    leftFoot: anchor('leftFoot', parentFor('leftFoot', bodyPivot), leftFootPos),
    rightFoot: anchor('rightFoot', parentFor('rightFoot', bodyPivot), rightFootPos),
    overhead: anchor('overhead', root, new THREE.Vector3(0, h + (opts.overheadOffset ?? 0.3), 0)),
    vfxOrigin: anchor('vfxOrigin', vehicle ? parentFor('chassis', bodyPivot) : chestParent,
      vehicle ? chassisPos : (bones.chest || bones.spine ? chestPos : point(0, h * 0.55, 0))),
  };

  const wheelPivots = place(group('suspensionGroup'), bodyPivot, new THREE.Vector3());
  const individualWheels = {} as Record<WheelName, THREE.Group>;
  for (const wheel of WHEELS) {
    const bone = vehicle ? bones[wheel] : null;
    const isBone = !!bone && ((bone as THREE.Bone).isBone || jointSet.has(bone));
    individualWheels[wheel] = place(group(`${wheel}Pivot`), isBone && bone ? bone : wheelPivots, wheelPositions[wheel]);
  }

  const isAncestor = (ancestor: THREE.Object3D, obj: THREE.Object3D): boolean => {
    for (let p: THREE.Object3D | null = obj; p; p = p.parent) if (p === ancestor) return true;
    return false;
  };

  // Separate, unanimated wheel meshes can physically roll around their centers.
  if (vehicle && !isRigged && animations.length === 0) {
    const moved: THREE.Object3D[] = [];
    for (const wheel of WHEELS) {
      const part = bones[wheel];
      if (!part || part === input || moved.some((m) => isAncestor(m, part) || isAncestor(part, m))) continue;
      const pivot = individualWheels[wheel];
      if (isAncestor(part, pivot)) continue;
      root.updateMatrixWorld(true);
      pivot.attach(part);
      moved.push(part);
    }
  }

  // Separate static weapon meshes can swing independently.
  if (!isRigged && !vehicle && animations.length === 0) {
    const moved: THREE.Object3D[] = [];
    for (const obj of candidates) {
      if (obj === input || !obj.parent) continue;
      const n = canonicalName(obj.name);
      const right = /^(weaponright|rightweapon|swordright|rightsword|weaponr|rweapon)$/.test(n);
      const left = /^(weaponleft|leftweapon|swordleft|leftsword|shieldleft|leftshield|weaponl|lweapon)$/.test(n);
      if (!left && !right) continue;
      if (moved.some((m) => isAncestor(m, obj))) continue;
      const pivot = right ? weaponPivotR : weaponPivotL;
      if (isAncestor(obj, pivot)) continue;
      root.updateMatrixWorld(true);
      pivot.attach(obj);
      moved.push(obj);
    }
  }

  if (vehicle) {
    const wheelAnchors = {} as Record<WheelName, THREE.Object3D>;
    for (const wheel of WHEELS) wheelAnchors[wheel] = anchor(wheel, individualWheels[wheel], wheelPositions[wheel]);
    anchors.chassis = anchor('chassis', parentFor('chassis', bodyPivot), chassisPos);
    anchors.wheels = wheelAnchors;
  }

  const pivots: RigPivots = { bodyPivot, upperBodyPivot, weaponPivotR, weaponPivotL, wheelPivots, wheels: individualWheels };
  const allPivots = [bodyPivot, upperBodyPivot, weaponPivotR, weaponPivotL, wheelPivots, ...Object.values(individualWheels)];
  const rest = allPivots.map((p) => ({
    p, position: p.position.clone(), quaternion: p.quaternion.clone(), scale: p.scale.clone(),
  }));

  const rig: AdaptedRig = {
    root, modelRoot, source: input, category, isRigged, isStatic: !isRigged,
    scale, bounds, originalBounds, bones, skeletons, meshes, materials: [...materialSet],
    anchors, pivots, bodyPivot, upperBodyPivot, weaponPivotR, weaponPivotL, wheelPivots,
    animations, clips: animations, mixer: null,
    createMixer(): THREE.AnimationMixer | null {
      if (animations.length === 0) return null;
      rig.mixer ??= new THREE.AnimationMixer(input);
      return rig.mixer;
    },
    resetPivots(): void {
      for (const r of rest) {
        r.p.position.copy(r.position);
        r.p.quaternion.copy(r.quaternion);
        r.p.scale.copy(r.scale);
      }
      root.updateMatrixWorld(true);
    },
  };
  root.updateMatrixWorld(true);
  root.animations = animations;
  root.userData.forwardAxis = opts.forwardAxis ?? '+z';
  adapted.set(input, rig);
  adapted.set(root, rig);
  return rig;
}

/** Alias of normalizeAndAdaptRig. */
export const adaptModelRig = normalizeAndAdaptRig;

/** Convenience entry point for a GLTFLoader result. */
export function adaptGLTF(
  gltf: { scene: THREE.Object3D; animations: readonly THREE.AnimationClip[] },
  options: RigAdapterOptions = {},
): AdaptedRig {
  return normalizeAndAdaptRig(gltf.scene, { ...options, animations: options.animations ?? options.clips ?? gltf.animations });
}

export function createRigMixer(rig: AdaptedRig): THREE.AnimationMixer | null {
  return rig.createMixer();
}
