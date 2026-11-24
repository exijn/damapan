import {
  BALL_RADIUS,
  BALL_RESTITUTION,
  COLLISION_SPIN_TRANSFER,
  CUSHION_RESTITUTION,
  CUSHION_SPIN_DEFLECTION,
  CUSHION_SPIN_LOSS,
  FOLLOW_DRAW_ACCEL,
  PLAY_MAX_X,
  PLAY_MAX_Y,
  PLAY_MIN_X,
  PLAY_MIN_Y,
  ROLLING_FRICTION,
  SIDE_SPIN_CURVE,
  SPIN_DECAY,
  STOP_SPEED_EPS,
} from './constants';
import { add, length, normalize, scale, sub, type Vec2 } from './vec2';

export interface Spin {
  /** +1 = full top spin (follow), -1 = full back spin (draw) */
  top: number;
  /** +1 = right english, -1 = left english */
  side: number;
}

export interface Ball {
  id: string;
  pos: Vec2;
  vel: Vec2;
  spin: Spin;
  radius: number;
  orientation: [number, number, number, number];
}

export type PhysicsEvent =
  | { type: 'ball-ball'; a: string; b: string; t: number }
  | { type: 'cushion'; ball: string; rail: 'left' | 'right' | 'top' | 'bottom'; t: number };

export function createBall(id: string, pos: Vec2): Ball {
  return { id, pos: { ...pos }, vel: { x: 0, y: 0 }, spin: { top: 0, side: 0 }, radius: BALL_RADIUS, orientation: [0, 0, 0, 1] };
}

export function isMoving(balls: Ball[]): boolean {
  return balls.some((b) => length(b.vel) > STOP_SPEED_EPS);
}

/** Advance the whole table by one fixed timestep. Appends any collision events to `events`. */
export function stepPhysics(balls: Ball[], dt: number, elapsed: number, events: PhysicsEvent[]): void {
  for (const ball of balls) {
    const speed = length(ball.vel);
    if (speed <= STOP_SPEED_EPS) {
      ball.vel = { x: 0, y: 0 };
      ball.spin.top = 0;
      ball.spin.side = 0;
      continue;
    }

    // Derived angular velocity: rolling v/r plus the existing normalized spin model.
    // This orientation is observational and never feeds back into collision/scoring.
    const wx = ball.vel.y / ball.radius * (1 + ball.spin.top);
    const wy = ball.spin.side * speed / ball.radius;
    const wz = -ball.vel.x / ball.radius * (1 + ball.spin.top);
    const magnitude = Math.hypot(wx, wy, wz);
    if (magnitude > 0) {
      const half = magnitude * dt / 2, k = Math.sin(half) / magnitude;
      const a = wx*k, b = wy*k, c = wz*k, d = Math.cos(half);
      const [x,y,z,w] = ball.orientation;
      const q: [number,number,number,number] = [d*x+a*w+b*z-c*y, d*y-a*z+b*w+c*x, d*z+a*y-b*x+c*w, d*w-a*x-b*y-c*z];
      const norm = Math.hypot(...q);
      ball.orientation = q.map(v => v/norm) as typeof q;
    }
    const dir = normalize(ball.vel);

    // rolling friction, modulated by residual top/back spin (follow extends roll, draw shortens it)
    const frictionAccel = ROLLING_FRICTION * (1 - ball.spin.top * 0.5);
    const decel = Math.max(frictionAccel, 0.05) * dt;
    const newSpeed = Math.max(0, speed - decel);

    // side spin curves the path while the ball is rolling
    const lateral = { x: -dir.y, y: dir.x };
    const curveAccel = ball.spin.side * SIDE_SPIN_CURVE;

    ball.vel = add(
      scale(dir, newSpeed),
      scale(lateral, curveAccel * dt),
    );

    ball.pos = add(ball.pos, scale(ball.vel, dt));

    // residual follow/draw also nudges forward/back a touch extra
    if (Math.abs(ball.spin.top) > 0.01) {
      ball.pos = add(ball.pos, scale(dir, ball.spin.top * FOLLOW_DRAW_ACCEL * dt * dt));
    }

    ball.spin.top *= SPIN_DECAY;
    ball.spin.side *= SPIN_DECAY;
    if (Math.abs(ball.spin.top) < 0.005) ball.spin.top = 0;
    if (Math.abs(ball.spin.side) < 0.005) ball.spin.side = 0;
  }

  // cushions
  for (const ball of balls) {
    if (ball.pos.x < PLAY_MIN_X) {
      ball.pos.x = PLAY_MIN_X;
      ball.vel.x = -ball.vel.x * CUSHION_RESTITUTION;
      ball.vel.y += ball.spin.side * CUSHION_SPIN_DEFLECTION;
      ball.spin.side *= CUSHION_SPIN_LOSS;
      events.push({ type: 'cushion', ball: ball.id, rail: 'left', t: elapsed });
    } else if (ball.pos.x > PLAY_MAX_X) {
      ball.pos.x = PLAY_MAX_X;
      ball.vel.x = -ball.vel.x * CUSHION_RESTITUTION;
      ball.vel.y -= ball.spin.side * CUSHION_SPIN_DEFLECTION;
      ball.spin.side *= CUSHION_SPIN_LOSS;
      events.push({ type: 'cushion', ball: ball.id, rail: 'right', t: elapsed });
    }
    if (ball.pos.y < PLAY_MIN_Y) {
      ball.pos.y = PLAY_MIN_Y;
      ball.vel.y = -ball.vel.y * CUSHION_RESTITUTION;
      ball.vel.x -= ball.spin.side * CUSHION_SPIN_DEFLECTION;
      ball.spin.side *= CUSHION_SPIN_LOSS;
      events.push({ type: 'cushion', ball: ball.id, rail: 'top', t: elapsed });
    } else if (ball.pos.y > PLAY_MAX_Y) {
      ball.pos.y = PLAY_MAX_Y;
      ball.vel.y = -ball.vel.y * CUSHION_RESTITUTION;
      ball.vel.x += ball.spin.side * CUSHION_SPIN_DEFLECTION;
      ball.spin.side *= CUSHION_SPIN_LOSS;
      events.push({ type: 'cushion', ball: ball.id, rail: 'bottom', t: elapsed });
    }
  }

  // ball-ball collisions (simple pairwise, equal mass elastic collision)
  for (let i = 0; i < balls.length; i++) {
    for (let j = i + 1; j < balls.length; j++) {
      const a = balls[i];
      const b = balls[j];
      const delta = sub(b.pos, a.pos);
      const dist = length(delta);
      const minDist = a.radius + b.radius;
      if (dist < minDist && dist > 1e-6) {
        const normal = scale(delta, 1 / dist);
        // separate overlap
        const overlap = minDist - dist;
        a.pos = sub(a.pos, scale(normal, overlap / 2));
        b.pos = add(b.pos, scale(normal, overlap / 2));

        const relVel = sub(a.vel, b.vel);
        const sep = relVel.x * normal.x + relVel.y * normal.y;
        if (sep > 0) {
          const impulse = sep * BALL_RESTITUTION;
          a.vel = sub(a.vel, scale(normal, impulse));
          b.vel = add(b.vel, scale(normal, impulse));

          // follow/draw spin on the incoming ball pushes it further along its original path
          const aSpinPush = a.spin.top * COLLISION_SPIN_TRANSFER;
          if (Math.abs(aSpinPush) > 0.01) {
            const preDir = normalize(relVel);
            a.vel = add(a.vel, scale(preDir, aSpinPush));
          }

          events.push({ type: 'ball-ball', a: a.id, b: b.id, t: elapsed });
        }
      }
    }
  }
}

export function cloneBalls(balls: Ball[]): Ball[] {
  return balls.map((b) => ({
    id: b.id,
    pos: { ...b.pos },
    vel: { ...b.vel },
    spin: { ...b.spin },
    radius: b.radius,
    orientation: [...b.orientation],
  }));
}
