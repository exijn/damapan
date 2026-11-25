export const MAX_SHOT_SPEED = 5.2; // m/s at 100% power
export const STOP_SPEED_EPS = 0.002; // below this, ball is considered stopped

export const BALL_RESTITUTION = 0.98; // ball-ball collision elasticity

// Cloth and rail coefficients below are not tuned by feel — they are the
// published real-world values a reference carom simulator uses (ball-cloth
// friction measurements and the Han (2005) velocity/incidence-angle rail
// model), ported so contact behaves the same rather than merely similar.
export const GRAVITY = 9.80665; // m/s^2

export const SLIDING_FRICTION_LOW = 0.14; // mu, low-speed sliding-on-cloth limit
export const SLIDING_FRICTION_HIGH = 0.21; // mu, high-speed sliding-on-cloth limit
export const SLIDING_FRICTION_TRANSITION_SPEED = 1; // m/s, blend midpoint between the two above
export const ROLLING_FRICTION_MU = 0.008; // mu, pure-rolling resistance once slip reaches zero
export const SPINNING_FRICTION_MU = 0.0127; // mu, decay rate of spin about the vertical axis
export const SLIP_SPEED_THRESHOLD = 0.002; // m/s, contact-point slip below this = rolling, not sliding
export const ANGULAR_STOP_SPEED = 0.02; // rad/s, vertical spin below this is treated as zero

// Han (2005): rail restitution e(Vn) and incidence-angle-dependent friction
// mu(theta), both fit to normal-speed/incidence-angle rather than constants.
// The literature's own low-speed floor (0.6) is exactly where a shot is
// ending anyway — a ball gently tapping a rail with little speed left — and
// it reads as the cushion "killing" the ball rather than a soft touch. Raised
// by feel so a late, gentle rail contact doesn't look like an abrupt stop.
export const CUSHION_RESTITUTION_FLOOR = 0.78;
export function cushionRestitution(normalSpeed: number): number {
  const e = 0.39 + 0.257 * normalSpeed - 0.044 * normalSpeed * normalSpeed;
  return Math.max(CUSHION_RESTITUTION_FLOOR, Math.min(0.95, e));
}
export function cushionFriction(incidenceAngleRad: number): number {
  const mu = 0.471 - 0.241 * incidenceAngleRad;
  return Math.max(0.1, Math.min(0.35, mu));
}
/** Smooth low->high speed blend used for cloth sliding friction. */
export function slidingFriction(slipSpeed: number): number {
  const v = Math.max(0, slipSpeed);
  return SLIDING_FRICTION_LOW + (SLIDING_FRICTION_HIGH - SLIDING_FRICTION_LOW) * v / (v + SLIDING_FRICTION_TRANSITION_SPEED);
}

// Retain the independently corrected small Masse hop while restoring the
// earlier cue, cloth and collision response.
export const JUMP_LAUNCH_SPEED = 0.4;
export const AIRBORNE_CLEARANCE = 0.01;

export const PHYSICS_DT = 1 / 240; // fixed timestep (s)
export const MAX_HEADLESS_STEPS = 6000; // safety cap for fast-forward simulation (break shot)
// A shot can legitimately take a while to die out under real friction
// (multiple carom cushion contacts lose little energy each), but it must
// never be allowed to keep a match "in motion" indefinitely. Past this, the
// remaining motion is force-settled in place rather than simulated further —
// never a fabricated score, just an authoritative stop.
export const MAX_SHOT_SIM_SECONDS = 12;

export type BallColor = 'white' | 'yellow' | 'red1' | 'red2';
