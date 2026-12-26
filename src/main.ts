import * as THREE from 'three';
import {
  MobaRenderer,
  MobaCamera,
  MobaInput,
  MobaModelLoader,
  type EngineContext,
  type Team,
} from './engine';

// UI pod
import { ChampionSelect, type MatchStartConfig } from './ui/ChampionSelect';
import { HudManager, type HudState } from './ui/HudManager';
import { Minimap } from './ui/Minimap';
// VFX + audio pods
import { VfxSystem } from './vfx/VfxSystem';
import { audioManager } from './audio/AudioManager';
// Rigging / animation pod
import { normalizeAndAdaptRig, type AdaptedRig, type RigCategory } from './animation/RigAdapter';
import { AnimatorSystem } from './animation/AnimatorSystem';
// Gameplay pod (src/game) and map/world pod (src/world)
import { MatchEngine, fountainOf, type GameEvent, type GameMode, type ChampionState } from './game';
import {
  buildArena,
  type createJungleMonster,
  createJungleMonsterMesh,
  createConvoyVehicle,
  convoyVariantForType,
  convoyStateForHp,
  type ArenaHandle,
  type JungleMonsterRig,
  type ConvoyVehicleRig,
} from './world/index';

type UnitKind = 'champion' | 'minion' | 'turret' | 'nexus' | 'convoy' | 'monster';

interface UnitVisual {
  id: string;
  kind: UnitKind;
  root: THREE.Group;
  team: Team;
  rig: AdaptedRig | null;
  monster: JungleMonsterRig | null;
  convoy: ConvoyVehicleRig | null;
  hpBar: THREE.Group | null;
  hpFill: THREE.Mesh | null;
  lastX: number;
  lastZ: number;
  alive: boolean;
  animated: boolean;
}

const TEAM_HEX: Record<Team, number> = { blue: 0x2f7dff, red: 0xe23b3b, neutral: 0xc9a24a };

async function boot(): Promise<void> {
  const appRoot = document.getElementById('app') ?? document.body;
  const hudRoot = document.getElementById('hud-root') ?? document.body;

  const renderer = new MobaRenderer({ container: appRoot });
  const scene = renderer.scene;
  const camera = new MobaCamera(renderer.canvas, renderer.aspect, { pitchDeg: 55, yawDeg: 0 });
  const input = new MobaInput(renderer.canvas, camera.camera, { playerTeam: 'blue', scene });
  const models = new MobaModelLoader();
  const vfx = new VfxSystem(scene);
  const animator = new AnimatorSystem({ forward: '+z' });

  void audioManager.preload().catch(() => undefined);

  // ------------------------------------------------------------------ match state
  let match: MatchEngine | null = null;
  let arena: ArenaHandle | null = null;
  let hud: HudManager | null = null;
  let mode: GameMode = '3v3';
  let ended = false;
  const visuals = new Map<string, UnitVisual>();
  const pendingLoads = new Set<string>();
  const projectileMeshes = new Map<string, THREE.Mesh>();
  const zoneMeshes = new Map<string, THREE.Mesh>();
  const matchRoot = new THREE.Group();
  matchRoot.name = 'match.root';
  scene.add(matchRoot);

  const projectileGeo = new THREE.SphereGeometry(0.28, 10, 8);

  // ------------------------------------------------------------------ champion select
  const select = new ChampionSelect(hudRoot, {
    mode: '3v3',
    onStartMatch: (config: MatchStartConfig) => {
      void startMatch(config.mode, config.championId);
    },
  });
  select.show('mode');

  async function startMatch(nextMode: GameMode, championId: string): Promise<void> {
    teardownMatch();
    mode = nextMode;
    ended = false;
    select.hide();

    arena = buildArena(scene, { mode });
    const layout = arena.layout;
    renderer.addArenaEdgeFade(arena.group, layout.mapSize / 2 + 4);
    camera.setBounds({
      minX: layout.bounds.minX,
      maxX: layout.bounds.maxX,
      minZ: layout.bounds.minZ,
      maxZ: layout.bounds.maxZ,
    });

    match = new MatchEngine({ mode });
    await match.whenReady().catch(() => false);
    match.startMatch({ mode, playerChampionId: championId, playerTeam: 'blue' });
    match.onEvent(handleEvent);

    hud = new HudManager(hudRoot, {
      mode,
      champion: championId,
      mapSize: layout.mapSize,
      onAbility: (key) => castSlot(key),
      onUpgradeAbility: (key) => {
        match?.upgradeAbility(key);
      },
      onRecall: () => recall(),
      onAttack: () => {
        input.armedSlot = 'attackMove';
      },
      onMapClick: (x, z) => camera.focusPosition(x, z),
      onPing: (x, z) => vfx.spawnAoERing({ x, z }, 2.5, 0xffd24d, 0.8),
      onRestart: () => {
        select.show('champion');
        hud?.hide();
      },
      onExit: () => {
        teardownMatch();
        select.show('mode');
      },
    });
    hud.show();
    // HudManager owns its embedded Minimap; keep a typed reference for integration checks.
    const minimap: Minimap = hud.minimap;
    minimap.update({ mode, mapSize: layout.mapSize });

    const player = match.getPlayer();
    if (player) {
      camera.focusPosition(player.x, player.z);
    }
    camera.setToggleLock(true);
  }

  function teardownMatch(): void {
    for (const v of visuals.values()) removeVisual(v);
    visuals.clear();
    for (const m of projectileMeshes.values()) m.removeFromParent();
    projectileMeshes.clear();
    for (const m of zoneMeshes.values()) m.removeFromParent();
    zoneMeshes.clear();
    arena?.dispose();
    arena = null;
    hud?.destroy();
    hud = null;
    match = null;
    vfx.clear();
    animator.dispose();
  }

  function removeVisual(v: UnitVisual): void {
    if (v.animated) animator.unregisterEntity(v.id);
    input.unregisterTarget(v.id);
    v.root.removeFromParent();
    v.monster?.dispose();
    v.convoy?.dispose();
  }

  // ------------------------------------------------------------------ commands
  function castSlot(slot: 'Q' | 'W' | 'E' | 'R', aim?: THREE.Vector3, hovered?: string | null): void {
    if (!match) return;
    const p = match.getPlayer();
    if (!p) return;
    const target = aim ?? input.cursorWorldPos;
    const res = match.castAbility(slot, target.x, target.z, hovered ?? undefined);
    if (!res.ok && res.reason) hud?.showBanner('info', slot + ' unavailable', res.reason.replace(/_/g, ' '));
  }

  function recall(): void {
    if (!match) return;
    const p = match.getPlayer();
    if (!p) return;
    const f = fountainOf(match.map, p.team);
    match.issueMove(f.x, f.z);
    vfx.spawnAoERing({ x: p.x, z: p.z }, 2, 0x6fd3ff, 0.8);
  }

  function stop(): void {
    const p = match?.getPlayer();
    if (!p) return;
    p.moveTarget = null;
    p.attackTargetId = null;
    p.attackMoveTarget = null;
  }

  input.on({
    onMoveCommand(point) {
      if (!match) return;
      match.issueMove(point.x, point.z);
    },
    onAttackCommand(targetId) {
      if (!match) return;
      match.issueAttack(targetId);
    },
    onAttackMove(point) {
      if (!match) return;
      match.issueAttackMove(point.x, point.z);
    },
    onCastAbility(slot, aim, hovered) {
      if (!match) return;
      if (slot === 'Q' || slot === 'W' || slot === 'E' || slot === 'R') castSlot(slot, aim, hovered);
      else vfx.spawnAoERing({ x: aim.x, z: aim.z }, 1.6, 0xfff27a, 0.5);
    },
    onStop: stop,
    onRecall: recall,
    onItem(slot) {
      if (!match) return;
      if (match.buyStatUpgrade()) hud?.showBanner('info', 'Upgrade purchased', 'Item slot ' + slot);
    },
  });

  // ------------------------------------------------------------------ events -> vfx / audio / animation / hud
  function posOf(id: string | undefined): { x: number; z: number } | null {
    if (!id || !match) return null;
    const e = match.findEntity(id);
    return e ? { x: e.x, z: e.z } : null;
  }

  function handleEvent(e: GameEvent): void {
    hud?.handleEvent(e);
    const src = posOf(e.sourceId);
    const tgt = posOf(e.targetId);
    const at = e.x !== undefined && e.z !== undefined ? { x: e.x, z: e.z } : tgt ?? src;
    const color = e.color ?? 0x66ccff;

    switch (e.type) {
      case 'ability_cast': {
        if (e.slot) audioManager.playSpellCast(e.slot);
        if (e.sourceId && visuals.get(e.sourceId)?.animated && e.slot) animator.triggerCast(e.sourceId, e.slot);
        if (src && e.slot === 'R') vfx.spawnAoERing(src, 4, color, 0.9);
        break;
      }
      case 'auto_attack': {
        audioManager.playWeaponSwing();
        if (e.sourceId && visuals.get(e.sourceId)?.animated) animator.triggerAttack(e.sourceId);
        const v = e.sourceId ? visuals.get(e.sourceId) : undefined;
        if (src && tgt && v?.kind === 'champion') {
          vfx.spawnWeaponSwing(src, { x: tgt.x - src.x, z: tgt.z - src.z }, color);
        } else if (src && tgt && v?.kind === 'turret') {
          audioManager.playTurretShot();
          vfx.spawnTurretBeam({ x: src.x, y: 3.6, z: src.z }, { x: tgt.x, y: 1, z: tgt.z }, v.team === 'blue' ? 0x55aaff : 0xff5555);
        }
        break;
      }
      case 'damage': {
        if (tgt) vfx.spawnHitSpark({ x: tgt.x, y: 1.2, z: tgt.z }, color);
        if (e.targetId && visuals.get(e.targetId)?.animated) animator.triggerImpact(e.targetId);
        if (e.sourceId && match?.champions.some((c) => c.id === e.sourceId && c.isPlayer)) audioManager.playAutoAttack();
        break;
      }
      case 'projectile_hit': {
        if (at) vfx.spawnHitSpark({ x: at.x, y: 1, z: at.z }, color);
        break;
      }
      case 'aoe_triggered': {
        if (at) vfx.spawnAoERing(at, Number(e.data?.radius ?? 3), color, 0.7);
        break;
      }
      case 'level_up': {
        if (src) vfx.spawnLevelUp(src);
        break;
      }
      case 'champion_killed': {
        if (e.targetId && visuals.get(e.targetId)?.animated) animator.triggerDeath(e.targetId);
        const victim = match?.champions.find((c) => c.id === e.targetId);
        const killer = match?.champions.find((c) => c.id === e.sourceId);
        if (victim?.isPlayer || killer?.isPlayer) audioManager.playKillSting();
        break;
      }
      case 'champion_respawned': {
        if (e.targetId && visuals.get(e.targetId)?.animated) animator.triggerRespawn(e.targetId);
        break;
      }
      case 'monster_spawned': {
        audioManager.playJungleRoar();
        break;
      }
      case 'monster_slain': {
        audioManager.playObjectiveSting();
        break;
      }
      case 'convoy_destroyed': {
        audioManager.playTruckExplosion();
        if (at) vfx.spawnTruckExplosion(at, 1.2);
        if (e.targetId && visuals.get(e.targetId)?.animated) animator.triggerExplosion(e.targetId);
        break;
      }
      case 'convoy_delivered':
      case 'turret_destroyed': {
        audioManager.playObjectiveSting();
        break;
      }
      case 'match_ended': {
        ended = true;
        const victory = match?.winner === match?.playerTeam;
        if (victory) audioManager.playVictory();
        else audioManager.playDefeat();
        const p = match?.getPlayer();
        hud?.showEndScreen(victory, {
          kills: p?.kills,
          deaths: p?.deaths,
          assists: p?.assists,
          cs: p?.cs,
          gold: p?.gold,
          level: p?.level,
          time: match?.time,
        });
        break;
      }
      default:
        break;
    }
  }

  // ------------------------------------------------------------------ visuals
  function makeHpBar(width: number, height: number, team: Team): { bar: THREE.Group; fill: THREE.Mesh } {
    const bar = new THREE.Group();
    const bg = new THREE.Mesh(new THREE.PlaneGeometry(width, 0.22), new THREE.MeshBasicMaterial({ color: 0x101418, depthTest: false }));
    const fill = new THREE.Mesh(new THREE.PlaneGeometry(width, 0.16), new THREE.MeshBasicMaterial({ color: team === 'blue' ? 0x3ddc84 : team === 'red' ? 0xff4d4d : 0xffc94d, depthTest: false }));
    bg.renderOrder = 20;
    fill.renderOrder = 21;
    fill.position.z = 0.001;
    bar.add(bg, fill);
    bar.position.y = height;
    bar.name = 'hpbar';
    return { bar, fill };
  }

  function createVisual(id: string, kind: UnitKind, team: Team, championId?: string): UnitVisual {
    const root = new THREE.Group();
    root.name = kind + ':' + id;
    matchRoot.add(root);
    const v: UnitVisual = {
      id, kind, root, team, rig: null, monster: null, convoy: null,
      hpBar: null, hpFill: null, lastX: 0, lastZ: 0, alive: true, animated: false,
    };
    visuals.set(id, v);

    if (kind === 'monster' || kind === 'convoy') return v; // filled by caller with a specialized rig

    const fallbackKind = kind === 'champion' ? 'champion' : kind === 'minion' ? 'minion' : 'prop';
    const modelId = kind === 'champion' && championId ? championId : kind;
    pendingLoads.add(id);
    void models
      .load(modelId, {
        kind: fallbackKind,
        team,
        targetHeight: kind === 'champion' ? 2.4 : kind === 'minion' ? 1.5 : 1,
      })
      .then((loaded) => {
        pendingLoads.delete(id);
        if (visuals.get(id) !== v) return;
        root.userData.modelUrl = loaded.url;
        if (kind === 'champion' || kind === 'minion') {
          const category: RigCategory = kind === 'champion' ? 'champion' : 'minion';
          const rig = normalizeAndAdaptRig(loaded.root, {
            category,
            modelId,
            animations: loaded.animations,
            sourceForward: '+z',
            forwardAxis: '+z',
          });
          v.rig = rig;
          root.add(rig.root);
          if (kind === 'champion') {
            animator.registerChampion(id, rig.root, championId);
            v.animated = true;
          }
        } else {
          root.add(loaded.root);
        }
      })
      .catch(() => pendingLoads.delete(id));

    if (kind !== 'nexus') {
      const { bar, fill } = makeHpBar(kind === 'champion' ? 1.8 : kind === 'turret' ? 2.2 : 1.1, kind === 'champion' ? 3.1 : kind === 'turret' ? 5.4 : 2.0, team);
      v.hpBar = bar;
      v.hpFill = fill;
      root.add(bar);
    }
    if (kind !== 'turret' && kind !== 'nexus') input.registerTarget(id, root, team);
    else input.registerTarget(id, root, team);
    return v;
  }

  function ensureVisual(id: string, kind: UnitKind, team: Team, extra?: { championId?: string; monsterType?: string; convoyType?: 'supply' | 'tanker' | 'siege' }): UnitVisual {
    let v = visuals.get(id);
    if (v) return v;
    if (kind === 'monster') {
      const mv = createVisual(id, kind, 'neutral');
      v = mv;
      const monsterKind = (extra?.monsterType ?? 'wolf') as Parameters<typeof createJungleMonster>[0];
      // Procedural fallback shows immediately; registered monsters swap in their GLB.
      const rig = createJungleMonsterMesh(monsterKind);
      void models.resolveModel(monsterKind).then(async (url) => {
        if (!url || visuals.get(id) !== mv) return;
        const loaded = await models.load(monsterKind, { kind: 'jungle', team: 'neutral' });
        if (visuals.get(id) === mv && loaded.source === 'glb') {
          rig.applyGlb(loaded.root);
          mv.root.userData.modelUrl = loaded.url;
        }
      });
      v.monster = rig;
      v.root.add(rig.group);
      animator.registerMonster(id, rig.group, extra?.monsterType);
      v.animated = true;
      const { bar, fill } = makeHpBar(2.0, rig.height + 0.6, 'neutral');
      v.hpBar = bar;
      v.hpFill = fill;
      v.root.add(bar);
      input.registerTarget(id, v.root, 'neutral');
      return v;
    }
    if (kind === 'convoy') {
      const cv = createVisual(id, kind, team);
      v = cv;
      const rig = createConvoyVehicle({ variant: convoyVariantForType(extra?.convoyType ?? 'supply'), team });
      v.convoy = rig;
      v.root.add(rig.group);
      void models.resolveModel('supply_truck').then(async (url) => {
        if (!url || visuals.get(id) !== cv) return;
        const loaded = await models.load('supply_truck', { kind: 'prop', team });
        if (visuals.get(id) === cv && loaded.source === 'glb') {
          rig.applyGlb(loaded.root);
          cv.root.userData.modelUrl = loaded.url;
        }
      });
      animator.registerTruck(id, rig.group);
      v.animated = true;
      const { bar, fill } = makeHpBar(2.6, rig.dimensions.height + 0.6, team);
      v.hpBar = bar;
      v.hpFill = fill;
      v.root.add(bar);
      input.registerTarget(id, v.root, team);
      return v;
    }
    return createVisual(id, kind, team, extra?.championId);
  }

  function placeVisual(v: UnitVisual, x: number, z: number, rotation: number | null, alive: boolean, hp: number, maxHp: number, dt: number): void {
    const dx = x - v.lastX;
    const dz = z - v.lastZ;
    const speed = dt > 0 ? Math.hypot(dx, dz) / dt : 0;
    v.lastX = x;
    v.lastZ = z;
    v.root.position.set(x, 0, z);
    if (rotation !== null && !v.animated) v.root.rotation.y = rotation;
    if (v.animated) {
      if (rotation !== null) v.root.rotation.y = rotation;
      animator.setVelocity(v.id, dt > 0 ? dx / dt : 0, dt > 0 ? dz / dt : 0, rotation ?? undefined);
      if (alive && !v.alive) animator.triggerRespawn(v.id);
      if (!alive && v.alive && v.kind !== 'convoy') animator.triggerDeath(v.id);
    }
    v.monster?.update(dt);
    v.convoy?.update(dt, speed);
    v.alive = alive;
    v.root.visible = alive || v.kind === 'champion' || v.kind === 'convoy';
    if (v.kind === 'champion' && !alive) v.root.visible = false;
    input.setTargetable(v.id, alive);
    if (v.hpFill && v.hpBar) {
      const frac = Math.max(0, Math.min(1, maxHp > 0 ? hp / maxHp : 0));
      v.hpFill.scale.x = Math.max(0.0001, frac);
      const w = (v.hpFill.geometry as THREE.PlaneGeometry).parameters.width;
      v.hpFill.position.x = (-w * (1 - frac)) / 2;
      v.hpBar.quaternion.copy(camera.camera.quaternion);
      v.hpBar.visible = alive;
    }
  }

  function syncVisuals(dt: number): void {
    if (!match || !arena) return;
    const seen = new Set<string>();

    for (const c of match.champions) {
      const v = ensureVisual(c.id, 'champion', c.team, { championId: c.championId });
      seen.add(c.id);
      placeVisual(v, c.x, c.z, c.rotation, c.alive, c.hp, c.maxHp, dt);
    }
    for (const m of match.minions) {
      const v = ensureVisual(m.id, 'minion', m.team);
      seen.add(m.id);
      placeVisual(v, m.x, m.z, m.rotation, m.alive, m.hp, m.maxHp, dt);
    }
    for (const c of match.convoys) {
      const v = ensureVisual(c.id, 'convoy', c.team, { convoyType: c.type });
      seen.add(c.id);
      v.convoy?.setState(convoyStateForHp(c.hp, c.maxHp, c.alive));
      placeVisual(v, c.x, c.z, c.rotation, c.alive, c.hp, c.maxHp, dt);
    }
    for (const m of match.monsters) {
      const v = ensureVisual(m.id, 'monster', 'neutral', { monsterType: m.type });
      seen.add(m.id);
      placeVisual(v, m.x, m.z, m.rotation, m.alive, m.hp, m.maxHp, dt);
    }
    for (const t of match.turrets) {
      seen.add(t.id);
      const tv = arena.getTurret(t.id);
      if (tv) {
        if (tv.destroyed !== !t.alive) tv.setDestroyed(!t.alive);
        if (t.targetId) {
          const target = match.findEntity(t.targetId);
          if (target) tv.aimAt(target.x, target.z);
        }
        input.registerTarget(t.id, tv.group, t.team, t.alive);
      }
    }
    for (const n of match.nexuses) {
      seen.add(n.id);
      const nv = arena.nexuses[n.team];
      if (nv) {
        if (nv.destroyed !== !n.alive) nv.setDestroyed(!n.alive);
        input.registerTarget(n.id, nv.group, n.team, n.alive);
      }
    }

    for (const [id, v] of visuals) {
      if (!seen.has(id)) {
        removeVisual(v);
        visuals.delete(id);
      }
    }

    // Projectiles.
    const liveProj = new Set<string>();
    for (const p of match.projectiles) {
      if (!p.alive) continue;
      liveProj.add(p.id);
      let mesh = projectileMeshes.get(p.id);
      if (!mesh) {
        const col = p.color ? new THREE.Color(p.color) : new THREE.Color(TEAM_HEX[p.team === 'neutral' ? 'neutral' : p.team]);
        mesh = new THREE.Mesh(projectileGeo, new THREE.MeshBasicMaterial({ color: col }));
        mesh.scale.setScalar(Math.max(0.6, p.radius / 0.28));
        matchRoot.add(mesh);
        projectileMeshes.set(p.id, mesh);
      }
      mesh.position.set(p.x, p.source === 'turret' ? 2.6 : 1.1, p.z);
    }
    for (const [id, mesh] of projectileMeshes) {
      if (!liveProj.has(id)) {
        mesh.removeFromParent();
        (mesh.material as THREE.Material).dispose();
        projectileMeshes.delete(id);
      }
    }

    // AoE zones.
    const liveZones = new Set<string>();
    for (const z of match.zones) {
      if (!z.alive) continue;
      liveZones.add(z.id);
      let mesh = zoneMeshes.get(z.id);
      if (!mesh) {
        mesh = new THREE.Mesh(
          new THREE.RingGeometry(0.88, 1, 40),
          new THREE.MeshBasicMaterial({ color: z.color || 0x88ccff, transparent: true, opacity: 0.7, side: THREE.DoubleSide, depthWrite: false }),
        );
        mesh.rotation.x = -Math.PI / 2;
        matchRoot.add(mesh);
        zoneMeshes.set(z.id, mesh);
      }
      mesh.position.set(z.x, 0.08, z.z);
      mesh.scale.setScalar(Math.max(0.2, z.radius));
    }
    for (const [id, mesh] of zoneMeshes) {
      if (!liveZones.has(id)) {
        mesh.removeFromParent();
        mesh.geometry.dispose();
        (mesh.material as THREE.Material).dispose();
        zoneMeshes.delete(id);
      }
    }
  }

  // ------------------------------------------------------------------ HUD sync
  let hudAccum = 0;
  function syncHud(dt: number): void {
    if (!match || !hud) return;
    hudAccum += dt;
    if (hudAccum < 0.1) return;
    hudAccum = 0;
    const snap = match.getSnapshot();
    const p = snap.player;
    const unit = (u: { id: string; x: number; z: number; team?: string; alive?: boolean; hp?: number; maxHp?: number }) => ({
      id: u.id, x: u.x, z: u.z, team: u.team, alive: u.alive, hp: u.hp, maxHp: u.maxHp,
    });
    const state: HudState = {
      mode,
      time: snap.matchTime,
      matchTime: snap.matchTime,
      playerTeam: match.playerTeam,
      playerId: p?.id,
      player: p ? { ...unit(p), ...p, isPlayer: true } : null,
      champions: snap.champions.map((c: ChampionState) => ({ ...unit(c), ...c })),
      minions: snap.minions.map(unit),
      turrets: snap.turrets.map(unit),
      nexuses: snap.nexuses.map(unit),
      monsters: snap.forestMonsters.map((m) => ({ ...unit(m), isBoss: m.type === 'apex_behemoth' })),
      convoys: snap.convoys.map(unit),
      teamKills: { blue: snap.score.kills.blue, red: snap.score.kills.red },
      nextConvoyIn: snap.nextConvoyIn,
      camera: { x: camera.focus.x, z: camera.focus.z },
      map: {
        lanes: snap.mapConfig.lanes.map((l) => l.waypoints),
        convoyRoutes: snap.mapConfig.convoyRoutes.map((r) => r.waypoints),
        forestDens: snap.mapConfig.forestDens,
        blueNexus: snap.mapConfig.blueNexus,
        redNexus: snap.mapConfig.redNexus,
        bounds: snap.mapConfig.bounds,
        mapSize: snap.mapConfig.mapSize,
      },
    };
    hud.update(state);
  }

  // ------------------------------------------------------------------ engine context (debug / plugins)
  const ctx: EngineContext = {
    renderer,
    scene,
    camera,
    input,
    models,
    hudRoot,
    appRoot,
    elapsed: 0,
    sandbox: null,
    onUpdate: () => () => undefined,
  };
  (window as unknown as { __MOBA_ENGINE__?: EngineContext; __MOBA_MATCH__?: () => MatchEngine | null }).__MOBA_ENGINE__ = ctx;
  (window as unknown as { __MOBA_MATCH__?: () => MatchEngine | null }).__MOBA_MATCH__ = () => match;

  // ------------------------------------------------------------------ loop
  const clock = new THREE.Timer();
  clock.connect(document);
  let elapsed = 0;
  let lastW = 0;
  let lastH = 0;

  renderer.renderer.setAnimationLoop(() => {
    clock.update();
    const dt = Math.min(clock.getDelta(), 0.1);
    elapsed += dt;
    (ctx as { elapsed: number }).elapsed = elapsed;

    if (renderer.width !== lastW || renderer.height !== lastH) {
      lastW = renderer.width;
      lastH = renderer.height;
      camera.resize(renderer.aspect);
    }

    if (match) {
      if (!ended) match.update(dt);
      syncVisuals(dt);
      const p = match.getPlayer();
      if (p) {
        if (!camera.target) camera.setFollowTarget(null);
        // Follow the player while locked by tracking its position through a proxy object.
        followProxy.position.set(p.x, 0, p.z);
        if (camera.target !== followProxy) camera.setFollowTarget(followProxy);
      }
      syncHud(dt);
      arena?.update(dt);
    }

    input.update(dt);
    camera.update(dt);
    animator.update(dt);
    vfx.update(dt);

    renderer.focusShadows(camera.focus.x, camera.focus.z);
    renderer.render(camera.camera);
  });

  const followProxy = new THREE.Object3D();
}

boot().catch((err) => {
  console.error('[engine] boot failed', err);
});
