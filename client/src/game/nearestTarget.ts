/** Angle (radians) from the cue ball toward the nearest red object ball, used to
 * default the aim direction whenever a player's turn begins. Falls back to
 * facing away from the table center if no red ball exists (shouldn't happen). */
export function angleToNearestRed(cue: { x: number; y: number }, balls: { id: string; x: number; y: number }[]): number {
  let best: { x: number; y: number } | null = null;
  let bestDistSq = Infinity;
  for (const ball of balls) {
    if (!ball.id.startsWith('red')) continue;
    const dx = ball.x - cue.x, dy = ball.y - cue.y;
    const distSq = dx * dx + dy * dy;
    if (distSq < bestDistSq) { bestDistSq = distSq; best = ball; }
  }
  if (!best) return Math.atan2(-cue.y, -cue.x);
  return Math.atan2(best.y - cue.y, best.x - cue.x);
}
