import {
  ANGULAR_STOP_SPEED, BALL_RESTITUTION, GRAVITY, PHYSICS,
  ROLLING_FRICTION_MU, SLIP_SPEED_THRESHOLD, SPINNING_FRICTION_MU, STOP_SPEED_EPS,
} from './constants';
import { ballBounds, TABLE_SPECS, type TableSpec } from './tableSpec';
import { length, scale, sub, type Vec2 } from './vec2';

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

function cushionContact(ball: Ball, axis: 'x' | 'y', sign: -1 | 1, spec: TableSpec): void {
  const r = ball.radius;
  const sine = Math.max(0, Math.min(0.45, (spec.cushionNoseHeight - r) / r));
  const cosine = Math.sqrt(1 - sine * sine);
  const inward = -sign;
  const normalSpeed = Math.max(0, sign * ball.vel[axis]);
  if (normalSpeed <= 0) return;
  // Rigid ball at a raised cushion nose. The measured rebound coefficient
  // belongs to the compression/restitution integration, not a later multiplier.
  // The rigid-cushion fit is not extrapolated above 5 m/s: the compliant
  // cushion stores more of a hard stroke's compression energy.
  const limit = PHYSICS.cushionRigidSpeedLimit;
  const rigidAtLimit = PHYSICS.cushionEnergyRestitution - PHYSICS.cushionRigidSlope * limit;
  const energyE = normalSpeed <= limit
    ? PHYSICS.cushionEnergyRestitution - PHYSICS.cushionRigidSlope * normalSpeed
    : Math.min(PHYSICS.cushionEnergyRestitution, rigidAtLimit + PHYSICS.cushionHighSpeedSlope * (normalSpeed - limit));
  // Cloth support constrains pitch at the nose, so normal impulse is solved
  // against horizontal center motion; friction at both contacts then dissipates.
  const normalImpulse = normalSpeed * (1 + energyE) / cosine;
  const tangent = axis === 'x' ? 'y' : 'x';
  const spinSign = axis === 'x' ? -sign : sign;
  const phaseSteps = PHYSICS.cushionCompressionSteps + PHYSICS.cushionRestitutionSteps;
  for (let step = 0; step < phaseSteps; step++) {
    const dJ = normalImpulse / phaseSteps;
    ball.vel[axis] += inward * cosine * dJ;
    const slipNose = ball.vel[tangent] + spinSign * ball.angular.y * r;
    const maxFriction = PHYSICS.cushionSlidingFriction * dJ;
    const dT = Math.max(-maxFriction, Math.min(maxFriction, -slipNose / (1 + 2.5) / Math.max(1, phaseSteps - step)));
    ball.vel[tangent] += dT;
    ball.angular.y += spinSign * 2.5 * dT / r;
    // The raised nose also torques the ball toward/away from the cloth.
    if (axis === 'x') ball.angular.z += -sign * sine * 2.5 * dJ / r;
    else ball.angular.x += sign * sine * 2.5 * dJ / r;
    const clothSlip = { x: ball.vel.x + ball.angular.z * r, y: ball.vel.y - ball.angular.x * r };
    const slipLength = length(clothSlip);
    if (slipLength > 1e-9) {
      const clothJ = Math.min(PHYSICS.cushionSlidingFriction * dJ * sine, slipLength / 3.5);
      const fx = -clothSlip.x / slipLength * clothJ, fy = -clothSlip.y / slipLength * clothJ;
      ball.vel.x += fx; ball.vel.y += fy;
      ball.angular.x -= 2.5 * fy / r; ball.angular.z += 2.5 * fx / r;
    }
  }
  ball.state = 'sliding';
}

function ballContact(a: Ball, b: Ball, nx: number, ny: number): void {
  const tx = -ny, ty = nx;
  const closing = (a.vel.x - b.vel.x) * nx + (a.vel.y - b.vel.y) * ny;
  if (closing <= 0) return;
  const jn = (1 + BALL_RESTITUTION) * closing / 2;
  a.vel.x -= jn * nx; a.vel.y -= jn * ny;
  b.vel.x += jn * nx; b.vel.y += jn * ny;
  const slip = (a.vel.x - b.vel.x) * tx + (a.vel.y - b.vel.y) * ty
    - a.radius * a.angular.y - b.radius * b.angular.y;
  const mu = 0.009951 + 0.108 * Math.exp(-1.088 * Math.abs(slip));
  const jt = Math.max(-mu * jn, Math.min(mu * jn, -slip / 7));
  a.vel.x += jt * tx; a.vel.y += jt * ty;
  b.vel.x -= jt * tx; b.vel.y -= jt * ty;
  a.angular.y -= 2.5 * jt / a.radius;
  b.angular.y -= 2.5 * jt / b.radius;
  a.state = 'sliding'; b.state = 'sliding';
}

/** One millisecond step: cloth forces, earliest swept impact, then remaining time. */
export function stepPhysics(balls: Ball[], dt: number, elapsed: number, events: PhysicsEvent[], spec: TableSpec = TABLE_SPECS.threecushion): void {
  for (const ball of balls) {
    const r = ball.radius;
    if (ball.height > 0 || ball.heightVel !== 0) {
      ball.heightVel -= GRAVITY * dt;
      ball.height += ball.heightVel * dt;
      if (ball.height <= 0) { ball.height = 0; ball.heightVel = 0; }
    } else {
      const slip = { x: ball.vel.x + ball.angular.z * r, y: ball.vel.y - ball.angular.x * r };
      const slipSpeed = length(slip), speed = length(ball.vel);
      if (slipSpeed > SLIP_SPEED_THRESHOLD) {
        ball.state = 'sliding';
        const decel = Math.min(PHYSICS.clothSlidingFriction * GRAVITY, slipSpeed / (3.5 * dt));
        const fx = -slip.x / slipSpeed * decel, fy = -slip.y / slipSpeed * decel;
        ball.vel.x += fx * dt; ball.vel.y += fy * dt;
        ball.angular.x -= 2.5 * fy * dt / r; ball.angular.z += 2.5 * fx * dt / r;
      } else if (speed > STOP_SPEED_EPS) {
        ball.state = 'rolling';
        const next = Math.max(0, speed - ROLLING_FRICTION_MU * GRAVITY * dt);
        ball.vel = scale(ball.vel, next / speed);
        ball.angular.x = ball.vel.y / r; ball.angular.z = -ball.vel.x / r;
      } else {
        ball.state = 'stationary';
        ball.vel = { x: 0, y: 0 };
        ball.angular.x = 0; ball.angular.z = 0;
      }
      const spinDecel = 2.5 * SPINNING_FRICTION_MU * GRAVITY * dt / r;
      if (ball.angular.y > 0) ball.angular.y = Math.max(0, ball.angular.y - spinDecel);
      else if (ball.angular.y < 0) ball.angular.y = Math.min(0, ball.angular.y + spinDecel);
      if (Math.abs(ball.angular.y) < ANGULAR_STOP_SPEED) ball.angular.y = 0;
    }
  }

  let remaining = dt, advanced = 0, iterations = 0;
  const advance = (amount: number) => {
    for (const ball of balls) {
      ball.pos.x += ball.vel.x * amount;
      ball.pos.y += ball.vel.y * amount;
    }
    remaining -= amount; advanced += amount;
  };
  while (remaining > 1e-10 && iterations++ < 32) {
    let soonest = remaining + 1e-10;
    let hit: { kind: 'rail'; ball: Ball; axis: 'x' | 'y'; sign: -1 | 1; rail: 'left' | 'right' | 'top' | 'bottom' }
      | { kind: 'pair'; a: Ball; b: Ball } | null = null;
    for (const ball of balls) {
      const bounds = ballBounds(spec, ball.radius);
      for (const [axis, low, high, lowRail, highRail] of [
        ['x', bounds.minX, bounds.maxX, 'left', 'right'],
        ['y', bounds.minY, bounds.maxY, 'top', 'bottom'],
      ] as const) {
        const v = ball.vel[axis];
        if (Math.abs(v) < 1e-10) continue;
        const sign: -1 | 1 = v > 0 ? 1 : -1;
        const edge = sign > 0 ? high : low;
        const time = (edge - ball.pos[axis]) / v;
        if (time >= -1e-9 && time < soonest && time <= remaining + 1e-9) {
          soonest = Math.max(0, time);
          hit = { kind: 'rail', ball, axis, sign, rail: sign > 0 ? highRail : lowRail };
        }
      }
    }
    for (let i = 0; i < balls.length; i++) for (let j = i + 1; j < balls.length; j++) {
      const a = balls[i], b = balls[j];
      const px = b.pos.x - a.pos.x, py = b.pos.y - a.pos.y;
      const vx = b.vel.x - a.vel.x, vy = b.vel.y - a.vel.y;
      const A = vx * vx + vy * vy, B = 2 * (px * vx + py * vy);
      const diameter = a.radius + b.radius, C = px * px + py * py - diameter * diameter;
      if (C < -1e-8) {
        const distance = Math.hypot(px, py) || 1;
        const nx = px / distance, ny = py / distance;
        const correction = (diameter - distance + 1e-9) / 2;
        a.pos.x -= nx * correction; a.pos.y -= ny * correction;
        b.pos.x += nx * correction; b.pos.y += ny * correction;
      }
      if (A < 1e-12 || B >= 0) continue;
      const disc = B * B - 4 * A * Math.max(0, C);
      if (disc < 0) continue;
      const time = (-B - Math.sqrt(disc)) / (2 * A);
      if (time >= -1e-9 && time < soonest && time <= remaining + 1e-9) {
        soonest = Math.max(0, time);
        hit = { kind: 'pair', a, b };
      }
    }
    if (!hit) { advance(remaining); break; }
    advance(Math.min(remaining, soonest));
    if (hit.kind === 'rail') {
      const bounds = ballBounds(spec, hit.ball.radius);
      hit.ball.pos[hit.axis] = hit.sign < 0 ? bounds[hit.axis === 'x' ? 'minX' : 'minY'] : bounds[hit.axis === 'x' ? 'maxX' : 'maxY'];
      cushionContact(hit.ball, hit.axis, hit.sign, spec);
      events.push({ type: 'cushion', ball: hit.ball.id, rail: hit.rail, t: elapsed + advanced });
    } else {
      const delta = sub(hit.b.pos, hit.a.pos);
      const distance = length(delta) || 1;
      ballContact(hit.a, hit.b, delta.x / distance, delta.y / distance);
      events.push({ type: 'ball-ball', a: hit.a.id, b: hit.b.id, t: elapsed + advanced });
    }
    if (soonest < 1e-9) advance(Math.min(remaining, 1e-8));
  }
  if (remaining > 0) advance(remaining);
  for (const ball of balls) {
    if (![ball.pos.x, ball.pos.y, ball.vel.x, ball.vel.y, ball.angular.x, ball.angular.y, ball.angular.z].every(Number.isFinite)) {
      ball.vel = { x: 0, y: 0 }; ball.angular = { x: 0, y: 0, z: 0 }; ball.state = 'stationary';
    }
    integrateOrientation(ball, dt);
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
