/**
 * CONVOY RIFT — Mobile touch controls (bottom ability bar).
 *
 * Movement on touch is tap-to-move / drag-to-move directly on the battlefield (handled in main.ts);
 * there is no virtual joystick. This module renders a compact, touch-friendly ability bar along the
 * BOTTOM of the screen: Shop · Healing/Mana potions · Q W E R (+ level-up badges) · Auto-Attack · Recall,
 * plus a compact TOUCH toggle so the mobile layout can be previewed on desktop.
 */

import { abilityIconMarkup, actionIconMarkup, iconChampionId } from './AbilityIcons';

export type TouchAbility = 'Q' | 'W' | 'E' | 'R';
export type PotionKind = 'health' | 'mana';

export interface TouchAbilityView {
  cooldown: number;
  maxCooldown: number;
  manaCost: number;
  rank: number;
  locked: boolean;
  canUpgrade: boolean;
}

export interface TouchControlsView {
  abilities: Record<TouchAbility, TouchAbilityView>;
  mana: number;
  alive: boolean;
  healthPotions: number;
  manaPotions: number;
  skillPoints: number;
  shopOpen: boolean;
}

export interface TouchControlsCallbacks {
  onAutoAttack?: () => void;
  onCast?: (slot: TouchAbility) => void;
  onUpgrade?: (slot: TouchAbility) => void;
  onShop?: () => void;
  onPotion?: (kind: PotionKind) => void;
  onRecall?: () => void;
  onToggle?: (enabled: boolean) => void;
}

export interface TouchControlsOptions {
  callbacks?: TouchControlsCallbacks;
}

const ABILITIES: TouchAbility[] = ['Q', 'W', 'E', 'R'];
const STORE_KEY = 'convoyrift.touchControls';

export function detectTouchDevice(): boolean {
  if (typeof window === 'undefined') return false;
  let coarse = false;
  try { coarse = window.matchMedia('(pointer: coarse)').matches; } catch { coarse = false; }
  return coarse || 'ontouchstart' in window || (navigator.maxTouchPoints ?? 0) > 0;
}

export class TouchControls {
  readonly element: HTMLElement;
  readonly toggleButton: HTMLButtonElement;
  readonly isTouchDevice: boolean;
  enabled = false;

  private readonly classTarget: HTMLElement = document.body;
  private readonly cb: TouchControlsCallbacks;
  private readonly abilityButtons = new Map<TouchAbility, { root: HTMLButtonElement; cd: HTMLElement; plus: HTMLButtonElement; emeralds: HTMLElement[] }>();
  private potionButtons!: Record<PotionKind, HTMLButtonElement>;
  private shopButton!: HTMLButtonElement;
  private matchActive = false;
  private artChampion: string | null = null;
  private artProbeAt = 0;
  private hudEl: HTMLElement | null = null;
  private championOverride: string | null = null;

  /** Optional explicit champion for the ability artwork (otherwise read from the HUD's data-champion-id). */
  setChampion(championId: string | null): void {
    this.championOverride = championId;
    this.artChampion = null;
    this.artProbeAt = 0;
    this.syncAbilityArt(true);
  }

  /**
   * Keeps the Q/W/E/R touch buttons showing the local player's illustrated ability art.
   * The HUD stamps data-champion-id whenever the player's champion changes or a match (re)starts.
   */
  private syncAbilityArt(force = false): void {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (!force && now - this.artProbeAt < 250) return;
    this.artProbeAt = now;
    let id = this.championOverride;
    if (!id) {
      if (!this.hudEl || !this.hudEl.isConnected) this.hudEl = document.querySelector<HTMLElement>('.cr-hud[data-champion-id]');
      id = this.hudEl?.dataset.championId ?? null;
    }
    if (!id) {
      // Fallback: the HUD portrait tooltip reads "Name — Title".
      const title = document.querySelector<HTMLElement>('.cr-hud [data-ref="portrait"]')?.title ?? '';
      id = title.split('—')[0].trim() || null;
    }
    const key = iconChampionId(id);
    if (!key || key === this.artChampion) return;
    this.artChampion = key;
    for (const k of ABILITIES) {
      const host = this.abilityButtons.get(k)!.root.querySelector<HTMLElement>('[data-touch-art]');
      const markup = abilityIconMarkup(key, k);
      if (host && markup) host.innerHTML = markup;
    }
  }
  private lastViewSig = '';
  private readonly listeners: Array<() => void> = [];

  constructor(parent: HTMLElement, options: TouchControlsOptions = {}) {
    this.cb = options.callbacks ?? {};
    this.isTouchDevice = detectTouchDevice();

    this.element = document.createElement('div');
    this.element.className = 'cr-touch';
    this.element.setAttribute('aria-label', 'Touch ability bar');
    this.element.hidden = true;
    this.element.innerHTML = this.markup();
    parent.appendChild(this.element);

    this.toggleButton = document.createElement('button');
    this.toggleButton.type = 'button';
    this.toggleButton.className = 'cr-touch-toggle';
    this.toggleButton.setAttribute('aria-label', 'Toggle touch controls');
    this.toggleButton.title = 'Toggle touch controls (mobile layout preview)';
    this.toggleButton.innerHTML = '<span aria-hidden="true">📱</span><b>TOUCH</b>';
    this.toggleButton.hidden = true;
    parent.appendChild(this.toggleButton);

    for (const k of ABILITIES) {
      const root = this.q<HTMLButtonElement>('[data-touch-ability="' + k + '"]');
      this.abilityButtons.set(k, {
        root,
        cd: root.querySelector('.cr-tb-cd') as HTMLElement,
        plus: root.parentElement!.querySelector('.cr-tb-plus') as HTMLButtonElement,
        emeralds: Array.from(root.parentElement!.querySelectorAll<HTMLElement>('.cr-tb-emeralds i')),
      });
    }
    this.potionButtons = {
      health: this.q<HTMLButtonElement>('[data-touch-potion="health"]'),
      mana: this.q<HTMLButtonElement>('[data-touch-potion="mana"]'),
    };
    this.shopButton = this.q<HTMLButtonElement>('[data-touch-shop]');

    this.bindButtons();

    let stored: string | null = null;
    try { stored = localStorage.getItem(STORE_KEY); } catch { stored = null; }
    const initial = stored === 'on' ? true : stored === 'off' ? false : this.isTouchDevice;
    this.setEnabled(initial, false);
  }

  private markup(): string {
    const ability = (k: TouchAbility, pad: string) =>
      '<div class="cr-tb-wrap cr-tb-' + k.toLowerCase() + '">' +
      '<span class="cr-tb-emeralds" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span>' +
      '<button type="button" class="cr-tb cr-tb-ability" data-touch-ability="' + k + '" aria-label="Ability ' + k + '">' +
      '<span class="cr-tb-art" data-touch-art="' + k + '"></span><span class="cr-tb-sweep"></span><span class="cr-tb-cd"></span>' +
      '<span class="cr-tb-key">' + k + '</span>' +
      '<span class="cr-pad-badge" data-pad="' + k + '">' + pad + '</span></button>' +
      '<button type="button" class="cr-tb-plus" data-touch-upgrade="' + k + '" aria-label="Upgrade ' + k + '" hidden>+</button></div>';
    return '<div class="cr-touch-bar" role="toolbar" aria-label="Abilities and items">' +
      '<button type="button" class="cr-tb cr-tb-util cr-tb-shop" data-touch-shop aria-label="Item shop"><span class="cr-tb-art">' + actionIconMarkup('shop') + '</span><small>SHOP</small><span class="cr-pad-badge" data-pad="shop">START</span></button>' +
      '<span class="cr-tb-items" aria-label="Item slots">' + Array.from({ length: 6 }, (_, i) => '<span class="cr-tb-item" data-touch-item="' + i + '"></span>').join('') + '</span>' +
      '<button type="button" class="cr-tb cr-tb-potion cr-tb-hp-pot" data-touch-potion="health" aria-label="Use healing potion"><span class="cr-tb-art">' + actionIconMarkup('health_potion') + '</span><b class="cr-tb-count">0</b></button>' +
      '<button type="button" class="cr-tb cr-tb-potion cr-tb-mp-pot" data-touch-potion="mana" aria-label="Use mana potion"><span class="cr-tb-art">' + actionIconMarkup('mana_potion') + '</span><b class="cr-tb-count">0</b></button>' +
      '<span class="cr-tb-sep" aria-hidden="true"></span>' +
      ability('Q', 'LB') + ability('W', 'RB') + ability('E', 'LT') + ability('R', 'Y') +
      '<span class="cr-tb-sep" aria-hidden="true"></span>' +
      '<button type="button" class="cr-tb cr-tb-attack" data-touch-attack aria-label="Auto attack"><span class="cr-tb-art">' + actionIconMarkup('attack') + '</span><small>ATTACK</small><span class="cr-pad-badge" data-pad="attack">A</span></button>' +
      '<button type="button" class="cr-tb cr-tb-util cr-tb-recall" data-touch-recall aria-label="Recall to base"><span class="cr-tb-art">' + actionIconMarkup('recall') + '</span><small>BASE</small><span class="cr-pad-badge" data-pad="recall">X</span></button>' +
      '</div>';
  }

  private q<T extends HTMLElement = HTMLElement>(sel: string): T {
    const el = this.element.querySelector<T>(sel);
    if (!el) throw new Error('TouchControls missing ' + sel);
    return el;
  }

  private on(el: HTMLElement | Window, type: string, fn: (e: any) => void, opts?: AddEventListenerOptions): void {
    el.addEventListener(type, fn as EventListener, opts);
    this.listeners.push(() => el.removeEventListener(type, fn as EventListener, opts));
  }

  setEnabled(enabled: boolean, persist = true): void {
    this.enabled = enabled;
    if (persist) { try { localStorage.setItem(STORE_KEY, enabled ? 'on' : 'off'); } catch { /* ignore */ } }
    this.classTarget.classList.toggle('cr-touch-active', enabled);
    this.toggleButton.classList.toggle('is-on', enabled);
    this.toggleButton.setAttribute('aria-pressed', String(enabled));
    this.syncVisibility();
  }

  toggle(): void {
    this.setEnabled(!this.enabled);
    this.cb.onToggle?.(this.enabled);
  }

  setMatchActive(active: boolean): void {
    this.matchActive = active;
    this.toggleButton.hidden = !active;
    this.syncVisibility();
  }

  private syncVisibility(): void {
    this.element.hidden = !(this.enabled && this.matchActive);
    if (!this.element.hidden) this.syncAbilityArt(true);
  }

  private bindButtons(): void {
    const press = (el: HTMLElement, fn: () => void) => {
      this.on(el, 'pointerdown', (e: PointerEvent) => {
        e.preventDefault();
        e.stopPropagation();
        el.classList.add('is-pressed');
        fn();
      }, { passive: false });
      const up = () => el.classList.remove('is-pressed');
      this.on(el, 'pointerup', up);
      this.on(el, 'pointercancel', up);
      this.on(el, 'pointerleave', up);
      this.on(el, 'click', (e: MouseEvent) => { if (e.detail === 0) fn(); });
    };
    press(this.q('[data-touch-attack]'), () => this.cb.onAutoAttack?.());
    press(this.shopButton, () => this.cb.onShop?.());
    press(this.q('[data-touch-recall]'), () => this.cb.onRecall?.());
    press(this.potionButtons.health, () => this.cb.onPotion?.('health'));
    press(this.potionButtons.mana, () => this.cb.onPotion?.('mana'));
    for (const k of ABILITIES) {
      const b = this.abilityButtons.get(k)!;
      press(b.root, () => this.cb.onCast?.(k));
      press(b.plus, () => this.cb.onUpgrade?.(k));
    }
    this.on(this.toggleButton, 'click', (e: MouseEvent) => { e.stopPropagation(); this.toggle(); });
    this.on(this.toggleButton, 'pointerdown', (e: PointerEvent) => e.stopPropagation());
    const opts = { passive: false } as AddEventListenerOptions;
    this.on(this.element, 'touchstart', (e: TouchEvent) => { e.preventDefault(); }, opts);
    this.on(this.element, 'touchmove', (e: TouchEvent) => { e.preventDefault(); }, opts);
  }

  update(view: TouchControlsView): void {
    this.syncAbilityArt();
    if (this.element.hidden) return;
    const sig = JSON.stringify(view);
    if (sig === this.lastViewSig) return;
    this.lastViewSig = sig;
    for (const k of ABILITIES) {
      const b = this.abilityButtons.get(k)!;
      const a = view.abilities[k];
      const cooling = a.cooldown > 0;
      const noMana = view.mana < a.manaCost;
      b.root.classList.toggle('is-cooling', cooling);
      b.root.classList.toggle('is-no-mana', noMana && !a.locked);
      b.root.classList.toggle('is-locked', a.locked);
      b.root.classList.toggle('is-dead', !view.alive);
      const frac = cooling ? Math.min(1, a.cooldown / Math.max(0.001, a.maxCooldown)) : 0;
      b.root.style.setProperty('--sweep', (frac * 360).toFixed(1) + 'deg');
      const txt = cooling ? (a.cooldown >= 10 ? String(Math.ceil(a.cooldown)) : a.cooldown.toFixed(1)) : a.locked ? '🔒' : '';
      if (b.cd.textContent !== txt) b.cd.textContent = txt;
      const showPlus = view.alive && a.canUpgrade;
      if (b.plus.hidden === showPlus) b.plus.hidden = !showPlus;
      const cap = k === 'R' ? 3 : 5;
      for (let i = 0; i < b.emeralds.length; i++) b.emeralds[i].classList.toggle('on', i < a.rank && i < cap);
    }
    this.setPotion(this.potionButtons.health, view.healthPotions);
    this.setPotion(this.potionButtons.mana, view.manaPotions);
    this.shopButton.classList.toggle('is-open', view.shopOpen);
  }

  private setPotion(btn: HTMLButtonElement, count: number): void {
    const c = btn.querySelector('.cr-tb-count');
    if (c && c.textContent !== String(count)) c.textContent = String(count);
    btn.classList.toggle('is-empty', count <= 0);
  }

  destroy(): void {
    for (const off of this.listeners) off();
    this.listeners.length = 0;
    this.element.remove();
    this.toggleButton.remove();
    this.classTarget.classList.remove('cr-touch-active');
  }
}
