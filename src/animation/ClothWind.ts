import * as THREE from 'three';

export interface ClothAccent {
  group: THREE.Group;
  mesh: THREE.Mesh;
  base: Float32Array;
  color: THREE.Color;
  phase: number;
}

const PALETTE: Record<string, number> = {
  kaelen: 0xf59e0b, vespera: 0x8b5cf6, bramwell: 0x64748b, sera: 0x93c5fd, jettrix: 0xf97316,
  mordekai: 0xef4444, nyxia: 0xe879f9, orin: 0x38bdf8, taliah: 0x84cc16, garrick: 0xd97706,
  lyra: 0x22d3ee, zephyr: 0xa78bfa, korr: 0x7dd3fc, vexel: 0x84cc16, solstice: 0xfde68a,
};

/** Lightweight cape / scarf ribbon matched to the champion palette. */
export function createClothAccent(championId: string): ClothAccent {
  const color = new THREE.Color(PALETTE[championId] ?? 0xc8aa6e);
  const geo = new THREE.PlaneGeometry(0.55, 1.15, 4, 8);
  geo.translate(0, -0.55, 0);
  const mat = new THREE.MeshStandardMaterial({
    color, emissive: color, emissiveIntensity: 0.18, side: THREE.DoubleSide,
    roughness: 0.75, metalness: 0.05, transparent: true, opacity: 0.92,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = false;
  mesh.frustumCulled = false;
  const group = new THREE.Group();
  group.name = 'clothAccent';
  group.position.set(0, 1.55, -0.32);
  group.add(mesh);
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  return { group, mesh, base: new Float32Array(pos.array as ArrayLike<number>), color, phase: Math.random() * 6.28 };
}

/**
 * Wind + movement flutter. speed is world units/sec; sprint boosts the flutter.
 */
export function updateClothAccent(c: ClothAccent, time: number, speed: number, sprint: boolean, dt: number): void {
  const pos = c.mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
  const arr = pos.array as Float32Array;
  const drive = Math.min(1.6, speed / 4.5) + (sprint ? 0.7 : 0);
  const wind = 0.35 + drive;
  for (let i = 0; i < pos.count; i++) {
    const bx = c.base[i * 3]!;
    const by = c.base[i * 3 + 1]!;
    const hang = Math.min(1, Math.max(0, -by / 1.15));
    const wave = Math.sin(time * (3.2 + drive * 2.2) + by * 4.5 + c.phase + bx * 2.0);
    const ripple = Math.sin(time * 6.1 + bx * 7 + c.phase) * 0.35;
    arr[i * 3] = bx + (wave * 0.05 + ripple * 0.03) * hang * wind;
    arr[i * 3 + 1] = by;
    // Trails backward (-Z is back; ribbon hangs down) and lifts with speed.
    arr[i * 3 + 2] = c.base[i * 3 + 2]! - hang * (0.08 + drive * 0.28) - wave * 0.06 * hang * wind;
  }
  pos.needsUpdate = true;
  c.group.rotation.x = -0.08 - drive * 0.22;
  void dt;
}
