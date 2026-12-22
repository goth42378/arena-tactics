/**
 * Zero-dependency procedural Web Audio synthesizer for 《弈境：诸王纷争》 (Project Arena).
 * Generates musical fantasy combat SFX, economy/UI cues, and an optional subtle dark-relic ambient pad.
 * Includes DynamicsCompressor + per-event cooldown throttling so 8v8 combat at 4x speed never clips.
 */

export type SoundEffectId =
  | 'ui_click'
  | 'buy_unit'
  | 'sell_unit'
  | 'refresh_shop'
  | 'buy_xp'
  | 'level_up'
  | 'star_up_2'
  | 'star_up_3'
  | 'equip_item'
  | 'combine_item'
  | 'auction_bid'
  | 'auction_gavel'
  | 'augment_pick'
  | 'combat_start'
  | 'attack_melee'
  | 'attack_ranged'
  | 'hit_crit'
  | 'cast_physical'
  | 'cast_magic'
  | 'cast_dark'
  | 'cast_support'
  | 'unit_death'
  | 'overtime'
  | 'combat_win'
  | 'combat_loss';

export interface AudioConfig {
  soundEnabled: boolean;
  sfxVolume: number; // 0..1
  ambientEnabled: boolean;
  ambientVolume: number; // 0..1
}

class ArenaSoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private ambientGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private ambientNodes: Array<{ stop?: () => void; disconnect: () => void }> = [];
  private ambientRunning = false;
  private lastPlayedAt = new Map<string, number>();

  private config: AudioConfig = {
    soundEnabled: true,
    sfxVolume: 0.65,
    ambientEnabled: false,
    ambientVolume: 0.22,
  };

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    if (!this.ctx) {
      try {
        const ctx = new AudioCtx();
        const comp = ctx.createDynamicsCompressor();
        comp.threshold.value = -14;
        comp.knee.value = 18;
        comp.ratio.value = 8;
        comp.attack.value = 0.004;
        comp.release.value = 0.14;

        const master = ctx.createGain();
        master.gain.value = this.config.soundEnabled ? 1 : 0;

        const sfx = ctx.createGain();
        sfx.gain.value = this.config.sfxVolume;

        const amb = ctx.createGain();
        amb.gain.value = this.config.ambientEnabled ? this.config.ambientVolume * 0.32 : 0;

        sfx.connect(comp);
        amb.connect(comp);
        comp.connect(master);
        master.connect(ctx.destination);

        this.ctx = ctx;
        this.masterGain = master;
        this.sfxGain = sfx;
        this.ambientGain = amb;
        this.noiseBuffer = this.buildNoiseBuffer(ctx);
      } catch {
        return null;
      }
    }

    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {
        // browser autoplay policy will unlock on next user gesture
      });
    }
    return this.ctx;
  }

  private buildNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const len = Math.floor(ctx.sampleRate * 0.8);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buf;
  }

  public unlock(): void {
    const ctx = this.ensureContext();
    if (ctx && this.config.soundEnabled && this.config.ambientEnabled && !this.ambientRunning) {
      this.startAmbientPad(ctx);
    }
  }

  public configure(next: Partial<AudioConfig>): void {
    this.config = { ...this.config, ...next };
    if (this.ctx && this.masterGain && this.sfxGain && this.ambientGain) {
      const t = this.ctx.currentTime;
      this.masterGain.gain.setTargetAtTime(this.config.soundEnabled ? 1 : 0, t, 0.03);
      this.sfxGain.gain.setTargetAtTime(Math.max(0, Math.min(1, this.config.sfxVolume)), t, 0.03);
      const targetAmb = this.config.soundEnabled && this.config.ambientEnabled ? this.config.ambientVolume * 0.32 : 0;
      this.ambientGain.gain.setTargetAtTime(targetAmb, t, 0.15);

      if (this.config.soundEnabled && this.config.ambientEnabled && !this.ambientRunning) {
        this.startAmbientPad(this.ctx);
      } else if ((!this.config.soundEnabled || !this.config.ambientEnabled) && this.ambientRunning) {
        this.stopAmbientPad();
      }
    }
  }

  private startAmbientPad(ctx: AudioContext): void {
    if (this.ambientRunning || !this.ambientGain) return;
    this.ambientRunning = true;
    try {
      // Dark-fantasy temple drone: D2 (73.42 Hz) + A2 (110 Hz) + D3 (146.83 Hz) through slow breathing lowpass
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 260;
      filter.Q.value = 1.6;
      filter.connect(this.ambientGain);

      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      lfo.type = 'sine';
      lfo.frequency.value = 0.09;
      lfoGain.gain.value = 110;
      lfo.connect(lfoGain);
      lfoGain.connect(filter.frequency);
      lfo.start();

      const freqs = [73.42, 110.0, 146.83, 220.0];
      const types: OscillatorType[] = ['sawtooth', 'triangle', 'sine', 'sine'];
      const gains = [0.28, 0.24, 0.18, 0.08];

      const created: Array<{ stop?: () => void; disconnect: () => void }> = [filter, lfo, lfoGain];
      for (let i = 0; i < freqs.length; i++) {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = types[i];
        osc.frequency.value = freqs[i];
        osc.detune.value = (i - 1.5) * 4.5;
        g.gain.value = gains[i];
        osc.connect(g);
        g.connect(filter);
        osc.start();
        created.push(osc, g);
      }
      this.ambientNodes = created;
    } catch {
      this.ambientRunning = false;
    }
  }

  private stopAmbientPad(): void {
    this.ambientRunning = false;
    for (const n of this.ambientNodes) {
      try {
        n.stop?.();
      } catch {
        // ignore
      }
      try {
        n.disconnect();
      } catch {
        // ignore
      }
    }
    this.ambientNodes = [];
  }

  private tone(
    ctx: AudioContext,
    freqStart: number,
    freqEnd: number,
    dur: number,
    type: OscillatorType,
    vol: number,
    delay = 0
  ): void {
    if (!this.sfxGain) return;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freqStart), t0);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t0 + dur);
    }
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + Math.min(0.015, dur * 0.2));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  private noise(
    ctx: AudioContext,
    dur: number,
    filterType: BiquadFilterType,
    freq: number,
    q: number,
    vol: number,
    delay = 0
  ): void {
    if (!this.sfxGain || !this.noiseBuffer) return;
    const t0 = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(freq, t0);
    filter.Q.value = q;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + Math.min(0.012, dur * 0.18));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

    src.connect(filter);
    filter.connect(g);
    g.connect(this.sfxGain);
    src.start(t0);
    src.stop(t0 + dur + 0.02);
  }

  public play(id: SoundEffectId, opts?: { intensity?: number }): void {
    if (!this.config.soundEnabled || this.config.sfxVolume <= 0.001) return;

    // Throttle high-frequency combat cues so crowded battles sound crisp, never muddy
    const nowMs = performance.now();
    const minGapMs =
      id === 'attack_melee' || id === 'attack_ranged'
        ? 68
        : id === 'hit_crit'
          ? 85
          : id === 'unit_death'
            ? 90
            : id.startsWith('cast_')
              ? 110
              : 25;
    const prev = this.lastPlayedAt.get(id) ?? 0;
    if (nowMs - prev < minGapMs) return;
    this.lastPlayedAt.set(id, nowMs);

    const ctx = this.ensureContext();
    if (!ctx || ctx.state !== 'running') return;

    const jitter = 0.92 + Math.random() * 0.16;
    const boost = Math.max(0.6, Math.min(1.35, opts?.intensity ?? 1.0));

    switch (id) {
      case 'ui_click':
        this.tone(ctx, 640 * jitter, 420, 0.045, 'triangle', 0.14);
        break;

      case 'buy_unit':
        this.tone(ctx, 987.77, 1318.5, 0.08, 'sine', 0.22);
        this.tone(ctx, 1480, 1975.5, 0.12, 'triangle', 0.14, 0.045);
        break;

      case 'sell_unit':
        this.tone(ctx, 1318.5, 880, 0.08, 'sine', 0.18);
        this.tone(ctx, 1046.5, 659.25, 0.1, 'triangle', 0.14, 0.04);
        break;

      case 'refresh_shop':
        this.noise(ctx, 0.12, 'bandpass', 1800, 1.4, 0.18);
        this.tone(ctx, 320, 560, 0.09, 'sine', 0.11, 0.02);
        break;

      case 'buy_xp':
        this.tone(ctx, 440, 660, 0.11, 'triangle', 0.18);
        this.tone(ctx, 660, 880, 0.14, 'sine', 0.14, 0.05);
        break;

      case 'level_up':
        [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
          this.tone(ctx, f, f * 1.01, 0.22, 'triangle', 0.2, i * 0.055);
        });
        break;

      case 'star_up_2':
        [587.33, 739.99, 880, 1174.66].forEach((f, i) => {
          this.tone(ctx, f, f * 1.005, 0.26, 'triangle', 0.22, i * 0.05);
          this.tone(ctx, f * 2, f * 2, 0.22, 'sine', 0.08, i * 0.05);
        });
        break;

      case 'star_up_3':
        // Glorious radiant golden fanfare!
        [523.25, 659.25, 783.99, 1046.5, 1318.5, 1567.98].forEach((f, i) => {
          this.tone(ctx, f, f * 1.008, 0.42, 'triangle', 0.24, i * 0.055);
          this.tone(ctx, f * 0.5, f * 0.5, 0.45, 'sawtooth', 0.07, i * 0.055);
        });
        break;

      case 'equip_item':
        this.tone(ctx, 420, 620, 0.09, 'triangle', 0.18);
        this.noise(ctx, 0.06, 'highpass', 2400, 1.0, 0.12);
        break;

      case 'combine_item':
        // Forge anvil clang + bright shimmer
        this.noise(ctx, 0.14, 'bandpass', 2800, 3.0, 0.24);
        this.tone(ctx, 220, 110, 0.18, 'triangle', 0.22);
        this.tone(ctx, 1046.5, 1567.98, 0.28, 'sine', 0.2, 0.06);
        this.tone(ctx, 1318.5, 2093, 0.3, 'sine', 0.14, 0.11);
        break;

      case 'auction_bid':
        this.tone(ctx, 520, 740, 0.09, 'triangle', 0.18);
        break;

      case 'auction_gavel':
        // Heavy wooden gavel knock + bright auction bell
        this.tone(ctx, 180, 62, 0.14, 'sine', 0.32);
        this.noise(ctx, 0.07, 'lowpass', 900, 1.2, 0.28);
        this.tone(ctx, 1174.66, 1174.66, 0.45, 'sine', 0.2, 0.08);
        this.tone(ctx, 1760, 1760, 0.38, 'sine', 0.12, 0.08);
        break;

      case 'augment_pick':
        [440, 554.37, 659.25, 880].forEach((f, i) => {
          this.tone(ctx, f, f * 1.01, 0.34, 'sine', 0.19, i * 0.05);
        });
        break;

      case 'combat_start':
        // Distant war horn
        this.tone(ctx, 146.83, 146.83, 0.36, 'sawtooth', 0.13);
        this.tone(ctx, 220, 220, 0.36, 'triangle', 0.15, 0.04);
        this.tone(ctx, 293.66, 293.66, 0.42, 'triangle', 0.14, 0.1);
        break;

      case 'attack_melee':
        this.noise(ctx, 0.075, 'bandpass', 2400 * jitter, 1.8, 0.11 * boost);
        this.tone(ctx, 320 * jitter, 120 * jitter, 0.06, 'triangle', 0.09 * boost);
        break;

      case 'attack_ranged':
        this.tone(ctx, 760 * jitter, 340 * jitter, 0.075, 'sine', 0.09 * boost);
        this.noise(ctx, 0.045, 'highpass', 3200, 1.0, 0.06 * boost);
        break;

      case 'hit_crit':
        this.tone(ctx, 150, 52, 0.14, 'sine', 0.24 * boost);
        this.tone(ctx, 1180 * jitter, 1680 * jitter, 0.12, 'triangle', 0.14 * boost, 0.01);
        this.noise(ctx, 0.08, 'bandpass', 1800, 1.2, 0.14 * boost);
        break;

      case 'cast_physical':
        // Heavy war-banner / execute slam
        this.tone(ctx, 175 * jitter, 48, 0.28, 'sawtooth', 0.22 * boost);
        this.tone(ctx, 280 * jitter, 110, 0.22, 'triangle', 0.18 * boost);
        this.noise(ctx, 0.18, 'bandpass', 1100, 1.1, 0.22 * boost);
        break;

      case 'cast_magic':
        // Astral / arcane crystalline burst
        this.tone(ctx, 520 * jitter, 1080 * jitter, 0.26, 'sine', 0.18 * boost);
        this.tone(ctx, 780 * jitter, 1560 * jitter, 0.3, 'triangle', 0.13 * boost, 0.03);
        this.noise(ctx, 0.16, 'highpass', 2600, 1.5, 0.12 * boost);
        break;

      case 'cast_dark':
        // Nether wraith deep rumble + ominous choir sweep
        this.tone(ctx, 118 * jitter, 42, 0.42, 'sawtooth', 0.24 * boost);
        this.tone(ctx, 236 * jitter, 145, 0.38, 'triangle', 0.16 * boost, 0.02);
        this.noise(ctx, 0.3, 'lowpass', 720, 2.2, 0.22 * boost);
        break;

      case 'cast_support':
        // Emerald / Alchemist / Shield warm chime
        this.tone(ctx, 587.33 * jitter, 880 * jitter, 0.22, 'sine', 0.15 * boost);
        this.tone(ctx, 880 * jitter, 1174.66 * jitter, 0.26, 'sine', 0.12 * boost, 0.05);
        break;

      case 'unit_death':
        this.tone(ctx, 260 * jitter, 72, 0.26, 'triangle', 0.16 * boost);
        this.noise(ctx, 0.18, 'bandpass', 950 * jitter, 1.6, 0.14 * boost);
        break;

      case 'overtime':
        [293.66, 349.23, 440].forEach((f, i) => {
          this.tone(ctx, f, f * 1.04, 0.24, 'sawtooth', 0.16, i * 0.09);
        });
        break;

      case 'combat_win':
        [392.0, 493.88, 587.33, 783.99].forEach((f, i) => {
          this.tone(ctx, f, f, 0.35, 'triangle', 0.22, i * 0.075);
        });
        break;

      case 'combat_loss':
        [329.63, 293.66, 246.94, 196.0].forEach((f, i) => {
          this.tone(ctx, f, f * 0.98, 0.32, 'triangle', 0.18, i * 0.09);
        });
        break;
    }
  }
}

export const soundEngine = new ArenaSoundEngine();

// Global gesture listener so Web Audio unlocks seamlessly on the very first click/key
if (typeof window !== 'undefined') {
  const unlockOnce = () => {
    soundEngine.unlock();
  };
  window.addEventListener('pointerdown', unlockOnce, { passive: true });
  window.addEventListener('keydown', unlockOnce, { passive: true });
}
