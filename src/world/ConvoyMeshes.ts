/**
 * ConvoyMeshes.ts — stylized armored transport trucks & supply convoy vehicles.
 *
 * Variants: 'armored_truck' (heavy escort / payload carrier), 'supply_convoy' (cargo / fuel hauler).
 * Damage states: 'intact' | 'damaged' | 'destroyed' (burning wreck).
 * Vehicles face +Z, pivot bottom-center at Y = 0, right-handed Y-up, 1 unit = 1 m.
 */
import * as THREE from 'three';

export type ConvoyVariant = 'armored_truck' | 'supply_convoy';
export type ConvoyVisualState = 'intact' | 'damaged' | 'destroyed';
/** Team colouring. 'blue' = Order, 'red' = Chaos, 'neutral' = unclaimed supply convoy. */
export type ConvoyTeam = 'blue' | 'red' | 'neutral' | 'order' | 'chaos';

export const CONVOY_TEAM_COLORS: Record<'blue' | 'red' | 'neutral', { primary: number; glow: number }> = {
  blue: { primary: 0x2f7dff, glow: 0x6fd0ff },
  red: { primary: 0xe23b45, glow: 0xff8a70 },
  neutral: { primary: 0xd9a83a, glow: 0xffd978 },
};

export function normalizeConvoyTeam(team: ConvoyTeam | undefined): 'blue' | 'red' | 'neutral' {
  if (team === 'red' || team === 'chaos') return 'red';
  if (team === 'blue' || team === 'order') return 'blue';
  return 'neutral';
}

export interface ConvoyVehicleOptions {
  variant?: ConvoyVariant;
  team?: ConvoyTeam;
  state?: ConvoyVisualState;
  scale?: number;
}

export interface ConvoyVehicleRig {
  /** Root group (pivot bottom-center, forward +Z). */
  readonly group: THREE.Group;
  readonly variant: ConvoyVariant;
  readonly state: ConvoyVisualState;
  readonly team: 'blue' | 'red' | 'neutral';
  /** Wheel groups that roll with `update(dt, speed)`. */
  readonly wheels: THREE.Group[];
  /** Approximate length / width / height in metres (for collision + HP bar placement). */
  readonly dimensions: { length: number; width: number; height: number };
  setState(state: ConvoyVisualState): void;
  setTeam(team: ConvoyTeam): void;
  /** Animate wheels (speed in m/s), smoke, sparks, flames, beacons. */
  update(dt: number, speed?: number): void;
  /** Animate roof hatch + pop-out gunman (extend 0..1, localYaw rad, recoil 0..1, alert). */
  setGunner(extend: number, localYaw: number, recoil: number, alert: boolean): void;
  /** Optional GLB swap-in for the intact body (Meshy drop-in). */
  applyGlb(scene: THREE.Object3D): void;
  dispose(): void;
}

// ---------------------------------------------------------------------------
// Materials
// ---------------------------------------------------------------------------

interface VehicleMaterials {
  hull: THREE.MeshStandardMaterial;
  armor: THREE.MeshStandardMaterial;
  dark: THREE.MeshStandardMaterial;
  team: THREE.MeshStandardMaterial;
  teamGlow: THREE.MeshStandardMaterial;
  glass: THREE.MeshStandardMaterial;
  tire: THREE.MeshStandardMaterial;
  rim: THREE.MeshStandardMaterial;
  headlight: THREE.MeshStandardMaterial;
  beacon: THREE.MeshStandardMaterial;
  crate: THREE.MeshStandardMaterial;
  crateBand: THREE.MeshStandardMaterial;
  ember: THREE.MeshStandardMaterial;
  owned: THREE.Material[];
}

function makeMaterials(team: 'blue' | 'red' | 'neutral'): VehicleMaterials {
  const tc = CONVOY_TEAM_COLORS[team];
  const owned: THREE.Material[] = [];
  const mk = (p: THREE.MeshStandardMaterialParameters): THREE.MeshStandardMaterial => {
    const m = new THREE.MeshStandardMaterial(p);
    owned.push(m);
    return m;
  };
  return {
    hull: mk({ color: 0x5b6470, roughness: 0.6, metalness: 0.45, flatShading: true }),
    armor: mk({ color: 0x7a8492, roughness: 0.55, metalness: 0.5, flatShading: true }),
    dark: mk({ color: 0x2a2e35, roughness: 0.8, metalness: 0.3, flatShading: true }),
    team: mk({ color: tc.primary, roughness: 0.5, metalness: 0.3, flatShading: true }),
    teamGlow: mk({ color: tc.glow, emissive: tc.glow, emissiveIntensity: 1.4, roughness: 0.3 }),
    glass: mk({ color: 0x1b2a3a, roughness: 0.15, metalness: 0.6, emissive: 0x2a6a9a, emissiveIntensity: 0.35 }),
    tire: mk({ color: 0x1a1b1e, roughness: 0.95 }),
    rim: mk({ color: 0x9aa3ad, roughness: 0.4, metalness: 0.7, flatShading: true }),
    headlight: mk({ color: 0xfff6d0, emissive: 0xfff0b0, emissiveIntensity: 2.2 }),
    beacon: mk({ color: tc.glow, emissive: tc.glow, emissiveIntensity: 2.0 }),
    crate: mk({ color: 0x8a6a3e, roughness: 0.9, flatShading: true }),
    crateBand: mk({ color: 0x4a3a26, roughness: 0.9 }),
    ember: mk({ color: 0x2a1a14, emissive: 0xff5a1a, emissiveIntensity: 0.0, roughness: 0.9, flatShading: true }),
    owned,
  };
}

function addMesh(parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

// ---------------------------------------------------------------------------
// Particle puffs (smoke / sparks / flames) — pooled sprites-as-meshes
// ---------------------------------------------------------------------------

interface Puff {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
  vel: THREE.Vector3;
  kind: 'smoke' | 'spark' | 'flame';
  active: boolean;
}

class PuffSystem {
  readonly group = new THREE.Group();
  private puffs: Puff[] = [];
  private smokeMat: THREE.MeshBasicMaterial;
  private sparkMat: THREE.MeshBasicMaterial;
  private flameMat: THREE.MeshBasicMaterial;
  private smokeGeo = new THREE.IcosahedronGeometry(0.35, 0);
  private sparkGeo = new THREE.TetrahedronGeometry(0.08, 0);
  private flameGeo = new THREE.ConeGeometry(0.32, 0.9, 5);
  smokeRate = 0; // puffs per second
  sparkRate = 0;
  flameRate = 0;
  smokeOrigin = new THREE.Vector3(0, 2.4, -0.5);
  flameOrigin = new THREE.Vector3(0, 1.2, 0);
  private acc = { smoke: 0, spark: 0, flame: 0 };

  constructor(poolSize = 36) {
    this.group.name = 'ConvoyFx';
    this.smokeMat = new THREE.MeshBasicMaterial({ color: 0x2b2b2e, transparent: true, opacity: 0.55, depthWrite: false });
    this.sparkMat = new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false });
    this.flameMat = new THREE.MeshBasicMaterial({ color: 0xff7a22, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
    for (let i = 0; i < poolSize; i++) {
      const kind: Puff['kind'] = i % 3 === 0 ? 'spark' : i % 3 === 1 ? 'flame' : 'smoke';
      const geo = kind === 'spark' ? this.sparkGeo : kind === 'flame' ? this.flameGeo : this.smokeGeo;
      const mat = kind === 'spark' ? this.sparkMat : kind === 'flame' ? this.flameMat : this.smokeMat;
      const m = new THREE.Mesh(geo, mat);
      m.visible = false;
      m.castShadow = false;
      this.group.add(m);
      this.puffs.push({ mesh: m, life: 0, maxLife: 1, vel: new THREE.Vector3(), kind, active: false });
    }
  }

  private spawn(kind: Puff['kind']): void {
    const p = this.puffs.find((q) => !q.active && q.kind === kind);
    if (!p) return;
    p.active = true;
    p.mesh.visible = true;
    const o = kind === 'flame' ? this.flameOrigin : this.smokeOrigin;
    p.mesh.position.set(o.x + (Math.random() - 0.5) * 0.8, o.y, o.z + (Math.random() - 0.5) * 1.2);
    if (kind === 'smoke') {
      p.maxLife = 1.6 + Math.random() * 0.8;
      p.vel.set((Math.random() - 0.5) * 0.4, 1.2 + Math.random() * 0.6, (Math.random() - 0.5) * 0.4 - 0.3);
      p.mesh.scale.setScalar(0.6);
    } else if (kind === 'spark') {
      p.maxLife = 0.35 + Math.random() * 0.3;
      p.vel.set((Math.random() - 0.5) * 3, 1.5 + Math.random() * 2, (Math.random() - 0.5) * 3);
      p.mesh.scale.setScalar(1);
    } else {
      p.maxLife = 0.45 + Math.random() * 0.35;
      p.mesh.position.y = o.y + Math.random() * 0.3;
      p.vel.set((Math.random() - 0.5) * 0.3, 1.6 + Math.random() * 0.8, (Math.random() - 0.5) * 0.3);
      p.mesh.scale.set(0.8 + Math.random() * 0.5, 1 + Math.random() * 0.8, 0.8 + Math.random() * 0.5);
    }
    p.life = p.maxLife;
  }

  update(dt: number): void {
    const rates: [Puff['kind'], number][] = [
      ['smoke', this.smokeRate],
      ['spark', this.sparkRate],
      ['flame', this.flameRate],
    ];
    for (const [kind, rate] of rates) {
      if (rate <= 0) continue;
      this.acc[kind] += dt * rate;
      while (this.acc[kind] >= 1) {
        this.acc[kind] -= 1;
        this.spawn(kind);
      }
    }
    for (const p of this.puffs) {
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        p.mesh.visible = false;
        continue;
      }
      const k = p.life / p.maxLife;
      p.mesh.position.addScaledVector(p.vel, dt);
      if (p.kind === 'smoke') {
        p.mesh.scale.setScalar(0.6 + (1 - k) * 1.6);
        p.mesh.rotation.y += dt;
      } else if (p.kind === 'spark') {
        p.vel.y -= 9 * dt;
      } else {
        p.mesh.scale.y = (1 + (1 - k)) * k + 0.2;
        p.mesh.rotation.y += dt * 4;
      }
    }
  }

  clear(): void {
    for (const p of this.puffs) {
      p.active = false;
      p.mesh.visible = false;
    }
  }

  dispose(): void {
    this.smokeGeo.dispose();
    this.sparkGeo.dispose();
    this.flameGeo.dispose();
    this.smokeMat.dispose();
    this.sparkMat.dispose();
    this.flameMat.dispose();
  }
}

// ---------------------------------------------------------------------------
// Vehicle construction
// ---------------------------------------------------------------------------

function makeWheel(mats: VehicleMaterials, radius: number, width: number): THREE.Group {
  const g = new THREE.Group();
  const tire = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, width, 12), mats.tire);
  tire.rotation.z = Math.PI / 2;
  tire.castShadow = true;
  g.add(tire);
  const rim = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.5, radius * 0.5, width + 0.04, 8), mats.rim);
  rim.rotation.z = Math.PI / 2;
  g.add(rim);
  // Tread lug so rotation reads from the iso camera.
  const lug = new THREE.Mesh(new THREE.BoxGeometry(width + 0.06, radius * 0.18, radius * 1.7), mats.dark);
  g.add(lug);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.18, radius * 0.18, width + 0.08, 6), mats.team);
  hub.rotation.z = Math.PI / 2;
  g.add(hub);
  g.userData.radius = radius;
  return g;
}

interface BuiltVehicle {
  body: THREE.Group;
  wheels: THREE.Group[];
  detachable: THREE.Object3D[]; // panels that tilt when damaged / blow off when destroyed
  cargo: THREE.Object3D[];
  headlights: THREE.Mesh[];
  beacon: THREE.Mesh;
  turretHead: THREE.Object3D | null;
  dims: { length: number; width: number; height: number };
  wheelRadius: number;
}

function buildArmoredTruck(mats: VehicleMaterials): BuiltVehicle {
  const body = new THREE.Group();
  body.name = 'ArmoredTruckBody';
  const wheels: THREE.Group[] = [];
  const detachable: THREE.Object3D[] = [];
  const cargo: THREE.Object3D[] = [];
  const headlights: THREE.Mesh[] = [];
  const wr = 0.62;

  // Chassis + belly armor
  addMesh(body, new THREE.BoxGeometry(2.3, 0.45, 6.4), mats.dark, 0, wr + 0.25, 0);
  // Rear armored payload bay
  addMesh(body, new THREE.BoxGeometry(2.6, 1.7, 3.9), mats.hull, 0, wr + 1.3, -1.15);
  // Sloped side armor skirts
  for (const sx of [-1, 1]) {
    const skirt = addMesh(body, new THREE.BoxGeometry(0.18, 0.9, 5.6), mats.armor, sx * 1.36, wr + 0.55, -0.2);
    skirt.rotation.z = sx * 0.12;
    // Team trim stripe
    addMesh(body, new THREE.BoxGeometry(0.06, 0.22, 3.7), mats.team, sx * 1.32, wr + 1.75, -1.15);
    // Side armor panel (detachable)
    const panel = addMesh(body, new THREE.BoxGeometry(0.1, 1.1, 2.2), mats.armor, sx * 1.34, wr + 1.25, -1.6);
    detachable.push(panel);
  }
  // Cab
  addMesh(body, new THREE.BoxGeometry(2.4, 1.5, 1.9), mats.armor, 0, wr + 1.2, 2.05);
  const windshield = addMesh(body, new THREE.BoxGeometry(2.0, 0.6, 0.08), mats.glass, 0, wr + 1.55, 3.0);
  windshield.rotation.x = -0.15;
  // Hood with sloped nose
  const hood = addMesh(body, new THREE.BoxGeometry(2.2, 0.7, 1.0), mats.hull, 0, wr + 0.75, 3.35);
  hood.rotation.x = 0.12;
  // Bull bar / ram
  addMesh(body, new THREE.BoxGeometry(2.6, 0.35, 0.25), mats.dark, 0, wr + 0.35, 3.95);
  for (const sx of [-1, 1]) addMesh(body, new THREE.BoxGeometry(0.18, 0.9, 0.18), mats.dark, sx * 0.9, wr + 0.55, 3.92);
  // Headlights
  for (const sx of [-1, 1]) {
    const hl = addMesh(body, new THREE.CylinderGeometry(0.17, 0.17, 0.1, 10), mats.headlight, sx * 0.75, wr + 0.95, 3.86);
    hl.rotation.x = Math.PI / 2;
    hl.castShadow = false;
    headlights.push(hl);
  }
  // Roof turret
  const turret = new THREE.Group();
  turret.position.set(0, wr + 2.15, -0.6);
  addMesh(turret, new THREE.CylinderGeometry(0.62, 0.72, 0.45, 8), mats.armor);
  const head = new THREE.Group();
  head.position.y = 0.45;
  addMesh(head, new THREE.BoxGeometry(0.8, 0.5, 0.9), mats.hull, 0, 0.2, 0);
  for (const sx of [-1, 1]) {
    const barrel = addMesh(head, new THREE.CylinderGeometry(0.08, 0.08, 1.3, 6), mats.dark, sx * 0.2, 0.22, 1.0);
    barrel.rotation.x = Math.PI / 2;
  }
  addMesh(head, new THREE.BoxGeometry(0.84, 0.12, 0.3), mats.team, 0, 0.47, -0.1);
  turret.add(head);
  body.add(turret);
  // Payload: shield cell + crates on roof rack
  addMesh(body, new THREE.BoxGeometry(2.2, 0.12, 3.4), mats.dark, 0, wr + 2.2, -1.3);
  const cell = addMesh(body, new THREE.OctahedronGeometry(0.45, 0), mats.teamGlow, 0, wr + 2.75, -2.2);
  cell.scale.y = 1.4;
  cargo.push(cell);
  for (const [cx, cz] of [[-0.65, -0.6], [0.65, -0.6]] as const) {
    const crate = new THREE.Group();
    addMesh(crate, new THREE.BoxGeometry(1.0, 0.8, 1.0), mats.crate);
    addMesh(crate, new THREE.BoxGeometry(1.04, 0.12, 1.04), mats.crateBand, 0, 0.1, 0);
    crate.position.set(cx, wr + 2.66, cz);
    body.add(crate);
    cargo.push(crate);
  }
  // Rear door + team emblem
  addMesh(body, new THREE.BoxGeometry(2.0, 1.3, 0.08), mats.armor, 0, wr + 1.25, -3.12);
  addMesh(body, new THREE.BoxGeometry(0.7, 0.7, 0.06), mats.team, 0, wr + 1.3, -3.18);
  // Exhaust stacks
  for (const sx of [-1, 1]) addMesh(body, new THREE.CylinderGeometry(0.1, 0.12, 1.3, 6), mats.dark, sx * 1.25, wr + 2.0, 1.05);
  // Status beacon
  const beacon = addMesh(body, new THREE.CylinderGeometry(0.14, 0.18, 0.28, 8), mats.beacon, 0.7, wr + 2.1, 2.2);
  beacon.castShadow = false;

  // Wheels: 6 (3 axles)
  for (const z of [2.3, -0.9, -2.3]) {
    for (const sx of [-1, 1]) {
      const w = makeWheel(mats, wr, 0.5);
      w.position.set(sx * 1.3, wr, z);
      body.add(w);
      wheels.push(w);
    }
  }
  return {
    body,
    wheels,
    detachable,
    cargo,
    headlights,
    beacon,
    turretHead: head,
    dims: { length: 8.0, width: 3.1, height: 3.9 },
    wheelRadius: wr,
  };
}

function buildSupplyConvoy(mats: VehicleMaterials): BuiltVehicle {
  const body = new THREE.Group();
  body.name = 'SupplyConvoyBody';
  const wheels: THREE.Group[] = [];
  const detachable: THREE.Object3D[] = [];
  const cargo: THREE.Object3D[] = [];
  const headlights: THREE.Mesh[] = [];
  const wr = 0.55;

  // Chassis
  addMesh(body, new THREE.BoxGeometry(2.1, 0.35, 6.8), mats.dark, 0, wr + 0.2, -0.1);
  // Cab (forward control)
  addMesh(body, new THREE.BoxGeometry(2.3, 1.7, 1.7), mats.hull, 0, wr + 1.2, 2.45);
  addMesh(body, new THREE.BoxGeometry(2.0, 0.7, 0.08), mats.glass, 0, wr + 1.55, 3.31);
  addMesh(body, new THREE.BoxGeometry(2.34, 0.18, 1.74), mats.team, 0, wr + 2.1, 2.45);
  for (const sx of [-1, 1]) {
    const hl = addMesh(body, new THREE.BoxGeometry(0.4, 0.22, 0.08), mats.headlight, sx * 0.75, wr + 0.75, 3.31);
    hl.castShadow = false;
    headlights.push(hl);
    // Mirrors
    addMesh(body, new THREE.BoxGeometry(0.08, 0.35, 0.18), mats.dark, sx * 1.3, wr + 1.7, 3.1);
  }
  addMesh(body, new THREE.BoxGeometry(2.4, 0.3, 0.2), mats.dark, 0, wr + 0.35, 3.35);
  // Flatbed
  addMesh(body, new THREE.BoxGeometry(2.5, 0.2, 4.6), mats.armor, 0, wr + 0.5, -1.2);
  for (const sx of [-1, 1]) {
    const rail = addMesh(body, new THREE.BoxGeometry(0.08, 0.45, 4.6), mats.team, sx * 1.25, wr + 0.8, -1.2);
    detachable.push(rail);
  }
  addMesh(body, new THREE.BoxGeometry(2.5, 0.45, 0.08), mats.team, 0, wr + 0.8, -3.5);
  // Cargo crates stacked
  const cratePositions: [number, number, number, number][] = [
    [-0.6, wr + 1.05, -0.2, 0],
    [0.6, wr + 1.05, -0.2, 0.1],
    [-0.6, wr + 1.05, -1.4, -0.05],
    [0.6, wr + 1.05, -1.4, 0],
    [0, wr + 1.9, -0.8, 0.3],
  ];
  for (const [x, y, z, ry] of cratePositions) {
    const crate = new THREE.Group();
    addMesh(crate, new THREE.BoxGeometry(1.05, 0.9, 1.05), mats.crate);
    addMesh(crate, new THREE.BoxGeometry(1.09, 0.12, 0.2), mats.crateBand);
    addMesh(crate, new THREE.BoxGeometry(0.2, 0.12, 1.09), mats.crateBand);
    crate.position.set(x, y, z);
    crate.rotation.y = ry;
    body.add(crate);
    cargo.push(crate);
  }
  // Fuel drums at rear
  for (const sx of [-1, 1]) {
    const drum = new THREE.Group();
    addMesh(drum, new THREE.CylinderGeometry(0.38, 0.38, 1.0, 10), mats.team, 0, 0, 0);
    addMesh(drum, new THREE.CylinderGeometry(0.4, 0.4, 0.08, 10), mats.dark, 0, 0.25, 0);
    addMesh(drum, new THREE.CylinderGeometry(0.4, 0.4, 0.08, 10), mats.dark, 0, -0.25, 0);
    drum.position.set(sx * 0.55, wr + 1.1, -2.75);
    body.add(drum);
    cargo.push(drum);
  }
  // Shield cell strapped on top
  const cell = addMesh(body, new THREE.OctahedronGeometry(0.32, 0), mats.teamGlow, 0, wr + 2.65, -0.8);
  cell.scale.y = 1.5;
  cargo.push(cell);
  // Status beacon on cab roof
  const beacon = addMesh(body, new THREE.CylinderGeometry(0.13, 0.16, 0.26, 8), mats.beacon, 0, wr + 2.32, 2.45);
  beacon.castShadow = false;
  // Exhaust
  addMesh(body, new THREE.CylinderGeometry(0.09, 0.1, 1.6, 6), mats.dark, -1.15, wr + 1.4, 1.6);

  for (const z of [2.4, -1.4, -2.6]) {
    for (const sx of [-1, 1]) {
      const w = makeWheel(mats, wr, 0.42);
      w.position.set(sx * 1.18, wr, z);
      body.add(w);
      wheels.push(w);
    }
  }
  return {
    body,
    wheels,
    detachable,
    cargo,
    headlights,
    beacon,
    turretHead: null,
    dims: { length: 7.2, width: 2.8, height: 3.4 },
    wheelRadius: wr,
  };
}

// ---------------------------------------------------------------------------
// Rig
// ---------------------------------------------------------------------------

interface SavedTransform {
  obj: THREE.Object3D;
  pos: THREE.Vector3;
  rot: THREE.Euler;
  visible: boolean;
}

export function createConvoyVehicle(options: ConvoyVehicleOptions = {}): ConvoyVehicleRig {
  const variant: ConvoyVariant = options.variant ?? 'armored_truck';
  let team = normalizeConvoyTeam(options.team ?? 'neutral');
  const mats = makeMaterials(team);
  const built = variant === 'supply_convoy' ? buildSupplyConvoy(mats) : buildArmoredTruck(mats);

  const group = new THREE.Group();
  group.name = `Convoy_${variant}`;
  const chassis = new THREE.Group();
  chassis.name = 'Chassis';
  chassis.add(built.body);
  group.add(chassis);
  group.scale.setScalar(options.scale ?? 1);
  group.userData.convoyVariant = variant;

  const fx = new PuffSystem();
  group.add(fx.group);
  fx.smokeOrigin.set(variant === 'supply_convoy' ? -1.15 : 1.25, built.dims.height * 0.75, variant === 'supply_convoy' ? 1.6 : 1.05);
  fx.flameOrigin.set(0, 1.0, -0.6);

  // Debris group (blown-off wheel / cargo) shown only when destroyed.
  const debris = new THREE.Group();
  debris.name = 'WreckDebris';
  debris.visible = false;
  group.add(debris);
  const debrisWheel = makeWheel(mats, built.wheelRadius, 0.45);
  debrisWheel.position.set(built.dims.width * 0.75, built.wheelRadius * 0.45, built.dims.length * 0.35);
  debrisWheel.rotation.x = Math.PI / 2;
  debris.add(debrisWheel);
  const debrisCrate = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.7, 0.9), mats.crate);
  debrisCrate.position.set(-built.dims.width * 0.7, 0.3, -built.dims.length * 0.42);
  debrisCrate.rotation.set(0.2, 0.6, 0.35);
  debrisCrate.castShadow = true;
  debris.add(debrisCrate);
  const debrisPanel = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.0, 1.8), mats.armor);
  debrisPanel.position.set(built.dims.width * 0.8, 0.12, -built.dims.length * 0.2);
  debrisPanel.rotation.set(0, 0.4, 0.1);
  debris.add(debrisPanel);

  const saved: SavedTransform[] = [];
  const remember = (o: THREE.Object3D): void => {
    saved.push({ obj: o, pos: o.position.clone(), rot: o.rotation.clone(), visible: o.visible });
  };
  remember(chassis);
  built.wheels.forEach(remember);
  built.detachable.forEach(remember);
  built.cargo.forEach(remember);

  const baseColors = {
    hull: mats.hull.color.clone(),
    armor: mats.armor.color.clone(),
    crate: mats.crate.color.clone(),
    team: mats.team.color.clone(),
  };

  let state: ConvoyVisualState = 'intact';
  let time = Math.random() * 10;
  let glbRoot: THREE.Object3D | null = null;

  const restore = (): void => {
    for (const s of saved) {
      s.obj.position.copy(s.pos);
      s.obj.rotation.copy(s.rot);
      s.obj.visible = s.visible;
    }
    mats.hull.color.copy(baseColors.hull);
    mats.armor.color.copy(baseColors.armor);
    mats.crate.color.copy(baseColors.crate);
    mats.team.color.copy(baseColors.team);
    mats.ember.emissiveIntensity = 0;
    debris.visible = false;
    fx.clear();
  };

  const applyState = (next: ConvoyVisualState): void => {
    restore();
    state = next;
    group.userData.convoyState = next;
    if (next === 'intact') {
      fx.smokeRate = 0;
      fx.sparkRate = 0;
      fx.flameRate = 0;
      mats.headlight.emissiveIntensity = 2.2;
      mats.beacon.emissiveIntensity = 2.0;
    } else if (next === 'damaged') {
      // Scorched plates, tilted sparking armor panel, flickering lights.
      mats.hull.color.copy(baseColors.hull).multiplyScalar(0.55);
      mats.armor.color.copy(baseColors.armor).multiplyScalar(0.6);
      mats.crate.color.copy(baseColors.crate).multiplyScalar(0.7);
      mats.team.color.copy(baseColors.team).multiplyScalar(0.75);
      built.detachable.forEach((p, i) => {
        p.rotation.z += (i % 2 === 0 ? 1 : -1) * 0.45;
        p.rotation.x += 0.15;
        p.position.x += Math.sign(p.position.x || 1) * 0.12;
      });
      if (built.cargo.length > 1) built.cargo[1].rotation.z += 0.25;
      chassis.rotation.z = 0.03;
      fx.smokeRate = 5;
      fx.sparkRate = 6;
      fx.flameRate = 0;
    } else {
      // Burning wreck: collapsed, tilted, charred, debris, flames.
      mats.hull.color.setHex(0x1e1b1a);
      mats.armor.color.setHex(0x262220);
      mats.crate.color.setHex(0x2a211a);
      mats.team.color.copy(baseColors.team).multiplyScalar(0.35);
      chassis.rotation.z = 0.16;
      chassis.rotation.x = -0.06;
      chassis.position.y = -0.18;
      built.wheels.forEach((w, i) => {
        if (i === 1) w.visible = false; // blown-off wheel -> debris
        else w.position.y -= 0.12;
      });
      built.detachable.forEach((p) => {
        p.visible = false;
      });
      built.cargo.forEach((c, i) => {
        if (i % 2 === 0) {
          c.rotation.z += 0.6 * (i % 4 === 0 ? 1 : -1);
          c.position.y -= 0.25;
        } else {
          c.visible = false;
        }
      });
      debris.visible = true;
      fx.smokeRate = 9;
      fx.sparkRate = 2;
      fx.flameRate = 14;
      fx.smokeOrigin.set(0, 2.0, -0.4);
      mats.headlight.emissiveIntensity = 0;
    }
  };

  const applyTeam = (t: ConvoyTeam): void => {
    team = normalizeConvoyTeam(t);
    const tc = CONVOY_TEAM_COLORS[team];
    baseColors.team.setHex(tc.primary);
    mats.teamGlow.color.setHex(tc.glow);
    mats.teamGlow.emissive.setHex(tc.glow);
    mats.beacon.color.setHex(tc.glow);
    mats.beacon.emissive.setHex(tc.glow);
    applyState(state);
  };

  // ---- Pop-out roof hatch & armored gunman (mounted on chassis roof, visible over both procedural & GLB hulls)
  const gunnerMount = new THREE.Group();
  gunnerMount.name = 'ConvoyRoofGunnerMount';
  gunnerMount.position.set(0, built.dims.height - 0.15, 0.35);
  chassis.add(gunnerMount);

  const hatchRing = new THREE.Mesh(
    new THREE.CylinderGeometry(0.68, 0.74, 0.16, 16),
    mats.armor,
  );
  hatchRing.castShadow = true;
  gunnerMount.add(hatchRing);

  const hatchPivot = new THREE.Group();
  hatchPivot.name = 'ConvoyRoofHatchPivot';
  hatchPivot.position.set(0, 0.08, -0.62);
  const hatchLid = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.09, 16), mats.team);
  hatchLid.position.set(0, 0.04, 0.62);
  hatchLid.castShadow = true;
  hatchPivot.add(hatchLid);
  gunnerMount.add(hatchPivot);

  const gunnerYawGroup = new THREE.Group();
  gunnerYawGroup.name = 'ConvoyRoofGunnerYaw';
  gunnerMount.add(gunnerYawGroup);

  const gunnerBody = new THREE.Group();
  gunnerBody.name = 'ConvoyRoofGunner';
  gunnerBody.visible = false;
  gunnerYawGroup.add(gunnerBody);

  // Armored torso + shoulder pauldrons
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.68, 0.42), mats.armor);
  torso.position.set(0, 0.34, 0);
  torso.castShadow = true;
  gunnerBody.add(torso);

  const chestPlate = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.38, 0.46), mats.team);
  chestPlate.position.set(0, 0.42, 0.01);
  gunnerBody.add(chestPlate);

  for (const sx of [-0.38, 0.38]) {
    const pauldron = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.24, 0.36), mats.team);
    pauldron.position.set(sx, 0.56, 0);
    gunnerBody.add(pauldron);
  }

  // Helmet + glowing visor
  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.24, 14, 12), mats.armor);
  helmet.position.set(0, 0.88, 0.02);
  helmet.castShadow = true;
  gunnerBody.add(helmet);

  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.11, 0.16), mats.teamGlow);
  visor.position.set(0, 0.89, 0.18);
  gunnerBody.add(visor);

  // Twin-barrel heavy homing plasma rifle (recoils along -Z on fire)
  const weaponGroup = new THREE.Group();
  weaponGroup.name = 'ConvoyGunnerRifle';
  weaponGroup.position.set(0.24, 0.52, 0.38);
  const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.22, 0.78), mats.dark);
  receiver.position.set(0, 0, 0.2);
  weaponGroup.add(receiver);

  for (const bx of [-0.055, 0.055]) {
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.044, 0.92, 10), mats.rim);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(bx, 0.02, 0.78);
    weaponGroup.add(barrel);
  }
  const muzzleGlow = new THREE.Mesh(
    new THREE.SphereGeometry(0.24, 10, 10),
    new THREE.MeshBasicMaterial({ color: CONVOY_TEAM_COLORS[team].glow, transparent: true, opacity: 0.9 }),
  );
  muzzleGlow.position.set(0, 0.02, 1.3);
  muzzleGlow.visible = false;
  weaponGroup.add(muzzleGlow);
  gunnerBody.add(weaponGroup);

  const setGunner = (extend: number, localYaw: number, recoil: number, alert: boolean): void => {
    const e = Math.max(0, Math.min(1, state === 'destroyed' ? 0 : extend));
    hatchPivot.rotation.x = -e * 1.85; // lid swings open ~106 deg
    gunnerBody.visible = e > 0.03;
    gunnerBody.position.y = -0.85 + e * 0.92;
    gunnerYawGroup.rotation.y = localYaw;
    weaponGroup.position.z = 0.38 - Math.max(0, Math.min(1, recoil)) * 0.26;
    muzzleGlow.visible = recoil > 0.45 && e > 0.5;
    if (muzzleGlow.visible) {
      muzzleGlow.scale.setScalar(0.6 + recoil * 1.1);
    }
    if (state !== 'destroyed') {
      mats.beacon.emissiveIntensity = alert ? 2.8 + Math.sin(time * 12) * 0.8 : 1.3 + Math.sin(time * 3) * 0.3;
    }
  };

  applyState(options.state ?? 'intact');

  const rig: ConvoyVehicleRig = {
    group,
    variant,
    get state() {
      return state;
    },
    get team() {
      return team;
    },
    wheels: built.wheels,
    dimensions: built.dims,
    setState: (s) => {
      if (s !== state) applyState(s);
    },
    setTeam: applyTeam,
    setGunner,
    update: (dt, speed = 0) => {
      time += dt;
      if (state !== 'destroyed') {
        const dRot = (speed * dt) / built.wheelRadius;
        for (const w of built.wheels) w.rotation.x += dRot;
      }
      if (built.turretHead && state !== 'destroyed') built.turretHead.rotation.y += dt * 0.35;
      if (state === 'intact') {
        mats.beacon.emissiveIntensity = 1.6 + Math.sin(time * 4) * 0.6;
      } else if (state === 'damaged') {
        // Flickering warning lights.
        const flick = Math.sin(time * 17) * Math.sin(time * 7.3);
        mats.beacon.emissiveIntensity = flick > 0.1 ? 2.6 : 0.3;
        mats.headlight.emissiveIntensity = flick > -0.3 ? 1.4 : 0.2;
        chassis.position.y = Math.sin(time * 23) * 0.008; // engine shudder
      } else {
        mats.beacon.emissiveIntensity = 0;
        mats.ember.emissiveIntensity = 1.5 + Math.sin(time * 9) * 0.6;
        // Flame flicker on team glow core -> ember core
        mats.teamGlow.emissive.setHex(0xff6a1a);
        mats.teamGlow.emissiveIntensity = 1.6 + Math.sin(time * 11) * 0.8;
      }
      fx.update(dt);
    },
    applyGlb: (scene) => {
      if (glbRoot) glbRoot.removeFromParent();
      built.body.visible = false;
      const wrapper = new THREE.Group();
      wrapper.name = 'GlbSwap';
      wrapper.add(scene);
      const box = new THREE.Box3().setFromObject(scene);
      const size = new THREE.Vector3();
      box.getSize(size);
      const center = new THREE.Vector3();
      box.getCenter(center);
      const longest = Math.max(size.x, size.z);
      if (longest > 1e-4) {
        const s = built.dims.length / longest;
        scene.scale.multiplyScalar(s);
        scene.position.set(-center.x * s, -box.min.y * s, -center.z * s);
      }
      chassis.add(wrapper);
      glbRoot = wrapper;
      const glbBox = new THREE.Box3().setFromObject(wrapper);
      if (Number.isFinite(glbBox.max.y) && glbBox.max.y > 0.8) {
        gunnerMount.position.y = glbBox.max.y - 0.12;
      }
    },
    dispose: () => {
      group.traverse((o) => {
        const m = o as THREE.Mesh;
        if ((m as unknown as { isMesh?: boolean }).isMesh) m.geometry?.dispose();
      });
      for (const m of mats.owned) m.dispose();
      fx.dispose();
      group.removeFromParent();
    },
  };
  return rig;
}

export function createArmoredTruck(team: ConvoyTeam = 'neutral', state: ConvoyVisualState = 'intact'): ConvoyVehicleRig {
  return createConvoyVehicle({ variant: 'armored_truck', team, state });
}

export function createSupplyConvoy(team: ConvoyTeam = 'neutral', state: ConvoyVisualState = 'intact'): ConvoyVehicleRig {
  return createConvoyVehicle({ variant: 'supply_convoy', team, state });
}

/** Map gameplay ConvoyType ('supply' | 'tanker' | 'siege') to a visual variant. */
export function convoyVariantForType(type: 'supply' | 'tanker' | 'siege'): ConvoyVariant {
  return type === 'siege' ? 'armored_truck' : 'supply_convoy';
}

/** Map convoy HP fraction (0..1) to a visual damage state. */
export function convoyStateForHp(hp: number, maxHp: number, alive = true): ConvoyVisualState {
  if (!alive || hp <= 0) return 'destroyed';
  return hp / Math.max(1, maxHp) < 0.5 ? 'damaged' : 'intact';
}
