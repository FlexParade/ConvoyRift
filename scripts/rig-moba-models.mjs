#!/usr/bin/env node
// Dependency-free GLB 2.0 inspection, normalization and socket injection.
// Canonical game coordinates: meters, +Y up, +Z forward; character left is +X.
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PROJECT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const JSON_CHUNK = 0x4e4f534a;
const BIN_CHUNK = 0x004e4942;
const PRESETS = {
  champion: { targetHeight: 1.9 },
  monster: { targetHeight: 1.6 },
  truck: { targetLength: 4.2 },
  vehicle: { targetLength: 3.6 },
  minion: { targetHeight: 1.2 },
  prop: { targetHeight: 1.0 },
};
const MONSTERS = { wolf: 1.1, raptor: 1.3, spider: 1.0, crab: 0.9, golem: 2.8, dragon: 3.6, boss: 4.2 };
const WHEELS = ['wheelFL', 'wheelFR', 'wheelRL', 'wheelRR'];
const ANCHORS = {
  root: 'anchor_root', hips: 'anchor_hips', chest: 'anchor_chest', head: 'anchor_head',
  leftHand: 'anchor_left_hand', rightHand: 'anchor_right_hand',
  weaponR: 'anchor_weapon_r', weaponL: 'anchor_weapon_l',
  leftFoot: 'anchor_left_foot', rightFoot: 'anchor_right_foot',
  overhead: 'anchor_overhead', vfxOrigin: 'anchor_vfx_origin',
  chassis: 'anchor_chassis', wheelFL: 'anchor_wheel_fl', wheelFR: 'anchor_wheel_fr',
  wheelRL: 'anchor_wheel_rl', wheelRR: 'anchor_wheel_rr',
};

const HELP = `Usage: node scripts/rig-moba-models.mjs [options]
  --input <dir|file>     Input directory or GLB (default: assets/models)
  --output <dir>         Write normalized GLBs here, preserving relative paths
  --in-place             Overwrite input GLBs (cannot combine with --output)
  --dry-run              Inspect and calculate without writing GLBs
  --manifest <path>      Write JSON report to this path
  --check                Read-only validation; exit 1 if any GLB is invalid
  --category <name>      champion|monster|truck|vehicle|minion|prop
  --subtype <name>       wolf|raptor|spider|crab|golem|dragon|boss
  --target-height <m>    Override normalized height
  --target-length <m>    Override normalized length (Z extent)
  --yaw <radians>        Additional Y rotation after axis correction
  --up-axis <axis>       Source up axis: +x,-x,+y,-y,+z,-z (default +y)
  --source-forward <a>   Forward axis after up correction: +x,-x,+z,-z
  --forward-axis <a>     Desired forward axis: +z (default) or -z
  --config <path>        JSON: { "defaults": {...}, "models": { "relative.glb": {...} } }
  --help

Without --output or --in-place, no GLBs are written.
Dry-run and check modes write a manifest only when --manifest is supplied.
Otherwise the manifest defaults to <output>/rig-manifest.json (or <input>/rig-manifest.json in place).
`;

export function parseGLB(buffer) {
  const b = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
  if (b.length < 20) throw new Error('File is too small to be a GLB.');
  if (b.readUInt32LE(0) !== 0x46546c67) throw new Error('Invalid GLB magic.');
  if (b.readUInt32LE(4) !== 2) throw new Error('Only GLB version 2 is supported.');
  if (b.readUInt32LE(8) !== b.length) throw new Error('GLB header length does not match file size.');
  const chunks = [];
  let offset = 12;
  while (offset < b.length) {
    if (offset + 8 > b.length) throw new Error('Truncated GLB chunk header.');
    const length = b.readUInt32LE(offset);
    const type = b.readUInt32LE(offset + 4);
    offset += 8;
    if (length % 4 !== 0 || offset + length > b.length) throw new Error('Invalid or truncated GLB chunk.');
    chunks.push({ type, data: b.subarray(offset, offset + length) });
    offset += length;
  }
  if (chunks[0]?.type !== JSON_CHUNK) throw new Error('First GLB chunk must be JSON.');
  if (chunks.filter(c => c.type === JSON_CHUNK).length !== 1) throw new Error('Multiple JSON chunks.');
  const bins = chunks.filter(c => c.type === BIN_CHUNK);
  if (bins.length > 1 || (bins.length && chunks[1]?.type !== BIN_CHUNK)) throw new Error('Invalid BIN chunk placement.');
  const gltf = JSON.parse(chunks[0].data.toString('utf8').trim());
  if (!gltf || typeof gltf !== 'object' || gltf.asset?.version !== '2.0') throw new Error('Invalid glTF 2.0 asset.');
  return { gltf, bin: bins[0]?.data ?? Buffer.alloc(0), extraChunks: chunks.filter(c => c.type !== JSON_CHUNK && c.type !== BIN_CHUNK) };
}

export function writeGLB({ gltf, bin, extraChunks = [] }) {
  const json = Buffer.from(JSON.stringify(gltf), 'utf8');
  const chunks = [{ type: JSON_CHUNK, data: json, pad: 0x20 }];
  if (bin.length) chunks.push({ type: BIN_CHUNK, data: bin, pad: 0 });
  for (const c of extraChunks) chunks.push({ ...c, pad: 0 });
  const total = 12 + chunks.reduce((n, c) => n + 8 + Math.ceil(c.data.length / 4) * 4, 0);
  const out = Buffer.alloc(total);
  out.writeUInt32LE(0x46546c67, 0);
  out.writeUInt32LE(2, 4);
  out.writeUInt32LE(total, 8);
  let offset = 12;
  for (const c of chunks) {
    const len = Math.ceil(c.data.length / 4) * 4;
    out.writeUInt32LE(len, offset);
    out.writeUInt32LE(c.type, offset + 4);
    out.fill(c.pad, offset + 8, offset + 8 + len);
    c.data.copy(out, offset + 8);
    offset += 8 + len;
  }
  return out;
}

const identity = () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
function multiply(a, b) {
  const o = new Array(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++)
    for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return o;
}
function transform(m, v) {
  return [
    m[0] * v[0] + m[4] * v[1] + m[8] * v[2] + m[12],
    m[1] * v[0] + m[5] * v[1] + m[9] * v[2] + m[13],
    m[2] * v[0] + m[6] * v[1] + m[10] * v[2] + m[14],
  ];
}
function compose(t = [0, 0, 0], q = [0, 0, 0, 1], s = [1, 1, 1]) {
  const [x, y, z, w] = q;
  const [sx, sy, sz] = s;
  return [
    (1 - 2 * (y * y + z * z)) * sx, (2 * (x * y + z * w)) * sx, (2 * (x * z - y * w)) * sx, 0,
    (2 * (x * y - z * w)) * sy, (1 - 2 * (x * x + z * z)) * sy, (2 * (y * z + x * w)) * sy, 0,
    (2 * (x * z + y * w)) * sz, (2 * (y * z - x * w)) * sz, (1 - 2 * (x * x + y * y)) * sz, 0,
    t[0], t[1], t[2], 1,
  ];
}
function inverse(m) {
  // Gauss-Jordan elimination with partial pivoting.
  const a = Array.from({ length: 4 }, (_, r) => [
    ...Array.from({ length: 4 }, (_, c) => m[c * 4 + r]),
    ...Array.from({ length: 4 }, (_, c) => c === r ? 1 : 0),
  ]);
  for (let c = 0; c < 4; c++) {
    let p = c;
    for (let r = c + 1; r < 4; r++) if (Math.abs(a[r][c]) > Math.abs(a[p][c])) p = r;
    if (Math.abs(a[p][c]) < 1e-15) throw new Error('Cannot attach anchor to a singular transform.');
    [a[c], a[p]] = [a[p], a[c]];
    const div = a[c][c];
    for (let k = 0; k < 8; k++) a[c][k] /= div;
    for (let r = 0; r < 4; r++) if (r !== c) {
      const f = a[r][c];
      for (let k = 0; k < 8; k++) a[r][k] -= f * a[c][k];
    }
  }
  return Array.from({ length: 16 }, (_, i) => a[i % 4][4 + Math.floor(i / 4)]);
}
function decompose(m) {
  const t = m.slice(12, 15);
  const cols = [0, 1, 2].map(c => m.slice(c * 4, c * 4 + 3));
  const s = cols.map(c => Math.hypot(...c));
  if (s.some(v => v < 1e-15)) throw new Error('Degenerate anchor transform.');
  const det =
    cols[0][0] * (cols[1][1] * cols[2][2] - cols[2][1] * cols[1][2]) -
    cols[1][0] * (cols[0][1] * cols[2][2] - cols[2][1] * cols[0][2]) +
    cols[2][0] * (cols[0][1] * cols[1][2] - cols[1][1] * cols[0][2]);
  if (det < 0) s[0] = -s[0];
  const r = cols.map((c, i) => c.map(v => v / s[i]));
  // Reject shear that TRS cannot represent.
  for (const [i, j] of [[0, 1], [0, 2], [1, 2]]) {
    if (Math.abs(r[i].reduce((n, v, k) => n + v * r[j][k], 0)) > 1e-4) return null;
  }
  const m11 = r[0][0], m12 = r[1][0], m13 = r[2][0];
  const m21 = r[0][1], m22 = r[1][1], m23 = r[2][1];
  const m31 = r[0][2], m32 = r[1][2], m33 = r[2][2];
  const trace = m11 + m22 + m33;
  let x, y, z, w;
  if (trace > 0) {
    const k = 0.5 / Math.sqrt(trace + 1);
    w = 0.25 / k; x = (m32 - m23) * k; y = (m13 - m31) * k; z = (m21 - m12) * k;
  } else if (m11 > m22 && m11 > m33) {
    const k = 2 * Math.sqrt(1 + m11 - m22 - m33);
    w = (m32 - m23) / k; x = 0.25 * k; y = (m12 + m21) / k; z = (m13 + m31) / k;
  } else if (m22 > m33) {
    const k = 2 * Math.sqrt(1 + m22 - m11 - m33);
    w = (m13 - m31) / k; x = (m12 + m21) / k; y = 0.25 * k; z = (m23 + m32) / k;
  } else {
    const k = 2 * Math.sqrt(Math.max(0, 1 + m33 - m11 - m22));
    w = (m21 - m12) / k; x = (m13 + m31) / k; y = (m23 + m32) / k; z = 0.25 * k;
  }
  const n = Math.hypot(x, y, z, w);
  return { translation: t, rotation: [x / n, y / n, z / n, w / n], scale: s };
}

function axisAngle(axis, angle) {
  const s = Math.sin(angle / 2);
  return [axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(angle / 2)];
}
function orientation(opts) {
  const up = opts.upAxis ?? '+y';
  const H = Math.PI / 2;
  // Match Three.js Quaternion.setFromUnitVectors for mapping the source up axis to +Y.
  const ups = {
    '+y': [0, 0, 0, 1],
    '-y': axisAngle([1, 0, 0], Math.PI),
    '+z': axisAngle([1, 0, 0], -H),
    '-z': axisAngle([1, 0, 0], H),
    '+x': axisAngle([0, 0, 1], H),
    '-x': axisAngle([0, 0, 1], -H),
  };
  const forwards = { '+z': 0, '-z': Math.PI, '+x': -H, '-x': H };
  if (!ups[up]) throw new Error(`Invalid up axis: ${up}`);
  const forward = opts.sourceForward ?? '+z';
  if (!(forward in forwards)) throw new Error(`Invalid source forward axis: ${forward}`);
  const targetForward = opts.forwardAxis ?? '+z';
  if (!['+z', '-z'].includes(targetForward)) throw new Error('Invalid forward axis: ' + targetForward);
  const yaw = Number(opts.yaw ?? 0) + forwards[forward] + (targetForward === '-z' ? Math.PI : 0);
  if (!Number.isFinite(yaw)) throw new Error('Yaw must be finite.');
  return multiply(compose(undefined, axisAngle([0, 1, 0], yaw)), compose(undefined, ups[up]));
}
function quaternionFromMatrix(m) {
  return decompose(m).rotation;
}

function get(array, index, label) {
  if (!Number.isInteger(index) || index < 0 || !array || index >= array.length) throw new Error(`Invalid ${label} index: ${index}`);
  return array[index];
}

function accessorReader(parsed) {
  const { gltf, bin } = parsed;
  const cache = new Map();
  const components = {
    5120: [1, 'readInt8'], 5121: [1, 'readUInt8'], 5122: [2, 'readInt16LE'],
    5123: [2, 'readUInt16LE'], 5125: [4, 'readUInt32LE'], 5126: [4, 'readFloatLE'],
  };
  const sizes = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 };

  function readView(viewIndex, offset, count, type, componentType, normalized, packed = false) {
    const view = get(gltf.bufferViews, viewIndex, 'bufferView');
    const buffer = get(gltf.buffers, view.buffer, 'buffer');
    if (view.buffer !== 0 || buffer.uri !== undefined) throw new Error('Only embedded GLB binary buffers are supported.');
    const comp = components[componentType];
    const n = sizes[type];
    if (!comp || !n) throw new Error('Unsupported accessor component or type.');
    const [bytes, method] = comp;
    const elementSize = bytes * n;
    const stride = packed ? elementSize : (view.byteStride ?? elementSize);
    if (stride < elementSize) throw new Error('Invalid accessor byte stride.');
    const viewStart = view.byteOffset ?? 0;
    if (viewStart < 0 || view.byteLength < 0 || viewStart + view.byteLength > bin.length) throw new Error('Buffer view exceeds GLB binary data.');
    const result = [];
    for (let i = 0; i < count; i++) {
      const local = offset + i * stride;
      if (local < 0 || local + elementSize > view.byteLength) throw new Error('Accessor exceeds its buffer view.');
      const values = [];
      for (let j = 0; j < n; j++) {
        let v = bin[method](viewStart + local + j * bytes);
        if (normalized) {
          if (componentType === 5120) v = Math.max(v / 127, -1);
          else if (componentType === 5121) v /= 255;
          else if (componentType === 5122) v = Math.max(v / 32767, -1);
          else if (componentType === 5123) v /= 65535;
        }
        if (!Number.isFinite(v)) throw new Error('Accessor contains non-finite values.');
        values.push(v);
      }
      result.push(values);
    }
    return result;
  }

  return function read(index) {
    if (cache.has(index)) return cache.get(index);
    const a = get(gltf.accessors, index, 'accessor');
    if (!Number.isInteger(a.count) || a.count < 0) throw new Error('Invalid accessor count.');
    const n = sizes[a.type];
    if (!n) throw new Error(`Unsupported accessor type: ${a.type}`);
    let values = a.bufferView !== undefined
      ? readView(a.bufferView, a.byteOffset ?? 0, a.count, a.type, a.componentType, a.normalized)
      : Array.from({ length: a.count }, () => new Array(n).fill(0));
    if (a.sparse) {
      const sp = a.sparse;
      const indices = readView(sp.indices.bufferView, sp.indices.byteOffset ?? 0, sp.count, 'SCALAR', sp.indices.componentType, false, true);
      const replacements = readView(sp.values.bufferView, sp.values.byteOffset ?? 0, sp.count, a.type, a.componentType, a.normalized, true);
      for (let i = 0; i < sp.count; i++) {
        const k = indices[i][0];
        if (!Number.isInteger(k) || k < 0 || k >= a.count) throw new Error('Invalid sparse accessor index.');
        values[k] = replacements[i];
      }
    }
    cache.set(index, values);
    return values;
  };
}

function tokensOf(name = '') {
  const parts = String(name).split(':');
  let s = (parts[parts.length - 1] ?? '').replace(/^mixamorig\d*/i, '');
  s = s.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2');
  return s.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
}
function canonical(name = '') {
  const tokens = tokensOf(name);
  while (tokens.length > 1 && /^(mixamo|mixamorig\d*|def|deform|org|j|jnt|joint|bone|bip\d*|biped|armature|rig)$/.test(tokens[0])) tokens.shift();
  let side = '';
  const rest = [];
  for (const t of tokens) {
    if (!side && ['l', 'left', 'r', 'right'].includes(t) && tokens.length > 1) side = t === 'l' || t === 'left' ? 'left' : 'right';
    else rest.push(t);
  }
  let joined = rest.join('');
  if (!side) {
    const m = /^(left|right)(.+)$/.exec(joined);
    if (m) { side = m[1]; joined = m[2]; }
  }
  return side + joined;
}

const ALIASES = {
  root: ['root', 'rootbone', 'rootjoint', 'master', 'armature', 'skeleton'],
  hips: ['hips', 'hip', 'pelvis', 'cog', 'pelvisbone'],
  spine: ['spine', 'spine1', 'spine01', 'spine001', 'abdomen', 'spine2'],
  chest: ['chest', 'upperchest', 'spine3', 'spine03', 'spine003', 'spine2', 'spine02', 'spine002', 'torso', 'upperbody', 'spine1', 'spine01', 'spine'],
  neck: ['neck', 'neck1', 'neck01', 'neck001'],
  head: ['head', 'head1', 'skull'],
  chassis: ['chassis', 'vehiclebody', 'truckbody', 'body', 'frame', 'cab', 'hull'],
};
for (const side of ['left', 'right']) {
  const add = (key, names) => { ALIASES[side + key] = names.map(n => side + n); };
  add('Shoulder', ['shoulder', 'clavicle', 'collar']);
  add('Arm', ['arm', 'upperarm', 'armupper', 'frontupperleg']);
  add('ForeArm', ['forearm', 'lowerarm', 'armlower', 'elbow']);
  add('Hand', ['hand', 'wrist', 'palm', 'frontpaw']);
  add('UpLeg', ['upleg', 'upperleg', 'thigh', 'legupper', 'hip']);
  add('Leg', ['leg', 'lowerleg', 'calf', 'shin', 'knee', 'leglower']);
  add('Foot', ['foot', 'ankle', 'paw', 'hoof']);
}
const WHEEL_NAMES = {
  fl: 'wheelFL', lf: 'wheelFL', frontleft: 'wheelFL', leftfront: 'wheelFL',
  fr: 'wheelFR', rf: 'wheelFR', frontright: 'wheelFR', rightfront: 'wheelFR',
  rl: 'wheelRL', lr: 'wheelRL', rearleft: 'wheelRL', leftrear: 'wheelRL',
  backleft: 'wheelRL', leftback: 'wheelRL', bl: 'wheelRL', lb: 'wheelRL',
  rr: 'wheelRR', rearright: 'wheelRR', rightrear: 'wheelRR',
  backright: 'wheelRR', rightback: 'wheelRR', br: 'wheelRR', rb: 'wheelRR',
};
function wheelFromName(name = '') {
  const joined = tokensOf(name).join('');
  if (!/(wheel|tire|tyre)/.test(joined)) return null;
  return WHEEL_NAMES[joined.replace(/wheels?|tires?|tyres?/g, '')] ?? null;
}

function subtypeOf(name) {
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
export function inferCategory(file) {
  const parts = file.toLowerCase().replace(/\\/g, '/').split('/');
  // Prefer the filename, then the nearest containing directory.
  for (const p of parts.reverse()) {
    if (/champion|hero|heroes/.test(p)) return 'champion';
    if (/truck|convoy/.test(p)) return 'truck';
    if (/vehicle|transport/.test(p)) return 'vehicle';
    if (/minion/.test(p)) return 'minion';
    if (/monster|jungle|wolf|wolves|golem|raptor|dragon|boss|spider|crab/.test(p)) return 'monster';
    if (/prop|tower|turret|environment/.test(p)) return 'prop';
  }
  return 'champion';
}

const emptyBounds = () => ({ min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] });
function expand(b, p) {
  for (let i = 0; i < 3; i++) {
    if (!Number.isFinite(p[i])) throw new Error('Non-finite vertex position.');
    b.min[i] = Math.min(b.min[i], p[i]);
    b.max[i] = Math.max(b.max[i], p[i]);
  }
}
const round = v => Math.abs(v) < 1e-10 ? 0 : Number(v.toFixed(6));
const clean = v => v.map(round);
const cleanBounds = b => ({ min: clean(b.min), max: clean(b.max), size: clean(b.max.map((v, i) => v - b.min[i])) });

function localMatrix(node) {
  if (node.matrix) {
    if (node.matrix.length !== 16 || node.matrix.some(v => !Number.isFinite(v))) throw new Error('Invalid node matrix.');
    return [...node.matrix];
  }
  return compose(node.translation, node.rotation, node.scale);
}

/** Normalize a parsed GLB in memory and return its manifest entry. */
export function normalizeGLB(parsed, filename = 'model.glb', options = {}) {
  const { gltf } = parsed;
  gltf.nodes ??= [];
  const nodes = gltf.nodes;
  const read = accessorReader(parsed);

  if (!gltf.scenes?.length) {
    const children = new Set(nodes.flatMap(n => n.children ?? []));
    gltf.scenes = [{ nodes: nodes.map((_, i) => i).filter(i => !children.has(i)) }];
    gltf.scene = 0;
  }
  const sceneIndex = gltf.scene ?? 0;
  const scene = get(gltf.scenes, sceneIndex, 'scene');

  // Unwrap a previous pass so rerunning does not accumulate transforms or sockets.
  let previous = null;
  const oldAnchors = new Map();
  if (scene.nodes?.length === 1) {
    const idx = scene.nodes[0];
    const n = get(nodes, idx, 'node');
    if (n.extras?.mobaNormalization) previous = { index: idx, node: n };
  }
  let roots = [...(scene.nodes ?? [])];
  if (previous) {
    roots = (previous.node.children ?? []).filter(i => !get(nodes, i, 'node').extras?.mobaGenerated);
    const remove = new Set();
    const scan = (i, seen = new Set()) => {
      if (seen.has(i)) throw new Error('Cycle or repeated node in scene graph.');
      seen.add(i);
      const n = get(nodes, i, 'node');
      if (n.extras?.mobaGenerated && n.extras?.mobaAnchor) {
        if ((n.children ?? []).length) throw new Error('Previously generated anchor has custom children; cannot safely replace it.');
        remove.add(i);
        oldAnchors.set(n.extras.mobaAnchor, i);
        return;
      }
      for (const c of n.children ?? []) scan(c, seen);
    };
    for (const c of previous.node.children ?? []) scan(c);
    for (const n of nodes) if (n.children) {
      const filtered = n.children.filter(c => !remove.has(c));
      if (filtered.length !== n.children.length) {
        if (filtered.length) n.children = filtered;
        else delete n.children;
      }
    }
  }

  const prevMeta = previous?.node.extras.mobaNormalization;
  const category = options.category ?? prevMeta?.category ?? inferCategory(filename);
  if (!Object.hasOwn(PRESETS, category)) throw new Error(`Unknown category: ${category}`);
  const vehicle = category === 'truck' || category === 'vehicle';
  const subtype = options.subtype ?? prevMeta?.subtype ?? (category === 'monster' ? subtypeOf(filename) : undefined);

  // Preserve previous orientation settings when rerunning without new orientation options.
  const hasOrientation = ['yaw', 'upAxis', 'sourceForward', 'forwardAxis'].some(k => options[k] !== undefined);
  const orientOpts = hasOrientation || !prevMeta ? options : { ...(prevMeta.orientation ?? {}) };
  const rotation = orientation(orientOpts);

  const globals = new Map();
  const visited = new Set();
  function visit(i, parent) {
    if (visited.has(i)) throw new Error('Cycle or repeated node in scene graph.');
    visited.add(i);
    const n = get(nodes, i, 'node');
    const world = multiply(parent, localMatrix(n));
    globals.set(i, world);
    for (const c of n.children ?? []) visit(c, world);
  }
  for (const r of roots) visit(r, identity());

  const joints = new Set();
  for (const skin of gltf.skins ?? []) for (const j of skin.joints ?? []) {
    get(nodes, j, 'joint node');
    joints.add(j);
  }

  const original = emptyBounds();
  const oriented = emptyBounds();
  let vertexCount = 0, triangleCount = 0, meshCount = 0;
  const nodeBounds = new Map();

  for (const [ni, world] of globals) {
    const node = nodes[ni];
    if (node.mesh === undefined) continue;
    const mesh = get(gltf.meshes, node.mesh, 'mesh');
    meshCount++;
    const skin = node.skin !== undefined ? get(gltf.skins, node.skin, 'skin') : null;
    let skinMatrices = null;
    if (skin) {
      const ibms = skin.inverseBindMatrices !== undefined ? read(skin.inverseBindMatrices) : null;
      skinMatrices = skin.joints.map((j, k) => {
        const jm = globals.get(j);
        if (!jm) throw new Error(`Skin joint ${j} is not in the default scene.`);
        return multiply(jm, ibms ? get(ibms, k, 'inverse bind matrix') : identity());
      });
    }

    let instances = [identity()];
    const inst = node.extensions?.EXT_mesh_gpu_instancing;
    if (inst) {
      const a = inst.attributes ?? {};
      const ts = a.TRANSLATION !== undefined ? read(a.TRANSLATION) : null;
      const rs = a.ROTATION !== undefined ? read(a.ROTATION) : null;
      const ss = a.SCALE !== undefined ? read(a.SCALE) : null;
      const count = ts?.length ?? rs?.length ?? ss?.length ?? 0;
      instances = Array.from({ length: count }, (_, i) => compose(ts?.[i], rs?.[i], ss?.[i]));
    }

    const localBounds = emptyBounds();
    for (const prim of mesh.primitives ?? []) {
      const attrs = prim.attributes ?? {};
      if (attrs.POSITION === undefined) continue;
      const posAccessor = get(gltf.accessors, attrs.POSITION, 'position accessor');
      if (posAccessor.type !== 'VEC3') throw new Error('POSITION accessor must be VEC3.');
      if (prim.extensions?.KHR_draco_mesh_compression && posAccessor.bufferView === undefined && !posAccessor.sparse) {
        throw new Error('Draco-compressed positions cannot be read directly; decompress the GLB first.');
      }
      const positions = read(attrs.POSITION);
      const count = prim.indices !== undefined ? read(prim.indices).length : positions.length;
      if (prim.indices !== undefined) {
        for (const idx of read(prim.indices)) if (!Number.isInteger(idx[0]) || idx[0] < 0 || idx[0] >= positions.length) throw new Error('Mesh index out of range.');
      }
      const mode = prim.mode ?? 4;
      let tris = 0;
      if (mode === 4) {
        if (count % 3 !== 0) throw new Error('Triangle index/vertex count is not divisible by 3.');
        tris = count / 3;
      } else if (mode === 5 || mode === 6) tris = Math.max(0, count - 2);
      triangleCount += tris * instances.length;
      vertexCount += positions.length * instances.length;

      const weights = node.weights ?? mesh.weights ?? [];
      const morphs = (prim.targets ?? []).map((t, i) => ({
        weight: weights[i] ?? 0,
        values: t.POSITION !== undefined && (weights[i] ?? 0) !== 0 ? read(t.POSITION) : null,
      })).filter(m => m.values);
      const influences = [];
      if (skin) for (let k = 0; attrs[`JOINTS_${k}`] !== undefined; k++) {
        if (attrs[`WEIGHTS_${k}`] === undefined) throw new Error('Skin joints are missing corresponding weights.');
        influences.push({ joints: read(attrs[`JOINTS_${k}`]), weights: read(attrs[`WEIGHTS_${k}`]) });
      }

      for (let i = 0; i < positions.length; i++) {
        const p = [...positions[i]];
        for (const m of morphs) for (let k = 0; k < 3; k++) p[k] += get(m.values, i, 'morph vertex')[k] * m.weight;
        let skinned = null;
        if (skinMatrices) {
          skinned = [0, 0, 0];
          let totalWeight = 0;
          for (const inf of influences) {
            const js = get(inf.joints, i, 'joint vertex');
            const ws = get(inf.weights, i, 'weight vertex');
            for (let k = 0; k < js.length; k++) {
              if (!ws[k]) continue;
              const q = transform(get(skinMatrices, js[k], 'skin joint'), p);
              for (let a = 0; a < 3; a++) skinned[a] += q[a] * ws[k];
              totalWeight += ws[k];
            }
          }
          if (totalWeight === 0) skinned = null;
        }
        for (const instance of instances) {
          const wp = skinned ?? transform(multiply(world, instance), p);
          expand(original, wp);
          expand(oriented, transform(rotation, wp));
          expand(localBounds, wp);
        }
      }
    }
    nodeBounds.set(ni, localBounds);
  }
  if (!Number.isFinite(original.min[0])) throw new Error('Default scene contains no mesh vertices.');

  let preset = { ...PRESETS[category] };
  if (category === 'monster' && subtype && Object.hasOwn(MONSTERS, subtype)) preset = { targetHeight: MONSTERS[subtype] };
  if (prevMeta && prevMeta.category === category && prevMeta.subtype === subtype && prevMeta.preset) preset = { ...prevMeta.preset };
  if (options.targetHeight !== undefined && options.targetLength !== undefined) throw new Error('Specify either targetHeight or targetLength, not both.');
  if (options.targetLength !== undefined) preset = { targetLength: Number(options.targetLength) };
  else if (options.targetHeight !== undefined) preset = { targetHeight: Number(options.targetHeight) };

  const useLength = preset.targetLength !== undefined;
  const target = useLength ? preset.targetLength : preset.targetHeight;
  if (!Number.isFinite(target) || target <= 0) throw new Error('Target size must be a positive finite number.');
  const size = oriented.max.map((v, i) => v - oriented.min[i]);
  let extent = useLength ? size[2] : size[1];
  if (extent <= 1e-8) extent = Math.max(...size);
  if (extent <= 1e-8) throw new Error('Model has zero size.');
  const scale = target / extent;
  const translation = [
    -(oriented.min[0] + oriented.max[0]) * 0.5 * scale,
    -oriented.min[1] * scale,
    -(oriented.min[2] + oriented.max[2]) * 0.5 * scale,
  ];
  const q = quaternionFromMatrix(rotation);
  const wrapperMatrix = compose(translation, q, [scale, scale, scale]);
  const normalized = {
    min: oriented.min.map((v, i) => v * scale + translation[i]),
    max: oriented.max.map((v, i) => v * scale + translation[i]),
  };

  const candidates = [...globals.keys()].filter(i => !nodes[i].extras?.mobaGenerated);
  const boneCandidates = candidates.filter(i => joints.has(i));
  const find = (list, aliases) => {
    for (const alias of aliases) {
      const wanted = canonical(alias);
      const found = list.find(i => nodes[i].name && canonical(nodes[i].name) === wanted);
      if (found !== undefined) return found;
    }
    return undefined;
  };
  const bones = {};
  for (const key of [...Object.keys(ALIASES), ...WHEELS]) {
    let found;
    const custom = options.boneOverrides?.[key];
    if (custom) {
      found = candidates.find(i => nodes[i].name === custom) ?? find(candidates, [custom]);
    } else if (WHEELS.includes(key)) {
      if (vehicle) found = boneCandidates.find(i => wheelFromName(nodes[i].name) === key)
        ?? candidates.find(i => wheelFromName(nodes[i].name) === key);
    } else if (key === 'chassis') {
      if (vehicle) found = find(boneCandidates, ALIASES[key]) ?? find(candidates, ALIASES[key]);
    } else {
      found = find(boneCandidates, ALIASES[key]);
    }
    if (found !== undefined) bones[key] = found;
  }

  let wrapperIndex;
  if (previous) wrapperIndex = previous.index;
  else {
    wrapperIndex = nodes.length;
    nodes.push({ name: 'MOBA_Normalized' });
  }
  const storedOrientation = {};
  for (const k of ['yaw', 'upAxis', 'sourceForward', 'forwardAxis']) if (orientOpts[k] !== undefined) storedOrientation[k] = orientOpts[k];
  const wrapper = nodes[wrapperIndex];
  delete wrapper.matrix;
  wrapper.translation = translation;
  wrapper.rotation = q;
  wrapper.scale = [scale, scale, scale];
  wrapper.children = [...roots];
  wrapper.extras = {
    ...(wrapper.extras ?? {}),
    mobaNormalization: { version: 1, forwardAxis: orientOpts.forwardAxis ?? '+z', category, ...(subtype ? { subtype } : {}), preset, orientation: storedOrientation },
  };
  scene.nodes = [wrapperIndex];

  const [w, h, d] = normalized.max.map((v, i) => v - normalized.min[i]);
  const f = (orientOpts.forwardAxis ?? '+z') === '-z' ? -1 : 1;
  const bonePos = key => bones[key] === undefined ? undefined : transform(wrapperMatrix, transform(globals.get(bones[key]), [0, 0, 0]));
  const positions = {
    root: [0, 0, 0],
    hips: bonePos('hips') ?? [0, h * 0.52, 0],
    chest: bonePos('chest') ?? bonePos('spine') ?? [0, h * 0.72, 0],
    head: bonePos('head') ?? [0, h * 0.88, 0],
    leftHand: bonePos('leftHand') ?? [f * w * 0.32, h * 0.50, f * d * 0.05],
    rightHand: bonePos('rightHand') ?? [-f * w * 0.32, h * 0.50, f * d * 0.05],
    leftFoot: bonePos('leftFoot') ?? [f * w * 0.14, h * 0.04, 0],
    rightFoot: bonePos('rightFoot') ?? [-f * w * 0.14, h * 0.04, 0],
    overhead: [0, h + 0.3, 0],
  };
  if (vehicle) {
    positions.hips = bonePos('hips') ?? [0, h * 0.35, 0];
    positions.chest = bonePos('chest') ?? bonePos('spine') ?? [0, h * 0.55, 0];
    positions.head = bonePos('head') ?? [0, h * 0.75, f * d * 0.28];
    positions.leftHand = bonePos('leftHand') ?? [f * w * 0.4, h * 0.55, f * d * 0.2];
    positions.rightHand = bonePos('rightHand') ?? [-f * w * 0.4, h * 0.55, f * d * 0.2];
    positions.leftFoot = bonePos('leftFoot') ?? [f * w * 0.4, 0, 0];
    positions.rightFoot = bonePos('rightFoot') ?? [-f * w * 0.4, 0, 0];
    positions.chassis = bonePos('chassis') ?? [0, h * 0.4, 0];
    for (const wheel of WHEELS) {
      const left = wheel === 'wheelFL' || wheel === 'wheelRL';
      const front = wheel === 'wheelFL' || wheel === 'wheelFR';
      let p = [ f * (left ? 1 : -1) * w * 0.43, Math.min(h * 0.22, d * 0.12), f * (front ? 1 : -1) * d * 0.32 ];
      const bi = bones[wheel];
      if (bi !== undefined) {
        const nb = nodeBounds.get(bi);
        if (nb && !joints.has(bi) && Number.isFinite(nb.min[0])) {
          p = transform(wrapperMatrix, nb.min.map((v, i) => (v + nb.max[i]) / 2));
        } else p = bonePos(wheel);
      }
      positions[wheel] = p;
    }
  } else if (category === 'monster' && ['wolf', 'dragon', 'spider', 'crab'].includes(subtype)) {
    positions.head = bonePos('head') ?? [0, h * 0.72, f * d * 0.35];
    positions.chest = bonePos('chest') ?? bonePos('spine') ?? [0, h * 0.58, f * d * 0.12];
    positions.hips = bonePos('hips') ?? [0, h * 0.50, -f * d * 0.12];
  }
  positions.weaponR = [...positions.rightHand];
  positions.weaponL = [...positions.leftHand];
  positions.vfxOrigin = vehicle ? [...positions.chassis]
    : (bones.chest !== undefined || bones.spine !== undefined ? [...positions.chest] : [0, h * 0.55, 0]);

  const first = (...keys) => {
    for (const k of keys) if (bones[k] !== undefined) return bones[k];
    return wrapperIndex;
  };
  const parents = {
    root: wrapperIndex,
    hips: first('hips', 'root'),
    chest: first('chest', 'spine', 'hips'),
    head: first('head', 'neck', 'chest', 'spine', 'hips'),
    leftHand: first('leftHand', 'chest', 'spine', 'hips'),
    rightHand: first('rightHand', 'chest', 'spine', 'hips'),
    weaponL: first('leftHand', 'chest', 'spine', 'hips'),
    weaponR: first('rightHand', 'chest', 'spine', 'hips'),
    leftFoot: first('leftFoot'),
    rightFoot: first('rightFoot'),
    overhead: wrapperIndex,
    vfxOrigin: vehicle ? first('chassis') : first('chest', 'spine', 'hips'),
    chassis: first('chassis'),
  };
  for (const wheel of WHEELS) parents[wheel] = first(wheel);

  const anchors = {};
  for (const key of Object.keys(positions)) {
    let parent = parents[key];
    let local;
    const desired = compose(positions[key], f < 0 ? [0, 1, 0, 0] : [0, 0, 0, 1]);
    try {
      const parentWorld = parent === wrapperIndex ? wrapperMatrix : multiply(wrapperMatrix, globals.get(parent));
      local = multiply(inverse(parentWorld), desired);
    } catch {
      parent = wrapperIndex;
      local = multiply(inverse(wrapperMatrix), desired);
    }
    const trs = decompose(local);
    const anchor = {
      name: ANCHORS[key],
      ...(trs ?? { matrix: local }),
      extras: { mobaGenerated: true, mobaAnchor: key },
    };
    let index = oldAnchors.get(key);
    if (index !== undefined) {
      nodes[index] = anchor;
      oldAnchors.delete(key);
    } else {
      index = nodes.length;
      nodes.push(anchor);
    }
    (nodes[parent].children ??= []).push(index);
    anchors[key] = {
      name: anchor.name,
      node: index,
      parent: nodes[parent].name ?? String(parent),
      position: clean(positions[key]),
    };
  }

  // If a category change removed vehicle anchors, retain harmless empty nodes only if unreachable.
  // Compact unused generated anchors and remap core node references.
  if (oldAnchors.size) {
    const unused = new Set(oldAnchors.values());
    const hasExtensions = (gltf.extensionsUsed ?? []).length > 0;
    if (!hasExtensions) {
      const remap = new Map();
      const kept = [];
      nodes.forEach((n, i) => { if (!unused.has(i)) { remap.set(i, kept.length); kept.push(n); } });
      const map = i => {
        if (!remap.has(i)) throw new Error('Removed anchor is referenced by the glTF.');
        return remap.get(i);
      };
      for (const n of kept) if (n.children) n.children = n.children.map(map);
      for (const s of gltf.scenes) if (s.nodes) s.nodes = s.nodes.map(map);
      for (const s of gltf.skins ?? []) {
        s.joints = s.joints.map(map);
        if (s.skeleton !== undefined) s.skeleton = map(s.skeleton);
      }
      for (const a of gltf.animations ?? []) for (const c of a.channels ?? []) {
        if (c.target?.node !== undefined) c.target.node = map(c.target.node);
      }
      gltf.nodes = kept;
      for (const a of Object.values(anchors)) a.node = map(a.node);
      for (const k of Object.keys(bones)) bones[k] = map(bones[k]);
    } else {
      for (const i of unused) {
        // Keep indices stable when extensions may refer to nodes.
        nodes[i].extras = { ...nodes[i].extras };
      }
    }
  }

  const activeJoints = [...joints].filter(i => globals.has(i));
  return {
    category,
    ...(subtype ? { subtype } : {}),
    status: activeJoints.length ? 'rigged' : 'static',
    rigged: activeJoints.length > 0,
    vertexCount,
    triangleCount,
    meshCount,
    skinCount: (gltf.skins ?? []).length,
    boneCount: activeJoints.length,
    bones: Object.fromEntries(Object.entries(bones).map(([k, i]) => [k, gltf.nodes[i].name ?? String(i)])),
    animations: (gltf.animations ?? []).map((a, i) => a.name ?? `animation_${i}`),
    scale,
    originalBounds: cleanBounds(original),
    normalizedBounds: cleanBounds(normalized),
    anchors,
    previouslyNormalized: Boolean(previous),
  };
}

function parseArgs(argv) {
  const opts = {};
  const values = new Set(['input', 'output', 'manifest', 'category', 'subtype', 'target-height', 'target-length', 'yaw', 'up-axis', 'source-forward', 'forward-axis', 'config']);
  const flags = new Set(['in-place', 'dry-run', 'check', 'help']);
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg.startsWith('--')) throw new Error(`Unexpected argument: ${arg}`);
    const eq = arg.indexOf('=');
    const key = arg.slice(2, eq < 0 ? undefined : eq);
    if (flags.has(key)) {
      if (eq >= 0) throw new Error(`--${key} does not take a value.`);
      opts[key] = true;
    } else if (values.has(key)) {
      const value = eq >= 0 ? arg.slice(eq + 1) : argv[++i];
      if (value === undefined || value === '' || (eq < 0 && value.startsWith('--'))) throw new Error(`Missing value for --${key}.`);
      opts[key] = value;
    } else throw new Error(`Unknown option: --${key}`);
  }
  if (opts.output && opts['in-place']) throw new Error('Use either --output or --in-place, not both.');
  return opts;
}

const exists = async p => { try { await fs.access(p); return true; } catch { return false; } };
const inside = (parent, child) => {
  const rel = path.relative(parent, child);
  return rel === '' || (!rel.startsWith('..' + path.sep) && rel !== '..' && !path.isAbsolute(rel));
};

async function atomicWrite(file, data) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.tmp`;
  try {
    await fs.writeFile(temp, data, { flag: 'wx' });
    await fs.rename(temp, file);
  } catch (e) {
    await fs.rm(temp, { force: true });
    throw e;
  }
}

export async function main(argv = process.argv.slice(2)) {
  const args = parseArgs(argv);
  if (args.help) { console.log(HELP); return 0; }
  const defaultInput = path.join(PROJECT, 'assets', 'models');
  const input = path.resolve(args.input ?? ((await exists(defaultInput)) ? defaultInput : PROJECT));
  const output = args.output ? path.resolve(args.output) : null;
  const stat = await fs.stat(input);
  const single = stat.isFile();
  if (!single && !stat.isDirectory()) throw new Error('Input must be a directory or GLB file.');
  if (single && path.extname(input).toLowerCase() !== '.glb') throw new Error('Input file must be a .glb.');
  const base = single ? path.dirname(input) : input;
  if (output && output === base && !args['dry-run'] && !args.check) throw new Error('Output equals input; use --in-place to overwrite.');

  const config = args.config ? JSON.parse(await fs.readFile(path.resolve(args.config), 'utf8')) : {};
  const cli = {};
  const mapping = {
    category: 'category', subtype: 'subtype', 'target-height': 'targetHeight',
    'target-length': 'targetLength', yaw: 'yaw', 'up-axis': 'upAxis', 'source-forward': 'sourceForward', 'forward-axis': 'forwardAxis',
  };
  for (const [a, k] of Object.entries(mapping)) if (args[a] !== undefined) {
    cli[k] = ['yaw', 'target-height', 'target-length'].includes(a) ? Number(args[a]) : args[a];
  }

  const files = [];
  async function walk(dir) {
    const entries = await fs.readdir(dir, { withFileTypes: true });
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const e of entries) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) {
        if (e.name === 'node_modules' || e.name === '.git') continue;
        if (output && output !== base && inside(output, p)) continue;
        await walk(p);
      } else if (e.isFile() && path.extname(e.name).toLowerCase() === '.glb') files.push(p);
    }
  }
  if (single) files.push(input);
  else await walk(base);

  const readOnly = Boolean(args['dry-run'] || args.check);
  const writeModels = !readOnly && Boolean(output || args['in-place']);
  const models = [];
  const errors = [];

  for (const file of files) {
    const relative = path.relative(base, file).split(path.sep).join('/');
    try {
      const parsed = parseGLB(await fs.readFile(file));
      const modelConfig = config.models?.[relative] ?? config.models?.[path.basename(file)] ?? {};
      let options = {};
      for (const layer of [config.defaults ?? {}, modelConfig, cli]) {
        if (layer.targetHeight !== undefined || layer.targetLength !== undefined) {
          if (!(layer.targetHeight !== undefined && layer.targetLength !== undefined)) {
            delete options.targetHeight;
            delete options.targetLength;
          }
        }
        options = { ...options, ...layer, ...(options.boneOverrides || layer.boneOverrides ? { boneOverrides: { ...options.boneOverrides, ...layer.boneOverrides } } : {}) };
      }

      // Capture the actual input bounds before unwrapping a previous normalization.
      const report = normalizeGLB(parsed, relative, options);
      if (report.previouslyNormalized) {
        // Report bounds of the file as supplied, while retaining idempotent normalization.
        report.originalBounds = currentBounds(parseGLB(await fs.readFile(file)));
      }

      if (args.check && report.previouslyNormalized) {
        const b = report.originalBounds;
        const tol = 1e-3;
        if (Math.abs(b.min[1]) > tol || Math.abs(b.min[0] + b.max[0]) > tol || Math.abs(b.min[2] + b.max[2]) > tol) {
          throw new Error('Previously normalized GLB is no longer centered and grounded.');
        }
      }

      const destination = args['in-place'] ? file : output ? path.join(output, relative) : null;
      if (writeModels) {
        if (destination && path.resolve(destination) === path.resolve(file) && !args['in-place']) throw new Error('Refusing to overwrite input without --in-place.');
        const data = writeGLB(parsed);
        parseGLB(data);
        await atomicWrite(destination, data);
      }
      models.push({
        file: relative,
        normalized: report.previouslyNormalized || writeModels,
        written: writeModels,
        ...(destination && writeModels ? { output: destination } : {}),
        ...report,
      });
      console.log(`${writeModels ? 'WROTE' : 'OK'} ${relative}: ${report.category}, ${report.status}, ${report.vertexCount} vertices, ${report.triangleCount} triangles, ${report.boneCount} bones`);
    } catch (e) {
      errors.push({ file: relative, error: e instanceof Error ? e.message : String(e) });
      console.error(`ERROR ${relative}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  const manifestPath = args.manifest ? path.resolve(args.manifest)
    : writeModels ? path.join(output ?? base, 'rig-manifest.json') : null;
  if (manifestPath) {
    if (path.extname(manifestPath).toLowerCase() === '.glb') throw new Error('Manifest path cannot be a GLB file.');
    await atomicWrite(manifestPath, JSON.stringify({
      version: 1,
      coordinates: { up: '+y', forward: cli.forwardAxis ?? config.defaults?.forwardAxis ?? '+z', units: 'meters' },
      input,
      mode: args.check ? 'check' : writeModels ? 'write' : 'dry-run',
      modelCount: models.length,
      models,
      errors,
    }, null, 2) + '\n');
    console.log(`Manifest: ${manifestPath}`);
  }
  console.log(`${models.length} model(s) processed, ${errors.length} error(s).${writeModels ? '' : ' No GLBs written.'}`);
  return errors.length ? 1 : 0;
}

// Measure an already-normalized file without changing its stored orientation.
function currentBounds(parsed) {
  const { gltf } = parsed;
  const scene = gltf.scenes[gltf.scene ?? 0];
  const wrapper = gltf.nodes[scene.nodes[0]];
  // Temporarily apply the wrapper by flattening: compute through a copied scene
  // using an identity-preserving trick is unnecessary; traverse geometry below.
  return measureScene(parsed, wrapper);
}

function measureScene(parsed) {
  // Reuse normalization on a clone. The clone's wrapper is removed by normalizeGLB,
  // so instead encode the existing wrapper as an ordinary node before measuring.
  const clone = structuredClone(parsed.gltf);
  const scene = clone.scenes[clone.scene ?? 0];
  const wrapper = clone.nodes[scene.nodes[0]];
  delete wrapper.extras.mobaNormalization;
  // Remove generated anchors from consideration is not required for bounds.
  const result = normalizeGLB({ ...parsed, gltf: clone }, 'model.glb', { category: 'prop' });
  return result.originalBounds;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().then(code => { process.exitCode = code; }).catch(e => {
    console.error(`Error: ${e instanceof Error ? e.message : String(e)}`);
    process.exitCode = 1;
  });
}
