// Standard Korean carom table (4구/3구 공용), unit: meters
export const TABLE_WIDTH = 2.84; // long rail direction (x)
export const TABLE_HEIGHT = 1.42; // short rail direction (y)
export const BALL_RADIUS = 0.03075; // 61.5mm diameter ball
export const CUSHION_MARGIN = BALL_RADIUS; // cushion contact offset

export const PLAY_MIN_X = -TABLE_WIDTH / 2 + CUSHION_MARGIN;
export const PLAY_MAX_X = TABLE_WIDTH / 2 - CUSHION_MARGIN;
export const PLAY_MIN_Y = -TABLE_HEIGHT / 2 + CUSHION_MARGIN;
export const PLAY_MAX_Y = TABLE_HEIGHT / 2 - CUSHION_MARGIN;

export const MAX_SHOT_SPEED = 5.2; // m/s at 100% power
export const MIN_SHOT_SPEED = 0.35;
export const ROLLING_FRICTION = 1.25; // m/s^2 deceleration
export const STOP_SPEED_EPS = 0.015; // below this, ball is considered stopped

export const BALL_RESTITUTION = 0.98; // ball-ball collision elasticity
export const CUSHION_RESTITUTION = 0.76; // rail collision elasticity

export const SPIN_DECAY = 0.985; // per physics step decay of remaining spin
export const FOLLOW_DRAW_ACCEL = 1.6; // extra accel/decel from top/back spin while rolling
export const SIDE_SPIN_CURVE = 0.9; // lateral accel factor from side spin while rolling
export const CUSHION_SPIN_DEFLECTION = 0.55; // how much side spin bends cushion rebound angle
export const CUSHION_SPIN_LOSS = 0.65; // side spin retained multiplier after a cushion hit
export const COLLISION_SPIN_TRANSFER = 0.8; // how much follow/draw spin pushes cue ball after ball hit

export const PHYSICS_DT = 1 / 240; // fixed timestep (s)
export const MAX_HEADLESS_STEPS = 6000; // safety cap for fast-forward simulation (break shot)

export type BallColor = 'white' | 'yellow' | 'red1' | 'red2';
