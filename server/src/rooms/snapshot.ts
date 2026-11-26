import type { BilliardsEngine } from '../game/engine';
import type { PhysicsEvent } from '../game/physics';
import type { GameMode, MatchResult, ShotOutcome } from '../game/types';

export interface LobbyPlayer {
  sessionId: string;
  name: string;
  accountId?: string;
  avatarId?: string;
  ready: boolean;
  connected: boolean;
  targetScoreDraft: number;
  finishCushionMinDraft: number;
}

export interface RoomSnapshot {
  roomId: string;
  capacity: number;
  phase: 'lobby' | 'playing' | 'finished';
  mode: GameMode;
  backPenalty: boolean;
  turnSeconds: number;
  deadlineAt: number | null;
  /** Server timestamp (ms) the pre-break countdown ends, or null when no
   * countdown is in progress. The break's physical motion is held (engine
   * stays non-moving) until this passes, so every client can render the
   * same server-owned countdown instead of each simulating its own. */
  countdownEndAt: number | null;
  serverNow: number;
  hostSessionId: string | null;
  lobbyPlayers: LobbyPlayer[];
  turnIndex: number;
  turnSessionId: string | null;
  /** Cue ball color for the CURRENT turn -- 'white' | 'yellow', or null before
   * an engine exists. It belongs to the turn, not to a player (see
   * BilliardsEngine.activeCueColor); persisted on the engine so reconnects
   * see the same color instead of re-deriving a stale per-player guess. */
  activeCueColor: string | null;
  moving: boolean;
  openingBreak: boolean;
  winnerIndex: number | null;
  result: MatchResult | null;
  matchId: string | null;
  tear: { x: number; y: number; serial: number } | null;
  rematchReady: string[];
  lastOutcome: ShotOutcome | null;
  liveCushionCount: number;
  /** Physics events (ball-ball/cushion) since the previous snapshot --
   * purely presentational (hit effects, special-shot labels), consumed once
   * per broadcast so both clients see the exact same events. */
  events: PhysicsEvent[];
  /** Closest surface-to-surface gap (metres) the shooter's cue ball has come
   * to a ball it still needs to hit this shot, and which ball. Drives the
   * "아깝다" near-miss label. */
  closestApproach: { ballId: string; gap: number } | null;
  players: {
    sessionId: string;
    name: string;
    score: number;
    everScored: boolean;
    targetScore: number;
    finishCushionMin: number;
    reachedTarget: boolean;
    forfeited: boolean;
    cueBallId: string;
    accountId?: string;
    avatarId?: string;
  }[];
  balls: { id: string; x: number; y: number; height?: number; orientation?: [number, number, number, number] }[];
}

export function buildSnapshot(
  roomId: string,
  phase: 'lobby' | 'playing' | 'finished',
  mode: GameMode,
  hostSessionId: string | null,
  lobbyPlayers: LobbyPlayer[],
  sessionIds: string[] | null,
  engine: BilliardsEngine | null,
  capacity = 2,
  rematchReady: string[] = [],
  matchId: string | null = null,
  backPenalty = false,
  turnSeconds = 40,
  deadlineAt: number | null = null,
  countdownEndAt: number | null = null,
): RoomSnapshot {
  return {
    roomId,
    capacity,
    phase,
    mode,
    backPenalty,
    turnSeconds,
    deadlineAt,
    countdownEndAt,
    serverNow: Date.now(),
    hostSessionId,
    lobbyPlayers,
    turnIndex: engine ? engine.turnIndex : 0,
    turnSessionId: engine && sessionIds ? sessionIds[engine.turnIndex] : null,
    activeCueColor: engine ? engine.activeCueColor : null,
    moving: engine ? engine.moving : false,
    openingBreak: engine ? engine.isOpeningBreak : false,
    winnerIndex: engine ? engine.winnerIndex : null,
    result: engine?.result ?? null,
    matchId,
    tear: engine?.tear ?? null,
    rematchReady,
    lastOutcome: engine ? engine.lastOutcome : null,
    liveCushionCount: engine ? engine.getLiveCushionCount() : 0,
    events: engine ? engine.consumeNewEvents() : [],
    closestApproach: engine ? engine.getClosestApproach() : null,
    players:
      engine && sessionIds
        ? engine.players.map((p, i) => {
            // Turn order is shuffled once at match start, so engine player
            // order no longer matches lobbyPlayers' (original join) order --
            // look the lobby entry up by session id, not by position.
            const lobby = lobbyPlayers.find((lp) => lp.sessionId === sessionIds[i]);
            return {
              sessionId: sessionIds[i],
              name: p.config.name,
              score: p.score,
              everScored: p.everScored,
              targetScore: p.config.targetScore,
              finishCushionMin: p.config.finishCushionMin,
              reachedTarget: p.reachedTarget,
              forfeited: p.forfeited,
              cueBallId: p.cueBallId,
              accountId: lobby?.accountId,
              avatarId: lobby?.avatarId,
            };
          })
        : [],
    balls: engine ? engine.balls.map((b) => ({ id: b.id, x: b.pos.x, y: b.pos.y, height: b.height, orientation: b.orientation })) : [],
  };
}
