import type { ShotInput } from './types';

export const CLOTH_TEAR_CHANCE_DEFAULT = 0.05;

/** Temporary, reversible production test override. Unset (or remove) the
 * DAMAPAN_CLOTH_TEAR_TEST_CHANCE env var to return to the 1% default --
 * invalid or out-of-range values fall back to the default too. Read once at
 * module load, same as other env-driven server config in this project. */
export function resolveClothTearChance(): number {
  const raw = process.env.DAMAPAN_CLOTH_TEAR_TEST_CHANCE;
  if (raw === undefined || raw.trim() === '') return CLOTH_TEAR_CHANCE_DEFAULT;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed < 0 || parsed > 1) return CLOTH_TEAR_CHANCE_DEFAULT;
  return parsed;
}

export const CLOTH_TEAR_CHANCE = resolveClothTearChance();

/** The server calls this once after accepting a valid massé shot. */
export function rollClothTear(input: ShotInput, random: () => number): boolean {
  return input.mode === 'masse' && random() < CLOTH_TEAR_CHANCE;
}
