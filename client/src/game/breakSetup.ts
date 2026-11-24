import { MAX_HEADLESS_STEPS, PHYSICS_DT, PLAY_MAX_X, PLAY_MAX_Y, PLAY_MIN_X, PLAY_MIN_Y } from './constants';
import { createBall, isMoving, stepPhysics, type PhysicsEvent } from './physics';
import { v2, type Vec2 } from './vec2';

/**
 * Rolls two balls from opposite diagonal corners toward the center so they
 * collide and settle. The resting positions become the starting layout for
 * the two cue balls. Not part of scoring/fouls.
 */
export function generateBreakPositions(): [Vec2, Vec2] {
  const marginX = (PLAY_MAX_X - PLAY_MIN_X) * 0.12;
  const marginY = (PLAY_MAX_Y - PLAY_MIN_Y) * 0.12;

  const cornerA = v2(PLAY_MIN_X + marginX, PLAY_MIN_Y + marginY);
  const cornerB = v2(PLAY_MAX_X - marginX, PLAY_MAX_Y - marginY);

  const a = createBall('breakA', cornerA);
  const b = createBall('breakB', cornerB);

  // aim roughly at each other with a slight randomized offset so the result
  // isn't perfectly deterministic every match
  const jitter = () => (Math.random() - 0.5) * 0.35;
  const center = v2(jitter() * 0.3, jitter() * 0.3);

  const dirA = normalizeTo(center, a.pos);
  const dirB = normalizeTo(center, b.pos);
  const speed = 2.1;
  a.vel = { x: dirA.x * speed, y: dirA.y * speed };
  b.vel = { x: dirB.x * speed, y: dirB.y * speed };

  const balls = [a, b];
  const events: PhysicsEvent[] = [];
  let steps = 0;
  let elapsed = 0;
  while (isMoving(balls) && steps < MAX_HEADLESS_STEPS) {
    stepPhysics(balls, PHYSICS_DT, elapsed, events);
    elapsed += PHYSICS_DT;
    steps += 1;
  }

  return [a.pos, b.pos];
}

function normalizeTo(target: Vec2, from: Vec2): Vec2 {
  const dx = target.x - from.x;
  const dy = target.y - from.y;
  const len = Math.sqrt(dx * dx + dy * dy) || 1;
  return { x: dx / len, y: dy / len };
}

export const FIXED_RED_SPOT_1 = v2(PLAY_MAX_X * 0.5, 0);
export const FIXED_RED_SPOT_2 = v2(-PLAY_MAX_X * 0.5, 0);
export const FIXED_RED_SPOT_SOLO = v2(0, 0);
