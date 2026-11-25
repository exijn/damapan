import {
  AIRBORNE_CLEARANCE,
  ANGULAR_STOP_SPEED,
  BALL_BALL_FRICTION_MU,
  BALL_RESTITUTION,
  BALL_TABLE_RESTITUTION,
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
  mass: number;
  orientation: [number, number, number, number];
  angular: { x: number; y: number; z: number };
  state: 'stationary' | 'sliding' | 'rolling';
  /** Height above the cloth. Zero except briefly after a hop (masse dig, a
   * cushion hit at the nose, or a ball-ball collision with vertical spin). */
  height: number;
  heightVel: number;
}

export type PhysicsEvent =
  | { type: 'ball-ball'; a: string; b: string; t: number; x: number; y: number; speed: number }
  | { type: 'cushion'; ball: string; rail: 'left' | 'right' | 'top' | 'bottom'; t: number; x: number; y: number; speed: number };

export function createBall(id: string, pos: Vec2, radius = TABLE_SPECS.threecushion.ballRadius, mass = TABLE_SPECS.threecushion.ballMass): Ball {
  return { id, pos: { ...pos }, vel: { x: 0, y: 0 }, spin: { top: 0, side: 0 }, radius, mass, orientation: [0, 0, 0, 1], angular: {x:0,y:0,z:0}, state: 'stationary', height: 0, heightVel: 0 };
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

/** Advances height/heightVel under gravity for dt, bouncing gently off the
 * cloth instead of just clamping to zero, so a hop (masse dig, cushion-nose
 * kick, spin-driven ball-ball lift) looks like a physical bounce rather than
 * a teleport back onto the table. */
function integrateHeight(ball: Ball, dt: number): void {
  if (ball.height <= 0 && ball.heightVel <= 0) { ball.height = 0; ball.heightVel = 0; return; }
  ball.heightVel -= GRAVITY * dt;
  ball.height += ball.heightVel * dt;
  if (ball.height <= 0) {
    ball.height = 0;
    ball.heightVel = ball.heightVel < -0.03 ? -ball.heightVel * BALL_TABLE_RESTITUTION : 0;
  }
}

function cushionContact(ball: Ball, axis: 'x' | 'y', sign: -1 | 1, spec: TableSpec): void {
  const r = ball.radius;
  const tangent = axis === 'x' ? 'y' : 'x';
  const normalSpeed = Math.abs(ball.vel[axis]);
  const tangentialSpeed = Math.abs(ball.vel[tangent]);
  // Han (2005): both the rail's restitution and its friction depend on the
  // impact, not fixed constants — a soft square hit behaves differently from
  // a fast glancing one.
  const e = cushionRestitution(normalSpeed);
  const mu = cushionFriction(Math.atan2(tangentialSpeed, Math.max(1e-9, normalSpeed)));
  ball.vel[axis] = -ball.vel[axis] * e;

  // 3D nose contact: the cushion's nose sits above the ball's equator by
  // (noseHeight - radius), so the contact point isn't level with the center.
  // Side spin (angular.y) and the rolling spin perpendicular to the rail both
  // drag across that elevated point, which changes the rebound angle and can
  // kick the ball up off the cloth very slightly, like a real nose strike.
  const h = Math.max(-r, Math.min(r, spec.cushionNoseHeight - r));
  const s = Math.sqrt(Math.max(0, r * r - h * h));
  const offAxis = sign * s; // contact offset from centre, along the rail-normal axis
  const offHeight = h; // contact offset from centre, vertical
  const angAxis = ball.angular[axis];
  const angTangent = ball.angular[tangent];
  const angVertical = ball.angular.y;

  // w x r, with r=(offAxis, offHeight, 0) and w=(angAxis, angVertical, angTangent)
  // in the local (axis, height, tangent) basis.
  const crossHeight = angTangent * offAxis;
  const crossTangent = angAxis * offHeight - angVertical * offAxis;
  const vContactTangent = ball.vel[tangent] + crossTangent;
  const vContactHeight = ball.heightVel + crossHeight;

  const slipMag = Math.hypot(vContactTangent, vContactHeight);
  if (slipMag > 1e-9) {
    const cap = mu * (1 + e) * normalSpeed;
    const fullStopFactor = 3.5; // same effective-inertia approximation as a single ball against an immovable wall
    const impulseMag = Math.min(cap, slipMag / fullStopFactor);
    const dTangent = -vContactTangent / slipMag * impulseMag;
    const dHeight = -vContactHeight / slipMag * impulseMag;
    ball.vel[tangent] += dTangent;
    ball.heightVel += dHeight;
    // angular change from this tangent-plane impulse: dw = r x dv / (0.4 r^2),
    // with r=(offAxis,offHeight,0), dv=(0,dHeight,dTangent).
    const invI = 1 / (0.4 * r * r);
    ball.angular[axis] += offHeight * dTangent * invI;
    ball.angular.y += -offAxis * dTangent * invI;
    ball.angular[tangent] += offAxis * dHeight * invI;
  }
  ball.state = 'sliding';
}

/** Solve for the earliest time t in [0, dt] at which two moving circles
 * (straight-line motion over the short sub-interval) first touch. */
function timeOfImpact(a: Ball, b: Ball, dt: number): number | null {
  const dpx = b.pos.x - a.pos.x, dpy = b.pos.y - a.pos.y;
  const dvx = b.vel.x - a.vel.x, dvy = b.vel.y - a.vel.y;
  const rSum = a.radius + b.radius;
  const distNow = Math.hypot(dpx, dpy);
  if (distNow <= rSum) return 0; // already touching/overlapping
  const A = dvx * dvx + dvy * dvy;
  const B = 2 * (dpx * dvx + dpy * dvy);
  const C = dpx * dpx + dpy * dpy - rSum * rSum;
  if (A < 1e-12) return null; // not moving relative to each other
  const disc = B * B - 4 * A * C;
  if (disc < 0) return null;
  const sq = Math.sqrt(disc);
  const t1 = (-B - sq) / (2 * A);
  if (t1 >= 0 && t1 <= dt) return t1;
  return null;
}

/** Normal + friction (English "throw") impulse for a ball-ball contact,
 * including angular impulses on both balls. Friction is clamped so it can
 * never reverse the tangential slip direction. */
function resolveBallBallImpact(a: Ball, b: Ball, events: PhysicsEvent[], elapsed: number): void {
  const dx = b.pos.x - a.pos.x, dy = b.pos.y - a.pos.y;
  const dist = Math.hypot(dx, dy) || 1e-6;
  const nx = dx / dist, ny = dy / dist;
  const tx = -ny, ty = nx;

  const relVelX = a.vel.x - b.vel.x, relVelY = a.vel.y - b.vel.y;
  const sep = relVelX * nx + relVelY * ny; // positive = approaching
  if (sep <= 0) return;
  const contactX = (a.pos.x + b.pos.x) / 2, contactY = (a.pos.y + b.pos.y) / 2;

  const invMa = 1 / a.mass, invMb = 1 / b.mass;
  const jn = sep * (1 + BALL_RESTITUTION) / (invMa + invMb);
  a.vel.x -= jn * nx * invMa; a.vel.y -= jn * ny * invMa;
  b.vel.x += jn * nx * invMb; b.vel.y += jn * ny * invMb;

  // Tangential slip at the contact point includes each ball's vertical-axis
  // (English) spin dragging across the point of contact -- this is what
  // "throws" the object ball off the pure geometric line.
  const contactVelATan = (a.vel.x * tx + a.vel.y * ty) + a.angular.y * a.radius;
  const contactVelBTan = (b.vel.x * tx + b.vel.y * ty) - b.angular.y * b.radius;
  const slip = contactVelATan - contactVelBTan;
  if (Math.abs(slip) > 1e-9) {
    const cap = BALL_BALL_FRICTION_MU * Math.abs(jn);
    const desired = -slip / (3.5 * (invMa + invMb)); // same effective-inertia approximation as the cushion model
    const jt = Math.max(-cap, Math.min(cap, desired));
    a.vel.x += jt * tx * invMa; a.vel.y += jt * ty * invMa;
    b.vel.x -= jt * tx * invMb; b.vel.y -= jt * ty * invMb;
    a.angular.y += jt * a.radius / (0.4 * a.mass * a.radius * a.radius);
    b.angular.y += jt * b.radius / (0.4 * b.mass * b.radius * b.radius);
  }

  a.state = 'sliding'; b.state = 'sliding';
  events.push({ type: 'ball-ball', a: a.id, b: b.id, t: elapsed, x: contactX, y: contactY, speed: sep });
}

/** Advance the whole table by one fixed timestep. Appends any collision events to `events`. */
export function stepPhysics(balls: Ball[], dt: number, elapsed: number, events: PhysicsEvent[], spec: TableSpec = TABLE_SPECS.threecushion): void {
  // --- ball-ball time-of-impact sub-stepping ---
  // Within this (tiny, 1/240s) step, find the earliest pair contact, advance
  // every ball in a straight line to that instant, resolve the impulse, and
  // repeat on the remaining time. Cloth/cushion friction's effect over such a
  // short sub-interval is negligible, so straight-line motion is a safe
  // approximation here; the full friction model still runs on whatever time
  // is left after the last collision.
  let remaining = dt;
  for (let guard = 0; guard < 8; guard++) {
    let bestT: number | null = null, bestA = -1, bestB = -1;
    for (let i = 0; i < balls.length; i++) {
      for (let j = i + 1; j < balls.length; j++) {
        if (balls[i].height > AIRBORNE_CLEARANCE || balls[j].height > AIRBORNE_CLEARANCE) continue;
        const t = timeOfImpact(balls[i], balls[j], remaining);
        if (t !== null && (bestT === null || t < bestT)) { bestT = t; bestA = i; bestB = j; }
      }
    }
    if (bestT === null) break;
    for (const ball of balls) {
      ball.pos = add(ball.pos, scale(ball.vel, bestT));
      integrateHeight(ball, bestT);
      integrateOrientation(ball, bestT);
    }
    resolveBallBallImpact(balls[bestA], balls[bestB], events, elapsed + (dt - remaining) + bestT);
    remaining -= bestT;
  }

  for (const ball of balls) {
    const r = ball.radius;
    if (ball.height > 0 || ball.heightVel !== 0) {
      // Airborne: no cloth contact, so no rolling friction or spin-driven curve —
      // just free-fall in height and a straight line in the table plane.
      integrateHeight(ball, remaining);
      integrateOrientation(ball, remaining);
      ball.pos = add(ball.pos, scale(ball.vel, remaining));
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
      const decel = Math.min(slidingFriction(slipSpeed) * GRAVITY, slipSpeed / (3.5 * remaining));
      const fx = -slip.x / slipSpeed * decel;
      const fy = -slip.y / slipSpeed * decel;
      ball.vel.x += fx*remaining; ball.vel.y += fy*remaining;
      ball.angular.x -= 2.5*fy/r*remaining;
      ball.angular.z += 2.5*fx/r*remaining;
    } else if (speed > STOP_SPEED_EPS) {
      ball.state = 'rolling';
      const decel = ROLLING_FRICTION_MU * GRAVITY;
      const next = Math.max(0, speed - decel*remaining);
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
    const spinDecel = (5 * SPINNING_FRICTION_MU * GRAVITY) / (2 * r) * remaining;
    if (ball.angular.y > 0) ball.angular.y = Math.max(0, ball.angular.y - spinDecel);
    else if (ball.angular.y < 0) ball.angular.y = Math.min(0, ball.angular.y + spinDecel);
    if (Math.abs(ball.angular.y) < ANGULAR_STOP_SPEED) ball.angular.y = 0;
    integrateOrientation(ball, remaining);
    ball.pos = add(ball.pos, scale(ball.vel, remaining));
  }

  // cushions
  for (const ball of balls) {
    if (ball.height > AIRBORNE_CLEARANCE) continue; // jumped clear of the rails
    const bounds = ballBounds(spec, ball.radius);
    if (ball.pos.x < bounds.minX) {
      ball.pos.x = bounds.minX;
      const impactSpeed = Math.abs(ball.vel.x);
      cushionContact(ball, 'x', -1, spec);
      events.push({ type: 'cushion', ball: ball.id, rail: 'left', t: elapsed, x: ball.pos.x, y: ball.pos.y, speed: impactSpeed });
    } else if (ball.pos.x > bounds.maxX) {
      ball.pos.x = bounds.maxX;
      const impactSpeed = Math.abs(ball.vel.x);
      cushionContact(ball, 'x', 1, spec);
      events.push({ type: 'cushion', ball: ball.id, rail: 'right', t: elapsed, x: ball.pos.x, y: ball.pos.y, speed: impactSpeed });
    }
    if (ball.pos.y < bounds.minY) {
      ball.pos.y = bounds.minY;
      const impactSpeed = Math.abs(ball.vel.y);
      cushionContact(ball, 'y', -1, spec);
      events.push({ type: 'cushion', ball: ball.id, rail: 'top', t: elapsed, x: ball.pos.x, y: ball.pos.y, speed: impactSpeed });
    } else if (ball.pos.y > bounds.maxY) {
      ball.pos.y = bounds.maxY;
      const impactSpeed = Math.abs(ball.vel.y);
      cushionContact(ball, 'y', 1, spec);
      events.push({ type: 'cushion', ball: ball.id, rail: 'bottom', t: elapsed, x: ball.pos.x, y: ball.pos.y, speed: impactSpeed });
    }
  }

  // Fallback: positional overlap push for any pair the TOI pass couldn't
  // resolve cleanly (numerical slop, simultaneous multi-way contacts). Should
  // rarely trigger.
  for (let i = 0; i < balls.length; i++) {
    for (let j = i + 1; j < balls.length; j++) {
      const a = balls[i], b = balls[j];
      if (a.height > AIRBORNE_CLEARANCE || b.height > AIRBORNE_CLEARANCE) continue;
      const delta = sub(b.pos, a.pos);
      const dist = length(delta);
      const minDist = a.radius + b.radius;
      if (dist < minDist && dist > 1e-6) {
        const normal = scale(delta, 1 / dist);
        const overlap = minDist - dist;
        a.pos = sub(a.pos, scale(normal, overlap / 2));
        b.pos = add(b.pos, scale(normal, overlap / 2));
        resolveBallBallImpact(a, b, events, elapsed);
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
    mass: b.mass,
    orientation: [...b.orientation],
    angular: {...b.angular},
    state: b.state,
    height: b.height,
    heightVel: b.heightVel,
  }));
}
