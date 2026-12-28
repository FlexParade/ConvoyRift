/**
 * Central MOBA simulation engine combining champions, abilities, minions/turrets,
 * the forest-monster vs convoy signature mechanic, and bot AI.
 */
import type {
  AbilitySlot, ChampionState, GameEvent, GameEventType, GameMode, StatusKind, TeamId, DamageType,
} from './types';
import { dist, otherTeam } from './types';
import type { SalvageCrate, TargetEntity, World, WorldState } from './World';
import { championSpawnPoint, forestDenById, getMapConfig, isInLaneCorridor, isInsideForestLeash, type MapConfig } from './MapConfig';
import { clampTargetOutsideObstacles, resolveAllSolidCollisions } from './SolidCollision';
import { getChampionCatalog, getChampionDef, loadChampionData, setChampionData } from './ChampionCatalog';
import {
  addXp, buyUpgrade, createChampion, issueAttack, issueAttackMove, issueMove, registerGrowth, respawnDelay, upgradeAbility,
  type ShopStat, lifestealFraction,
  setChampionMatchTime,
} from './ChampionController';
import { castAbility, updateProjectilesAndZones } from './AbilitySystem';
import { checkVictory, createMinionTurretRuntime, updateNexusVulnerability, isTurretProtected, spawnStructures, updateMinionTurretSystem, type MinionTurretRuntime } from './MinionTurretSystem';
import {
  createConvoyMonsterRuntime, spawnLaneGuardians, spawnStationedConvoys, onConvoyDestroyed, onMonsterSlain, updateConvoyMonsterSystem, type ConvoyMonsterRuntime,
} from './ConvoyMonsterSystem';
import { assignLanes, createBrains, updateBots, type BotBrain } from './BotAI';
import { buyItem, refreshComputedStats, useConsumable, usePotion, type BuyResult, type UseResult } from './ItemSystem';
import { getShopItems as shopItems, type ShopItem } from '../data/items';
import type { ComputedChampionStats, InventorySlot } from './types';

export interface MatchEngineConfig {
  mode?: GameMode;
  /** Optional external champion data (e.g. Game Director module exports). */
  championData?: unknown;
  /** Disable bot AI (testing). */
  disableBots?: boolean;
}

export interface StartMatchOptions {
  mode: GameMode;
  playerChampionId: string;
  /** Optional explicit team lineups (champion ids). Player occupies first blue slot. */
  blueTeam?: string[];
  redTeam?: string[];
  playerTeam?: TeamId;
}

export interface MatchSnapshot {
  mode: GameMode;
  mapConfig: MapConfig;
  matchTime: number;
  champions: ChampionState[];
  player: ChampionState | null;
  minions: WorldState['minions'];
  turrets: WorldState['turrets'];
  nexuses: WorldState['nexuses'];
  convoys: WorldState['convoys'];
  forestMonsters: WorldState['monsters'];
  projectiles: WorldState['projectiles'];
  aoeZones: WorldState['zones'];
  salvage: SalvageCrate[];
  score: {
    kills: Record<TeamId, number>;
    turretsDestroyed: Record<TeamId, number>;
    convoysDelivered: Record<TeamId, number>;
    convoysDestroyed: Record<TeamId, number>;
    monstersSlain: Record<TeamId, number>;
  };
  winner: TeamId | null;
  result: 'victory' | 'defeat' | null;
  alerts: GameEvent[];
  nextConvoyIn: number;
  nextJungleBossIn: number;
}

const FIXED_DT = 1 / 30;

interface PoseSample {
  x: number;
  z: number;
  rotation: number;
}

export class MatchEngine implements World {
  map: MapConfig;
  time = 0;
  champions: ChampionState[] = [];
  minions: WorldState['minions'] = [];
  turrets: WorldState['turrets'] = [];
  nexuses: WorldState['nexuses'] = [];
  convoys: WorldState['convoys'] = [];
  monsters: WorldState['monsters'] = [];
  projectiles: WorldState['projectiles'] = [];
  zones: WorldState['zones'] = [];
  salvage: SalvageCrate[] = [];
  events: GameEvent[] = [];
  nextId = 1;
  winner: TeamId | null = null;
  kills: Record<TeamId, number> = { blue: 0, red: 0 };
  convoysDelivered: Record<TeamId, number> = { blue: 0, red: 0 };
  convoysDestroyed: Record<TeamId, number> = { blue: 0, red: 0 };
  monstersSlain: Record<TeamId, number> = { blue: 0, red: 0 };

  mode: GameMode;
  playerId: string | null = null;
  playerTeam: TeamId = 'blue';
  started = false;
  disableBots = false;
  private listeners: ((e: GameEvent) => void)[] = [];
  private alerts: GameEvent[] = [];
  private minionRt: MinionTurretRuntime = createMinionTurretRuntime();
  private convoyRt: ConvoyMonsterRuntime = createConvoyMonsterRuntime();
  private brains: BotBrain[] = [];
  private accumulator = 0;
  /** Pose at the start of the last completed tick, for vsync interpolation. */
  private posePrev = new Map<string, PoseSample>();
  private dataReady: Promise<boolean>;

  constructor(config: MatchEngineConfig = {}) {
    this.mode = config.mode ?? '5v5';
    this.map = getMapConfig(this.mode);
    this.disableBots = !!config.disableBots;
    if (config.championData) setChampionData(config.championData);
    this.dataReady = loadChampionData();
  }

  /** Resolves once optional Game Director champion data has been checked/loaded. */
  whenReady(): Promise<boolean> { return this.dataReady; }

  // ---------------------------------------------------------------- lifecycle
  startMatch(opts: StartMatchOptions): void {
    this.mode = opts.mode;
    this.map = getMapConfig(opts.mode);
    this.time = 0;
    setChampionMatchTime(0);
    this.winner = null;
    this.accumulator = 0;
    this.posePrev.clear();
    this.nextId = 1;
    this.champions = [];
    this.minions = [];
    this.projectiles = [];
    this.zones = [];
    this.salvage = [];
    this.events = [];
    this.alerts = [];
    this.kills = { blue: 0, red: 0 };
    this.convoysDelivered = { blue: 0, red: 0 };
    this.convoysDestroyed = { blue: 0, red: 0 };
    this.monstersSlain = { blue: 0, red: 0 };
    this.minionRt = createMinionTurretRuntime();
    this.convoyRt = createConvoyMonsterRuntime();
    this.playerTeam = opts.playerTeam ?? 'blue';

    const catalog = getChampionCatalog();
    for (const def of catalog) registerGrowth(def);
    const size = this.map.teamSize;
    const lanes = this.map.lanes.map((l) => l.id);
    const laneAssign = assignLanes(opts.mode, size, lanes);
    const pick = (i: number, exclude: string[]) => {
      const pool = catalog.filter((c) => !exclude.includes(c.id));
      return (pool.length ? pool : catalog)[i % (pool.length || catalog.length)].id;
    };
    const playerChamp = getChampionDef(opts.playerChampionId).id;

    const teams: Record<TeamId, string[]> = { blue: [], red: [] };
    for (const team of ['blue', 'red'] as TeamId[]) {
      const explicit = team === 'blue' ? opts.blueTeam : opts.redTeam;
      const list: string[] = [];
      if (team === this.playerTeam) list.push(playerChamp);
      if (explicit) for (const id of explicit) if (list.length < size && getChampionDef(id).id === id) list.push(id);
      let i = team === 'blue' ? 1 : 4;
      while (list.length < size) { list.push(pick(i, list)); i++; }
      teams[team] = list.slice(0, size);
    }

    for (const team of ['blue', 'red'] as TeamId[]) {
      teams[team].forEach((cid, i) => {
        const isPlayer = team === this.playerTeam && i === 0;
        const def = getChampionDef(cid);
        const lane = laneAssign[i];
        const sp = championSpawnPoint(this.map, team, i, size);
        const c = createChampion(`${team}-${i}`, def, team, isPlayer, lane, sp);
        c.rotation = Math.atan2(-sp.x, -sp.z);
        c.facing = c.rotation;
        this.champions.push(c);
        if (isPlayer) this.playerId = c.id;
      });
    }
    spawnStructures(this);
    spawnStationedConvoys(this);
    spawnLaneGuardians(this);
    this.brains = createBrains(this);
    this.started = true;
    this.emit('match_started', { message: `Match started: ${opts.mode}`, data: { mode: opts.mode, lanes } });
  }

  update(dt: number): void {
    if (!this.started || this.winner) return;
    if (!Number.isFinite(dt) || dt <= 0) return;
    this.accumulator += Math.min(dt, 0.25);
    let steps = 0;
    while (this.accumulator >= FIXED_DT && steps < 8) {
      this.step(FIXED_DT);
      this.accumulator -= FIXED_DT;
      steps++;
      if (this.winner) break;
    }
    if (steps === 8) this.accumulator = 0;
  }

  /** 0 right after a tick, 1 just before the next. The picture is drawn between those. */
  get renderAlpha(): number {
    return Math.min(1, Math.max(0, this.accumulator / FIXED_DT));
  }

  /**
   * Where a unit should be drawn this frame. The match steps at 30 Hz; the
   * screen paints at its refresh rate. Blending the two keeps motion on vsync
   * instead of hitching every other frame.
   */
  visualPose(id: string, x: number, z: number, rotation: number): PoseSample {
    const prev = this.posePrev.get(id);
    if (!prev) return { x, z, rotation };
    if (Math.hypot(x - prev.x, z - prev.z) > 12) return { x, z, rotation };
    const a = this.renderAlpha;
    const turn = Math.atan2(Math.sin(rotation - prev.rotation), Math.cos(rotation - prev.rotation));
    return {
      x: prev.x + (x - prev.x) * a,
      z: prev.z + (z - prev.z) * a,
      rotation: prev.rotation + turn * a,
    };
  }

  private rememberPoses(): void {
    const put = (id: string, x: number, z: number, rotation = 0): void => {
      this.posePrev.set(id, { x, z, rotation });
    };
    for (const c of this.champions) put(c.id, c.x, c.z, c.rotation);
    for (const m of this.minions) put(m.id, m.x, m.z, m.rotation);
    for (const m of this.monsters) put(m.id, m.x, m.z, m.rotation);
    for (const c of this.convoys) put(c.id, c.x, c.z, c.rotation);
    for (const p of this.projectiles) put(p.id, p.x, p.z, 0);
  }

  private step(dt: number): void {
    this.rememberPoses();
    this.time += dt;
    beginMotionFrame(this);
    setChampionMatchTime(this.time);
    if (!this.disableBots) updateBots(this, this.brains, dt);
    for (const c of this.champions) {
      championUpdate(this, c, dt);
    }
    updateBushStealth(this, dt);
    updateMinionTurretSystem(this, this.minionRt, dt);
    updateConvoyMonsterSystem(this, this.convoyRt, dt);
    updateProjectilesAndZones(this, dt);
    resolveAllSolidCollisions(this);
    updateNexusVulnerability(this);
    checkVictory(this);
    endMotionFrame(this, dt);
  }

  // ---------------------------------------------------------------- player controls
  getPlayer(): ChampionState | null {
    return this.champions.find((c) => c.id === this.playerId) ?? null;
  }

  issueMove(x: number, z: number): void {
    const p = this.getPlayer();
    if (!p) return;
    const dst = clampTargetOutsideObstacles(this, x, z, p.radius);
    issueMove(p, dst.x, dst.z);
  }

  issueAttack(targetId: string): void {
    const p = this.getPlayer();
    if (!p) return;
    const t = this.findEntity(targetId);
    if (!t || !this.isAlive(t)) return;
    if (this.entityTeam(t) === p.team) return;
    issueAttack(p, targetId);
  }

  issueAttackMove(x: number, z: number): void {
    const p = this.getPlayer();
    if (!p) return;
    const dst = clampTargetOutsideObstacles(this, x, z, p.radius);
    issueAttackMove(p, dst.x, dst.z);
  }

  castAbility(slot: AbilitySlot, targetX: number, targetZ: number, targetId?: string): { ok: boolean; reason?: string } {
    const p = this.getPlayer();
    if (!p) return { ok: false, reason: 'no_player' };
    return castAbility(this, p, slot, targetX, targetZ, targetId ?? null);
  }

  upgradeAbility(slot: AbilitySlot): boolean {
    const p = this.getPlayer();
    return p ? upgradeAbility(this, p, slot) : false;
  }

  buyStatUpgrade(stat?: ShopStat): boolean {
    const p = this.getPlayer();
    return p ? buyUpgrade(this, p, stat) : false;
  }

  /** Recall-free helper: send the player back toward its fountain. */
  // ---------------------------------------------------------------- item shop
  private resolveChampion(champId?: string): ChampionState | null {
    if (!champId) return this.getPlayer();
    return this.champions.find((c) => c.id === champId) ?? this.champions.find((c) => c.championId === champId && c.isPlayer) ?? null;
  }

  buyItem(itemId: string, champId?: string): BuyResult {
    const c = this.resolveChampion(champId);
    if (!c) return { ok: false, reason: 'no_champion' };
    return buyItem(this, c, itemId);
  }

  useConsumable(slotIndex: number, champId?: string): UseResult {
    const c = this.resolveChampion(champId);
    if (!c) return { ok: false, reason: 'no_champion' };
    return useConsumable(this, c, slotIndex);
  }

  usePotion(kind: 'health' | 'mana', champId?: string): UseResult {
    const c = this.resolveChampion(champId);
    if (!c) return { ok: false, reason: 'no_champion' };
    return usePotion(this, c, kind);
  }

  getShopItems(): ShopItem[] { return shopItems(); }

  getInventory(champId?: string): InventorySlot[] {
    const c = this.resolveChampion(champId);
    return c ? c.inventory.map((s) => ({ ...s })) : [];
  }

  getComputedStats(champId?: string): ComputedChampionStats | null {
    const c = this.resolveChampion(champId);
    if (!c) return null;
    return { ...refreshComputedStats(c) };
  }

  // ---------------------------------------------------------------- state access
  getState(): MatchSnapshot { return this.getSnapshot(); }

  getSnapshot(): MatchSnapshot {
    const player = this.getPlayer();
    const turretsDestroyed: Record<TeamId, number> = { blue: 0, red: 0 };
    for (const t of this.turrets) if (!t.alive) turretsDestroyed[otherTeam(t.team)] += 1;
    return {
      mode: this.mode,
      mapConfig: this.map,
      matchTime: this.time,
      champions: this.champions,
      player,
      minions: this.minions,
      turrets: this.turrets,
      nexuses: this.nexuses,
      convoys: this.convoys,
      forestMonsters: this.monsters,
      projectiles: this.projectiles,
      aoeZones: this.zones,
      salvage: this.salvage,
      score: {
        kills: { ...this.kills },
        turretsDestroyed,
        convoysDelivered: { ...this.convoysDelivered },
        convoysDestroyed: { ...this.convoysDestroyed },
        monstersSlain: { ...this.monstersSlain },
      },
      winner: this.winner,
      result: this.winner ? (this.winner === this.playerTeam ? 'victory' : 'defeat') : null,
      alerts: this.alerts.slice(-12),
      nextConvoyIn: 0,
      nextJungleBossIn: Math.max(0, this.convoyRt.nextBehemothAt - this.time),
    };
  }

  onEvent(cb: (e: GameEvent) => void): () => void {
    this.listeners.push(cb);
    return () => { this.listeners = this.listeners.filter((l) => l !== cb); };
  }

  drainEvents(): GameEvent[] {
    const out = this.events;
    this.events = [];
    return out;
  }

  // ---------------------------------------------------------------- World interface
  emit(type: GameEventType, ev: Partial<GameEvent> = {}): void {
    const e: GameEvent = { type, time: this.time, ...ev };
    this.events.push(e);
    if (this.events.length > 2000) this.events.splice(0, this.events.length - 2000);
    if (BANNER_EVENTS.has(type)) {
      this.alerts.push(e);
      if (this.alerts.length > 30) this.alerts.shift();
    }
    for (const l of this.listeners) l(e);
  }

  uid(prefix: string): string { return `${prefix}-${this.nextId++}`; }

  findEntity(id: string | null | undefined): TargetEntity | null {
    if (!id) return null;
    return (this.champions.find((e) => e.id === id) as TargetEntity | undefined)
      ?? this.minions.find((e) => e.id === id)
      ?? this.turrets.find((e) => e.id === id)
      ?? this.nexuses.find((e) => e.id === id)
      ?? this.convoys.find((e) => e.id === id)
      ?? this.monsters.find((e) => e.id === id)
      ?? null;
  }

  entityTeam(e: TargetEntity): TeamId | 'neutral' {
    return (e as { team: TeamId | 'neutral' }).team;
  }

  entityKind(e: TargetEntity): string {
    if ('championId' in e) return 'champion';
    return (e as { kind: string }).kind;
  }

  isAlive(e: TargetEntity | null | undefined): boolean {
    if (!e) return false;
    if (this.entityKind(e) === 'champion') return (e as ChampionState).alive && (e as ChampionState).hp > 0;
    return (e as { alive: boolean }).alive && e.hp > 0;
  }

  allTargets(): TargetEntity[] {
    return [...this.champions, ...this.minions, ...this.turrets, ...this.nexuses, ...this.convoys, ...this.monsters];
  }

  dealDamage(sourceId: string | null, targetId: string, amount: number, type: DamageType, tag?: string): number {
    const t = this.findEntity(targetId);
    if (!t || !this.isAlive(t) || amount <= 0 || this.winner) return 0;
    const kind = this.entityKind(t);
    const source = sourceId ? this.findEntity(sourceId) : null;
    const sourceChamp = source && this.entityKind(source) === 'champion' ? (source as ChampionState) : null;

    if (kind === 'turret' && isTurretProtected(this, t as WorldState['turrets'][number])) amount *= 0.5;
    if (kind === 'nexus' && !(t as WorldState['nexuses'][number]).vulnerable) return 0;

    if (type !== 'true') {
      let armor = kind === 'champion' ? (t as ChampionState).armor : kind === 'turret' || kind === 'nexus' ? 40 : kind === 'convoy' ? ((t as WorldState['convoys'][number]).armor ?? 50) : 15;
      let mr = kind === 'champion' ? (t as ChampionState).mr : kind === 'turret' || kind === 'nexus' ? 40 : kind === 'convoy' ? ((t as WorldState['convoys'][number]).mr ?? 50) : 15;
      if (kind === 'monster') {
        armor = (t as WorldState['monsters'][number]).armor ?? armor;
        mr = (t as WorldState['monsters'][number]).mr ?? mr;
      }
      let resist = type === 'physical' ? armor : mr;
      if (sourceChamp) {
        const pen = type === 'physical' ? (sourceChamp.itemBonuses?.armorPenPct ?? 0) : (sourceChamp.itemBonuses?.magicPenPct ?? 0);
        if (resist > 0 && pen > 0) resist *= 1 - Math.min(0.6, pen);
      }
      amount *= 100 / (100 + Math.max(0, resist));
    }

    if (kind === 'champion') {
      const c = t as ChampionState;
      for (const s of c.effects) {
        if (s.kind === 'shield' && s.power > 0 && amount > 0) {
          const absorbed = Math.min(s.power, amount);
          s.power -= absorbed;
          amount -= absorbed;
        }
      }
      if (sourceChamp && sourceChamp.team !== c.team) c.recentDamagers[sourceChamp.id] = this.time;
      if (!sourceChamp && sourceId) {
        // credit champion owner of minion/turret? no
      }
    }
    if (kind === 'monster' && sourceChamp) {
      const m = t as WorldState['monsters'][number];
      m.recentDamagers[sourceChamp.id] = this.time;
      m.lastHitBy = sourceChamp.id;
      // Monsters fight back against champions attacking them (aggro leash 10m design -> generous 14m)
      // Forest camps only fight back if the attacker is inside their forest leash (never chase into lanes).
      const den = forestDenById(this.map, m.denId);
      let attackerInForest = m.isLaneGuardian || !den || isInsideForestLeash(this.map, den, sourceChamp.x, sourceChamp.z);
      if (m.isJungleBoss && den) {
        // Boss pit can sit away from its den center; judge the attacker against the pit.
        attackerInForest = Math.hypot(sourceChamp.x - m.homePos.x, sourceChamp.z - m.homePos.z) <= Math.max(den.leashRadius, 8)
          && !isInLaneCorridor(this.map, sourceChamp.x, sourceChamp.z);
      }
      if (!m.isLaneGuardian && !m.returning && dist(m.x, m.z, sourceChamp.x, sourceChamp.z) < 14 && sourceChamp.inBushId == null && attackerInForest) {
        m.aggroTimer = 4; m.targetId = sourceChamp.id;
      }
    }
    if (kind === 'minion' && sourceChamp) (t as WorldState['minions'][number]).lastHitBy = sourceChamp.id;

    const before = t.hp;
    t.hp = Math.max(0, t.hp - amount);
    const dealt = before - t.hp;
    if (sourceChamp && dealt > 0 && sourceChamp.alive && sourceChamp.id !== t.id) {
      const isAuto = tag === 'auto';
      const omni = sourceChamp.itemBonuses?.omnivampPct ?? 0;
      const ls = isAuto ? lifestealFraction(sourceChamp) : 0;
      const frac = omni + ls;
      if (frac > 0 && tag !== 'burn') this.heal(sourceChamp.id, dealt * frac, sourceChamp.id);
    }
    if (tag !== 'burn') this.emit('damage', { sourceId: sourceId ?? undefined, targetId, amount: dealt, data: { type, tag, kind } });

    if (t.hp <= 0) this.handleDeath(t, sourceId);
    return dealt;
  }

  private handleDeath(t: TargetEntity, sourceId: string | null): void {
    const kind = this.entityKind(t);
    const killer = sourceId ? this.findEntity(sourceId) : null;
    const killerChamp = killer && this.entityKind(killer) === 'champion' ? (killer as ChampionState) : null;
    switch (kind) {
      case 'champion': {
        const c = t as ChampionState;
        if (!c.alive) return;
        c.alive = false;
        c.deaths += 1;
        c.respawnTimer = respawnDelay(c.level);
        c.moveTarget = null;
        c.attackTargetId = null;
        c.effects = [];
        this.kills[otherTeam(c.team)] += 1;
        let killerId = killerChamp?.id ?? null;
        if (!killerId) {
          const recent = Object.entries(c.recentDamagers).filter(([, tm]) => this.time - tm < 10).sort((a, b) => b[1] - a[1])[0];
          if (recent) killerId = recent[0];
        }
        const kc = killerId ? this.champions.find((x) => x.id === killerId) : undefined;
        if (kc && kc.team !== c.team) {
          kc.kills += 1;
          this.grantGold(kc.id, 300);
          this.grantXp(kc.id, 150 + c.level * 20);
        }
        for (const [aid, tm] of Object.entries(c.recentDamagers)) {
          if (aid === killerId || this.time - tm > 10) continue;
          const a = this.champions.find((x) => x.id === aid);
          if (a && a.team !== c.team) { a.assists += 1; this.grantGold(a.id, 150); }
        }
        this.emit('champion_killed', { sourceId: killerId ?? sourceId ?? undefined, targetId: c.id, team: c.team, x: c.x, z: c.z, message: `${kc ? kc.name : 'Someone'} slew ${c.name}` });
        break;
      }
      case 'minion': {
        const m = t as WorldState['minions'][number];
        if (!m.alive) return;
        m.alive = false;
        const gold = m.goldBounty ?? (m.type === 'siege' ? 60 : m.type === 'caster' ? 14 : 21);
        const killerMinionOwner = killerChamp;
        if (killerMinionOwner && killerMinionOwner.team !== m.team) {
          this.grantGold(killerMinionOwner.id, gold + 4);
          killerMinionOwner.cs += 1;
        }
        const xp = m.xpBounty ?? (m.type === 'siege' ? 92 : m.type === 'caster' ? 30 : 60);
        for (const c of this.champions) if (c.alive && c.team !== m.team && dist(c.x, c.z, m.x, m.z) < 16) this.grantXp(c.id, xp);
        this.emit('minion_killed', { sourceId: sourceId ?? undefined, targetId: m.id, team: m.team, x: m.x, z: m.z, amount: gold });
        break;
      }
      case 'turret': {
        const tw = t as WorldState['turrets'][number];
        if (!tw.alive) return;
        tw.alive = false;
        const enemy = otherTeam(tw.team);
        this.grantTeamGold(enemy, tw.tier === 'outer' ? 150 : 200);
        if (killerChamp) this.grantGold(killerChamp.id, 150);
        this.emit('turret_destroyed', { sourceId: sourceId ?? undefined, targetId: tw.id, team: tw.team, x: tw.x, z: tw.z, message: `${tw.team === 'blue' ? 'Blue' : 'Red'} ${tw.tier} turret (${tw.lane}) destroyed!`, data: { lane: tw.lane, tier: tw.tier } });
        break;
      }
      case 'nexus': {
        const n = t as WorldState['nexuses'][number];
        n.alive = false;
        break;
      }
      case 'convoy': {
        const c = t as WorldState['convoys'][number];
        if (!c.alive) return;
        c.alive = false;
        onConvoyDestroyed(this, c, killerChamp?.id ?? null);
        break;
      }
      case 'monster': {
        const m = t as WorldState['monsters'][number];
        if (!m.alive) return;
        m.alive = false;
        onMonsterSlain(this, m, killerChamp?.id ?? m.lastHitBy);
        break;
      }
    }
  }

  heal(targetId: string, amount: number, sourceId?: string): void {
    const c = this.champions.find((x) => x.id === targetId);
    if (!c || !c.alive || amount <= 0) return;
    const before = c.hp;
    c.hp = Math.min(c.maxHp, c.hp + amount);
    if (c.hp > before) this.emit('heal', { sourceId, targetId, amount: c.hp - before, x: c.x, z: c.z });
  }

  addShield(targetId: string, amount: number, duration: number, sourceId?: string): void {
    const c = this.champions.find((x) => x.id === targetId);
    if (!c || !c.alive) return;
    c.effects = c.effects.filter((e) => e.kind !== 'shield');
    c.effects.push({ kind: 'shield', remaining: duration, power: amount, sourceId });
    this.emit('shield', { sourceId, targetId, amount, x: c.x, z: c.z });
  }

  applyStatus(targetId: string, kind: StatusKind, duration: number, power: number, sourceId?: string, damageType?: DamageType): void {
    const e = this.findEntity(targetId);
    if (!e) return;
    const k = this.entityKind(e);
    if (k === 'champion') {
      const c = e as ChampionState;
      if (!c.alive) return;
      const existing = c.effects.find((s) => s.kind === kind);
      if (existing) { existing.remaining = Math.max(existing.remaining, duration); existing.power = Math.max(existing.power, power); }
      else c.effects.push({ kind, remaining: duration, power, sourceId, damageType });
      if (kind === 'stun' || kind === 'root') { c.moveTarget = null; }
    } else if (k === 'convoy' && kind === 'slow') {
      (e as WorldState['convoys'][number]).slowTimer = Math.max((e as WorldState['convoys'][number]).slowTimer, duration);
    }
  }

  hasStatus(e: { effects?: { kind: StatusKind; remaining: number }[] }, kind: StatusKind): boolean {
    return !!e.effects?.some((s) => s.kind === kind && s.remaining > 0);
  }

  grantGold(championId: string, amount: number): void {
    const c = this.champions.find((x) => x.id === championId);
    if (c) c.gold += amount;
  }

  grantXp(championId: string, amount: number): void {
    const c = this.champions.find((x) => x.id === championId);
    if (c) addXp(this, c, amount);
  }

  grantTeamGold(team: TeamId, amount: number): void {
    for (const c of this.champions) if (c.team === team) c.gold += amount;
  }
}

const BANNER_EVENTS = new Set<GameEventType>([
  'match_started', 'match_ended', 'champion_killed', 'turret_destroyed', 'nexus_vulnerable', 'nexus_destroyed',
  'convoy_spawned', 'convoy_destroyed', 'convoy_delivered', 'monster_warning', 'monster_spawned', 'monster_hunting_convoy', 'monster_slain',
]);

// Imported at bottom to keep the class body readable.
import { updateChampion as championUpdate } from './ChampionController';
import { updateBushStealth } from './BushSystem';
import { beginMotionFrame, endMotionFrame } from './MotionTelemetry';

export function createMatchEngine(config?: MatchEngineConfig): MatchEngine {
  return new MatchEngine(config);
}
