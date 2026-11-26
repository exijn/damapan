/** Procedurally generated background music -- a bright, playful, rhythmic loop
 * synthesized entirely with Web Audio (same approach as audio.ts's SFX: pure
 * oscillators and filtered noise shaped by envelopes, nothing sampled or
 * recorded). There are no external audio assets anywhere in this module and
 * nothing is derived from any other game's music, so there is no licensing
 * question to track -- this is an original, generated composition.
 *
 * Source/rights: 100% synthesized in this file at runtime. No third-party
 * samples, loops, or recordings are used or referenced.
 *
 * Musical brief: upbeat I-V-vi-IV pop progression in C major (the same
 * progression behind countless bright, casual pop songs), a light syncopated
 * pluck melody, a soft kick+bass on the 1-and-3 backbeat, and a quiet bright
 * hi-hat-style noise tick on the off-beats -- a clear but unobtrusive groove,
 * not an ambient drone. Everything is short/staccato (the kick decays in
 * ~120ms, plucks in under 300ms) so nothing sustains into the next hit or
 * across the loop seam, which keeps it rhythmic rather than washy and makes
 * the loop point click-free without needing a long crossfade. */

const BPM = 120;
const BEAT = 60 / BPM; // 0.5s
const BAR = BEAT * 4; // 2s
const BARS_PER_CHORD = 2;
const CHORD_SPAN = BAR * BARS_PER_CHORD; // 4s
// I - V - vi - IV in C major: the classic bright/casual pop progression.
const CHORDS = [
  { triad: [130.81, 164.81, 196.0], melody: [523.25, 587.33, 659.25, 783.99] }, // C
  { triad: [196.0, 246.94, 293.66], melody: [587.33, 659.25, 783.99, 659.25] }, // G
  { triad: [220.0, 261.63, 329.63], melody: [440.0, 523.25, 659.25, 523.25] }, // Am
  { triad: [174.61, 220.0, 261.63], melody: [523.25, 587.33, 698.46, 587.33] }, // F
];
const LOOP_SECONDS = CHORD_SPAN * CHORDS.length; // 16s, 8 bars total

function pluck(ctx: OfflineAudioContext, dest: AudioNode, t0: number, freq: number, peak: number, duration: number, type: OscillatorType = 'triangle'): void {
  const osc = ctx.createOscillator();
  osc.type = type;
  osc.frequency.value = freq;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.exponentialRampToValueAtTime(peak, t0 + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
  osc.connect(gain).connect(dest);
  osc.start(t0);
  osc.stop(t0 + duration + 0.02);
}

function kick(ctx: OfflineAudioContext, dest: AudioNode, t0: number): void {
  const osc = ctx.createOscillator();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(95, t0);
  osc.frequency.exponentialRampToValueAtTime(52, t0 + 0.09);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.09, t0);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.13);
  osc.connect(gain).connect(dest);
  osc.start(t0);
  osc.stop(t0 + 0.15);
}

function hat(ctx: OfflineAudioContext, dest: AudioNode, t0: number): void {
  const length = Math.max(1, Math.floor(ctx.sampleRate * 0.04));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = 'highpass';
  filter.frequency.value = 6500;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.028, t0);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.04);
  source.connect(filter).connect(gain).connect(dest);
  source.start(t0);
  source.stop(t0 + 0.05);
}

function renderLoopBuffer(ctx: OfflineAudioContext): void {
  const master = ctx.createGain();
  master.gain.value = 1;
  master.connect(ctx.destination);

  CHORDS.forEach((chord, chordIndex) => {
    const chordT0 = chordIndex * CHORD_SPAN;
    for (let bar = 0; bar < BARS_PER_CHORD; bar++) {
      const barT0 = chordT0 + bar * BAR;
      // Chord stab on the downbeat -- short and bright, not a sustained pad.
      chord.triad.forEach((freq, voice) => pluck(ctx, master, barT0, freq, 0.045, 0.3, voice === 0 ? 'triangle' : 'sine'));
      // Backbeat: soft kick + bass root on beats 1 and 3.
      [0, BEAT * 2].forEach((beatOffset) => {
        kick(ctx, master, barT0 + beatOffset);
        pluck(ctx, master, barT0 + beatOffset, chord.triad[0] / 2, 0.07, 0.22, 'triangle');
      });
      // Bright, quiet off-beat tick -- the "clear but unobtrusive beat".
      [0.5, 1.5, 2.5, 3.5].forEach((eighthBeat) => hat(ctx, master, barT0 + eighthBeat * BEAT));
      // Syncopated playful melody, one note per off-beat eighth.
      [0.5, 1.5, 2.5, 3.5].forEach((eighthBeat, i) => pluck(ctx, master, barT0 + eighthBeat * BEAT, chord.melody[i], 0.04, 0.2, 'triangle'));
    }
  });
}

export class BackgroundMusic {
  private ctx: AudioContext | null = null;
  private buffer: AudioBuffer | null = null;
  private bufferPromise: Promise<AudioBuffer> | null = null;
  private source: AudioBufferSourceNode | null = null;
  private masterGain: GainNode | null = null;
  private muted = false;
  private volume = 0.2;
  private wantsPlaying = false;

  setMuted(muted: boolean): void {
    this.muted = muted;
    this.applyGain();
  }

  setVolume(volume: number): void {
    this.volume = Math.max(0, Math.min(1, volume));
    this.applyGain();
  }

  private applyGain(): void {
    if (!this.ctx || !this.masterGain) return;
    const target = this.muted ? 0 : this.volume;
    this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.4);
  }

  /** Request the loop start playing (idempotent). Safe to call before a user
   * gesture has happened -- it just won't audibly start until the browser
   * allows an AudioContext to run (callers gate on hasUserGesture()). */
  play(): void {
    this.wantsPlaying = true;
    void this.ensureStarted();
  }

  /** Request the loop stop (idempotent, fades out rather than cutting). */
  stop(): void {
    this.wantsPlaying = false;
    if (this.source && this.ctx && this.masterGain) {
      this.masterGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.4);
      const source = this.source;
      this.source = null;
      window.setTimeout(() => { try { source.stop(); } catch { /* already stopped */ } }, 600);
    }
  }

  private async ensureStarted(): Promise<void> {
    if (this.source || !this.wantsPlaying) return;
    if (!this.ctx) {
      try { this.ctx = new AudioContext(); } catch { return; }
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
    if (!this.buffer) {
      if (!this.bufferPromise) this.bufferPromise = this.renderBuffer();
      this.buffer = await this.bufferPromise;
    }
    // A play() request may have been superseded by a stop() while the buffer
    // was rendering (async) -- don't start a loop nobody wants anymore.
    if (!this.wantsPlaying || !this.ctx) return;
    const source = this.ctx.createBufferSource();
    source.buffer = this.buffer;
    source.loop = true;
    const gain = this.ctx.createGain();
    gain.gain.value = 0;
    source.connect(gain).connect(this.ctx.destination);
    source.start();
    this.source = source;
    this.masterGain = gain;
    this.applyGain();
  }

  private async renderBuffer(): Promise<AudioBuffer> {
    const sampleRate = 44100;
    const offline = new OfflineAudioContext(1, sampleRate * LOOP_SECONDS, sampleRate);
    renderLoopBuffer(offline);
    return offline.startRendering();
  }

  dispose(): void {
    this.wantsPlaying = false;
    if (this.source) { try { this.source.stop(); } catch { /* already stopped */ } this.source = null; }
    if (this.ctx) { void this.ctx.close(); this.ctx = null; }
  }
}
