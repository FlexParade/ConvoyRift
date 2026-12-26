export type SoundId =
  | 'auto_attack_hit'
  | 'weapon_swing'
  | 'spell_cast_q'
  | 'spell_cast_w'
  | 'spell_cast_e'
  | 'spell_cast_r'
  | 'turret_shot'
  | 'jungle_spawn_roar'
  | 'truck_explosion'
  | 'announcer_kill'
  | 'announcer_objective'
  | 'announcer_victory'
  | 'announcer_defeat'
  | 'battle_music_loop';

export type SpellSlot = 'Q' | 'W' | 'E' | 'R';
export interface PlayOptions {
  /** Multiplier applied to the sound's default volume. */
  volume?: number;
  /** Playback-rate multiplier; 1 is the original pitch. */
  pitch?: number;
}
export interface VolumeSettings {
  master?: number;
  sfx?: number;
  music?: number;
}

interface SoundDef {
  volume: number;
  cooldown: number;
  duration: number;
}

const SOUNDS: Record<SoundId, SoundDef> = {
  auto_attack_hit: { volume: 0.48, cooldown: 0.055, duration: 0.30 },
  weapon_swing: { volume: 0.36, cooldown: 0.055, duration: 0.34 },
  spell_cast_q: { volume: 0.48, cooldown: 0.08, duration: 0.65 },
  spell_cast_w: { volume: 0.43, cooldown: 0.08, duration: 0.95 },
  spell_cast_e: { volume: 0.45, cooldown: 0.08, duration: 0.58 },
  spell_cast_r: { volume: 0.62, cooldown: 0.15, duration: 1.65 },
  turret_shot: { volume: 0.48, cooldown: 0.10, duration: 0.72 },
  jungle_spawn_roar: { volume: 0.60, cooldown: 0.60, duration: 1.85 },
  truck_explosion: { volume: 0.72, cooldown: 0.18, duration: 2.50 },
  announcer_kill: { volume: 0.52, cooldown: 0.25, duration: 0.95 },
  announcer_objective: { volume: 0.58, cooldown: 0.60, duration: 1.90 },
  announcer_victory: { volume: 0.62, cooldown: 1.00, duration: 2.40 },
  announcer_defeat: { volume: 0.62, cooldown: 1.00, duration: 2.30 },
  battle_music_loop: { volume: 0.32, cooldown: 0, duration: 32 * 60 / 132 },
};

const SOUND_IDS = Object.keys(SOUNDS) as SoundId[];
const GESTURES = ['pointerdown', 'keydown', 'touchstart', 'pointerup', 'touchend'] as const;
const MAX_VOICES = 32;

interface Voice {
  id: SoundId;
  output: GainNode;
  active: Set<AudioScheduledSourceNode>;
  nodes: Set<AudioNode>;
  disposed: boolean;
  persistent: boolean;
}

const isBrowser = (): boolean =>
  typeof window !== 'undefined' && typeof document !== 'undefined';

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

const finite = (value: number | undefined, fallback: number): number =>
  typeof value === 'number' && Number.isFinite(value) ? value : fallback;

const hz = (note: number): number => 440 * Math.pow(2, (note - 69) / 12);

const isAnnouncer = (id: SoundId): boolean => id.startsWith('announcer_');

export class AudioManager {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private sfx: GainNode | null = null;
  private music: GainNode | null = null;
  private duck: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  // Relative to the Vite base so audio resolves both at the site root and under a subpath (e.g. GitHub Pages /ConvoyRift/).
  private baseUrl = new URL(import.meta.env.BASE_URL + 'assets/audio/', document.baseURI).href;
  private buffers = new Map<SoundId, AudioBuffer>();
  private raw = new Map<SoundId, { data: ArrayBuffer; format: 'ogg' | 'wav' }>();
  private loading: Promise<void> | null = null;
  private generation = 0;
  private decoder: BaseAudioContext | null = null;

  private voices = new Set<Voice>();
  private lastPlayed = new Map<SoundId, number>();
  private musicVoice: Voice | null = null;
  private musicIsSynth = false;
  private musicTimer: number | null = null;
  private musicEnabled = true;
  private muted = false;
  private volumes = { master: 0.85, sfx: 1, music: 0.8 };
  private duckUntil = 0;
  private listening = false;

  constructor() {
    if (isBrowser()) this.attachUnlockListeners();
  }

  private readonly onGesture = (): void => {
    void this.unlock();
  };

  private attachUnlockListeners(): void {
    if (!isBrowser() || this.listening) return;
    this.listening = true;
    for (const event of GESTURES) {
      window.addEventListener(event, this.onGesture, { capture: true, passive: true });
    }
  }

  private detachUnlockListeners(): void {
    if (!isBrowser() || !this.listening) return;
    this.listening = false;
    for (const event of GESTURES) {
      window.removeEventListener(event, this.onGesture, { capture: true });
    }
  }

  private ensureContext(): AudioContext | null {
    if (!isBrowser()) return null;
    if (this.ctx && this.ctx.state !== 'closed') return this.ctx;
    try {
      const legacy = window as Window & { webkitAudioContext?: typeof AudioContext };
      const Ctor = window.AudioContext || legacy.webkitAudioContext;
      if (!Ctor) return null;
      const ctx = new Ctor({ latencyHint: 'interactive' });
      const master = ctx.createGain();
      const sfx = ctx.createGain();
      const music = ctx.createGain();
      const duck = ctx.createGain();
      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -10;
      limiter.knee.value = 6;
      limiter.ratio.value = 20;
      limiter.attack.value = 0.002;
      limiter.release.value = 0.18;

      // Final soft ceiling catches fast transients that pass the compressor.
      const ceiling = ctx.createWaveShaper();
      const samples = new Float32Array(2048);
      for (let i = 0; i < samples.length; i++) {
        const x = (i / (samples.length - 1)) * 2 - 1;
        const a = Math.abs(x);
        const y = a <= 0.8 ? a : 0.8 + 0.18 * Math.tanh((a - 0.8) / 0.18);
        samples[i] = Math.sign(x) * y;
      }
      ceiling.curve = samples;

      sfx.connect(master);
      music.connect(duck);
      duck.connect(master);
      master.connect(limiter);
      limiter.connect(ceiling);
      ceiling.connect(ctx.destination);

      this.ctx = ctx;
      this.master = master;
      this.sfx = sfx;
      this.music = music;
      this.duck = duck;
      this.decoder = ctx;

      const noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const data = noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      this.noiseBuffer = noise;

      ctx.onstatechange = () => {
        if (this.ctx !== ctx) return;
        if (ctx.state === 'running') {
          this.detachUnlockListeners();
          this.startMusic();
        } else if (ctx.state !== 'closed') {
          this.attachUnlockListeners();
        }
      };
      this.applyVolumes(true);
      return ctx;
    } catch {
      return null;
    }
  }

  public async unlock(): Promise<boolean> {
    if (!isBrowser()) return false;
    const ctx = this.ensureContext();
    if (!ctx) return false;
    try {
      // Call resume synchronously so it remains inside the user-gesture stack.
      const resumed = ctx.state === 'running' ? Promise.resolve() : ctx.resume();
      void this.preload();
      if (ctx.state === 'running') this.afterUnlock(ctx);
      await resumed;
      if (ctx.state === 'running') {
        this.afterUnlock(ctx);
        return true;
      }
    } catch {
      // A later user gesture can retry unlocking.
    }
    this.attachUnlockListeners();
    return false;
  }

  private afterUnlock(ctx: AudioContext): void {
    if (ctx !== this.ctx) return;
    this.detachUnlockListeners();
    this.startMusic();
  }

  public preload(baseUrl?: string): Promise<void> {
    if (!isBrowser()) return Promise.resolve();
    if (baseUrl !== undefined) {
      const normalized = baseUrl.endsWith('/') ? baseUrl : baseUrl + '/';
      if (normalized !== this.baseUrl) {
        this.baseUrl = normalized;
        this.generation++;
        this.buffers.clear();
        this.raw.clear();
        this.loading = null;
      }
    }
    if (this.loading) {
      const generation = this.generation;
      if (this.ctx && this.raw.size > 0) {
        return this.loading.then(() => this.decodePending(generation));
      }
      return this.loading;
    }

    const generation = this.generation;
    const base = this.baseUrl;
    // Load combat sounds first and the larger music file last.
    const queue = [...SOUND_IDS];
    const worker = async (): Promise<void> => {
      while (queue.length > 0 && generation === this.generation) {
        const id = queue.shift();
        if (id) await this.loadSound(id, base, generation);
      }
    };
    const task = Promise.all([worker(), worker(), worker(), worker()]).then(() => undefined);
    this.loading = task;
    return task;
  }

  private getDecoder(): BaseAudioContext | null {
    if (this.ctx && this.ctx.state !== 'closed') return this.ctx;
    if (this.decoder) return this.decoder;
    try {
      if (typeof OfflineAudioContext !== 'undefined') {
        this.decoder = new OfflineAudioContext(1, 1, 44100);
      }
    } catch {
      // Decode later, after the live context is created.
    }
    return this.decoder;
  }

  private async fetchSound(id: SoundId, base: string, format: 'ogg' | 'wav'): Promise<ArrayBuffer> {
    const response = await fetch(base + id + '.' + format);
    if (!response.ok) throw new Error('Audio request failed');
    return response.arrayBuffer();
  }

  private supportsOgg(): boolean {
    try {
      return document.createElement('audio').canPlayType('audio/ogg; codecs="vorbis"') !== '';
    } catch {
      return true;
    }
  }

  private async loadSound(id: SoundId, base: string, generation: number): Promise<void> {
    const formats: Array<'ogg' | 'wav'> = this.supportsOgg() ? ['ogg', 'wav'] : ['wav', 'ogg'];
    for (const format of formats) {
      if (generation !== this.generation) return;
      try {
        const data = await this.fetchSound(id, base, format);
        if (generation !== this.generation) return;
        const decoder = this.getDecoder();
        if (!decoder) {
          this.raw.set(id, { data, format });
          return;
        }
        const buffer = await decoder.decodeAudioData(data);
        if (generation !== this.generation) return;
        this.storeBuffer(id, buffer);
        return;
      } catch {
        // Try the alternate format; procedural audio remains available if both fail.
      }
    }
  }

  private async decodePending(generation: number): Promise<void> {
    const ctx = this.ctx;
    if (!ctx || generation !== this.generation) return;
    const pending = [...this.raw.entries()];
    this.raw.clear();
    await Promise.all(pending.map(async ([id, item]) => {
      try {
        const buffer = await ctx.decodeAudioData(item.data);
        if (generation === this.generation) this.storeBuffer(id, buffer);
      } catch {
        if (generation !== this.generation) return;
        try {
          const alternate = item.format === 'ogg' ? 'wav' : 'ogg';
          const data = await this.fetchSound(id, this.baseUrl, alternate);
          const buffer = await ctx.decodeAudioData(data);
          if (generation === this.generation) this.storeBuffer(id, buffer);
        } catch {
          // Keep procedural fallback.
        }
      }
    }));
  }

  private storeBuffer(id: SoundId, buffer: AudioBuffer): void {
    this.buffers.set(id, buffer);
    if (id === 'battle_music_loop' && this.musicIsSynth && this.musicVoice) {
      this.stopMusic(0.35);
      this.startMusic(0.35);
    }
  }

  public play(id: SoundId, opts: PlayOptions = {}): void {
    if (!isBrowser() || this.muted || !Object.prototype.hasOwnProperty.call(SOUNDS, id)) return;
    try {
      if (id === 'battle_music_loop') {
        this.setMusicEnabled(true);
        return;
      }
      let ctx = this.ctx;
      if (!ctx) {
        if (typeof navigator !== 'undefined' && navigator.userActivation?.isActive) {
          void this.unlock();
          ctx = this.ctx;
        }
        if (!ctx) return;
      }
      if (ctx.state === 'closed') return;
      if (ctx.state !== 'running') {
        // Allow sounds triggered by the same gesture that is unlocking audio.
        const activeGesture = typeof navigator !== 'undefined' && navigator.userActivation?.isActive;
        if (!activeGesture) return;
        void this.unlock();
      }

      const def = SOUNDS[id];
      const nowMs = performance.now();
      const previous = this.lastPlayed.get(id);
      if (previous !== undefined && nowMs - previous < def.cooldown * 1000) return;

      const volume = def.volume * clamp(finite(opts.volume, 1), 0, 2);
      if (volume <= 0) return;
      this.lastPlayed.set(id, nowMs);

      const important = isAnnouncer(id) || id === 'truck_explosion' || id === 'spell_cast_r';
      if (this.voices.size >= MAX_VOICES) {
        let victim: Voice | undefined;
        for (const voice of this.voices) {
          if (!isAnnouncer(voice.id) && voice.id !== 'truck_explosion') {
            victim = voice;
            break;
          }
        }
        if (!victim && important) victim = this.voices.values().next().value;
        if (!victim) return;
        this.disposeVoice(victim);
      }

      const randomize = !isAnnouncer(id);
      const variation = randomize ? 1 + (Math.random() * 2 - 1) * 0.035 : 1;
      const pitch = clamp(finite(opts.pitch, 1), 0.25, 4) * variation;
      const voice = this.createVoice(ctx, id, this.sfx!, volume, false);
      const buffer = this.buffers.get(id);
      let sampled = false;
      if (buffer) {
        try {
          this.playBuffer(ctx, voice, buffer, pitch, false);
          sampled = true;
        } catch {
          // Fall through to synthesis.
        }
      }
      if (!sampled) this.synthesize(ctx, voice, id, pitch);

      if (id === 'truck_explosion' || isAnnouncer(id)) {
        this.duckMusic(Math.min(2.6, def.duration / pitch), id === 'truck_explosion' ? 0.38 : 0.45);
      }
    } catch {
      // Audio must never interrupt the game loop.
    }
  }

  public playAutoAttack(): void { this.play('auto_attack_hit'); }
  public playWeaponSwing(): void { this.play('weapon_swing'); }

  public playSpellCast(slot: SpellSlot = 'Q'): void {
    switch (slot) {
      case 'Q': this.play('spell_cast_q'); break;
      case 'W': this.play('spell_cast_w'); break;
      case 'E': this.play('spell_cast_e'); break;
      case 'R': this.play('spell_cast_r'); break;
    }
  }

  public playTurretShot(): void { this.play('turret_shot'); }
  public playJungleRoar(): void { this.play('jungle_spawn_roar'); }
  public playTruckExplosion(): void { this.play('truck_explosion'); }

  public playKillSting(streak = 1): void {
    const level = clamp(Math.floor(finite(streak, 1)), 1, 8);
    this.play('announcer_kill', {
      pitch: Math.pow(2, (level - 1) / 24),
      volume: 1 + (level - 1) * 0.025,
    });
  }

  public playObjectiveSting(): void { this.play('announcer_objective'); }
  public playVictory(): void { this.play('announcer_victory'); }
  public playDefeat(): void { this.play('announcer_defeat'); }

  public toggleMusic(): boolean {
    this.setMusicEnabled(!this.musicEnabled);
    return this.musicEnabled;
  }

  public setMusicEnabled(enabled: boolean): void {
    this.musicEnabled = enabled;
    if (!isBrowser()) return;
    try {
      if (enabled) {
        if (!this.ctx || this.ctx.state !== 'running') {
          if (typeof navigator !== 'undefined' && navigator.userActivation?.isActive) {
            void this.unlock();
          }
        }
        this.startMusic();
      } else {
        this.stopMusic(0.12);
      }
    } catch {
      // Ignore unavailable audio devices.
    }
  }

  public isMusicEnabled(): boolean { return this.musicEnabled; }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    this.applyVolumes();
  }

  public isMuted(): boolean { return this.muted; }

  public setVolumes(v: VolumeSettings): void {
    if (v.master !== undefined) this.volumes.master = clamp(finite(v.master, this.volumes.master), 0, 1);
    if (v.sfx !== undefined) this.volumes.sfx = clamp(finite(v.sfx, this.volumes.sfx), 0, 1);
    if (v.music !== undefined) this.volumes.music = clamp(finite(v.music, this.volumes.music), 0, 1);
    this.applyVolumes();
  }

  private applyVolumes(immediate = false): void {
    const ctx = this.ctx;
    if (!ctx || !this.master || !this.sfx || !this.music) return;
    try {
      const values: Array<[GainNode, number]> = [
        [this.master, this.muted ? 0 : this.volumes.master],
        [this.sfx, this.volumes.sfx],
        [this.music, this.volumes.music],
      ];
      for (const [node, value] of values) {
        if (immediate) node.gain.setValueAtTime(value, ctx.currentTime);
        else node.gain.setTargetAtTime(value, ctx.currentTime, 0.015);
      }
    } catch {
      // Ignore closed contexts.
    }
  }

  private duckMusic(duration: number, level: number): void {
    const ctx = this.ctx;
    const duck = this.duck;
    if (!ctx || !duck) return;
    const now = ctx.currentTime;
    const param = duck.gain;
    const current = param.value;
    param.cancelScheduledValues(now);
    param.setValueAtTime(current, now);
    const target = now < this.duckUntil ? Math.min(level, current) : level;
    param.linearRampToValueAtTime(target, now + 0.035);
    this.duckUntil = Math.max(this.duckUntil, now + duration);
    param.setValueAtTime(target, Math.max(now + 0.035, this.duckUntil));
    param.linearRampToValueAtTime(1, Math.max(now + 0.035, this.duckUntil) + 0.45);
  }

  private createVoice(ctx: AudioContext, id: SoundId, destination: AudioNode, volume: number, persistent: boolean): Voice {
    const output = ctx.createGain();
    output.gain.value = volume;
    output.connect(destination);
    const voice: Voice = {
      id, output, active: new Set(), nodes: new Set([output]),
      disposed: false, persistent,
    };
    if (!persistent) this.voices.add(voice);
    return voice;
  }

  private track(voice: Voice, source: AudioScheduledSourceNode, extra: AudioNode[]): void {
    voice.active.add(source);
    voice.nodes.add(source);
    for (const node of extra) voice.nodes.add(node);
    source.onended = () => {
      voice.active.delete(source);
      source.disconnect();
      voice.nodes.delete(source);
      for (const node of extra) {
        node.disconnect();
        voice.nodes.delete(node);
      }
      if (!voice.persistent && voice.active.size === 0) this.disposeVoice(voice);
    };
  }

  private disposeVoice(voice: Voice): void {
    if (voice.disposed) return;
    voice.disposed = true;
    for (const source of voice.active) {
      source.onended = null;
      try { source.stop(); } catch { /* Already stopped. */ }
    }
    for (const node of voice.nodes) {
      try { node.disconnect(); } catch { /* Already disconnected. */ }
    }
    voice.active.clear();
    voice.nodes.clear();
    this.voices.delete(voice);
  }

  private playBuffer(ctx: AudioContext, voice: Voice, buffer: AudioBuffer, pitch: number, loop: boolean): void {
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = loop;
    source.playbackRate.value = pitch;
    source.connect(voice.output);
    this.track(voice, source, []);
    try {
      source.start(ctx.currentTime);
    } catch (error) {
      voice.active.delete(source);
      source.disconnect();
      voice.nodes.delete(source);
      throw error;
    }
  }

  private synthTone(
    ctx: AudioContext, voice: Voice, delay: number, duration: number,
    from: number, to: number, volume: number, type: OscillatorType = 'sine',
    attack = 0.004, cutoff = 5000,
  ): void {
    const start = ctx.currentTime + Math.max(0, delay);
    const oscillator = ctx.createOscillator();
    const gain = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(clamp(from, 20, 18000), start);
    if (to !== from) oscillator.frequency.exponentialRampToValueAtTime(clamp(to, 20, 18000), start + duration);
    filter.type = 'lowpass';
    filter.frequency.value = cutoff;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(volume, start + Math.min(attack, duration * 0.5));
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    oscillator.connect(filter);
    filter.connect(gain);
    gain.connect(voice.output);
    this.track(voice, oscillator, [filter, gain]);
    oscillator.start(start);
    oscillator.stop(start + duration + 0.02);
  }

  private synthNoise(
    ctx: AudioContext, voice: Voice, delay: number, duration: number,
    from: number, to: number, volume: number, type: BiquadFilterType = 'bandpass',
    attack = 0.003,
  ): void {
    if (!this.noiseBuffer) return;
    const start = ctx.currentTime + Math.max(0, delay);
    const source = ctx.createBufferSource();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    source.buffer = this.noiseBuffer;
    source.loop = true;
    filter.type = type;
    filter.Q.value = 0.8;
    filter.frequency.setValueAtTime(clamp(from, 20, 18000), start);
    filter.frequency.exponentialRampToValueAtTime(clamp(to, 20, 18000), start + duration);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(volume, start + Math.min(attack, duration * 0.5));
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(voice.output);
    this.track(voice, source, [filter, gain]);
    source.start(start, Math.random() * this.noiseBuffer.duration);
    source.stop(start + duration + 0.02);
  }

  private synthesize(ctx: AudioContext, voice: Voice, id: SoundId, p: number): void {
    const t = (delay: number, duration: number, from: number, to: number, volume: number,
      type: OscillatorType = 'sine', attack = 0.004, cutoff = 5000): void => {
      this.synthTone(ctx, voice, delay / p, duration / p, from * p, to * p, volume, type, attack / p, cutoff);
    };
    const n = (delay: number, duration: number, from: number, to: number, volume: number,
      type: BiquadFilterType = 'bandpass', attack = 0.003): void => {
      this.synthNoise(ctx, voice, delay / p, duration / p, from * p, to * p, volume, type, attack / p);
    };
    const notes = (sequence: number[], spacing: number, duration: number, volume = 0.22,
      type: OscillatorType = 'triangle'): void => {
      sequence.forEach((note, i) => t(i * spacing, duration, hz(note), hz(note), volume, type, 0.008, 3000));
    };
    const chord = (delay: number, duration: number, chordNotes: number[], volume = 0.16): void => {
      for (const note of chordNotes) t(delay, duration, hz(note), hz(note), volume, 'sawtooth', 0.025, 2400);
    };

    switch (id) {
      case 'auto_attack_hit':
        t(0, 0.23, 190, 48, 0.8);
        n(0, 0.12, 4000, 700, 0.9);
        t(0, 0.12, 1250, 620, 0.18, 'triangle');
        break;
      case 'weapon_swing':
        n(0, 0.32, 650, 4800, 1.0, 'bandpass', 0.09);
        t(0.06, 0.2, 3200, 2100, 0.06);
        break;
      case 'spell_cast_q':
        t(0, 0.42, 320, 1450, 0.4, 'sawtooth', 0.012, 4000);
        t(0, 0.48, 640, 2200, 0.3);
        n(0, 0.35, 1500, 6000, 0.3, 'bandpass', 0.04);
        break;
      case 'spell_cast_w':
        notes([72, 76, 79, 84, 88], 0.045, 0.65, 0.22, 'sine');
        t(0, 0.8, 220, 330, 0.3, 'triangle', 0.08);
        break;
      case 'spell_cast_e':
        t(0, 0.4, 1800, 110, 0.35, 'square', 0.003, 3500);
        t(0, 0.35, 120, 900, 0.4, 'triangle');
        n(0, 0.38, 5000, 900, 0.6);
        break;
      case 'spell_cast_r':
        t(0, 0.38, 90, 700, 0.35, 'sawtooth', 0.25, 2500);
        n(0, 0.38, 500, 5000, 0.4, 'bandpass', 0.28);
        t(0.36, 1.2, 130, 32, 0.8);
        n(0.36, 1.1, 3500, 200, 0.65, 'lowpass');
        chord(0.36, 1.15, [50, 57, 62, 65, 69], 0.13);
        break;
      case 'turret_shot':
        t(0, 0.55, 1100, 65, 0.5, 'sawtooth', 0.003, 4000);
        t(0, 0.65, 150, 38, 0.8);
        n(0, 0.35, 4000, 400, 0.55);
        break;
      case 'jungle_spawn_roar':
        for (let i = 0; i < 12; i++) {
          const f = i < 3 ? 65 + i * 15 : 105 - (i - 3) * 6;
          t(i * 0.12, 0.38, f, f * 0.88, 0.25, 'sawtooth', 0.06, 1100);
          t(i * 0.12, 0.38, f * 1.51, f * 1.3, 0.12, 'square', 0.06, 850);
        }
        n(0, 1.75, 700, 250, 0.65, 'bandpass', 0.15);
        t(0, 1.7, 90, 40, 0.4, 'sine', 0.12);
        break;
      case 'truck_explosion':
        t(0, 1.8, 115, 28, 1.0);
        n(0, 0.18, 6000, 1000, 0.9, 'highpass');
        n(0, 2.35, 1800, 100, 1.0, 'lowpass', 0.008);
        n(0.04, 1.8, 1800, 500, 0.45, 'bandpass', 0.025);
        [317, 523, 811, 1279, 1873].forEach((f, i) =>
          t(i * 0.045, 0.4, f, f * 0.92, 0.16, 'square', 0.002, 3500));
        t(0.22, 1.0, 85, 30, 0.5);
        break;
      case 'announcer_kill':
        notes([74, 78, 81, 86], 0.065, 0.6, 0.25);
        chord(0.19, 0.55, [62, 69, 78], 0.1);
        break;
      case 'announcer_objective':
        chord(0, 0.25, [50, 57, 62]);
        chord(0.25, 0.25, [53, 60, 65]);
        chord(0.50, 0.28, [55, 62, 67]);
        chord(0.78, 1.05, [50, 57, 62, 66, 69], 0.13);
        t(0.78, 0.5, 120, 42, 0.5);
        break;
      case 'announcer_victory':
        notes([62, 66, 69], 0.16, 0.3, 0.3, 'sawtooth');
        chord(0.5, 0.35, [67, 71, 74]);
        chord(0.86, 1.45, [50, 62, 66, 69, 74], 0.14);
        break;
      case 'announcer_defeat':
        chord(0, 0.45, [57, 60, 64]);
        chord(0.46, 0.45, [53, 57, 60]);
        chord(0.92, 1.3, [38, 50, 53, 57]);
        break;
      case 'battle_music_loop':
        break;
    }
  }

  private startMusic(fade = 0.08): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running' || !this.musicEnabled || this.musicVoice || !this.music) return;
    try {
      const volume = SOUNDS.battle_music_loop.volume;
      const voice = this.createVoice(ctx, 'battle_music_loop', this.music, volume, true);
      this.musicVoice = voice;
      voice.output.gain.setValueAtTime(0.0001, ctx.currentTime);
      voice.output.gain.linearRampToValueAtTime(volume, ctx.currentTime + fade);
      const buffer = this.buffers.get('battle_music_loop');
      this.musicIsSynth = false;
      if (buffer) {
        try {
          this.playBuffer(ctx, voice, buffer, 1, true);
          return;
        } catch {
          // Use the procedural music loop below.
        }
      }
      this.musicIsSynth = true;
      const stepDuration = 60 / 132 / 4;
      let next = ctx.currentTime + 0.02;
      let step = 0;
      const roots = [38, 34, 41, 36, 38, 34, 43, 33];
      const chords = [
        [62, 65, 69], [58, 62, 65], [60, 65, 69], [60, 64, 67],
        [62, 65, 69], [58, 62, 65], [55, 58, 62], [57, 61, 64],
      ];
      const schedule = (): void => {
        if (this.musicVoice !== voice || voice.disposed) return;
        try {
          // Skip missed beats after background-tab throttling while preserving position.
          if (next < ctx.currentTime - 0.1) {
            const missed = Math.ceil((ctx.currentTime - next) / stepDuration);
            next += missed * stepDuration;
            step = (step + missed) % 128;
          }
          while (next < ctx.currentTime + 0.2) {
            const delay = Math.max(0, next - ctx.currentTime);
            const bar = Math.floor(step / 16);
            const k = step % 16;
            const chord = chords[bar]!;
            if (k % 4 === 0) this.synthTone(ctx, voice, delay, 0.25, 145, 43, 0.48);
            if (k === 4 || k === 12) this.synthNoise(ctx, voice, delay, 0.16, 2200, 1200, 0.25);
            if (k % 2 === 0) this.synthNoise(ctx, voice, delay, 0.05, 7500, 6500, 0.12, 'highpass');
            if (k % 2 === 0 || k === 3 || k === 11) {
              const f = hz(roots[bar]!);
              this.synthTone(ctx, voice, delay, stepDuration * 1.6, f, f, 0.25, 'sawtooth', 0.005, 650);
            }
            const f = hz(chord[k % 3]! + (k >= 8 ? 12 : 0));
            this.synthTone(ctx, voice, delay, stepDuration * 1.8, f, f, 0.12, 'triangle', 0.004, 2800);
            next += stepDuration;
            step = (step + 1) % 128;
          }
        } catch {
          // Keep timer errors out of the game.
        }
      };
      schedule();
      this.musicTimer = window.setInterval(schedule, 60);
    } catch {
      this.stopMusic(0);
    }
  }

  private stopMusic(fade: number): void {
    if (this.musicTimer !== null && isBrowser()) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
    const voice = this.musicVoice;
    this.musicVoice = null;
    this.musicIsSynth = false;
    if (!voice) return;
    const ctx = this.ctx;
    if (!ctx || fade <= 0) {
      this.disposeVoice(voice);
      return;
    }
    try {
      const now = ctx.currentTime;
      voice.output.gain.cancelScheduledValues(now);
      voice.output.gain.setValueAtTime(voice.output.gain.value, now);
      voice.output.gain.linearRampToValueAtTime(0, now + fade);
      window.setTimeout(() => this.disposeVoice(voice), (fade + 0.03) * 1000);
    } catch {
      this.disposeVoice(voice);
    }
  }
}

export const audioManager = new AudioManager();
export default audioManager;
