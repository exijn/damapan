import { PHYSICS_DT } from './constants';
import { strikeCueBall } from './engine';
import { cloneBalls, isMoving, stepPhysics, type Ball, type PhysicsEvent } from './physics';
import type { TableSpec } from './tableSpec';
import type { ShotInput } from './types';

export interface AimPreviewSegment {
  start: { x: number; y: number };
  end: { x: number; y: number };
}

export interface AimPreview {
  start: { x: number; y: number };
  end: { x: number; y: number };
  first: 'ball' | 'cushion' | 'none';
  /** Short, faded continuation of the cue ball's own path past the first event. */
  cueContinuation: { x: number; y: number } | null;
  /** Short, faded hint of the object ball's direction right after contact. */
  objectBallContinuation: AimPreviewSegment | null;
  /** Contact/"thickness" hint for the first ball actually struck in this same
   * simulation -- offset is the signed lateral separation (fraction of ball
   * diameter) between the two centres at the moment of impact, measured
   * against the cue ball's ACTUAL travel direction just before contact, not
   * the raw aim angle. That direction already reflects squirt and any
   * cushion bounce beforehand, so side-spin shots that curve into a thinner
   * or thicker hit than a straight-line guess would suggest are shown
   * correctly instead of a separate, squirt-blind approximation. */
  contact: { target: 'white' | 'yellow' | 'red'; offset: number } | null;
}

/** How much of the real simulated outcome the guide actually shows. Keeping
 * these short (rather than the full multi-cushion path) is deliberate -- a
 * full solved path would make the game too easy. */
export const AIM_PREVIEW_REVEAL = {
  cueContinuationLength: 0.16, // m, past the first event
  objectBallLength: 0.12, // m, object-ball direction hint
  maxSimSeconds: 2.5, // safety cap so a freak shot can't run the preview forever
};

/** Power the guide always previews at, regardless of the player's actual
 * charge level. Squirt angle and spin-driven curve depend only on the tip
 * offset (cueStrikeSpeed's squirtAngle formula has no power term), so this
 * changes how FAR the preview reaches, never the direction it reaches in --
 * the real first-contact geometry is unaffected. Fixed high so the guide
 * reliably reaches a real contact (ball or cushion) even while the player has
 * barely started charging; the actual fired shot still uses the real power
 * from controls.shotInput(), never this constant. */
export const AIM_PREVIEW_POWER = 1;

/** Runs the exact same shot creation as a real shot (shared `strikeCueBall`,
 * same squirt/spin/physics constants) on a cloned ball set, so the preview
 * can never drift from what the shot will actually do -- including masse
 * (strikeCueBall's masse branch and stepPhysics's airborne/landing handling
 * are both already shared code, so there is no cheaper separate masse path
 * worth maintaining; the guide just shows the ball's actual table-plane
 * path through its brief hop). */
export function simulateAimPreview(cueId: string, balls: Ball[], input: ShotInput, spec: TableSpec): AimPreview | null {
  const sim = cloneBalls(balls);
  const cue = sim.find((b) => b.id === cueId);
  if (!cue) return null;
  const start = { x: cue.pos.x, y: cue.pos.y };
  strikeCueBall(cue, input);

  const events: PhysicsEvent[] = [];
  let elapsed = 0;
  let firstEventType: 'ball' | 'cushion' | null = null;
  let objectBallId: string | null = null;
  let contact: AimPreview['contact'] = null;
  // Snapshot of the struck ball's position/velocity at the INSTANT of
  // contact, not wherever it's ended up once the loop later exits (which, by
  // then, has let it keep moving/bounce for however long the cue ball's own
  // continuation capture happened to take) -- that mismatch was rendering
  // the object-ball hint as a stroke floating nowhere near the real contact.
  let objectBallAtContact: { pos: { x: number; y: number }; vel: { x: number; y: number } } | null = null;
  let endPoint = { ...start };
  let continuationPoint: { x: number; y: number } | null = null;
  let continuationTravelled = 0;
  let prevCuePos = { ...start };

  const maxSteps = Math.ceil(AIM_PREVIEW_REVEAL.maxSimSeconds / PHYSICS_DT);
  for (let i = 0; i < maxSteps; i++) {
    const preStepVel = { x: cue.vel.x, y: cue.vel.y };
    stepPhysics(sim, PHYSICS_DT, elapsed, events, spec);
    elapsed += PHYSICS_DT;
    const stepLength = Math.hypot(cue.pos.x - prevCuePos.x, cue.pos.y - prevCuePos.y);
    prevCuePos = { x: cue.pos.x, y: cue.pos.y };

    if (!firstEventType) {
      const ev = events.find((e) => (e.type === 'cushion' && e.ball === cueId) || (e.type === 'ball-ball' && (e.a === cueId || e.b === cueId)));
      endPoint = { x: cue.pos.x, y: cue.pos.y };
      if (ev) {
        firstEventType = ev.type === 'cushion' ? 'cushion' : 'ball';
        if (ev.type === 'ball-ball') {
          objectBallId = ev.a === cueId ? ev.b : ev.a;
          const target = sim.find((b) => b.id === objectBallId);
          // Use the cue ball's travel direction from just before this step
          // (pre-collision) -- by the time the event is recorded its
          // velocity already reflects the collision response.
          const speed = Math.hypot(preStepVel.x, preStepVel.y);
          if (target && speed > 1e-6) {
            const dx = preStepVel.x / speed, dy = preStepVel.y / speed;
            const diameter = cue.radius + target.radius; // == 2R for same-radius balls
            const lateral = dx * (target.pos.y - prevCuePos.y) - dy * (target.pos.x - prevCuePos.x);
            contact = { target: objectBallId === 'white' || objectBallId === 'yellow' ? objectBallId : 'red', offset: lateral / diameter };
          }
          if (target) objectBallAtContact = { pos: { ...target.pos }, vel: { ...target.vel } };
        }
      }
    } else {
      continuationTravelled += stepLength;
      continuationPoint = { x: cue.pos.x, y: cue.pos.y };
      // Stop as soon as the part we actually display is captured -- no need
      // to keep simulating a path the guide will never reveal.
      if (continuationTravelled >= AIM_PREVIEW_REVEAL.cueContinuationLength) break;
    }
    if (!isMoving(sim)) break;
  }

  let objectBallContinuation: AimPreviewSegment | null = null;
  if (objectBallAtContact) {
    const { pos, vel } = objectBallAtContact;
    const speed = Math.hypot(vel.x, vel.y);
    if (speed > 1e-4) {
      const dirX = vel.x / speed, dirY = vel.y / speed;
      objectBallContinuation = {
        start: { x: pos.x, y: pos.y },
        end: { x: pos.x + dirX * AIM_PREVIEW_REVEAL.objectBallLength, y: pos.y + dirY * AIM_PREVIEW_REVEAL.objectBallLength },
      };
    }
  }

  return { start, end: endPoint, first: firstEventType ?? 'none', cueContinuation: continuationPoint, objectBallContinuation, contact };
}
