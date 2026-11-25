/** All billiards tuning lives here, in SI units. */
export const PHYSICS = {
  gravity: 9.80665,
  step: 0.001,
  stopSpeed: 0.002,
  angularStopSpeed: 0.02,
  slipThreshold: 0.002,
  cueMassRatio: 2.4,
  cueTipRestitution: 0.75,
  baseCueSpeed: 7.2,
  maxCueSpeed: 10.8,
  highPowerExponent: 5,
  maxContactOffset: 0.50,
  squirtRadians: 1.5 * Math.PI / 180,
  ballRestitution: 0.94,
  clothSlidingFriction: 0.20,
  clothRollingFriction: 0.008,
  clothSpinningFriction: 0.0127,
  cushionSlidingFriction: 0.20,
  cushionEnergyRestitution: 0.98,
  cushionRigidSpeedLimit: 5,
  cushionRigidSlope: 0.035,
  cushionHighSpeedSlope: 0.07,
  cushionCompressionSteps: 12,
  cushionRestitutionSteps: 12,
  maxMasseHopSpeed: 0.40,
  airborneClearance: 0.01,
  maxHeadlessSteps: 30000,
  maxShotSeconds: 30,
} as const;
export const MAX_SHOT_SPEED = PHYSICS.maxCueSpeed;
export const STOP_SPEED_EPS = PHYSICS.stopSpeed;
export const BALL_RESTITUTION = PHYSICS.ballRestitution;
export const GRAVITY = PHYSICS.gravity;
export const ROLLING_FRICTION_MU = PHYSICS.clothRollingFriction;
export const SPINNING_FRICTION_MU = PHYSICS.clothSpinningFriction;
export const SLIP_SPEED_THRESHOLD = PHYSICS.slipThreshold;
export const ANGULAR_STOP_SPEED = PHYSICS.angularStopSpeed;
export const JUMP_LAUNCH_SPEED = PHYSICS.maxMasseHopSpeed;
export const AIRBORNE_CLEARANCE = PHYSICS.airborneClearance;
export const PHYSICS_DT = PHYSICS.step;
export const MAX_HEADLESS_STEPS = PHYSICS.maxHeadlessSteps;
export const MAX_SHOT_SIM_SECONDS = PHYSICS.maxShotSeconds;
export type BallColor = 'white' | 'yellow' | 'red1' | 'red2';
