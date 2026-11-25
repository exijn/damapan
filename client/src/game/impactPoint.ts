/** The shooter looks along (cos aim, sin aim). Positive side is always the
 * shooter's right, regardless of the active camera. */
export function impactPoint(top: number, side: number, radius: number) {
  const rawTop = top * radius * .76;
  const rawSide = side * radius * .76;
  const radial = Math.hypot(rawTop, rawSide);
  const fit = radial > radius * .82 ? radius * .82 / radial : 1;
  const vertical = rawTop * fit;
  const lateral = rawSide * fit;
  return { vertical, lateral, depth: Math.sqrt(radius * radius - vertical * vertical - lateral * lateral) };
}

export function impactMarker(top: number, side: number) {
  const point = impactPoint(top, side, 1);
  return { left: 50 + point.lateral * 50, top: 50 - point.vertical * 50 };
}

export function cueTipPosition(x: number, z: number, angle: number, top: number, side: number, radius: number) {
  const point = impactPoint(top, side, radius);
  const forwardX = Math.cos(angle), forwardZ = Math.sin(angle);
  return {
    x: x - forwardX * point.depth + forwardZ * point.lateral,
    y: radius + point.vertical,
    z: z - forwardZ * point.depth - forwardX * point.lateral,
    ...point,
  };
}
