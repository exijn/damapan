import type { GameMode } from './types';

/** Metres. Width/height are the cushion's inside playing dimensions. */
export interface TableSpec {
  width: number;
  height: number;
  ballRadius: number;
}

export const TABLE_SPECS: Record<GameMode, TableSpec> = {
  fourball: { width: 2.540, height: 1.270, ballRadius: 0.03275 },
  threecushion: { width: 2.844, height: 1.422, ballRadius: 0.03075 },
};

export function ballBounds(spec: TableSpec, radius = spec.ballRadius) {
  return {
    minX: -spec.width / 2 + radius,
    maxX: spec.width / 2 - radius,
    minY: -spec.height / 2 + radius,
    maxY: spec.height / 2 - radius,
  };
}
