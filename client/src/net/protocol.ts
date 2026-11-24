import type { GameMode, ShotInput } from '../game/types';

export type ClientMessage =
  | { type: 'create'; name: string }
  | { type: 'join'; roomId: string; name: string }
  | { type: 'resume'; roomId: string; sessionId: string }
  | { type: 'setConfig'; mode: GameMode; targetScores: number[]; finishCushionMins: number[]; capacity?: number; backPenalty?: boolean }
  | { type: 'ready'; ready: boolean }
  | { type: 'shoot'; input: ShotInput; shotId?: string }
  | { type: 'rematchReady'; ready: boolean }
  | { type: 'returnLobby' }
  | { type: 'restart' };

export type ServerMessage =
  | { type: 'joined'; roomId: string; sessionId: string }
  | { type: 'snapshot'; data: unknown }
  | { type: 'error'; message: string };
