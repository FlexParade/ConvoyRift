import { GAME_MODES, resolveContainer } from './ChampionSelect';
import type { GameMode } from './ChampionSelect';
import { getMapConfig } from '../game/MapConfig';
import type { MapConfig } from '../game/MapConfig';

export interface MapPoint { readonly x: number; readonly z: number; }
export type MapPath = readonly MapPoint[];
export type MapPaths = readonly MapPath[] | Readonly<Record<string, MapPath | { readonly points?: MapPath; readonly waypoints?: MapPath } | undefined>>;

export interface MinimapUnit {
  readonly id?: string;
  readonly x?: number;
  readonly z?: number;
  readonly position?: MapPoint;
  readonly team?: string;
  readonly kind?: string;
  readonly type?: string;
  readonly name?: string;
  readonly alive?: boolean;
  readonly visible?: boolean;
  readonly isPlayer?: boolean;
  readonly isBoss?: boolean;
  readonly hp?: number;
  readonly maxHp?: number;
  readonly rotation?: number;
  readonly heading?: number;
  readonly direction?: MapPoint;
  readonly state?: string;
  readonly respawnTimer?: number;
  readonly lane?: string;
}

export interface MapBounds { minX: number; maxX: number; minZ: number; maxZ: number; }

export interface MinimapLayout {
  readonly lanes?: MapPaths;
  readonly junglePaths?: MapPaths;
  readonly convoyRoutes?: MapPaths;
  readonly river?: MapPath;
  readonly forests?: readonly { readonly x: number; readonly z: number; readonly radius: number }[];
  readonly forestDens?: MapConfig['forestDens'];
  readonly blueNexus?: MapPoint;
  readonly redNexus?: MapPoint;
  readonly mapSize?: number;
  readonly size?: number;
  readonly halfSize?: number;
  readonly bounds?: MapBounds;
}

export interface MinimapState {
  readonly mode?: GameMode;
  readonly mapSize?: number;
  readonly bounds?: MapBounds;
  readonly map?: MinimapLayout;
  readonly lanes?: MapPaths;
  readonly junglePaths?: MapPaths;
  readonly convoyRoutes?: MapPaths;
  readonly river?: MapPath;
  readonly playerId?: string;
  readonly playerTeam?: string;
  readonly player?: MinimapUnit | null;
  readonly champions?: readonly MinimapUnit[];
  readonly minions?: readonly MinimapUnit[];
  readonly turrets?: readonly MinimapUnit[];
  readonly nexuses?: readonly MinimapUnit[];
  readonly monsters?: readonly MinimapUnit[];
  readonly camps?: readonly MinimapUnit[];
  readonly convoys?: readonly MinimapUnit[];
  readonly trucks?: readonly MinimapUnit[];
  readonly camera?: MapPoint & { readonly width?: number; readonly height?: number };
}

export interface MinimapOptions {
  mode?: GameMode;
  mapSize?: number;
  size?: number;
  onMapClick?: (worldX: number, worldZ: number) => void;
  onPing?: (worldX: number, worldZ: number) => void;
}

interface Ping { x: number; z: number; start: number; }
interface Forest { x: number; z: number; radius: number; }

const ALLY = '#1FCB8A';
const ENEMY = '#E84057';
const CYAN = '#0AC8B9';
const AMBER = '#FF9F1C';

function paths(input: MapPaths | undefined): MapPath[] {
  if (!input) return [];
  const values: unknown[] = Array.isArray(input) ? Array.from(input) : Object.values(input);
  const out: MapPath[] = [];
  for (const v of values) {
    if (Array.isArray(v)) out.push(v as MapPath);
    else if (v && typeof v === 'object') {
      const o = v as { points?: MapPath; waypoints?: MapPath };
      const p = o.points ?? o.waypoints;
      if (p) out.push(p);
    }
  }
  return out;
}
function ux(u: MinimapUnit): number { return u.x ?? u.position?.x ?? 0; }
function uz(u: MinimapUnit): number { return u.z ?? u.position?.z ?? 0; }
function isAlive(u: MinimapUnit): boolean { return u.alive !== false && (u.hp === undefined || u.hp > 0); }

export function getDefaultMapLayout(mode: GameMode, mapSize = GAME_MODES[mode].mapSize): {
  lanes: MapPoint[][]; junglePaths: MapPoint[][]; convoyRoutes: MapPoint[][];
  river: MapPoint[]; forests: Forest[]; turrets: MinimapUnit[]; camps: MinimapUnit[];
} {
  const config = getMapConfig(mode);
  const scale = mapSize / config.mapSize;
  const h = mapSize / 2;
  const p = (x: number, z: number): MapPoint => ({ x: x * h, z: z * h });
  const scaled = (q: MapPoint): MapPoint => ({ x: q.x * scale, z: q.z * scale });
  const camps: MinimapUnit[] = config.forestDens.map((d, i) => ({
    id: d.id, ...scaled(d.position), type: i % 2 ? 'arcane' : 'camp', alive: true
  }));
  camps.push({ ...p(0, 0), type: 'apex_behemoth', isBoss: true, alive: false });
  return {
    lanes: config.lanes.map(l => l.waypoints.map(scaled)),
    junglePaths: config.forestDens.map(d => d.trail.map(scaled)),
    convoyRoutes: config.convoyRoutes.map(l => l.waypoints.map(scaled)),
    river: [p(-.85, -.85), p(-.4, -.4), p(0, 0), p(.4, .4), p(.85, .85)],
    forests: config.forestDens.map(d => ({ ...scaled(d.position), radius: d.radius * scale * 1.5 })),
    turrets: config.turrets.map(t => ({ id: t.id, ...scaled(t.position), team: t.team, alive: true })),
    camps
  };
}

export class Minimap {
  readonly element: HTMLElement;
  readonly canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private background: HTMLCanvasElement;
  private options: MinimapOptions;
  private state: MinimapState = {};
  private mode: GameMode;
  private bounds: MapBounds = { minX: -75, maxX: 75, minZ: -75, maxZ: 75 };
  private size: number;
  private dpr = 1;
  private layout = getDefaultMapLayout('3v3');
  private lanes: MapPath[] = [];
  private jungle: MapPath[] = [];
  private routes: MapPath[] = [];
  private river: MapPath = [];
  private forests: readonly Forest[] = [];
  private pings: Ping[] = [];
  private observer: ResizeObserver | null = null;
  private raf = 0;
  private lastDraw = 0;
  private dragging = false;
  private destroyed = false;
  private layoutKey = '';
  private sourceLanes: MapPaths | undefined;
  private sourceJungle: MapPaths | undefined;
  private sourceRoutes: MapPaths | undefined;
  private sourceRiver: MapPath | undefined;
  private sourceForests: MinimapLayout['forests'];
  private sourceDens: MinimapLayout['forestDens'];

  constructor(container?: HTMLElement | string | null, options: MinimapOptions = {}) {
    this.options = options;
    this.mode = options.mode ?? '3v3';
    this.size = options.size ?? 200;
    this.element = document.createElement('div');
    this.element.className = 'cr-minimap';
    this.element.style.setProperty('--minimap-size', this.size + 'px');
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'cr-minimap-canvas';
    this.canvas.setAttribute('aria-label', 'Minimap. Click to move camera; right-click or Alt-click to ping.');
    this.canvas.title = 'Click / drag: camera · Right-click / Alt-click: ping';
    this.element.appendChild(this.canvas);
    const ctx = this.canvas.getContext('2d');
    if (!ctx) throw new Error('Minimap requires a 2D canvas context.');
    this.ctx = ctx;
    this.background = document.createElement('canvas');
    if (container) resolveContainer(container).appendChild(this.element);
    this.canvas.addEventListener('pointerdown', this.onPointerDown);
    this.canvas.addEventListener('pointermove', this.onPointerMove);
    this.canvas.addEventListener('pointerup', this.onPointerUp);
    this.canvas.addEventListener('pointercancel', this.onPointerUp);
    this.canvas.addEventListener('contextmenu', this.onContext);
    window.addEventListener('resize', this.resize);
    if (typeof ResizeObserver !== 'undefined') {
      this.observer = new ResizeObserver(this.resize);
      this.observer.observe(this.canvas);
    }
    this.update({ mode: this.mode });
    this.resize();
    this.raf = requestAnimationFrame(this.loop);
  }

  update(state: MinimapState): void {
    if (this.destroyed) return;
    const previous = this.state;
    this.state = state;
    const mode = state.mode ?? previous.mode ?? this.mode;
    const map = state.map;
    const mapSize = state.mapSize ?? map?.mapSize ?? (map?.halfSize ? map.halfSize * 2 : undefined) ?? map?.size ??
      (mode === this.mode ? this.options.mapSize : undefined) ?? GAME_MODES[mode].mapSize;
    const b = state.bounds ?? map?.bounds;
    const minX = b?.minX ?? -mapSize / 2, maxX = b?.maxX ?? mapSize / 2;
    const minZ = b?.minZ ?? -mapSize / 2, maxZ = b?.maxZ ?? mapSize / 2;
    const key = mode + ':' + minX + ':' + maxX + ':' + minZ + ':' + maxZ;
    const sl = state.lanes ?? map?.lanes;
    const sj = state.junglePaths ?? map?.junglePaths;
    const sr = state.convoyRoutes ?? map?.convoyRoutes;
    const river = state.river ?? map?.river;
    const forests = map?.forests;
    const dens = map?.forestDens;
    if (key !== this.layoutKey || sl !== this.sourceLanes || sj !== this.sourceJungle || dens !== this.sourceDens ||
        sr !== this.sourceRoutes || river !== this.sourceRiver || forests !== this.sourceForests) {
      this.mode = mode;
      this.layoutKey = key;
      this.bounds = { minX, maxX: maxX > minX ? maxX : minX + 1, minZ, maxZ: maxZ > minZ ? maxZ : minZ + 1 };
      this.layout = getDefaultMapLayout(mode, this.bounds.maxX - this.bounds.minX);
      // Recenter fallback geometry if custom bounds are not centered on the origin.
      const ox = (this.bounds.minX + this.bounds.maxX) / 2;
      const oz = (this.bounds.minZ + this.bounds.maxZ) / 2;
      const sz = (this.bounds.maxZ - this.bounds.minZ) / (this.bounds.maxX - this.bounds.minX);
      if (ox || oz || sz !== 1) {
        const tr = (q: MapPoint): MapPoint => ({ x: q.x + ox, z: q.z * sz + oz });
        this.layout.lanes = this.layout.lanes.map(l => l.map(tr));
        this.layout.junglePaths = this.layout.junglePaths.map(l => l.map(tr));
        this.layout.convoyRoutes = mode === '5v5' ? [this.layout.lanes[1], this.layout.lanes[2]] : [this.layout.lanes[1]];
        this.layout.river = this.layout.river.map(tr);
        this.layout.forests = this.layout.forests.map(f => ({ ...tr(f), radius: f.radius }));
        this.layout.turrets = this.layout.turrets.map(t => ({ ...t, ...tr({ x: ux(t), z: uz(t) }) }));
        this.layout.camps = this.layout.camps.map(t => ({ ...t, ...tr({ x: ux(t), z: uz(t) }) }));
      }
      this.sourceLanes = sl; this.sourceJungle = sj; this.sourceRoutes = sr;
      this.sourceRiver = river; this.sourceForests = forests;
      this.sourceDens = dens;
      const customLanes = paths(sl);
      this.lanes = customLanes.length ? customLanes : this.layout.lanes;
      this.jungle = sj ? paths(sj) : dens ? dens.map(d => d.trail) : this.layout.junglePaths;
      const customRoutes = paths(sr);
      if (customRoutes.length) this.routes = customRoutes;
      else if (customLanes.length) {
        const central: MapPath[] = [];
        if (!Array.isArray(sl) && sl) {
          for (const id of ['mid', 'upper-mid', 'lower-mid']) {
            const entry = (sl as Readonly<Record<string, unknown>>)[id];
            if (Array.isArray(entry)) central.push(entry as MapPath);
            else if (entry && typeof entry === 'object') {
              const e = entry as { points?: MapPath; waypoints?: MapPath };
              const p = e.points ?? e.waypoints;
              if (p) central.push(p);
            }
          }
        }
        this.routes = central.length ? central : customLanes.slice(1, mode === '5v5' ? 3 : 2);
      } else this.routes = this.layout.convoyRoutes;
      this.river = river ?? this.layout.river;
      this.forests = forests ?? (dens ? dens.map(d => ({ x: d.position.x, z: d.position.z, radius: d.radius * 1.5 })) : this.layout.forests);
      this.drawBackground();
    }
  }

  resize = (): void => {
    if (this.destroyed) return;
    const rect = this.canvas.getBoundingClientRect();
    const size = Math.max(1, Math.round(rect.width || this.size));
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const pixels = Math.round(size * dpr);
    if (this.canvas.width === pixels && this.canvas.height === pixels && this.size === size && this.dpr === dpr) return;
    this.size = size;
    this.dpr = dpr;
    this.canvas.width = pixels;
    this.canvas.height = pixels;
    this.background.width = pixels;
    this.background.height = pixels;
    this.drawBackground();
    this.render();
  };

  worldToMap(x: number, z: number): { x: number; y: number } {
    return {
      x: (x - this.bounds.minX) / (this.bounds.maxX - this.bounds.minX) * this.size,
      y: (z - this.bounds.minZ) / (this.bounds.maxZ - this.bounds.minZ) * this.size
    };
  }
  private mx(x: number): number { return (x - this.bounds.minX) / (this.bounds.maxX - this.bounds.minX) * this.size; }
  private my(z: number): number { return (z - this.bounds.minZ) / (this.bounds.maxZ - this.bounds.minZ) * this.size; }

  ping(worldX: number, worldZ: number): void {
    if (this.pings.length >= 8) this.pings.shift();
    this.pings.push({ x: worldX, z: worldZ, start: performance.now() });
  }

  private teamColor(team?: string): string {
    if (!team || team === 'neutral') return '#A855F7';
    if (team === 'ally') return ALLY;
    if (team === 'enemy') return ENEMY;
    const own = this.state.playerTeam ?? this.state.player?.team ?? 'blue';
    return team === own ? ALLY : ENEMY;
  }

  private path(ctx: CanvasRenderingContext2D, points: MapPath): void {
    if (!points.length) return;
    ctx.beginPath();
    ctx.moveTo(this.mx(points[0].x), this.my(points[0].z));
    for (let i = 1; i < points.length; i++) ctx.lineTo(this.mx(points[i].x), this.my(points[i].z));
  }

  private drawBackground(): void {
    const ctx = this.background.getContext('2d');
    if (!ctx) return;
    const s = this.size, k = s / 200;
    ctx.setTransform(this.background.width / s, 0, 0, this.background.height / s, 0, 0);
    ctx.fillStyle = '#10251f';
    ctx.fillRect(0, 0, s, s);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const f of this.forests) {
      const x = this.mx(f.x), y = this.my(f.z);
      const r = f.radius / (this.bounds.maxX - this.bounds.minX) * s;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, '#1d4030'); g.addColorStop(1, 'rgba(12,35,28,.15)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
      for (let i = 0; i < 22; i++) {
        const a = i * 2.39996, d = Math.sqrt((i + .5) / 22) * r * .9;
        ctx.fillStyle = i % 3 === 0 ? 'rgba(45,91,61,.65)' : 'rgba(5,20,18,.55)';
        ctx.beginPath(); ctx.arc(x + Math.cos(a) * d, y + Math.sin(a) * d, (2 + i % 3) * k, 0, Math.PI * 2); ctx.fill();
      }
    }
    this.path(ctx, this.river);
    ctx.strokeStyle = '#173e4b'; ctx.lineWidth = 15 * k; ctx.stroke();
    ctx.strokeStyle = '#1c5360'; ctx.lineWidth = 9 * k; ctx.stroke();
    ctx.setLineDash([]);
    for (const j of this.jungle) {
      this.path(ctx, j);
      ctx.strokeStyle = '#514d35'; ctx.lineWidth = 3.5 * k; ctx.stroke();
    }
    for (const l of this.lanes) {
      this.path(ctx, l);
      ctx.strokeStyle = '#0b151b'; ctx.lineWidth = 12 * k; ctx.stroke();
      ctx.strokeStyle = '#6d6953'; ctx.lineWidth = 8 * k; ctx.stroke();
      ctx.strokeStyle = '#827b60'; ctx.lineWidth = 5 * k; ctx.stroke();
    }
    for (const r of this.routes) {
      this.path(ctx, r);
      ctx.strokeStyle = '#343b40'; ctx.lineWidth = 8 * k; ctx.stroke();
      ctx.setLineDash([3 * k, 3 * k]);
      ctx.strokeStyle = 'rgba(255,159,28,.8)'; ctx.lineWidth = 1.2 * k; ctx.stroke();
      ctx.setLineDash([]);
    }
    const w = this.bounds.maxX - this.bounds.minX, h = this.bounds.maxZ - this.bounds.minZ;
    const blue = this.state.map?.blueNexus ?? { x: this.bounds.minX + w * .12, z: this.bounds.minZ + h * .88 };
    const red = this.state.map?.redNexus ?? { x: this.bounds.minX + w * .88, z: this.bounds.minZ + h * .12 };
    const bases: [number, number, string][] = [
      [blue.x, blue.z, this.teamColor('blue')],
      [red.x, red.z, this.teamColor('red')]
    ];
    for (const [x, z, c] of bases) {
      ctx.fillStyle = 'rgba(9,20,40,.85)';
      ctx.strokeStyle = c;
      ctx.lineWidth = 1.2 * k;
      ctx.beginPath(); ctx.arc(this.mx(x), this.my(z), 23 * k, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
  }

  private loop = (now: number): void => {
    if (this.destroyed) return;
    this.raf = requestAnimationFrame(this.loop);
    if (now - this.lastDraw < 32) return;
    this.lastDraw = now;
    if (!this.canvas.isConnected || this.canvas.offsetParent === null) return;
    this.render(now);
  };

  render(now = performance.now()): void {
    if (this.destroyed) return;
    const c = this.ctx, s = this.size, k = s / 200;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, this.canvas.width, this.canvas.height);
    c.drawImage(this.background, 0, 0);
    c.setTransform(this.canvas.width / s, 0, 0, this.canvas.height / s, 0, 0);
    const st = this.state;
    const pulse = .5 + .5 * Math.sin(now / 220);

    const turrets = st.turrets ?? this.layout.turrets;
    for (let i = 0; i < turrets.length; i++) {
      const t = turrets[i], x = this.mx(ux(t)), y = this.my(uz(t));
      c.fillStyle = isAlive(t) ? this.teamColor(t.team) : '#3b4148';
      c.strokeStyle = '#07101b'; c.lineWidth = 1.5 * k;
      c.fillRect(x - 2.7 * k, y - 2.7 * k, 5.4 * k, 5.4 * k);
      c.strokeRect(x - 2.7 * k, y - 2.7 * k, 5.4 * k, 5.4 * k);
    }
    if (st.nexuses) {
      for (const n of st.nexuses) this.drawNexus(ux(n), uz(n), n.team, isAlive(n));
    } else {
      const w = this.bounds.maxX - this.bounds.minX, h = this.bounds.maxZ - this.bounds.minZ;
      const blue = st.map?.blueNexus ?? { x: this.bounds.minX + w * .12, z: this.bounds.minZ + h * .88 };
      const red = st.map?.redNexus ?? { x: this.bounds.minX + w * .88, z: this.bounds.minZ + h * .12 };
      this.drawNexus(blue.x, blue.z, 'blue', true);
      this.drawNexus(red.x, red.z, 'red', true);
    }
    if (st.minions) {
      for (let i = 0; i < st.minions.length; i++) {
        const m = st.minions[i];
        if (!isAlive(m) || m.visible === false) continue;
        c.fillStyle = this.teamColor(m.team);
        c.fillRect(this.mx(ux(m)) - k, this.my(uz(m)) - k, 2 * k, 2 * k);
      }
    }
    if (st.camps) for (const m of st.camps) this.drawMonster(m, pulse);
    if (st.monsters) for (const m of st.monsters) this.drawMonster(m, pulse);
    if (!st.camps && !st.monsters && !st.champions) for (const m of this.layout.camps) this.drawMonster(m, pulse);

    if (st.convoys) for (const t of st.convoys) this.drawConvoy(t, pulse);
    if (st.trucks) for (const t of st.trucks) this.drawConvoy(t, pulse);

    let player: MinimapUnit | null = st.player ?? null;
    if (st.champions) {
      for (const ch of st.champions) {
        if (ch.isPlayer || (st.playerId !== undefined && ch.id === st.playerId)) {
          player = ch;
          continue;
        }
        if (!isAlive(ch) || ch.visible === false) continue;
        const x = this.mx(ux(ch)), y = this.my(uz(ch));
        c.fillStyle = this.teamColor(ch.team);
        c.strokeStyle = '#07101b'; c.lineWidth = 2 * k;
        c.beginPath(); c.arc(x, y, 4.3 * k, 0, Math.PI * 2); c.fill(); c.stroke();
        c.fillStyle = '#F0E6D2'; c.font = 'bold ' + Math.round(6 * k) + 'px sans-serif';
        c.textAlign = 'center'; c.textBaseline = 'middle';
        if (ch.name) c.fillText(ch.name.charAt(0).toUpperCase(), x, y + .3 * k);
      }
    }
    if (player && isAlive(player)) {
      const x = this.mx(ux(player)), y = this.my(uz(player));
      c.strokeStyle = 'rgba(10,200,185,' + (.35 + pulse * .5) + ')';
      c.lineWidth = 1.5 * k;
      c.beginPath(); c.arc(x, y, (7 + pulse * 2) * k, 0, Math.PI * 2); c.stroke();
      c.fillStyle = CYAN; c.strokeStyle = '#ffffff'; c.lineWidth = 1.8 * k;
      c.beginPath(); c.arc(x, y, 5 * k, 0, Math.PI * 2); c.fill(); c.stroke();
    }
    if (st.camera) {
      const cam = st.camera;
      const w = (cam.width ?? 35) / (this.bounds.maxX - this.bounds.minX) * s;
      const h = (cam.height ?? 28) / (this.bounds.maxZ - this.bounds.minZ) * s;
      c.strokeStyle = 'rgba(240,230,210,.8)'; c.lineWidth = k;
      c.strokeRect(this.mx(cam.x) - w / 2, this.my(cam.z) - h / 2, w, h);
    }
    for (let i = this.pings.length - 1; i >= 0; i--) {
      const p = this.pings[i], age = (now - p.start) / 1400;
      if (age >= 1) { this.pings.splice(i, 1); continue; }
      c.strokeStyle = 'rgba(255,220,130,' + (1 - age) + ')';
      c.lineWidth = 2 * k;
      c.beginPath(); c.arc(this.mx(p.x), this.my(p.z), (3 + age * 16) * k, 0, Math.PI * 2); c.stroke();
    }
  }

  private drawNexus(wx: number, wz: number, team: string | undefined, alive: boolean): void {
    const c = this.ctx, k = this.size / 200, x = this.mx(wx), y = this.my(wz);
    c.beginPath();
    c.moveTo(x, y - 7 * k); c.lineTo(x + 6 * k, y); c.lineTo(x, y + 7 * k); c.lineTo(x - 6 * k, y); c.closePath();
    c.fillStyle = alive ? this.teamColor(team) : '#444';
    c.strokeStyle = '#F0E6D2'; c.lineWidth = 1.2 * k;
    c.fill(); c.stroke();
  }

  private drawMonster(m: MinimapUnit, pulse: number): void {
    if (m.visible === false) return;
    const c = this.ctx, k = this.size / 200, x = this.mx(ux(m)), y = this.my(uz(m));
    const boss = m.isBoss || /boss|behemoth|apex/i.test(m.type ?? '');
    const alive = isAlive(m);
    const color = boss ? '#C084FC' : /arcane|briar|purple/i.test(m.type ?? '') ? '#A855F7' : '#E8C66A';
    const r = (boss ? 6.5 : 3.5) * k;
    if (!alive) {
      c.strokeStyle = boss ? 'rgba(192,132,252,.65)' : 'rgba(200,170,110,.5)';
      c.lineWidth = 1.2 * k;
      c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.stroke();
      if (m.respawnTimer && m.respawnTimer > 0) {
        c.fillStyle = '#F0E6D2'; c.font = Math.round(7 * k) + 'px sans-serif';
        c.textAlign = 'center'; c.textBaseline = 'middle';
        c.fillText(String(Math.ceil(m.respawnTimer)), x, y + r + 5 * k);
      }
      return;
    }
    if (boss || m.state === 'emerging' || m.state === 'hunting') {
      c.strokeStyle = boss ? 'rgba(192,132,252,.7)' : 'rgba(255,159,28,.7)';
      c.lineWidth = 1.3 * k;
      c.beginPath(); c.arc(x, y, r + (2 + pulse * 3) * k, 0, Math.PI * 2); c.stroke();
    }
    c.beginPath();
    if (boss) {
      for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * .5 : r;
        const px = x + Math.cos(a) * rr, py = y + Math.sin(a) * rr;
        if (i === 0) c.moveTo(px, py); else c.lineTo(px, py);
      }
    } else {
      c.moveTo(x, y - r); c.lineTo(x + r, y); c.lineTo(x, y + r); c.lineTo(x - r, y);
    }
    c.closePath();
    c.fillStyle = m.team && m.team !== 'neutral' ? this.teamColor(m.team) : color;
    c.strokeStyle = '#090f16'; c.lineWidth = 1.2 * k;
    c.fill(); c.stroke();
  }

  private drawConvoy(t: MinimapUnit, pulse: number): void {
    if (!isAlive(t) || t.visible === false) return;
    const c = this.ctx, k = this.size / 200, x = this.mx(ux(t)), y = this.my(uz(t));
    let angle: number;
    if (t.direction) angle = Math.atan2(t.direction.z, t.direction.x);
    else if (t.heading !== undefined) angle = t.heading;
    else if (t.rotation !== undefined) {
      // Simulation rotation: atan2(dx, dz), so zero faces positive Z.
      angle = Math.atan2(Math.cos(t.rotation), Math.sin(t.rotation));
    } else angle = t.team === 'red' ? Math.PI * .75 : -Math.PI * .25;

    c.strokeStyle = 'rgba(255,159,28,' + (.25 + pulse * .55) + ')';
    c.lineWidth = 1.5 * k;
    c.beginPath(); c.arc(x, y, (6 + pulse * 4) * k, 0, Math.PI * 2); c.stroke();
    c.save();
    c.translate(x, y); c.rotate(angle);
    c.fillStyle = AMBER; c.strokeStyle = '#17120b'; c.lineWidth = 1.3 * k;
    c.fillRect(-5 * k, -3 * k, 7 * k, 6 * k);
    c.strokeRect(-5 * k, -3 * k, 7 * k, 6 * k);
    c.beginPath(); c.moveTo(2 * k, -3 * k); c.lineTo(7 * k, 0); c.lineTo(2 * k, 3 * k); c.closePath();
    c.fill(); c.stroke();
    c.fillStyle = this.teamColor(t.team);
    c.fillRect(-4 * k, -1.5 * k, 4 * k, 3 * k);
    c.restore();
    if (t.hp !== undefined && t.maxHp) {
      c.fillStyle = '#07101b'; c.fillRect(x - 6 * k, y + 6 * k, 12 * k, 2.5 * k);
      c.fillStyle = this.teamColor(t.team);
      c.fillRect(x - 6 * k, y + 6 * k, 12 * k * Math.max(0, Math.min(1, t.hp / t.maxHp)), 2.5 * k);
    }
  }

  private eventWorld(e: PointerEvent): { x: number; z: number } {
    const r = this.canvas.getBoundingClientRect();
    const u = Math.max(0, Math.min(1, (e.clientX - r.left) / Math.max(1, r.width)));
    const v = Math.max(0, Math.min(1, (e.clientY - r.top) / Math.max(1, r.height)));
    return {
      x: this.bounds.minX + u * (this.bounds.maxX - this.bounds.minX),
      z: this.bounds.minZ + v * (this.bounds.maxZ - this.bounds.minZ)
    };
  }
  private onPointerDown = (e: PointerEvent): void => {
    e.stopPropagation();
    if (e.button !== 0 && e.button !== 2) return;
    e.preventDefault();
    const p = this.eventWorld(e);
    if (e.button === 2 || e.altKey) {
      this.ping(p.x, p.z);
      this.options.onPing?.(p.x, p.z);
      return;
    }
    this.dragging = true;
    this.canvas.setPointerCapture(e.pointerId);
    this.ping(p.x, p.z);
    this.options.onMapClick?.(p.x, p.z);
  };
  private onPointerMove = (e: PointerEvent): void => {
    if (!this.dragging) return;
    e.stopPropagation();
    const p = this.eventWorld(e);
    this.options.onMapClick?.(p.x, p.z);
  };
  private onPointerUp = (e: PointerEvent): void => {
    this.dragging = false;
    if (this.canvas.hasPointerCapture(e.pointerId)) this.canvas.releasePointerCapture(e.pointerId);
    e.stopPropagation();
  };
  private onContext = (e: Event): void => { e.preventDefault(); e.stopPropagation(); };

  show(): void { this.element.hidden = false; this.resize(); }
  hide(): void { this.element.hidden = true; this.dragging = false; }
  destroy(): void {
    this.destroyed = true;
    cancelAnimationFrame(this.raf);
    this.observer?.disconnect();
    window.removeEventListener('resize', this.resize);
    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
    this.canvas.removeEventListener('pointermove', this.onPointerMove);
    this.canvas.removeEventListener('pointerup', this.onPointerUp);
    this.canvas.removeEventListener('pointercancel', this.onPointerUp);
    this.canvas.removeEventListener('contextmenu', this.onContext);
    this.element.remove();
    this.pings.length = 0;
  }
}
