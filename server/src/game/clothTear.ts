import type { ShotInput } from './types';

export const CLOTH_TEAR_CHANCE = 0.01;

/** The server calls this once after accepting a valid massé shot. */
export function rollClothTear(input: ShotInput, random: () => number): boolean {
  return input.mode === 'masse' && random() < CLOTH_TEAR_CHANCE;
}
