import { firstContact, type AimBall } from '../game/firstContact';
import type { TableSpec } from '../game/tableSpec';

export interface ContactHint {
  target: 'white' | 'yellow' | 'red';
  /** Signed lateral separation as a fraction of the ball diameter. */
  offset: number;
}

export function contactHint(cue: AimBall | undefined, balls: AimBall[], angle: number, sideSpin: number, enabled: boolean, spec: TableSpec): ContactHint | null {
  if (!enabled || !cue || Math.abs(sideSpin) > 0.01) return null;
  const hit = firstContact(cue, balls, angle, spec);
  if (!hit) return null;
  return { target: hit.id === 'white' || hit.id === 'yellow' ? hit.id : 'red', offset: hit.offset };
}
