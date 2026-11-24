import { firstContact, type AimBall } from './firstContact';
import { ballBounds, type TableSpec } from './tableSpec';

export interface InitialTravelGuide {
  start: { x: number; y: number };
  end: { x: number; y: number };
  first: 'ball' | 'rail' | 'limit';
}

export function canShowInitialGuide(state: {
  currentTurn: boolean; stationary: boolean; inputAvailable: boolean;
  aimMode: boolean; normalShot: boolean; pendingShot: boolean;
}): boolean {
  return state.currentTurn && state.stationary && state.inputAvailable && state.aimMode && state.normalShot && !state.pendingShot;
}

/** Local, straight first segment only. The shot engine starts normal shots on
 * this heading; it does not apply side spin until a cushion is contacted. */
export function initialTravelGuide(cue: AimBall, balls: AimBall[], angle: number, spec: TableSpec, maxDistance = .85): InitialTravelGuide | null {
  const dx = Math.cos(angle), dy = Math.sin(angle);
  const bounds = ballBounds(spec);
  const railX = Math.abs(dx) < 1e-10 ? Infinity : ((dx > 0 ? bounds.maxX : bounds.minX) - cue.x) / dx;
  const railY = Math.abs(dy) < 1e-10 ? Infinity : ((dy > 0 ? bounds.maxY : bounds.minY) - cue.y) / dy;
  const railDistance = Math.max(0, Math.min(railX, railY));
  const hit = firstContact(cue, balls, angle, spec);
  const ballDistance = hit?.distance ?? Infinity;
  const distance = Math.min(maxDistance, railDistance, ballDistance);
  if (distance < .015) return null;
  const first = ballDistance <= distance ? 'ball' : railDistance <= distance ? 'rail' : 'limit';
  return {
    start: { x: cue.x + dx * Math.min(spec.ballRadius * .8, distance * .25), y: cue.y + dy * Math.min(spec.ballRadius * .8, distance * .25) },
    end: { x: cue.x + dx * distance, y: cue.y + dy * distance },
    first,
  };
}
