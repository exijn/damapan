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
}

/** How much of the real simulated outcome the guide actually shows. Keeping
 * these short (rather than the full multi-cushion path) is deliberate -- a
 * full solved path would make the game too easy. */
export const AIM_PREVIEW_REVEAL = {
  cueContinuationLength: 0.35, // m, past the first event
  objectBallLength: 0.25, // m, object-ball direction hint
  maxSimSeconds: 2.5, // safety cap so a freak shot can't run the preview forever
};

/** Runs the exact same shot creation as a real shot (shared `strikeCueBall`,
 * same squirt/spin/physics constants) on a cloned ball set, so the preview
 * can never drift from what the shot will actually do. Masse isn't previewed
 * here -- the elevated-cue aiming frame keeps its existing geometric hint. */
export function simulateAimPreview(cueId: string, balls: Ball[], input: ShotInput, spec: TableSpec): AimPreview | null {
  if (input.mode === 'masse') return null;
  const sim = cloneBalls(balls);
  const cue = sim.find((b) => b.id === cueId);
  if (!cue) return null;
  const start = { x: cue.pos.x, y: cue.pos.y };
  strikeCueBall(cue, input);

  const events: PhysicsEvent[] = [];
  let elapsed = 0;
  let firstEventType: 'ball' | 'cushion' | null = null;
  let objectBallId: string | null = null;
  let endPoint = { ...start };
  let continuationPoint: { x: number; y: number } | null = null;
  let continuationTravelled = 0;
  let prevCuePos = { ...start };

  const maxSteps = Math.ceil(AIM_PREVIEW_REVEAL.maxSimSeconds / PHYSICS_DT);
  for (let i = 0; i < maxSteps; i++) {
    stepPhysics(sim, PHYSICS_DT, elapsed, events, spec);
    elapsed += PHYSICS_DT;
    const stepLength = Math.hypot(cue.pos.x - prevCuePos.x, cue.pos.y - prevCuePos.y);
    prevCuePos = { x: cue.pos.x, y: cue.pos.y };

    if (!firstEventType) {
      const ev = events.find((e) => (e.type === 'cushion' && e.ball === cueId) || (e.type === 'ball-ball' && (e.a === cueId || e.b === cueId)));
      endPoint = { x: cue.pos.x, y: cue.pos.y };
      if (ev) {
        firstEventType = ev.type === 'cushion' ? 'cushion' : 'ball';
        if (ev.type === 'ball-ball') objectBallId = ev.a === cueId ? ev.b : ev.a;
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
  if (objectBallId) {
    const ob = sim.find((b) => b.id === objectBallId);
    const speed = ob ? Math.hypot(ob.vel.x, ob.vel.y) : 0;
    if (ob && speed > 1e-4) {
      const dirX = ob.vel.x / speed, dirY = ob.vel.y / speed;
      objectBallContinuation = {
        start: { x: ob.pos.x, y: ob.pos.y },
        end: { x: ob.pos.x + dirX * AIM_PREVIEW_REVEAL.objectBallLength, y: ob.pos.y + dirY * AIM_PREVIEW_REVEAL.objectBallLength },
      };
    }
  }

  return { start, end: endPoint, first: firstEventType ?? 'none', cueContinuation: continuationPoint, objectBallContinuation };
}
