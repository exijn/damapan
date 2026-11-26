export const STOP_SPEED_EPS = 0.002; // below this, ball is considered stopped

export const BALL_RESTITUTION = 0.98; // ball-ball collision elasticity
export const BALL_BALL_FRICTION_MU = 0.09; // ball-ball contact (throw) friction
export const BALL_TABLE_RESTITUTION = 0.5; // small bounce when a hopping ball lands back on the cloth

// Cloth and rail coefficients below are tuned as a coherent system against an
// explicit product target: an ordinary full-power center-ball stroke should
// travel ~2-3 table circuits in each mode (see check-physics-sanity.cjs).
// Literature values alone (Han (2005)'s rail model, published cloth-friction
// measurements) only reach ~1-1.5 circuits here, well short of that -- and
// the dominant reason isn't rolling resistance: cushionContact() resets a
// ball to 'sliding' on every rail hit, so SLIDING_FRICTION_* gets re-paid at
// each bounce and dominates total travel far more than a single stroke's
// slide-to-roll transition would suggest. SLIDING_FRICTION_* below is
// therefore held lower than the literature figure, with ROLLING_FRICTION_MU
// raised a little above it to keep the tail of a shot (the last stretch
// before it stops) from crawling for several extra seconds. All of
// follow/draw/reverse-through-zero/cushion-rebound behavior was re-checked
// (check-shot-model.cjs, check-contact-physics.cjs, check-k2bil-
// calibration.cjs) and stayed coherent at these values.
export const GRAVITY = 9.80665; // m/s^2

export const SLIDING_FRICTION_LOW = 0.04; // mu, low-speed sliding-on-cloth limit
export const SLIDING_FRICTION_HIGH = 0.06; // mu, high-speed sliding-on-cloth limit
export const SLIDING_FRICTION_TRANSITION_SPEED = 1; // m/s, blend midpoint between the two above
export const ROLLING_FRICTION_MU = 0.012; // mu, pure-rolling resistance once slip reaches zero
export const SPINNING_FRICTION_MU = 0.0127; // mu, decay rate of spin about the vertical axis
export const SLIP_SPEED_THRESHOLD = 0.002; // m/s, contact-point slip below this = rolling, not sliding
export const ANGULAR_STOP_SPEED = 0.02; // rad/s, vertical spin below this is treated as zero

// Han (2005): rail restitution falls off with impact speed rather than being
// a fixed constant. Ceiling/floor raised a little above the literature
// figures (see the file header) as part of the same 2-3 circuit retune.
// Rebound ANGLE behavior (cushionFriction's incidence-angle response, used
// for the tangential/spin component) is unaffected by this change.
export const CUSHION_RESTITUTION_CEILING = 0.96; // near-level, gentle contact
export const CUSHION_RESTITUTION_FLOOR = 0.88; // fast, square contact
const CUSHION_RESTITUTION_SPEED_SCALE = 9; // m/s to fall most of the way from ceiling to floor
export function cushionRestitution(normalSpeed: number): number {
  const t = Math.max(0, normalSpeed) / CUSHION_RESTITUTION_SPEED_SCALE;
  const e = CUSHION_RESTITUTION_CEILING - (CUSHION_RESTITUTION_CEILING - CUSHION_RESTITUTION_FLOOR) * Math.min(1, t);
  return e;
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

// Cosmetic safety cap for non-cue-strike ball speeds (the four-ball opening
// scramble). A center-ball cue strike at full power tops out a little above
// this (~10 m/s), so it's generous rather than load-bearing.
export const MAX_BALL_SPEED = 10.5;

// --- Cue / tip (rigid-body impact model; Leckie & Greenleaf) ---
export const CUE_MASS = 0.54; // kg
export const TIP_RESTITUTION = 0.75;
export const TIP_DIAMETER = 0.0115; // m
export const TIP_FRICTION = 0.6;
/** Tip offset from ball center is clamped to this fraction of the ball radius. */
export const TIP_OFFSET_CLAMP_FRACTION = 0.7;
// Squirt (cue-ball deflection off the aim line) from the cue's end mass.
export const CUE_END_MASS = 0.012; // kg
export const CUE_END_INERTIA_COEFF = 1 / 3;

// --- Power -> cue-tip speed curve ---
// Power keeps its existing 0..1 UI meaning, mapped non-linearly so low power
// is easy to feather while full power still drives a multi-lap shot. The
// ceiling is calibrated against real cue-tip speed measurements, not just
// feel or table-circuit count: Kornfeind et al. 2015 (20 elite pool players)
// measured max follow/draw cue-tip speeds around 4.5 m/s; a snooker-player
// case study ("Acquiring Expertise in Precision Sport") saw ~4.0 m/s on a
// strong backspin shot and ~2.6-3.0 m/s on stun/stop shots. Full power here
// targets that measured 4.5 m/s ceiling itself (rather than treating it as
// a headroom figure never meant to be hit) now that the user has set an
// explicit ~2-3 table-circuit full-power target (see
// server/check-physics-sanity.cjs) -- still within the same literature
// range, not an arbitrary inflation. The previous curve topped out at 11 m/s
// cue speed (~14 m/s cue-ball speed after the tip-impact gain) -- roughly 3x
// a realistic hard shot; this remains far below that.
const POWER_CURVE: [number, number][] = [
  [0, 0.055],
  [0.06, 0.36],
  [0.20, 0.73],
  [0.50, 1.45],
  [0.75, 2.55],
  [1, 4.5],
];
export function mapPowerToCueSpeed(power: number): number {
  const p = Math.max(0, Math.min(1, power));
  for (let i = 1; i < POWER_CURVE.length; i++) {
    const [p0, v0] = POWER_CURVE[i - 1];
    const [p1, v1] = POWER_CURVE[i];
    if (p <= p1) {
      const t = (p - p0) / (p1 - p0 || 1);
      return v0 + (v1 - v0) * t;
    }
  }
  return POWER_CURVE[POWER_CURVE.length - 1][1];
}
