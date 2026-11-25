import {
  AIRBORNE_CLEARANCE,
  ANGULAR_STOP_SPEED,
  BALL_RESTITUTION,
  cushionFriction,
  cushionRestitution,
  GRAVITY,
  ROLLING_FRICTION_MU,
  SLIP_SPEED_THRESHOLD,
  SPINNING_FRICTION_MU,
  slidingFriction,
  STOP_SPEED_EPS,
} from './constants';
import { ballBounds, TABLE_SPECS, type TableSpec } from './tableSpec';
import { add, length, scale, sub, type Vec2 } from './vec2';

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
  angular: { x: number; y: number; z: number };
  state: 'stationary' | 'sliding' | 'rolling';
  /** Height above the cloth. Zero except briefly after a masse/dig shot's hop. */
  height: number;
  heightVel: number;
}

export type PhysicsEvent =
  | { type: 'ball-ball'; a: string; b: string; t: number }
  | { type: 'cushion'; ball: string; rail: 'left' | 'right' | 'top' | 'bottom'; t: number };

export function createBall(id: string, pos: Vec2, radius = TABLE_SPECS.threecushion.ballRadius): Ball {
  return { id, pos: { ...pos }, vel: { x: 0, y: 0 }, spin: { top: 0, side: 0 }, radius, orientation: [0, 0, 0, 1], angular: {x:0,y:0,z:0}, state: 'stationary', height: 0, heightVel: 0 };
}

export function isMoving(balls: Ball[]): boolean {
  return balls.some((b) => b.state !== 'stationary' || length(b.vel) > STOP_SPEED_EPS || Math.abs(b.angular.y) >= ANGULAR_STOP_SPEED || b.height > 0 || b.heightVel !== 0);
}

function integrateOrientation(ball: Ball, dt: number): void {
  const wx = ball.angular.x, wy = ball.angular.y, wz = ball.angular.z;
  const magnitude = Math.hypot(wx, wy, wz);
  if (magnitude === 0) return;
  const half = magnitude*dt/2, k = Math.sin(half)/magnitude;
  const a=wx*k,b=wy*k,c=wz*k,d=Math.cos(half);
  const [x,y,z,w]=ball.orientation;
  const q: [number,number,number,number]=[d*x+a*w+b*z-c*y,d*y-a*z+b*w+c*x,d*z+a*y-b*x+c*w,d*w-a*x-b*y-c*z];
  const norm=Math.hypot(...q);
  ball.orientation=q.map(v=>v/norm) as typeof q;
}

function cushionContact(ball: Ball, axis: 'x' | 'y', sign: -1 | 1): void {
  const tangent = axis === 'x' ? 'y' : 'x';
  const normalSpeed = Math.abs(ball.vel[axis]);
  const tangentialSpeed = Math.abs(ball.vel[tangent]);
  // Han (2005): both the rail's restitution and its friction depend on the
  // impact, not fixed constants — a soft square hit behaves differently from
  // a fast glancing one.
  const e = cushionRestitution(normalSpeed);
  const mu = cushionFriction(Math.atan2(tangentialSpeed, Math.max(1e-9, normalSpeed)));
  ball.vel[axis] = -ball.vel[axis] * e;
  // Friction at the cushion nose opposes contact slip. A grazing touch cannot
  // transfer more tangential momentum than its normal impulse allows.
  const slip = ball.vel[tangent] + (axis === 'x' ? -sign : sign) * ball.angular.y * ball.radius;
  const cap = mu * (1 + e) * normalSpeed;
  const impulse = Math.max(-cap, Math.min(cap, -slip / 3.5));
  ball.vel[tangent] += impulse;
  ball.angular.y += (axis === 'x' ? -sign : sign) * 2.5 * impulse / ball.radius;
  ball.state = 'sliding';
}

/** Advance the whole table by one fixed timestep. Appends any collision events to `events`. */
export function stepPhysics(balls: Ball[], dt: number, elapsed: number, events: PhysicsEvent[], spec: TableSpec = TABLE_SPECS.threecushion): void {
  for (const ball of balls) {
    const r = ball.radius;
    if (ball.height > 0 || ball.heightVel !== 0) {
      // Airborne: no cloth contact, so no rolling friction or spin-driven curve —
      // just free-fall in height and a straight line in the table plane.
      ball.heightVel -= GRAVITY * dt;
      ball.height += ball.heightVel * dt;
      if (ball.height <= 0) { ball.height = 0; ball.heightVel = 0; }
      integrateOrientation(ball, dt);
      ball.pos = add(ball.pos, scale(ball.vel, dt));
      continue;
    }
    // Contact point velocity = center velocity + angular x r_contact, with
    // r_contact = (0,-r,0) pointing down from center to the cloth (Y up,
    // world Z <-> table y). This sign convention matches a real rolling ball
    // (and the reference engine); it was inverted here before, which made
    // every ball visually spin backwards relative to its direction of travel.
    const slip = {x: ball.vel.x + ball.angular.z*r, y: ball.vel.y - ball.angular.x*r};
    const slipSpeed = length(slip);
    const speed = length(ball.vel);
    if (slipSpeed > SLIP_SPEED_THRESHOLD) {
      ball.state = 'sliding';
      // Coulomb friction at the cloth contact point: a deceleration (mu * g)
      // opposing the slip direction, mu blending from its low- to high-speed
      // value as the slip gets faster. Capped so a single discrete step can
      // never overshoot past zero slip and back out the other side — slip
      // relaxes at 3.5x the applied deceleration (1x direct + 2.5x from the
      // matching change in spin), so that's the most a step can safely undo.
      const decel = Math.min(slidingFriction(slipSpeed) * GRAVITY, slipSpeed / (3.5 * dt));
      const fx = -slip.x / slipSpeed * decel;
      const fy = -slip.y / slipSpeed * decel;
      ball.vel.x += fx*dt; ball.vel.y += fy*dt;
      ball.angular.x -= 2.5*fy/r*dt;
      ball.angular.z += 2.5*fx/r*dt;
    } else if (speed > STOP_SPEED_EPS) {
      ball.state = 'rolling';
      const decel = ROLLING_FRICTION_MU * GRAVITY;
      const next = Math.max(0, speed - decel*dt);
      ball.vel = scale(ball.vel, next / speed);
      ball.angular.x = ball.vel.y/r;
      ball.angular.z = -ball.vel.x/r;
    } else {
      ball.state = 'stationary';
      ball.vel = {x:0,y:0};
      ball.angular.x = 0; ball.angular.z = 0;
    }
    // Spinning friction (Coulomb torque about the vertical axis) decays side
    // spin at a constant rate rather than an arbitrary exponential.
    const spinDecel = (5 * SPINNING_FRICTION_MU * GRAVITY) / (2 * r) * dt;
    if (ball.angular.y > 0) ball.angular.y = Math.max(0, ball.angular.y - spinDecel);
    else if (ball.angular.y < 0) ball.angular.y = Math.min(0, ball.angular.y + spinDecel);
    if (Math.abs(ball.angular.y) < ANGULAR_STOP_SPEED) ball.angular.y = 0;
    integrateOrientation(ball, dt);
    ball.pos = add(ball.pos, scale(ball.vel, dt));
  }

  // cushions
  // Side spin's tangential velocity at the rail contact is opposed by
  // friction; the sideways impulse therefore has the opposite sign.
  for (const ball of balls) {
    if (ball.height > AIRBORNE_CLEARANCE) continue; // jumped clear of the rails
    const bounds = ballBounds(spec, ball.radius);
    if (ball.pos.x < bounds.minX) {
      ball.pos.x = bounds.minX;
      cushionContact(ball, 'x', -1);
      events.push({ type: 'cushion', ball: ball.id, rail: 'left', t: elapsed });
    } else if (ball.pos.x > bounds.maxX) {
      ball.pos.x = bounds.maxX;
      cushionContact(ball, 'x', 1);
      events.push({ type: 'cushion', ball: ball.id, rail: 'right', t: elapsed });
    }
    if (ball.pos.y < bounds.minY) {
      ball.pos.y = bounds.minY;
      cushionContact(ball, 'y', -1);
      events.push({ type: 'cushion', ball: ball.id, rail: 'top', t: elapsed });
    } else if (ball.pos.y > bounds.maxY) {
      ball.pos.y = bounds.maxY;
      cushionContact(ball, 'y', 1);
      events.push({ type: 'cushion', ball: ball.id, rail: 'bottom', t: elapsed });
    }
  }

  // ball-ball collisions (simple pairwise, equal mass elastic collision)
  for (let i = 0; i < balls.length; i++) {
    for (let j = i + 1; j < balls.length; j++) {
      const a = balls[i];
      const b = balls[j];
      if (a.height > AIRBORNE_CLEARANCE || b.height > AIRBORNE_CLEARANCE) continue; // one of them jumped clear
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
          const impulse = sep * (1 + BALL_RESTITUTION) / 2;
          a.vel = sub(a.vel, scale(normal, impulse));
          b.vel = add(b.vel, scale(normal, impulse));

          // Normal impulse conserves the pair momentum; contact friction follows in sliding.
          a.state = 'sliding'; b.state = 'sliding';

          events.push({ type: 'ball-ball', a: a.id, b: b.id, t: elapsed });
        }
      }
    }
  }
}

/** Authoritative last resort: stop every ball in place. Used only once a
 * shot's simulation time has exceeded its safety cap — never to fabricate a
 * score, only to guarantee a shot always ends. */
export function forceSettle(balls: Ball[]): void {
  for (const ball of balls) {
    ball.vel = { x: 0, y: 0 };
    ball.angular = { x: 0, y: 0, z: 0 };
    ball.height = 0;
    ball.heightVel = 0;
    ball.state = 'stationary';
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
    angular: {...b.angular},
    state: b.state,
    height: b.height,
    heightVel: b.heightVel,
  }));
}
