/**
 * Engine barrel + integration contracts for all pods.
 *
 *   import { MobaRenderer, MobaCamera, MobaInput, MobaModelLoader } from './engine';
 *   import type { EngineContext, EnginePlugin } from './engine';
 */
export { MobaRenderer } from './renderer';
export type { MobaRendererOptions, RenderStats } from './renderer';

export { MobaCamera, isTyping } from './camera';
export type { MobaCameraOptions, MapBounds, CameraLockMode } from './camera';

export { MobaInput } from './input';
export type { MobaInputHandlers, MobaInputOptions, RegisteredTarget, Team, AbilitySlot, ItemSlot } from './input';

export { MobaModelLoader, createFallbackMesh, TEAM_COLORS } from './modelLoader';
export type { MobaModelLoader as ModelLoaderType } from './modelLoader';
export type { LoadModelOptions, LoadedModel, FallbackKind, ModelTeam } from './modelLoader';

import type * as THREE from 'three';
import type { MobaRenderer } from './renderer';
import type { MobaCamera } from './camera';
import type { MobaInput } from './input';
import type { MobaModelLoader } from './modelLoader';

/** Shared handles passed to every gameplay / map / UI / audio / rigging plugin. */
export interface EngineContext {
  renderer: MobaRenderer;
  scene: THREE.Scene;
  camera: MobaCamera;
  input: MobaInput;
  models: MobaModelLoader;
  /** DOM overlay root (#hud-root) for HUD / menus. */
  hudRoot: HTMLElement;
  /** Canvas mount (#app). */
  appRoot: HTMLElement;
  /** Seconds since engine start. */
  readonly elapsed: number;
  /**
   * Sandbox objects created by main.ts. A plugin that takes over the world
   * (e.g. the real map or gameplay) may hide or remove sandbox.root.
   */
  sandbox: SandboxHandles | null;
  /** Register a per-frame callback; returns an unsubscribe function. */
  onUpdate(fn: (dt: number, elapsed: number) => void): () => void;
}

export interface SandboxHandles {
  root: THREE.Group;
  champion: THREE.Object3D;
  championId: string;
}

/**
 * A plugin is any module that plugs into the engine. main.ts auto-discovers
 * ./gameplay/index.ts, ./map/index.ts, ./ui/index.ts, ./audio/index.ts and ./rigging/index.ts
 * and looks for (in order) a default export, "plugin", or "createPlugin"/"init" factory.
 */
export interface EnginePlugin {
  id?: string;
  /** Lower runs first. Defaults: map 0, gameplay 10, rigging 20, ui 30, audio 40. */
  order?: number;
  init?(ctx: EngineContext): void | Promise<void>;
  update?(dt: number, elapsed: number, ctx: EngineContext): void;
  dispose?(ctx: EngineContext): void;
}

export type EnginePluginModule = {
  default?: EnginePlugin | ((ctx: EngineContext) => EnginePlugin | void | Promise<EnginePlugin | void>);
  plugin?: EnginePlugin;
  createPlugin?: (ctx: EngineContext) => EnginePlugin | Promise<EnginePlugin>;
  init?: (ctx: EngineContext) => EnginePlugin | void | Promise<EnginePlugin | void>;
};
