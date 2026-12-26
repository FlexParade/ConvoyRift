/**
 * CONVOY RIFT — Console / gamepad controller support (standard mapping:
 * Xbox / PlayStation / Switch Pro) via navigator.getGamepads().
 *
 *  Left stick            360° movement
 *  Right stick           aim direction
 *  A / Cross (0), RT (7) Auto-Attack (hold = repeat)
 *  LB (4) Q · RB (5) W · LT (6) E · Y / Triangle (3) R
 *  X / Square (2)        Recall
 *  View/Back (8), Start (9) toggle Shop
 *  B / Circle (1)        close Shop, otherwise Stop
 *  D-Pad 12..15          consumable slots 1..4 (shop closed) / navigate shop (shop open)
 *  A buys the highlighted shop item while the shop is open.
 */

export type PadAbility = 'Q' | 'W' | 'E' | 'R';

export interface GamepadCallbacks {
  onAutoAttack?: () => void;
  onCast?: (slot: PadAbility) => void;
  onRecall?: () => void;
  onStop?: () => void;
  onToggleShop?: () => void;
  onCloseShop?: () => void;
  isShopOpen?: () => boolean;
  onUseSlot?: (slotIndex: number) => void;
  onShopNavigate?: (dx: number, dy: number) => void;
  onShopBuy?: () => void;
  onConnectionChange?: (connected: boolean, name: string) => void;
  /** True while a match is running and accepting input. */
  isActive?: () => boolean;
}

export interface Stick2 { x: number; y: number; magnitude: number; active: boolean }

const BUTTON_COUNT = 17;

export class GamepadControls {
  connected = false;
  name = '';
  index = -1;
  /** Screen space: x right+, y up+. */
  readonly move: Stick2 = { x: 0, y: 0, magnitude: 0, active: false };
  readonly aim: Stick2 = { x: 0, y: 0, magnitude: 0, active: false };

  private readonly cb: GamepadCallbacks;
  private readonly deadzone: number;
  private prev: boolean[] = new Array(BUTTON_COUNT).fill(false);
  private attackRepeat = 0;
  private navRepeat = 0;
  private simulated: Gamepad | null = null;
  private sawAnyInput = false;
  private readonly listeners: Array<() => void> = [];

  constructor(callbacks: GamepadCallbacks = {}, deadzone = 0.18) {
    this.cb = callbacks;
    this.deadzone = deadzone;
    const onConn = (e: GamepadEvent) => {
      this.connected = true;
      this.index = e.gamepad.index;
      this.name = cleanName(e.gamepad.id);
      this.sawAnyInput = true;
      this.cb.onConnectionChange?.(true, this.name);
    };
    const onDisc = (e: GamepadEvent) => {
      if (e.gamepad.index !== this.index && this.index !== -1) return;
      this.connected = false;
      this.index = -1;
      this.resetSticks();
      this.cb.onConnectionChange?.(false, cleanName(e.gamepad.id));
    };
    window.addEventListener('gamepadconnected', onConn as EventListener);
    window.addEventListener('gamepaddisconnected', onDisc as EventListener);
    this.listeners.push(() => window.removeEventListener('gamepadconnected', onConn as EventListener));
    this.listeners.push(() => window.removeEventListener('gamepaddisconnected', onDisc as EventListener));
  }

  /** Test hook: feed a fake standard-mapping pad (null clears). */
  setSimulatedGamepad(pad: { axes?: number[]; buttons?: Array<boolean | number> ; id?: string } | null): void {
    if (!pad) { this.simulated = null; return; }
    const buttons = new Array(BUTTON_COUNT).fill(0).map((_, i) => {
      const b = pad.buttons?.[i];
      const pressed = typeof b === 'number' ? b > 0.5 : !!b;
      return { pressed, touched: pressed, value: typeof b === 'number' ? b : pressed ? 1 : 0 };
    });
    const axes = [0, 1, 2, 3].map((i) => pad.axes?.[i] ?? 0);
    this.simulated = { id: pad.id ?? 'Simulated Standard Controller', index: 0, connected: true, mapping: 'standard', axes, buttons, timestamp: performance.now(), hapticActuators: [], vibrationActuator: null } as unknown as Gamepad;
    if (!this.connected) {
      this.connected = true;
      this.name = cleanName(this.simulated.id);
      this.cb.onConnectionChange?.(true, this.name);
    }
  }

  private readPad(): Gamepad | null {
    if (this.simulated) return this.simulated;
    if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') return null;
    let pads: (Gamepad | null)[] = [];
    try { pads = Array.from(navigator.getGamepads() ?? []); } catch { return null; }
    for (const p of pads) {
      if (p && p.connected) return p;
    }
    return null;
  }

  private resetSticks(): void {
    this.move.x = this.move.y = this.move.magnitude = 0; this.move.active = false;
    this.aim.x = this.aim.y = this.aim.magnitude = 0; this.aim.active = false;
  }

  private stick(ax: number, ay: number, out: Stick2): void {
    const len = Math.hypot(ax, ay);
    if (len < this.deadzone) { out.x = out.y = out.magnitude = 0; out.active = false; return; }
    const mag = Math.min(1, (len - this.deadzone) / (1 - this.deadzone));
    out.x = (ax / len) * mag;
    out.y = (-ay / len) * mag; // gamepad Y axis is down-positive
    out.magnitude = mag;
    out.active = true;
  }

  /** Poll once per animation frame. */
  update(dt: number): void {
    const pad = this.readPad();
    if (!pad) {
      if (this.connected && !this.simulated) {
        // Some browsers only expose pads after a button press; if it vanished, mark disconnected.
        this.connected = false;
        this.resetSticks();
      }
      this.prev.fill(false);
      if (!this.connected) this.resetSticks();
      return;
    }
    if (!this.connected) {
      this.connected = true;
      this.index = pad.index;
      this.name = cleanName(pad.id);
      this.cb.onConnectionChange?.(true, this.name);
    }

    const ax = pad.axes;
    this.stick(ax[0] ?? 0, ax[1] ?? 0, this.move);
    this.stick(ax[2] ?? 0, ax[3] ?? 0, this.aim);

    const down = (i: number): boolean => {
      const b = pad.buttons[i];
      if (!b) return false;
      return b.pressed || b.value > 0.5;
    };
    const cur: boolean[] = [];
    for (let i = 0; i < BUTTON_COUNT; i++) cur[i] = down(i);
    // D-pads reported as axes on some non-standard pads are ignored; standard mapping uses buttons.
    const edge = (i: number) => cur[i] && !this.prev[i];

    const active = this.cb.isActive ? this.cb.isActive() : true;
    if (active) {
      const shopOpen = this.cb.isShopOpen?.() ?? false;

      // Shop toggle
      if (edge(8) || edge(9)) this.cb.onToggleShop?.();
      // B: close shop or stop
      if (edge(1)) {
        if (shopOpen) this.cb.onCloseShop?.();
        else this.cb.onStop?.();
      }

      if (shopOpen) {
        // A buys highlighted item
        if (edge(0)) this.cb.onShopBuy?.();
        let dx = 0, dy = 0;
        if (edge(15)) dx += 1;
        if (edge(14)) dx -= 1;
        if (edge(13)) dy += 1;
        if (edge(12)) dy -= 1;
        const anyNav = cur[12] || cur[13] || cur[14] || cur[15];
        if (dx || dy) { this.cb.onShopNavigate?.(dx, dy); this.navRepeat = 0.38; }
        else if (anyNav) {
          this.navRepeat -= dt;
          if (this.navRepeat <= 0) {
            this.cb.onShopNavigate?.((cur[15] ? 1 : 0) - (cur[14] ? 1 : 0), (cur[13] ? 1 : 0) - (cur[12] ? 1 : 0));
            this.navRepeat = 0.16;
          }
        }
      } else {
        // Auto-attack: edge + hold repeat
        const attackHeld = cur[0] || cur[7];
        if (attackHeld) {
          if (edge(0) || edge(7)) { this.cb.onAutoAttack?.(); this.attackRepeat = 0.35; }
          else {
            this.attackRepeat -= dt;
            if (this.attackRepeat <= 0) { this.cb.onAutoAttack?.(); this.attackRepeat = 0.3; }
          }
        }
        if (edge(4)) this.cb.onCast?.('Q');
        if (edge(5)) this.cb.onCast?.('W');
        if (edge(6)) this.cb.onCast?.('E');
        if (edge(3)) this.cb.onCast?.('R');
        if (edge(2)) this.cb.onRecall?.();
        if (edge(12)) this.cb.onUseSlot?.(0);
        if (edge(13)) this.cb.onUseSlot?.(1);
        if (edge(14)) this.cb.onUseSlot?.(2);
        if (edge(15)) this.cb.onUseSlot?.(3);
      }
    }

    if (cur.some(Boolean) || this.move.active || this.aim.active) this.sawAnyInput = true;
    for (let i = 0; i < BUTTON_COUNT; i++) this.prev[i] = cur[i];
  }

  get hasInput(): boolean { return this.sawAnyInput; }

  dispose(): void {
    for (const off of this.listeners) off();
    this.listeners.length = 0;
  }
}

function cleanName(id: string): string {
  return (id || 'Controller').replace(/\s*\(.*?(vendor|product).*?\)\s*/gi, ' ').replace(/\s+/g, ' ').trim() || 'Controller';
}
