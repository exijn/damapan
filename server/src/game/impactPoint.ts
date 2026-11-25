import { TIP_OFFSET_CLAMP_FRACTION } from './constants';

export type ContactFrame = 'normal' | 'masse';
export const CONTACT_OFFSET_FRACTION = TIP_OFFSET_CLAMP_FRACTION;
const CONTACT_LIMIT_FRACTION = TIP_OFFSET_CLAMP_FRACTION;

/** Normal shot: vertical is world up; lateral is the shooter's right when
 * looking along (cos aim, sin aim). Neither axis follows the camera.
 * The dial's full deflection (+-1) reaches the 0.7R tip-offset clamp. */
export function impactPoint(top: number, side: number, radius: number) {
  const rawTop = top * radius * CONTACT_OFFSET_FRACTION;
  const rawSide = side * radius * CONTACT_OFFSET_FRACTION;
  const radial = Math.hypot(rawTop, rawSide);
  const fit = radial > radius * CONTACT_LIMIT_FRACTION ? radius * CONTACT_LIMIT_FRACTION / radial : 1;
  const vertical = rawTop * fit;
  const lateral = rawSide * fit;
  return { vertical, lateral, depth: Math.sqrt(radius * radius - vertical * vertical - lateral * lateral) };
}

/** Masse: a fixed overhead table frame, +side toward the right rail (+x),
 * +top toward the top rail (-z), with the contact on the upper hemisphere. */
export function tableImpactPoint(top: number, side: number, radius: number) {
  const rawX = side * radius * CONTACT_OFFSET_FRACTION;
  const rawZ = -top * radius * CONTACT_OFFSET_FRACTION;
  const radial = Math.hypot(rawX, rawZ);
  const fit = radial > radius * CONTACT_LIMIT_FRACTION ? radius * CONTACT_LIMIT_FRACTION / radial : 1;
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
  return {
    x: x - forwardX * point.depth + forwardZ * point.lateral,
    y: radius + point.vertical,
    z: z - forwardZ * point.depth - forwardX * point.lateral,
    ...point,
  };
}
