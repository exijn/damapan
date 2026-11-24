import type { BilliardsEngine } from '../game/engine';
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
  serverNow: number;
  hostSessionId: string | null;
  lobbyPlayers: LobbyPlayer[];
  turnIndex: number;
  turnSessionId: string | null;
  moving: boolean;
  winnerIndex: number | null;
  result: MatchResult | null;
  matchId: string | null;
  tear: { x: number; y: number; serial: number } | null;
  rematchReady: string[];
  lastOutcome: ShotOutcome | null;
  liveCushionCount: number;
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
): RoomSnapshot {
  return {
    roomId,
    capacity,
    phase,
    mode,
    backPenalty,
    turnSeconds,
    deadlineAt,
    serverNow: Date.now(),
    hostSessionId,
    lobbyPlayers,
    turnIndex: engine ? engine.turnIndex : 0,
    turnSessionId: engine && sessionIds ? sessionIds[engine.turnIndex] : null,
    moving: engine ? engine.moving : false,
    winnerIndex: engine ? engine.winnerIndex : null,
    result: engine?.result ?? null,
    matchId,
    tear: engine?.tear ?? null,
    rematchReady,
    lastOutcome: engine ? engine.lastOutcome : null,
    liveCushionCount: engine ? engine.getLiveCushionCount() : 0,
    players:
      engine && sessionIds
        ? engine.players.map((p, i) => ({
            sessionId: sessionIds[i],
            name: p.config.name,
            score: p.score,
            everScored: p.everScored,
            targetScore: p.config.targetScore,
            finishCushionMin: p.config.finishCushionMin,
            reachedTarget: p.reachedTarget,
            forfeited: p.forfeited,
            cueBallId: p.cueBallId,
            accountId: lobbyPlayers[i]?.accountId,
            avatarId: lobbyPlayers[i]?.avatarId,
          }))
        : [],
    balls: engine ? engine.balls.map((b) => ({ id: b.id, x: b.pos.x, y: b.pos.y, height: b.height, orientation: b.orientation })) : [],
  };
}
