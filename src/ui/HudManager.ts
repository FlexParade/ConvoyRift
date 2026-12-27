import './styles.css';
import {
  ABILITY_KEYS, CANONICAL_CHAMPIONS as DEFAULT_CHAMPIONS, GAME_MODES, cssColor, escapeHtml,
  iconMarkup, normalizeChampion, portraitMarkup, resolveContainer
} from './ChampionSelect';
import type { AbilityKey, ChampionDefinition, GameMode } from './ChampionSelect';
import { Minimap } from './Minimap';
import { abilityIconMarkup, actionIconMarkup, iconChampionId, isImageIcon } from './AbilityIcons';

function iconChampionKey(id: string, name: string): string { return iconChampionId(id) ?? iconChampionId(name) ?? id; }
import type { MinimapState, MinimapUnit } from './Minimap';
import type { GameEvent } from '../game/types';
import {
  ShopModal, buildShopView, resolveItemCatalog, INVENTORY_SIZE,
  type ShopItemDef, type ShopViewModel
} from './ShopModal';

export type HudAction = AbilityKey | 'recall' | 'attack' | 'passive';
export type BannerType =
  | 'convoy' | 'convoy_spawn' | 'convoy_spawned' | 'convoy_destroyed' | 'convoy_ambushed'
  | 'convoy_delivered' | 'monster' | 'monster_spawn' | 'monster_spawned' | 'monster_slain'
  | 'boss' | 'first_blood' | 'kill' | 'kill_streak' | 'victory' | 'defeat' | 'info';

export interface HudAbility {
  name?: string;
  icon?: string;
  description?: string;
  /** Remaining cooldown in seconds. */
  cooldown?: number;
  cooldownRemaining?: number;
  remaining?: number;
  maxCooldown?: number;
  duration?: number;
  manaCost?: number;
  level?: number;
  rank?: number;
  maxLevel?: number;
  locked?: boolean;
  disabled?: boolean;
  active?: boolean;
  canUpgrade?: boolean;
}

export interface HudPlayer extends MinimapUnit {
  championId?: string;
  mana?: number;
  maxMana?: number;
  shield?: number;
  level?: number;
  xp?: number;
  xpToNext?: number;
  maxXp?: number;
  gold?: number;
  kills?: number;
  deaths?: number;
  assists?: number;
  cs?: number;
  skillPoints?: number;
  abilityRanks?: Partial<Record<AbilityKey, number>>;
  cooldowns?: Partial<Record<AbilityKey, number>>;
  maxCooldowns?: Partial<Record<AbilityKey, number>>;
  attackCooldown?: number;
  attackSpeed?: number;
  convoysEscorted?: number;
  monstersSlain?: number;
  color?: string;
}

export interface HudScore {
  blue?: number;
  red?: number;
  ally?: number;
  enemy?: number;
}

export interface HudState extends Omit<MinimapState, 'player' | 'champions'> {
  /** Match time in seconds. */
  time?: number;
  matchTime?: number;
  elapsed?: number;
  player?: HudPlayer | null;
  champion?: unknown;
  championId?: string;
  champions?: readonly HudPlayer[];
  scoreboard?: readonly HudPlayer[];
  abilities?: Partial<Record<AbilityKey, HudAbility>> | readonly HudAbility[];
  score?: HudScore;
  teamScore?: HudScore;
  /** Shared WorldState team kill totals. */
  teamKills?: { blue: number; red: number };
  blueKills?: number;
  redKills?: number;
  hp?: number;
  maxHp?: number;
  mana?: number;
  maxMana?: number;
  level?: number;
  xp?: number;
  xpToNext?: number;
  gold?: number;
  kills?: number;
  deaths?: number;
  assists?: number;
  cs?: number;
  minimap?: MinimapState;
  nextConvoyIn?: number;
  nextMonsterIn?: number;
  convoysEscorted?: number;
  recall?: HudAbility & { progress?: number; channeling?: boolean };
  attack?: HudAbility;
  passive?: HudAbility;
  /** Gameplay item catalog (array or id-keyed record). */
  itemCatalog?: unknown;
  /** Explicit shop view-model from the integration layer (inventory, ramp stacks, stealth). */
  shop?: ShopViewModel;
  /** Local player hidden in a bush (fallback when shop view-model absent). */
  stealthed?: boolean;
  shopAvailable?: boolean;
}

export interface EndStats {
  kills?: number;
  deaths?: number;
  assists?: number;
  cs?: number;
  gold?: number;
  level?: number;
  time?: number;
  duration?: number;
  convoysEscorted?: number;
  monstersSlain?: number;
  score?: HudScore;
  [key: string]: unknown;
}

export interface HudOptions {
  mode?: GameMode;
  champion?: unknown;
  champions?: readonly unknown[];
  mapSize?: number;
  onAbility?: (key: AbilityKey) => void;
  onUpgradeAbility?: (key: AbilityKey) => void;
  onRecall?: () => void;
  onAttack?: () => void;
  onMapClick?: (worldX: number, worldZ: number) => void;
  onPing?: (worldX: number, worldZ: number) => void;
  onRestart?: () => void;
  onExit?: () => void;
  /** Shop purchase request (item id from the item catalog). */
  onBuyItem?: (itemId: string) => void;
  /** Dedicated potion slot activation: 0 = Health Potion (7), 1 = Mana Potion (8). */
  onUsePotionSlot?: (slotIndex: number) => void;
  /** Item slot activation. slotIndex is 0-based (hotkeys 1-6). */
  onUseItemSlot?: (slotIndex: number) => void;
  onShopToggle?: (open: boolean) => void;
  /** Optional explicit item catalog; otherwise resolved from HudState.itemCatalog or the fallback catalog. */
  itemCatalog?: readonly unknown[];
}

interface SlotView {
  key: AbilityKey;
  root: HTMLElement;
  button: HTMLButtonElement;
  icon: HTMLElement;
  sweep: HTMLElement;
  timer: HTMLElement;
  cost: HTMLElement;
  pips: HTMLElement[];
  upgrade: HTMLButtonElement;
  tooltip: HTMLElement;
  tooltipSignature: string;
}

interface Banner {
  type: BannerType;
  title: string;
  subtitle: string;
}

const EMPTY_PLAYER: HudPlayer = {};
const clamp01 = (v: number): number => Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0;
export function formatTime(seconds: number): string {
  const s = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  return Math.floor(s / 60).toString().padStart(2, '0') + ':' + (s % 60).toString().padStart(2, '0');
}

export class HudManager {
  readonly element: HTMLElement;
  readonly minimap: Minimap;
  private container: HTMLElement;
  private options: HudOptions;
  private champion: ChampionDefinition;
  private catalog: ChampionDefinition[];
  private state: HudState = {};
  private slots: SlotView[] = [];
  private refs = new Map<string, HTMLElement>();
  private cache = new WeakMap<HTMLElement, Map<string, string>>();
  private bannerQueue: Banner[] = [];
  private bannerTimers: number[] = [];
  private bannerActive = false;
  private pressTimers = new Map<HTMLElement, number>();
  private mounted = false;
  private destroyed = false;
  private ended = false;
  private scoreboardOpen = false;
  private scoreboardSignature = '';
  private lastChampionInput: unknown = undefined;
  private lastChampionId = '';
  private convoyRows: HTMLElement[] = [];
  private mapState: MinimapState = {};
  private shop: ShopModal | null = null;
  private itemSlots: HTMLElement[] = [];
  private potionSlotEls: HTMLElement[] = [];
  private catalogItems: ShopItemDef[] = resolveItemCatalog().items;
  private catalogSourceInput: unknown = undefined;
  private shopView: ShopViewModel | null = null;
  private geometricStealth = false;

  constructor(container?: HTMLElement | string | null, options?: HudOptions);
  constructor(options: HudOptions);
  constructor(container?: HTMLElement | string | null | HudOptions, options: HudOptions = {}) {
    if (container && typeof container === 'object' && !(container instanceof HTMLElement)) {
      options = container;
      container = undefined;
    }
    this.container = container ? resolveContainer(container as HTMLElement | string) :
      document.getElementById('hud-root') ?? document.body;
    this.options = options;
    this.catalog = options.champions?.length ? options.champions.map(normalizeChampion) : DEFAULT_CHAMPIONS;
    this.champion = options.champion ? normalizeChampion(options.champion) : this.catalog[0];
    this.element = document.createElement('div');
    this.element.className = 'cr-ui cr-hud';
    this.element.innerHTML = this.template();
    this.element.querySelectorAll<HTMLElement>('[data-ref]').forEach(el => this.refs.set(el.dataset.ref!, el));
    this.minimap = new Minimap(this.ref('minimap'), {
      mode: options.mode ?? '3v3',
      mapSize: options.mapSize,
      onMapClick: (x, z) => this.options.onMapClick?.(x, z),
      onPing: (x, z) => this.options.onPing?.(x, z)
    });
    for (const key of ABILITY_KEYS) {
      const root = this.ref('slot-' + key);
      this.slots.push({
        key, root,
        button: root.querySelector<HTMLButtonElement>('.cr-skill')!,
        icon: root.querySelector<HTMLElement>('.cr-skill-icon')!,
        sweep: root.querySelector<HTMLElement>('.cr-cooldown')!,
        timer: root.querySelector<HTMLElement>('.cr-cooldown-text')!,
        cost: root.querySelector<HTMLElement>('.cr-skill-cost')!,
        pips: Array.from(root.querySelectorAll<HTMLElement>('.cr-emeralds i')),
        upgrade: root.querySelector<HTMLButtonElement>('.cr-upgrade')!,
        tooltip: root.querySelector<HTMLElement>('.cr-tooltip')!,
        tooltipSignature: ''
      });
    }
    this.convoyRows = Array.from(this.element.querySelectorAll<HTMLElement>('[data-convoy]'));
    this.itemSlots = Array.from(this.element.querySelectorAll<HTMLElement>('[data-item-slot]'));
    this.potionSlotEls = Array.from(this.element.querySelectorAll<HTMLElement>('[data-potion-slot]'));
    if (options.itemCatalog?.length) this.catalogItems = resolveItemCatalog(options.itemCatalog).items;
    this.shop = new ShopModal(this.element, {
      onBuyItem: (id) => this.options.onBuyItem?.(id),
      onUseItemSlot: (i) => this.useItemSlot(i),
      onUsePotionSlot: (i) => { if (!this.ended) { this.pressPotionSlot(i); this.options.onUsePotionSlot?.(i); } },
    });
    this.element.addEventListener('click', this.onClick);
    this.element.addEventListener('contextmenu', this.stopContext);
    this.renderChampion();
    this.mount();
    this.update({ mode: options.mode ?? '3v3' });
  }

  mount(container?: HTMLElement | string): void {
    if (this.destroyed) return;
    if (container) this.container = resolveContainer(container);
    if (this.element.parentElement !== this.container) this.container.appendChild(this.element);
    if (!this.mounted) {
      window.addEventListener('keydown', this.onKeyDown);
      window.addEventListener('keyup', this.onKeyUp);
      window.addEventListener('blur', this.onBlur);
      this.mounted = true;
    }
    this.minimap.resize();
  }
  show(): void {
    if (this.destroyed) return;
    this.mount();
    this.element.hidden = false;
    this.minimap.resize();
  }
  hide(): void {
    this.closeShop();
    this.element.hidden = true;
    this.setScoreboard(false);
  }
  destroy(): void {
    if (this.destroyed) return;
    this.clearBanners();
    for (const timer of this.pressTimers.values()) window.clearTimeout(timer);
    this.pressTimers.clear();
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    this.element.removeEventListener('click', this.onClick);
    this.element.removeEventListener('contextmenu', this.stopContext);
    this.minimap.destroy();
    this.shop?.destroy();
    this.shop = null;
    this.element.remove();
    this.mounted = false;
    this.destroyed = true;
  }

  setChampion(champion: unknown): void {
    this.champion = normalizeChampion(champion);
    this.lastChampionInput = champion;
    this.lastChampionId = this.champion.id;
    this.renderChampion();
  }

  reset(): void {
    this.ended = false;
    this.closeShop();
    this.ref('end').hidden = true;
    this.ref('play').hidden = false;
    this.clearBanners();
    this.setScoreboard(false);
    this.scoreboardSignature = '';
  }

  update(state: HudState): void {
    if (this.destroyed) return;
    this.state = state;
    let p: HudPlayer = state.player ?? EMPTY_PLAYER;
    if (!state.player && state.champions) {
      for (const c of state.champions) {
        if (c.isPlayer || (state.playerId !== undefined && c.id === state.playerId)) { p = c; break; }
      }
    }
    if (state.champion && state.champion !== this.lastChampionInput) {
      this.setChampion(state.champion);
    } else {
      const id = state.championId ?? p.championId;
      if (id && id !== this.lastChampionId) {
        const found = this.catalog.find(c => c.id === id);
        if (found) {
          this.lastChampionId = id;
          if (found.id !== this.champion.id) {
            this.champion = found;
            this.renderChampion();
          }
        }
      }
    }

    const mode = state.mode ?? this.options.mode ?? '3v3';
    const time = state.time ?? state.matchTime ?? state.elapsed ?? 0;
    const hp = p.hp ?? state.hp ?? this.champion.stats.hp;
    const maxHp = p.maxHp ?? state.maxHp ?? this.champion.stats.hp;
    const mana = p.mana ?? state.mana ?? this.champion.stats.mana;
    const maxMana = p.maxMana ?? state.maxMana ?? this.champion.stats.mana;
    const level = p.level ?? state.level ?? 1;
    const xp = p.xp ?? state.xp ?? 0;
    const xpMax = p.xpToNext ?? p.maxXp ?? state.xpToNext ?? 100;
    const dead = p.alive === false || hp <= 0;

    this.text('level', String(level));
    this.bar('hp', hp, maxHp);
    this.bar('mana', mana, maxMana);
    this.bar('xp', xp, xpMax);
    const shield = this.ref('shield');
    this.style(shield, 'width', (clamp01((p.shield ?? 0) / Math.max(1, maxHp)) * 100).toFixed(1) + '%');
    this.style(shield, 'left', (clamp01(hp / Math.max(1, maxHp)) * 100).toFixed(1) + '%');
    this.toggle(this.element, 'cr-low-health', !dead && hp / Math.max(1, maxHp) < .3);
    this.hidden('death', !dead);
    if (dead) this.text('death', p.respawnTimer && p.respawnTimer > 0 ?
      'Respawning in ' + Math.ceil(p.respawnTimer) + 's' : 'Champion defeated');

    const kills = p.kills ?? state.kills ?? 0;
    const deaths = p.deaths ?? state.deaths ?? 0;
    const assists = p.assists ?? state.assists ?? 0;
    this.text('gold', String(Math.floor(p.gold ?? state.gold ?? 0)));
    this.text('kda', kills + ' / ' + deaths + ' / ' + assists);
    this.text('cs', String(p.cs ?? state.cs ?? 0));
    this.text('timer', formatTime(time));
    this.text('mode', mode + ' · ' + GAME_MODES[mode].name);

    let blue = 0, red = 0;
    if (state.champions) for (const c of state.champions) {
      if (c.team === 'blue') blue += c.kills ?? 0;
      else if (c.team === 'red') red += c.kills ?? 0;
    }
    const score = state.score ?? state.teamScore;
    const own = state.playerTeam ?? p.team ?? 'blue';
    blue = score?.blue ?? state.teamKills?.blue ?? state.blueKills ?? (own === 'blue' ? score?.ally : score?.enemy) ?? blue;
    red = score?.red ?? state.teamKills?.red ?? state.redKills ?? (own === 'red' ? score?.ally : score?.enemy) ?? red;
    this.text('blue-score', String(blue));
    this.text('red-score', String(red));

    for (let i = 0; i < this.slots.length; i++) {
      const slot = this.slots[i], key = slot.key;
      const def = this.champion.abilities[key];
      let a: HudAbility | undefined;
      if (Array.isArray(state.abilities)) a = state.abilities[i];
      else if (state.abilities) a = (state.abilities as Partial<Record<AbilityKey, HudAbility>>)[key];
      const remaining = Math.max(0, a?.cooldownRemaining ?? a?.remaining ?? p.cooldowns?.[key] ?? a?.cooldown ?? 0);
      const total = Math.max(remaining, a?.maxCooldown ?? a?.duration ?? p.maxCooldowns?.[key] ?? def.cooldown, .001);
      const rank = a?.rank ?? a?.level ?? p.abilityRanks?.[key] ?? (key === 'R' ? (level >= 6 ? 1 : 0) : 1);
      const maxRank = a?.maxLevel ?? (key === 'R' ? 3 : 5);
      const locked = a?.locked ?? rank <= 0;
      const cost = a?.manaCost ?? def.manaCost;
      const noMana = mana < cost;
      const disabled = dead || locked || noMana || remaining > 0 || !!a?.disabled;

      this.toggle(slot.root, 'is-cooling', remaining > 0);
      this.toggle(slot.root, 'is-no-mana', noMana && !locked);
      this.toggle(slot.root, 'is-locked', locked);
      this.toggle(slot.root, 'is-disabled', disabled);
      this.toggle(slot.root, 'is-active', !!a?.active);
      this.prop(slot.sweep, '--sweep', (remaining > 0 ? clamp01(remaining / total) * 360 : 0).toFixed(1) + 'deg');
      this.setText(slot.timer, remaining > 0 ? (remaining >= 10 ? String(Math.ceil(remaining)) : remaining.toFixed(1)) : locked ? 'LOCK' : '');
      this.setText(slot.cost, String(cost));
      // Illustrated artwork unless gameplay supplies a real image icon.
      if (a?.icon !== undefined && isImageIcon(a.icon)) this.html(slot.icon, iconMarkup(a.icon));
      else this.html(slot.icon, abilityIconMarkup(this.champion.id, key, this.champion.name) ?? iconMarkup(a?.icon ?? def.icon));
      for (let j = 0; j < slot.pips.length; j++) {
        const pip = slot.pips[j];
        const show = j < rank && j < maxRank;
        this.toggle(pip, 'on', show);
      }
      const upgrade = !dead && !!this.options.onUpgradeAbility && (a?.canUpgrade ?? ((p.skillPoints ?? 0) > 0 && rank < maxRank &&
        (key !== 'R' || level >= (rank >= 2 ? 15 : 6 + rank * 5))));
      if (slot.upgrade.hidden === upgrade) slot.upgrade.hidden = !upgrade;
      const signature = (a?.name ?? def.name) + '|' + (a?.description ?? def.description) + '|' + cost + '|' + total + '|' + rank;
      if (signature !== slot.tooltipSignature) {
        slot.tooltipSignature = signature;
        slot.tooltip.innerHTML = '<div class="cr-tooltip-title"><b>' + escapeHtml(a?.name ?? def.name) + '</b><span>' + key + '</span></div>' +
          '<div class="cr-tooltip-meta">Cooldown ' + Number(total.toFixed(1)) + 's &nbsp; · &nbsp; ' + cost + ' mana &nbsp; · &nbsp; Rank ' + rank + '/' + maxRank + '</div>' +
          '<p>' + escapeHtml(a?.description ?? def.description) + '</p>';
      }
    }

    const recall = state.recall;
    const recallRemaining = recall?.cooldownRemaining ?? recall?.remaining ?? recall?.cooldown ?? 0;
    this.prop(this.ref('recall-sweep'), '--sweep', (recallRemaining > 0 ? clamp01(recallRemaining / Math.max(.001, recall?.maxCooldown ?? recallRemaining)) * 360 : 0) + 'deg');
    this.text('recall-timer', recallRemaining > 0 ? String(Math.ceil(recallRemaining)) : '');
    const channeling = !!recall?.channeling;
    this.hidden('recall-channel', !channeling);
    if (channeling) this.style(this.ref('recall-progress'), 'width', (clamp01(recall?.progress ?? 0) * 100).toFixed(1) + '%');

    const attack = state.attack;
    const attackRemaining = Math.max(0, attack?.cooldownRemaining ?? attack?.remaining ?? attack?.cooldown ?? p.attackCooldown ?? 0);
    const attackTotal = attack?.maxCooldown ?? (p.attackSpeed ? 1 / p.attackSpeed : 1);
    this.prop(this.ref('attack-sweep'), '--sweep', (clamp01(attackRemaining / Math.max(.001, attackTotal)) * 360).toFixed(1) + 'deg');

    const map = state.minimap ?? state;
    // Reuse a mutable snapshot to avoid allocating a new minimap state every frame.
    const m = this.mapState as { -readonly [K in keyof MinimapState]: MinimapState[K] };
    m.mode = map.mode ?? mode;
    m.mapSize = map.mapSize ?? state.mapSize;
    m.bounds = map.bounds ?? state.bounds;
    m.map = map.map ?? state.map;
    m.lanes = map.lanes ?? state.lanes;
    m.junglePaths = map.junglePaths ?? state.junglePaths;
    m.convoyRoutes = map.convoyRoutes ?? state.convoyRoutes;
    m.river = map.river ?? state.river;
    m.playerId = map.playerId ?? state.playerId ?? p.id;
    m.playerTeam = map.playerTeam ?? own;
    m.player = map.player ?? (p !== EMPTY_PLAYER ? p : null);
    m.champions = map.champions ?? state.champions;
    m.minions = map.minions ?? state.minions;
    m.turrets = map.turrets ?? state.turrets;
    m.nexuses = map.nexuses ?? state.nexuses;
    m.monsters = map.monsters ?? state.monsters;
    m.camps = map.camps ?? state.camps;
    m.convoys = map.convoys ?? state.convoys;
    m.trucks = map.trucks ?? state.trucks;
    m.camera = map.camera ?? state.camera;
    this.minimap.update(m);

    this.updateConvoys(m, state);
    this.updateShopUi(p, state);
    if (this.scoreboardOpen) this.renderScoreboard();
  }

  get isShopOpen(): boolean { return !!this.shop?.isOpen; }

  /** Supplies the geometric bush-stealth result computed by the 3D stealth system. */
  setGeometricStealth(value: boolean): void { this.geometricStealth = value; }

  setItemCatalog(catalog: unknown): void {
    this.catalogSourceInput = catalog;
    this.catalogItems = resolveItemCatalog(catalog).items;
  }

  toggleShop(force?: boolean): void {
    if (!this.shop || this.destroyed) return;
    const open = force ?? !this.shop.isOpen;
    if (open && (this.ended || this.element.hidden || this.state.shopAvailable === false)) return;
    if (open === this.shop.isOpen) return;
    if (open) { this.shop.open(); this.refreshShop(); } else this.shop.close();
    this.toggle(this.ref('shop-button'), 'is-open', this.shop.isOpen);
    this.options.onShopToggle?.(this.shop.isOpen);
  }
  closeShop(): void { if (this.shop?.isOpen) this.toggleShop(false); }

  /** Controller navigation inside the open shop. */
  shopNavigate(dx: number, dy: number): void { if (this.shop?.isOpen) this.shop.navigate(dx, dy); }
  /** Controller buy of the highlighted shop item. */
  shopBuyHighlighted(): string | null { return this.shop?.isOpen ? this.shop.buyHighlighted() : null; }

  private useItemSlot(index: number): void {
    if (this.ended || index < 0 || index >= INVENTORY_SIZE) return;
    this.pressItemSlot(index);
    this.options.onUseItemSlot?.(index);
  }

  pressPotionSlot(index: number): void {
    const el = this.potionSlotEls[index];
    if (!el) return;
    el.classList.remove('is-pressed');
    void el.offsetWidth;
    el.classList.add('is-pressed');
    window.setTimeout(() => el.classList.remove('is-pressed'), 180);
  }

  pressItemSlot(index: number): void {
    const el = this.itemSlots[index];
    if (!el) return;
    const old = this.pressTimers.get(el);
    if (old !== undefined) window.clearTimeout(old);
    el.classList.remove('is-pressed');
    void el.offsetWidth;
    el.classList.add('is-pressed');
    this.pressTimers.set(el, window.setTimeout(() => {
      el.classList.remove('is-pressed');
      this.pressTimers.delete(el);
    }, 180));
  }

  private refreshShop(): void {
    if (this.shopView) this.shop?.update(this.shopView);
  }

  private updateShopUi(p: HudPlayer, state: HudState): void {
    if (state.itemCatalog !== undefined && state.itemCatalog !== this.catalogSourceInput) this.setItemCatalog(state.itemCatalog);
    const vm = state.shop ?? buildShopView(p === EMPTY_PLAYER ? null : p, this.catalogItems, this.geometricStealth);
    if (state.stealthed !== undefined && !state.shop) vm.stealthed = state.stealthed;
    this.shopView = vm;
    this.refreshShop();

    for (let i = 0; i < this.itemSlots.length; i++) {
      const el = this.itemSlots[i];
      const slot = vm.slots[i];
      const item = slot?.itemId ? vm.items.find(it => it.id === slot.itemId) ?? this.catalogItems.find(it => it.id === slot.itemId) : undefined;
      const sig = item ? item.id + '|' + slot!.count + '|' + (slot!.cooldown ?? 0) + '|' + (slot!.active ? 1 : 0) : '';
      if (this.changed(el, 'sig', sig)) {
        const icon = el.querySelector<HTMLElement>('.cr-item-icon')!;
        const count = el.querySelector<HTMLElement>('.cr-item-count')!;
        icon.textContent = item ? item.icon : '';
        count.textContent = item && item.consumable ? String(slot!.count) : '';
        el.style.setProperty('--item', item?.color ?? '#c8aa6e');
        el.title = item ? item.name + (item.consumable ? ' ×' + slot!.count : '') + ' — ' + (item.passive ?? item.description) : 'Empty slot (' + (i + 1) + ')';
      }
      this.toggle(el, 'filled', !!item);
      this.toggle(el, 'is-consumable', !!item?.consumable);
      this.toggle(el, 'is-active', !!slot?.active);
      this.toggle(el, 'is-cooling', (slot?.cooldown ?? 0) > 0);
    }

    const pots = Array.isArray((p as unknown as { potionSlots?: unknown[] }).potionSlots) ? (p as unknown as { potionSlots: { itemId?: string; quantity?: number }[] }).potionSlots : [];
    const active = Array.isArray((p as unknown as { activePotionEffects?: { itemId?: string }[] }).activePotionEffects) ? (p as unknown as { activePotionEffects: { itemId?: string }[] }).activePotionEffects : [];
    for (let i = 0; i < this.potionSlotEls.length; i++) {
      const el = this.potionSlotEls[i];
      const ps = pots[i];
      const qty = ps?.quantity ?? 0;
      const count = el.querySelector<HTMLElement>('.cr-item-count');
      if (count) count.textContent = qty > 0 ? String(qty) : '';
      this.toggle(el, 'filled', qty > 0);
      this.toggle(el, 'is-active', !!ps?.itemId && active.some(a => a.itemId === ps.itemId));
      el.title = (i === 0 ? 'Health Potion' : 'Mana Potion') + ' x' + qty + ' (' + (i + 7) + ')';
    }

    const ramp = this.ref('ramp');
    const showRamp = vm.ramp.stacks > 0;
    if (ramp.hidden === showRamp) ramp.hidden = !showRamp;
    if (showRamp) {
      this.text('ramp-count', 'x' + vm.ramp.stacks);
      this.style(this.ref('ramp-fill'), 'width', (Math.max(0, Math.min(1, vm.ramp.remaining / Math.max(0.001, vm.ramp.duration))) * 100).toFixed(1) + '%');
      this.prop(ramp, '--stacks', String(vm.ramp.stacks));
    }

    const stealth = this.ref('stealth');
    if (stealth.hidden === vm.stealthed) stealth.hidden = !vm.stealthed;
    this.toggle(this.element, 'cr-stealthed', vm.stealthed);
  }

  showBanner(type: BannerType, title: string, subtitle = ''): void {
    if (this.destroyed) return;
    const banner = { type, title, subtitle };
    if (type === 'victory' || type === 'defeat') {
      this.clearBanners();
      this.displayBanner(banner);
      return;
    }
    if (!this.bannerActive) this.displayBanner(banner);
    else {
      if (this.bannerQueue.length >= 4) this.bannerQueue.shift();
      this.bannerQueue.push(banner);
    }
  }

  /** Optional adapter for the shared simulation event stream. */
  handleEvent(event: GameEvent): void {
    const own = this.state.playerTeam ?? this.state.player?.team ?? 'blue';
    const friendly = event.team === own;
    const msg = event.message ?? '';
    switch (event.type) {
      case 'convoy_spawned': this.showBanner('convoy_spawn', 'Convoy Deployed', msg || 'Escort transport trucks and protect them from the forest.'); break;
      case 'convoy_destroyed': this.showBanner('convoy_destroyed', friendly ? 'Allied Convoy Destroyed' : 'Convoy Destroyed', msg || 'Salvage crates have been scattered across the highway.'); break;
      case 'convoy_delivered': this.showBanner('convoy_delivered', 'Convoy Delivered', msg || 'The convoy has reached the enemy front line.'); break;
      case 'monster_warning': this.showBanner('monster', 'The Forest Stirs', msg || 'Forest monsters are preparing to emerge.'); break;
      case 'monster_spawned': this.showBanner('monster_spawn', 'Forest Monsters Emerging', msg || 'Monsters are marching toward the convoy highway.'); break;
      case 'monster_hunting_convoy': this.showBanner('convoy_ambushed', 'Convoy Under Attack', msg || 'Forest monsters are ambushing a transport truck.'); break;
      case 'monster_slain': this.showBanner('monster_slain', 'Forest Monster Slain', msg); break;
      case 'turret_destroyed': this.showBanner('info', 'Turret Destroyed', msg); break;
      case 'nexus_vulnerable': this.showBanner('info', 'Nexus Vulnerable', msg || 'The enemy Nexus can now be attacked.'); break;
      case 'ability_cast': if (event.slot && (!event.sourceId || event.sourceId === this.state.player?.id)) this.press(event.slot); break;
      default: break;
    }
  }

  press(action: HudAction): void {
    const el = action === 'Q' || action === 'W' || action === 'E' || action === 'R'
      ? this.ref('slot-' + action).querySelector<HTMLElement>('.cr-skill')!
      : this.ref(action);
    const old = this.pressTimers.get(el);
    if (old !== undefined) window.clearTimeout(old);
    el.classList.remove('is-pressed');
    void el.offsetWidth;
    el.classList.add('is-pressed');
    this.pressTimers.set(el, window.setTimeout(() => {
      el.classList.remove('is-pressed');
      this.pressTimers.delete(el);
    }, 180));
  }

  showEndScreen(victory: boolean, stats: EndStats = {}): void {
    if (this.destroyed) return;
    this.ended = true;
    this.closeShop();
    this.setScoreboard(false);
    this.clearBanners();
    const p = this.state.player ?? EMPTY_PLAYER;
    const time = stats.time ?? stats.duration ?? this.state.time ?? this.state.matchTime ?? this.state.elapsed ?? 0;
    const values: [string, string | number][] = [
      ['Kills', stats.kills ?? p.kills ?? this.state.kills ?? 0],
      ['Deaths', stats.deaths ?? p.deaths ?? this.state.deaths ?? 0],
      ['Assists', stats.assists ?? p.assists ?? this.state.assists ?? 0],
      ['Creep Score', stats.cs ?? p.cs ?? this.state.cs ?? 0],
      ['Gold', Math.floor(stats.gold ?? p.gold ?? this.state.gold ?? 0)],
      ['Level', stats.level ?? p.level ?? this.state.level ?? 1],
      ['Convoys Escorted', stats.convoysEscorted ?? p.convoysEscorted ?? this.state.convoysEscorted ?? 0],
      ['Monsters Slain', stats.monstersSlain ?? p.monstersSlain ?? 0],
      ['Match Time', formatTime(time)]
    ];
    const end = this.ref('end');
    end.className = 'cr-end ' + (victory ? 'victory' : 'defeat');
    end.innerHTML = '<div class="cr-end-panel" role="dialog" aria-modal="true" aria-label="' + (victory ? 'Victory' : 'Defeat') + '">' +
      '<div class="cr-end-emblem">' + (victory ? '♛' : '◆') + '</div><div class="cr-eyebrow">CONVOY RIFT</div>' +
      '<h2>' + (victory ? 'VICTORY' : 'DEFEAT') + '</h2><p>' + (victory ? 'The enemy Nexus has fallen. The highways are yours.' : 'Your Nexus has fallen. Regroup and return to the rift.') + '</p>' +
      '<div class="cr-end-champion">' + portraitMarkup(this.champion) + '<div><b>' + escapeHtml(this.champion.name) + '</b><small>' + escapeHtml(this.champion.title) + '</small></div></div>' +
      '<div class="cr-end-stats">' + values.map(([k, v]) => '<div><b>' + escapeHtml(v) + '</b><span>' + k + '</span></div>').join('') + '</div>' +
      '<div class="cr-end-actions">' +
      (this.options.onRestart ? '<button type="button" class="cr-primary" data-end="restart">Play Again</button>' : '') +
      (this.options.onExit ? '<button type="button" class="cr-secondary" data-end="exit">Return to Menu</button>' : '') +
      (!this.options.onRestart && !this.options.onExit ? '<button type="button" class="cr-secondary" data-end="close">Close</button>' : '') +
      '</div></div>';
    this.show();
    end.hidden = false;
  }

  private template(): string {
    const gems = '<span class="cr-emeralds" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span>';
    const skills = ABILITY_KEYS.map(k => '<div class="cr-slot ' + (k === 'R' ? 'cr-ultimate' : '') + '" data-ref="slot-' + k + '">' +
      gems +
      '<button type="button" class="cr-upgrade" data-upgrade="' + k + '" aria-label="Upgrade ' + k + '" hidden>+</button>' +
      '<button type="button" class="cr-skill" data-action="' + k + '" aria-label="Ability ' + k + '"><span class="cr-skill-icon"></span><span class="cr-cooldown"></span><span class="cr-cooldown-text"></span><span class="cr-hotkey">' + k + '</span><span class="cr-skill-cost"></span></button>' +
      '<div class="cr-tooltip" role="tooltip"></div></div>').join('');
    return '<div class="cr-vignette"></div><div data-ref="play">' +
      '<header class="cr-topbar"><div class="cr-team cr-blue"><span>BLUE</span><b data-ref="blue-score">0</b></div>' +
      '<div class="cr-match-clock"><b data-ref="timer">00:00</b><small data-ref="mode">3v3 · Clash</small></div>' +
      '<div class="cr-team cr-red"><b data-ref="red-score">0</b><span>RED</span></div>' +
      '<button type="button" class="cr-score-toggle" data-action="scoreboard" title="Scoreboard (Tab)">TAB</button></header>' +
      '<section class="cr-objectives" aria-label="Convoy objectives"><div class="cr-objective-head"><span>◆ CONVOY INTEGRITY</span><span data-ref="convoy-timer"></span></div>' +
      ['blue', 'red'].map(t => '<div class="cr-convoy-row ' + t + '" data-convoy="' + t + '"><span class="cr-convoy-label">' + (t === 'blue' ? 'BLUE' : 'RED') + '</span><div class="cr-convoy-track"><div class="cr-convoy-fill"></div></div><span class="cr-convoy-value">—</span></div>').join('') +
      '<div class="cr-objective-foot"><span data-ref="escorted">Escorted 0</span><span data-ref="monster-timer"></span></div></section>' +
      '<div class="cr-banner" data-ref="banner" role="status" aria-live="polite" hidden><div class="cr-banner-icon" data-ref="banner-icon"></div><div><div class="cr-banner-title" data-ref="banner-title"></div><div class="cr-banner-subtitle" data-ref="banner-subtitle"></div></div></div>' +
      '<div class="cr-death" data-ref="death" hidden></div>' +
      '<div class="cr-scoreboard" data-ref="scoreboard" hidden></div>' +
      '<section class="cr-bottom"><div class="cr-recall-channel" data-ref="recall-channel" hidden><span>RECALLING</span><div><i data-ref="recall-progress"></i></div></div>' +
      '<div class="cr-bottom-main"><div class="cr-hud-portrait"><div data-ref="portrait"></div><span class="cr-level" data-ref="level" title="Champion level">1</span></div>' +
      '<div class="cr-bottom-center"><div class="cr-skills">' +
      '<div class="cr-utility"><button type="button" class="cr-skill cr-small" data-ref="passive" data-action="passive" aria-label="Passive"><span data-ref="passive-icon">✧</span><span class="cr-hotkey">P</span></button><small>PASSIVE</small></div>' +
      skills +
      '<div class="cr-utility-pair"><div class="cr-utility"><button type="button" class="cr-skill cr-small" data-ref="attack" data-action="attack" aria-label="Basic attack" title="Basic attack · Right-click enemy / A attack-move"><span class="cr-skill-icon">' + actionIconMarkup('attack') + '</span><span class="cr-cooldown" data-ref="attack-sweep"></span><span class="cr-hotkey">A</span></button><small>ATTACK</small></div>' +
      '<div class="cr-utility"><button type="button" class="cr-skill cr-small" data-ref="recall" data-action="recall" aria-label="Recall" title="Recall to base (B)"><span class="cr-skill-icon">' + actionIconMarkup('recall') + '</span><span class="cr-cooldown" data-ref="recall-sweep"></span><span class="cr-cooldown-text" data-ref="recall-timer"></span><span class="cr-hotkey">B</span></button><small>RECALL</small></div></div>' +
      '</div><div class="cr-resources">' +
      '<div class="cr-bar cr-hp"><div class="cr-bar-fill" data-ref="hp-fill"></div><div class="cr-shield" data-ref="shield"></div><span data-ref="hp-text"></span></div>' +
      '<div class="cr-bar cr-mana"><div class="cr-bar-fill" data-ref="mana-fill"></div><span data-ref="mana-text"></span></div>' +
      '<div class="cr-bar cr-xp" title="Experience"><div class="cr-bar-fill" data-ref="xp-fill"></div><span data-ref="xp-text"></span></div>' +
      '<div class="cr-itembar" data-ref="itembar" aria-label="Items and potions">' +
      Array.from({ length: INVENTORY_SIZE }, (_, i) => '<button type="button" class="cr-item-slot" data-item-slot="' + i + '" aria-label="Item slot ' + (i + 1) + '"><span class="cr-item-icon"></span><b class="cr-item-count"></b><kbd>' + (i + 1) + '</kbd></button>').join('') +
      '<span class="cr-item-sep" aria-hidden="true"></span>' +
      '<button type="button" class="cr-item-slot cr-potion-slot cr-potion-hp" data-potion-slot="0" aria-label="Health Potion (7)"><span class="cr-item-icon">' + actionIconMarkup('health_potion') + '</span><b class="cr-item-count"></b><kbd>7</kbd></button>' +
      '<button type="button" class="cr-item-slot cr-potion-slot cr-potion-mp" data-potion-slot="1" aria-label="Mana Potion (8)"><span class="cr-item-icon">' + actionIconMarkup('mana_potion') + '</span><b class="cr-item-count"></b><kbd>8</kbd></button>' +
      '</div>' +
      '<div class="cr-ramp" data-ref="ramp" hidden title="Ramp-Up Attack Speed stacks"><span class="cr-ramp-icon">⚡</span><b data-ref="ramp-count">x0</b><small>RAMP</small><i><em data-ref="ramp-fill"></em></i></div>' +
      '</div></div></div></section>' +
      '<div class="cr-stealth" data-ref="stealth" hidden><span>◉</span> STEALTHED <small>hidden in bush</small></div>' +
      '<section class="cr-player-stats"><div class="cr-gold"><span class="cr-coin">◆</span><b data-ref="gold">0</b><small>GOLD</small>' +
      '<button type="button" class="cr-shop-button" data-ref="shop-button" data-action="shop" title="Item Shop (P)"><span class="cr-shop-button-icon">' + actionIconMarkup('shop') + '</span>SHOP <kbd>P</kbd></button></div>' +
      '<div class="cr-stat-line"><span>K / D / A</span><b data-ref="kda">0 / 0 / 0</b></div><div class="cr-stat-line"><span>CS</span><b data-ref="cs">0</b></div></section>' +
      '<div class="cr-minimap-wrap" data-ref="minimap"></div></div><div class="cr-end" data-ref="end" hidden></div>';
  }

  private renderChampion(): void {
    const c = this.champion;
    this.element.style.setProperty('--accent', cssColor(c.color));
    this.ref('portrait').innerHTML = portraitMarkup(c);
    this.ref('portrait').title = c.name + ' — ' + c.title;
    this.html(this.ref('passive-icon'), (isImageIcon(c.passive.icon) ? iconMarkup(c.passive.icon) : null) ?? abilityIconMarkup(c.id, 'P', c.name) ?? iconMarkup(c.passive.icon, '✧'));
    this.element.dataset.championId = iconChampionKey(c.id, c.name);
    this.ref('passive').title = c.passive.name + ': ' + c.passive.description;
    for (const s of this.slots) {
      this.html(s.icon, (isImageIcon(c.abilities[s.key].icon) ? iconMarkup(c.abilities[s.key].icon) : null) ?? abilityIconMarkup(c.id, s.key, c.name) ?? iconMarkup(c.abilities[s.key].icon));
      s.tooltipSignature = '';
    }
  }

  private updateConvoys(map: MinimapState, state: HudState): void {
    for (let i = 0; i < this.convoyRows.length; i++) {
      const row = this.convoyRows[i];
      const team = i === 0 ? 'blue' : 'red';
      let hp = 0, max = 0, count = 0;
      const lists = [map.convoys, map.trucks];
      // Index loops keep the per-frame update simple; the two-element list is short-lived.
      for (let j = 0; j < 2; j++) {
        const list = lists[j];
        if (!list) continue;
        for (let n = 0; n < list.length; n++) {
          const t = list[n];
          if (t.team === team && t.alive !== false && (t.hp ?? 1) > 0) {
            hp += t.hp ?? 0; max += t.maxHp ?? 0; count++;
          }
        }
      }
      const fill = row.children[1].firstElementChild as HTMLElement;
      const value = row.children[2] as HTMLElement;
      const pct = max > 0 ? Math.round(clamp01(hp / max) * 100) : 0;
      this.style(fill, 'width', (max > 0 ? clamp01(hp / max) * 100 : 0).toFixed(1) + '%');
      this.setText(value, count ? count + ' · ' + pct + '%' : '0');
    }
    this.text('convoy-timer', 'Stationed');
    this.text('monster-timer', state.nextMonsterIn !== undefined ? 'Forest wave ' + formatTime(state.nextMonsterIn) : 'Forest siege');
    this.text('escorted', 'Escorted ' + (state.convoysEscorted ?? state.player?.convoysEscorted ?? 0));
  }

  private renderScoreboard(): void {
    const rows = this.state.scoreboard ?? this.state.champions ?? [];
    const own = this.state.playerTeam ?? this.state.player?.team ?? 'blue';
    let html = '<div class="cr-scoreboard-head"><b>SCOREBOARD</b><button type="button" data-action="scoreboard" aria-label="Close scoreboard">×</button></div>' +
      '<div class="cr-score-scroll"><table><thead><tr><th>Champion</th><th>Lvl</th><th>K / D / A</th><th>CS</th><th>Gold</th><th>Convoys</th><th>Monsters</th></tr></thead><tbody>';
    for (const team of ['blue', 'red']) {
      for (const c of rows) {
        if ((c.team ?? own) !== team) continue;
        html += '<tr class="' + (team === own ? 'ally' : 'enemy') + (c.isPlayer ? ' self' : '') + (c.alive === false ? ' dead' : '') + '"><td>' +
          escapeHtml(c.name ?? c.championId ?? 'Champion') + (c.isPlayer ? ' <small>(You)</small>' : '') + '</td><td>' + (c.level ?? 1) + '</td><td>' +
          (c.kills ?? 0) + ' / ' + (c.deaths ?? 0) + ' / ' + (c.assists ?? 0) + '</td><td>' + (c.cs ?? 0) + '</td><td>' + Math.floor(c.gold ?? 0) +
          '</td><td>' + (c.convoysEscorted ?? 0) + '</td><td>' + (c.monstersSlain ?? 0) + '</td></tr>';
      }
    }
    if (!rows.length) html += '<tr><td colspan="7">No champion data available.</td></tr>';
    html += '</tbody></table></div>';
    if (html !== this.scoreboardSignature) {
      this.scoreboardSignature = html;
      this.ref('scoreboard').innerHTML = html;
    }
  }

  private setScoreboard(open: boolean): void {
    this.scoreboardOpen = open;
    this.ref('scoreboard').hidden = !open;
    if (open) this.renderScoreboard();
  }

  private displayBanner(b: Banner): void {
    this.bannerActive = true;
    const el = this.ref('banner');
    const category = b.type.startsWith('convoy') ? 'convoy' :
      b.type.startsWith('monster') || b.type === 'boss' ? 'monster' :
      b.type === 'defeat' ? 'defeat' : b.type === 'victory' ? 'victory' : 'combat';
    el.className = 'cr-banner cr-banner-' + category;
    this.text('banner-icon', category === 'convoy' ? '▰' : category === 'monster' ? '♜' : category === 'victory' ? '♛' : '⚔');
    this.text('banner-title', b.title);
    this.text('banner-subtitle', b.subtitle);
    el.hidden = false;
    this.bannerTimers.push(window.setTimeout(() => el.classList.add('cr-banner-out'), 2600));
    this.bannerTimers.push(window.setTimeout(() => {
      this.bannerTimers.length = 0;
      el.hidden = true;
      this.bannerActive = false;
      const next = this.bannerQueue.shift();
      if (next) this.displayBanner(next);
    }, 3100));
  }

  private clearBanners(): void {
    for (const t of this.bannerTimers) window.clearTimeout(t);
    this.bannerTimers.length = 0;
    this.bannerQueue.length = 0;
    this.bannerActive = false;
    const el = this.refs.get('banner');
    if (el) el.hidden = true;
  }

  private onClick = (e: MouseEvent): void => {
    const potEl = (e.target as HTMLElement).closest<HTMLElement>('[data-potion-slot]');
    if (potEl && this.element.contains(potEl)) { const i = Number(potEl.dataset.potionSlot); if (!this.ended) { this.pressPotionSlot(i); this.options.onUsePotionSlot?.(i); } return; }
    const slotEl = (e.target as HTMLElement).closest<HTMLElement>('[data-item-slot]');
    if (slotEl && this.element.contains(slotEl)) { this.useItemSlot(Number(slotEl.dataset.itemSlot)); return; }
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
    if (!b || !this.element.contains(b)) return;
    b.blur();
    if (b.dataset.end) {
      if (b.dataset.end === 'restart') this.options.onRestart?.();
      else if (b.dataset.end === 'exit') this.options.onExit?.();
      else this.ref('end').hidden = true;
      return;
    }
    if (this.ended) return;
    const upgrade = b.dataset.upgrade as AbilityKey | undefined;
    if (upgrade) { this.options.onUpgradeAbility?.(upgrade); return; }
    const action = b.dataset.action;
    if (action === 'scoreboard') { this.setScoreboard(!this.scoreboardOpen); return; }
    if (action === 'shop') { this.toggleShop(); return; }
    if (action === 'Q' || action === 'W' || action === 'E' || action === 'R') {
      this.press(action);
      const slot = this.slots.find(s => s.key === action);
      if (slot && !slot.root.classList.contains('is-disabled')) this.options.onAbility?.(action);
    } else if (action === 'recall') {
      this.press('recall'); this.options.onRecall?.();
    } else if (action === 'attack') {
      this.press('attack'); this.options.onAttack?.();
    }
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    if (this.element.hidden || this.ended) return;
    const t = e.target as HTMLElement | null;
    if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
    if (e.key === 'Escape' && this.shop?.isOpen) { this.closeShop(); return; }
    if ((e.key === 'p' || e.key === 'P') && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      this.toggleShop();
      return;
    }
    if (/^[1-6]$/.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey) this.pressItemSlot(Number(e.key) - 1);
    if (e.key === 'Tab') {
      e.preventDefault();
      this.setScoreboard(true);
      return;
    }
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    const key = e.key.toUpperCase();
    // Visual feedback only: the game input controller owns actual ability casting.
    if (key === 'Q' || key === 'W' || key === 'E' || key === 'R') this.press(key);
    else if (key === 'B') this.press('recall');
    else if (key === 'A') this.press('attack');
  };
  private onKeyUp = (e: KeyboardEvent): void => {
    if (e.key === 'Tab') this.setScoreboard(false);
  };
  private onBlur = (): void => { this.setScoreboard(false); };
  private stopContext = (e: Event): void => {
    if ((e.target as HTMLElement).closest('.cr-bottom,.cr-minimap-wrap,.cr-topbar,.cr-player-stats,.cr-scoreboard,.cr-shop')) {
      e.preventDefault(); e.stopPropagation();
    }
  };

  private ref(name: string): HTMLElement {
    const el = this.refs.get(name);
    if (!el) throw new Error('Missing HUD element: ' + name);
    return el;
  }
  private changed(el: HTMLElement, key: string, value: string): boolean {
    let m = this.cache.get(el);
    if (!m) { m = new Map(); this.cache.set(el, m); }
    if (m.get(key) === value) return false;
    m.set(key, value);
    return true;
  }
  private setText(el: HTMLElement, value: string): void {
    if (this.changed(el, 'text', value)) el.textContent = value;
  }
  private text(name: string, value: string): void { this.setText(this.ref(name), value); }
  private html(el: HTMLElement, value: string): void {
    if (this.changed(el, 'html', value)) el.innerHTML = value;
  }
  private style(el: HTMLElement, key: 'width' | 'left', value: string): void {
    if (this.changed(el, key, value)) el.style[key] = value;
  }
  private prop(el: HTMLElement, key: string, value: string): void {
    if (this.changed(el, key, value)) el.style.setProperty(key, value);
  }
  private toggle(el: HTMLElement, key: string, value: boolean): void {
    if (el.classList.contains(key) !== value) el.classList.toggle(key, value);
  }
  private hidden(name: string, value: boolean): void {
    const el = this.ref(name);
    if (el.hidden !== value) el.hidden = value;
  }
  private bar(name: string, value: number, max: number): void {
    this.style(this.ref(name + '-fill'), 'width', (clamp01(value / Math.max(1, max)) * 100).toFixed(1) + '%');
    this.text(name + '-text', name === 'xp' ? 'XP ' + Math.floor(value) + ' / ' + Math.ceil(max) :
      Math.ceil(Math.max(0, value)) + ' / ' + Math.ceil(max));
  }
}
