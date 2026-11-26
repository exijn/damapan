import type { PhysicsEvent } from './physics';

export interface FourBallShotResult {
  scored: boolean;
  foul: boolean;
  cushionCount: number;
}

/** 4구: shooter's cue ball must contact BOTH reds and must NOT touch the opponent's cue ball. */
export function evaluateFourBallShot(
  events: PhysicsEvent[],
  shooterCueId: string,
  opponentCueId: string,
  redIds: [string, string],
): FourBallShotResult {
  const contactedReds = new Set<string>();
  let touchedOpponentCue = false;
  let cushionCount = 0;

  for (const ev of events) {
    if (ev.type === 'cushion') {
      if (ev.ball === shooterCueId) cushionCount += 1;
      continue;
    }
    const other = ev.a === shooterCueId ? ev.b : ev.b === shooterCueId ? ev.a : null;
    if (other === null) continue;
    if (other === opponentCueId) touchedOpponentCue = true;
    if (other === redIds[0] || other === redIds[1]) contactedReds.add(other);
  }

  return {
    scored: !touchedOpponentCue && contactedReds.size === 2,
    foul: touchedOpponentCue || contactedReds.size === 0,
    cushionCount,
  };
}

export interface ThreeCushionShotResult {
  scored: boolean;
  foul: boolean;
  cushionCountBeforeSecondContact: number;
  contactedBoth: boolean;
}

/**
 * 3구(쓰리쿠션): shooter's cue ball must contact both other balls (order free),
 * with at least 3 cushion contacts accumulated before the SECOND of the two
 * first-contacts happens.
 */
export function evaluateThreeCushionShot(
  events: PhysicsEvent[],
  shooterCueId: string,
  targetIds: [string, string],
): ThreeCushionShotResult {
  const firstContactTime: Record<string, number> = {};
  const cushionTimes: number[] = [];

  for (const ev of events) {
    if (ev.type === 'cushion') {
      if (ev.ball === shooterCueId) cushionTimes.push(ev.t);
      continue;
    }
    const other = ev.a === shooterCueId ? ev.b : ev.b === shooterCueId ? ev.a : null;
    if (other === null) continue;
    if ((other === targetIds[0] || other === targetIds[1]) && !(other in firstContactTime)) {
      firstContactTime[other] = ev.t;
    }
  }

  const t0 = firstContactTime[targetIds[0]];
  const t1 = firstContactTime[targetIds[1]];
  const contactedBoth = t0 !== undefined && t1 !== undefined;

  if (!contactedBoth) {
    return { scored: false, foul: t0 === undefined && t1 === undefined, cushionCountBeforeSecondContact: 0, contactedBoth: false };
  }

  const secondContactTime = Math.max(t0, t1);
  const cushionCountBeforeSecondContact = cushionTimes.filter((t) => t < secondContactTime).length;

  return {
    scored: cushionCountBeforeSecondContact >= 3,
    foul: false,
    cushionCountBeforeSecondContact,
    contactedBoth: true,
  };
}
