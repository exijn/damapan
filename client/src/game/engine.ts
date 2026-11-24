import { FIXED_RED_SPOT_1, FIXED_RED_SPOT_2, FIXED_RED_SPOT_SOLO, generateBreakPositions } from './breakSetup';
import { MAX_SHOT_SPEED } from './constants';
import { createBall, isMoving, stepPhysics, type Ball, type PhysicsEvent } from './physics';
import { evaluateFourBallShot, evaluateThreeCushionShot } from './rules';
import type { GameMode, PlayerConfig, PlayerRuntime, ShotInput, ShotOutcome } from './types';
import { fromAngle, scale } from './vec2';

const WHITE = 'white';
const YELLOW = 'yellow';
const RED1 = 'red1';
const RED2 = 'red2';

export class BilliardsEngine {
  mode: GameMode;
  players: [PlayerRuntime, PlayerRuntime];
  turnIndex: 0 | 1 = 0;
  balls: Ball[] = [];
  moving = false;
  elapsed = 0;
  private events: PhysicsEvent[] = [];
  winnerIndex: number | null = null;
  lastOutcome: ShotOutcome | null = null;

  constructor(mode: GameMode, p0: PlayerConfig, p1: PlayerConfig) {
    this.mode = mode;
    this.players = [
      { config: p0, score: 0, cueBallId: WHITE, reachedTarget: false, won: false },
      { config: p1, score: 0, cueBallId: YELLOW, reachedTarget: false, won: false },
    ];
    this.setupBreak();
  }

  /** Rolls the two cue balls from opposite corners into each other; result = match start layout. Not scored. */
  setupBreak(): void {
    const [posA, posB] = generateBreakPositions();
    const white = createBall(WHITE, posA);
    const yellow = createBall(YELLOW, posB);

    if (this.mode === 'fourball') {
      const red1 = createBall(RED1, FIXED_RED_SPOT_1);
      const red2 = createBall(RED2, FIXED_RED_SPOT_2);
      this.balls = [white, yellow, red1, red2];
    } else {
      const red1 = createBall(RED1, FIXED_RED_SPOT_SOLO);
      this.balls = [white, yellow, red1];
    }
    this.events = [];
    this.moving = false;
    this.elapsed = 0;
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
    return !this.moving && this.winnerIndex === null;
  }

  /** Cushion contacts the current shooter's cue ball has made so far in the shot still in flight. */
  getLiveCushionCount(): number {
    if (!this.moving) return 0;
    const cueBallId = this.getCurrentPlayer().cueBallId;
    let count = 0;
    for (const ev of this.events) {
      if (ev.type === 'cushion' && ev.ball === cueBallId) count += 1;
    }
    return count;
  }

  shoot(input: ShotInput): boolean {
    if (!this.canShoot()) return false;
    const cue = this.getBall(this.getCurrentPlayer().cueBallId);
    const dir = fromAngle(input.angleRad);
    const speed = Math.max(0.05, Math.min(1, input.power)) * MAX_SHOT_SPEED;
    cue.vel = scale(dir, speed);
    cue.spin = { top: Math.max(-1, Math.min(1, input.spinTop)), side: Math.max(-1, Math.min(1, input.spinSide)) };
    this.events = [];
    this.elapsed = 0;
    this.moving = true;
    this.lastOutcome = null;
    return true;
  }

  /** Advance physics by dt seconds. Returns true if a shot just resolved this call. */
  step(dt: number): boolean {
    if (!this.moving) return false;
    stepPhysics(this.balls, dt, this.elapsed, this.events);
    this.elapsed += dt;
    if (!isMoving(this.balls)) {
      this.moving = false;
      this.resolveShot();
      return true;
    }
    return false;
  }

  private resolveShot(): void {
    const player = this.getCurrentPlayer();
    const opponent = this.getOpponent();

    if (this.mode === 'fourball') {
      const result = evaluateFourBallShot(this.events, player.cueBallId, opponent.cueBallId, [RED1, RED2]);
      if (result.foul) {
        this.lastOutcome = { kind: 'foul', message: `${player.config.name} 파울 (상대 수구 접촉) - 턴 교대` };
        this.turnIndex = this.turnIndex === 0 ? 1 : 0;
      } else if (result.scored) {
        player.score += 1;
        if (player.score >= player.config.targetScore) {
          player.reachedTarget = true;
          if (result.cushionCount >= player.config.finishCushionMin) {
            player.won = true;
            this.winnerIndex = this.turnIndex;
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
        this.lastOutcome = { kind: 'miss', message: `${player.config.name} 미스 - 턴 교대` };
        this.turnIndex = this.turnIndex === 0 ? 1 : 0;
      }
    } else {
      const targets: [string, string] = [opponent.cueBallId, RED1];
      const result = evaluateThreeCushionShot(this.events, player.cueBallId, targets);
      if (result.scored) {
        player.score += 1;
        if (player.score >= player.config.targetScore) {
          player.won = true;
          this.winnerIndex = this.turnIndex;
          this.lastOutcome = { kind: 'finish-win', message: `${player.config.name} ${player.config.targetScore}점 달성! 승리!` };
          return;
        }
        this.lastOutcome = {
          kind: 'score',
          message: `${player.config.name} 득점! 쿠션 ${result.cushionCountBeforeSecondContact}회 (${player.score}/${player.config.targetScore})`,
        };
      } else {
        this.lastOutcome = { kind: 'miss', message: `${player.config.name} 미스 - 턴 교대` };
        this.turnIndex = this.turnIndex === 0 ? 1 : 0;
      }
    }
  }
}
