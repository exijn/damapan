import type { GameMode, MatchResult, ShotOutcome } from '../game/types';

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
  result: MatchResult | null;
  tear: { x: number; y: number; serial: number } | null;
  rematchReady: string[];
  lastOutcome: ShotOutcome | null;
  liveCushionCount: number;
  players: {
    sessionId: string;
    name: string;
    score: number;
    targetScore: number;
    finishCushionMin: number;
    reachedTarget: boolean;
    forfeited: boolean;
    cueBallId: string;
  }[];
  balls: { id: string; x: number; y: number; orientation?: [number, number, number, number] }[];
}
