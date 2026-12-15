import { ArenaId } from './types';

/**
 * 100% Procedural Web Audio API sound & music system for Save the King: Playground Rescue.
 * - Soft nostalgic marimba/kalimba childhood loop during active gameplay (ducks/pauses on menus & victory)
 * - Rain & soft rolling thunder ambient bed in Rainy Muddy Ground arena
 * - Punchy Tag/Freeze thud + descending "fwee-oo!" whistle
 * - Bright two-note rising Teammate Revive chime ("ding-ding!")
 * - Energetic double school-bell King Prison Break ring ("tring-tring!")
 * - Dash air whoosh or muddy water splash
 * - Chalk pouch poof & Referee Whistle rally blast
 * - 5-note Victory Fanfare + warm crowd cheer applause burst
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;

  // Background music loop state
  private musicTimer: number | null = null;
  private musicPlaying = false;
  private musicStep = 0;
  private musicMasterGain: GainNode | null = null;

  // Rainy arena ambient nodes
  private rainSource: AudioBufferSourceNode | null = null;
  private rainGain: GainNode | null = null;
  private thunderTimer: number | null = null;
  private rainActive = false;

  public unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.noiseBuffer = this.createNoiseBuffer(this.ctx);
      this.musicMasterGain = this.ctx.createGain();
      this.musicMasterGain.gain.value = this.muted ? 0 : 0.11;
      this.musicMasterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    if (this.musicPlaying && this.musicTimer === null) {
      this.startMusicScheduler();
    }
    if (this.rainActive && !this.rainSource) {
      this.startRainNodes();
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    if (this.ctx && this.musicMasterGain) {
      this.musicMasterGain.gain.setTargetAtTime(
        this.muted ? 0 : this.musicPlaying ? 0.11 : 0,
        this.ctx.currentTime,
        0.08
      );
    }
    if (this.ctx && this.rainGain) {
      this.rainGain.gain.setTargetAtTime(
        this.muted || !this.rainActive ? 0 : 0.055,
        this.ctx.currentTime,
        0.12
      );
    }
    return this.muted;
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = ctx.sampleRate * 3;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  private ready(): AudioContext | null {
    if (this.muted) return null;
    if (!this.ctx) this.unlock();
    if (!this.ctx || this.ctx.state !== 'running') return null;
    return this.ctx;
  }

  /** Controls nostalgic marimba/kalimba background music & rain ambience */
  public setGameplayAudioState(activeGameplay: boolean, arena: ArenaId): void {
    this.musicPlaying = activeGameplay;
    const wantRain = activeGameplay && arena === 'rainy';

    if (activeGameplay) {
      if (this.ctx && this.musicMasterGain) {
        this.musicMasterGain.gain.setTargetAtTime(
          this.muted ? 0 : 0.11,
          this.ctx.currentTime,
          0.18
        );
      }
      if (this.musicTimer === null && this.ctx) {
        this.startMusicScheduler();
      }
    } else {
      if (this.ctx && this.musicMasterGain) {
        this.musicMasterGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.2);
      }
      if (this.musicTimer !== null) {
        clearInterval(this.musicTimer);
        this.musicTimer = null;
      }
    }

    if (wantRain !== this.rainActive) {
      this.rainActive = wantRain;
      if (wantRain) {
        this.startRainNodes();
      } else {
        this.stopRainNodes();
      }
    }
  }

  private startMusicScheduler(): void {
    if (this.musicTimer !== null) return;
    // Warm nostalgic Indian pentatonic childhood kalimba/marimba melody (C5-D5-E5-G5-A5-C6)
    const melody = [
      523.25, 0, 659.25, 587.33, 783.99, 0, 659.25, 0,
      880.0, 783.99, 659.25, 587.33, 523.25, 0, 392.0, 0,
      523.25, 587.33, 659.25, 0, 783.99, 880.0, 1046.5, 0,
      880.0, 0, 783.99, 659.25, 587.33, 0, 523.25, 0,
    ];
    const bass = [
      261.63, 0, 0, 0, 196.0, 0, 0, 0,
      220.0, 0, 0, 0, 196.0, 0, 0, 0,
      174.61, 0, 0, 0, 196.0, 0, 0, 0,
      220.0, 0, 196.0, 0, 261.63, 0, 0, 0,
    ];

    this.musicTimer = window.setInterval(() => {
      if (!this.musicPlaying || this.muted || !this.ctx || this.ctx.state !== 'running' || !this.musicMasterGain) {
        return;
      }
      const now = this.ctx.currentTime;
      const idx = this.musicStep % melody.length;
      this.musicStep += 1;

      const note = melody[idx];
      if (note > 0) {
        this.playKalimbaNote(note, now, 0.42, 0.55);
      }
      const bNote = bass[idx];
      if (bNote > 0) {
        this.playKalimbaNote(bNote, now, 0.55, 0.35);
      }
      // Subtle rhythmic wood-tap pulse on off-beats
      if (idx % 4 === 2) {
        const tap = this.ctx.createOscillator();
        const tGain = this.ctx.createGain();
        tap.type = 'triangle';
        tap.frequency.setValueAtTime(920, now);
        tap.frequency.exponentialRampToValueAtTime(420, now + 0.035);
        tGain.gain.setValueAtTime(0.001, now);
        tGain.gain.linearRampToValueAtTime(0.14, now + 0.006);
        tGain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
        tap.connect(tGain);
        tGain.connect(this.musicMasterGain);
        tap.start(now);
        tap.stop(now + 0.06);
      }
    }, 240);
  }

  private playKalimbaNote(freq: number, startTime: number, dur: number, vol: number): void {
    if (!this.ctx || !this.musicMasterGain) return;
    const osc = this.ctx.createOscillator();
    const overtone = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    const overGain = this.ctx.createGain();

    osc.type = 'sine';
    overtone.type = 'triangle';
    osc.frequency.setValueAtTime(freq, startTime);
    overtone.frequency.setValueAtTime(freq * 2, startTime);

    overGain.gain.setValueAtTime(0.14 * vol, startTime);
    overGain.gain.exponentialRampToValueAtTime(0.001, startTime + dur * 0.45);

    gain.gain.setValueAtTime(0.001, startTime);
    gain.gain.linearRampToValueAtTime(vol, startTime + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + dur);

    osc.connect(gain);
    overtone.connect(overGain);
    overGain.connect(gain);
    gain.connect(this.musicMasterGain);

    osc.start(startTime);
    overtone.start(startTime);
    osc.stop(startTime + dur + 0.02);
    overtone.stop(startTime + dur + 0.02);
  }

  private startRainNodes(): void {
    if (!this.ctx || !this.noiseBuffer || this.rainSource) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1150;
    filter.Q.value = 0.65;

    const gain = this.ctx.createGain();
    gain.gain.value = this.muted ? 0 : 0.055;

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    src.start();

    this.rainSource = src;
    this.rainGain = gain;

    // Periodic soft distant monsoon thunder rumble
    if (this.thunderTimer === null) {
      this.thunderTimer = window.setInterval(() => {
        if (!this.rainActive || this.muted || !this.ctx || !this.noiseBuffer || this.ctx.state !== 'running') {
          return;
        }
        if (Math.random() > 0.45) return;
        const now = this.ctx.currentTime;
        const tSrc = this.ctx.createBufferSource();
        tSrc.buffer = this.noiseBuffer;
        const lp = this.ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(140, now);
        lp.frequency.exponentialRampToValueAtTime(52, now + 1.8);

        const tGain = this.ctx.createGain();
        tGain.gain.setValueAtTime(0.001, now);
        tGain.gain.linearRampToValueAtTime(0.14, now + 0.25);
        tGain.gain.exponentialRampToValueAtTime(0.001, now + 2.1);

        tSrc.connect(lp);
        lp.connect(tGain);
        tGain.connect(this.ctx.destination);
        tSrc.start(now);
        tSrc.stop(now + 2.15);
      }, 6500);
    }
  }

  private stopRainNodes(): void {
    if (this.rainSource) {
      try {
        this.rainSource.stop();
      } catch {
        // already stopped
      }
      this.rainSource.disconnect();
      this.rainSource = null;
    }
    if (this.rainGain) {
      this.rainGain.disconnect();
      this.rainGain = null;
    }
    if (this.thunderTimer !== null) {
      clearInterval(this.thunderTimer);
      this.thunderTimer = null;
    }
  }

  /** Classic sports pea-whistle start or Referee Whistle rally blast */
  public playWhistleStart(isRally = false): void {
    const ctx = this.ready();
    if (!ctx) return;

    const now = ctx.currentTime;
    const pulses = isRally ? [0, 0.24] : [0];
    pulses.forEach((offset, idx) => {
      const start = now + offset;
      const dur = isRally ? (idx === 0 ? 0.19 : 0.45) : 0.56;

      const c1 = ctx.createOscillator();
      const c2 = ctx.createOscillator();
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      const amp = ctx.createGain();

      c1.type = 'sine';
      c2.type = 'triangle';
      c1.frequency.setValueAtTime(2680, start);
      c1.frequency.linearRampToValueAtTime(2920, start + 0.06);
      c2.frequency.setValueAtTime(3060, start);

      lfo.frequency.setValueAtTime(28, start);
      lfoGain.gain.setValueAtTime(115, start);
      lfo.connect(lfoGain);
      lfoGain.connect(c1.frequency);

      amp.gain.setValueAtTime(0.001, start);
      amp.gain.linearRampToValueAtTime(0.15, start + 0.03);
      amp.gain.setValueAtTime(0.14, start + dur - 0.08);
      amp.gain.exponentialRampToValueAtTime(0.001, start + dur);

      const g2 = ctx.createGain();
      g2.gain.value = 0.22;

      c1.connect(amp);
      c2.connect(g2);
      g2.connect(amp);
      amp.connect(ctx.destination);

      c1.start(start);
      c2.start(start);
      lfo.start(start);
      c1.stop(start + dur);
      c2.stop(start + dur);
      lfo.stop(start + dur);
    });
  }

  /** Dash air whoosh, or muddy water splash in Rainy Muddy Ground */
  public playDash(inRainyMud = false): void {
    const ctx = this.ready();
    if (!ctx || !this.noiseBuffer) return;

    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    if (inRainyMud) {
      // Crisp wet puddle splash sweep
      filter.frequency.setValueAtTime(2200, now);
      filter.frequency.exponentialRampToValueAtTime(520, now + 0.26);
      filter.Q.setValueAtTime(0.85, now);
    } else {
      // Clean air whoosh
      filter.frequency.setValueAtTime(980, now);
      filter.frequency.exponentialRampToValueAtTime(240, now + 0.2);
      filter.Q.setValueAtTime(1.6, now);
    }

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(inRainyMud ? 0.18 : 0.14, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (inRainyMud ? 0.27 : 0.21));

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);
    src.stop(now + 0.28);
  }

  /** Light swipe air sound when pressing Tag */
  public playTagSwipe(): void {
    const ctx = this.ready();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const hp = ctx.createBiquadFilter();
    hp.type = 'bandpass';
    hp.frequency.setValueAtTime(1600, now);
    hp.frequency.exponentialRampToValueAtTime(620, now + 0.12);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.09, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
    src.connect(hp);
    hp.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);
    src.stop(now + 0.14);
  }

  /** Tag / Freeze ("Kill"): Punchy slap/thud impact + playful descending whistle ("fwee-oo!") */
  public playTagFreeze(): void {
    const ctx = this.ready();
    if (!ctx) return;

    const now = ctx.currentTime;

    // 1. Punchy slap/thud impact
    const thud = ctx.createOscillator();
    const thudGain = ctx.createGain();
    thud.type = 'triangle';
    thud.frequency.setValueAtTime(190, now);
    thud.frequency.exponentialRampToValueAtTime(46, now + 0.16);
    thudGain.gain.setValueAtTime(0.32, now);
    thudGain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    thud.connect(thudGain);
    thudGain.connect(ctx.destination);
    thud.start(now);
    thud.stop(now + 0.19);

    if (this.noiseBuffer) {
      const slap = ctx.createBufferSource();
      slap.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1550, now);
      bp.Q.value = 1.0;
      const sGain = ctx.createGain();
      sGain.gain.setValueAtTime(0.2, now);
      sGain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
      slap.connect(bp);
      bp.connect(sGain);
      sGain.connect(ctx.destination);
      slap.start(now);
      slap.stop(now + 0.11);
    }

    // 2. Playful descending whistle ("fwee-oo!")
    const wh = ctx.createOscillator();
    const whGain = ctx.createGain();
    wh.type = 'sine';
    wh.frequency.setValueAtTime(1480, now + 0.06);
    wh.frequency.exponentialRampToValueAtTime(640, now + 0.34);
    whGain.gain.setValueAtTime(0.001, now + 0.06);
    whGain.gain.linearRampToValueAtTime(0.13, now + 0.09);
    whGain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
    wh.connect(whGain);
    whGain.connect(ctx.destination);
    wh.start(now + 0.06);
    wh.stop(now + 0.38);
  }

  /** Teammate Revive: Bright, happy two-note rising chime ("ding-ding!") */
  public playReviveChime(): void {
    const ctx = this.ready();
    if (!ctx) return;

    const now = ctx.currentTime;
    const notes = [
      { freq: 880.0, t: 0.0, d: 0.24 },   // A5
      { freq: 1318.51, t: 0.11, d: 0.38 }, // E6
    ];
    notes.forEach(({ freq, t, d }) => {
      const osc = ctx.createOscillator();
      const shimmer = ctx.createOscillator();
      const gain = ctx.createGain();
      const sGain = ctx.createGain();

      osc.type = 'sine';
      shimmer.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + t);
      shimmer.frequency.setValueAtTime(freq * 2, now + t);
      sGain.gain.value = 0.18;

      gain.gain.setValueAtTime(0.001, now + t);
      gain.gain.linearRampToValueAtTime(0.17, now + t + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.001, now + t + d);

      osc.connect(gain);
      shimmer.connect(sGain);
      sGain.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now + t);
      shimmer.start(now + t);
      osc.stop(now + t + d + 0.02);
      shimmer.stop(now + t + d + 0.02);
    });
  }

  /** King Prison Break: Energetic double school-bell ring ("tring-tring!") */
  public playSchoolBellBreak(): void {
    const ctx = this.ready();
    if (!ctx) return;

    const now = ctx.currentTime;
    // Two energetic ringing bursts ("tring! — tring!")
    [0, 0.34].forEach((burstOffset) => {
      for (let hit = 0; hit < 4; hit++) {
        const t = now + burstOffset + hit * 0.055;
        const partials = [1180, 1790, 2640];
        partials.forEach((pFreq, pIdx) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = pIdx === 0 ? 'triangle' : 'sine';
          osc.frequency.setValueAtTime(pFreq, t);
          const peak = pIdx === 0 ? 0.13 : 0.065;
          gain.gain.setValueAtTime(0.001, t);
          gain.gain.linearRampToValueAtTime(peak, t + 0.006);
          gain.gain.exponentialRampToValueAtTime(0.001, t + (hit === 3 ? 0.36 : 0.09));
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(t);
          osc.stop(t + (hit === 3 ? 0.38 : 0.1));
        });
      }
    });
  }

  /** Soft chalk pouch poof when dropping a chalk smokescreen */
  public playChalkPouch(): void {
    const ctx = this.ready();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1600, now);
    lp.frequency.exponentialRampToValueAtTime(320, now + 0.35);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.18, now + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
    src.connect(lp);
    lp.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);
    src.stop(now + 0.4);
  }

  /** Quick woody switch click */
  public playSwitch(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    [520, 740].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.045);
      gain.gain.setValueAtTime(0.001, now + idx * 0.045);
      gain.gain.linearRampToValueAtTime(0.1, now + idx * 0.045 + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.045 + 0.09);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.045);
      osc.stop(now + idx * 0.045 + 0.1);
    });
  }

  /** Celebratory 5-note victory fanfare layered with warm crowd cheer applause burst */
  public playVictoryFanfare(): void {
    const ctx = this.ready();
    if (!ctx) return;

    const now = ctx.currentTime;
    const notes = [
      { freq: 523.25, t: 0.0, d: 0.15 },   // C5
      { freq: 659.25, t: 0.13, d: 0.15 },  // E5
      { freq: 783.99, t: 0.26, d: 0.15 },  // G5
      { freq: 880.0, t: 0.39, d: 0.16 },   // A5
      { freq: 1046.5, t: 0.54, d: 0.72 },  // C6
    ];

    notes.forEach(({ freq, t, d }) => {
      const osc = ctx.createOscillator();
      const harm = ctx.createOscillator();
      const gain = ctx.createGain();
      const hGain = ctx.createGain();

      osc.type = 'triangle';
      harm.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + t);
      harm.frequency.setValueAtTime(freq * 1.5, now + t);
      hGain.gain.value = 0.24;

      gain.gain.setValueAtTime(0.001, now + t);
      gain.gain.linearRampToValueAtTime(0.17, now + t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + t + d);

      osc.connect(gain);
      harm.connect(hGain);
      hGain.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now + t);
      harm.start(now + t);
      osc.stop(now + t + d + 0.02);
      harm.stop(now + t + d + 0.02);
    });

    // Warm crowd cheer + rhythmic applause swell
    if (this.noiseBuffer) {
      const cheer = ctx.createBufferSource();
      cheer.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(920, now + 0.1);
      bp.frequency.linearRampToValueAtTime(1550, now + 0.75);
      bp.frequency.linearRampToValueAtTime(840, now + 1.8);
      bp.Q.value = 1.05;

      const cGain = ctx.createGain();
      cGain.gain.setValueAtTime(0.001, now + 0.08);
      cGain.gain.linearRampToValueAtTime(0.14, now + 0.45);
      cGain.gain.exponentialRampToValueAtTime(0.001, now + 1.85);

      cheer.connect(bp);
      bp.connect(cGain);
      cGain.connect(ctx.destination);
      cheer.start(now + 0.08);
      cheer.stop(now + 1.9);

      // Rhythmic applause claps
      for (let i = 0; i < 8; i++) {
        const ct = now + 0.25 + i * 0.14 + Math.random() * 0.03;
        const clap = ctx.createBufferSource();
        clap.buffer = this.noiseBuffer;
        const cbp = ctx.createBiquadFilter();
        cbp.type = 'bandpass';
        cbp.frequency.value = 1800 + Math.random() * 500;
        cbp.Q.value = 2.2;
        const cg = ctx.createGain();
        cg.gain.setValueAtTime(0.09, ct);
        cg.gain.exponentialRampToValueAtTime(0.001, ct + 0.06);
        clap.connect(cbp);
        cbp.connect(cg);
        cg.connect(ctx.destination);
        clap.start(ct);
        clap.stop(ct + 0.07);
      }
    }
  }

  public dispose(): void {
    this.musicPlaying = false;
    this.rainActive = false;
    if (this.musicTimer !== null) {
      clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
    this.stopRainNodes();
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
