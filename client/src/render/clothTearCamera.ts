import { ArcRotateCamera, Vector3 } from '@babylonjs/core';
import type { ClothTear } from './clothTearVisual';

/** Moves the existing overhead camera toward the confirmed table-space nick. */
export function focusClothTear(camera: ArcRotateCamera, tear: ClothTear | null, normalRadius: number, dt: number, restoring: boolean): boolean {
  if (!tear && !restoring) return false;
  const blend = 1 - Math.exp(-Math.min(.1, dt) * 3.2);
  camera.lowerRadiusLimit = tear ? .48 : 1.5;
  const goal = tear ? new Vector3(tear.x, 0, tear.y) : Vector3.Zero();
  // setTarget() recomputes ArcRotateCamera's alpha/beta from its current
  // position. During a close zoom that swings the lens below the table.
  camera.target.copyFrom(Vector3.Lerp(camera.target, goal, blend));
  camera.radius += ((tear ? .65 : normalRadius) - camera.radius) * blend;
  if (tear) return true;
  if (Math.abs(camera.radius - normalRadius) < .005 && camera.target.length() < .005) {
    camera.radius = normalRadius;
    camera.target.copyFrom(Vector3.Zero());
    return false;
  }
  return true;
}
