import { Color3, Scene } from '@babylonjs/core';
import type { PhysicsEvent } from '../../game/physics';
import type { ShotOutcome } from '../../game/types';
import { GameFeelAudio } from './audio';
import { GameFeelParticles } from './particles';
import { BallTrails } from './trails';
import type { GameFeelSettings } from './settings';

const BALL_COLORS: Record<string, Color3> = {
  white: new Color3(0.95, 0.95, 0.92),
  yellow: new Color3(0.95, 0.78, 0.1),
  red1: new Color3(0.85, 0.2, 0.2),
  red2: new Color3(0.85, 0.2, 0.2),
};
function colorFor(id: string): Color3 { return BALL_COLORS[id] ?? new Color3(1, 1, 1); }

// Impact-speed thresholds (m/s) below which an effect is skipped or damped --
// avoids visual/audio noise from a stream of tiny taps.
const BALL_HIT_MIN_SPEED = 0.12;
const CUSHION_HIT_MIN_SPEED = 0.12;
const HIT_STOP_SPEED = 3.2; // ball-ball closing speed that triggers hit-stop + shake
const HIT_STOP_MS = 50;
const SCORE_SLOWMO_SCALE = 0.3;
const SCORE_SLOWMO_MS = 420;
const NEAR_MISS_GAP = 0.012; // metres, "아깝다" threshold (~1cm plus a little slack)

export interface CushionPopup { id: number; x: number; y: number; text: string; createdAt: number; }
export interface ScoreCaption { key: number; text: string; combo: number; }
export interface SpecialLabel { key: number; text: string; }

interface IntensityProfile { particlePool: number; trailPool: number; trailsEnabled: boolean; shakeMul: number; }
const PROFILES: Record<GameFeelSettings['intensity'], IntensityProfile> = {
  off: { particlePool: 0, trailPool: 0, trailsEnabled: false, shakeMul: 0 },
  normal: { particlePool: 1, trailPool: 10, trailsEnabled: true, shakeMul: 0.7 },
  fancy: { particlePool: 1.8, trailPool: 18, trailsEnabled: true, shakeMul: 1 },
};

export class GameFeelController {
  private audio = new GameFeelAudio();
  private particles: GameFeelParticles | null = null;
  private trails: BallTrails | null = null;
  private settings: GameFeelSettings;
  private profile: IntensityProfile;
  private suppressed = false;

  private timeScaleValue = 1;
  private timeScaleUntil = 0;
  private shakeMagnitude = 0;
  private shakeUntil = 0;
  private popupSerial = 0;
  private captionSerial = 0;

  private cushionPopups: CushionPopup[] = [];
  private scoreCaption: ScoreCaption | null = null;
  private specialLabel: SpecialLabel | null = null;
  private comboCount = 0;

  // per-shot tracking (reset in onShotStart)
  private shooterCueBallId = '';
  private cueCushionCount = 0;
  private firstEventKind: 'ball' | 'cushion' | null = null;
  private pairsHit = new Set<string>();
  private kissDetected = false;
  private scene: Scene;
  private ballRadius: number;

  constructor(scene: Scene, ballRadius: number, settings: GameFeelSettings) {
    this.scene = scene;
    this.ballRadius = ballRadius;
    this.settings = settings;
    this.profile = PROFILES[settings.intensity];
    this.audio.setMuted(settings.intensity === 'off' || settings.muted);
    this.audio.setVolume(settings.volume);
    this.rebuild();
  }

  private rebuild(): void {
    this.particles?.dispose();
    this.trails?.dispose();
    this.particles = this.profile.particlePool > 0 ? new GameFeelParticles(this.scene, this.profile.particlePool) : null;
    this.trails = this.profile.trailsEnabled ? new BallTrails(this.scene, this.ballRadius, this.profile.trailPool) : null;
  }

  updateSettings(settings: GameFeelSettings): void {
    const intensityChanged = settings.intensity !== this.settings.intensity;
    this.settings = settings;
    this.audio.setMuted(settings.intensity === 'off' || settings.muted);
    this.audio.setVolume(settings.volume);
    if (intensityChanged) { this.profile = PROFILES[settings.intensity]; this.rebuild(); }
  }

  setSuppressed(value: boolean): void { this.suppressed = value; }

  onShotStart(shooterCueBallId: string): void {
    this.shooterCueBallId = shooterCueBallId;
    this.cueCushionCount = 0;
    this.firstEventKind = null;
    this.pairsHit.clear();
    this.kissDetected = false;
    this.specialLabel = null;
  }

  /** Call every frame with whatever new physics events arrived (local step()
   * consumption, or the snapshot's `events` field online). Both clients
   * receive the identical event list, so effects stay in sync. */
  handlePhysicsEvents(events: PhysicsEvent[], now: number): void {
    if (this.settings.intensity === 'off' || this.suppressed) {
      // Still track for special-shot labels even with FX off, cheap bookkeeping.
      for (const ev of events) this.trackEvent(ev);
      return;
    }
    for (const ev of events) {
      this.trackEvent(ev);
      if (ev.type === 'ball-ball') this.fireBallHit(ev, now);
      else this.fireCushionHit(ev, now);
    }
  }

  private trackEvent(ev: PhysicsEvent): void {
    if (ev.type === 'ball-ball') {
      const key = [ev.a, ev.b].sort().join(':');
      if (this.pairsHit.has(key)) this.kissDetected = true;
      this.pairsHit.add(key);
      if (this.firstEventKind === null && (ev.a === this.shooterCueBallId || ev.b === this.shooterCueBallId)) this.firstEventKind = 'ball';
    } else {
      if (ev.ball === this.shooterCueBallId) {
        this.cueCushionCount += 1;
        if (this.firstEventKind === null) this.firstEventKind = 'cushion';
      }
    }
  }

  private fireBallHit(ev: Extract<PhysicsEvent, { type: 'ball-ball' }>, now: number): void {
    if (ev.speed < BALL_HIT_MIN_SPEED) return;
    const strength = Math.min(1, ev.speed / 5);
    this.particles?.ringAt(ev.x, ev.y, new Color3(1, 0.92, 0.6), 0.05 + strength * 0.22, 0.22 + strength * 0.1, now);
    if (strength > 0.25) this.particles?.sparksAt(ev.x, ev.y);
    this.audio.ballHit(ev.speed);
    if (ev.speed >= HIT_STOP_SPEED) {
      this.timeScaleValue = 0.02;
      this.timeScaleUntil = now + HIT_STOP_MS;
      if (this.settings.screenShake) {
        this.shakeMagnitude = Math.min(0.015, 0.004 + strength * 0.01) * this.profile.shakeMul;
        this.shakeUntil = now + 160;
      }
    }
  }

  private fireCushionHit(ev: Extract<PhysicsEvent, { type: 'cushion' }>, now: number): void {
    if (ev.speed < CUSHION_HIT_MIN_SPEED) return;
    const strength = Math.min(1, ev.speed / 4.5);
    this.particles?.ringAt(ev.x, ev.y, new Color3(0.6, 0.78, 1), 0.04 + strength * 0.14, 0.18 + strength * 0.08, now);
    if (strength > 0.3) this.particles?.dustAt(ev.x, ev.y);
    this.audio.cushionHit(ev.speed);
    if (ev.ball === this.shooterCueBallId) {
      this.cushionPopups.push({ id: ++this.popupSerial, x: ev.x, y: ev.y, text: String(this.cueCushionCount), createdAt: now });
    }
  }

  /** Call when `lastOutcome` changes (score/foul/miss/finish-win). `at` is the
   * scoring ball's current table position, used to place the sparkle burst. */
  onOutcome(outcome: ShotOutcome | null, closestApproach: { ballId: string; gap: number } | null, at: { x: number; y: number }): void {
    if (!outcome) return;
    const now = performance.now();
    if (outcome.kind === 'score' || outcome.kind === 'finish-win') {
      this.comboCount += 1;
      if (this.settings.intensity !== 'off' && !this.suppressed) {
        this.timeScaleValue = SCORE_SLOWMO_SCALE;
        this.timeScaleUntil = now + SCORE_SLOWMO_MS;
        this.audio.score(this.comboCount - 1);
        this.particles?.sparkleAt(at.x, at.y);
      }
      const comboText = this.comboCount >= 2 ? ` · ${this.comboCount}연속!` : '';
      this.scoreCaption = { key: ++this.captionSerial, text: `득점!${comboText}`, combo: this.comboCount };
    } else {
      this.comboCount = 0;
      if (this.settings.intensity !== 'off' && !this.suppressed) this.audio.miss();
    }

    // Special-shot labels, evaluated once per resolved shot.
    if (outcome.kind === 'score' || outcome.kind === 'finish-win') {
      if (this.cueCushionCount >= 5) this.specialLabel = { key: ++this.captionSerial, text: '대회전급!' };
      else if (this.kissDetected) this.specialLabel = { key: ++this.captionSerial, text: '키스' };
    } else if (outcome.kind === 'miss') {
      if (this.firstEventKind === 'cushion') this.specialLabel = { key: ++this.captionSerial, text: '빈쿠션' };
      else if (this.kissDetected) this.specialLabel = { key: ++this.captionSerial, text: '키스' };
      else if (closestApproach && closestApproach.gap > 0 && closestApproach.gap <= NEAR_MISS_GAP) {
        this.specialLabel = { key: ++this.captionSerial, text: '아깝다!' };
      }
    }
  }

  updateTrails(balls: { id: string; x: number; y: number; height: number; vx: number; vy: number }[], now: number): void {
    if (!this.trails || this.suppressed) return;
    this.trails.update(
      balls.map((b) => ({ id: b.id, x: b.x, y: b.y, height: b.height, speed: Math.hypot(b.vx, b.vy), color: colorFor(b.id) })),
      now / 1000,
    );
  }

  /** Decays shake/time-dilation and ages particle pools. Call once per frame. */
  tick(now: number): void {
    this.particles?.tick(now);
    if (now >= this.timeScaleUntil) this.timeScaleValue = 1;
    if (now >= this.shakeUntil) this.shakeMagnitude = 0;
    // Cushion-counter popups live ~900ms.
    this.cushionPopups = this.cushionPopups.filter((p) => now - p.createdAt < 900);
  }

  get timeScale(): number { return this.suppressed ? 1 : this.timeScaleValue; }

  /** A small random camera offset while shake is active, decaying to zero. */
  getCameraShakeOffset(now: number): { x: number; y: number; z: number } {
    if (this.shakeMagnitude <= 0 || now >= this.shakeUntil || this.suppressed) return { x: 0, y: 0, z: 0 };
    const remaining = Math.max(0, (this.shakeUntil - now) / 160);
    const m = this.shakeMagnitude * remaining;
    return { x: (Math.random() - 0.5) * m, y: (Math.random() - 0.5) * m * 0.6, z: (Math.random() - 0.5) * m };
  }

  getCushionPopups(): CushionPopup[] { return this.cushionPopups; }
  getScoreCaption(): ScoreCaption | null { return this.scoreCaption; }
  getSpecialLabel(): SpecialLabel | null { return this.specialLabel; }
  clearScoreCaption(): void { this.scoreCaption = null; }
  clearSpecialLabel(): void { this.specialLabel = null; }

  dispose(): void {
    this.particles?.dispose();
    this.trails?.dispose();
    this.audio.dispose();
  }
}
