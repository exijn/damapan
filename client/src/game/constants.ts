export const MAX_SHOT_SPEED = 5.2; // m/s at 100% power
export const ROLLING_FRICTION = 0.48; // m/s^2 deceleration
export const STOP_SPEED_EPS = 0.002; // below this, ball is considered stopped

export const BALL_RESTITUTION = 0.98; // ball-ball collision elasticity
export const CUSHION_RESTITUTION = 0.86; // rail collision elasticity

export const CUSHION_SPIN_DEFLECTION = 0.55; // how much side spin bends cushion rebound angle
export const CUSHION_SPIN_LOSS = 0.65; // side spin retained multiplier after a cushion hit

export const PHYSICS_DT = 1 / 240; // fixed timestep (s)
export const MAX_HEADLESS_STEPS = 6000; // safety cap for fast-forward simulation (break shot)

export type BallColor = 'white' | 'yellow' | 'red1' | 'red2';
