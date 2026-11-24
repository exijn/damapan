import { ballBounds, TABLE_SPECS, type TableSpec } from './tableSpec';
export interface AimBall { id: string; x: number; y: number }
/** Straight ray against expanded ball circles, clipped by the first cushion. */
export function firstContact(cue: AimBall, balls: AimBall[], angle: number, spec: TableSpec = TABLE_SPECS.threecushion) {
  const dx = Math.cos(angle), dy = Math.sin(angle);
  const bounds = ballBounds(spec);
  const railX = Math.abs(dx) < 1e-10 ? Infinity : ((dx > 0 ? bounds.maxX : bounds.minX) - cue.x) / dx;
  const railY = Math.abs(dy) < 1e-10 ? Infinity : ((dy > 0 ? bounds.maxY : bounds.minY) - cue.y) / dy;
  let nearest = Math.max(0, Math.min(railX, railY));
  let result: { id: string; x: number; y: number; offset: number; distance: number } | null = null;
  for (const ball of balls) {
    if (ball.id === cue.id) continue;
    const x = ball.x - cue.x, y = ball.y - cue.y;
    const along = x * dx + y * dy;
    const lateral = dx * y - dy * x;
    const diameter = spec.ballRadius * 2;
    if (along < 0 || Math.abs(lateral) >= diameter) continue;
    const t = along - Math.sqrt(diameter * diameter - lateral * lateral);
    if (t < 0 || t >= nearest) continue;
    nearest = t;
    result = { id: ball.id, x: (cue.x + dx*t + ball.x)/2, y: (cue.y + dy*t + ball.y)/2, offset: lateral / diameter, distance: t };
  }
  return result;
}
