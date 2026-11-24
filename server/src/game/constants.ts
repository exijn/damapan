export const MAX_SHOT_SPEED = 5.2; // m/s at 100% power
export const ROLLING_FRICTION = 0.48; // m/s^2 deceleration
export const STOP_SPEED_EPS = 0.002; // below this, ball is considered stopped

export const BALL_RESTITUTION = 0.98; // ball-ball collision elasticity
export const CUSHION_RESTITUTION = 0.86; // rail collision elasticity

export const CUSHION_FRICTION = 0.28; // tangential impulse bounded by the normal cushion impact

export const GRAVITY = 9.8; // m/s^2, free-fall while a masse/dig shot is airborne
export const JUMP_LAUNCH_SPEED = 1.9; // m/s vertical launch at full power for a masse/dig shot
export const AIRBORNE_CLEARANCE = 1e-4; // height above which a ball clears rails and other balls

export const PHYSICS_DT = 1 / 240; // fixed timestep (s)
export const MAX_HEADLESS_STEPS = 6000; // safety cap for fast-forward simulation (break shot)

export type BallColor = 'white' | 'yellow' | 'red1' | 'red2';
