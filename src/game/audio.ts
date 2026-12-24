import type { MusicStationId } from './types';

function midiToFreq(m: number): number {
  return 440 * Math.pow(2, (m - 69) / 12);
}

interface MusicPattern {
  bpm: number;
  bassNotes: number[];
  arpNotes: number[];
  chords: number[][];
  hatPattern: number[];
  snareSteps: number[];
  kickSteps: number[];
  filterBase: number;
  leadType: OscillatorType;
}

const MUSIC_PATTERNS: Record<MusicStationId, MusicPattern> = {
  synthwave: {
    bpm: 128,
    bassNotes: [33, 33, 33, 33, 29, 29, 29, 29, 36, 36, 36, 36, 31, 31, 31, 31],
    arpNotes: [57, 60, 64, 69, 57, 60, 64, 72, 53, 57, 60, 65, 55, 59, 62, 67],
    chords: [
      [57, 60, 64],
      [53, 57, 60],
      [60, 64, 67],
      [55, 59, 62],
    ],
    kickSteps: [0, 4, 8, 12],
    snareSteps: [4, 12],
    hatPattern: [2, 6, 10, 14],
    filterBase: 1450,
    leadType: 'sawtooth',
  },
  eurobeat: {
    bpm: 138,
    bassNotes: [38, 50, 38, 50, 34, 46, 34, 46, 36, 48, 36, 48, 33, 45, 33, 45],
    arpNotes: [62, 65, 69, 74, 70, 65, 62, 70, 60, 64, 67, 72, 69, 64, 61, 69],
    chords: [
      [62, 65, 69],
      [58, 62, 65],
      [60, 64, 67],
      [57, 61, 64],
    ],
    kickSteps: [0, 4, 8, 12],
    snareSteps: [4, 12],
    hatPattern: [1, 2, 3, 5, 6, 7, 9, 10, 11, 13, 14, 15],
    filterBase: 2200,
    leadType: 'square',
  },
  horizon: {
    bpm: 112,
    bassNotes: [40, 40, 40, 40, 36, 36, 36, 36, 38, 38, 38, 38, 35, 35, 35, 35],
    arpNotes: [64, 67, 71, 74, 60, 64, 67, 71, 62, 66, 69, 74, 59, 62, 66, 71],
    chords: [
      [52, 55, 59, 62],
      [48, 52, 55, 59],
      [50, 54, 57, 62],
      [47, 50, 54, 59],
    ],
    kickSteps: [0, 4, 8, 12],
    snareSteps: [4, 12],
    hatPattern: [2, 6, 10, 14],
    filterBase: 920,
    leadType: 'triangle',
  },
};

export class RaceAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private engineOsc1: OscillatorNode | null = null;
  private engineOsc2: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;

  private turboOsc: OscillatorNode | null = null;
  private turboGain: GainNode | null = null;

  private screechGain: GainNode | null = null;
  private screechFilter: BiquadFilterNode | null = null;

  private nitroGain: GainNode | null = null;

  private muted = false;
  private musicEnabled = true;
  private musicStation: MusicStationId = 'synthwave';
  private musicTimer: number | null = null;
  private musicStep = 0;
  private musicBar = 0;
  private initialized = false;
  private lastGear = 1;

  public unlock(muted: boolean): void {
    this.muted = muted;
    if (this.initialized) {
      if (this.ctx?.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }
      this.applyMute();
      return;
    }

    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = muted ? 0 : 0.36;
      this.masterGain.connect(this.ctx.destination);

      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = this.musicEnabled && !muted ? 0.34 : 0;
      this.musicGain.connect(this.masterGain);

      // Dual-oscillator engine synth
      this.engineFilter = this.ctx.createBiquadFilter();
      this.engineFilter.type = 'lowpass';
      this.engineFilter.frequency.value = 340;
      this.engineFilter.Q.value = 2.4;

      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.value = 0;

      this.engineOsc1 = this.ctx.createOscillator();
      this.engineOsc1.type = 'sawtooth';
      this.engineOsc1.frequency.value = 58;

      this.engineOsc2 = this.ctx.createOscillator();
      this.engineOsc2.type = 'triangle';
      this.engineOsc2.frequency.value = 116;

      this.engineOsc1.connect(this.engineFilter);
      this.engineOsc2.connect(this.engineFilter);
      this.engineFilter.connect(this.engineGain);
      this.engineGain.connect(this.masterGain);

      this.engineOsc1.start();
      this.engineOsc2.start();

      // Turbo whine
      this.turboOsc = this.ctx.createOscillator();
      this.turboOsc.type = 'sine';
      this.turboOsc.frequency.value = 600;
      this.turboGain = this.ctx.createGain();
      this.turboGain.gain.value = 0;
      this.turboOsc.connect(this.turboGain);
      this.turboGain.connect(this.masterGain);
      this.turboOsc.start();

      // Noise buffer shared for tire screech, nitro roar & music drums
      const bufferSize = this.ctx.sampleRate * 1.5;
      const noiseBuf = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const out = noiseBuf.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) out[i] = Math.random() * 2 - 1;
      this.noiseBuf = noiseBuf;

      const screechSrc = this.ctx.createBufferSource();
      screechSrc.buffer = noiseBuf;
      screechSrc.loop = true;
      this.screechFilter = this.ctx.createBiquadFilter();
      this.screechFilter.type = 'bandpass';
      this.screechFilter.frequency.value = 1450;
      this.screechFilter.Q.value = 5.5;
      this.screechGain = this.ctx.createGain();
      this.screechGain.gain.value = 0;
      screechSrc.connect(this.screechFilter);
      this.screechFilter.connect(this.screechGain);
      this.screechGain.connect(this.masterGain);
      screechSrc.start();

      const nitroSrc = this.ctx.createBufferSource();
      nitroSrc.buffer = noiseBuf;
      nitroSrc.loop = true;
      const nitroFilter = this.ctx.createBiquadFilter();
      nitroFilter.type = 'bandpass';
      nitroFilter.frequency.value = 420;
      nitroFilter.Q.value = 1.2;
      this.nitroGain = this.ctx.createGain();
      this.nitroGain.gain.value = 0;
      nitroSrc.connect(nitroFilter);
      nitroFilter.connect(this.nitroGain);
      this.nitroGain.connect(this.masterGain);
      nitroSrc.start();

      this.initialized = true;
      this.startMusicLoop();
    } catch {
      // Ignore Web Audio blocks in automated environments
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    this.applyMute();
  }

  public setMusicConfig(enabled: boolean, station: MusicStationId): void {
    const stationChanged = this.musicStation !== station;
    this.musicEnabled = enabled;
    this.musicStation = station;
    if (this.musicGain && this.ctx) {
      this.musicGain.gain.setTargetAtTime(
        this.musicEnabled && !this.muted ? 0.34 : 0,
        this.ctx.currentTime,
        0.08,
      );
    }
    if (this.initialized && stationChanged) {
      this.musicStep = 0;
      this.musicBar = 0;
      this.restartMusicLoop();
    }
  }

  private applyMute(): void {
    if (!this.masterGain || !this.ctx) return;
    this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 0.36, this.ctx.currentTime, 0.04);
    if (this.musicGain) {
      this.musicGain.gain.setTargetAtTime(
        this.musicEnabled && !this.muted ? 0.34 : 0,
        this.ctx.currentTime,
        0.06,
      );
    }
  }

  private startMusicLoop(): void {
    if (this.musicTimer !== null) return;
    const pat = MUSIC_PATTERNS[this.musicStation];
    const stepMs = (60 / pat.bpm / 4) * 1000;
    this.musicTimer = window.setInterval(() => this.triggerMusicStep(), stepMs);
  }

  private restartMusicLoop(): void {
    if (this.musicTimer !== null) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
    if (this.initialized) this.startMusicLoop();
  }

  private triggerMusicStep(): void {
    if (!this.ctx || !this.musicGain || !this.noiseBuf || this.muted || !this.musicEnabled) return;
    if (this.ctx.state !== 'running') return;

    const pat = MUSIC_PATTERNS[this.musicStation];
    const now = this.ctx.currentTime;
    const step = this.musicStep;
    const bar = this.musicBar;
    const stepSec = 60 / pat.bpm / 4;

    // 1. Punchy Kick Drum
    if (pat.kickSteps.includes(step)) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(145, now);
      osc.frequency.exponentialRampToValueAtTime(42, now + 0.14);
      g.gain.setValueAtTime(0.45, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      osc.connect(g);
      g.connect(this.musicGain);
      osc.start(now);
      osc.stop(now + 0.24);
    }

    // 2. Crisp Snare / Clap
    if (pat.snareSteps.includes(step)) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      const filt = this.ctx.createBiquadFilter();
      filt.type = 'bandpass';
      filt.frequency.value = 1850;
      filt.Q.value = 0.85;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.22, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      src.connect(filt);
      filt.connect(g);
      g.connect(this.musicGain);
      src.start(now);
      src.stop(now + 0.15);
    }

    // 3. Hi-Hat groove
    if (pat.hatPattern.includes(step)) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      const filt = this.ctx.createBiquadFilter();
      filt.type = 'highpass';
      filt.frequency.value = 7200;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(step % 4 === 2 ? 0.085 : 0.045, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
      src.connect(filt);
      filt.connect(g);
      g.connect(this.musicGain);
      src.start(now);
      src.stop(now + 0.055);
    }

    // 4. Rolling Synth Bassline (every 8th step or 16th in Eurobeat)
    if (this.musicStation === 'eurobeat' || step % 2 === 0) {
      const bNote = pat.bassNotes[(bar * 4 + Math.floor(step / 4)) % pat.bassNotes.length];
      const bOsc = this.ctx.createOscillator();
      const bFilt = this.ctx.createBiquadFilter();
      const bGain = this.ctx.createGain();
      bOsc.type = 'sawtooth';
      bOsc.frequency.setValueAtTime(midiToFreq(bNote), now);
      bFilt.type = 'lowpass';
      bFilt.frequency.setValueAtTime(pat.filterBase * 0.45, now);
      bFilt.frequency.exponentialRampToValueAtTime(140, now + stepSec * 1.4);
      bGain.gain.setValueAtTime(0.18, now);
      bGain.gain.exponentialRampToValueAtTime(0.001, now + stepSec * 1.5);
      bOsc.connect(bFilt);
      bFilt.connect(bGain);
      bGain.connect(this.musicGain);
      bOsc.start(now);
      bOsc.stop(now + stepSec * 1.6);
    }

    // 5. Lush Warm Pad Chord on beat 0 of every bar
    if (step === 0) {
      const chord = pat.chords[bar % pat.chords.length];
      const padDur = stepSec * 16;
      for (const note of chord) {
        const osc = this.ctx.createOscillator();
        const filt = this.ctx.createBiquadFilter();
        const g = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(midiToFreq(note), now);
        filt.type = 'lowpass';
        filt.frequency.value = pat.filterBase * 0.72;
        g.gain.setValueAtTime(0.001, now);
        g.gain.linearRampToValueAtTime(0.055, now + 0.14);
        g.gain.setValueAtTime(0.048, now + padDur - 0.18);
        g.gain.linearRampToValueAtTime(0.001, now + padDur);
        osc.connect(filt);
        filt.connect(g);
        g.connect(this.musicGain);
        osc.start(now);
        osc.stop(now + padDur + 0.02);
      }
    }

    // 6. Melodic Lead Arpeggio
    if (this.musicStation !== 'horizon' || step % 2 === 0) {
      const aNote = pat.arpNotes[(bar * 4 + step) % pat.arpNotes.length];
      const osc = this.ctx.createOscillator();
      const filt = this.ctx.createBiquadFilter();
      const g = this.ctx.createGain();
      osc.type = pat.leadType;
      osc.frequency.setValueAtTime(midiToFreq(aNote), now);
      filt.type = 'lowpass';
      filt.frequency.setValueAtTime(pat.filterBase * 1.6, now);
      filt.frequency.exponentialRampToValueAtTime(pat.filterBase * 0.55, now + stepSec * 1.2);
      g.gain.setValueAtTime(this.musicStation === 'eurobeat' ? 0.075 : 0.06, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + stepSec * 1.35);
      osc.connect(filt);
      filt.connect(g);
      g.connect(this.musicGain);
      osc.start(now);
      osc.stop(now + stepSec * 1.45);
    }

    this.musicStep = (step + 1) % 16;
    if (this.musicStep === 0) this.musicBar = (bar + 1) % 4;
  }

  public updateTelemetry(
    active: boolean,
    rpm: number,
    gear: number,
    slip: number,
    nitroActive: boolean,
    speedKmh: number,
  ): void {
    if (!this.initialized || !this.ctx || !this.engineGain || !this.engineOsc1 || !this.engineOsc2 || !this.engineFilter) {
      return;
    }
    const now = this.ctx.currentTime;
    if (!active) {
      this.engineGain.gain.setTargetAtTime(0, now, 0.08);
      this.turboGain?.gain.setTargetAtTime(0, now, 0.08);
      this.screechGain?.gain.setTargetAtTime(0, now, 0.08);
      this.nitroGain?.gain.setTargetAtTime(0, now, 0.08);
      return;
    }

    const rpmNorm = Math.max(0, Math.min(1.2, (rpm - 900) / 7600));
    const baseFreq = 48 + rpmNorm * 135;
    this.engineOsc1.frequency.setTargetAtTime(baseFreq, now, 0.03);
    this.engineOsc2.frequency.setTargetAtTime(baseFreq * 1.995, now, 0.03);
    this.engineFilter.frequency.setTargetAtTime(240 + rpmNorm * 1250 + (nitroActive ? 450 : 0), now, 0.04);
    this.engineGain.gain.setTargetAtTime(0.16 + rpmNorm * 0.18, now, 0.04);

    if (this.turboOsc && this.turboGain) {
      this.turboOsc.frequency.setTargetAtTime(900 + rpmNorm * 1900, now, 0.06);
      this.turboGain.gain.setTargetAtTime(speedKmh > 60 ? rpmNorm * 0.045 : 0, now, 0.08);
    }

    if (this.screechGain && this.screechFilter) {
      const screechLevel = Math.max(0, Math.min(0.22, (Math.abs(slip) - 0.18) * 0.65));
      this.screechGain.gain.setTargetAtTime(screechLevel, now, 0.05);
      this.screechFilter.frequency.setTargetAtTime(1250 + Math.min(700, speedKmh * 3), now, 0.05);
    }

    if (this.nitroGain) {
      this.nitroGain.gain.setTargetAtTime(nitroActive ? 0.24 : 0, now, 0.05);
    }

    if (gear !== this.lastGear && gear > this.lastGear && speedKmh > 35) {
      this.playShiftPop();
    }
    this.lastGear = gear;
  }

  public playShiftPop(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(150, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.09);
    g.gain.setValueAtTime(0.16, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  public playImpact(intensity: number): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(115, now);
    osc.frequency.exponentialRampToValueAtTime(28, now + 0.18);
    g.gain.setValueAtTime(Math.min(0.45, 0.12 + intensity * 0.3), now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.2);
  }

  public playCountdownBeep(isGo: boolean): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(isGo ? 880 : 440, now);
    g.gain.setValueAtTime(0.24, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + (isGo ? 0.38 : 0.18));
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + (isGo ? 0.4 : 0.2));
  }

  public playLapChime(finalFinish: boolean): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const notes = finalFinish ? [523.25, 659.25, 783.99, 1046.5] : [587.33, 880];
    notes.forEach((freq, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + idx * 0.09);
      g.gain.setValueAtTime(0.22, now + idx * 0.09);
      g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.09 + 0.35);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(now + idx * 0.09);
      osc.stop(now + idx * 0.09 + 0.38);
    });
  }

  public playRampLaunch(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(280, now);
    filter.frequency.exponentialRampToValueAtTime(1400, now + 0.28);
    filter.Q.value = 1.8;
    osc.frequency.setValueAtTime(160, now);
    osc.frequency.exponentialRampToValueAtTime(520, now + 0.28);
    g.gain.setValueAtTime(0.18, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
    osc.connect(filter);
    filter.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.36);
  }

  public playLanding(intensity: number): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(98, now);
    osc.frequency.exponentialRampToValueAtTime(24, now + 0.22);
    g.gain.setValueAtTime(Math.min(0.42, 0.16 + intensity * 0.24), now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.25);
  }

  public playBoostPad(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const freqs = [440, 660, 990];
    freqs.forEach((f, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, now + idx * 0.04);
      osc.frequency.exponentialRampToValueAtTime(f * 1.45, now + idx * 0.04 + 0.18);
      g.gain.setValueAtTime(0.18, now + idx * 0.04);
      g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.04 + 0.22);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(now + idx * 0.04);
      osc.stop(now + idx * 0.04 + 0.24);
    });
  }

  public dispose(): void {
    if (this.musicTimer !== null) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
      this.initialized = false;
    }
  }
}
