/**
 * Shared mutable world contract used by all gameplay systems.
 * MatchEngine owns the concrete WorldState; systems operate on the World interface.
 */
import type {
  AoeZoneState, AnyTeam, ChampionState, ConvoyState, DamageType, ForestMonsterState, GameEvent,
  GameEventType, MinionState, NexusState, ProjectileState, StatusKind, TeamId, TurretState,
} from './types';
import type { MapConfig } from './MapConfig';

export interface SalvageCrate {
  id: string;
  x: number;
  z: number;
  gold: number;
  remaining: number;
}

export interface WorldState {
  map: MapConfig;
  time: number;
  champions: ChampionState[];
  minions: MinionState[];
  turrets: TurretState[];
  nexuses: NexusState[];
  convoys: ConvoyState[];
  monsters: ForestMonsterState[];
  projectiles: ProjectileState[];
  zones: AoeZoneState[];
  salvage: SalvageCrate[];
  events: GameEvent[];
  nextId: number;
  winner: TeamId | null;
  kills: Record<TeamId, number>;
  convoysDelivered: Record<TeamId, number>;
  convoysDestroyed: Record<TeamId, number>;
  monstersSlain: Record<TeamId, number>;
}

export type TargetEntity = ChampionState | MinionState | TurretState | NexusState | ConvoyState | ForestMonsterState;

export interface World extends WorldState {
  emit(type: GameEventType, ev?: Partial<GameEvent>): void;
  uid(prefix: string): string;
  findEntity(id: string | null | undefined): TargetEntity | null;
  entityTeam(e: TargetEntity): AnyTeam;
  entityKind(e: TargetEntity): string;
  isAlive(e: TargetEntity | null | undefined): boolean;
  allTargets(): TargetEntity[];
  /** Apply damage; returns actual HP removed. Handles shields, kills, rewards. */
  dealDamage(sourceId: string | null, targetId: string, amount: number, type: DamageType, tag?: string): number;
  heal(targetId: string, amount: number, sourceId?: string): void;
  addShield(targetId: string, amount: number, duration: number, sourceId?: string): void;
  applyStatus(targetId: string, kind: StatusKind, duration: number, power: number, sourceId?: string, damageType?: DamageType): void;
  hasStatus(e: { effects?: { kind: StatusKind; remaining: number }[] }, kind: StatusKind): boolean;
  grantGold(championId: string, amount: number): void;
  grantXp(championId: string, amount: number): void;
  grantTeamGold(team: TeamId, amount: number): void;
}
