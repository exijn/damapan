import { MAX_SHOT_SPEED, PHYSICS } from './constants';
import { impactPoint, tableImpactPoint } from './impactPoint';
import type { Ball } from './physics';
import type { ShotInput } from './types';
import { fromAngle, scale } from './vec2';

/** Apply the same cue impact to a live shot or a short trajectory preview. */
export function applyCueStrike(cue: Ball, input: ShotInput): void {
  const spinTop = Math.max(-1, Math.min(1, input.spinTop));
  const spinSide = Math.max(-1, Math.min(1, input.spinSide));
  const dir = fromAngle(input.angleRad + spinSide * PHYSICS.squirtRadians);
  const power = Math.max(0.05, Math.min(1, input.power));
  const cueSpeed = PHYSICS.baseCueSpeed * power + (MAX_SHOT_SPEED - PHYSICS.baseCueSpeed) * power ** PHYSICS.highPowerExponent;
  const elevation = input.mode === 'masse' ? 75 * Math.PI / 180 : 0;
  const r = cue.radius;
  if (input.mode === 'masse') {
    const point = tableImpactPoint(spinTop, spinSide, r);
    const a = Math.hypot(point.x, point.z), b = point.y;
    const k = 1 + 2.5 * (a * a + b * b) / (r * r);
    const speed = cueSpeed * (1 + PHYSICS.cueTipRestitution) / (1 + k / PHYSICS.cueMassRatio);
    const horizontal = speed * Math.cos(elevation), downward = -speed * Math.sin(elevation);
    const torque = 2.5 / (r * r);
    cue.vel = scale(dir, horizontal);
    cue.angular = {
      x: torque * (point.y * horizontal * dir.y - point.z * downward),
      y: torque * (point.z * horizontal * dir.x - point.x * horizontal * dir.y),
      z: torque * (point.x * downward - point.y * horizontal * dir.x),
    };
  } else {
    const point = impactPoint(spinTop, spinSide, r);
    const k = 1 + 2.5 * (point.lateral ** 2 + point.vertical ** 2) / (r * r);
    const speed = cueSpeed * (1 + PHYSICS.cueTipRestitution) / (1 + k / PHYSICS.cueMassRatio);
    cue.vel = scale(dir, speed);
    cue.angular = {
      x: 2.5 * point.vertical * speed * dir.y / (r * r),
      y: -2.5 * point.lateral * speed / (r * r),
      z: -2.5 * point.vertical * speed * dir.x / (r * r),
    };
  }
}
