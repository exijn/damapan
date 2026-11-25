import { PHYSICS } from './constants';
export type ContactFrame = 'normal' | 'masse';
export const CONTACT_OFFSET_FRACTION = PHYSICS.maxContactOffset;
/** Normal contacts are cue-relative; the UI square is clipped to a 0.5R disk. */
export function impactPoint(top: number, side: number, radius: number) {
  const rawTop = Math.max(-1, Math.min(1, top)) * radius * CONTACT_OFFSET_FRACTION;
  const rawSide = Math.max(-1, Math.min(1, side)) * radius * CONTACT_OFFSET_FRACTION;
  const radial = Math.hypot(rawTop, rawSide);
  const fit = radial > radius * CONTACT_OFFSET_FRACTION ? radius * CONTACT_OFFSET_FRACTION / radial : 1;
  const vertical = rawTop * fit, lateral = rawSide * fit;
  return { vertical, lateral, depth: Math.sqrt(radius * radius - vertical * vertical - lateral * lateral) };
}
/** Masse contact coordinates stay fixed in the overhead table frame. */
export function tableImpactPoint(top: number, side: number, radius: number) {
  const rawX = Math.max(-1, Math.min(1, side)) * radius * CONTACT_OFFSET_FRACTION;
  const rawZ = -Math.max(-1, Math.min(1, top)) * radius * CONTACT_OFFSET_FRACTION;
  const radial = Math.hypot(rawX, rawZ);
  const fit = radial > radius * CONTACT_OFFSET_FRACTION ? radius * CONTACT_OFFSET_FRACTION / radial : 1;
  const x = rawX * fit, z = rawZ * fit;
  return { x, y: Math.sqrt(radius * radius - x * x - z * z), z };
}
export function impactMarker(top: number, side: number, frame: ContactFrame = 'normal') {
  if (frame === 'masse') {
    const point = tableImpactPoint(top, side, 1);
    return { left: 50 + point.x * 50, top: 50 + point.z * 50 };
  }
  const point = impactPoint(top, side, 1);
  return { left: 50 + point.lateral * 50, top: 50 - point.vertical * 50 };
}
export function cueTipPosition(x: number, z: number, angle: number, top: number, side: number, radius: number, frame: ContactFrame = 'normal') {
  if (frame === 'masse') {
    const point = tableImpactPoint(top, side, radius);
    return { x: x + point.x, y: radius + point.y, z: z + point.z };
  }
  const point = impactPoint(top, side, radius);
  const forwardX = Math.cos(angle), forwardZ = Math.sin(angle);
  return { x: x - forwardX * point.depth + forwardZ * point.lateral,
    y: radius + point.vertical,
    z: z - forwardZ * point.depth - forwardX * point.lateral, ...point };
}
