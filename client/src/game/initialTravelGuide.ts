import { firstContact, type AimBall } from './firstContact';
import { ballBounds, type TableSpec } from './tableSpec';

export interface InitialTravelGuide {
  start: { x: number; y: number };
  end: { x: number; y: number };
  first: 'ball' | 'rail' | 'limit';
  /** Short, dimmer hint past a rail contact (angle-of-incidence reflection,
   * no spin-curve). Null past a ball contact -- cue-ball deflection depends
   * too much on spin to approximate honestly, so it's left unshown rather
   * than implying a solved path. */
  continuation: { x: number; y: number } | null;
}

export function canShowInitialGuide(state: {
  currentTurn: boolean; stationary: boolean; inputAvailable: boolean;
  aimMode: boolean; normalShot: boolean; pendingShot: boolean;
}): boolean {
  return state.currentTurn && state.stationary && state.inputAvailable && state.aimMode && state.normalShot && !state.pendingShot;
}

const CONTINUATION_REACH = 0.3;

/** Local, straight first segment only. The shot engine starts normal shots on
 * this heading; it does not apply side spin until a cushion is contacted.
 * Runs all the way to the first ball or the actual rail -- maxDistance is
 * just a generic safety cap (larger than any real table diagonal), not a
 * deliberate preview limit. */
export function initialTravelGuide(cue: AimBall, balls: AimBall[], angle: number, spec: TableSpec, maxDistance = 10): InitialTravelGuide | null {
  const dx = Math.cos(angle), dy = Math.sin(angle);
  const bounds = ballBounds(spec);
  const railX = Math.abs(dx) < 1e-10 ? Infinity : ((dx > 0 ? bounds.maxX : bounds.minX) - cue.x) / dx;
  const railY = Math.abs(dy) < 1e-10 ? Infinity : ((dy > 0 ? bounds.maxY : bounds.minY) - cue.y) / dy;
  const railDistance = Math.max(0, Math.min(railX, railY));
  const hit = firstContact(cue, balls, angle, spec);
  const ballDistance = hit?.distance ?? Infinity;
  const distance = Math.min(maxDistance, railDistance, ballDistance);
  if (distance <= spec.ballRadius + .005) return null;
  const first = ballDistance <= distance ? 'ball' : railDistance <= distance ? 'rail' : 'limit';
  const end = { x: cue.x + dx * distance, y: cue.y + dy * distance };
  let continuation: { x: number; y: number } | null = null;
  if (first === 'rail') {
    const hitXRail = railX <= railY;
    const reflectDx = hitXRail ? -dx : dx;
    const reflectDy = hitXRail ? dy : -dy;
    const reach = Math.min(CONTINUATION_REACH, maxDistance - distance);
    continuation = { x: end.x + reflectDx * reach, y: end.y + reflectDy * reach };
  }
  return {
    start: { x: cue.x + dx * (spec.ballRadius + .002), y: cue.y + dy * (spec.ballRadius + .002) },
    end,
    first,
    continuation,
  };
}
