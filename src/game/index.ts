/** Barrel export for the Convoy Rift gameplay simulation. */
export * from './types';
export * from './World';
export * from './MapConfig';
export * from './ChampionCatalog';
export * from './ChampionController';
export * from './AbilitySystem';
export * from './MinionTurretSystem';
export * from './ConvoyMonsterSystem';
export * from './BotAI';
export * from './MatchEngine';
export * from './ItemSystem';
export * from './BushSystem';
export { SHOP_ITEMS, SHOP_ITEM_BY_ID, getItemById, INVENTORY_SIZE } from '../data/items';
export type { ShopItem, ItemCategory, ItemStats, RampPassive, ConsumableEffect } from '../data/items';
export * from './MotionTelemetry';
export * from './SolidCollision';
