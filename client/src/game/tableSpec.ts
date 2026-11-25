import type { GameMode } from './types';

/** One equipment profile: table, ball and cushion measurements for a mode.
 * Everything downstream (physics, rendering, camera, aim guides, spots) reads
 * from this instead of hard-coded numbers, so the table a player sees always
 * matches the table the physics simulates. */
export interface TableSpec {
  id: 'threecushion' | 'fourball';
  /** Metres. Width/height are the cushion's inside playing dimensions. */
  width: number;
  height: number;
  ballRadius: number;
  ballMass: number;
  cushionNoseHeight: number;
}

// Korean 4-ball clubs play on the medium ("8-foot") table; 3-cushion is
// played on the larger UMB/WCBS international table (standard playing
// surface 2.840m x 1.420m -- same figure the README cites as 2.844x1.422m
// to within rounding). The two modes are NOT the same footprint: only the
// ball radius/mass/nose-height convention differed before this was a real
// mode (see git history for the prior "share the same footprint"
// simplification this replaces).
export const TABLE_SPECS: Record<GameMode, TableSpec> = {
  threecushion: {
    id: 'threecushion',
    width: 2.840,
    height: 1.420,
    ballRadius: 0.0615 / 2,
    ballMass: 0.210,
    cushionNoseHeight: 0.037,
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

export function ballBounds(spec: TableSpec, radius = spec.ballRadius) {
  return {
    minX: -spec.width / 2 + radius,
    maxX: spec.width / 2 - radius,
    minY: -spec.height / 2 + radius,
    maxY: spec.height / 2 - radius,
  };
}
