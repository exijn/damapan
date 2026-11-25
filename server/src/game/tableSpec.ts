import type { GameMode } from './types';

/** One equipment profile: table, ball and cushion measurements for a mode.
 * Everything downstream (physics, rendering, camera, aim guides, spots) reads
 * from this instead of hard-coded numbers, so the table a player sees always
 * matches the table the physics simulates. */
export interface TableSpec {
  id: 'threecushion' | 'fourball' | 'umbLarge';
  /** Metres. Width/height are the cushion's inside playing dimensions. */
  width: number;
  height: number;
  ballRadius: number;
  ballMass: number;
  cushionNoseHeight: number;
}

// Korean club tables: 3-cushion and 4-ball share the same cushion-to-cushion
// footprint; only the balls and the cushion profile differ.
export const TABLE_SPECS: Record<GameMode, TableSpec> = {
  threecushion: {
    id: 'threecushion',
    width: 2.448,
    height: 1.224,
    ballRadius: 0.0615 / 2,
    ballMass: 0.210,
    cushionNoseHeight: 0.038,
  },
  fourball: {
    id: 'fourball',
    width: 2.448,
    height: 1.224,
    ballRadius: 0.0655 / 2,
    ballMass: 0.255,
    cushionNoseHeight: 0.040,
  },
};

/** UMB full-size 3-cushion table. Not offered in the UI; kept for calibration
 * reference and in case a future "large table" mode is added. */
export const UMB_LARGE_SPEC: TableSpec = {
  id: 'umbLarge',
  width: 2.840,
  height: 1.420,
  ballRadius: 0.0615 / 2,
  ballMass: 0.210,
  cushionNoseHeight: 0.037,
};

export function ballBounds(spec: TableSpec, radius = spec.ballRadius) {
  return {
    minX: -spec.width / 2 + radius,
    maxX: spec.width / 2 - radius,
    minY: -spec.height / 2 + radius,
    maxY: spec.height / 2 - radius,
  };
}
