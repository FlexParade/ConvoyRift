import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { tuneMaterialForColor } from './renderer';

export type ModelTeam = 'blue' | 'red' | 'neutral';
export type FallbackKind = 'champion' | 'minion' | 'turret' | 'nexus' | 'jungle' | 'prop';

export const TEAM_COLORS: Record<ModelTeam, number> = {
  blue: 0x2f7dff,
  red: 0xe23b3b,
  neutral: 0xc9a24a,
};

export interface LoadModelOptions {
  /** Explicit URL(s) to try first. */
  url?: string | string[];
  /** Fallback archetype used when no .glb is found (default 'prop'). */
  kind?: FallbackKind;
  team?: ModelTeam;
  /** Normalize so the model is this tall (world units). Omit to keep authored scale. */
  targetHeight?: number;
  /** Rotate 180 degrees around Y if the source model faces +Z and gameplay expects -Z. */
  faceNegativeZ?: boolean;
  castShadow?: boolean;
  receiveShadow?: boolean;
}

export interface LoadedModel {
  /** Scene-ready root (cloned; safe to add to the scene). */
  root: THREE.Group;
  mixer: THREE.AnimationMixer | null;
  animations: THREE.AnimationClip[];
  source: 'glb' | 'fallback';
  url: string | null;
  /** Advance embedded animations. */
  update(dt: number): void;
  /** Cross-fade to a clip by (case-insensitive, substring) name; falls back to the first clip. */
  play(name?: string, fade?: number): THREE.AnimationAction | null;
}

interface CacheEntry {
  scene: THREE.Group;
  animations: THREE.AnimationClip[];
}

function normalizeModelUrl(url: string): string | null {
  try {
    const base = new URL(document.baseURI);
    const parsed = new URL(url, base);
    if (parsed.origin !== base.origin) return null;
    let pathname = parsed.pathname;
    try {
      pathname = decodeURIComponent(pathname);
    } catch {
      // Keep the encoded path if it contains malformed escapes.
    }
    return pathname.replace(/\/{2,}/g, '/');
  } catch {
    return null;
  }
}

interface ModelManifest {
  files: Set<string>;
  ids: Map<string, string>;
  aliases: Map<string, string>;
}

let manifestPromise: Promise<ModelManifest> | null = null;

function getModelManifest(): Promise<ModelManifest> {
  if (!manifestPromise) {
    manifestPromise = (async () => {
      const manifest: ModelManifest = { files: new Set(), ids: new Map(), aliases: new Map() };
      try {
        const base = new URL(import.meta.env.BASE_URL, document.baseURI);
        const manifestUrl = new URL('assets/models/manifest.json', base);
        // Retry transient network failures so one dropped request cannot pin the whole
        // session to procedural fallbacks (a failed manifest is otherwise cached forever).
        let res: Response | null = null;
        for (let attempt = 0; attempt < 4; attempt++) {
          try {
            res = await fetch(manifestUrl, { cache: 'no-store' });
            if (res.ok || res.status === 404) break;
          } catch {
            res = null;
          }
          await new Promise((r) => setTimeout(r, 150 * (attempt + 1)));
        }
        if (!res) {
          manifestPromise = null; // allow a later load() to retry
          return manifest;
        }
        if (!res.ok) return manifest;
        const data = await res.json() as {
          models?: unknown;
          champions?: unknown;
          units?: unknown;
        };
        if (!data || typeof data !== 'object') return manifest;

        const resolvePath = (file: unknown): string | null => {
          if (typeof file !== 'string' || !/\.gl(b|tf)$/i.test(file)) return null;
          const relative = file.replace(/^\/+/, '').split('/').map(encodeURIComponent).join('/');
          const resolved = new URL(relative, base);
          return normalizeModelUrl(resolved.href) ? resolved.href : null;
        };
        const entries: unknown[] = [
          ...(Array.isArray(data.models) ? data.models : []),
          ...(data.champions && typeof data.champions === 'object' ? Object.values(data.champions) : []),
          ...(data.units && typeof data.units === 'object' ? Object.values(data.units) : []),
        ];
        for (const raw of entries) {
          if (!raw || typeof raw !== 'object') continue;
          const entry = raw as { id?: unknown; path?: unknown; valid?: unknown; aliases?: unknown };
          if (typeof entry.id !== 'string' || entry.valid === false) continue;
          const url = resolvePath(entry.path);
          if (!url) continue;
          const normalized = normalizeModelUrl(url)!;
          if (!manifest.ids.has(entry.id)) manifest.ids.set(entry.id, url);
          const canonical = manifest.ids.get(entry.id)!;
          manifest.files.add(normalized);
          if (Array.isArray(entry.aliases)) {
            for (const alias of entry.aliases) {
              const aliasUrl = resolvePath(alias);
              if (aliasUrl) manifest.aliases.set(normalizeModelUrl(aliasUrl)!, canonical);
            }
          }
        }
      } catch {
        // Without a manifest, use procedural fallbacks rather than probing missing files.
      }
      return manifest;
    })();
  }
  return manifestPromise;
}

/**
 * GLTF/Meshy .glb loader with caching, skinned cloning, auto-normalization and
 * clean procedural fallback meshes so the alpha is playable before models land.
 *
 * Registered IDs resolve directly through /assets/models/manifest.json.
 * Unregistered IDs use procedural fallbacks without requesting missing model files.
 */
export class MobaModelLoader {
  private readonly gltf = new GLTFLoader();
  private readonly cache = new Map<string, Promise<CacheEntry | null>>();
  private readonly missing = new Set<string>();
  readonly basePaths: string[];

  constructor(basePaths?: string[]) {
    this.basePaths = basePaths ?? [
      'models/',
      'models/champions/',
      'models/props/',
      'assets/models/',
      'assets/models/champions/',
      'assets/models/props/',
    ];
  }

  /** Candidate URLs for a model id or relative path. */
  candidateUrls(idOrUrl: string, extra?: string | string[]): string[] {
    const out: string[] = [];
    const push = (u: string) => {
      if (!out.includes(u)) out.push(u);
    };
    if (extra) for (const u of Array.isArray(extra) ? extra : [extra]) push(u);
    if (/^(https?:)?\//.test(idOrUrl) || idOrUrl.startsWith('./') || idOrUrl.includes('/')) {
      push(idOrUrl);
      return out;
    }
    const file = /\.gl(b|tf)$/i.test(idOrUrl) ? idOrUrl : idOrUrl + '.glb';
    for (const base of this.basePaths) push(base + file);
    return out;
  }

  /** Load a model by id, falling back to a procedural mesh. Never rejects. */
  async load(id: string, options: LoadModelOptions = {}): Promise<LoadedModel> {
    const kind = options.kind ?? 'prop';
    const team = options.team ?? 'neutral';
    const manifest = await getModelManifest();
    const registered = manifest.ids.get(id) ?? manifest.ids.get(id.replace(/\.gl(b|tf)$/i, ''));
    let urls: string[];
    if (registered) {
      urls = [registered];
    } else if (options.url || id.includes('/')) {
      urls = await this.availableUrls(this.candidateUrls(id, options.url));
    } else {
      urls = [];
    }

    for (const url of urls) {
      const entry = await this.fetchGltf(url);
      if (!entry) continue;
      const root = new THREE.Group();
      const cloned = cloneSkinned(entry.scene) as THREE.Group;
      root.add(cloned);
      root.name = id;
      this.prepareMeshes(root, options);
      this.normalize(root, options.targetHeight ?? null, options.faceNegativeZ ?? false);
      const mixer = entry.animations.length > 0 ? new THREE.AnimationMixer(cloned) : null;
      return this.wrap(root, mixer, entry.animations, 'glb', url);
    }

    const root = createFallbackMesh(kind, team);
    root.name = id;
    this.normalize(root, options.targetHeight ?? null, false);
    return this.wrap(root, null, [], 'fallback', null);
  }

  /** Synchronous procedural fallback (useful for instant spawns). */
  createFallback(kind: FallbackKind, team: ModelTeam = 'neutral', targetHeight?: number): LoadedModel {
    const root = createFallbackMesh(kind, team);
    this.normalize(root, targetHeight ?? null, false);
    return this.wrap(root, null, [], 'fallback', null);
  }

  /** URLs that were probed and not found (for diagnostics / manifests). */
  getMissingUrls(): string[] {
    return [...this.missing];
  }

  /** Resolve a registered model ID directly from /assets/models/manifest.json. */
  async resolveModel(id: string): Promise<string | null> {
    const manifest = await getModelManifest();
    return manifest.ids.get(id) ?? null;
  }

  /** Return only candidate URLs registered in the model manifest. */
  async availableUrls(urls: string[]): Promise<string[]> {
    const available = await getModelManifest();
    const out: string[] = [];
    for (const url of urls) {
      const normalized = normalizeModelUrl(url);
      const alias = normalized ? available.aliases.get(normalized) : undefined;
      if (normalized && available.files.has(normalized)) {
        if (!out.includes(url)) out.push(url);
      } else if (alias) {
        if (!out.includes(alias)) out.push(alias);
      } else {
        this.missing.add(url);
      }
    }
    return out;
  }

  clearCache(): void {
    manifestPromise = null;
    this.cache.clear();
    this.missing.clear();
  }

  private fetchGltf(url: string): Promise<CacheEntry | null> {
    let p = this.cache.get(url);
    if (p) return p;
    p = (async () => {
      try {
        const available = await getModelManifest();
        const normalized = normalizeModelUrl(url);
        if (!normalized || !available.files.has(normalized)) {
          this.missing.add(url);
          return null;
        }
        // Probe first so missing files never hit the GLB parser with an HTML SPA fallback.
        const res = await fetch(url, { method: 'GET' });
        if (!res.ok) {
          this.missing.add(url);
          return null;
        }
        const type = (res.headers.get('content-type') ?? '').toLowerCase();
        const buf = await res.arrayBuffer();
        const isGlb = buf.byteLength >= 4 && new DataView(buf).getUint32(0, true) === 0x46546c67;
        const isGltfJson = /\.gltf($|\?)/i.test(url) && !type.includes('text/html');
        if (!isGlb && !isGltfJson) {
          this.missing.add(url);
          return null;
        }
        const basePath = url.slice(0, url.lastIndexOf('/') + 1);
        const gltf: GLTF = await new Promise((resolve, reject) => {
          this.gltf.parse(buf, basePath, resolve, reject);
        });
        return { scene: gltf.scene as THREE.Group, animations: gltf.animations ?? [] };
      } catch {
        this.missing.add(url);
        return null;
      }
    })();
    this.cache.set(url, p);
    return p;
  }

  private prepareMeshes(root: THREE.Object3D, options: LoadModelOptions): void {
    root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        m.castShadow = options.castShadow ?? true;
        m.receiveShadow = options.receiveShadow ?? true;
        if ((m as THREE.SkinnedMesh).isSkinnedMesh) m.frustumCulled = false;
        // Preserve the Meshy albedo texture (sRGB) + max anisotropy; keep PBR from going grey.
        if (m.material) {
          if (Array.isArray(m.material)) m.material.forEach(tuneMaterialForColor);
          else tuneMaterialForColor(m.material);
        }
      }
    });
  }

  /** Scale to target height, center on X/Z, and put feet at y = 0. */
  normalize(root: THREE.Object3D, targetHeight: number | null, faceNegativeZ: boolean): void {
    root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(root);
    if (box.isEmpty()) return;
    const size = box.getSize(new THREE.Vector3());
    if (targetHeight && size.y > 1e-5) {
      const s = targetHeight / size.y;
      root.scale.multiplyScalar(s);
      root.updateMatrixWorld(true);
      box.setFromObject(root);
    }
    const center = box.getCenter(new THREE.Vector3());
    root.position.x -= center.x;
    root.position.z -= center.z;
    root.position.y -= box.min.y;
    if (faceNegativeZ) root.rotation.y += Math.PI;
    root.updateMatrixWorld(true);
  }

  private wrap(
    root: THREE.Group,
    mixer: THREE.AnimationMixer | null,
    animations: THREE.AnimationClip[],
    source: 'glb' | 'fallback',
    url: string | null,
  ): LoadedModel {
    let current: THREE.AnimationAction | null = null;
    return {
      root,
      mixer,
      animations,
      source,
      url,
      update(dt: number) {
        mixer?.update(dt);
      },
      play(name?: string, fade = 0.2) {
        if (!mixer || animations.length === 0) return null;
        let clip: THREE.AnimationClip | undefined;
        if (name) {
          const n = name.toLowerCase();
          clip =
            animations.find((c) => c.name.toLowerCase() === n) ??
            animations.find((c) => c.name.toLowerCase().includes(n));
        }
        clip ??= animations[0];
        const next = mixer.clipAction(clip);
        if (current && current !== next) current.fadeOut(fade);
        next.reset().fadeIn(fade).play();
        current = next;
        return next;
      },
    };
  }
}

function mat(
  color: THREE.ColorRepresentation,
  opts: { emissive?: number; emissiveIntensity?: number; roughness?: number; metalness?: number } = {},
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: opts.roughness ?? 0.65,
    metalness: opts.metalness ?? 0.1,
    emissive: opts.emissive ?? 0x000000,
    emissiveIntensity: opts.emissiveIntensity ?? 1,
  });
}

function add(
  parent: THREE.Object3D,
  geo: THREE.BufferGeometry,
  material: THREE.Material,
  x = 0,
  y = 0,
  z = 0,
): THREE.Mesh {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

/** Clean procedural placeholder meshes, colored by team. Feet at y = 0, facing -Z. */
export function createFallbackMesh(kind: FallbackKind, team: ModelTeam = 'neutral'): THREE.Group {
  const g = new THREE.Group();
  g.name = 'fallback.' + kind + '.' + team;
  const teamColor = TEAM_COLORS[team];
  const body = mat(teamColor, { roughness: 0.55 });
  const dark = mat(0x2a2f3a, { roughness: 0.8 });
  const accent = mat(teamColor, { emissive: teamColor, emissiveIntensity: 0.9, roughness: 0.3 });
  const skin = mat(0xe8c39e, { roughness: 0.7 });
  const metal = mat(0x8d97a8, { roughness: 0.35, metalness: 0.7 });

  switch (kind) {
    case 'champion': {
      add(g, new THREE.CylinderGeometry(0.42, 0.55, 0.18, 16), dark, 0, 0.09, 0);
      add(g, new THREE.CapsuleGeometry(0.38, 0.8, 6, 14), body, 0, 1.0, 0);
      add(g, new THREE.SphereGeometry(0.3, 16, 12), skin, 0, 1.85, 0);
      add(g, new THREE.SphereGeometry(0.2, 12, 8), metal, 0.42, 1.45, 0);
      add(g, new THREE.SphereGeometry(0.2, 12, 8), metal, -0.42, 1.45, 0);
      // Signature weapon on the right hand, pointing forward (-Z).
      const blade = add(g, new THREE.BoxGeometry(0.08, 0.12, 1.3), accent, 0.55, 1.05, -0.45);
      blade.name = 'socket_weapon_r';
      const ring = add(
        g,
        new THREE.RingGeometry(0.62, 0.78, 32),
        new THREE.MeshBasicMaterial({ color: teamColor, side: THREE.DoubleSide, transparent: true, opacity: 0.85 }),
        0,
        0.03,
        0,
      );
      ring.rotation.x = -Math.PI / 2;
      ring.castShadow = false;
      break;
    }
    case 'minion': {
      add(g, new THREE.CapsuleGeometry(0.28, 0.5, 4, 10), body, 0, 0.6, 0);
      add(g, new THREE.SphereGeometry(0.22, 12, 8), skin, 0, 1.15, 0);
      add(g, new THREE.BoxGeometry(0.06, 0.06, 0.7), metal, 0.32, 0.65, -0.25);
      break;
    }
    case 'turret': {
      add(g, new THREE.CylinderGeometry(1.3, 1.6, 0.6, 8), dark, 0, 0.3, 0);
      add(g, new THREE.CylinderGeometry(0.7, 1.0, 2.8, 8), mat(0x6b7280, { roughness: 0.8 }), 0, 2.0, 0);
      add(g, new THREE.CylinderGeometry(1.0, 0.8, 0.7, 8), body, 0, 3.7, 0);
      const crystal = add(g, new THREE.OctahedronGeometry(0.45, 0), accent, 0, 4.35, 0);
      crystal.name = 'turret.crystal';
      const barrel = add(g, new THREE.CylinderGeometry(0.14, 0.18, 1.4, 8), metal, 0, 3.6, -0.9);
      barrel.rotation.x = Math.PI / 2;
      break;
    }
    case 'nexus': {
      add(g, new THREE.CylinderGeometry(2.6, 3.0, 0.6, 12), dark, 0, 0.3, 0);
      add(g, new THREE.CylinderGeometry(1.8, 2.2, 0.5, 12), body, 0, 0.85, 0);
      const core = add(g, new THREE.OctahedronGeometry(1.5, 0), accent, 0, 2.9, 0);
      core.scale.set(1, 1.6, 1);
      core.name = 'nexus.core';
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
        add(g, new THREE.BoxGeometry(0.35, 1.8, 0.35), metal, Math.cos(a) * 2.1, 1.6, Math.sin(a) * 2.1);
      }
      break;
    }
    case 'jungle': {
      const hide = mat(team === 'neutral' ? 0x6b5a3e : teamColor, { roughness: 0.85 });
      const torso = add(g, new THREE.SphereGeometry(0.9, 12, 10), hide, 0, 1.1, 0);
      torso.scale.set(1, 0.85, 1.35);
      add(g, new THREE.SphereGeometry(0.55, 12, 10), hide, 0, 1.35, -1.15);
      for (const sx of [-0.55, 0.55]) {
        add(g, new THREE.CylinderGeometry(0.2, 0.25, 0.9, 8), dark, sx, 0.45, -0.7);
        add(g, new THREE.CylinderGeometry(0.2, 0.25, 0.9, 8), dark, sx, 0.45, 0.75);
      }
      for (const sx of [-0.3, 0.3]) {
        const horn = add(g, new THREE.ConeGeometry(0.1, 0.6, 6), mat(0xe8e0c8), sx, 1.95, -1.25);
        horn.rotation.x = -0.4;
      }
      add(g, new THREE.SphereGeometry(0.1, 8, 6), accent, 0.22, 1.45, -1.6);
      add(g, new THREE.SphereGeometry(0.1, 8, 6), accent, -0.22, 1.45, -1.6);
      break;
    }
    case 'prop':
    default: {
      add(g, new THREE.BoxGeometry(1.2, 1.0, 1.2), mat(team === 'neutral' ? 0x7a6a55 : teamColor, { roughness: 0.9 }), 0, 0.5, 0);
      add(g, new THREE.BoxGeometry(1.3, 0.12, 1.3), dark, 0, 1.02, 0);
      break;
    }
  }
  return g;
}
