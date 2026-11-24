import type { BilliardsEngine } from '../game/engine';
import type { GameMode, ShotOutcome } from '../game/types';

export interface LobbyPlayer {
  sessionId: string;
  name: string;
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
  hostSessionId: string | null;
  lobbyPlayers: LobbyPlayer[];
  turnIndex: number;
  turnSessionId: string | null;
  moving: boolean;
  winnerIndex: number | null;
  lastOutcome: ShotOutcome | null;
  liveCushionCount: number;
  players: {
    sessionId: string;
    name: string;
    score: number;
    targetScore: number;
    finishCushionMin: number;
    reachedTarget: boolean;
    cueBallId: string;
  }[];
  balls: { id: string; x: number; y: number; orientation?: [number, number, number, number] }[];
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
): RoomSnapshot {
  return {
    roomId,
    capacity,
    phase,
    mode,
    hostSessionId,
    lobbyPlayers,
    turnIndex: engine ? engine.turnIndex : 0,
    turnSessionId: engine && sessionIds ? sessionIds[engine.turnIndex] : null,
    moving: engine ? engine.moving : false,
    winnerIndex: engine ? engine.winnerIndex : null,
    lastOutcome: engine ? engine.lastOutcome : null,
    liveCushionCount: engine ? engine.getLiveCushionCount() : 0,
    players:
      engine && sessionIds
        ? engine.players.map((p, i) => ({
            sessionId: sessionIds[i],
            name: p.config.name,
            score: p.score,
            targetScore: p.config.targetScore,
            finishCushionMin: p.config.finishCushionMin,
            reachedTarget: p.reachedTarget,
            cueBallId: p.cueBallId,
          }))
        : [],
    balls: engine ? engine.balls.map((b) => ({ id: b.id, x: b.pos.x, y: b.pos.y, orientation: b.orientation })) : [],
  };
}
