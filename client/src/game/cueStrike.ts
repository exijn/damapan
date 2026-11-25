import {
  CUE_END_INERTIA_COEFF,
  CUE_END_MASS,
  CUE_MASS,
  TIP_FRICTION,
  TIP_RESTITUTION,
  mapPowerToCueSpeed,
} from './constants';

/** Rigid cue-tip impact model (Leckie & Greenleaf / the standard pooltool
 * cue-strike formulas). Takes the clamped tip offset (vertical/lateral, in
 * metres, already limited to 0.7R by impactPoint) and returns the resulting
 * ball speed, a miscue flag/damping factor, and the squirt angle. Spin itself
 * is computed by the caller from the same (verified, sign-fixed) tip
 * coordinate systems used for normal and masse shots. */
export interface CueStrikeSpeed {
  /** Ball speed immediately after contact, m/s. */
  ballSpeed: number;
  /** True if the tip offset exceeds what tip friction can grip without slipping. */
  miscue: boolean;
  /** 0..1, how much of the nominal impulse/spin actually transferred (1 = clean hit). */
  gripFactor: number;
  /** Radians; deflection of the cue ball's path off the aim line from squirt (unsigned). */
  squirtAngle: number;
}

export function cueStrikeSpeed(power: number, offsetVertical: number, offsetLateral: number, ballRadius: number, ballMass: number): CueStrikeSpeed {
  const cueSpeed = mapPowerToCueSpeed(power);
  const radial = Math.min(ballRadius * 0.999, Math.hypot(offsetVertical, offsetLateral));
  const theta = Math.asin(radial / ballRadius);

  // A miscue is when tan(theta) would require more tangential grip than the
  // tip's friction can supply (tan(theta) > tipFriction, around 0.51R for
  // tipFriction=0.6) -- the tip skids across the surface instead of gripping it.
  const miscue = Math.tan(theta) > TIP_FRICTION;
  const gripFactor = miscue ? Math.max(0.15, Math.min(1, TIP_FRICTION / Math.tan(theta))) : 1;

  const e = TIP_RESTITUTION;
  const massRatio = ballMass / CUE_MASS;
  const ballSpeed = ((1 + e) * cueSpeed) / (1 + massRatio + (Math.sin(theta) ** 2) / 0.4) * gripFactor;

  // Alciatore's end-mass squirt model: the cue's small effective "end mass"
  // (not its full mass -- the cue can pivot about its balance point) resists
  // sideways deflection far less than a rigid rod would, so some of the
  // sideways offset shows up as the cue ball's path bending off the aim line,
  // opposite the side spin it imparts.
  //
  // tan(squirt) = 2.5*x*sqrt(1-x^2) / (1 + m_ball/m_e + 2.5*(1-x^2)), x = offset/R.
  // The earlier `atan(x * m_ball/(m_ball+m_e))` was not this formula -- it grew
  // ~linearly with x and had no high-offset rolloff, overstating squirt by
  // roughly an order of magnitude at large side spin.
  const effectiveEndMass = CUE_END_MASS / CUE_END_INERTIA_COEFF;
  const x = offsetLateral / ballRadius;
  const oneMinusX2 = Math.max(0, 1 - x * x);
  const squirtNumerator = 2.5 * x * Math.sqrt(oneMinusX2);
  const squirtDenominator = 1 + ballMass / effectiveEndMass + 2.5 * oneMinusX2;
  const squirtAngle = Math.atan(squirtNumerator / squirtDenominator);

  return { ballSpeed, miscue, gripFactor, squirtAngle };
}

/** Spin about the aim axis is gradually suppressed as the cue elevates toward
 * a masse stroke: full at <=15 degrees, ~0.57 at >=72 degrees, smoothstep between. */
export function elevationSpinFactor(elevationRad: number): number {
  const deg = (elevationRad * 180) / Math.PI;
  const lo = 15, hi = 72, loFactor = 1, hiFactor = 0.57;
  if (deg <= lo) return loFactor;
  if (deg >= hi) return hiFactor;
  const t = (deg - lo) / (hi - lo);
  const smooth = t * t * (3 - 2 * t);
  return loFactor + (hiFactor - loFactor) * smooth;
}
