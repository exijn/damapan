/** Synthesized sound effects (Web Audio), one shared context reused for the
 * whole session so repeated hits don't spin up a new AudioContext per sound. */
export class GameFeelAudio {
  private ctx: AudioContext | null = null;
  private muted = false;
  private volume = 0.6;

  setMuted(muted: boolean): void { this.muted = muted; }
  /** Master volume, 0..1. Applied as a multiplier on every sound's peak gain. */
  setVolume(volume: number): void { this.volume = Math.max(0, Math.min(1, volume)); }

  private ensureContext(): AudioContext | null {
    if (this.muted || this.volume <= 0) return null;
    if (!this.ctx) {
      try { this.ctx = new AudioContext(); } catch { return null; }
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
    return this.ctx;
  }

  private tone(freq: number, startOffset: number, duration: number, peakGain: number, type: OscillatorType, detune = 0): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    osc.detune.value = detune;
    const t0 = ctx.currentTime + startOffset;
    const peak = peakGain * this.volume;
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0005, peak), t0 + Math.min(0.012, duration * 0.25));
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + duration + 0.02);
  }

  /** Short filtered-noise burst -- used for cushion thuds and the deflated miss sound. */
  private noiseBurst(startOffset: number, duration: number, peakGain: number, filterFreq: number): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t0 = ctx.currentTime + startOffset;
    const length = Math.max(1, Math.floor(ctx.sampleRate * duration));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = filterFreq;
    const gain = ctx.createGain();
    const peak = peakGain * this.volume;
    gain.gain.setValueAtTime(Math.max(0.0005, peak), t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    source.connect(filter).connect(gain).connect(ctx.destination);
    source.start(t0);
    source.stop(t0 + duration + 0.02);
  }

  /** Ball-ball click, pitch/volume scaled by impact speed (m/s); a few random
   * variations so repeated hits don't sound identical. */
  ballHit(speed: number): void {
    const strength = Math.min(1, speed / 6);
    const baseFreq = 1400 + Math.random() * 500 - strength * 250;
    this.tone(baseFreq, 0, 0.05 + strength * 0.02, 0.05 + strength * 0.16, 'triangle', (Math.random() - 0.5) * 30);
  }

  /** Cushion thud, scaled by impact speed. */
  cushionHit(speed: number): void {
    const strength = Math.min(1, speed / 5);
    this.noiseBurst(0, 0.07 + strength * 0.05, 0.04 + strength * 0.12, 450 + strength * 400);
    this.tone(110 + strength * 40, 0, 0.09, 0.03 + strength * 0.07, 'sine');
  }

  /** Scoring fanfare; `comboStep` (0-based) escalates pitch a little each streak. */
  score(comboStep: number): void {
    const lift = Math.min(comboStep, 4) * 1.5;
    const notes = [392, 523, 659, 784];
    notes.forEach((freq, i) => this.tone(freq * Math.pow(2, lift / 12), i * 0.08, 0.16, 0.06, 'sine'));
  }

  /** Short, light "deflated" sound for a miss/foul -- not mocking, just a soft cue. */
  miss(): void {
    this.tone(260, 0, 0.14, 0.035, 'sine');
    this.tone(180, 0.07, 0.18, 0.03, 'sine');
  }

  /** Sharp knock for the cue striking the cue ball, scaled by shot power (0..1). */
  cueStrike(power: number): void {
    const strength = Math.max(0, Math.min(1, power));
    this.tone(820 - strength * 120, 0, 0.045 + strength * 0.015, 0.05 + strength * 0.12, 'square', (Math.random() - 0.5) * 15);
    this.noiseBurst(0, 0.03, 0.02 + strength * 0.05, 2200);
  }

  /** Low descending "uh-oh" pair for the cloth-tear event. */
  clothTear(): void {
    this.noiseBurst(0, 0.1, 0.05, 900);
    this.tone(196, 0, 0.22, 0.05, 'sawtooth');
    this.tone(120, 0.16, 0.28, 0.045, 'sawtooth');
  }

  dispose(): void {
    if (this.ctx) { void this.ctx.close(); this.ctx = null; }
  }
}
