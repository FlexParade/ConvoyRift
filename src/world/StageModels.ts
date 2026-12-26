/**
 * StageModels.ts — wires the Meshy stage & convoy GLBs into the arena:
 *   lane_turret, base_nexus, spawn_fountain, jungle_tree, jungle_ruin_rock, highway_pylon,
 *   convoy_truck_heavy, convoy_escort_apc.
 * Static props are instanced (shared geometry + material) to keep draw calls low.
 */
import * as THREE from 'three';
import type { MobaModelLoader } from '../engine/modelLoader';
import { tuneObjectForColor } from '../engine/renderer';
import type { ArenaHandle } from './ArenaBuilder';
import type { TeamId, Vec2 } from '../game/types';

export interface StageModelStats {
  loaded: string[];
  missing: string[];
  trees: number;
  rocks: number;
  pylons: number;
  turrets: number;
  nexuses: number;
  fountains: number;
  roadTiles: number;
  convoyTiles: number;
  intersections: number;
  corners: number;
}

interface ExtractedMesh {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
}

/** Pull the (single) mesh out of a loaded GLB root, baking its node transforms into the geometry. */
function extractMesh(root: THREE.Object3D): ExtractedMesh | null {
  root.updateMatrixWorld(true);
  let found: THREE.Mesh | null = null;
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!found && m.isMesh) found = m;
  });
  if (!found) return null;
  const mesh = found as THREE.Mesh;
  const geometry = mesh.geometry.clone();
  geometry.applyMatrix4(mesh.matrixWorld);
  geometry.computeBoundingBox();
  const material = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material).clone();
  return { geometry, material };
}

/** Normalize a modular road slab so bottom is at y=0, centered on X/Z, and fits target (W, H, D). */
function normalizeRoadSlab(geo: THREE.BufferGeometry, targetW: number, targetH: number, targetD: number): void {
  geo.computeBoundingBox();
  const box = geo.boundingBox!;
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  geo.translate(-center.x, -box.min.y, -center.z);
  const sx = size.x > 1e-5 ? targetW / size.x : 1;
  const sy = size.y > 1e-5 ? targetH / size.y : 1;
  const sz = size.z > 1e-5 ? targetD / size.z : 1;
  geo.scale(sx, sy, sz);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
}

/** Normalize geometry so bottom is at y=0, centered on X/Z, and height equals targetHeight. */
function normalizeGeometry(geo: THREE.BufferGeometry, targetHeight: number): void {
  geo.computeBoundingBox();
  const box = geo.boundingBox!;
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const s = size.y > 1e-5 ? targetHeight / size.y : 1;
  geo.translate(-center.x, -box.min.y, -center.z);
  geo.scale(s, s, s);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
}

async function loadMesh(models: MobaModelLoader, id: string, stats: StageModelStats): Promise<ExtractedMesh | null> {
  const url = await models.resolveModel(id);
  if (!url) { stats.missing.push(id); return null; }
  const loaded = await models.load(id, { kind: 'prop' });
  if (loaded.source !== 'glb') { stats.missing.push(id); return null; }
  tuneObjectForColor(loaded.root);
  const ex = extractMesh(loaded.root);
  if (ex) stats.loaded.push(id);
  else stats.missing.push(id);
  return ex;
}

function distToSegment(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax, dz = bz - az;
  const l2 = dx * dx + dz * dz;
  let t = l2 > 0 ? ((px - ax) * dx + (pz - az) * dz) / l2 : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (ax + dx * t), pz - (az + dz * t));
}

function distToPath(x: number, z: number, path: readonly Vec2[]): number {
  let best = Infinity;
  for (let i = 0; i < path.length - 1; i++) {
    best = Math.min(best, distToSegment(x, z, path[i].x, path[i].z, path[i + 1].x, path[i + 1].z));
  }
  return best;
}

function rngFrom(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

const TEAM_GLOW: Record<TeamId, number> = { blue: 0x2f7dff, red: 0xe23b3b };

export interface StageModelsHandle {
  stats: StageModelStats;
  group: THREE.Group;
  dispose(): void;
}

/**
 * Replace procedural turrets / nexuses / fountains with Meshy GLBs and scatter instanced
 * jungle trees, ruin rocks and highway pylons. Safe to call after buildArena.
 */
export async function applyStageModels(arena: ArenaHandle, models: MobaModelLoader, parent: THREE.Object3D): Promise<StageModelsHandle> {
  const stats: StageModelStats = { loaded: [], missing: [], trees: 0, rocks: 0, pylons: 0, turrets: 0, nexuses: 0, fountains: 0, roadTiles: 0, convoyTiles: 0, intersections: 0, corners: 0 };
  const group = new THREE.Group();
  group.name = 'StageModels';
  parent.add(group);
  const layout = arena.layout;
  const h = layout.halfSize;

  const [turret, nexus, fountain, tree, rock, pylon, laneRoad, convoyHighway, roadIntersection, roadCorner] = await Promise.all([
    loadMesh(models, 'lane_turret', stats),
    loadMesh(models, 'base_nexus', stats),
    loadMesh(models, 'spawn_fountain', stats),
    loadMesh(models, 'jungle_tree', stats),
    loadMesh(models, 'jungle_ruin_rock', stats),
    loadMesh(models, 'highway_pylon', stats),
    loadMesh(models, 'lane_road_tile', stats),
    loadMesh(models, 'convoy_highway_tile', stats),
    loadMesh(models, 'road_intersection_tile', stats),
    loadMesh(models, 'road_corner_tile', stats),
  ]);

  const ringGeo = new THREE.RingGeometry(0.8, 1, 40);

  // ---- Turrets
  if (turret) {
    normalizeGeometry(turret.geometry, 5.5);
    for (const tv of arena.turrets) {
      const intact = tv.group.getObjectByName('TurretIntact');
      const model = new THREE.Mesh(turret.geometry, turret.material);
      model.name = 'MeshyLaneTurret';
      model.castShadow = true;
      model.receiveShadow = true;
      const holder = new THREE.Group();
      holder.add(model);
      const tierScale = tv.tier === 'nexus' ? 1.12 : tv.tier === 'outer' ? 0.92 : 1.0;
      holder.scale.setScalar(tierScale);
      const glow = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: TEAM_GLOW[tv.team], transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false }));
      glow.rotation.x = -Math.PI / 2;
      glow.position.y = 0.07;
      glow.scale.setScalar(3.0);
      glow.name = 'TurretTeamRing';
      holder.add(glow);
      const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.5, 0), new THREE.MeshStandardMaterial({ color: TEAM_GLOW[tv.team], emissive: TEAM_GLOW[tv.team], emissiveIntensity: 1.6, roughness: 0.3 }));
      crystal.position.y = 6.0;
      crystal.scale.y = 1.5;
      crystal.name = 'TurretTeamCrystal';
      holder.add(crystal);
      tv.group.add(holder);
      if (intact) {
        // Keep procedural mesh as fallback reference but hide it while the GLB is present.
        intact.visible = false;
        const sync = () => { holder.visible = intact.visible; };
        holder.userData.sync = sync;
        holder.onBeforeRender = sync;
      }
      tv.group.userData.stageModel = 'lane_turret';
      stats.turrets++;
    }
  }

  // ---- Nexuses
  if (nexus) {
    normalizeGeometry(nexus.geometry, 6.0);
    for (const team of ['blue', 'red'] as TeamId[]) {
      const nv = arena.nexuses[team];
      if (!nv) continue;
      const model = new THREE.Mesh(nexus.geometry, nexus.material);
      model.name = 'MeshyBaseNexus';
      model.castShadow = true;
      model.receiveShadow = true;
      const holder = new THREE.Group();
      holder.add(model);
      const glow = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: TEAM_GLOW[team], transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false }));
      glow.rotation.x = -Math.PI / 2;
      glow.position.y = 0.06;
      glow.scale.setScalar(5.6);
      holder.add(glow);
      const light = new THREE.PointLight(TEAM_GLOW[team], 14, 16, 1.6);
      light.position.y = 4.5;
      holder.add(light);
      // Hide procedural nexus children (keep group transform / y offset).
      const hidden: THREE.Object3D[] = [];
      for (const child of [...nv.group.children]) { if (child.visible) { child.visible = false; hidden.push(child); } }
      nv.group.add(holder);
      holder.onBeforeRender = () => {
        // Mirror destroyed state: if every original child is hidden the nexus is destroyed -> keep model but darken.
        void hidden;
      };
      nv.group.userData.stageModel = 'base_nexus';
      stats.nexuses++;
    }
  }

  // ---- Fountains: keep StartPadDeck visible at y=1.05m so champions stand cleanly on top;
  // place the Meshy spawn_fountain monument directly behind the pad framing the start.
  if (fountain) {
    normalizeGeometry(fountain.geometry, 3.5);
    for (const team of ['blue', 'red'] as TeamId[]) {
      const fg = arena.group.getObjectByName('Fountain_' + team);
      if (!fg) continue;
      const fPos = layout.fountains[team];
      const backLen = Math.hypot(fPos.x, fPos.z) || 1;
      const bx = (fPos.x / backLen) * 5.6;
      const bz = (fPos.z / backLen) * 5.6;
      const model = new THREE.Mesh(fountain.geometry, fountain.material);
      model.name = 'MeshySpawnFountain';
      model.castShadow = true;
      model.receiveShadow = true;
      model.scale.setScalar(1.35);
      model.position.set(bx, 0.56, bz);
      model.rotation.y = Math.atan2(-fPos.x, -fPos.z);
      const procShrine = fg.getObjectByName('FountainProceduralShrine');
      if (procShrine) procShrine.visible = false;
      fg.add(model);
      fg.userData.stageModel = 'spawn_fountain';
      stats.fountains++;
    }
  }

  // ---- Jungle scatter validity
  const lanes = layout.lanes;
  const isJungle = (x: number, z: number, clearance: number): boolean => {
    if (Math.max(Math.abs(x), Math.abs(z)) > h - 3) return false;
    for (const lane of lanes) if (distToPath(x, z, lane.waypoints) < lane.width / 2 + clearance) return false;
    if (layout.river && distToPath(x, z, layout.river.points) < layout.river.width / 2 + 1.5) return false;
    for (const team of ['blue', 'red'] as TeamId[]) {
      const n = layout.nexuses[team];
      const f = layout.fountains[team];
      if (Math.hypot(x - n.x, z - n.z) < layout.baseRadius + 4) return false;
      if (Math.hypot(x - f.x, z - f.z) < layout.fountainRadius + 3) return false;
    }
    for (const c of layout.camps) if (Math.hypot(x - c.position.x, z - c.position.z) < c.radius * 0.55 + 2) return false;
    for (const t of layout.turrets) if (Math.hypot(x - t.position.x, z - t.position.z) < 5) return false;
    for (const b of layout.brushPatches) if (Math.hypot(x - b.x, z - b.z) < b.radius + 1.5) return false;
    const src = layout.source as { bossPit?: Vec2; laneGuardians?: { position: Vec2 }[]; bushes?: { x: number; z: number; radius: number }[] } | undefined;
    if (src?.bossPit && Math.hypot(x - src.bossPit.x, z - src.bossPit.z) < 9) return false;
    for (const g of src?.laneGuardians ?? []) if (Math.hypot(x - g.position.x, z - g.position.z) < 7) return false;
    for (const b of src?.bushes ?? []) if (Math.hypot(x - b.x, z - b.z) < b.radius + 1.2) return false;
    return true;
  };

  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);

  if (tree) {
    normalizeGeometry(tree.geometry, 6.5);
    const rng = rngFrom(7717);
    const spots: { x: number; z: number; rot: number; s: number }[] = [];
    const target = Math.round(layout.mapSize * 0.26);
    let tries = 0;
    while (spots.length < target && tries < target * 40) {
      tries++;
      const x = (rng() * 2 - 1) * (h - 3);
      const z = (rng() * 2 - 1) * (h - 3);
      if (!isJungle(x, z, 4.5)) continue;
      if (spots.some((p) => Math.hypot(p.x - x, p.z - z) < 6.5)) continue;
      spots.push({ x, z, rot: rng() * Math.PI * 2, s: 0.85 + rng() * 0.35 });
    }
    const im = new THREE.InstancedMesh(tree.geometry, tree.material, Math.max(1, spots.length));
    im.name = 'MeshyJungleTrees';
    im.count = spots.length;
    spots.forEach((p, i) => {
      q.setFromAxisAngle(up, p.rot);
      m4.compose(new THREE.Vector3(p.x, 0, p.z), q, new THREE.Vector3(p.s, p.s, p.s));
      im.setMatrixAt(i, m4);
    });
    im.castShadow = true;
    im.receiveShadow = true;
    im.instanceMatrix.needsUpdate = true;
    group.add(im);
    stats.trees = spots.length;
  }

  if (rock) {
    normalizeGeometry(rock.geometry, 2.8);
    const rng = rngFrom(3313);
    const spots: { x: number; z: number; rot: number; s: number }[] = [];
    const target = Math.round(layout.mapSize * 0.1);
    let tries = 0;
    while (spots.length < target && tries < target * 50) {
      tries++;
      const x = (rng() * 2 - 1) * (h - 3);
      const z = (rng() * 2 - 1) * (h - 3);
      if (!isJungle(x, z, 3.2)) continue;
      if (spots.some((p) => Math.hypot(p.x - x, p.z - z) < 7)) continue;
      spots.push({ x, z, rot: rng() * Math.PI * 2, s: 0.8 + rng() * 0.5 });
    }
    const im = new THREE.InstancedMesh(rock.geometry, rock.material, Math.max(1, spots.length));
    im.name = 'MeshyJungleRuinRocks';
    im.count = spots.length;
    spots.forEach((p, i) => {
      q.setFromAxisAngle(up, p.rot);
      m4.compose(new THREE.Vector3(p.x, 0, p.z), q, new THREE.Vector3(p.s, p.s * (0.9 + rng() * 0.2), p.s));
      im.setMatrixAt(i, m4);
    });
    im.castShadow = true;
    im.receiveShadow = true;
    im.instanceMatrix.needsUpdate = true;
    group.add(im);
    stats.rocks = spots.length;
  }

  if (pylon) {
    normalizeGeometry(pylon.geometry, 2.6);
    const spots: { x: number; z: number; rot: number }[] = [];
    for (const lane of lanes) {
      if (!lane.isHighway) continue;
      const pts = lane.waypoints;
      let total = 0;
      for (let i = 0; i < pts.length - 1; i++) total += Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].z - pts[i].z);
      const spacing = 14;
      for (let d = spacing; d < total - spacing * 0.5; d += spacing) {
        // locate point at distance d
        let acc = 0;
        for (let i = 0; i < pts.length - 1; i++) {
          const seg = Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].z - pts[i].z);
          if (acc + seg >= d) {
            const f = (d - acc) / seg;
            const x = pts[i].x + (pts[i + 1].x - pts[i].x) * f;
            const z = pts[i].z + (pts[i + 1].z - pts[i].z) * f;
            let dx = (pts[i + 1].x - pts[i].x) / seg, dz = (pts[i + 1].z - pts[i].z) / seg;
            const side = Math.round(d / spacing) % 2 === 0 ? 1 : -1;
            const px = x + -dz * (lane.width / 2 + 1.6) * side;
            const pz = z + dx * (lane.width / 2 + 1.6) * side;
            if (layout.turrets.some((t) => Math.hypot(px - t.position.x, pz - t.position.z) < 5)) break;
            spots.push({ x: px, z: pz, rot: Math.atan2(dx, dz) });
            break;
          }
          acc += seg;
        }
      }
    }
    const im = new THREE.InstancedMesh(pylon.geometry, pylon.material, Math.max(1, spots.length));
    im.name = 'MeshyHighwayPylons';
    im.count = spots.length;
    spots.forEach((p, i) => {
      q.setFromAxisAngle(up, p.rot);
      m4.compose(new THREE.Vector3(p.x, 0, p.z), q, new THREE.Vector3(1, 1, 1));
      im.setMatrixAt(i, m4);
    });
    im.castShadow = true;
    im.receiveShadow = true;
    im.instanceMatrix.needsUpdate = true;
    group.add(im);
    stats.pylons = spots.length;
  }


  // ---- Meshy 3D Modular Roads (lanes, armored convoy highway, intersections, corners)
  {
    const tileLen = 4.0;
    const laneMats: THREE.Matrix4[] = [];
    const highwayMats: THREE.Matrix4[] = [];
    const cornerMats: THREE.Matrix4[] = [];
    const interMats: THREE.Matrix4[] = [];
    const pos = new THREE.Vector3();
    const scl = new THREE.Vector3();

    const addInter = (x: number, z: number, w: number, rot = 0) => {
      if (interMats.some((prev) => {
        const px = prev.elements[12], pz = prev.elements[14];
        return Math.hypot(px - x, pz - z) < w * 0.7;
      })) return;
      q.setFromAxisAngle(up, rot);
      pos.set(x, 0.008, z);
      scl.set(w / 4.0, 1, w / 4.0);
      interMats.push(new THREE.Matrix4().compose(pos, q, scl));
    };

    for (const lane of lanes) {
      const pts = lane.waypoints;
      if (pts.length < 2) continue;
      const isHwy = !!lane.isHighway;
      const wScale = Math.max(1.2, lane.width / 4.0);
      const yLift = isHwy ? 0.007 : 0.005;

      // Base/junction plazas at start and end of each lane
      addInter(pts[0].x, pts[0].z, lane.width * 1.15, Math.atan2(pts[1].x - pts[0].x, pts[1].z - pts[0].z));
      const last = pts.length - 1;
      addInter(pts[last].x, pts[last].z, lane.width * 1.15, Math.atan2(pts[last].x - pts[last - 1].x, pts[last].z - pts[last - 1].z));

      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i], b = pts[i + 1];
        const dx = b.x - a.x, dz = b.z - a.z;
        const segLen = Math.hypot(dx, dz);
        if (segLen < 0.5) continue;
        const rot = Math.atan2(dx, dz);
        const count = Math.max(1, Math.ceil(segLen / tileLen));
        const step = segLen / count;
        const zScale = (step + 0.12) / tileLen; // tiny overlap eliminates cracks between tiles
        for (let k = 0; k < count; k++) {
          const t = (k + 0.5) / count;
          pos.set(a.x + dx * t, yLift, a.z + dz * t);
          q.setFromAxisAngle(up, rot);
          scl.set(wScale, 1, zScale);
          const mat = new THREE.Matrix4().compose(pos, q, scl);
          if (isHwy) highwayMats.push(mat);
          else laneMats.push(mat);
        }

        // Corner tile at sharp interior waypoints
        if (i < pts.length - 2) {
          const c = pts[i + 2];
          const dx2 = c.x - b.x, dz2 = c.z - b.z;
          const l2 = Math.hypot(dx2, dz2);
          if (l2 > 0.5) {
            const dot = (dx * dx2 + dz * dz2) / (segLen * l2);
            if (dot < 0.94) {
              const bisRot = Math.atan2(dx / segLen + dx2 / l2, dz / segLen + dz2 / l2);
              pos.set(b.x, 0.006, b.z);
              q.setFromAxisAngle(up, bisRot);
              scl.set(wScale * 1.05, 1, wScale * 1.05);
              cornerMats.push(new THREE.Matrix4().compose(pos, q, scl));
            }
          }
        }
      }
    }
    // Center map plaza intersection
    addInter(0, 0, 10.5, Math.PI / 4);

    if (laneRoad && laneMats.length > 0) {
      normalizeRoadSlab(laneRoad.geometry, 4.0, 0.09, 4.0);
      const im = new THREE.InstancedMesh(laneRoad.geometry, laneRoad.material, laneMats.length);
      im.name = 'MeshyLaneRoadTiles';
      im.castShadow = false;
      im.receiveShadow = true;
      laneMats.forEach((mat, i) => im.setMatrixAt(i, mat));
      im.instanceMatrix.needsUpdate = true;
      group.add(im);
      stats.roadTiles = laneMats.length;
    }
    if (convoyHighway && highwayMats.length > 0) {
      normalizeRoadSlab(convoyHighway.geometry, 4.0, 0.11, 4.0);
      const im = new THREE.InstancedMesh(convoyHighway.geometry, convoyHighway.material, highwayMats.length);
      im.name = 'MeshyConvoyHighwayTiles';
      im.castShadow = false;
      im.receiveShadow = true;
      highwayMats.forEach((mat, i) => im.setMatrixAt(i, mat));
      im.instanceMatrix.needsUpdate = true;
      group.add(im);
      stats.convoyTiles = highwayMats.length;
    }
    if (roadIntersection && interMats.length > 0) {
      normalizeRoadSlab(roadIntersection.geometry, 4.0, 0.10, 4.0);
      const im = new THREE.InstancedMesh(roadIntersection.geometry, roadIntersection.material, interMats.length);
      im.name = 'MeshyRoadIntersectionTiles';
      im.castShadow = false;
      im.receiveShadow = true;
      interMats.forEach((mat, i) => im.setMatrixAt(i, mat));
      im.instanceMatrix.needsUpdate = true;
      group.add(im);
      stats.intersections = interMats.length;
    }
    if (roadCorner && cornerMats.length > 0) {
      normalizeRoadSlab(roadCorner.geometry, 4.0, 0.095, 4.0);
      const im = new THREE.InstancedMesh(roadCorner.geometry, roadCorner.material, cornerMats.length);
      im.name = 'MeshyRoadCornerTiles';
      im.castShadow = false;
      im.receiveShadow = true;
      cornerMats.forEach((mat, i) => im.setMatrixAt(i, mat));
      im.instanceMatrix.needsUpdate = true;
      group.add(im);
      stats.corners = cornerMats.length;
    }
  }

  group.userData.stats = stats;
  return {
    stats,
    group,
    dispose: () => { group.removeFromParent(); },
  };
}
