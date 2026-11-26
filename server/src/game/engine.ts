import { createFourBallBreak, generateBreakPositions } from './breakSetup';
import { JUMP_LAUNCH_SPEED, MAX_SHOT_SIM_SECONDS } from './constants';
import { cueStrikeSpeed, elevationSpinFactor } from './cueStrike';
import { createBall, forceSettle, isMoving, stepPhysics, type Ball, type PhysicsEvent } from './physics';
import { impactPoint, tableImpactPoint } from './impactPoint';
import { TABLE_SPECS } from './tableSpec';
import { evaluateFourBallShot, evaluateThreeCushionShot } from './rules';
import type { GameMode, MatchResult, PlayerConfig, PlayerRuntime, PracticeResult, ShotInput, ShotOutcome } from './types';
import { fromAngle, scale } from './vec2';

const WHITE = 'white';
const YELLOW = 'yellow';
const RED1 = 'red1';
const RED2 = 'red2';

/** Everything `shoot()` does to launch the cue ball, pulled out standalone so
 * the aim-preview simulation (client-only) can run the exact same shot
 * creation -- same squirt, same spin formulas, same constants -- instead of
 * a separate approximation that could drift from the real shot. */
export function strikeCueBall(cue: Ball, input: ShotInput): void {
  const elevation = input.mode === 'masse' ? 75 * Math.PI / 180 : 0;
  const spinTop = Math.max(-1, Math.min(1, input.spinTop));
  const spinSide = Math.max(-1, Math.min(1, input.spinSide));
  const spinAxisFactor = elevationSpinFactor(elevation);
  if (input.mode === 'masse') {
    const point = tableImpactPoint(spinTop, spinSide, cue.radius);
    const strike = cueStrikeSpeed(input.power, point.z, point.x, cue.radius, cue.mass);
    const dir = fromAngle(input.angleRad);
    // Delta from a top-center hit: I = 2/5 mr² and Δω = (r × J)/I.
    // The horizontal axes are fixed to the table; the cue's aim determines J.
    const horizontal = strike.ballSpeed * Math.cos(elevation);
    const downward = -strike.ballSpeed * Math.sin(elevation);
    const heightDelta = point.y - cue.radius;
    const torque = 2.5 / (cue.radius * cue.radius);
    cue.angular = {
      x: torque * (heightDelta * horizontal * dir.y - point.z * downward),
      y: spinAxisFactor * torque * (point.z * horizontal * dir.x - point.x * horizontal * dir.y),
      z: torque * (point.x * downward - heightDelta * horizontal * dir.x),
    };
    cue.vel = scale(dir, horizontal);
  } else {
    const point = impactPoint(spinTop, spinSide, cue.radius);
    const strike = cueStrikeSpeed(input.power, point.vertical, point.lateral, cue.radius, cue.mass);
    // Squirt bends the cue ball's actual path off the aim line, opposite
    // the side spin it imparts (Alciatore's end-mass model). squirtAngle
    // already carries the lateral offset's sign.
    const dir = fromAngle(input.angleRad - strike.squirtAngle);
    // r x J / I with the verified cue-relative tip-coordinate sign (a
    // right-side hit gives positive yaw); a center hit (vertical=lateral=0)
    // carries zero spin, as real impact dynamics require.
    const spinCoeff = 2.5 * strike.ballSpeed / (cue.radius * cue.radius) * spinAxisFactor;
    cue.angular = {
      x: dir.y * spinCoeff * point.vertical,
      y: spinCoeff * point.lateral,
      z: -dir.x * spinCoeff * point.vertical,
    };
    cue.vel = scale(dir, strike.ballSpeed);
  }
  cue.state = 'sliding';
  cue.spin = { top: spinTop, side: spinSide };
  // A masse/dig shot also hops the cue ball briefly, clearing rails and
  // other balls in its path until it lands and resumes normal contact.
  cue.height = 0;
  cue.heightVel = input.mode === 'masse' ? Math.max(0.05, Math.min(1, input.power)) * JUMP_LAUNCH_SPEED : 0;
}

export class BilliardsEngine {
  mode: GameMode;
  players: PlayerRuntime[];
  practice = false;
  backPenalty = false;
  private opening = false;
  turnIndex = 0;
  /** Cue ball color belongs to the ACTIVE TURN, not to a player -- it starts
   * 'white' for the very first turn (after the break settles) and advances
   * exactly once per real turn transfer (miss/foul/timeout/forfeit-skip),
   * even when a transfer skips over one or more forfeited players. A
   * scoring shot that keeps the turn does not advance it. Only meaningful
   * for the non-practice (online, multi-player) path -- solo practice keeps
   * its own independent per-attempt cueBallId swap on `PlayerRuntime`. */
  activeCueColor: string = WHITE;
  balls: Ball[] = [];
  moving = false;
  elapsed = 0;
  private events: PhysicsEvent[] = [];
  private eventCursor = 0;
  winnerIndex: number | null = null;
  lastOutcome: ShotOutcome | null = null;
  result: MatchResult | null = null;
  practiceResult: PracticeResult | null = null;
  tear: { x: number; y: number; serial: number } | null = null;
  private tearSerial = 0;
  /** Closest the shooter's cue ball came to each ball it needs to contact
   * this shot, tracked every physics tick (never alters physics, purely
   * observational) so a near-miss can be labeled ("아깝다") accurately even
   * though snapshots/frames sample far more coarsely than the 240Hz physics. */
  private closestApproach: { ballId: string; gap: number } | null = null;

  constructor(mode: GameMode, p0: PlayerConfig, p1?: PlayerConfig, extra: PlayerConfig[] = [], backPenalty = false) {
    this.mode = mode;
    this.practice = !p1;
    this.backPenalty = !this.practice && mode === 'fourball' && backPenalty;
    this.players = [p0, ...(p1 ? [p1, ...extra] : [])].map((config, i) => ({
      config, score: 0, everScored: false, cueBallId: i % 2 === 0 ? WHITE : YELLOW, reachedTarget: false, won: false, forfeited: false, forfeitReason: null,
    }));
    this.setupBreak();
  }

  /** Opening motion is never scored. Online rooms simulate it only on the server. */
  setupBreak(): void {
    if (this.mode === 'fourball') {
      this.balls = createFourBallBreak(TABLE_SPECS.fourball);
    } else {
      const spec = TABLE_SPECS.threecushion;
      const [posA, posB] = generateBreakPositions(spec);
      this.balls = [createBall(WHITE, posA, spec.ballRadius, spec.ballMass), createBall(YELLOW, posB, spec.ballRadius, spec.ballMass), createBall(RED1, {x:0,y:0}, spec.ballRadius, spec.ballMass)];
    }
    this.opening = this.mode === 'fourball';
    this.events = []; this.eventCursor = 0;
    this.moving = this.opening;
    this.elapsed = 0;
  }

  /** True while the four-ball opening roll is still in flight (before the first real turn). */
  get isOpeningBreak(): boolean {
    return this.opening;
  }

  getCurrentPlayer(): PlayerRuntime {
    return this.players[this.turnIndex];
  }

  getOpponent(): PlayerRuntime {
    return this.players[this.turnIndex === 0 ? 1 : 0];
  }

  getBall(id: string): Ball {
    const b = this.balls.find((b) => b.id === id);
    if (!b) throw new Error(`ball ${id} not found`);
    return b;
  }

  canShoot(): boolean {
    return !this.moving && this.winnerIndex === null && (!this.tear || !this.practice) && !this.getCurrentPlayer().forfeited;
  }

  /** An explicit massé stroke is the only shot eligible for the cloth event. */
  static isDigShot(input: ShotInput): boolean {
    return input?.mode === 'masse';
  }

  private advanceTurn(): void {
    for (let next = 1; next <= this.players.length; next++) {
      const index = (this.turnIndex + next) % this.players.length;
      if (!this.players[index].forfeited) {
        this.turnIndex = index;
        // One real turn transfer = exactly one color flip, even when this
        // same call skipped past several forfeited players to get here.
        if (!this.practice) {
          this.activeCueColor = this.activeCueColor === WHITE ? YELLOW : WHITE;
          this.players[index].cueBallId = this.activeCueColor;
        }
        return;
      }
    }
  }

  /** Room timeout: the stationary balls and every player's score stay unchanged. */
  timeoutTurn(): boolean {
    if (!this.canShoot() || this.practice) return false;
    const name = this.getCurrentPlayer().config.name;
    this.advanceTurn();
    this.lastOutcome = { kind: 'miss', message: `${name} 시간 초과 · 다음 차례` };
    return true;
  }

  private finish(reason: MatchResult['reason'], winnerIndex: number): void {
    if (this.result) return;
    this.moving = false;
    this.winnerIndex = winnerIndex;
    this.players[winnerIndex].won = true;
    this.result = { reason, winnerIndex, forfeitedIndexes: this.players.flatMap((player, index) => player.forfeited ? [index] : []), forfeitReasons: this.players.map(player => player.forfeitReason), scores: this.players.map(player => player.score), names: this.players.map(player => player.config.name) };
  }

  forfeitPlayer(index: number, reason: 'cloth-tear' | 'quit'): void {
    if (this.result || !this.players[index] || this.players[index].forfeited) return;
    this.players[index].forfeited = true;
    this.players[index].forfeitReason = reason;
    // A departing spectator must not cancel another player's in-flight shot.
    if (this.turnIndex === index) this.moving = false;
    this.lastOutcome = { kind: reason === 'cloth-tear' ? 'cloth-tear' : 'miss', message: reason === 'cloth-tear' ? `${this.players[index].config.name} 천 파손 · 몰수패` : `${this.players[index].config.name} 기권` };
    const remaining = this.players.flatMap((player, i) => player.forfeited ? [] : [i]);
    if (remaining.length === 1) this.finish(reason, remaining[0]);
    else if (this.turnIndex === index) this.advanceTurn();
  }

  /** Cushion contacts the current shooter's cue ball has made so far in the shot still in flight. */
  getLiveCushionCount(): number {
    if (!this.moving) return 0;
    const cueBallId = this.practice ? this.getCurrentPlayer().cueBallId : this.activeCueColor;
    let count = 0;
    for (const ev of this.events) {
      if (ev.type === 'cushion' && ev.ball === cueBallId) count += 1;
    }
    return count;
  }

  /** Physics events (ball-ball/cushion) since the last call. Purely for
   * client-side presentational effects (hit sparks, cushion thuds, special
   * shot labels) -- never affects physics state. Safe to call every frame. */
  consumeNewEvents(): PhysicsEvent[] {
    const fresh = this.events.slice(this.eventCursor);
    this.eventCursor = this.events.length;
    return fresh;
  }

  /** Smallest surface-to-surface gap the shooter's cue ball has come to any
   * ball it still needs to contact this shot, and which ball that was.
   * Null until the shot is moving. Used for the "아깝다" near-miss label. */
  getClosestApproach(): { ballId: string; gap: number } | null {
    return this.closestApproach;
  }

  shoot(input: ShotInput, tear = false): boolean {
    if (!this.canShoot()) return false;
    if (!input || ![input.angleRad, input.power, input.spinTop, input.spinSide].every(Number.isFinite) || (input.mode !== undefined && input.mode !== 'normal' && input.mode !== 'masse')) return false;
    const cue = this.getBall(this.practice ? this.getCurrentPlayer().cueBallId : this.activeCueColor);
    if (tear && BilliardsEngine.isDigShot(input)) {
      this.tear = { x: cue.pos.x, y: cue.pos.y, serial: ++this.tearSerial };
      if (this.practice) {
        this.lastOutcome = {kind:'cloth-tear', message:'천이 찢어졌습니다 · 연습이 종료됐습니다'};
        this.practiceResult = {reason:'cloth-tear', score:this.players[0].score, cueBallId:cue.id, name:this.players[0].config.name};
      }
      else this.forfeitPlayer(this.turnIndex, 'cloth-tear');
      return true;
    }
    strikeCueBall(cue, input);
    this.tear = null;
    this.closestApproach = null;
    this.events = []; this.eventCursor = 0;
    this.elapsed = 0;
    this.moving = true;
    this.lastOutcome = null;
    return true;
  }

  /** Advance physics by dt seconds. Returns true if a shot just resolved this call. */
  step(dt: number): boolean {
    if (!this.moving || this.tear) return false;
    stepPhysics(this.balls, dt, this.elapsed, this.events, TABLE_SPECS[this.mode]);
    this.elapsed += dt;
    if (this.elapsed > MAX_SHOT_SIM_SECONDS) forceSettle(this.balls);
    if (!this.opening) {
      const player = this.getCurrentPlayer();
      const shooterCueId = this.practice ? player.cueBallId : this.activeCueColor;
      const cue = this.getBall(shooterCueId);
      const targetIds = this.mode === 'fourball' ? [RED1, RED2] : [shooterCueId === WHITE ? YELLOW : WHITE, RED1];
      for (const targetId of targetIds) {
        if (targetId === shooterCueId) continue;
        const target = this.getBall(targetId);
        const gap = Math.hypot(cue.pos.x - target.pos.x, cue.pos.y - target.pos.y) - (cue.radius + target.radius);
        if (!this.closestApproach || gap < this.closestApproach.gap) this.closestApproach = { ballId: targetId, gap };
      }
    }
    if (!isMoving(this.balls)) {
      this.moving = false;
      if (this.opening) { this.opening = false; this.events = []; this.eventCursor = 0; return true; }
      this.resolveShot();
      return true;
    }
    return false;
  }

  private resolveShot(): void {
    const player = this.getCurrentPlayer();
    // Online: color belongs to the turn (activeCueColor), not the player.
    // Practice: the solo shooter's own cueBallId still drives it directly.
    const shooterCue = this.practice ? player.cueBallId : this.activeCueColor;
    const oppositeCue = shooterCue === WHITE ? YELLOW : WHITE;

    if (this.mode === 'fourball') {
      const result = evaluateFourBallShot(this.events, shooterCue, oppositeCue, [RED1, RED2]);
      if (result.foul) {
        const deduction = this.backPenalty && !player.everScored ? -1 : 0;
        player.score += deduction;
        if (this.practice) player.cueBallId = oppositeCue;
        this.lastOutcome = { kind: 'foul', scoreDelta: deduction, message: `${player.config.name} 파울${deduction ? ' · -1' : ''}${this.practice ? ` · 다음은 ${oppositeCue === WHITE ? '흰' : '노란'} 수구` : ' · 턴 교대'}` };
        if (!this.practice) this.advanceTurn();
      } else if (result.scored) {
        player.score += 1;
        player.everScored = true;
        if (player.score >= player.config.targetScore) {
          player.reachedTarget = true;
          if (result.cushionCount >= player.config.finishCushionMin) {
            this.finish('target-score', this.turnIndex);
            this.lastOutcome = { kind: 'finish-win', message: `${player.config.name} 마무리 성공! 승리!` };
            return;
          }
          this.lastOutcome = {
            kind: 'score',
            message: `${player.config.name} 득점 (${player.score}) - 다마 도달, 마무리 조건(쿠션 ${player.config.finishCushionMin}+) 필요`,
          };
        } else {
          this.lastOutcome = { kind: 'score', message: `${player.config.name} 득점! (${player.score}/${player.config.targetScore})` };
        }
        // scoring keeps the turn
      } else {
        if (this.practice) player.cueBallId = oppositeCue;
        this.lastOutcome = { kind: 'miss', message: `${player.config.name} 미스${this.practice ? ' · 계속 연습' : ' - 턴 교대'}` };
        this.advanceTurn();
      }
    } else {
      const targets: [string, string] = [oppositeCue, RED1];
      const result = evaluateThreeCushionShot(this.events, shooterCue, targets);
      if (result.foul) {
        if (this.practice) player.cueBallId = oppositeCue;
        this.lastOutcome = { kind: 'foul', scoreDelta: 0, message: `${player.config.name} 파울 · 목적구 미접촉` };
        if (!this.practice) this.advanceTurn();
      } else if (result.scored) {
        player.score += 1;
        player.everScored = true;
        if (player.score >= player.config.targetScore) {
          this.finish('target-score', this.turnIndex);
          this.lastOutcome = { kind: 'finish-win', message: `${player.config.name} ${player.config.targetScore}점 달성! 승리!` };
          return;
        }
        this.lastOutcome = {
          kind: 'score',
          message: `${player.config.name} 득점! 쿠션 ${result.cushionCountBeforeSecondContact}회 (${player.score}/${player.config.targetScore})`,
        };
      } else {
        // A failed attempt also swaps the practice cue ball to the other
        // color (white/yellow), same as four-ball's miss/foul swap -- a
        // solo three-cushion match alternates both cue balls as the
        // practice shooter's ball, same pattern as four-ball practice.
        if (this.practice) player.cueBallId = oppositeCue;
        this.lastOutcome = { kind: 'miss', message: `${player.config.name} 미스${this.practice ? ' · 계속 연습' : ' - 턴 교대'}` };
        this.advanceTurn();
      }
    }
  }
}
