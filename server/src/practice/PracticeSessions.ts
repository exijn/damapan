import { randomUUID } from 'node:crypto';
import { rollClothTear } from '../game/clothTear';
import type { ShotInput } from '../game/types';

interface Session {
  shots: Map<string, boolean>;
  ended: boolean;
  touchedAt: number;
}

const SESSION_LIFETIME_MS = 60 * 60 * 1000;
const MAX_SESSIONS = 4096;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class PracticeRequestError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

/** Guest practice has no account record. The server only owns the rare event
 * draw; local practice physics and score remain on the client. */
export class PracticeSessions {
  private sessions = new Map<string, Session>();
  constructor(private random: () => number = Math.random, private now: () => number = Date.now) {}

  start(): string {
    this.prune();
    if (this.sessions.size >= MAX_SESSIONS) throw new PracticeRequestError('잠시 후 다시 시도해 주세요.', 503);
    const id = randomUUID();
    this.sessions.set(id, {shots: new Map(), ended: false, touchedAt: this.now()});
    return id;
  }

  shoot(sessionId: unknown, shotId: unknown, input: ShotInput): {tear: boolean} {
    if (typeof sessionId !== 'string' || !UUID.test(sessionId) || typeof shotId !== 'string' || !UUID.test(shotId)) {
      throw new PracticeRequestError('연습 세션 또는 샷 ID가 올바르지 않습니다.', 400);
    }
    const session = this.sessions.get(sessionId);
    if (!session || this.now() - session.touchedAt > SESSION_LIFETIME_MS) {
      this.sessions.delete(sessionId);
      throw new PracticeRequestError('연습 세션이 만료됐습니다. 새로 시작해 주세요.', 404);
    }
    // Repeated delivery of the same shot always returns its first draw.
    if (session.shots.has(shotId)) return {tear: session.shots.get(shotId)!};
    if (session.ended) throw new PracticeRequestError('연습이 종료됐습니다. 새로 시작해 주세요.', 409);
    if (!input || ![input.angleRad,input.power,input.spinTop,input.spinSide].every(Number.isFinite)
      || input.power < .05 || input.power > 1 || Math.abs(input.spinTop) > 1 || Math.abs(input.spinSide) > 1
      || (input.mode !== 'normal' && input.mode !== 'masse')) {
      throw new PracticeRequestError('샷 입력이 올바르지 않습니다.', 400);
    }
    const tear = rollClothTear(input, this.random);
    session.shots.set(shotId, tear);
    session.touchedAt = this.now();
    if (tear) session.ended = true;
    return {tear};
  }

  private prune(): void {
    for (const [id, session] of this.sessions) if (this.now() - session.touchedAt > SESSION_LIFETIME_MS) this.sessions.delete(id);
  }
}
