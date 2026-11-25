import { MAX_BALL_SPEED, MAX_HEADLESS_STEPS, PHYSICS_DT } from './constants';
import { createBall, isMoving, stepPhysics, type Ball, type PhysicsEvent } from './physics';
import { ballBounds, type TableSpec } from './tableSpec';
import { v2, type Vec2 } from './vec2';

function normalizeTo(target: Vec2, from: Vec2): Vec2 {
  const dx = target.x - from.x, dy = target.y - from.y;
  const length = Math.hypot(dx, dy) || 1;
  return { x: dx / length, y: dy / length };
}

/** Both corner pairs move toward each other; the server alone runs this for online rooms. */
export function createFourBallBreak(spec: TableSpec): Ball[] {
  const bounds = ballBounds(spec);
  const corner = v2(bounds.minX + 0.16, bounds.minY + 0.14);
  const opposite = v2(bounds.maxX - 0.16, bounds.maxY - 0.14);
  const balls = [
    createBall('white', corner, spec.ballRadius, spec.ballMass),
    createBall('red1', v2(corner.x + 0.10, corner.y + 0.04), spec.ballRadius, spec.ballMass),
    createBall('yellow', opposite, spec.ballRadius, spec.ballMass),
    createBall('red2', v2(opposite.x - 0.10, opposite.y - 0.04), spec.ballRadius, spec.ballMass),
  ];
  // Cosmetic only (never scored/fouled). All four still converge on the same
  // jittered target at roughly the same moment, so the scramble reliably
  // happens -- but each ball gets its OWN independently randomized arrival
  // time (a gentle roll to a hard, fast break, chosen separately per ball
  // rather than from one shared arrival time) and its own independent random
  // spin instead of pure roll-without-slip, so the launch speeds and the
  // curves off contact and cushions all differ every time.
  const target = v2((Math.random() - 0.5) * 0.08, (Math.random() - 0.5) * 0.08);
  for (const ball of balls) {
    const direction = normalizeTo(target, ball.pos);
    const distance = Math.hypot(target.x - ball.pos.x, target.y - ball.pos.y);
    const arrival = 0.32 + Math.random() * 0.5;
    const speed = Math.min(MAX_BALL_SPEED, distance / arrival);
    ball.vel = { x: direction.x * speed, y: direction.y * speed };
    const spin = speed / ball.radius;
    ball.angular = {
      x: direction.y * spin * (0.85 + Math.random() * 0.3),
      y: (Math.random() - 0.5) * spin * 0.15,
      z: -direction.x * spin * (0.85 + Math.random() * 0.3),
    };
    ball.state = 'sliding';
  }
  return balls;
}

/** Three-cushion's existing two-cue-ball opening settles before the red is placed. */
export function generateBreakPositions(spec: TableSpec): [Vec2, Vec2] {
  const bounds = ballBounds(spec);
  const cornerA = v2(bounds.minX + spec.width * 0.12, bounds.minY + spec.height * 0.12);
  const cornerB = v2(bounds.maxX - spec.width * 0.12, bounds.maxY - spec.height * 0.12);
  const a = createBall('breakA', cornerA, spec.ballRadius, spec.ballMass);
  const b = createBall('breakB', cornerB, spec.ballRadius, spec.ballMass);
  const target = v2((Math.random() - 0.5) * 0.1, (Math.random() - 0.5) * 0.1);
  for (const ball of [a, b]) {
    const dir = normalizeTo(target, ball.pos);
    ball.vel = { x: dir.x * 2.1, y: dir.y * 2.1 };
    ball.angular = { x: ball.vel.y / ball.radius, y: 0, z: -ball.vel.x / ball.radius };
    ball.state = 'rolling';
  }
  const balls = [a, b], events: PhysicsEvent[] = [];
  for (let step = 0; isMoving(balls) && step < MAX_HEADLESS_STEPS; step++) {
    stepPhysics(balls, PHYSICS_DT, step * PHYSICS_DT, events, spec);
  }
  return [a.pos, b.pos];
}
