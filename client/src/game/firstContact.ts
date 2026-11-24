import { BALL_RADIUS, PLAY_MIN_X, PLAY_MAX_X, PLAY_MIN_Y, PLAY_MAX_Y } from './constants';
export interface AimBall { id: string; x: number; y: number }
/** Straight ray against expanded ball circles, clipped by the first cushion. */
export function firstContact(cue: AimBall, balls: AimBall[], angle: number) {
  const dx = Math.cos(angle), dy = Math.sin(angle);
  const railX = Math.abs(dx) < 1e-10 ? Infinity : ((dx > 0 ? PLAY_MAX_X : PLAY_MIN_X) - cue.x) / dx;
  const railY = Math.abs(dy) < 1e-10 ? Infinity : ((dy > 0 ? PLAY_MAX_Y : PLAY_MIN_Y) - cue.y) / dy;
  let nearest = Math.max(0, Math.min(railX, railY));
  let result: { id: string; x: number; y: number; thickness: number; side: number } | null = null;
  for (const ball of balls) {
    if (ball.id === cue.id) continue;
    const x = ball.x - cue.x, y = ball.y - cue.y;
    const along = x * dx + y * dy;
    const lateral = dx * y - dy * x;
    const diameter = BALL_RADIUS * 2;
    if (along < 0 || Math.abs(lateral) >= diameter) continue;
    const t = along - Math.sqrt(diameter * diameter - lateral * lateral);
    if (t < 0 || t >= nearest) continue;
    nearest = t;
    result = { id: ball.id, x: (cue.x + dx*t + ball.x)/2, y: (cue.y + dy*t + ball.y)/2,
      thickness: Math.round((1 - Math.abs(lateral)/diameter)*100), side: Math.sign(lateral) };
  }
  return result;
}
