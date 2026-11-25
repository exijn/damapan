import type { AimPreview } from '../game/aimPreview';

export interface ContactHint {
  target: 'white' | 'yellow' | 'red';
  /** Signed lateral separation as a fraction of the ball diameter. */
  offset: number;
}

/** Sourced from the SAME physics-accurate simulation that draws the on-table
 * aim guide (simulateAimPreview), not a separate straight-line calculation --
 * so it stays correct when side-spin squirt bends the path, and the cue tip
 * marker, the drawn guide and this hint can never disagree with each other. */
export function contactHint(preview: AimPreview | null, enabled: boolean): ContactHint | null {
  return enabled ? (preview?.contact ?? null) : null;
}
