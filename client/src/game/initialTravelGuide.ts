import { firstContact, type AimBall } from './firstContact';
import { ballBounds, type TableSpec } from './tableSpec';
import { PHYSICS } from './constants';
import { PHYSICS_DT } from './constants';
import { applyCueStrike } from './cueStrike';
import { createBall, isMoving, stepPhysics, type PhysicsEvent } from './physics';

export interface InitialTravelGuide {
  start: { x: number; y: number };
  end: { x: number; y: number };
  first: 'ball' | 'rail' | 'limit';
  /** Short cue-ball preview after one rail, integrated with the shot model.
   * Null after ball contact because the rest of that shot is not predicted. */
  continuation: { x: number; y: number } | null;
}

export function canShowInitialGuide(state: {
  currentTurn: boolean; stationary: boolean; inputAvailable: boolean;
  aimMode: boolean; normalShot: boolean; pendingShot: boolean;
}): boolean {
  return state.currentTurn && state.stationary && state.inputAvailable && state.aimMode && state.normalShot && !state.pendingShot;
}

const CONTINUATION_REACH = 0.3;
const continuationCache = new Map<string, { x: number; y: number } | null>();

function railContinuation(cue: AimBall, angle: number, power: number, top: number, side: number, spec: TableSpec) {
  const key = [cue.x, cue.y, angle, power, top, side, spec.width].join(':');
  if (continuationCache.has(key)) return continuationCache.get(key) ?? null;
  const ball = createBall(cue.id, { x: cue.x, y: cue.y }, spec.ballRadius);
  applyCueStrike(ball, { angleRad: angle, power, spinTop: top, spinSide: side, mode: 'normal' });
  ball.state = 'sliding';
  const events: PhysicsEvent[] = [];
  let hit = false, traveled = 0;
  for (let step = 0; step < 10000 && isMoving([ball]); step++) {
    const before = { ...ball.pos };
    stepPhysics([ball], PHYSICS_DT, step * PHYSICS_DT, events, spec);
    if (hit) {
      traveled += Math.hypot(ball.pos.x - before.x, ball.pos.y - before.y);
      if (traveled >= CONTINUATION_REACH) break;
    } else if (events.some(event => event.type === 'cushion')) {
      hit = true;
    }
  }
  const result = hit && traveled > 0 ? { ...ball.pos } : null;
  if (continuationCache.size > 64) continuationCache.clear();
  continuationCache.set(key, result);
  return result;
}

/** Local, straight first segment only. The shot engine starts normal shots on
 * this heading; it does not apply side spin until a cushion is contacted.
 * Runs all the way to the first ball or the actual rail -- maxDistance is
 * just a generic safety cap (larger than any real table diagonal), not a
 * deliberate preview limit. */
export function initialTravelGuide(cue: AimBall, balls: AimBall[], angle: number, spec: TableSpec, maxDistance = 10, spinSide = 0, power = .5, spinTop = 0): InitialTravelGuide | null {
  const shotAngle = angle;
  angle += Math.max(-1, Math.min(1, spinSide)) * PHYSICS.squirtRadians;
  const dx = Math.cos(angle), dy = Math.sin(angle);
  const bounds = ballBounds(spec);
  const railX = Math.abs(dx) < 1e-10 ? Infinity : ((dx > 0 ? bounds.maxX : bounds.minX) - cue.x) / dx;
  const railY = Math.abs(dy) < 1e-10 ? Infinity : ((dy > 0 ? bounds.maxY : bounds.minY) - cue.y) / dy;
  const railDistance = Math.max(0, Math.min(railX, railY));
  const hit = firstContact(cue, balls, angle, spec);
  const ballDistance = hit?.distance ?? Infinity;
  const distance = Math.min(maxDistance, railDistance, ballDistance);
  if (distance <= spec.ballRadius + .005) return null;
  const first = ballDistance <= distance ? 'ball' : railDistance <= distance ? 'rail' : 'limit';
  const end = { x: cue.x + dx * distance, y: cue.y + dy * distance };
  let continuation: { x: number; y: number } | null = null;
  if (first === 'rail') {
    if (maxDistance - distance >= CONTINUATION_REACH) continuation = railContinuation(cue, shotAngle, power, spinTop, spinSide, spec);
  }
  return {
    start: { x: cue.x + dx * (spec.ballRadius + .002), y: cue.y + dy * (spec.ballRadius + .002) },
    end,
    first,
    continuation,
  };
}
