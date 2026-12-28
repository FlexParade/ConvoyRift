import * as THREE from 'three';
import {
  MobaRenderer,
  MobaCamera,
  MobaInput,
  MobaModelLoader,
  isTyping,
  type EngineContext,
  type Team,
} from './engine';

// UI pod
import { ChampionSelect, type MatchStartConfig } from './ui/ChampionSelect';
import { HudManager, type HudState } from './ui/HudManager';
import { Minimap } from './ui/Minimap';
import { resolveItemCatalog, tickFallbackInventory, type ShopItemDef } from './ui/ShopModal';
// VFX + audio pods
import { VfxSystem } from './vfx/VfxSystem';
import { audioManager } from './audio/AudioManager';
// Rigging / animation pod
import { normalizeAndAdaptRig, type AdaptedRig, type RigCategory } from './animation/RigAdapter';
import { AnimatorSystem } from './animation/AnimatorSystem';
import { createClothAccent, updateClothAccent, type ClothAccent } from './animation/ClothWind';
// Gameplay pod (src/game) and map/world pod (src/world)
import { MatchEngine, fountainOf, getChampionDef, getGroundHeight, type GameEvent, type GameMode, type ChampionState } from './game';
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
import { StealthBushField, resolveBushZones, updateStealthVisuals } from './world/StealthBushes';
import { applyStageModels } from './world/StageModels';
// Mobile touch + console controller support
import { TouchControls, type TouchAbility, type PotionKind } from './ui/TouchControls';
import { GamepadControls } from './engine/gamepad';
import { effectiveMoveSpeed, isStunned, hasEffect, isHiddenFromEnemies, openingSprintRemaining } from './game';

type UnitKind = 'champion' | 'minion' | 'turret' | 'nexus' | 'convoy' | 'monster';

/** Gameplay-provided model selection for lane mobs and forest monsters. */
interface MobVisualSpec {
  modelKey?: string;
  archetype?: string;
  scale?: number;
}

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
  /** World time until a death collapse should stay on screen. */
  deathHold: number;
  animated: boolean;
  cloth?: ClothAccent | null;
  speed?: number;
  championId?: string;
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
  let bushField: StealthBushField | null = null;
  let shopItems: ShopItemDef[] = resolveItemCatalog().items;
  let hiddenEnemies = new Set<string>();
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

    // Stealth bushes at MapConfig.bushes (falls back to arena brush patches if absent).
    {
      const resolved = resolveBushZones({
        mapConfig: match.map ?? arena.layout.source,
        match,
        layoutBrushPatches: arena.layout.brushPatches,
      });
      // Render our tall-grass clusters only for gameplay bush zones; fallback brush patches are already drawn by the arena.
      bushField = new StealthBushField({ zones: resolved.zones, render: resolved.fromMapConfig, parent: matchRoot });
      const bf = bushField;
      void bf.applyGlb(models).catch(() => false);
      void applyStageModels(arena, models, matchRoot).then((h) => { matchRoot.userData.stageModels = h.stats; }).catch(() => undefined);
      const catalog = resolveItemCatalog(match);
      shopItems = catalog.items;
    }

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
      itemCatalog: shopItems,
      onBuyItem: (itemId) => {
        if (!match) return;
        const res = match.buyItem(itemId) as { ok: boolean; reason?: string };
        if (!res.ok && res.reason) hud?.showBanner('info', 'Cannot buy', res.reason.replace(/_/g, ' '));
      },
      onUseItemSlot: (slotIndex) => {
        if (!match) return;
        hud?.pressItemSlot(slotIndex);
      },
      onUsePotionSlot: (slotIndex) => {
        if (!match) return;
        match.usePotion(slotIndex === 1 ? 'mana' : 'health');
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
    camera.setFreeLook(false);
    input.commandsSuspended = false;
    viewTools.hidden = false;
    setFreeCam(false);
  }

  function teardownMatch(): void {
    bushField?.dispose();
    bushField = null;
    hiddenEnemies = new Set();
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
    camera.setFreeLook(false);
    input.commandsSuspended = false;
    viewTools.hidden = true;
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
      // 1-6 are the equipment slots (no active use); 7 / 8 drink the Health / Mana potion.
      if (slot >= 7) {
        const res = match.usePotion(slot === 8 ? 'mana' : 'health');
        hud?.pressPotionSlot(slot - 7);
        if (!res.ok && res.reason === 'empty_slot') hud?.showBanner('info', slot === 8 ? 'No Mana Potion' : 'No Healing Potion', 'Buy one in the Shop');
        return;
      }
      hud?.pressItemSlot(slot - 1);
    },
  });

  // ------------------------------------------------------------------ events -> vfx / audio / animation / hud
  function posOf(id: string | undefined): { x: number; z: number } | null {
    if (!id || !match) return null;
    const e = match.findEntity(id);
    return e ? { x: e.x, z: e.z } : null;
  }

  /** Per-champion signature palettes for weapon trails, muzzle flashes and cast bursts. */
  const CHAMPION_FX: Record<string, number> = {
    kaelen: 0xfbbf24, vespera: 0xa78bfa, bramwell: 0x94a3b8, sera: 0x7dd3fc, jettrix: 0xfb923c,
    mordekai: 0xf97316, nyxia: 0xf0abfc, orin: 0x38bdf8, taliah: 0xa3e635, garrick: 0xf59e0b,
    lyra: 0x67e8f9, zephyr: 0xc4b5fd, korr: 0xbae6fd, vexel: 0xbef264, solstice: 0xfef08a,
  };
  type FxStyle = 'slash' | 'cross' | 'slam' | 'shot' | 'bow' | 'cast';
  const CHAMPION_ATTACK_FX: Record<string, FxStyle> = {
    kaelen: 'cross', garrick: 'cross', vespera: 'slash', nyxia: 'cross', bramwell: 'slam', mordekai: 'slam', korr: 'slam',
    orin: 'slash', taliah: 'slash', solstice: 'slash', jettrix: 'shot', vexel: 'shot', lyra: 'bow', sera: 'cast', zephyr: 'cast',
  };
  function spawnChampionAttackVfx(championId: string, src: { x: number; z: number }, tgt: { x: number; z: number }, fallback: number | string): void {
    const col = CHAMPION_FX[championId] ?? fallback;
    const style = CHAMPION_ATTACK_FX[championId] ?? 'slash';
    const dir = { x: tgt.x - src.x, z: tgt.z - src.z };
    switch (style) {
      case 'cross':
        vfx.spawnWeaponSwing(src, dir, col, 2.6, Math.PI * 0.8);
        vfx.spawnWeaponSwing(src, { x: -dir.z, z: dir.x }, col, 2.2, Math.PI * 0.6);
        break;
      case 'slam':
        vfx.spawnWeaponSwing(src, dir, col, 3.0, Math.PI * 0.45);
        vfx.spawnAoERing({ x: tgt.x, z: tgt.z }, 1.6, col, 0.35);
        break;
      case 'shot':
        vfx.spawnHitSpark({ x: src.x + dir.x * 0.12, y: 1.35, z: src.z + dir.z * 0.12 }, col);
        vfx.spawnProjectile({ x: src.x, y: 1.3, z: src.z }, { x: tgt.x, y: 1.1, z: tgt.z }, col, 40, 0.16);
        break;
      case 'bow':
        vfx.spawnProjectile({ x: src.x, y: 1.4, z: src.z }, { x: tgt.x, y: 1.1, z: tgt.z }, col, 30, 0.14);
        vfx.spawnAoERing(src, 0.9, col, 0.25);
        break;
      case 'cast':
        vfx.spawnAoERing(src, 1.3, col, 0.35);
        vfx.spawnProjectile({ x: src.x, y: 1.6, z: src.z }, { x: tgt.x, y: 1.1, z: tgt.z }, col, 24, 0.24);
        break;
      default:
        vfx.spawnWeaponSwing(src, dir, col, 2.5, Math.PI * 0.75);
    }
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
        if (src) {
          const champ = match?.champions.find((c) => c.id === e.sourceId);
          const pal = CHAMPION_FX[champ?.championId ?? ''];
          if (pal) {
            vfx.spawnAoERing(src, e.slot === 'R' ? 3.2 : 1.8, pal, e.slot === 'R' ? 0.8 : 0.45);
            if (tgt && e.slot !== 'R') vfx.spawnProjectile({ x: src.x, y: 1.3, z: src.z }, { x: tgt.x, y: 1.1, z: tgt.z }, pal, 26, 0.18);
          }
        }
        break;
      }
      case 'auto_attack': {
        audioManager.playWeaponSwing();
        if (e.sourceId && visuals.get(e.sourceId)?.animated) animator.triggerAttack(e.sourceId);
        const v = e.sourceId ? visuals.get(e.sourceId) : undefined;
        if (src && tgt && v?.kind === 'champion') {
          const champ = match?.champions.find((c) => c.id === e.sourceId);
          spawnChampionAttackVfx(champ?.championId ?? '', src, tgt, color);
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
      case 'aoe_triggered':
        if (e.sourceId && visuals.get(e.sourceId)?.animated) {
          const isTele = !!(e.data as { telegraph?: boolean } | undefined)?.telegraph;
          if (isTele) animator.triggerCast(e.sourceId, 'Q');
          else animator.triggerAttack(e.sourceId);
        } {
        if (at) vfx.spawnAoERing(at, Number(e.data?.radius ?? e.amount ?? 3), color, Number(e.data?.duration ?? 0.7));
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

  /**
   * Team readability for lane mobs: Meshy minion/elite textures are neutral, so tint cloned
   * materials toward the team colour and add a team-coloured ground ring.
   */
  function applyTeamTint(obj: THREE.Object3D, team: Team): void {
    const tint = new THREE.Color(TEAM_HEX[team]);
    const seen = new Map<THREE.Material, THREE.Material>();
    const cloneTint = (m: THREE.Material): THREE.Material => {
      let c = seen.get(m);
      if (!c) {
        c = m.clone();
        const std = c as THREE.MeshStandardMaterial;
        // Gentle tint that multiplies the GLB albedo instead of washing it out; team ring carries readability.
        if (std.color) std.color.lerp(tint, std.map ? 0.2 : 0.42);
        if (std.emissive && !std.map) {
          std.emissive.lerp(tint, 0.2);
          std.emissiveIntensity = Math.max(std.emissiveIntensity ?? 1, 0.15);
        }
        seen.set(m, c);
      }
      return c;
    };
    obj.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh || !mesh.material) return;
      mesh.material = Array.isArray(mesh.material) ? mesh.material.map(cloneTint) : cloneTint(mesh.material);
    });
  }

  function addTeamRing(root: THREE.Group, team: Team, radius: number): void {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(radius * 0.74, radius, 28),
      new THREE.MeshBasicMaterial({ color: TEAM_HEX[team], transparent: true, opacity: 0.92, side: THREE.DoubleSide, depthWrite: false }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.05;
    ring.name = 'teamRing';
    ring.renderOrder = 3;
    root.add(ring);
  }

  /** First candidate model id registered in assets/models/manifest.json, else null (procedural fallback). */
  async function firstRegisteredModel(candidates: (string | undefined | null)[]): Promise<string | null> {
    for (const c of candidates) {
      if (!c) continue;
      const url = await models.resolveModel(c);
      if (url) return c;
    }
    return null;
  }

  function createVisual(id: string, kind: UnitKind, team: Team, championId?: string, mob?: MobVisualSpec): UnitVisual {
    const root = new THREE.Group();
    root.name = kind + ':' + id;
    matchRoot.add(root);
    const v: UnitVisual = {
      id, kind, root, team, rig: null, monster: null, convoy: null,
      hpBar: null, hpFill: null, lastX: 0, lastZ: 0, alive: true, deathHold: 0, animated: false,
    };
    visuals.set(id, v);

    if (kind === 'monster' || kind === 'convoy') return v; // filled by caller with a specialized rig

    const fallbackKind = kind === 'champion' ? 'champion' : kind === 'minion' ? 'minion' : 'prop';
    const mobScale = kind === 'minion' && mob?.scale && mob.scale > 0 ? mob.scale : 1;
    const isElite = kind === 'minion' && (mob?.archetype === 'lane_elite' || mob?.modelKey === 'lane_elite');
    if (kind === 'minion') {
      addTeamRing(root, team, (isElite ? 1.25 : 0.8) * mobScale);
      root.userData.modelKey = mob?.modelKey ?? mob?.archetype ?? 'lane_minion';
      root.userData.archetype = mob?.archetype ?? null;
      root.userData.scale = mobScale;
    }
    pendingLoads.add(id);
    const resolveId: Promise<string> = kind === 'champion' && championId
      ? Promise.resolve(championId)
      : kind === 'minion'
        // Prefer the gameplay modelKey, then the archetype; caster minions use modelKey
        // 'lane_minion_caster' (not shipped) and fall back to the lane_minion Meshy model.
        ? firstRegisteredModel([mob?.modelKey, mob?.archetype, isElite ? 'lane_elite' : 'lane_minion']).then((k) => k ?? 'minion')
        : Promise.resolve(kind);
    void resolveId
      .then((modelId) => models
      .load(modelId, {
        kind: fallbackKind,
        team,
        targetHeight: kind === 'champion' ? 2.4 : kind === 'minion' ? (isElite ? 1.6 : 1.5) * mobScale : 1,
      })
      .then((loaded) => {
        pendingLoads.delete(id);
        if (visuals.get(id) !== v) return;
        root.userData.modelUrl = loaded.url;
        root.userData.modelSource = loaded.source;
        root.userData.resolvedModelKey = modelId;
        if (kind === 'minion' && loaded.source === 'glb') applyTeamTint(loaded.root, team);
        if (kind === 'champion' || kind === 'minion') {
          const category: RigCategory = kind === 'champion' ? 'champion' : 'minion';
          const rig = normalizeAndAdaptRig(loaded.root, {
            category,
            modelId,
            targetHeight: kind === 'champion' ? 1.9 : isElite ? 1.55 : 1.3,
            animations: loaded.animations,
            sourceForward: '+z',
            forwardAxis: '+z',
          });
          v.rig = rig;
          root.add(rig.root);
          if (kind === 'champion') {
            animator.registerChampion(id, rig.root, championId);
            v.animated = true;
            if (championId) {
              const cloth = createClothAccent(championId);
              root.add(cloth.group);
              cloth.group.visible = loaded.source !== 'glb';
              v.cloth = cloth;
            }
          } else {
            animator.registerMonster(id, rig.root, String(root.userData.modelKey ?? (isElite ? 'lane_elite' : 'lane_minion')));
            v.animated = true;
          }
        } else {
          root.add(loaded.root);
        }
      }))
      .catch(() => pendingLoads.delete(id));

    if (kind !== 'nexus') {
      const { bar, fill } = makeHpBar(kind === 'champion' ? 1.8 : kind === 'turret' ? 2.2 : isElite ? 1.45 : 1.1, kind === 'champion' ? 3.1 : kind === 'turret' ? 5.4 : 2.0 * mobScale, team);
      v.hpBar = bar;
      v.hpFill = fill;
      root.add(bar);
    }
    if (kind !== 'turret' && kind !== 'nexus') input.registerTarget(id, root, team);
    else input.registerTarget(id, root, team);
    return v;
  }

  function monsterTargetHeight(key: string, isJungleBoss?: boolean, isLaneGuardian?: boolean): number {
    if (isJungleBoss || key === 'apex_behemoth') return 4.2;
    if (isLaneGuardian) return key === 'lane_elite' ? 2.35 : 2.65;
    if (key === 'forest_stalker') return 1.45; // quadruped (~2.5m long): slightly bigger than 1.9m champion, not giant
    if (key === 'forest_shaman') return 2.25;  // ~1.18x champion height
    if (key === 'forest_golem') return 2.4;    // ~1.26x champion height
    return 2.25;
  }

  function ensureVisual(id: string, kind: UnitKind, team: Team, extra?: { championId?: string; monsterType?: string; modelKey?: string; archetype?: string; scale?: number; isJungleBoss?: boolean; isLaneGuardian?: boolean; convoyType?: 'supply' | 'tanker' | 'siege' }): UnitVisual {
    let v = visuals.get(id);
    if (v) return v;
    if (kind === 'monster') {
      const mv = createVisual(id, kind, 'neutral');
      v = mv;
      const monsterKind = (extra?.monsterType ?? 'wolf') as Parameters<typeof createJungleMonster>[0];
      const resolvedHint = String(extra?.modelKey ?? extra?.archetype ?? monsterKind);
      const targetH = monsterTargetHeight(resolvedHint, extra?.isJungleBoss, extra?.isLaneGuardian);
      // Procedural fallback shows immediately, sized to targetH; rigged Meshy GLB swaps in with skeletal AnimationMixer.
      const rig = createJungleMonsterMesh(monsterKind);
      const fallbackScale = rig.height > 1e-4 ? targetH / rig.height : 1;
      rig.group.scale.setScalar(fallbackScale);
      mv.root.userData.modelKey = resolvedHint;
      mv.root.userData.archetype = extra?.archetype ?? null;
      mv.root.userData.targetHeight = targetH;
      mv.root.userData.modelSource = 'fallback';
      void firstRegisteredModel([extra?.modelKey, extra?.archetype, monsterKind]).then(async (key) => {
        if (!key || visuals.get(id) !== mv) return;
        const loaded = await models.load(key, { kind: 'jungle', team: 'neutral' });
        if (visuals.get(id) === mv && loaded.source === 'glb') {
          const finalH = monsterTargetHeight(key, extra?.isJungleBoss, extra?.isLaneGuardian);
          const adapted = normalizeAndAdaptRig(loaded.root, {
            category: 'monster',
            modelId: key,
            targetHeight: finalH,
            animations: loaded.animations,
            sourceForward: '+z',
            forwardAxis: '+z',
          });
          rig.group.visible = false;
          rig.group.removeFromParent();
          rig.dispose();
          mv.monster = null;
          mv.rig = adapted;
          mv.root.add(adapted.root);
          animator.unregisterEntity(id);
          animator.registerMonster(id, adapted.root, key);
          mv.animated = true;
          mv.root.userData.modelUrl = loaded.url;
          mv.root.userData.modelSource = 'glb';
          mv.root.userData.resolvedModelKey = key;
          mv.root.userData.targetHeight = finalH;
          if (mv.hpBar) mv.hpBar.position.y = finalH + 0.65;
        }
      });
      v.monster = rig;
      v.root.add(rig.group);
      animator.registerMonster(id, rig.group, extra?.modelKey ?? extra?.monsterType);
      v.animated = true;
      const { bar, fill } = makeHpBar(extra?.isJungleBoss ? 2.8 : 2.0, targetH + 0.65, 'neutral');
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
      const ctype = extra?.convoyType ?? 'supply';
      const convoyKey = ctype === 'siege' ? 'convoy_truck_heavy' : ctype === 'tanker' ? 'convoy_escort_apc' : 'supply_truck';
      void firstRegisteredModel([convoyKey, 'supply_truck']).then(async (key) => {
        if (!key || visuals.get(id) !== cv) return;
        const loaded = await models.load(key, { kind: 'prop', team });
        if (visuals.get(id) === cv && loaded.source === 'glb') {
          rig.applyGlb(loaded.root);
          cv.root.userData.modelUrl = loaded.url;
          cv.root.userData.resolvedModelKey = key;
          cv.root.userData.modelSource = 'glb';
        }
      });
      // Stationed convoy is a single armored truck matching its exact solid OBB footprint.
      animator.registerTruck(id, rig.group);
      v.animated = true;
      const { bar, fill } = makeHpBar(2.6, rig.dimensions.height + 0.6, team);
      v.hpBar = bar;
      v.hpFill = fill;
      v.root.add(bar);
      input.registerTarget(id, v.root, team);
      return v;
    }
    return createVisual(id, kind, team, extra?.championId, extra);
  }

  function placeVisual(v: UnitVisual, x: number, z: number, rotation: number | null, alive: boolean, hp: number, maxHp: number, dt: number): void {
    const dx = x - v.lastX;
    const dz = z - v.lastZ;
    const speed = dt > 0 ? Math.hypot(dx, dz) / dt : 0;
    v.speed = speed > 40 ? 0 : speed;
    v.lastX = x;
    v.lastZ = z;
    const tNow = performance.now() * 0.001;
    let yOff = match ? getGroundHeight(match.map, x, z) : 0;
    if (v.kind === 'convoy' && alive && speed > 0.1) {
      // Subtle chassis suspension bounce + road roll while moving along the 3D highway
      yOff += Math.abs(Math.sin(tNow * 8.5 + (v.root.id % 7))) * 0.032;
      v.root.rotation.z = Math.sin(tNow * 6.2 + (v.root.id % 5)) * 0.018;
      v.root.rotation.x = Math.cos(tNow * 8.5) * 0.012;
      if (Math.random() < dt * 7) {
        const backX = x - Math.sin(v.root.rotation.y) * 2.4;
        const backZ = z - Math.cos(v.root.rotation.y) * 2.4;
        vfx.spawnHitSpark({ x: backX, y: 0.35, z: backZ }, 0x94a3b8);
      }
    } else if (v.kind === 'convoy') {
      v.root.rotation.z *= Math.exp(-8 * dt);
      v.root.rotation.x *= Math.exp(-8 * dt);
    }
    v.root.position.set(x, yOff, z);
    if (rotation !== null && alive) {
      // Smooth shortest-arc facing interpolation (no instant snap on click/turn).
      // A dying body keeps the facing it fell with.
      const cur = v.root.rotation.y;
      const diff = Math.atan2(Math.sin(rotation - cur), Math.cos(rotation - cur));
      const alpha = dt > 0 ? 1 - Math.exp(-14 * dt) : 1;
      v.root.rotation.y = Math.abs(diff) > 2.95 ? rotation : cur + diff * alpha;
    }
    const now = tNow;
    if (v.animated) {
      animator.setVelocity(v.id, dt > 0 ? dx / dt : 0, dt > 0 ? dz / dt : 0, v.root.rotation.y);
      if (alive && !v.alive) {
        animator.triggerRespawn(v.id);
        v.deathHold = 0;
      }
      if (!alive && v.alive && v.kind !== 'convoy') {
        animator.triggerDeath(v.id);
        v.deathHold = now + (v.kind === 'monster' ? 1.45 : 1.35);
      }
    }
    v.monster?.update(dt);
    v.convoy?.update(dt, speed);
    v.alive = alive;
    // Champions stay down until they respawn. Minions and monsters play the fall, then vanish.
    if (v.kind === 'champion' || v.kind === 'convoy') v.root.visible = true;
    else v.root.visible = alive || now < v.deathHold;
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
      const pose = match.visualPose(c.id, c.x, c.z, c.rotation);
      placeVisual(v, pose.x, pose.z, pose.rotation, c.alive, c.hp, c.maxHp, dt);
      if (v.animated) animator.syncLocomotion(c.id, c);
    }
    for (const m of match.minions) {
      const v = ensureVisual(m.id, 'minion', m.team, { modelKey: m.modelKey, archetype: m.archetype, scale: m.scale });
      seen.add(m.id);
      const pose = match.visualPose(m.id, m.x, m.z, m.rotation);
      placeVisual(v, pose.x, pose.z, pose.rotation, m.alive, m.hp, m.maxHp, dt);
      if (v.animated) animator.syncLocomotion(m.id, m);
    }
    for (const c of match.convoys) {
      const v = ensureVisual(c.id, 'convoy', c.team, { convoyType: c.type });
      seen.add(c.id);
      v.convoy?.setState(convoyStateForHp(c.hp, c.maxHp, c.alive));
      v.convoy?.setGunner(c.gunnerExtend ?? 0, (c.gunnerYaw ?? c.rotation) - c.rotation, c.gunnerRecoil ?? 0, !!c.alert);
      const pose = match.visualPose(c.id, c.x, c.z, c.rotation);
      placeVisual(v, pose.x, pose.z, pose.rotation, c.alive, c.hp, c.maxHp, dt);
    }
    for (const m of match.monsters) {
      const v = ensureVisual(m.id, 'monster', (m.team === 'blue' || m.team === 'red') ? m.team : 'neutral', { monsterType: m.type, modelKey: m.modelKey, archetype: m.archetype, scale: m.scale, isJungleBoss: m.isJungleBoss, isLaneGuardian: m.isLaneGuardian });
      if ((m.isLaneGuardian || m.isJungleBoss) && !v.root.userData.bossRing) {
        v.root.userData.bossRing = true;
        const col = m.isJungleBoss ? 0xc084fc : m.team === 'blue' ? 0x2f7dff : 0xe23b3b;
        const ring = new THREE.Mesh(new THREE.RingGeometry(1.7, 2.15, 36), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false }));
        ring.rotation.x = -Math.PI / 2; ring.position.y = 0.06; ring.name = 'bossRing';
        v.root.add(ring);
        v.root.userData.boss = m.isJungleBoss ? 'jungle' : 'lane';
      }
      seen.add(m.id);
      const pose = match.visualPose(m.id, m.x, m.z, m.rotation);
      placeVisual(v, pose.x, pose.z, pose.rotation, m.alive, m.hp, m.maxHp, dt);
      if (v.animated) animator.syncLocomotion(m.id, m);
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

    // Stealth bushes: tint the hidden local player, hide unseen stealthed enemies + their healthbars.
    if (bushField) {
      const stealth = updateStealthVisuals(match.champions, visuals, bushField.zones, match.playerTeam, match.getPlayer()?.id);
      hiddenEnemies = stealth.hiddenEnemies;
      hud?.setGeometricStealth(stealth.playerStealthed);
      for (const id of hiddenEnemies) input.setTargetable(id, false);
    }
    // Crouch / crouch-walk while hidden in a bush (visual only, no speed penalty) + cloth wind.
    {
      const sprinting = openingSprintRemaining() > 0;
      const tNow = performance.now() / 1000;
      for (const c of match.champions) {
        const v = visuals.get(c.id);
        if (!v) continue;
        if (v.animated) animator.setCrouch(c.id, c.alive && !!c.inBushId && c.stealthed);
        if (v.animated) animator.setSprinting(c.id, sprinting && c.alive);
        if (v.cloth) {
          // GLB champions carry their own 3D cape; the flat procedural ribbon is only for fallback meshes.
          v.cloth.group.visible = v.root.visible && c.alive && v.root.userData.modelSource !== 'glb';
          updateClothAccent(v.cloth, tNow, v.speed ?? 0, sprinting && c.alive, dt);
        }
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
        if (p.source === 'convoy') {
          // Bright glowing homing plasma orb with pulsing translucent outer halo
          mesh.scale.setScalar(2.05);
          const halo = new THREE.Mesh(
            projectileGeo,
            new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.38, depthWrite: false }),
          );
          halo.scale.setScalar(1.9);
          mesh.add(halo);
          const core = new THREE.Mesh(projectileGeo, new THREE.MeshBasicMaterial({ color: 0xffffff }));
          core.scale.setScalar(0.55);
          mesh.add(core);
        } else {
          mesh.scale.setScalar(Math.max(0.6, p.radius / 0.28));
        }
        matchRoot.add(mesh);
        projectileMeshes.set(p.id, mesh);
      }
      const py = p.source === 'turret' ? 2.6 : p.source === 'convoy' ? 2.35 : 1.1;
      const pose = match.visualPose(p.id, p.x, p.z, 0);
      mesh.position.set(pose.x, py, pose.z);
      if (p.source === 'convoy') {
        const pulse = 1.95 + Math.sin(performance.now() * 0.025) * 0.22;
        mesh.scale.setScalar(pulse);
        if (Math.random() < dt * 22) {
          vfx.spawnHitSpark({ x: p.x, y: py, z: p.z }, p.color || (p.team === 'blue' ? 0x38bdf8 : 0xfb7185));
        }
      }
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
      champions: snap.champions.map((c: ChampionState) => ({ ...unit(c), ...c, visible: hiddenEnemies.has(c.id) ? false : undefined })),
      minions: snap.minions.map(unit),
      turrets: snap.turrets.map(unit),
      nexuses: snap.nexuses.map(unit),
      monsters: snap.forestMonsters.map((m) => ({ ...unit(m), isBoss: m.type === 'apex_behemoth' || !!(m as { isJungleBoss?: boolean }).isJungleBoss || !!(m as { isLaneGuardian?: boolean }).isLaneGuardian, type: (m as { isLaneGuardian?: boolean }).isLaneGuardian ? 'lane_guardian_boss' : m.type, team: m.team })),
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
  (window as unknown as { __MOBA_ANIM__?: unknown }).__MOBA_ANIM__ = {
    info: (id: string) => animator.getClipInfo(id),
    renderer: () => ({ pixelRatio: renderer.renderer.getPixelRatio(), dpr: window.devicePixelRatio, canvas: [renderer.canvas.width, renderer.canvas.height], css: [renderer.canvas.clientWidth, renderer.canvas.clientHeight], shadow: renderer.renderer.shadowMap.type, exposure: renderer.renderer.toneMappingExposure, env: !!scene.environment, anisotropy: renderer.maxAnisotropy }),
    bones: (id: string) => {
      const v = visuals.get(id);
      const out: Record<string, number[]> = {};
      v?.root.traverse((o) => { if ((o as THREE.Bone).isBone) out[o.name] = [...o.quaternion.toArray().map((n) => +n.toFixed(4)), +o.position.y.toFixed(4)]; });
      return out;
    },
    stage: () => matchRoot.userData.stageModels ?? null,
    bushes: () => bushField ? { glb: bushField.usesGlb, instances: bushField.instanceCount } : null,
    models: () => [...visuals.values()].map((v) => ({ id: v.id, kind: v.kind, key: v.root.userData.resolvedModelKey ?? null, source: v.root.userData.modelSource ?? null })),
  };

  // ------------------------------------------------------------------ loop
  const viewTools = document.createElement('div');
  viewTools.className = 'cr-viewtools';
  viewTools.hidden = true;
  viewTools.innerHTML = '<button type="button" class="cr-view-btn" data-view="fps">FPS</button>' +
    '<button type="button" class="cr-view-btn" data-view="free">FREE</button>' +
    '<div class="cr-fps-readout" hidden></div>' +
    '<div class="cr-view-hint" hidden>Drag to look. Pinch or scroll to zoom.</div>';
  hudRoot.appendChild(viewTools);
  const fpsBtn = viewTools.querySelector<HTMLButtonElement>('[data-view="fps"]')!;
  const freeBtn = viewTools.querySelector<HTMLButtonElement>('[data-view="free"]')!;
  const fpsReadout = viewTools.querySelector<HTMLElement>('.cr-fps-readout')!;
  const freeHint = viewTools.querySelector<HTMLElement>('.cr-view-hint')!;
  let fpsVisible = false;
  const fpsSamples: number[] = [];
  let fpsSmooth = 60;

  function toggleFps(): void {
    fpsVisible = !fpsVisible;
    fpsReadout.hidden = !fpsVisible;
    fpsBtn.classList.toggle('is-on', fpsVisible);
  }

  function setFreeCam(on: boolean): void {
    camera.setFreeLook(on);
    input.commandsSuspended = on;
    freeBtn.classList.toggle('is-on', on);
    freeBtn.textContent = on ? 'PLAY' : 'FREE';
    freeHint.hidden = !on;
    const fog = scene.fog as THREE.Fog | null;
    if (fog) {
      fog.near = on ? 900 : 110;
      fog.far = on ? 6000 : 360;
    }
    const span = Math.max(camera.bounds.maxX - camera.bounds.minX, camera.bounds.maxZ - camera.bounds.minZ);
    renderer.setShadowExtent(on ? Math.max(90, span * 0.55) : 90);
    if (!on) {
      const p = match?.getPlayer();
      if (p) {
        const pose = match!.visualPose(p.id, p.x, p.z, p.rotation);
        camera.focusPosition(pose.x, pose.z);
        camera.setToggleLock(true);
      }
    }
  }

  viewTools.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-view]');
    if (!btn || !match) return;
    e.preventDefault();
    e.stopPropagation();
    if (btn.dataset.view === 'fps') toggleFps();
    else setFreeCam(!camera.freeLook);
  });
  window.addEventListener('keydown', (e) => {
    if (isTyping(e) || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    if (!match || viewTools.hidden) return;
    if (e.code === 'F3') { e.preventDefault(); toggleFps(); }
    else if (e.code === 'KeyC') { e.preventDefault(); setFreeCam(!camera.freeLook); }
  });

  let lastPresent = performance.now();
  let elapsed = 0;
  let lastW = 0;
  let lastH = 0;
  renderer.renderer.setAnimationLoop(() => {
    const now = performance.now();
    let dt = (now - lastPresent) / 1000;
    lastPresent = now;
    if (!Number.isFinite(dt) || dt < 0) dt = 0;
    dt = Math.min(dt, 0.1);
    if (dt > 0) {
      fpsSamples.push(dt);
      if (fpsSamples.length > 30) fpsSamples.shift();
      const inst = 1 / Math.max(dt, 1e-4);
      fpsSmooth += (inst - fpsSmooth) * 0.12;
      if (fpsVisible) {
        const sorted = [...fpsSamples].sort((a, b) => a - b);
        const mid = sorted[sorted.length >> 1] || dt;
        const hz = 1 / mid;
        const modes = [30, 60, 90, 120, 144, 165, 240];
        let refresh = modes[0];
        let err = Infinity;
        for (const m of modes) {
          const d = Math.abs(hz - m);
          if (d < err) { err = d; refresh = m; }
        }
        if (err > 4) refresh = Math.round(hz);
        const fps = Math.round(fpsSmooth);
        const line = fps + ' FPS\nvsync ' + refresh + ' Hz';
        if (fpsReadout.textContent !== line) fpsReadout.textContent = line;
      }
    }
    elapsed += dt;
    (ctx as { elapsed: number }).elapsed = elapsed;

    if (renderer.width !== lastW || renderer.height !== lastH) {
      lastW = renderer.width;
      lastH = renderer.height;
      camera.resize(renderer.aspect);
    }

    if (controlsReady) updateAltControls(dt);
    if (match) {
      if (!ended) match.update(dt);
      syncVisuals(dt);
      if (controlsReady) { updateDestinationMarker(dt); updateSprintCue(dt); updateBossTimer(); }
      if (bushField && match) {
        const disturbers: { x: number; z: number }[] = [];
        for (const c of match.champions) if (c.alive) disturbers.push({ x: c.x, z: c.z });
        for (const m of match.minions) if (m.alive) disturbers.push({ x: m.x, z: m.z });
        for (const m of match.monsters) if (m.alive) disturbers.push({ x: m.x, z: m.z });
        for (const pr of match.projectiles) if (pr.alive) disturbers.push({ x: pr.x, z: pr.z });
        const pl = match.getPlayer();
        const viewer = pl && pl.alive && pl.inBushId ? { x: pl.x, z: pl.z } : null;
        bushField.setDisturbers(disturbers, viewer);
      }
      bushField?.update(dt);
      tickFallbackInventory(match.getPlayer(), dt);
      const p = match.getPlayer();
      if (p) {
        const pose = match.visualPose(p.id, p.x, p.z, p.rotation);
        followProxy.position.set(pose.x, 0, pose.z);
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
  let controlsReady = false;

  // ================================================================== mobile touch + gamepad controls
  type AltSlot = 'Q' | 'W' | 'E' | 'R';

  /** Screen-space stick (x right+, y up+) -> world X/Z along the isometric camera's right/forward axes. */
  function stickToWorld(sx: number, syUp: number): { x: number; z: number } {
    const cy = Math.cos(camera.yaw), sy = Math.sin(camera.yaw);
    // right = (cos yaw, -sin yaw), forward (screen up) = (-sin yaw, -cos yaw)
    return { x: sx * cy + syUp * -sy, z: sx * -sy + syUp * -cy };
  }

  interface EnemyPick { id: string; x: number; z: number; d: number; kind: string }

  function livingEnemies(p: ChampionState): EnemyPick[] {
    if (!match) return [];
    const out: EnemyPick[] = [];
    for (const e of match.allTargets()) {
      if (!match.isAlive(e) || match.entityTeam(e) === p.team) continue;
      if (isHiddenFromEnemies(e)) continue;
      const kind = match.entityKind(e);
      if (kind === 'nexus' && !(e as { vulnerable?: boolean }).vulnerable) continue;
      out.push({ id: e.id, x: e.x, z: e.z, d: Math.hypot(e.x - p.x, e.z - p.z), kind });
    }
    return out;
  }

  /** Nearest enemy champion, else nearest other enemy, within maxDist. */
  function pickEnemy(p: ChampionState, maxDist: number, championsOnly = false): EnemyPick | null {
    const list = livingEnemies(p).filter((e) => e.d <= maxDist && (!championsOnly || e.kind === 'champion'));
    if (!list.length) return null;
    const champs = list.filter((e) => e.kind === 'champion').sort((a, b) => a.d - b.d);
    if (champs.length) return champs[0];
    return list.sort((a, b) => a.d - b.d)[0];
  }

  function autoAttackNearest(): void {
    const p = match?.getPlayer();
    if (!match || !p || !p.alive || ended) return;
    const reach = p.attackRange + p.radius;
    // Enemy champions in attack range first, then anything in range, then nearest within aggro range.
    const target = pickEnemy(p, reach + 3, true) ?? pickEnemy(p, reach + 3) ?? pickEnemy(p, Math.max(14, reach + 9));
    if (target) {
      match.issueAttack(target.id);
      vfx.spawnAoERing({ x: target.x, z: target.z }, 1.4, 0xff5a4a, 0.45);
    } else {
      hud?.showBanner('info', 'No target', 'No enemy in range');
    }
  }

  const aimDir = { x: 0, z: -1, valid: false };

  /** Aim for touch/gamepad casts: right-stick aim > movement stick > nearest enemy > facing. */
  function altAimPoint(slot: AltSlot): { x: number; z: number; targetId?: string } {
    const p = match!.getPlayer()!;
    let range = 8;
    try {
      const def = getChampionDef(p.championId);
      const a = def?.abilities?.[slot];
      if (a && a.range > 0) range = a.range;
    } catch { /* fallback range */ }
    if (gamepad.connected && gamepad.aim.active) {
      const w = stickToWorld(gamepad.aim.x, gamepad.aim.y);
      const l = Math.hypot(w.x, w.z) || 1;
      return { x: p.x + (w.x / l) * range, z: p.z + (w.z / l) * range };
    }
    const near = pickEnemy(p, range + 2.5);
    if (near) return { x: near.x, z: near.z, targetId: near.id };
    return { x: p.x + Math.sin(p.rotation) * range, z: p.z + Math.cos(p.rotation) * range };
  }

  function altCast(slot: AltSlot): void {
    const p = match?.getPlayer();
    if (!match || !p) return;
    const aim = altAimPoint(slot);
    castSlot(slot, new THREE.Vector3(aim.x, 0, aim.z), aim.targetId ?? null);
  }

  function usePotion(kind: PotionKind): void {
    const p = match?.getPlayer();
    if (!match || !p) return;
    const idx = kind === 'health' ? 0 : 1;
    const res = match.usePotion(kind);
    if (!res.ok) {
      hud?.showBanner('info', kind === 'health' ? 'No Healing Potion' : 'No Mana Potion', 'Buy one in the Shop');
      return;
    }
    hud?.pressPotionSlot(idx);
  }

  function potionCount(p: ChampionState | null, id: string): number {
    if (!p) return 0;
    const idx = id === 'mana_potion' ? 1 : 0;
    return p.potionSlots?.[idx]?.quantity ?? 0;
  }

  const touch = new TouchControls(hudRoot, {
    callbacks: {
      onAutoAttack: () => autoAttackNearest(),
      onCast: (slot: TouchAbility) => altCast(slot),
      onUpgrade: (slot: TouchAbility) => { match?.upgradeAbility(slot); },
      onShop: () => hud?.toggleShop(),
      onPotion: (kind) => usePotion(kind),
      onRecall: () => recall(),
    },
  });

  const padToast = document.createElement('div');
  padToast.className = 'cr-pad-toast';
  padToast.hidden = true;
  hudRoot.appendChild(padToast);
  let padToastTimer = 0;
  function showPadToast(text: string): void {
    padToast.textContent = text;
    padToast.hidden = false;
    window.clearTimeout(padToastTimer);
    padToastTimer = window.setTimeout(() => { padToast.hidden = true; }, 3200);
  }

  const gamepad = new GamepadControls({
    isActive: () => !!match && !ended,
    isShopOpen: () => !!hud?.isShopOpen,
    onAutoAttack: () => autoAttackNearest(),
    onCast: (slot) => altCast(slot),
    onRecall: () => recall(),
    onStop: () => stop(),
    onToggleShop: () => hud?.toggleShop(),
    onCloseShop: () => hud?.closeShop(),
    onUseSlot: (i) => { if (!match) return; const k = i % 2; match.usePotion(k === 1 ? 'mana' : 'health'); hud?.pressPotionSlot(k); },
    onShopNavigate: (dx, dy) => hud?.shopNavigate(dx, dy),
    onShopBuy: () => { hud?.shopBuyHighlighted(); },
    onConnectionChange: (connected, name) => {
      document.body.classList.toggle('cr-gamepad-active', connected);
      showPadToast(connected ? 'Controller Connected: ' + name : 'Controller Disconnected');
    },
  });

  // Subtle ground aim indicator for the right stick.
  const aimIndicator = new THREE.Mesh(
    new THREE.RingGeometry(0.55, 0.8, 24),
    new THREE.MeshBasicMaterial({ color: 0xffe08a, transparent: true, opacity: 0.75, side: THREE.DoubleSide, depthWrite: false }),
  );
  aimIndicator.rotation.x = -Math.PI / 2;
  aimIndicator.visible = false;
  aimIndicator.name = 'controls.aim';
  scene.add(aimIndicator);
  const aimLine = new THREE.Mesh(
    new THREE.PlaneGeometry(0.22, 1),
    new THREE.MeshBasicMaterial({ color: 0xffe08a, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false }),
  );
  aimLine.rotation.x = -Math.PI / 2;
  aimLine.visible = false;
  scene.add(aimLine);

  let analogWasActive = false;
  function updateAltControls(dt: number): void {
    gamepad.update(dt);
    const inMatch = !!match && !ended;
    touch.setMatchActive(!!match && !hud?.isShopOpen);

    const p = match?.getPlayer() ?? null;
    // Movement: gamepad left stick (touch movement is tap/drag on the battlefield).
    let sx = 0, sy = 0, mag = 0, active = false;
    if (gamepad.connected && gamepad.move.active) { sx = gamepad.move.x; sy = gamepad.move.y; mag = gamepad.move.magnitude; active = true; }

    if (inMatch && p && p.alive && active) {
      const w = stickToWorld(sx, sy);
      const l = Math.hypot(w.x, w.z) || 1;
      const dx = w.x / l, dz = w.z / l;
      p.moveTarget = null;
      p.attackTargetId = null;
      p.attackMoveTarget = null;
      const blocked = isStunned(p) || hasEffect(p, 'root');
      if (!blocked && match) {
        const speed = effectiveMoveSpeed(p) * Math.max(0.35, mag);
        p.x += dx * speed * dt;
        p.z += dz * speed * dt;
        const b = match.map.bounds;
        p.x = Math.min(Math.max(p.x, b.minX + 1), b.maxX - 1);
        p.z = Math.min(Math.max(p.z, b.minZ + 1), b.maxZ - 1);
        if (!(gamepad.connected && gamepad.aim.active)) p.rotation = Math.atan2(dx, dz);
      }
      analogWasActive = true;
    } else if (analogWasActive) {
      analogWasActive = false;
      if (p) { p.moveTarget = null; }
    }

    // Right stick aim: face aim direction when not steering.
    aimDir.valid = false;
    if (inMatch && p && p.alive && gamepad.connected && gamepad.aim.active) {
      const w = stickToWorld(gamepad.aim.x, gamepad.aim.y);
      const l = Math.hypot(w.x, w.z) || 1;
      aimDir.x = w.x / l; aimDir.z = w.z / l; aimDir.valid = true;
      p.rotation = Math.atan2(aimDir.x, aimDir.z);
      const dist = 4.5;
      aimIndicator.visible = true;
      aimIndicator.position.set(p.x + aimDir.x * dist, 0.12, p.z + aimDir.z * dist);
      aimLine.visible = true;
      aimLine.position.set(p.x + aimDir.x * dist * 0.5, 0.1, p.z + aimDir.z * dist * 0.5);
      aimLine.scale.set(1, dist, 1);
      aimLine.rotation.set(-Math.PI / 2, 0, -Math.atan2(aimDir.x, aimDir.z));
    } else {
      aimIndicator.visible = false;
      aimLine.visible = false;
    }

    // Mobile item slots (6 equipment) mirror the player's inventory.
    if (touch.enabled && p) {
      const cells = hudRoot.querySelectorAll<HTMLElement>('[data-touch-item]');
      cells.forEach((el, i) => {
        const slot = p!.inventory[i];
        const item = slot ? shopItems.find((it) => it.id === slot.itemId) : undefined;
        el.classList.toggle('filled', !!slot);
        if (item) el.style.setProperty('--item', item.color);
        el.title = item ? item.name : 'Empty item slot ' + (i + 1);
      });
    }

    // Touch cluster state (cooldowns, mana, upgrades, potions).
    if (touch.enabled && match && p) {
      const abilities = {} as Record<AltSlot, { cooldown: number; maxCooldown: number; manaCost: number; rank: number; locked: boolean; canUpgrade: boolean }>;
      let def: ReturnType<typeof getChampionDef> | null = null;
      try { def = getChampionDef(p.championId); } catch { def = null; }
      for (const k of ['Q', 'W', 'E', 'R'] as AltSlot[]) {
        const rank = p.abilityRanks?.[k] ?? 0;
        const maxRank = k === 'R' ? 3 : 5;
        abilities[k] = {
          cooldown: p.cooldowns?.[k] ?? 0,
          maxCooldown: p.maxCooldowns?.[k] ?? 1,
          manaCost: def?.abilities?.[k]?.manaCost ?? 0,
          rank,
          locked: rank <= 0,
          canUpgrade: (p.skillPoints ?? 0) > 0 && rank < maxRank && (k !== 'R' || p.level >= (rank >= 2 ? 15 : 6 + rank * 5)),
        };
      }
      touch.update({
        abilities,
        mana: p.mana,
        alive: p.alive,
        healthPotions: potionCount(p, 'health_potion'),
        manaPotions: potionCount(p, 'mana_potion'),
        skillPoints: p.skillPoints ?? 0,
        shopOpen: !!hud?.isShopOpen,
      });
    }
  }

  // ------------------------------------------------ tap-to-move / drag-to-move destination marker
  const destMarker = new THREE.Group();
  destMarker.name = 'controls.destination';
  destMarker.renderOrder = 20;
  destMarker.visible = false;
  {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.85, 1.15, 40),
      new THREE.MeshBasicMaterial({ color: 0x5dff8f, transparent: true, opacity: 0.95, side: THREE.DoubleSide, depthWrite: false, depthTest: false }),
    );
    ring.rotation.x = -Math.PI / 2;
    const inner = new THREE.Mesh(
      new THREE.RingGeometry(0.16, 0.3, 20),
      new THREE.MeshBasicMaterial({ color: 0xd8ffe4, transparent: true, opacity: 0.95, side: THREE.DoubleSide, depthWrite: false, depthTest: false }),
    );
    inner.rotation.x = -Math.PI / 2;
    destMarker.add(ring, inner);
    for (let i = 0; i < 4; i++) {
      const chev = new THREE.Mesh(
        new THREE.ConeGeometry(0.28, 0.6, 3),
        new THREE.MeshBasicMaterial({ color: 0x5dff8f, transparent: true, opacity: 0.95, depthWrite: false, depthTest: false }),
      );
      const a = (i * Math.PI) / 2;
      chev.rotation.x = -Math.PI / 2;
      chev.rotation.z = -a + Math.PI;
      chev.position.set(Math.sin(a) * 1.5, 0, Math.cos(a) * 1.5);
      destMarker.add(chev);
    }
  }
  destMarker.position.y = 0.08;
  scene.add(destMarker);
  let destActive = false;
  let destFade = 0;
  const destPoint = { x: 0, z: 0 };

  function showDestination(x: number, z: number): void {
    destPoint.x = x; destPoint.z = z;
    destActive = true;
    destFade = 0;
    destMarker.visible = true;
    destMarker.position.set(x, 0.08, z);
    destMarker.scale.setScalar(1);
    destMarker.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.MeshBasicMaterial | undefined;
      if (m && 'opacity' in m) m.opacity = 0.95;
    });
  }
  function clearDestination(): void {
    destActive = false;
    destMarker.visible = false;
  }
  function updateDestinationMarker(dt: number): void {
    if (!destMarker.visible) return;
    const p = match?.getPlayer();
    if (destActive && p) {
      const arrived = !p.moveTarget && Math.hypot(p.x - destPoint.x, p.z - destPoint.z) < 0.6;
      const abandoned = !p.moveTarget && !arrived;
      if (!p.alive || arrived || abandoned || p.attackTargetId) {
        destActive = false;
        destFade = 0.0001;
        // Arrival: hide the destination marker promptly.
        if (arrived || !p.alive) { destMarker.visible = false; destFade = 0; }
      }
      destMarker.rotation.y += dt * 1.6;
    }
    if (!destActive && destFade > 0) {
      destFade += dt;
      const k = Math.max(0, 1 - destFade / 0.35);
      destMarker.traverse((o) => {
        const m = (o as THREE.Mesh).material as THREE.MeshBasicMaterial | undefined;
        if (m && 'opacity' in m) m.opacity = 0.95 * k;
      });
      if (k <= 0) { destMarker.visible = false; destFade = 0; }
    }
  }

  // Opening sprint visual: wind ring glow under the local champion.
  const sprintRing = new THREE.Mesh(
    new THREE.RingGeometry(1.05, 1.35, 40),
    new THREE.MeshBasicMaterial({ color: 0x9ff3ff, transparent: true, opacity: 0.7, side: THREE.DoubleSide, depthWrite: false }),
  );
  sprintRing.rotation.x = -Math.PI / 2;
  sprintRing.visible = false;
  sprintRing.name = 'controls.sprint';
  scene.add(sprintRing);
  const sprintPill = document.createElement('div');
  sprintPill.className = 'cr-sprint';
  sprintPill.hidden = true;
  hudRoot.appendChild(sprintPill);
  let sprintPillText = '';

  function updateSprintCue(dt: number): void {
    const p = match?.getPlayer();
    const remaining = openingSprintRemaining();
    const on = !!match && !ended && !!p && p.alive && remaining > 0 && !hud?.isShopOpen;
    sprintRing.visible = on;
    if (on && p) {
      sprintRing.position.set(p.x, 0.06, p.z);
      sprintRing.rotation.z += dt * 3;
      const pulse = 1 + Math.sin(performance.now() * 0.012) * 0.08;
      sprintRing.scale.setScalar(pulse);
    }
    if (sprintPill.hidden === on) sprintPill.hidden = !on;
    if (on) {
      const txt = 'SPRINT ' + remaining.toFixed(1) + 's';
      if (txt !== sprintPillText) { sprintPillText = txt; sprintPill.innerHTML = '<span>➤</span> ' + txt; }
    }
  }

  // Jungle boss countdown pill (BOSS IN m:ss / BOSS ACTIVE).
  const bossPill = document.createElement('div');
  bossPill.className = 'cr-boss-timer';
  bossPill.hidden = true;
  hudRoot.appendChild(bossPill);
  let bossPillText = '';
  function updateBossTimer(): void {
    if (!match || ended) { bossPill.hidden = true; return; }
    const snap = match.getSnapshot();
    const active = snap.forestMonsters.some((m) => m.alive && (m as { isJungleBoss?: boolean }).isJungleBoss);
    const secs = Math.max(0, Math.ceil(snap.nextJungleBossIn ?? 0));
    const txt = active ? 'JUNGLE BOSS ACTIVE' : 'BOSS IN ' + Math.floor(secs / 60) + ':' + String(secs % 60).padStart(2, '0');
    bossPill.hidden = false;
    bossPill.classList.toggle('is-active', active);
    if (txt !== bossPillText) { bossPillText = txt; bossPill.textContent = txt; }
  }

  // Touch tap-to-move & drag-to-move on the battlefield canvas.
  const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const touchRay = new THREE.Raycaster();
  const touchNdc = new THREE.Vector2();
  function groundAt(clientX: number, clientY: number): THREE.Vector3 | null {
    const rect = renderer.canvas.getBoundingClientRect();
    touchNdc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    touchRay.setFromCamera(touchNdc, camera.camera);
    const hit = new THREE.Vector3();
    return touchRay.ray.intersectPlane(groundPlane, hit) ? hit : null;
  }
  function enemyAt(clientX: number, clientY: number): string | null {
    if (!match) return null;
    const rect = renderer.canvas.getBoundingClientRect();
    touchNdc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    touchRay.setFromCamera(touchNdc, camera.camera);
    const p = match.getPlayer();
    if (!p) return null;
    const objs: THREE.Object3D[] = [];
    scene.traverse((o) => { if (o.userData?.mobaTargetId && o.visible) objs.push(o); });
    const hits = touchRay.intersectObjects(objs, true);
    for (const h of hits) {
      let o: THREE.Object3D | null = h.object;
      while (o) {
        const id = o.userData?.mobaTargetId as string | undefined;
        if (id) {
          const e = match.findEntity(id);
          if (e && match.isAlive(e) && match.entityTeam(e) !== p.team && !isHiddenFromEnemies(e)) return id;
          break;
        }
        o = o.parent;
      }
    }
    // Forgiving touch radius: nearest enemy within ~2.2m of the tapped ground point.
    const g = groundAt(clientX, clientY);
    if (g) {
      let best: string | null = null;
      let bestD = 2.2;
      for (const e of livingEnemies(p)) {
        const d = Math.hypot(e.x - g.x, e.z - g.z);
        if (d < bestD) { bestD = d; best = e.id; }
      }
      return best;
    }
    return null;
  }

  let touchPointer: number | null = null;
  let touchStart = { x: 0, y: 0 };
  let touchDragged = false;
  let touchOnEnemy: string | null = null;
  const canvas = renderer.canvas;
  canvas.addEventListener('pointerdown', (e: PointerEvent) => {
    if (camera.freeLook) return;
    if (e.pointerType === 'mouse' && !touch.enabled) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (!match || ended) return;
    if (hud?.isShopOpen) return;
    touchPointer = e.pointerId;
    touchStart = { x: e.clientX, y: e.clientY };
    touchDragged = false;
    touchOnEnemy = enemyAt(e.clientX, e.clientY);
    try { canvas.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    e.preventDefault();
  }, { passive: false });
  canvas.addEventListener('pointermove', (e: PointerEvent) => {
    if (camera.freeLook) return;
    if (touchPointer !== e.pointerId || !match) return;
    if (!touchDragged && Math.hypot(e.clientX - touchStart.x, e.clientY - touchStart.y) < 10) return;
    touchDragged = true;
    touchOnEnemy = null;
    const g = groundAt(e.clientX, e.clientY);
    const p = match.getPlayer();
    if (!g || !p || !p.alive) return;
    match.issueMove(g.x, g.z);
    showDestination(g.x, g.z);
    e.preventDefault();
  }, { passive: false });
  const endTouch = (e: PointerEvent) => {
    if (camera.freeLook) { if (touchPointer === e.pointerId) touchPointer = null; return; }
    if (touchPointer !== e.pointerId || !match) return;
    touchPointer = null;
    const p = match.getPlayer();
    if (!p || !p.alive) return;
    if (touchDragged) return; // destination already set live under the finger; champion continues to the final spot
    if (touchOnEnemy) {
      match.issueAttack(touchOnEnemy);
      clearDestination();
      const t = match.findEntity(touchOnEnemy);
      if (t) vfx.spawnAoERing({ x: t.x, z: t.z }, 1.3, 0xff4d4d, 0.45);
      return;
    }
    const g = groundAt(e.clientX, e.clientY);
    if (!g) return;
    match.issueMove(g.x, g.z);
    showDestination(g.x, g.z);
  };
  canvas.addEventListener('pointerup', endTouch);
  canvas.addEventListener('pointercancel', (e: PointerEvent) => { if (touchPointer === e.pointerId) touchPointer = null; });

  const controlsApi = {
    touch,
    gamepad,
    getDestinationMarker: () => ({ visible: destMarker.visible, x: destMarker.position.x, z: destMarker.position.z, active: destActive }),
    setTouchEnabled: (on: boolean) => touch.setEnabled(on),
    setSimulatedGamepad: (pad: Parameters<GamepadControls['setSimulatedGamepad']>[0]) => gamepad.setSimulatedGamepad(pad),
    autoAttack: () => autoAttackNearest(),
    cast: (slot: AltSlot) => altCast(slot),
    stickToWorld,
  };
  (window as unknown as { __MOBA_CONTROLS__?: typeof controlsApi }).__MOBA_CONTROLS__ = controlsApi;
  controlsReady = true;
}

boot().catch((err) => {
  console.error('[engine] boot failed', err);
});
