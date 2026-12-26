import * as THREE from 'three';

export interface VfxVector {
  readonly x: number;
  readonly y?: number;
  readonly z: number;
}
export type VfxColor = THREE.ColorRepresentation;

export interface VfxOptions {
  /** Approximate maximum number of simultaneous pooled visual elements. */
  capacity?: number;
  onProjectileComplete?: (id: number, position: THREE.Vector3) => void;
}

type Kind = 'glow' | 'ring' | 'disc' | 'slash' | 'beam' | 'debris' | 'smoke' | 'spark';
type Motion = 'static' | 'burst' | 'rise' | 'projectile' | 'trail' | 'beam' | 'slash';

interface Particle {
  active: boolean;
  serial: number;
  kind: Kind;
  motion: Motion;
  mesh: THREE.Mesh;
  material: THREE.MeshBasicMaterial | THREE.ShaderMaterial;
  age: number;
  delay: number;
  duration: number;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  start: THREE.Vector3;
  end: THREE.Vector3;
  scaleStart: THREE.Vector3;
  scaleEnd: THREE.Vector3;
  opacity: number;
  gravity: number;
  drag: number;
  spin: number;
  parent: number;
  trailIndex: number;
  id: number;
}

const UP = new THREE.Vector3(0, 1, 0);

function makeSlashGeometry(): THREE.BufferGeometry {
  const segments = 64;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i <= segments; i++) {
    const u = i / segments;
    const a = (u - .5) * Math.PI * 2;
    for (let j = 0; j <= 1; j++) {
      const r = j === 0 ? .35 : 1;
      positions.push(Math.cos(a) * r, 0, Math.sin(a) * r);
      uvs.push(u, j);
    }
    if (i < segments) {
      const n = i * 2;
      indices.push(n, n + 1, n + 2, n + 1, n + 3, n + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(indices);
  g.computeBoundingSphere();
  return g;
}

const slashVertex = [
  'varying vec2 vUv;',
  'void main() {',
  '  vUv = uv;',
  '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
  '}'
].join('\n');

const slashFragment = [
  'uniform vec3 color;',
  'uniform float opacity;',
  'uniform float arc;',
  'uniform float progress;',
  'varying vec2 vUv;',
  'void main() {',
  '  float angle = (vUv.x - 0.5) * 6.28318530718;',
  '  float halfArc = arc * 0.5;',
  '  if (abs(angle) > halfArc) discard;',
  '  float t = clamp((angle + halfArc) / max(arc, 0.0001), 0.0, 1.0);',
  '  float taper = sin(t * 3.14159265359);',
  '  float inner = 1.0 - taper * 0.65;',
  '  float radius = mix(0.35, 1.0, vUv.y);',
  '  if (radius < inner) discard;',
  '  float edge = smoothstep(inner, 0.96, radius);',
  '  float sweep = 1.0 - smoothstep(progress * 1.5 + 0.15, progress * 1.5 + 0.3, t);',
  '  float alpha = opacity * taper * (0.25 + 0.75 * edge) * sweep;',
  '  vec3 c = mix(color, vec3(1.0), edge * edge * 0.65);',
  '  gl_FragColor = vec4(c, alpha);',
  '  #include <tonemapping_fragment>',
  '  #include <colorspace_fragment>',
  '}'
].join('\n');

export class VfxSystem {
  readonly group = new THREE.Group();
  private scene: THREE.Scene;
  private options: VfxOptions;
  private particles: Particle[] = [];
  private pools: Record<Kind, Particle[]> = {
    glow: [], ring: [], disc: [], slash: [], beam: [], debris: [], smoke: [], spark: []
  };
  private cursors: Record<Kind, number> = {
    glow: 0, ring: 0, disc: 0, slash: 0, beam: 0, debris: 0, smoke: 0, spark: 0
  };
  private geometries: THREE.BufferGeometry[] = [];
  private byId = new Map<number, Particle>();
  private nextId = 1;
  private serial = 0;
  private disposed = false;
  private tmpA = new THREE.Vector3();
  private tmpB = new THREE.Vector3();

  constructor(scene: THREE.Scene, options: VfxOptions = {}) {
    this.scene = scene;
    this.options = options;
    this.group.name = 'ConvoyRift.VFX';
    scene.add(this.group);

    const sphere = this.keep(new THREE.SphereGeometry(1, 12, 8));
    const ring = this.keep(new THREE.RingGeometry(.86, 1, 64));
    ring.rotateX(-Math.PI / 2);
    const disc = this.keep(new THREE.CircleGeometry(1, 48));
    disc.rotateX(-Math.PI / 2);
    const slash = this.keep(makeSlashGeometry());
    const beam = this.keep(new THREE.CylinderGeometry(1, 1, 1, 10, 1, true));
    const debris = this.keep(new THREE.TetrahedronGeometry(1, 0));
    const smoke = this.keep(new THREE.IcosahedronGeometry(1, 1));
    const spark = this.keep(new THREE.OctahedronGeometry(1, 0));

    const capacity = Math.max(64, Math.min(2048, Math.floor(options.capacity ?? 480)));
    const weights: [Kind, THREE.BufferGeometry, number][] = [
      ['glow', sphere, .20], ['ring', ring, .12], ['disc', disc, .06],
      ['slash', slash, .06], ['beam', beam, .06], ['debris', debris, .12],
      ['smoke', smoke, .12], ['spark', spark, .26]
    ];
    for (const [kind, geometry, weight] of weights) {
      const count = Math.max(4, Math.floor(capacity * weight));
      for (let i = 0; i < count; i++) {
        let material: THREE.MeshBasicMaterial | THREE.ShaderMaterial;
        if (kind === 'slash') {
          material = new THREE.ShaderMaterial({
            uniforms: {
              color: { value: new THREE.Color(0xffffff) },
              opacity: { value: 1 },
              arc: { value: Math.PI * .75 },
              progress: { value: 0 }
            },
            vertexShader: slashVertex,
            fragmentShader: slashFragment,
            transparent: true,
            depthWrite: false,
            side: THREE.DoubleSide,
            blending: THREE.AdditiveBlending
          });
        } else {
          const solid = kind === 'smoke' || kind === 'debris';
          material = new THREE.MeshBasicMaterial({
            color: 0xffffff,
            transparent: true,
            opacity: 1,
            depthWrite: false,
            side: THREE.DoubleSide,
            blending: solid ? THREE.NormalBlending : THREE.AdditiveBlending,
            toneMapped: solid
          });
        }
        const mesh = new THREE.Mesh(geometry, material);
        mesh.visible = false;
        mesh.renderOrder = kind === 'smoke' || kind === 'debris' ? 8 : 10;
        this.group.add(mesh);
        const p: Particle = {
          active: false, serial: 0, kind, motion: 'static', mesh, material,
          age: 0, delay: 0, duration: 1,
          position: new THREE.Vector3(), velocity: new THREE.Vector3(),
          start: new THREE.Vector3(), end: new THREE.Vector3(),
          scaleStart: new THREE.Vector3(1, 1, 1), scaleEnd: new THREE.Vector3(1, 1, 1),
          opacity: 1, gravity: 0, drag: 0, spin: 0, parent: 0, trailIndex: 0, id: 0
        };
        this.particles.push(p);
        this.pools[kind].push(p);
      }
    }
  }

  private keep<T extends THREE.BufferGeometry>(geometry: T): T {
    this.geometries.push(geometry);
    return geometry;
  }

  private acquire(kind: Kind, pos: VfxVector, color: VfxColor, duration: number, opacity = 1): Particle | null {
    if (this.disposed) return null;
    const pool = this.pools[kind];
    let chosen: Particle | null = null;
    let oldest: Particle = pool[0];
    const cursor = this.cursors[kind];
    for (let n = 0; n < pool.length; n++) {
      const index = (cursor + n) % pool.length;
      const p = pool[index];
      if (!p.active) {
        chosen = p;
        this.cursors[kind] = (index + 1) % pool.length;
        break;
      }
      if (p.serial < oldest.serial) oldest = p;
    }
    if (!chosen) {
      chosen = oldest;
      this.release(chosen);
    }
    const p = chosen;
    p.active = true;
    p.serial = ++this.serial;
    p.id = this.nextId++;
    p.age = 0;
    p.delay = 0;
    p.duration = Math.max(.01, duration);
    p.motion = 'static';
    p.position.set(pos.x, pos.y ?? 0, pos.z);
    p.velocity.set(0, 0, 0);
    p.start.copy(p.position);
    p.end.copy(p.position);
    p.scaleStart.set(1, 1, 1);
    p.scaleEnd.set(1, 1, 1);
    p.opacity = opacity;
    p.gravity = 0;
    p.drag = 0;
    p.spin = 0;
    p.parent = 0;
    p.trailIndex = 0;
    p.mesh.position.copy(p.position);
    p.mesh.quaternion.identity();
    p.mesh.scale.set(1, 1, 1);
    p.mesh.visible = true;
    if (p.material instanceof THREE.ShaderMaterial) {
      p.material.uniforms.color.value.set(color);
      p.material.uniforms.opacity.value = opacity;
      p.material.uniforms.progress.value = 0;
    } else {
      p.material.color.set(color);
      p.material.opacity = opacity;
    }
    return p;
  }

  private release(p: Particle): void {
    if (p.motion === 'projectile') this.byId.delete(p.id);
    p.active = false;
    p.mesh.visible = false;
  }

  private setScale(p: Particle, a: number, b: number): void {
    p.scaleStart.setScalar(a);
    p.scaleEnd.setScalar(b);
    p.mesh.scale.copy(p.scaleStart);
  }

  private flash(pos: VfxVector, color: VfxColor, size: number, duration: number, delay = 0): void {
    const p = this.acquire('glow', pos, color, duration, .9);
    if (!p) return;
    this.setScale(p, size * .45, size);
    p.delay = delay;
    p.mesh.visible = delay <= 0;
  }

  private ring(pos: VfxVector, color: VfxColor, from: number, to: number, duration: number, delay = 0, opacity = .9): void {
    const p = this.acquire('ring', pos, color, duration, opacity);
    if (!p) return;
    p.position.y += .08;
    p.mesh.position.copy(p.position);
    this.setScale(p, from, to);
    p.delay = delay;
    p.mesh.visible = delay <= 0;
  }

  /** Crescent slash. arcAngle is in radians; values above 2π are treated as degrees. */
  spawnWeaponSwing(origin: VfxVector, direction: VfxVector, color: VfxColor, radius = 2.5, arcAngle = Math.PI * .75): void {
    const p = this.acquire('slash', origin, color, .32, 1);
    if (!p) return;
    p.motion = 'slash';
    if (origin.y === undefined || origin.y === 0) p.position.y += 1;
    p.mesh.position.copy(p.position);
    const angle = Math.atan2(direction.z, direction.x);
    p.mesh.rotation.y = -angle;
    p.spin = -angle;
    const arc = arcAngle > Math.PI * 2 ? THREE.MathUtils.degToRad(arcAngle) : arcAngle;
    (p.material as THREE.ShaderMaterial).uniforms.arc.value = THREE.MathUtils.clamp(Math.abs(arc), .1, Math.PI * 2);
    this.setScale(p, radius * .75, radius * 1.1);
  }

  /** Returns a handle that can be used with setProjectileTarget() or removeProjectile(). */
  spawnProjectile(start: VfxVector, end: VfxVector, color: VfxColor, speed = 22, radius = .28): number {
    const sx = start.x, sy = start.y ?? 1, sz = start.z;
    const ex = end.x, ey = end.y ?? 1, ez = end.z;
    const distance = Math.hypot(ex - sx, ey - sy, ez - sz);
    const duration = distance / Math.max(.1, speed);
    this.tmpA.set(sx, sy, sz);
    const p = this.acquire('glow', this.tmpA, color, Math.max(.01, duration), 1);
    if (!p) return 0;
    p.motion = 'projectile';
    p.start.set(sx, sy, sz);
    p.end.set(ex, ey, ez);
    this.setScale(p, radius, radius);
    this.byId.set(p.id, p);
    const id = p.id;
    for (let i = 0; i < 5; i++) {
      const t = this.acquire(i === 0 ? 'glow' : 'spark', p.position, i === 0 ? 0xffffff : color,
        Math.max(.01, duration) + .02, i === 0 ? 1 : .7 - i * .1);
      if (!t) break;
      t.motion = 'trail';
      t.parent = id;
      t.trailIndex = i;
      const size = radius * (i === 0 ? .5 : .8 - i * .12);
      this.setScale(t, size, size);
    }
    return id;
  }

  setProjectileTarget(id: number, target: VfxVector): void {
    const p = this.byId.get(id);
    if (p && p.active) p.end.set(target.x, target.y ?? 1, target.z);
  }

  removeProjectile(id: number): void {
    const p = this.byId.get(id);
    if (p) this.release(p);
  }

  spawnAoERing(position: VfxVector, radius: number, color: VfxColor, duration = 1): void {
    const d = Math.max(.05, duration);
    const disc = this.acquire('disc', position, color, d, .2);
    if (disc) {
      disc.position.y += .05;
      disc.mesh.position.copy(disc.position);
      this.setScale(disc, radius * .15, radius);
    }
    this.ring(position, color, radius, radius, d, 0, .65);
    this.ring(position, color, radius * .12, radius, d * .75, 0, 1);
    this.ring(position, color, radius * .1, radius * .8, d * .6, d * .2, .55);
  }

  spawnTurretBeam(from: VfxVector, to: VfxVector, color: VfxColor, duration = .35): void {
    this.tmpA.set(from.x, from.y ?? 3, from.z);
    this.tmpB.set(to.x, to.y ?? 1, to.z);
    const length = this.tmpA.distanceTo(this.tmpB);
    if (length < .0001) {
      this.flash(this.tmpB, color, .8, duration);
      return;
    }
    for (let i = 0; i < 2; i++) {
      this.tmpA.set(from.x, from.y ?? 3, from.z);
      this.tmpB.set(to.x, to.y ?? 1, to.z);
      const p = this.acquire('beam', this.tmpA, i === 0 ? color : 0xffffff, duration, i === 0 ? .55 : 1);
      if (!p) continue;
      p.motion = 'beam';
      p.position.addVectors(this.tmpA, this.tmpB).multiplyScalar(.5);
      p.mesh.position.copy(p.position);
      this.tmpB.sub(this.tmpA).normalize();
      p.mesh.quaternion.setFromUnitVectors(UP, this.tmpB);
      const width = i === 0 ? .32 : .1;
      p.scaleStart.set(width, length, width);
      p.scaleEnd.set(width * .25, length, width * .25);
      p.mesh.scale.copy(p.scaleStart);
    }
    this.tmpA.set(from.x, from.y ?? 3, from.z);
    this.flash(this.tmpA, color, .65, duration * .7);
    this.tmpB.set(to.x, to.y ?? 1, to.z);
    this.flash(this.tmpB, color, 1.25, duration);
    this.flash(this.tmpB, 0xffffff, .65, duration * .6);
    this.burst(this.tmpB, color, 6, 4, .12, .35);
  }

  spawnMonsterStomp(position: VfxVector, radius = 5, color: VfxColor = 0xc89b62): void {
    this.ring(position, color, .3, radius, .65, 0, 1);
    this.ring(position, color, .2, radius * .72, .5, .1, .8);
    this.ring(position, 0xffe0a3, .1, radius * 1.12, .8, .18, .45);
    const disc = this.acquire('disc', position, color, .4, .3);
    if (disc) {
      disc.position.y += .06;
      disc.mesh.position.copy(disc.position);
      this.setScale(disc, radius * .3, radius);
    }
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2 + Math.random() * .25;
      const d = radius * (.2 + Math.random() * .65);
      this.tmpA.set(position.x + Math.cos(a) * d, (position.y ?? 0) + .15, position.z + Math.sin(a) * d);
      const p = this.acquire('debris', this.tmpA, i % 3 === 0 ? color : 0x756451, .75 + Math.random() * .4, 1);
      if (!p) continue;
      p.motion = 'burst';
      p.velocity.set(Math.cos(a) * (1.5 + Math.random() * 3), 4 + Math.random() * 4, Math.sin(a) * (1.5 + Math.random() * 3));
      p.gravity = 15;
      p.spin = 5 + Math.random() * 6;
      this.setScale(p, .18 + Math.random() * .25, .06);
    }
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * Math.PI * 2;
      this.tmpA.set(position.x + Math.cos(a) * radius * .5, (position.y ?? 0) + .3, position.z + Math.sin(a) * radius * .5);
      const p = this.acquire('smoke', this.tmpA, 0x756b5b, .9, .32);
      if (!p) continue;
      p.motion = 'rise';
      p.velocity.set(Math.cos(a) * 1.8, .8, Math.sin(a) * 1.8);
      this.setScale(p, .4, 1.3);
    }
  }

  spawnTruckExplosion(position: VfxVector, scale = 1): void {
    const s = Math.max(.1, scale);
    const x = position.x, y = (position.y ?? 0) + s, z = position.z;
    const c = this.tmpA.set(x, y, z);
    this.flash(c, 0xfff4cc, 3.8 * s, .22);
    this.flash(c, 0xff9f1c, 5 * s, .45);
    this.ring(position, 0xffb347, .4 * s, 7.5 * s, .75, 0, 1);
    this.ring(position, 0xff5a1f, .3 * s, 5 * s, .55, .16, .8);

    for (let i = 0; i < 9; i++) {
      const a = i * 2.39996;
      const d = i === 0 ? 0 : (.6 + Math.random() * 1.3) * s;
      c.set(x + Math.cos(a) * d, y + Math.random() * .8 * s, z + Math.sin(a) * d);
      const color = i % 3 === 0 ? 0xffd166 : i % 3 === 1 ? 0xff8a1c : 0xf04420;
      const p = this.acquire('glow', c, color, .65 + Math.random() * .4, .85);
      if (!p) continue;
      p.motion = 'rise';
      p.delay = i === 0 ? 0 : .04 + i * .035;
      p.mesh.visible = p.delay === 0;
      p.velocity.set(Math.cos(a) * 1.5 * s, (1.5 + Math.random() * 2) * s, Math.sin(a) * 1.5 * s);
      this.setScale(p, .6 * s, (1.8 + Math.random() * 1.3) * s);
    }

    for (let i = 0; i < 24; i++) {
      c.set(x, y, z);
      const p = this.acquire('spark', c, i % 2 ? 0xffb02e : 0xff5e1a, .7 + Math.random() * .8, 1);
      if (!p) continue;
      const a = Math.random() * Math.PI * 2;
      const speed = (3 + Math.random() * 7) * s;
      p.motion = 'burst';
      p.velocity.set(Math.cos(a) * speed, (3 + Math.random() * 7) * s, Math.sin(a) * speed);
      p.gravity = 12 * s;
      p.drag = .6;
      this.setScale(p, (.1 + Math.random() * .13) * s, .02 * s);
    }
    for (let i = 0; i < 10; i++) {
      c.set(x, y, z);
      const p = this.acquire('debris', c, i % 2 ? 0x3b3530 : 0x6c6256, 1.1 + Math.random() * .5, 1);
      if (!p) continue;
      const a = Math.random() * Math.PI * 2;
      p.motion = 'burst';
      p.velocity.set(Math.cos(a) * 4 * s, (4 + Math.random() * 5) * s, Math.sin(a) * 4 * s);
      p.gravity = 14 * s;
      p.spin = 8;
      this.setScale(p, (.2 + Math.random() * .25) * s, .08 * s);
    }
    for (let i = 0; i < 12; i++) {
      const a = i * 2.39996;
      c.set(x + Math.cos(a) * s, y + .4 * s, z + Math.sin(a) * s);
      const p = this.acquire('smoke', c, i % 2 ? 0x302e30 : 0x484344, 1.5 + Math.random() * .9, .48);
      if (!p) continue;
      p.motion = 'rise';
      p.delay = .18 + i * .045;
      p.mesh.visible = false;
      p.velocity.set(Math.cos(a) * 1.1 * s, (1.5 + Math.random() * 1.5) * s, Math.sin(a) * 1.1 * s);
      this.setScale(p, .7 * s, (2.2 + Math.random()) * s);
    }
  }

  spawnHitSpark(position: VfxVector, color: VfxColor): void {
    this.flash(position, color, .65, .16);
    this.burst(position, color, 8, 5, .1, .3);
  }

  spawnLevelUp(position: VfxVector): void {
    this.ring(position, 0xf0d58c, .4, 2.8, 1.1);
    this.ring(position, 0x0ac8b9, .3, 2, .9, .15, .8);
    for (let i = 0; i < 18; i++) {
      const a = i / 18 * Math.PI * 2;
      const r = .6 + (i % 3) * .25;
      this.tmpA.set(position.x + Math.cos(a) * r, (position.y ?? 0) + .2, position.z + Math.sin(a) * r);
      const p = this.acquire('spark', this.tmpA, i % 2 ? 0xf0d58c : 0x0ac8b9, 1 + (i % 4) * .12, 1);
      if (!p) continue;
      p.motion = 'rise';
      p.velocity.set(0, 2 + (i % 5) * .45, 0);
      p.delay = (i % 6) * .04;
      this.setScale(p, .13, .02);
    }
    const beam = this.acquire('beam', position, 0xf0d58c, 1, .3);
    if (beam) {
      beam.position.y += 1.5;
      beam.mesh.position.copy(beam.position);
      beam.scaleStart.set(.8, 3, .8);
      beam.scaleEnd.set(.1, 4, .1);
      beam.mesh.scale.copy(beam.scaleStart);
    }
  }

  private burst(pos: VfxVector, color: VfxColor, count: number, speed: number, size: number, duration: number): void {
    const x = pos.x, y = pos.y ?? 0, z = pos.z;
    for (let i = 0; i < count; i++) {
      this.tmpA.set(x, y, z);
      const p = this.acquire('spark', this.tmpA, color, duration * (.7 + Math.random() * .5), 1);
      if (!p) continue;
      const a = Math.random() * Math.PI * 2;
      p.motion = 'burst';
      p.velocity.set(Math.cos(a) * speed, (Math.random() - .2) * speed, Math.sin(a) * speed);
      p.gravity = 5;
      p.drag = 2;
      this.setScale(p, size, size * .1);
    }
  }

  /** Advance effects. dt is in seconds. */
  update(dt: number): void {
    if (this.disposed || !(dt > 0)) return;
    const step = Math.min(dt, .25);
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      let elapsed = step;
      if (p.delay > 0) {
        p.delay -= elapsed;
        if (p.delay > 0) continue;
        elapsed = -p.delay;
        p.delay = 0;
      }
      p.age += elapsed;

      if (p.motion === 'trail') {
        const parent = this.byId.get(p.parent);
        if (!parent || !parent.active) {
          this.release(p);
          continue;
        }
        const t = Math.max(0, parent.age / parent.duration - p.trailIndex * .035);
        p.position.lerpVectors(parent.start, parent.end, t);
        p.mesh.position.copy(p.position);
        continue;
      }

      if (p.age >= p.duration) {
        if (p.motion === 'projectile') {
          p.position.copy(p.end);
          this.release(p);
          this.flash(p.end, (p.material as THREE.MeshBasicMaterial).color, Math.max(.4, p.scaleStart.x * 2.5), .2);
          this.options.onProjectileComplete?.(p.id, p.position);
        } else {
          this.release(p);
        }
        continue;
      }

      p.mesh.visible = true;
      const t = p.age / p.duration;
      const ease = 1 - (1 - t) * (1 - t);
      p.mesh.scale.lerpVectors(p.scaleStart, p.scaleEnd, ease);

      switch (p.motion) {
        case 'projectile':
          p.position.lerpVectors(p.start, p.end, t);
          break;
        case 'burst': {
          p.velocity.y -= p.gravity * elapsed;
          if (p.drag) p.velocity.multiplyScalar(Math.max(0, 1 - p.drag * elapsed));
          p.position.addScaledVector(p.velocity, elapsed);
          if (p.kind === 'debris' && p.position.y < 0) {
            p.position.y = 0;
            p.velocity.y *= -.3;
            p.velocity.x *= .7;
            p.velocity.z *= .7;
          }
          if (p.spin) {
            p.mesh.rotation.x += p.spin * elapsed;
            p.mesh.rotation.z += p.spin * .7 * elapsed;
          }
          break;
        }
        case 'rise':
          p.position.addScaledVector(p.velocity, elapsed);
          break;
        case 'slash':
          p.mesh.rotation.y = p.spin + (t - .5) * .5;
          break;
        case 'beam': {
          const flicker = 1 + Math.sin(p.age * 90) * .12;
          p.mesh.scale.x *= flicker;
          p.mesh.scale.z *= flicker;
          break;
        }
        case 'static':
          break;
      }
      p.mesh.position.copy(p.position);

      let alpha = p.opacity;
      if (p.motion === 'projectile') alpha = p.opacity;
      else if (p.kind === 'smoke') alpha *= Math.min(1, t * 5) * (1 - t);
      else if (p.kind === 'disc') alpha *= t < .75 ? 1 : (1 - t) * 4;
      else alpha *= 1 - t * t;

      if (p.material instanceof THREE.ShaderMaterial) {
        p.material.uniforms.opacity.value = alpha;
        p.material.uniforms.progress.value = t;
      } else {
        p.material.opacity = alpha;
      }
    }
  }

  get activeCount(): number {
    let count = 0;
    for (let i = 0; i < this.particles.length; i++) if (this.particles[i].active) count++;
    return count;
  }

  clear(): void {
    for (const p of this.particles) this.release(p);
    this.byId.clear();
  }

  dispose(): void {
    if (this.disposed) return;
    this.clear();
    this.scene.remove(this.group);
    for (const p of this.particles) p.material.dispose();
    for (const g of this.geometries) g.dispose();
    this.group.clear();
    this.particles.length = 0;
    for (const kind of Object.keys(this.pools) as Kind[]) this.pools[kind].length = 0;
    this.geometries.length = 0;
    this.disposed = true;
  }
}
